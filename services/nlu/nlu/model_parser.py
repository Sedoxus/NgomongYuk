"""Parser berbasis model terlatih — pengganti RuleParser saat model tersedia.

Bentuk keluarannya sama persis dengan RuleParser, jadi backend tidak perlu
tahu mana yang sedang dipakai. Yang membedakan hanya isi field `engine`.

Model dimuat dari folder hasil `training/src/export.py`:

    nlu-model/
      encoder/        bobot encoder hasil fine-tune
      heads.pt        kepala intent + slot
      tokenizer/
      labels.json     daftar intent dan tag BIO
      model_card.json metrik dan argumen training
"""

from __future__ import annotations

import json
import re
from pathlib import Path

from rapidfuzz import fuzz, process

from .labels import validate_model_labels
from .menu import Menu
from .normalize import normalize, parse_quantity, strip_clitic, tokenize
from .rules import REF_PHRASES

#: Di bawah ini hasilnya ditandai perlu dikonfirmasi ulang ke pelanggan.
CONFIDENCE_THRESHOLD = 0.55
#: Ambang kemiripan saat menautkan teks slot ke item menu (0-100).
MENU_LINK_THRESHOLD = 70

#: Satu huruf atau angka di mana pun dalam span.
_CONTENT_RE = re.compile(r"[^\W_]", re.UNICODE)


def has_content(span: str) -> bool:
    """False untuk span yang isinya hanya tanda baca, seperti "." atau ",".

    Whisper menutup hampir setiap ucapan dengan titik, sementara template data
    latih tidak pernah memuatnya. Token itu jadi token yang belum pernah dilihat
    model saat dilatih, jadi tag yang diberikan untuknya praktis tebakan: kadang
    `B-menu` (memicu low_link lalu membatalkan ucapan), kadang `B-quantity`
    (lolos pemeriksaan lalu merusak jumlah di backend), kadang diabaikan.

    Span seperti itu dibuang sebelum ditautkan, bukan ditautkan lalu diberi skor
    rendah, supaya tidak ada jejaknya sama sekali di hasil parse.
    """
    return bool(_CONTENT_RE.search(span))


