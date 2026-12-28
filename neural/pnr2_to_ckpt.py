"""Rebuild a trainable checkpoint from a shipped `.pnr2` (checkpoints are not kept in git).

The INT8 weights come back with rounding error, which fine-tuning absorbs:
  python neural/pnr2_to_ckpt.py --pnr2 models/hiersepcnn-v2/model.pnr2 --out artifacts/neural/base.pt
  python neural/train.py --init artifacts/neural/base.pt ...
"""

from __future__ import annotations

import argparse
import json
import struct
from pathlib import Path

import torch

from model import HierPassengerNER
from quantize_export import dequantize_into_model


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--pnr2", type=str, required=True)
    parser.add_argument("--out", type=str, required=True)
    args = parser.parse_args()

    blob = Path(args.pnr2).read_bytes()
    meta_len = struct.unpack("<I", blob[4:8])[0]
    cfg = json.loads(blob[8 : 8 + meta_len].decode("utf-8"))["config"]
    model = HierPassengerNER(
        arch="sepcnn",
        dim=cfg["dim"],
        block_hidden=cfg["blockHidden"],
        dilations=cfg["dilations"],
        link_dim=cfg["linkDim"],
        char_hidden=cfg["charHidden"],
        tok_char_out=cfg["tokCharOut"],
        has_doc_type_head=cfg.get("hasDocTypeHead", False),
    )
    dequantize_into_model(model, blob)
    out = Path(args.out)
    out.parent.mkdir(parents=True, exist_ok=True)
    torch.save({"arch": "sepcnn", "config": model.get_config(), "state_dict": model.state_dict()}, out)
    print(f"Wrote {out} | config={model.get_config()}")


if __name__ == "__main__":
    main()
