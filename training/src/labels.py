"""Daftar label dibaca dari meta.json dataset, bukan di-hardcode.

Tujuannya supaya folder training ini berdiri sendiri: ia tidak mengimpor apa
pun dari services/nlu. Label ikut dibundel bersama model saat diekspor, jadi
service yang memakainya tidak perlu tahu asal-usulnya.
"""

from __future__ import annotations

import json
from dataclasses import dataclass
from pathlib import Path


@dataclass(frozen=True)
class LabelSet:
    intents: list[str]
    bio_tags: list[str]

    @classmethod
    def from_meta(cls, meta_path: Path | str) -> "LabelSet":
        meta = json.loads(Path(meta_path).read_text(encoding="utf-8"))
        return cls(intents=list(meta["intents"]), bio_tags=list(meta["bio_tags"]))

    @classmethod
    def from_json(cls, path: Path | str) -> "LabelSet":
        raw = json.loads(Path(path).read_text(encoding="utf-8"))
        return cls(intents=list(raw["intents"]), bio_tags=list(raw["bio_tags"]))

    def save(self, path: Path | str) -> None:
        Path(path).write_text(
            json.dumps(
                {"intents": self.intents, "bio_tags": self.bio_tags},
                ensure_ascii=False,
                indent=2,
            ),
            encoding="utf-8",
        )

    @property
    def intent_to_id(self) -> dict[str, int]:
        return {name: i for i, name in enumerate(self.intents)}

    @property
    def tag_to_id(self) -> dict[str, int]:
        return {tag: i for i, tag in enumerate(self.bio_tags)}

    @property
    def id_to_intent(self) -> dict[int, str]:
        return dict(enumerate(self.intents))

    @property
    def id_to_tag(self) -> dict[int, str]:
        return dict(enumerate(self.bio_tags))

    @property
    def num_intents(self) -> int:
        return len(self.intents)

    @property
    def num_tags(self) -> int:
        return len(self.bio_tags)
