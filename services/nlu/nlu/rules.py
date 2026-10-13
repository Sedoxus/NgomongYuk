"""Parser rule-based — stub yang menggantikan model sampai model siap.

Bukan pengganti permanen: ini dipakai supaya backend bisa dibangun lebih dulu,
dan nanti jadi baseline pembanding di laporan. Urutannya: cari slot dulu
(menu, jumlah, varian, nomor, rujukan), baru tentukan intent dari kata kunci
plus slot yang ketemu.
"""

from __future__ import annotations

from dataclasses import dataclass

from rapidfuzz import fuzz

from .labels import SLOT_TYPES
from .menu import Menu, MenuItem
from .normalize import normalize, parse_quantity, tokenize

#: Ambang kemiripan nama menu (0-100). Di bawah ini dianggap bukan menu.
MENU_MATCH_THRESHOLD = 82
#: Di bawah ambang ini kita tandai needs_review meski tetap dipakai.
MENU_REVIEW_THRESHOLD = 90

NUMBER_PREFIXES = ("nomor", "nomer", "no")

#: Frasa rujukan -> makna. Frasa terpanjang dicocokkan lebih dulu, supaya
#: "yang pertama tadi" tidak terpotong jadi "yang pertama".
REF_PHRASES: dict[str, str] = {
    "yang nomor satu tadi": "first",
    "yang pertama tadi": "first",
    "yang terakhir tadi": "last",
    "yang paling bawah": "last",
    "pesanan pertama": "first",
    "pesanan terakhir": "last",
    "item pertama": "first",
    "item terakhir": "last",
    "yang sebelumnya": "previous",
    "yang terakhir": "last",
    "yang barusan": "last",
    "yang pertama": "first",
    "yang ketiga": "third",
    "yang kedua": "second",
    "yang di atas": "first",
    "yang tadi": "last",
}

VARIANT_KEYWORDS: tuple[str, ...] = (
    "manis",
    "pedas",
    "pedes",
    "original",
    "tanpa es",
    "tanpa gula",
    "tanpa tulang",
    "tanpa topping",
    "tanpa kacang",
    "less sugar",
    "less ice",
    "extra saus",
    "extra mangga",
    "extra susu",
    "dingin",
    "hangat",
    # Varian yang diucapkan dalam bahasa Inggris.
    "no ice",
    "no sugar",
    "extra sauce",
    "spicy",
)

#: Jawaban afirmatif lisan, termasuk salah dengar ASR yang khas ("ia" untuk "iya").
AFFIRMATIVE_WORDS: frozenset[str] = frozenset(
    {"iya", "ya", "ia", "yaa", "iyaa", "yes", "oke", "ok", "betul", "benar", "bener", "sip"}
)
#: Kata yang boleh menyertai jawaban afirmatif saat pelanggan minta dikirim.
SEND_WORDS: frozenset[str] = frozenset(
    {"kirim", "kirimin", "kirimkan", "sekarang", "aja", "saja", "dong", "lanjut", "proses", "bayar"}
)


def _is_confirmation(words: list[str]) -> bool:
    """'iya', 'ya, kirim', 'Ia,kirim', 'iya kirim dong' -> True.

    Kata lain di luar daftar membatalkan konfirmasi, supaya 'iya tapi ubah ...'
    tetap diperlakukan sebagai perintah ubah, bukan konfirmasi.
    """
    if not words or words[0] not in AFFIRMATIVE_WORDS:
        return False
    rest = words[1:]
    return len(rest) <= 3 and all(word in SEND_WORDS for word in rest)


