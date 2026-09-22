"""Pemuat menu.

Menu adalah satu sumber kebenaran untuk generator dataset maupun parser: nama,
alias, nomor, dan varian harus persis sama dengan isi tabel `menu_items` di
database, supaya "nomor empat" berarti barang yang sama di semua layar.
"""

from __future__ import annotations

import json
from dataclasses import dataclass, field
from functools import lru_cache
from pathlib import Path

DEFAULT_MENU_PATH = Path(__file__).resolve().parent.parent / "data" / "menu.json"


@dataclass(frozen=True)
class MenuItem:
    display_number: int
    name: str
    category: str
    price_rupiah: int
    aliases: tuple[str, ...] = ()
    tags: tuple[str, ...] = ()
    variants: tuple[str, ...] = ()

    @property
    def surface_forms(self) -> tuple[str, ...]:
        """Nama resmi + semua alias — semua cara orang menyebut item ini."""
        return (self.name, *self.aliases)


@dataclass(frozen=True)
class Menu:
    items: tuple[MenuItem, ...]
    by_number: dict[int, MenuItem] = field(default_factory=dict)

    @classmethod
    def load(cls, path: Path | str = DEFAULT_MENU_PATH) -> "Menu":
        raw = json.loads(Path(path).read_text(encoding="utf-8"))
        items = tuple(
            MenuItem(
                display_number=it["displayNumber"],
                name=it["name"],
                category=it["category"],
                price_rupiah=it["priceRupiah"],
                aliases=tuple(it.get("aliases", ())),
                tags=tuple(it.get("tags", ())),
                variants=tuple(it.get("variants", ())),
            )
            for it in raw["items"]
        )
        return cls(items=items, by_number={i.display_number: i for i in items})

    def __iter__(self):
        return iter(self.items)

    def __len__(self) -> int:
        return len(self.items)

    def all_variants(self) -> tuple[str, ...]:
        seen: list[str] = []
        for item in self.items:
            for v in item.variants:
                if v not in seen:
                    seen.append(v)
        return tuple(seen)


@lru_cache(maxsize=4)
def load_menu(path: str = str(DEFAULT_MENU_PATH)) -> Menu:
    return Menu.load(path)
