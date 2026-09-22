"""Bundel model terlatih menjadi satu folder siap kirim.

Hasilnya berdiri sendiri: bobot encoder, kepala klasifikasi, tokenizer, dan
daftar label dalam satu tempat — services/nlu cukup menunjuk ke folder ini
tanpa perlu tahu apa pun soal proses training.

    python -m src.export --run runs/mmbert-base-seed42 --out artifacts/nlu-model
"""

from __future__ import annotations

import argparse
import json
import shutil
from pathlib import Path

import torch

from .labels import LabelSet
from .model import JointIntentSlotModel
from .train import resolve_model


def main() -> None:
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--run", type=Path, required=True, help="folder hasil train")
    p.add_argument("--out", type=Path, required=True)
    p.add_argument("--model", default=None, help="alias/nama HF bila berbeda dari metrics.json")
    args = p.parse_args()

    metrics = json.loads((args.run / "metrics.json").read_text(encoding="utf-8"))
    model_name = resolve_model(args.model or metrics["model_name"])
    labels = LabelSet.from_json(args.run / "labels.json")

    model = JointIntentSlotModel(
        model_name, num_intents=labels.num_intents, num_tags=labels.num_tags
    )
    model.load_state_dict(torch.load(args.run / "best.pt", map_location="cpu"))
    model.eval()

    args.out.mkdir(parents=True, exist_ok=True)
    model.encoder.save_pretrained(args.out / "encoder")
    torch.save(
        {
            "intent_head": model.intent_head.state_dict(),
            "slot_head": model.slot_head.state_dict(),
        },
        args.out / "heads.pt",
    )
    labels.save(args.out / "labels.json")
    if (args.run / "tokenizer").exists():
        shutil.copytree(args.run / "tokenizer", args.out / "tokenizer", dirs_exist_ok=True)

    (args.out / "model_card.json").write_text(
        json.dumps(
            {
                "base_model": model_name,
                "task": "joint intent classification + slot filling",
                "intents": labels.intents,
                "bio_tags": labels.bio_tags,
                "test_metrics": metrics["test"],
                "latency_ms": metrics["latency_ms"],
                "trained_with": metrics["args"],
            },
            ensure_ascii=False,
            indent=2,
        ),
        encoding="utf-8",
    )
    print(f"Model diekspor ke {args.out}")


if __name__ == "__main__":
    main()
