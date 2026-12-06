# /// script
# requires-python = ">=3.12"
# dependencies = [
#   "huggingface-hub==0.36.0",
#   "onnx==1.23.2",
# ]
# ///
"""Exports the text mask of comic-text-detector as its own ONNX graph.

comic-text-detector has three heads on one YOLOv5 backbone: text blocks (`blk`), a text mask
(`seg`) and text lines (`det`). Yomi uses only the mask, so this keeps the nodes that `seg`
needs. The weights are unchanged.

- images: float32 [1, 3, 1024, 1024], RGB scaled to [0, 1]
- seg (output): float32 [1, 1, 1024, 1024], the probability that each pixel is text

Usage: uv run packages/engine/scripts/export-text-segmenter.py <output directory>
"""

import hashlib
import sys
from pathlib import Path

import onnx.utils
from huggingface_hub import hf_hub_download

REPO = "mayocream/comic-text-detector-onnx"
COMMIT = "a5d67ec772adef819ef5b0e7aa701fcf4c8bf74a"
FILE = "comic-text-detector.onnx"
# The same file as comictextdetector.pt.onnx in manga-image-translator's beta-0.2.1 release.
SHA256 = "1a86ace74961413cbd650002e7bb4dcec4980ffa21b2f19b86933372071d718f"
OUTPUT = "comic-text-detector-seg.onnx"


def sha256(path: Path) -> str:
    return hashlib.sha256(path.read_bytes()).hexdigest()


def main(output: Path) -> None:
    source = Path(hf_hub_download(REPO, FILE, revision=COMMIT))
    if sha256(source) != SHA256:
        raise SystemExit(f"{source} does not match its pinned SHA-256")
    output.mkdir(parents=True, exist_ok=True)
    target = output / OUTPUT
    onnx.utils.extract_model(str(source), str(target), ["images"], ["seg"])
    print(f"{target}: {target.stat().st_size} bytes, SHA-256 {sha256(target)}")


if __name__ == "__main__":
    if len(sys.argv) != 2:
        raise SystemExit(__doc__)
    main(Path(sys.argv[1]))
