"""FastAPI service NLU.

Sekarang memakai RuleParser; saat model intent+slot siap, cukup ganti objek
`parser` tanpa mengubah kontrak yang sudah dipakai NestJS.
"""

from __future__ import annotations

from fastapi import FastAPI

from .labels import BIO_TAGS, INTENTS, SLOT_TYPES
from .menu import load_menu
from .rules import RuleParser
from .schemas import ParseRequest, ParseResponse

app = FastAPI(title="NgomongYuk NLU", version="0.1.0")

menu = load_menu()
parser = RuleParser(menu)


@app.get("/health")
def health() -> dict:
    return {"status": "ok", "engine": parser.engine, "menu_items": len(menu)}


@app.get("/labels")
def labels() -> dict:
    """Dipakai backend dan notebook training agar daftar label tidak kembar."""
    return {"intents": INTENTS, "slot_types": SLOT_TYPES, "bio_tags": BIO_TAGS}


@app.post("/parse", response_model=ParseResponse)
def parse(req: ParseRequest) -> ParseResponse:
    return ParseResponse(**parser.parse(req.text))
