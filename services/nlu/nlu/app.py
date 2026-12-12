"""FastAPI service NLU.

Memakai model terlatih bila `NLU_MODEL_DIR` menunjuk ke folder hasil ekspor;
kalau tidak, jatuh ke parser rule-based. Kontrak /parse sama untuk keduanya,
jadi backend tidak perlu diubah saat model dipasang atau dilepas.
"""

from __future__ import annotations

import logging
import os
from pathlib import Path

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from .labels import BIO_TAGS, INTENTS, SLOT_TYPES
from .menu import load_menu
from .rules import RuleParser
from .schemas import ParseRequest, ParseResponse

log = logging.getLogger("nlu")

app = FastAPI(title="NgomongYuk NLU", version="0.2.0")

# Browser memanggil service ini langsung dari halaman kios (port berbeda),
# jadi CORS harus dibuka. Batasi lewat NLU_CORS_ORIGINS saat dipasang di lapangan.
app.add_middleware(
    CORSMiddleware,
    allow_origins=os.getenv("NLU_CORS_ORIGINS", "*").split(","),
    allow_methods=["GET", "POST"],
    allow_headers=["*"],
)

menu = load_menu()


def _build_parser():
    """Pilih model kalau ada, selain itu pakai aturan."""
    model_dir = os.getenv("NLU_MODEL_DIR", './nlu/model')
    if not model_dir:
        return RuleParser(menu)
    path = Path(model_dir)
    if not (path / "labels.json").exists():
        log.warning("NLU_MODEL_DIR=%s tidak berisi model; memakai rule-based", model_dir)
        return RuleParser(menu)
    try:
        from .model_parser import ModelParser

        parser = ModelParser(path, menu)
        log.info("Model dimuat dari %s", model_dir)
        return parser
    except ImportError as err:  # torch/transformers belum dipasang
        log.warning("Tidak bisa memuat model (%s); memakai rule-based", err)
        return RuleParser(menu)
    except ValueError as err:  # artifact memakai kontrak label yang berbeda
        log.warning("Artifact model tidak kompatibel (%s); memakai rule-based", err)
        return RuleParser(menu)


parser = _build_parser()


@app.get("/health")
def health() -> dict:
    return {
        "status": "ok",
        "engine": parser.engine,
        "menu_items": len(menu),
        "model": getattr(parser, "card", {}).get("base_model"),
    }


@app.get("/labels")
def labels() -> dict:
    """Dipakai backend dan notebook training agar daftar label tidak kembar."""
    return {"intents": INTENTS, "slot_types": SLOT_TYPES, "bio_tags": BIO_TAGS}


@app.post("/parse", response_model=ParseResponse)
def parse(req: ParseRequest) -> ParseResponse:
    return ParseResponse(**parser.parse(req.text))
