"""Bangun dataset intent + slot dan tulis ke JSONL.

Contoh:
    python scripts/generate_dataset.py --total 12000 --out data/generated
"""

from __future__ import annotations

import argparse
import json
import sys
from collections import Counter
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from nlu.generator import DatasetGenerator, Sample, to_dict  # noqa: E402
from nlu.labels import BIO_TAGS, INTENTS  # noqa: E402
from nlu.menu import load_menu  # noqa: E402


def split(samples: list[Sample], ratios: tuple[float, float, float]) -> dict[str, list[Sample]]:
    """Split stratified per intent supaya tiap bagian punya semua intent."""
    by_intent: dict[str, list[Sample]] = {}
    for s in samples:
        by_intent.setdefault(s.intent, []).append(s)

    out: dict[str, list[Sample]] = {"train": [], "val": [], "test": []}
    for group in by_intent.values():
        n = len(group)
        n_train = int(n * ratios[0])
        n_val = int(n * ratios[1])
        out["train"] += group[:n_train]
        out["val"] += group[n_train : n_train + n_val]
        out["test"] += group[n_train + n_val :]
    return out


def write_jsonl(path: Path, samples: list[Sample]) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    with path.open("w", encoding="utf-8") as f:
        for s in samples:
            f.write(json.dumps(to_dict(s), ensure_ascii=False) + "\n")


def main() -> None:
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--total", type=int, default=12000)
    p.add_argument("--seed", type=int, default=42)
    p.add_argument("--noise-rate", type=float, default=0.35, help="porsi kalimat bernoise ASR")
    p.add_argument("--code-mix-rate", type=float, default=0.20)
    p.add_argument(
        "--ref-rate",
        type=float,
        default=0.35,
        help="porsi template rujukan ('yang tadi') pada intent yang punya",
    )
    p.add_argument("--out", type=Path, default=Path("data/generated"))
    p.add_argument("--menu", type=Path, default=None)
    args = p.parse_args()

    menu = load_menu(str(args.menu)) if args.menu else load_menu()
    gen = DatasetGenerator(menu, seed=args.seed)
    samples = gen.generate(
        args.total, args.noise_rate, args.code_mix_rate, args.ref_rate
    )

    parts = split(samples, (0.8, 0.1, 0.1))
    for name, rows in parts.items():
        write_jsonl(args.out / f"{name}.jsonl", rows)

    meta = {
        "total": len(samples),
        "requested": args.total,
        "seed": args.seed,
        "noise_rate": args.noise_rate,
        "code_mix_rate": args.code_mix_rate,
        "ref_rate": args.ref_rate,
        "menu_items": len(menu),
        "intents": INTENTS,
        "bio_tags": BIO_TAGS,
        "counts": {k: len(v) for k, v in parts.items()},
        "intent_distribution": dict(Counter(s.intent for s in samples).most_common()),
        "slot_distribution": dict(
            Counter(
                tag[2:] for s in samples for tag in s.tags if tag.startswith("B-")
            ).most_common()
        ),
        "noisy": sum(s.noisy for s in samples),
        "code_mixed": sum(s.code_mixed for s in samples),
    }
    (args.out / "meta.json").write_text(
        json.dumps(meta, ensure_ascii=False, indent=2), encoding="utf-8"
    )

    print(f"Dataset ditulis ke {args.out}")
    print(f"  total      : {len(samples)} (diminta {args.total})")
    print(f"  split      : {meta['counts']}")
    print(f"  noise ASR  : {meta['noisy']}  campur kode: {meta['code_mixed']}")
    print("  intent     :")
    for intent, count in meta["intent_distribution"].items():
        print(f"    {intent:<18} {count}")
    print("  slot       :")
    for slot, count in meta["slot_distribution"].items():
        print(f"    {slot:<18} {count}")


if __name__ == "__main__":
    main()
