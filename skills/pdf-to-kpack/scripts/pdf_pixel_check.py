"""Independently reread numeric disagreements from the original page pixels, using local ONNX weights."""

from collections import Counter
import hashlib
import importlib.util
import json
from pathlib import Path

import cv2
import numpy as np

from pdf_source import render

AGREE = "Image readers agree"
SPLIT = "Crop matches PDF"
UNKNOWN = "Unresolved reading"


def fingerprint(differences):
    return hashlib.sha256(json.dumps(differences, sort_keys=True).encode()).hexdigest()


def compare(item, readings):
    """One recognition model gets one vote, regardless of the number of crop variants."""
    text = [v.strip() for v in readings if v.strip()]
    count = Counter(text)
    choice = next((v for v, n in count.items() if n >= 2), "")
    original = item["original"].strip()
    alternate = item["alternate"].strip()
    status = UNKNOWN
    if choice and original != alternate:
        if choice == alternate:
            status = AGREE
        elif choice == original:
            status = SPLIT
    return {**item, "status": status, "pixel": choice, "crops": list(readings)}


def weights():
    pkg = importlib.util.find_spec("rapidocr")
    if pkg is None or not pkg.submodule_search_locations or importlib.util.find_spec("onnxruntime") is None:
        return None
    directory = Path(next(iter(pkg.submodule_search_locations))) / "models"
    net = directory / "ch_PP-OCRv4_rec_infer.onnx"
    chars = directory / "ppocr_keys_v1.txt"
    return (net, chars) if net.is_file() and chars.is_file() else None


class Reader:
    """Use PP-OCRv4 for one token at its known location. No Tesseract text enters the model."""

    def __init__(self, paths):
        import onnxruntime as ort

        net, chars = paths
        opts = ort.SessionOptions()
        opts.intra_op_num_threads = 3
        self.session = ort.InferenceSession(str(net), sess_options=opts, providers=["CPUExecutionProvider"])
        self.keys = [""] + chars.read_text(encoding="utf-8").splitlines() + [" "]

    def recognize(self, crops):
        values = []
        for offset in range(0, len(crops), 16):
            group = crops[offset : offset + 16]
            images = np.zeros((len(group), 3, 48, 320), dtype=np.float32)
            blank = set()
            for i, crop in enumerate(group):
                h, w = crop.shape[:2]
                # Reject clipped or very wide groups rather than changing their proportions.
                if h < 4 or w < 3 or w / h > 320 / 48:
                    blank.add(i)
                    continue
                width = max(1, round(48 * w / h))
                scaled = cv2.resize(crop, (width, 48)).transpose(2, 0, 1)
                images[i, :, :, :width] = scaled.astype(np.float32) / 127.5 - 1
            probs = self.session.run(None, {self.session.get_inputs()[0].name: images})[0]
            if probs.shape[-1] != len(self.keys):
                raise ValueError("Local OCR vocabulary differs from the model")
            for i, path in enumerate(probs.argmax(axis=2)):
                values.append(
                    ""
                    if i in blank
                    else "".join(
                        self.keys[k] for j, k in enumerate(path) if k and (j == 0 or path[j - 1] != k)
                    )
                )
        return values

    def check(self, page, differences):
        # Render the whole page once. Every box is in displayed page coordinates, including rotations.
        if not differences:
            return []
        image = np.asarray(render(page, 360))[:, :, ::-1]
        h, w = image.shape[:2]
        crops = []
        for item in differences:
            x, y, r, b = item["box"]
            for padding in (0, 0.07, 0.14):
                delta = padding * (b - y) * h
                top = max(0, int(y * h - delta))
                left = max(0, int(x * w - delta))
                bottom = min(h, int(np.ceil(b * h + delta)))
                right = min(w, int(np.ceil(r * w + delta)))
                crops.append(image[top:bottom, left:right])
        readings = self.recognize(crops)
        return [compare(item, readings[3 * i : 3 * i + 3]) for i, item in enumerate(differences)]