class ModelParser:
    """Inferensi intent + slot dari model joint hasil training."""

    engine = "model"

    def __init__(self, model_dir: Path | str, menu: Menu, device: str | None = None) -> None:
        self.dir = Path(model_dir)
        self.menu = menu
        labels = json.loads((self.dir / "labels.json").read_text(encoding="utf-8"))
        self.intents, self.bio_tags = validate_model_labels(labels)

        try:
            import torch
            from transformers import AutoModel, AutoTokenizer
        except ImportError as err:  # torch/transformers are model-only dependencies
            raise ImportError("ModelParser requires torch and transformers") from err

        self._torch = torch
        self.device = torch.device(
            device or ("cuda" if torch.cuda.is_available() else "cpu")
        )

        self.tokenizer = AutoTokenizer.from_pretrained(self.dir / "tokenizer")
        self.encoder = AutoModel.from_pretrained(self.dir / "encoder").to(self.device)
        hidden = self.encoder.config.hidden_size

        heads = self._torch.load(self.dir / "heads.pt", map_location=self.device)
        self.intent_head = self._torch.nn.Linear(hidden, len(self.intents)).to(self.device)
        self.slot_head = self._torch.nn.Linear(hidden, len(self.bio_tags)).to(self.device)
        self.intent_head.load_state_dict(heads["intent_head"])
        self.slot_head.load_state_dict(heads["slot_head"])

        self.encoder.eval()
        self.intent_head.eval()
        self.slot_head.eval()

        card_path = self.dir / "model_card.json"
        self.card = (
            json.loads(card_path.read_text(encoding="utf-8")) if card_path.exists() else {}
        )

        # Daftar bentuk permukaan menu untuk menautkan teks slot ke item DB.
        self._surfaces = [
            (normalize(surface), item)
            for item in menu
            for surface in item.surface_forms
        ]

    # ----- inferensi -----------------------------------------------------------

    def _predict(self, words: list[str]) -> tuple[str, float, list[str]]:
        with self._torch.no_grad():
            encoded = self.tokenizer(
                words,
                is_split_into_words=True,
                truncation=True,
                max_length=64,
                return_tensors="pt",
            )
            word_ids = encoded.word_ids()
            encoded = {k: v.to(self.device) for k, v in encoded.items()}

            hidden = self.encoder(**encoded).last_hidden_state
            intent_logits = self.intent_head(hidden[:, 0])
            slot_logits = self.slot_head(hidden)

            probs = self._torch.softmax(intent_logits, dim=-1)[0]
            best = int(probs.argmax())
            intent = self.intents[best]
            confidence = float(probs[best])

            # Ambil prediksi pada subword pertama tiap kata, seperti saat training.
            slot_ids = slot_logits.argmax(-1)[0].tolist()
            tags = ["O"] * len(words)
            seen: set[int] = set()
            for pos, word_id in enumerate(word_ids):
                if word_id is None or word_id in seen:
                    continue
                seen.add(word_id)
                tags[word_id] = self.bio_tags[slot_ids[pos]]
            return intent, confidence, tags

    # ----- pasca-proses --------------------------------------------------------

    def _link_menu(self, text: str):
        """Cocokkan teks slot menu ke item di katalog.

        Percobaan kedua tanpa klitik "-nya" hanya dijalankan kalau percobaan
        pertama lemah, dan hasilnya hanya dipakai kalau lebih baik. Jadi tautan
        yang sudah persis tidak pernah tergeser, dan ambangnya tidak diturunkan.
        """
        item, score = self._cocokkan(normalize(text))
        if score < 0.9:
            tanpa_klitik = strip_clitic(normalize(text))
            if tanpa_klitik != normalize(text):
                item_lain, score_lain = self._cocokkan(tanpa_klitik)
                if score_lain > score:
                    return item_lain, score_lain
        return item, score

    def _cocokkan(self, text: str):
        match = process.extractOne(
            text,
            [s for s, _ in self._surfaces],
            scorer=fuzz.ratio,
            score_cutoff=MENU_LINK_THRESHOLD,
        )
        if match is None:
            return None, 0.0
        return self._surfaces[match[2]][1], match[1] / 100

    def _slot_value(self, slot: str, text: str):
        """Ubah potongan teks jadi nilai terstruktur + tautan ke menu."""
        if slot == "quantity":
            for token in text.split():
                value = parse_quantity(token)
                if value is not None:
                    return value, None, 1.0
            return text, None, 0.5
        if slot == "menu":
            item, score = self._link_menu(text)
            return (item.name if item else text), item, score
        if slot == "menu_number":
            for token in text.split():
                value = parse_quantity(token)
                if value is not None and value in self.menu.by_number:
                    return value, self.menu.by_number[value], 1.0
            return text, None, 0.5
        if slot == "menu_ref":
            return REF_PHRASES.get(normalize(text), "last"), None, 1.0
        return normalize(text), None, 1.0

    def parse(self, text: str) -> dict:
        normalized = normalize(text)
        words = [w for w in tokenize(normalized) if has_content(w)]
        if not words:
            return {
                "text": text,
                "normalized": normalized,
                "tokens": [],
                "intent": "other",
                "confidence": 0.0,
                "slots": [],
                "tags": [],
                "needs_review": True,
                "engine": self.engine,
            }

        intent, confidence, tags = self._predict(words)

        slots = []
        low_link = False
        start: int | None = None
        kind: str | None = None
        for i, tag in enumerate([*tags, "O"]):
            closing = tag.startswith("B-") or tag == "O" or (
                tag.startswith("I-") and tag[2:] != kind
            )
            if closing and kind is not None and start is not None:
                span_text = " ".join(words[start:i])
                if has_content(span_text):
                    value, item, score = self._slot_value(kind, span_text)
                    if kind == "menu" and score < 0.9:
                        low_link = True
                    slots.append(
                        {
                            "type": kind,
                            "value": value,
                            "score": round(score, 3),
                            "start": start,
                            "end": i,
                            "menu_item_id": item.id if item and hasattr(item, "id") else None,
                            "display_number": item.display_number if item else None,
                        }
                    )
                start, kind = None, None
            if tag.startswith("B-"):
                start, kind = i, tag[2:]

        return {
            "text": text,
            "normalized": normalized,
            "tokens": words,
            "intent": intent,
            "confidence": round(confidence, 4),
            "slots": slots,
            "tags": tags,
            "needs_review": confidence < CONFIDENCE_THRESHOLD or low_link,
            "engine": self.engine,
        }
