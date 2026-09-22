"""Generator dataset intent + slot untuk pemesanan drive-thru.

Alur: template -> potongan (teks, slot) -> token + tag BIO -> noise ASR.
Noise diterapkan per token supaya penomoran tag tidak pernah bergeser.
"""

from __future__ import annotations

import random
import re
from dataclasses import asdict, dataclass

from .labels import INTENTS
from .menu import Menu, MenuItem
from .normalize import FILLERS, normalize, quantity_to_words, tokenize
from .templates import CODE_MIX, CONJ, LEADS, POLITE, REFS, TAILS, TEMPLATES

PLACEHOLDER_RE = re.compile(r"\{(\w+)\}")
SLOT_PLACEHOLDERS = {"qty", "menu", "variant", "num", "ref"}
SLOT_NAME = {
    "qty": "quantity",
    "menu": "menu",
    "variant": "variant",
    "num": "menu_number",
    "ref": "menu_ref",
}

#: Pasangan kata yang sering tertukar di hasil ASR bahasa Indonesia.
ASR_CONFUSIONS: dict[str, tuple[str, ...]] = {
    "dua": ("tua", "duo"),
    "tiga": ("tiba", "tika"),
    "empat": ("hempat", "empet"),
    "lima": ("limat", "rima"),
    "enam": ("anam", "enem"),
    "tujuh": ("tuju", "tujoh"),
    "delapan": ("dlapan", "delepan"),
    "sembilan": ("sembilat", "sembelan"),
    "pedas": ("pedes", "padas"),
    "crispy": ("krispi", "kripsi", "crispi"),
    "yogurt": ("yoghurt", "yogut"),
    "sundae": ("sunday", "sandae"),
    "smoothie": ("smuti", "smoothy"),
    "nomor": ("nomer", "nomo"),
    "tanpa": ("tampa", "tanpa"),
    "es": ("as", "es"),
}


@dataclass
class Sample:
    text: str
    tokens: list[str]
    intent: str
    tags: list[str]
    noisy: bool
    code_mixed: bool


