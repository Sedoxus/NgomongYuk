"""Affirmative utterances are NLU intent only; phase policy stays in NestJS."""

from __future__ import annotations

import pytest

from nlu.menu import load_menu
from nlu.rules import RuleParser


@pytest.mark.parametrize(
    "text",
    ["iya", "iya, kirim", "Ya, kirim.", "Ia,kirim", "ya kirim", "iya kirim dong", "oke kirim aja"],
)
def test_standalone_affirmative_is_confirm_order(text: str) -> None:
    prediction = RuleParser(load_menu()).parse(text)

    assert prediction["intent"] == "confirm_order"
    assert prediction["needs_review"] is False


def test_affirmative_followed_by_edit_is_not_misclassified_as_confirmation() -> None:
    prediction = RuleParser(load_menu()).parse(
        "iya tapi ubah es teh jadi tanpa es"
    )

    assert prediction["intent"] == "update_note"


def test_confirmation_templates_include_short_affirmative_training_examples() -> None:
    from nlu.templates import TEMPLATES

    assert "iya" in TEMPLATES["confirm_order"]
    assert "iya, kirim" in TEMPLATES["confirm_order"]
