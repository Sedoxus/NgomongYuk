"""Ukur parser rule-based di split test — baseline pembanding untuk model.

    python scripts/eval_rules.py --data data/generated/test.jsonl
"""

from __future__ import annotations

import argparse
import json
import sys
import time
from collections import Counter
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from nlu.menu import load_menu  # noqa: E402
from nlu.rules import RuleParser  # noqa: E402


def spans_from_tags(tokens: list[str], tags: list[str]) -> set[tuple[str, int, int]]:
    """Tag BIO -> himpunan span (tipe, awal, akhir) untuk hitung F1."""
    spans: set[tuple[str, int, int]] = set()
    start, kind = None, None
    for i, tag in enumerate([*tags, "O"]):
        if tag.startswith("B-") or tag == "O" or (tag.startswith("I-") and tag[2:] != kind):
            if kind is not None and start is not None:
                spans.add((kind, start, i))
            start, kind = (i, tag[2:]) if tag.startswith("B-") else (None, None)
    return spans


def main() -> None:
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--data", type=Path, default=Path("data/generated/test.jsonl"))
    args = p.parse_args()

    rows = [json.loads(line) for line in args.data.open(encoding="utf-8")]
    parser = RuleParser(load_menu())

    intent_hits = 0
    exact = 0
    tp = fp = fn = 0
    confusion: Counter[tuple[str, str]] = Counter()

    start = time.perf_counter()
    for row in rows:
        pred = parser.parse(row["text"])
        gold_intent, pred_intent = row["intent"], pred["intent"]
        if gold_intent == pred_intent:
            intent_hits += 1
        else:
            confusion[(gold_intent, pred_intent)] += 1

        gold_spans = spans_from_tags(row["tokens"], row["tags"])
        pred_spans = spans_from_tags(pred["tokens"], pred["tags"])
        tp += len(gold_spans & pred_spans)
        fp += len(pred_spans - gold_spans)
        fn += len(gold_spans - pred_spans)
        if gold_intent == pred_intent and gold_spans == pred_spans:
            exact += 1
    elapsed = time.perf_counter() - start

    n = len(rows)
    precision = tp / (tp + fp) if tp + fp else 0.0
    recall = tp / (tp + fn) if tp + fn else 0.0
    f1 = 2 * precision * recall / (precision + recall) if precision + recall else 0.0

    print(f"n = {n}   ({elapsed / n * 1000:.2f} ms/kalimat)")
    print(f"intent accuracy : {intent_hits / n:.4f}")
    print(f"slot precision  : {precision:.4f}")
    print(f"slot recall     : {recall:.4f}")
    print(f"slot F1         : {f1:.4f}")
    print(f"exact match     : {exact / n:.4f}")
    if confusion:
        print("\nkesalahan intent terbanyak (gold -> pred):")
        for (gold, pred_i), count in confusion.most_common(8):
            print(f"  {gold:<18} -> {pred_i:<18} {count}")


if __name__ == "__main__":
    main()
