"""Metrik: intent accuracy, slot F1 tingkat span, dan exact match.

Slot F1 dihitung per span (bukan per token) supaya "B-menu I-menu" yang
tebakannya benar sebagian tidak dihitung setengah benar — sesuai konvensi
CoNLL yang dipakai IndoNLU.
"""

from __future__ import annotations

from collections import Counter


def spans_from_tags(tags: list[str]) -> set[tuple[str, int, int]]:
    """['B-menu','I-menu','O'] -> {('menu', 0, 2)}"""
    spans: set[tuple[str, int, int]] = set()
    start: int | None = None
    kind: str | None = None
    for i, tag in enumerate([*tags, "O"]):
        if tag.startswith("B-") or tag == "O" or (tag.startswith("I-") and tag[2:] != kind):
            if kind is not None and start is not None:
                spans.add((kind, start, i))
            if tag.startswith("B-"):
                start, kind = i, tag[2:]
            else:
                start, kind = None, None
    return spans


def prf(tp: int, fp: int, fn: int) -> tuple[float, float, float]:
    precision = tp / (tp + fp) if tp + fp else 0.0
    recall = tp / (tp + fn) if tp + fn else 0.0
    f1 = 2 * precision * recall / (precision + recall) if precision + recall else 0.0
    return precision, recall, f1


def compute_metrics(
    gold_intents: list[str],
    pred_intents: list[str],
    gold_tags: list[list[str]],
    pred_tags: list[list[str]],
) -> dict:
    n = len(gold_intents)
    intent_hits = sum(g == p for g, p in zip(gold_intents, pred_intents))

    tp = fp = fn = 0
    per_type: dict[str, Counter] = {}
    exact = 0
    for gi, pi, gt, pt in zip(gold_intents, pred_intents, gold_tags, pred_tags):
        gold_spans = spans_from_tags(gt)
        pred_spans = spans_from_tags(pt)
        tp += len(gold_spans & pred_spans)
        fp += len(pred_spans - gold_spans)
        fn += len(gold_spans - pred_spans)
        for kind, *_ in gold_spans | pred_spans:
            per_type.setdefault(kind, Counter())
        for span in gold_spans & pred_spans:
            per_type[span[0]]["tp"] += 1
        for span in pred_spans - gold_spans:
            per_type[span[0]]["fp"] += 1
        for span in gold_spans - pred_spans:
            per_type[span[0]]["fn"] += 1
        if gi == pi and gold_spans == pred_spans:
            exact += 1

    precision, recall, f1 = prf(tp, fp, fn)

    slot_per_type = {}
    for kind, c in sorted(per_type.items()):
        p, r, f = prf(c["tp"], c["fp"], c["fn"])
        slot_per_type[kind] = {
            "precision": round(p, 4),
            "recall": round(r, 4),
            "f1": round(f, 4),
            "support": c["tp"] + c["fn"],
        }

    intent_errors = Counter(
        (g, p) for g, p in zip(gold_intents, pred_intents) if g != p
    )

    return {
        "n": n,
        "intent_accuracy": round(intent_hits / n, 4) if n else 0.0,
        "slot_precision": round(precision, 4),
        "slot_recall": round(recall, 4),
        "slot_f1": round(f1, 4),
        "exact_match": round(exact / n, 4) if n else 0.0,
        "slot_per_type": slot_per_type,
        "top_intent_confusions": [
            {"gold": g, "pred": p, "count": c} for (g, p), c in intent_errors.most_common(10)
        ],
    }