#: Kata kunci penentu intent. Urutan penting: yang lebih spesifik lebih dulu.
INTENT_KEYWORDS: tuple[tuple[str, tuple[str, ...]], ...] = (
    ("cancel_order", ("batalin semua", "batal semua", "batal pesanan", "batalin pesanan", "batalkan pesanan", "batalin pesanannya", "batalkan pesanannya", "hapus semua", "nggak jadi semua", "ulang dari awal", "reset")),
    ("repeat", ("bisa diulang", "tolong ulangi", "ulangi", "nggak kedengeran", "kurang jelas", "apa tadi")),
    (
        "order_summary",
        (
            "totalnya",
            "berapa semuanya",
            "pesanan saya",
            "bacain pesanan",
            "bacakan pesanan",
            "cek pesanan",
            "udah bener",
        ),
    ),
    ("confirm_order", ("itu aja", "itu saja", "cukup", "udah itu", "sudah itu", "ya benar", "iya betul", "oke lanjut", "lanjut bayar", "fix", "that's all", "thats all")),
    ("recommendation", ("rekomendasi", "enaknya", "paling laris", "andalan", "saran", "yang murah", "yang seger", "yang manis")),
    ("remove_item", ("hapus", "batalin", "batal", "nggak jadi", "buang", "dihapus")),
    ("update_quantity", ("jadiin", "jadi", "ubah", "kurangi", "tambah")),
    ("update_note", ("ganti", "ubah")),
    ("query_menu", ("menunya", "menu apa", "ada menu", "how much", "berapa harganya", "harga", "masih ada", "habis", "promo", "bedanya")),
    ("greeting", ("halo", "hai", "selamat pagi", "selamat siang", "selamat malam", "permisi", "assalamualaikum")),
    ("add_order", ("pesan", "mau", "minta", "order", "tambahin", "sekalian", "tolong", "i want", "can i get", "add")),
)


@dataclass
class _Span:
    slot: str
    start: int
    end: int
    value: str | int
    score: float
    item: MenuItem | None = None


