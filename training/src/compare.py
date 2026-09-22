"""Kumpulkan metrics.json dari beberapa run jadi satu tabel Markdown.

    python -m src.compare --runs runs --out runs/comparison.md
"""

from __future__ import annotations

import argparse
import json
from pathlib import Path

COLUMNS = [
    ("model", "Model"),
    ("intent_accuracy", "Intent acc"),
    ("slot_f1", "Slot F1"),
    ("exact_match", "Exact match"),
    ("latency_p50", "Latensi p50 (ms)"),
    ("params", "Param dilatih"),
    ("minutes", "Waktu latih (mnt)"),
]


def main() -> None:
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--runs", type=Path, default=Path("runs"))
    p.add_argument("--out", type=Path, default=None)
    args = p.parse_args()

    rows = []
    for metrics_path in sorted(args.runs.glob("*/metrics.json")):
        m = json.loads(metrics_path.read_text(encoding="utf-8"))
        rows.append(
            {
                "model": m["model"],
                "intent_accuracy": m["test"]["intent_accuracy"],
                "slot_f1": m["test"]["slot_f1"],
                "exact_match": m["test"]["exact_match"],
                "latency_p50": m["latency_ms"]["p50"],
                "params": f"{m['trainable_parameters'] / 1e6:.0f}M",
                "minutes": round(m["train_seconds"] / 60, 1),
            }
        )
    if not rows:
        print(f"Tidak ada metrics.json di {args.runs}")
        return

    rows.sort(key=lambda r: r["exact_match"], reverse=True)
    header = "| " + " | ".join(label for _, label in COLUMNS) + " |"
    sep = "| " + " | ".join("---" for _ in COLUMNS) + " |"
    lines = [header, sep]
    for row in rows:
        lines.append("| " + " | ".join(str(row[key]) for key, _ in COLUMNS) + " |")

    table = "\n".join(lines)
    print(table)
    if args.out:
        args.out.write_text(table + "\n", encoding="utf-8")
        print(f"\nDitulis ke {args.out}")


if __name__ == "__main__":
    main()