class DatasetGenerator:
    def __init__(self, menu: Menu, seed: int = 42) -> None:
        self.menu = menu
        self.rng = random.Random(seed)

    # ----- pengisi placeholder -------------------------------------------------

    def _menu_surface(self) -> tuple[str, MenuItem]:
        item = self.rng.choice(self.menu.items)
        return self.rng.choice(item.surface_forms), item

    def _variant_for(self, item: MenuItem | None) -> str:
        pool = item.variants if item and item.variants else self.menu.all_variants()
        return self.rng.choice(pool) if pool else "pedas"

    def _fill(self, name: str, last_item: MenuItem | None) -> tuple[str, MenuItem | None]:
        """Mengembalikan (teks, item menu yang dipakai bila ada)."""
        if name == "qty":
            n = self.rng.choices(
                [1, 2, 3, 4, 5, 6, 10], weights=[35, 28, 15, 8, 6, 4, 4]
            )[0]
            # Kadang orang menyebut angka, kadang kata.
            text = str(n) if self.rng.random() < 0.25 else quantity_to_words(n)
            return text, last_item
        if name == "menu":
            surface, item = self._menu_surface()
            return surface, item
        if name == "variant":
            return self._variant_for(last_item), last_item
        if name == "num":
            item = self.rng.choice(self.menu.items)
            word = (
                str(item.display_number)
                if self.rng.random() < 0.3
                else quantity_to_words(item.display_number)
            )
            prefix = self.rng.choice(("nomor", "no", "nomer"))
            return f"{prefix} {word}", item
        if name == "ref":
            return self.rng.choice(REFS), last_item
        if name == "lead":
            return self.rng.choice(LEADS), last_item
        if name == "tail":
            return self.rng.choice(TAILS), last_item
        if name == "polite":
            return self.rng.choice(POLITE), last_item
        if name == "conj":
            return self.rng.choice(CONJ), last_item
        if name == "filler":
            return self.rng.choice(FILLERS), last_item
        return "", last_item

    # ----- perakitan -----------------------------------------------------------

    def _render(self, template: str) -> list[tuple[str, str | None]]:
        """Template -> daftar (teks, nama slot atau None)."""
        chunks: list[tuple[str, str | None]] = []
        last_item: MenuItem | None = None
        pos = 0
        for match in PLACEHOLDER_RE.finditer(template):
            literal = template[pos : match.start()]
            if literal.strip():
                chunks.append((literal.strip(), None))
            name = match.group(1)
            text, last_item = self._fill(name, last_item)
            if text:
                slot = SLOT_NAME.get(name) if name in SLOT_PLACEHOLDERS else None
                chunks.append((text, slot))
            pos = match.end()
        tail = template[pos:]
        if tail.strip():
            chunks.append((tail.strip(), None))
        return chunks

    def _to_bio(self, chunks: list[tuple[str, str | None]]) -> tuple[list[str], list[str]]:
        tokens: list[str] = []
        tags: list[str] = []
        for text, slot in chunks:
            part = tokenize(normalize(text))
            if not part:
                continue
            tokens.extend(part)
            if slot is None:
                tags.extend(["O"] * len(part))
            else:
                tags.append(f"B-{slot}")
                tags.extend([f"I-{slot}"] * (len(part) - 1))
        return tokens, tags

    # ----- variasi -------------------------------------------------------------

    def _apply_code_mix(self, tokens: list[str], tags: list[str]) -> tuple[list[str], list[str], bool]:
        """Ganti satu frasa Indonesia dengan padanan Inggris (hanya di token O)."""
        joined = " ".join(tokens)
        self.rng.shuffle(pairs := list(CODE_MIX))
        for ind, eng in pairs:
            idx = joined.find(ind)
            if idx == -1:
                continue
            start = len(joined[:idx].split())
            span = len(ind.split())
            if any(t != "O" for t in tags[start : start + span]):
                continue
            eng_tokens = eng.split()
            tokens = tokens[:start] + eng_tokens + tokens[start + span :]
            tags = tags[:start] + ["O"] * len(eng_tokens) + tags[start + span :]
            return tokens, tags, True
        return tokens, tags, False

    def _apply_noise(self, tokens: list[str], tags: list[str]) -> tuple[list[str], list[str], bool]:
        """Simulasi kesalahan ASR: salah dengar, kata terpotong, kata hilang."""
        out_tokens: list[str] = []
        out_tags: list[str] = []
        changed = False
        drops = 0
        # Maksimal satu kata boleh hilang: kalau terlalu banyak dibuang,
        # kalimatnya berubah makna dan labelnya jadi salah.
        for token, tag in zip(tokens, tags):
            roll = self.rng.random()
            if token in ASR_CONFUSIONS and roll < 0.30:
                out_tokens.append(self.rng.choice(ASR_CONFUSIONS[token]))
                out_tags.append(tag)
                changed = True
                continue
            if tag == "O" and roll < 0.06 and drops == 0 and len(tokens) > 2:
                drops += 1
                changed = True
                continue
            if len(token) > 4 and roll < 0.05:  # kata terpotong
                out_tokens.append(token[: max(3, len(token) - 2)])
                out_tags.append(tag)
                changed = True
                continue
            out_tokens.append(token)
            out_tags.append(tag)
        if not out_tokens:  # jangan sampai kalimat jadi kosong
            return tokens, tags, False
        return out_tokens, out_tags, changed

    # ----- API publik ----------------------------------------------------------

    def _pick_template(self, intent: str, ref_rate: float) -> str:
        """Pilih template, dengan porsi minimum untuk yang memakai rujukan.

        Tanpa ini slot `menu_ref` tenggelam: hanya sebagian kecil template yang
        memakainya, sehingga modelnya tidak pernah punya cukup contoh untuk
        belajar "yang tadi" atau "yang pertama".
        """
        templates = TEMPLATES[intent]
        with_ref = [t for t in templates if "{ref}" in t]
        if with_ref and self.rng.random() < ref_rate:
            return self.rng.choice(with_ref)
        return self.rng.choice(templates)

    def sample(
        self,
        intent: str,
        noise_rate: float,
        code_mix_rate: float,
        ref_rate: float = 0.0,
    ) -> Sample:
        template = self._pick_template(intent, ref_rate)
        tokens, tags = self._to_bio(self._render(template))

        code_mixed = False
        if self.rng.random() < code_mix_rate:
            tokens, tags, code_mixed = self._apply_code_mix(tokens, tags)

        noisy = False
        if self.rng.random() < noise_rate:
            tokens, tags, noisy = self._apply_noise(tokens, tags)

        return Sample(
            text=" ".join(tokens),
            tokens=tokens,
            intent=intent,
            tags=tags,
            noisy=noisy,
            code_mixed=code_mixed,
        )

    def generate(
        self,
        total: int,
        noise_rate: float = 0.35,
        code_mix_rate: float = 0.20,
        ref_rate: float = 0.35,
        weights: dict[str, float] | None = None,
    ) -> list[Sample]:
        """Hasilkan `total` kalimat dengan distribusi intent sesuai bobot.

        Kuota dihitung per intent lebih dulu, karena intent tanpa slot (mis.
        `confirm_order`) hanya punya sedikit bentuk unik; kalau dedup berlaku
        global, intent itu akan tersisih dan datasetnya jadi timpang. Setelah
        bentuk uniknya habis, pengulangan diizinkan — di dunia nyata "cukup"
        dan "iya" memang diucapkan berulang-ulang.
        """
        weights = weights or DEFAULT_INTENT_WEIGHTS
        pool = [i for i in INTENTS if i in TEMPLATES]
        total_weight = sum(weights.get(i, 1.0) for i in pool)

        samples: list[Sample] = []
        for intent in pool:
            quota = max(1, round(total * weights.get(intent, 1.0) / total_weight))
            seen: set[str] = set()
            produced = 0
            attempts = 0
            budget = quota * 40
            while produced < quota:
                attempts += 1
                s = self.sample(intent, noise_rate, code_mix_rate, ref_rate)
                if not s.tokens:
                    continue
                exhausted = attempts > budget
                if s.text in seen and not exhausted:
                    continue
                seen.add(s.text)
                samples.append(s)
                produced += 1

        self.rng.shuffle(samples)
        return samples


#: add_order paling sering muncul di dunia nyata; intent lain menyusul.
DEFAULT_INTENT_WEIGHTS: dict[str, float] = {
    "add_order": 5.0,
    "query_menu": 1.6,
    "update_quantity": 1.3,
    "update_variant": 1.2,
    "remove_item": 1.2,
    "confirm_order": 1.2,
    "recommendation": 1.0,
    "order_summary": 1.0,
    "greeting": 0.8,
    "repeat": 0.8,
    "cancel_order": 0.6,
    "other": 0.8,
}


def to_dict(sample: Sample) -> dict:
    return asdict(sample)
