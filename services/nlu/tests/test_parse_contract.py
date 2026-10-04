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
