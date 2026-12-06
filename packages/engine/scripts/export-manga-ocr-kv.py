# /// script
# requires-python = ">=3.12"
# dependencies = [
#   "huggingface-hub==0.36.0",
#   "onnx==1.23.2",
#   "onnxruntime==1.32.0",
#   "torch==2.15.0",
#   "transformers==4.57.6",
# ]
# ///
"""Exports manga-ocr's decoder as two ONNX graphs that cache attention state.

optimum cannot export a BERT decoder with cached keys and values, so this builds the decoder's
forward pass from the model's own layers:

- cross_kv: encoder_hidden_states [batch, 197, 768] -> cross_kv [batch, layers, 2, heads, 197, 64]
- decoder_step: input_ids [batch, 1], self_kv [batch, layers, 2, heads, past, 64], cross_kv
  -> logits [batch, vocabulary], present_self_kv [batch, layers, 2, heads, past + 1, 64]

Usage: uv run packages/engine/scripts/export-manga-ocr-kv.py <output directory>
"""

import hashlib
import math
import sys
from pathlib import Path

import torch
from huggingface_hub import snapshot_download
from onnxruntime.quantization import QuantType, quantize_dynamic
from transformers import BertLMHeadModel, VisionEncoderDecoderModel

REPO = "kha-white/manga-ocr-base"
COMMIT = "aa6573bd10b0d446cbf622e29c3e084914df9741"
OPSET = 17


