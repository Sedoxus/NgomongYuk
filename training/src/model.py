"""Model joint: satu encoder, dua kepala.

Intent diambil dari representasi token pertama ([CLS]); slot diprediksi per
token. Loss-nya dijumlah dengan bobot `slot_loss_weight` supaya salah satu
tugas tidak mendominasi.
"""

from __future__ import annotations

from dataclasses import dataclass

import torch
import torch.nn as nn
from transformers import AutoConfig, AutoModel

from .data import IGNORE_INDEX


@dataclass
class JointOutput:
    loss: torch.Tensor | None
    intent_logits: torch.Tensor
    slot_logits: torch.Tensor
    intent_loss: torch.Tensor | None = None
    slot_loss: torch.Tensor | None = None


class JointIntentSlotModel(nn.Module):
    def __init__(
        self,
        model_name: str,
        num_intents: int,
        num_tags: int,
        dropout: float = 0.1,
        slot_loss_weight: float = 1.0,
        freeze_embeddings: bool = False,
    ) -> None:
        super().__init__()
        self.config = AutoConfig.from_pretrained(model_name)
        self.encoder = AutoModel.from_pretrained(model_name)
        hidden = getattr(self.config, "hidden_size", None) or self.config.d_model

        self.dropout = nn.Dropout(dropout)
        self.intent_head = nn.Linear(hidden, num_intents)
        self.slot_head = nn.Linear(hidden, num_tags)
        self.slot_loss_weight = slot_loss_weight

        if freeze_embeddings:
            self.freeze_embeddings()

    def freeze_embeddings(self) -> None:
        """Hemat VRAM besar: embedding mmBERT sendiri ~196M parameter."""
        embeddings = self.encoder.get_input_embeddings()
        for param in embeddings.parameters():
            param.requires_grad = False

    def trainable_parameters(self) -> int:
        return sum(p.numel() for p in self.parameters() if p.requires_grad)

    def forward(
        self,
        input_ids: torch.Tensor,
        attention_mask: torch.Tensor,
        slot_labels: torch.Tensor | None = None,
        intent_labels: torch.Tensor | None = None,
        **_: object,
    ) -> JointOutput:
        hidden = self.encoder(
            input_ids=input_ids, attention_mask=attention_mask
        ).last_hidden_state
        hidden = self.dropout(hidden)

        intent_logits = self.intent_head(hidden[:, 0])  # posisi [CLS]
        slot_logits = self.slot_head(hidden)

        loss = intent_loss = slot_loss = None
        if intent_labels is not None and slot_labels is not None:
            ce = nn.CrossEntropyLoss()
            ce_slots = nn.CrossEntropyLoss(ignore_index=IGNORE_INDEX)
            intent_loss = ce(intent_logits, intent_labels)
            slot_loss = ce_slots(
                slot_logits.view(-1, slot_logits.size(-1)), slot_labels.view(-1)
            )
            loss = intent_loss + self.slot_loss_weight * slot_loss

        return JointOutput(
            loss=loss,
            intent_logits=intent_logits,
            slot_logits=slot_logits,
            intent_loss=intent_loss,
            slot_loss=slot_loss,
        )