class RuleParser:
    """Parser deterministik berbasis kamus menu + kata kunci."""

    engine = "rules"

    def __init__(self, menu: Menu) -> None:
        self.menu = menu
        # (bentuk ternormalisasi, token, item) untuk semua nama & alias.
        self._surfaces: list[tuple[str, list[str], MenuItem]] = []
        for item in menu:
            for surface in item.surface_forms:
                norm = normalize(surface)
                self._surfaces.append((norm, tokenize(norm), item))
        # Cocokkan frasa terpanjang lebih dulu ("mango yogurt" sebelum "yogurt").
        self._surfaces.sort(key=lambda s: len(s[1]), reverse=True)
        self._variants = sorted(
            ((normalize(v), tokenize(normalize(v))) for v in VARIANT_KEYWORDS),
            key=lambda s: len(s[1]),
            reverse=True,
        )

    # ----- pencarian slot ------------------------------------------------------

    def _find_menus(self, tokens: list[str], taken: list[bool]) -> list[_Span]:
        spans: list[_Span] = []
        for surface_norm, surface_tokens, item in self._surfaces:
            width = len(surface_tokens)
            for i in range(len(tokens) - width + 1):
                if any(taken[i : i + width]):
                    continue
                window = " ".join(tokens[i : i + width])
                score = fuzz.ratio(window, surface_norm)
                if score < MENU_MATCH_THRESHOLD:
                    continue
                for j in range(i, i + width):
                    taken[j] = True
                spans.append(
                    _Span("menu", i, i + width, item.name, score / 100, item)
                )
        return spans

    def _find_numbers(self, tokens: list[str], taken: list[bool]) -> list[_Span]:
        spans: list[_Span] = []
        for i, token in enumerate(tokens):
            if taken[i] or token not in NUMBER_PREFIXES:
                continue
            if i + 1 >= len(tokens) or taken[i + 1]:
                continue
            value = parse_quantity(tokens[i + 1])
            if value is None or value not in self.menu.by_number:
                continue
            taken[i] = taken[i + 1] = True
            item = self.menu.by_number[value]
            spans.append(_Span("menu_number", i, i + 2, value, 1.0, item))
        return spans

    def _find_refs(self, tokens: list[str], taken: list[bool]) -> list[_Span]:
        spans: list[_Span] = []
        for phrase, kind in sorted(
            REF_PHRASES.items(), key=lambda kv: len(kv[0].split()), reverse=True
        ):
            parts = phrase.split()
            width = len(parts)
            for i in range(len(tokens) - width + 1):
                if any(taken[i : i + width]) or tokens[i : i + width] != parts:
                    continue
                for j in range(i, i + width):
                    taken[j] = True
                spans.append(_Span("menu_ref", i, i + width, kind, 1.0))
        return spans

    def _find_variants(self, tokens: list[str], taken: list[bool]) -> list[_Span]:
        spans: list[_Span] = []
        for variant_norm, variant_tokens in self._variants:
            width = len(variant_tokens)
            for i in range(len(tokens) - width + 1):
                if any(taken[i : i + width]) or tokens[i : i + width] != variant_tokens:
                    continue
                for j in range(i, i + width):
                    taken[j] = True
                spans.append(_Span("variant", i, i + width, variant_norm, 1.0))
        return spans

    def _find_quantities(self, tokens: list[str], taken: list[bool]) -> list[_Span]:
        spans: list[_Span] = []
        for i, token in enumerate(tokens):
            if taken[i]:
                continue
            value = parse_quantity(token)
            if value is None:
                continue
            taken[i] = True
            spans.append(_Span("quantity", i, i + 1, value, 1.0))
        return spans

    # ----- intent --------------------------------------------------------------

    def _classify(self, text: str, spans: list[_Span]) -> tuple[str, float]:
        words = [token for token in tokenize(text) if token.isalnum()]
        if _is_confirmation(words):
            return "confirm_order", 0.9

        kinds = {s.slot for s in spans}
        has_target = bool(kinds & {"menu", "menu_number", "menu_ref"})

        for intent, keywords in INTENT_KEYWORDS:
            hit = next((k for k in keywords if k in text), None)
            if hit is None:
                continue
            # Kata kunci yang ambigu perlu dukungan slot.
            if intent == "update_quantity" and "quantity" not in kinds:
                continue
            if intent == "update_note" and "variant" not in kinds:
                continue
            if intent == "remove_item" and not has_target:
                return "cancel_order", 0.6
            if intent == "add_order" and not has_target:
                continue
            confidence = 0.9 if len(hit.split()) > 1 else 0.8
            return intent, confidence

        # Tanpa kata kunci: tebak dari kombinasi slot.
        if "quantity" in kinds and has_target:
            return "add_order", 0.75
        if "variant" in kinds and has_target:
            return "update_note", 0.6
        if has_target:
            return "query_menu", 0.5
        return "other", 0.4

    # ----- API -----------------------------------------------------------------

    def parse(self, text: str) -> dict:
        normalized = normalize(text)
        tokens = tokenize(normalized)
        taken = [False] * len(tokens)

        spans: list[_Span] = []
        # Konfirmasi ("oke kirim aja") tidak membawa menu. Tanpa pengecualian ini,
        # kemiripan fuzzy "oke" ke "Coca-Cola" memicu needs_review.
        if not _is_confirmation([t for t in tokens if t.isalnum()]):
            # Rujukan lebih dulu: frasa seperti "yang nomor satu tadi" mengandung
            # "nomor satu", jadi kalau nomor dicari duluan rujukannya terpotong.
            spans += self._find_refs(tokens, taken)
            spans += self._find_numbers(tokens, taken)  # "nomor empat" sebelum angka lepas
            spans += self._find_menus(tokens, taken)
            spans += self._find_variants(tokens, taken)
            spans += self._find_quantities(tokens, taken)
        spans.sort(key=lambda s: s.start)

        intent, confidence = self._classify(normalized, spans)

        tags = ["O"] * len(tokens)
        slots = []
        low_match = False
        for span in spans:
            tags[span.start] = f"B-{span.slot}"
            for j in range(span.start + 1, span.end):
                tags[j] = f"I-{span.slot}"
            if span.slot == "menu" and span.score * 100 < MENU_REVIEW_THRESHOLD:
                low_match = True
            slots.append(
                {
                    "type": span.slot,
                    "value": span.value,
                    "score": round(span.score, 3),
                    "start": span.start,
                    "end": span.end,
                    "menu_item_id": None,
                    "display_number": span.item.display_number if span.item else None,
                }
            )

        return {
            "text": text,
            "normalized": normalized,
            "tokens": tokens,
            "intent": intent,
            "confidence": confidence,
            "slots": slots,
            "tags": tags,
            "needs_review": confidence < 0.7 or low_match,
            "engine": self.engine,
        }


__all__ = ["RuleParser", "SLOT_TYPES"]
