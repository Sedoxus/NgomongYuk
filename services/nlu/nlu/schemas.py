"""Kontrak POST /parse.

Bentuk respons ini yang dipakai NestJS. Implementasinya boleh berganti dari
rule-based ke model terlatih tanpa mengubah kontrak, jadi backend bisa
dibangun lebih dulu.
"""

from __future__ import annotations

from typing import Literal

from pydantic import BaseModel, Field, model_validator

from .labels import BIO_TAGS, INTENTS, SLOT_TYPES

# Keep the Pydantic boundary derived from labels.py instead of duplicating the
# canonical intent list in this module.
IntentName = Literal[tuple(INTENTS)]  # type: ignore[valid-type]
SlotType = Literal[tuple(SLOT_TYPES)]  # type: ignore[valid-type]
BioTag = Literal[tuple(BIO_TAGS)]  # type: ignore[valid-type]
ParserEngine = Literal["rules", "model"]


class ParseRequest(BaseModel):
    text: str = Field(..., min_length=1, description="Transkrip dari ASR")
    session_id: str | None = Field(default=None, description="Untuk rujukan 'yang tadi'")


class Slot(BaseModel):
    type: SlotType
    value: str | int
    score: float = Field(ge=0.0, le=1.0)
    start: int = Field(description="Indeks token awal (inklusif)")
    end: int = Field(description="Indeks token akhir (eksklusif)")
    menu_item_id: str | None = None
    display_number: int | None = None


class ParseResponse(BaseModel):
    text: str
    normalized: str
    tokens: list[str]
    intent: IntentName
    confidence: float = Field(ge=0.0, le=1.0)
    slots: list[Slot]
    tags: list[BioTag] = Field(description="Tag BIO sejajar dengan tokens")
    needs_review: bool = Field(description="True bila confidence rendah / ada slot ambigu")
    engine: ParserEngine = Field(description="rules | model")

    @model_validator(mode="after")
    def tags_align_with_tokens(self) -> "ParseResponse":
        if len(self.tags) != len(self.tokens):
            raise ValueError("tags must contain one BIO tag for every token")
        return self
