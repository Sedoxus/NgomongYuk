"""Python-side checks for the NLU contract shared with TypeScript."""

from __future__ import annotations

import json
from pathlib import Path

import pytest
from pydantic import ValidationError

from nlu.generator import DEFAULT_INTENT_WEIGHTS
from nlu.labels import INTENTS, LLM_INTENTS, TRANSACTIONAL_INTENTS
from nlu.menu import load_menu
from nlu.rules import RuleParser
from nlu.schemas import ParseResponse
from nlu.templates import TEMPLATES

FIXTURE_PATH = Path(__file__).parent / "fixtures" / "contract_examples.json"
FIXTURE = json.loads(FIXTURE_PATH.read_text(encoding="utf-8"))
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


def test_python_labels_and_dataset_sources_match_shared_canonical_list() -> None:
    assert INTENTS == FIXTURE["canonical_intents"]
    assert set(TEMPLATES) == set(INTENTS)
    assert set(DEFAULT_INTENT_WEIGHTS) == set(INTENTS)
    assert all("minta" not in template for template in TEMPLATES["update_note"])
    assert TRANSACTIONAL_INTENTS.isdisjoint(LLM_INTENTS)
    assert TRANSACTIONAL_INTENTS | LLM_INTENTS <= set(INTENTS)
    assert "update_note" in TRANSACTIONAL_INTENTS
    assert LLM_INTENTS == {"recommendation", "other"}


@pytest.mark.parametrize("example", FIXTURE["examples"], ids=lambda example: example["case"])
def test_shared_fixture_is_valid_python_parse_response(example: dict) -> None:
    prediction = example["prediction"]
    parsed = ParseResponse.model_validate(prediction)

    assert REQUIRED_RESPONSE_FIELDS <= prediction.keys()
    assert parsed.model_dump() == prediction


@pytest.mark.parametrize(
    "legacy_intent",
    ["update_variant", "open_question", "contextual_followup", "unknown"],
)
def test_python_contract_rejects_legacy_intent_names(legacy_intent: str) -> None:
    prediction = dict(FIXTURE["examples"][0]["prediction"], intent=legacy_intent)

    with pytest.raises(ValidationError):
        ParseResponse.model_validate(prediction)


@pytest.mark.parametrize("example", FIXTURE["examples"], ids=lambda example: example["case"])
def test_rule_parser_smoke_output_matches_shared_fixture(example: dict) -> None:
    prediction = RuleParser(load_menu()).parse(example["prediction"]["text"])

    assert prediction == example["prediction"]
    assert prediction["intent"] in INTENTS
