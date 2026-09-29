"""Skema label NLU: intent dan slot.

Satu-satunya tempat daftar label didefinisikan. Generator dataset, model, dan
API semuanya mengimpor dari sini supaya urutan indeks label tidak pernah beda.
"""

from __future__ import annotations

from collections.abc import Mapping

# Satu-satunya daftar intent kanonis untuk Python service, dataset, dan API.
# Intent transaksional ditangani rule/model tanpa LLM; `recommendation` dan
# `other` diteruskan ke LLM hanya setelah lolos pemeriksaan confidence.
INTENTS: list[str] = [
    "greeting",
    "query_menu",
    "recommendation",
    "add_order",
    "remove_item",
    "update_quantity",
    "update_note",
    "order_summary",
    "confirm_order",
    "cancel_order",
    "repeat",
    "other",
]

#: Intent yang boleh langsung memanggil tool pemesanan.
TRANSACTIONAL_INTENTS: frozenset[str] = frozenset(
    {
        "add_order",
        "remove_item",
        "update_quantity",
        "update_note",
        "confirm_order",
        "cancel_order",
        "order_summary",
    }
)

#: Intent yang diteruskan ke LLM (tool read-only).
LLM_INTENTS: frozenset[str] = frozenset({"recommendation", "other"})

SLOT_TYPES: list[str] = [
    "menu",  # nama menu atau aliasnya
    "quantity",  # jumlah: "dua", "2", "sepasang"
    "variant",  # modifier: "pedas", "tanpa es"
    "menu_number",  # "nomor empat"
    "menu_ref",  # rujukan: "yang tadi", "yang pertama"
]

#: Tag BIO lengkap; indeks 0 selalu "O".
BIO_TAGS: list[str] = ["O"] + [f"{p}-{s}" for s in SLOT_TYPES for p in ("B", "I")]

INTENT_TO_ID: dict[str, int] = {name: i for i, name in enumerate(INTENTS)}
ID_TO_INTENT: dict[int, str] = {i: name for name, i in INTENT_TO_ID.items()}
TAG_TO_ID: dict[str, int] = {tag: i for i, tag in enumerate(BIO_TAGS)}
ID_TO_TAG: dict[int, str] = {i: tag for tag, i in TAG_TO_ID.items()}


def validate_model_labels(labels: object) -> tuple[list[str], list[str]]:
    """Reject model artifacts whose output indices use a different contract."""
    if not isinstance(labels, Mapping):
        raise ValueError("Model artifact labels must be a JSON object")
    if labels.get("intents") != INTENTS:
        raise ValueError("Model artifact intents must match the canonical intent order")
    if labels.get("bio_tags") != BIO_TAGS:
        raise ValueError("Model artifact bio_tags must match the canonical BIO tag order")
    return INTENTS.copy(), BIO_TAGS.copy()
