"""Unit tests for the stable rule/model parse response contract."""

from __future__ import annotations

import json

import pytest
from pydantic import ValidationError

from nlu.labels import BIO_TAGS, INTENTS
from nlu.menu import Menu, MenuItem, load_menu
from nlu.rules import RuleParser
from nlu.schemas import ParseResponse

REQUIRED_RESPONSE_FIELDS = {
    "text",
    "normalized",
    "tokens",
    "intent",
    "confidence",
    "slots",
    "tags",
    "needs_review",
    "engine",
}


def _test_menu_with_cola() -> Menu:
    """Keep the plan's cola utterance isolated from the production menu data."""
    item = MenuItem(
        display_number=1,
        name="Cola",
        category="Minuman",
        price_rupiah=1,
        aliases=("colanya",),
        variants=("tanpa es",),
    )
    return Menu(items=(item,), by_number={item.display_number: item})


def _parse_with_rules(text: str, *, parser: RuleParser | None = None) -> dict:
    result = (parser or RuleParser(load_menu())).parse(text)

    assert set(result) == REQUIRED_RESPONSE_FIELDS
    ParseResponse.model_validate(result)
    return result


def test_add_order_has_canonical_menu_and_quantity_slots() -> None:
    result = _parse_with_rules("saya mau dua ayam crispy")

    assert result["intent"] == "add_order"
    assert {slot["type"]: slot["value"] for slot in result["slots"]} == {
        "quantity": 2,
        "menu": "Ayam Crispy",
    }


def test_note_update_keeps_variant_slot_for_cola_modifier() -> None:
    result = _parse_with_rules(
        "colanya tanpa es", parser=RuleParser(_test_menu_with_cola())
    )

    assert result["intent"] == "update_note"
    assert {slot["type"]: slot["value"] for slot in result["slots"]} == {
        "menu": "Cola",
        "variant": "tanpa es",
    }


def test_reference_order_keeps_ordinal_in_menu_ref_slot() -> None:
    result = _parse_with_rules("yang pertama satu")

    assert result["intent"] == "add_order"
    assert {slot["type"]: slot["value"] for slot in result["slots"]} == {
        "menu_ref": "first",
        "quantity": 1,
    }


def test_taste_question_is_a_recommendation_with_a_taste_slot() -> None:
    result = _parse_with_rules("yang manis apa?")

    assert result["intent"] == "recommendation"
    assert {slot["type"]: slot["value"] for slot in result["slots"]} == {
        "variant": "manis",
    }
    assert result["needs_review"] is False


def test_spoken_order_summary_is_classified_as_order_summary() -> None:
    result = _parse_with_rules("udah, bacain pesanannya")

    assert result["intent"] == "order_summary"


def test_unknown_input_falls_back_to_reviewable_other() -> None:
    result = _parse_with_rules("blorptz quux")

    assert result["intent"] == "other"
    assert result["needs_review"] is True


def test_model_artifact_labels_must_match_the_canonical_order() -> None:
    from nlu.labels import validate_model_labels

    intents, bio_tags = validate_model_labels(
        {"intents": INTENTS.copy(), "bio_tags": BIO_TAGS.copy()}
    )

    assert intents == INTENTS
    assert bio_tags == BIO_TAGS


def test_model_artifact_rejects_legacy_intent_names() -> None:
    from nlu.labels import validate_model_labels

    legacy_intents = ["update_variant" if intent == "update_note" else intent for intent in INTENTS]

    with pytest.raises(ValueError, match="intents"):
        validate_model_labels({"intents": legacy_intents, "bio_tags": BIO_TAGS})


def test_model_artifact_rejects_noncanonical_bio_tags() -> None:
    from nlu.labels import validate_model_labels

    legacy_tags = ["B-update_variant" if tag == "B-variant" else tag for tag in BIO_TAGS]

    with pytest.raises(ValueError, match="bio_tags"):
        validate_model_labels({"intents": INTENTS, "bio_tags": legacy_tags})


def test_model_parser_returns_the_same_response_shape_as_rules() -> None:
    from nlu.model_parser import ModelParser

    parser = ModelParser.__new__(ModelParser)
    parser.menu = load_menu()
    parser._surfaces = [
        (surface.lower(), item)
        for item in parser.menu
        for surface in item.surface_forms
    ]
    parser._predict = lambda words: (
        "add_order",
        0.81234,
        ["O", "O", "B-quantity", "B-menu", "I-menu"],
    )

    result = parser.parse("saya mau dua ayam crispy")

    assert set(result) == REQUIRED_RESPONSE_FIELDS
    assert ParseResponse.model_validate(result).engine == "model"
    assert {slot["type"]: slot["value"] for slot in result["slots"]} == {
        "quantity": 2,
        "menu": "Ayam Crispy",
    }


def _stub_model_parser(tags):
    """ModelParser tanpa bobot: tag-nya ditentukan tes, penautan slot asli."""
    from nlu.model_parser import ModelParser

    parser = ModelParser.__new__(ModelParser)
    parser.menu = load_menu()
    parser._surfaces = [
        (surface.lower(), item)
        for item in parser.menu
        for surface in item.surface_forms
    ]
    parser._predict = lambda words: ("add_order", 0.99, tags)
    return parser


