"""Pemuat dataset JSONL + penyelarasan tag ke subword.

Dataset diberi label per kata, sedangkan tokenizer BERT memecah kata jadi
subword. Tag hanya dipasang pada subword pertama tiap kata; sisanya diberi
-100 supaya diabaikan loss. Ini yang membuat perbandingan antar model adil:
IndoBERT (WordPiece) dan mmBERT (tokenizer Gemma) memecah kata dengan cara
berbeda, tapi dievaluasi pada satuan kata yang sama.
"""

from __future__ import annotations

import json
from dataclasses import dataclass
from pathlib import Path

import torch
from torch.utils.data import Dataset

from .labels import LabelSet

IGNORE_INDEX = -100


@dataclass
class Example:
    tokens: list[str]
    intent: str
    tags: list[str]
    text: str


def read_jsonl(path: Path | str) -> list[Example]:
    rows: list[Example] = []
    with Path(path).open(encoding="utf-8") as f:
        for line in f:
            row = json.loads(line)
            if len(row["tokens"]) != len(row["tags"]):
                raise ValueError(f"token dan tag tidak sama panjang: {row['text']!r}")
            rows.append(
                Example(
                    tokens=row["tokens"],
                    intent=row["intent"],
                    tags=row["tags"],
                    text=row["text"],
                )
            )
    return rows


class JointDataset(Dataset):
    """Dataset untuk intent classification + slot filling sekaligus."""

    def __init__(
        self,
        examples: list[Example],
        tokenizer,
        labels: LabelSet,
        max_length: int = 64,
    ) -> None:
        self.examples = examples
        self.tokenizer = tokenizer
        self.labels = labels
        self.max_length = max_length
        self._intent_to_id = labels.intent_to_id
        self._tag_to_id = labels.tag_to_id

    def __len__(self) -> int:
        return len(self.examples)

    def __getitem__(self, idx: int) -> dict:
        ex = self.examples[idx]
        encoded = self.tokenizer(
            ex.tokens,
            is_split_into_words=True,
            truncation=True,
            max_length=self.max_length,
            return_tensors=None,
        )

        word_ids = encoded.word_ids()
        slot_labels: list[int] = []
        previous_word = None
        for word_id in word_ids:
            if word_id is None or word_id == previous_word:
                slot_labels.append(IGNORE_INDEX)  # token khusus / subword lanjutan
            else:
                slot_labels.append(self._tag_to_id[ex.tags[word_id]])
            previous_word = word_id

        return {
            "input_ids": encoded["input_ids"],
            "attention_mask": encoded["attention_mask"],
            "slot_labels": slot_labels,
            "intent_label": self._intent_to_id[ex.intent],
            "index": idx,
        }

    def word_ids_for(self, idx: int) -> list[int | None]:
        ex = self.examples[idx]
        encoded = self.tokenizer(
            ex.tokens,
            is_split_into_words=True,
            truncation=True,
            max_length=self.max_length,
        )
        return encoded.word_ids()


@dataclass
class Collator:
    pad_token_id: int

    def __call__(self, batch: list[dict]) -> dict[str, torch.Tensor]:
        width = max(len(b["input_ids"]) for b in batch)
        input_ids, attention, slots = [], [], []
        for b in batch:
            pad = width - len(b["input_ids"])
            input_ids.append(b["input_ids"] + [self.pad_token_id] * pad)
            attention.append(b["attention_mask"] + [0] * pad)
            slots.append(b["slot_labels"] + [IGNORE_INDEX] * pad)
        return {
            "input_ids": torch.tensor(input_ids, dtype=torch.long),
            "attention_mask": torch.tensor(attention, dtype=torch.long),
            "slot_labels": torch.tensor(slots, dtype=torch.long),
            "intent_labels": torch.tensor(
                [b["intent_label"] for b in batch], dtype=torch.long
            ),
            "index": torch.tensor([b["index"] for b in batch], dtype=torch.long),
        }
