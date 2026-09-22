"""Latih model joint intent + slot, lalu simpan checkpoint dan metrik.

Semua model dibandingkan dengan perintah yang sama, hanya `--model` yang
berbeda — itu syarat perbandingan yang terkontrol:

    python -m src.train --model mmbert-base
    python -m src.train --model indobert
    python -m src.train --model mbert
"""

from __future__ import annotations

import argparse
import json
import platform
import random
import time
from pathlib import Path

import numpy as np
import torch
from torch.utils.data import DataLoader
from tqdm.auto import tqdm
from transformers import AutoTokenizer, get_linear_schedule_with_warmup

from .data import Collator, JointDataset, read_jsonl
from .labels import LabelSet
from .metrics import compute_metrics
from .model import JointIntentSlotModel

#: Alias supaya nama model panjang tidak diketik berulang di laporan.
MODEL_REGISTRY: dict[str, str] = {
    "mmbert-base": "jhu-clsp/mmBERT-base",
    "mmbert-small": "jhu-clsp/mmBERT-small",
    "indobert": "indobenchmark/indobert-base-p1",
    "indobert-large": "indobenchmark/indobert-large-p1",
    "mbert": "bert-base-multilingual-cased",
    "xlmr": "FacebookAI/xlm-roberta-base",
}


def set_seed(seed: int) -> None:
    random.seed(seed)
    np.random.seed(seed)
    torch.manual_seed(seed)
    torch.cuda.manual_seed_all(seed)


def resolve_model(name: str) -> str:
    return MODEL_REGISTRY.get(name, name)


@torch.no_grad()
def evaluate(model, loader, dataset, labels: LabelSet, device) -> tuple[dict, float]:
    model.eval()
    id_to_intent = labels.id_to_intent
    id_to_tag = labels.id_to_tag

    gold_intents: list[str] = []
    pred_intents: list[str] = []
    gold_tags: list[list[str]] = []
    pred_tags: list[list[str]] = []
    total_loss = 0.0
    batches = 0

    for batch in loader:
        indices = batch.pop("index")
        batch = {k: v.to(device) for k, v in batch.items()}
        out = model(**batch)
        if out.loss is not None:
            total_loss += out.loss.item()
            batches += 1

        intent_pred = out.intent_logits.argmax(-1).tolist()
        slot_pred = out.slot_logits.argmax(-1).tolist()

        for row, idx in enumerate(indices.tolist()):
            example = dataset.examples[idx]
            gold_intents.append(example.intent)
            pred_intents.append(id_to_intent[intent_pred[row]])

            # Ambil prediksi pada subword pertama tiap kata, lalu kembalikan
            # ke satuan kata supaya sebanding antar tokenizer.
            word_ids = dataset.word_ids_for(idx)
            per_word: list[str] = ["O"] * len(example.tokens)
            seen: set[int] = set()
            for pos, word_id in enumerate(word_ids):
                if word_id is None or word_id in seen or pos >= len(slot_pred[row]):
                    continue
                seen.add(word_id)
                per_word[word_id] = id_to_tag[slot_pred[row][pos]]
            gold_tags.append(example.tags)
            pred_tags.append(per_word)

    metrics = compute_metrics(gold_intents, pred_intents, gold_tags, pred_tags)
    return metrics, total_loss / batches if batches else 0.0