def split_heads(x: torch.Tensor, heads: int) -> torch.Tensor:
    batch, length, size = x.shape
    return x.view(batch, length, heads, size // heads).transpose(1, 2)


def merge_heads(x: torch.Tensor) -> torch.Tensor:
    batch, heads, length, head_size = x.shape
    return x.transpose(1, 2).reshape(batch, length, heads * head_size)


def attend(query: torch.Tensor, key: torch.Tensor, value: torch.Tensor) -> torch.Tensor:
    scores = torch.matmul(query, key.transpose(-1, -2)) / math.sqrt(query.shape[-1])
    return torch.matmul(torch.softmax(scores, dim=-1), value)


class CrossKv(torch.nn.Module):
    def __init__(self, decoder: BertLMHeadModel) -> None:
        super().__init__()
        self.decoder = decoder

    def forward(self, encoder_hidden_states: torch.Tensor) -> torch.Tensor:
        heads = self.decoder.config.num_attention_heads
        layers = []
        for layer in self.decoder.bert.encoder.layer:
            attention = layer.crossattention.self
            key = split_heads(attention.key(encoder_hidden_states), heads)
            value = split_heads(attention.value(encoder_hidden_states), heads)
            layers.append(torch.stack([key, value], dim=1))
        return torch.stack(layers, dim=1)


class DecoderStep(torch.nn.Module):
    def __init__(self, decoder: BertLMHeadModel) -> None:
        super().__init__()
        self.decoder = decoder

    def forward(
        self, input_ids: torch.Tensor, self_kv: torch.Tensor, cross_kv: torch.Tensor
    ) -> tuple[torch.Tensor, torch.Tensor]:
        bert = self.decoder.bert
        heads = self.decoder.config.num_attention_heads
        embeddings = bert.embeddings
        position = torch.zeros_like(input_ids) + self_kv.shape[4]
        hidden = embeddings.LayerNorm(
            embeddings.word_embeddings(input_ids)
            + embeddings.position_embeddings(position)
            + embeddings.token_type_embeddings(torch.zeros_like(input_ids))
        )

        presents = []
        for index, layer in enumerate(bert.encoder.layer):
            attention = layer.attention
            query = split_heads(attention.self.query(hidden), heads)
            key = torch.cat(
                [self_kv[:, index, 0], split_heads(attention.self.key(hidden), heads)],
                dim=2,
            )
            value = torch.cat(
                [
                    self_kv[:, index, 1],
                    split_heads(attention.self.value(hidden), heads),
                ],
                dim=2,
            )
            presents.append(torch.stack([key, value], dim=1))
            context = merge_heads(attend(query, key, value))
            hidden = attention.output.LayerNorm(
                attention.output.dense(context) + hidden
            )

            cross = layer.crossattention
            query = split_heads(cross.self.query(hidden), heads)
            context = merge_heads(
                attend(query, cross_kv[:, index, 0], cross_kv[:, index, 1])
            )
            hidden = cross.output.LayerNorm(cross.output.dense(context) + hidden)

            hidden = layer.output.LayerNorm(
                layer.output.dense(layer.intermediate(hidden)) + hidden
            )

        return self.decoder.cls(hidden)[:, -1, :], torch.stack(presents, dim=1)


def check_parity(
    decoder: BertLMHeadModel, cross_kv: CrossKv, step: DecoderStep
) -> float:
    """Largest logit difference between cached steps and the full decoder on the same prefix."""
    config = decoder.config
    encoder_hidden_states = torch.randn(3, 197, config.hidden_size)
    ids = torch.tensor([[2, 15, 300, 42]] * 3)
    full = decoder(input_ids=ids, encoder_hidden_states=encoder_hidden_states).logits
    keys_values = cross_kv(encoder_hidden_states)
    heads = config.num_attention_heads
    cache = torch.zeros(
        3, config.num_hidden_layers, 2, heads, 0, config.hidden_size // heads
    )
    worst = 0.0
    for position in range(ids.shape[1]):
        logits, cache = step(ids[:, position : position + 1], cache, keys_values)
        worst = max(worst, (logits - full[:, position]).abs().max().item())
    return worst


def main(output: Path) -> None:
    output.mkdir(parents=True, exist_ok=True)
    source = snapshot_download(REPO, revision=COMMIT)
    model = (
        VisionEncoderDecoderModel.from_pretrained(source).eval().requires_grad_(False)
    )
    decoder = model.decoder
    cross_kv = CrossKv(decoder).eval()
    step = DecoderStep(decoder).eval()
    config = decoder.config
    heads = config.num_attention_heads

    with torch.no_grad():
        worst = check_parity(decoder, cross_kv, step)
        if worst > 1e-3:
            raise SystemExit(f"cached decoder differs from the full decoder by {worst}")

        encoder_hidden_states = torch.randn(3, 197, config.hidden_size)
        torch.onnx.export(
            cross_kv,
            (encoder_hidden_states,),
            output / "cross_kv.onnx",
            input_names=["encoder_hidden_states"],
            output_names=["cross_kv"],
            dynamic_axes={
                "encoder_hidden_states": {0: "batch", 1: "sequence"},
                "cross_kv": {0: "batch", 4: "sequence"},
            },
            opset_version=OPSET,
            dynamo=False,
        )
        torch.onnx.export(
            step,
            (
                torch.tensor([[2]] * 3),
                torch.zeros(
                    3,
                    config.num_hidden_layers,
                    2,
                    heads,
                    4,
                    config.hidden_size // heads,
                ),
                cross_kv(encoder_hidden_states),
            ),
            output / "decoder_step.onnx",
            input_names=["input_ids", "self_kv", "cross_kv"],
            output_names=["logits", "present_self_kv"],
            dynamic_axes={
                "input_ids": {0: "batch"},
                "self_kv": {0: "batch", 4: "past"},
                "cross_kv": {0: "batch", 4: "sequence"},
                "logits": {0: "batch"},
                "present_self_kv": {0: "batch", 4: "present"},
            },
            opset_version=OPSET,
            dynamo=False,
        )

    for name in ("cross_kv", "decoder_step"):
        quantize_dynamic(
            output / f"{name}.onnx",
            output / f"{name}_int8.onnx",
            weight_type=QuantType.QInt8,
        )

    print(f"max |cached - full| logits: {worst:.2e}")
    for path in sorted(output.glob("*.onnx")):
        data = path.read_bytes()
        print(f"{path.name} {len(data)} {hashlib.sha256(data).hexdigest()}")


if __name__ == "__main__":
    main(Path(sys.argv[1]))