@pytest.mark.parametrize("tag_untuk_titik", ["B-menu", "B-quantity"])
def test_model_parser_drops_a_slot_that_is_only_punctuation(tag_untuk_titik) -> None:
    """Titik dari Whisper tidak boleh jadi slot, ditandai apa pun oleh model.

    Sebagai `B-menu` ia memicu low_link lalu membatalkan ucapan yang pemahamannya
    sudah benar; sebagai `B-quantity` ia lolos pemeriksaan lalu merusak jumlah.
    """
    parser = _stub_model_parser(["B-menu", "I-menu", "B-quantity", tag_untuk_titik])

    hasil = parser.parse("Air Mineral 5.")

    assert [(slot["type"], slot["value"]) for slot in hasil["slots"]] == [
        ("menu", "Air Mineral"),
        ("quantity", 5),
    ]
    assert hasil["needs_review"] is False


@pytest.mark.parametrize(
    "ucapan, tags, menu",
    [
        ("Burgernya dua", ["B-menu", "O"], "Cheeseburger"),
        (
            "Es tehnya jadi tiga",
            ["B-menu", "I-menu", "O", "O"],
            "Es Teh Manis",
        ),
        ("Air Mineralnya lima", ["B-menu", "I-menu", "O"], "Air Mineral"),
    ],
)
def test_model_parser_links_a_menu_that_carries_the_nya_clitic(
    ucapan, tags, menu
) -> None:
    """"-nya" lazim dalam pemesanan lisan dan tidak boleh membatalkan ucapan."""
    parser = _stub_model_parser(tags)

    hasil = parser.parse(ucapan)

    tertaut = [slot for slot in hasil["slots"] if slot["type"] == "menu"]
    assert [slot["value"] for slot in tertaut] == [menu]
    assert hasil["needs_review"] is False


@pytest.mark.parametrize("ucapan", ["Ia kirim.", "ia kirim", "Iya, kirim."])
def test_a_mishead_confirmation_still_reaches_confirm_order(ucapan) -> None:
    """"iya" yang kehilangan huruf tidak boleh berubah jadi perintah lain.

    Sebelum pemulihan ini "ia kirim" terbaca order_summary, dan tanpa tanda baca
    malah cancel_order 0,70 — satu salah dengar nyaris membatalkan pesanan.
    """
    from nlu.normalize import normalize

    assert "iya" in normalize(ucapan)
    assert " ia " not in f" {normalize(ucapan)} "


def test_confusion_recovery_leaves_unrelated_words_alone() -> None:
    """Penggantian hanya pada kata utuh, bukan potongan kata lain."""
    from nlu.normalize import normalize

    assert normalize("dia mau siap") == "dia mau siap"
    assert normalize("Ayam Crispy dua") == "ayam crispy dua"


def test_model_parser_keeps_a_whole_word_that_merely_ends_in_nya() -> None:
    """Pemotongan klitik tidak boleh memakan kata utuh seperti "punya"."""
    from nlu.normalize import strip_clitic

    assert strip_clitic("punya") == "punya"
    assert strip_clitic("hanya") == "hanya"
    assert strip_clitic("burgernya") == "burger"
    assert strip_clitic("es tehnya") == "es teh"


def test_model_parser_still_flags_a_menu_it_could_not_link() -> None:
    """Penjaga low_link tetap hidup untuk slot yang benar-benar berisi."""
    parser = _stub_model_parser(["B-menu", "I-menu"])

    hasil = parser.parse("rendang padang")

    assert hasil["needs_review"] is True


def test_model_parser_rejects_legacy_labels_before_loading_model_weights(
    tmp_path,
) -> None:
    from nlu.model_parser import ModelParser

    labels = {
        "intents": [
            "update_variant" if intent == "update_note" else intent
            for intent in INTENTS
        ],
        "bio_tags": BIO_TAGS,
    }
    (tmp_path / "labels.json").write_text(json.dumps(labels), encoding="utf-8")

    with pytest.raises(ValueError, match="intents"):
        ModelParser(tmp_path, load_menu())


def test_service_falls_back_to_rules_for_an_incompatible_model_artifact(
    tmp_path, monkeypatch
) -> None:
    labels = {
        "intents": [
            "update_variant" if intent == "update_note" else intent
            for intent in INTENTS
        ],
        "bio_tags": BIO_TAGS,
    }
    (tmp_path / "labels.json").write_text(json.dumps(labels), encoding="utf-8")
    monkeypatch.setenv("NLU_MODEL_DIR", str(tmp_path))

    from nlu.app import _build_parser

    assert _build_parser().engine == "rules"


def test_parse_response_rejects_invalid_engine_or_unaligned_bio_tags() -> None:
    result = RuleParser(load_menu()).parse("halo")

    with pytest.raises(ValidationError):
        ParseResponse.model_validate(dict(result, engine="legacy-model"))

    with pytest.raises(ValidationError):
        ParseResponse.model_validate(dict(result, tags=[]))