def main() -> None:
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--model", default="mmbert-base", help=f"alias {list(MODEL_REGISTRY)} atau nama HF")
    p.add_argument("--data", type=Path, default=Path("data"))
    p.add_argument("--output", type=Path, default=Path("runs"))
    p.add_argument("--epochs", type=int, default=5)
    p.add_argument("--batch-size", type=int, default=32)
    p.add_argument("--eval-batch-size", type=int, default=64)
    p.add_argument("--lr", type=float, default=3e-5)
    p.add_argument("--head-lr", type=float, default=1e-3, help="lr untuk kepala klasifikasi")
    p.add_argument("--weight-decay", type=float, default=0.01)
    p.add_argument("--warmup-ratio", type=float, default=0.1)
    p.add_argument("--max-length", type=int, default=64)
    p.add_argument("--slot-loss-weight", type=float, default=1.0)
    p.add_argument("--dropout", type=float, default=0.1)
    p.add_argument("--seed", type=int, default=42)
    p.add_argument("--freeze-embeddings", action="store_true", help="hemat VRAM di GPU 6 GB")
    p.add_argument("--fp16", action="store_true")
    p.add_argument("--max-train-samples", type=int, default=None, help="untuk uji cepat")
    p.add_argument("--device", default=None)
    args = p.parse_args()

    set_seed(args.seed)
    device = torch.device(
        args.device or ("cuda" if torch.cuda.is_available() else "cpu")
    )
    model_name = resolve_model(args.model)
    run_dir = args.output / f"{args.model}-seed{args.seed}"
    run_dir.mkdir(parents=True, exist_ok=True)

    labels = LabelSet.from_meta(args.data / "meta.json")
    tokenizer = AutoTokenizer.from_pretrained(model_name)

    splits = {}
    for name in ("train", "val", "test"):
        examples = read_jsonl(args.data / f"{name}.jsonl")
        if name == "train" and args.max_train_samples:
            examples = examples[: args.max_train_samples]
        splits[name] = JointDataset(examples, tokenizer, labels, args.max_length)

    collate = Collator(pad_token_id=tokenizer.pad_token_id or 0)
    train_loader = DataLoader(
        splits["train"], batch_size=args.batch_size, shuffle=True, collate_fn=collate
    )
    val_loader = DataLoader(
        splits["val"], batch_size=args.eval_batch_size, collate_fn=collate
    )
    test_loader = DataLoader(
        splits["test"], batch_size=args.eval_batch_size, collate_fn=collate
    )

    model = JointIntentSlotModel(
        model_name,
        num_intents=labels.num_intents,
        num_tags=labels.num_tags,
        dropout=args.dropout,
        slot_loss_weight=args.slot_loss_weight,
        freeze_embeddings=args.freeze_embeddings,
    ).to(device)

    # Kepala klasifikasi dilatih dari nol, jadi butuh lr lebih besar daripada
    # encoder yang sudah terlatih.
    head_params = list(model.intent_head.parameters()) + list(model.slot_head.parameters())
    head_ids = {id(p) for p in head_params}
    encoder_params = [p for p in model.parameters() if id(p) not in head_ids and p.requires_grad]
    optimizer = torch.optim.AdamW(
        [
            {"params": encoder_params, "lr": args.lr},
            {"params": head_params, "lr": args.head_lr},
        ],
        weight_decay=args.weight_decay,
    )

    total_steps = max(1, len(train_loader) * args.epochs)
    scheduler = get_linear_schedule_with_warmup(
        optimizer, int(total_steps * args.warmup_ratio), total_steps
    )
    scaler = torch.amp.GradScaler("cuda", enabled=args.fp16 and device.type == "cuda")

    history: list[dict] = []
    best_score = -1.0
    started = time.perf_counter()

    for epoch in range(1, args.epochs + 1):
        model.train()
        running = 0.0
        bar = tqdm(train_loader, desc=f"epoch {epoch}/{args.epochs}", leave=False)
        for batch in bar:
            batch.pop("index")
            batch = {k: v.to(device) for k, v in batch.items()}
            optimizer.zero_grad(set_to_none=True)
            with torch.autocast(
                device_type=device.type, enabled=args.fp16 and device.type == "cuda"
            ):
                out = model(**batch)
            scaler.scale(out.loss).backward()
            scaler.unscale_(optimizer)
            torch.nn.utils.clip_grad_norm_(model.parameters(), 1.0)
            scaler.step(optimizer)
            scaler.update()
            scheduler.step()
            running += out.loss.item()
            bar.set_postfix(loss=f"{out.loss.item():.4f}")

        val_metrics, val_loss = evaluate(model, val_loader, splits["val"], labels, device)
        # Exact match dipakai sebagai kriteria "terbaik" karena itu yang paling
        # dekat dengan keberhasilan nyata: intent benar DAN semua slot benar.
        score = val_metrics["exact_match"]
        history.append(
            {
                "epoch": epoch,
                "train_loss": round(running / max(1, len(train_loader)), 4),
                "val_loss": round(val_loss, 4),
                **{k: v for k, v in val_metrics.items() if isinstance(v, (int, float))},
            }
        )
        print(
            f"epoch {epoch}: train_loss={history[-1]['train_loss']} "
            f"val_loss={history[-1]['val_loss']} "
            f"intent={val_metrics['intent_accuracy']} "
            f"slot_f1={val_metrics['slot_f1']} exact={score}"
        )

        if score > best_score:
            best_score = score
            torch.save(model.state_dict(), run_dir / "best.pt")
            tokenizer.save_pretrained(run_dir / "tokenizer")
            labels.save(run_dir / "labels.json")

    train_seconds = time.perf_counter() - started

    model.load_state_dict(torch.load(run_dir / "best.pt", map_location=device))
    test_metrics, _ = evaluate(model, test_loader, splits["test"], labels, device)

    # Latensi diukur satu per satu (batch 1), seperti kondisi nyata di kios.
    model.eval()
    single = DataLoader(splits["test"], batch_size=1, collate_fn=collate)
    latencies: list[float] = []
    with torch.no_grad():
        for i, batch in enumerate(single):
            if i >= 200:
                break
            batch.pop("index")
            batch = {k: v.to(device) for k, v in batch.items()}
            t0 = time.perf_counter()
            model(**batch)
            if device.type == "cuda":
                torch.cuda.synchronize()
            latencies.append((time.perf_counter() - t0) * 1000)
    latencies.sort()

    report = {
        "model": args.model,
        "model_name": model_name,
        "args": {k: str(v) for k, v in vars(args).items()},
        "device": str(device),
        "gpu": torch.cuda.get_device_name(0) if device.type == "cuda" else platform.processor(),
        "trainable_parameters": model.trainable_parameters(),
        "total_parameters": sum(p.numel() for p in model.parameters()),
        "train_seconds": round(train_seconds, 1),
        "best_val_exact_match": best_score,
        "history": history,
        "test": test_metrics,
        "latency_ms": {
            "mean": round(sum(latencies) / len(latencies), 2) if latencies else None,
            "p50": round(latencies[len(latencies) // 2], 2) if latencies else None,
            "p95": round(latencies[int(len(latencies) * 0.95)], 2) if latencies else None,
        },
    }
    (run_dir / "metrics.json").write_text(
        json.dumps(report, ensure_ascii=False, indent=2), encoding="utf-8"
    )

    print(f"\n=== {args.model} (test) ===")
    print(f"intent accuracy : {test_metrics['intent_accuracy']}")
    print(f"slot F1         : {test_metrics['slot_f1']}")
    print(f"exact match     : {test_metrics['exact_match']}")
    print(f"latensi p50/p95 : {report['latency_ms']['p50']} / {report['latency_ms']['p95']} ms")
    print(f"disimpan di     : {run_dir}")


if __name__ == "__main__":
    main()
