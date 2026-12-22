"""Optional Google Gemini Decision 2 audit and visual page re-read for PDF review.

Strictly opt-in: never called during default offline extraction or offline layout review.
Produces read-only comparison evidence only; never edits drafts or approves pages.
Uses Python standard library HTTP so isolated `python -I` runs need no extra packages.
"""

from __future__ import annotations

import base64
import hashlib
import json
import os
from pathlib import Path
import re
import sys
import time
import urllib.error
import urllib.request
import xml.etree.ElementTree as ET

import fitz

from pdf_source import atomic

DECISIONS_ENDPOINT = "https://generativelanguage.googleapis.com/v1beta/decisions"
GENERATE_ENDPOINT = "https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent"
DEFAULT_DECISION_MODEL = "gemini-decision-2"
DEFAULT_VISUAL_MODEL = "gemini-3.5-flash-lite"
DEFAULT_VISUAL_FALLBACKS = (
    "gemini-3.5-flash-lite",
    "gemini-3-flash-preview",
    "gemini-3.1-flash-lite",
)

AUDIT_QUESTIONS = {
    "page_category": {
        "type": "choice",
        "instructions": "Classify the primary content type of this tabletop RPG book page.",
        "criteria": {
            "cover": "Front or back book cover artwork and title",
            "table_of_contents": "Table of contents or quick-find index listing titles and page numbers",
            "credits_frontmatter": "Copyright, credits, dedication, legal notice, or warning page",
            "rules_prose": "Game rules, Q&A, skill descriptions, spells, or general lore prose",
            "character_class": "Character class, O.C.C., R.C.C., or kit writeup",
            "statblock": "NPC, monster, creature, or robot character stat block with attributes/HP/MDC/SDC",
            "equipment_vehicles": "Weapons, armor, vehicles, robots, gear, or equipment catalog",
            "adventure_encounter": "Adventure scenario, keyed room, encounter, or plot description",
            "table_chart": "Primarily random tables, roll charts, or multi-column reference lists",
            "art_or_map": "Primarily full-page illustration, diagram, schematic, or map",
        },
    },
    "reading_order_ok": {
        "type": "noul",
        "instructions": (
            "Does the extracted draft preserve the true reading order of the printed PDF page "
            "(handling multi-column layouts, text wrapping around art, and columns restarting after "
            "full-width headings or rules) without scrambling sentences across columns?"
        ),
    },
    "tables_complete": {
        "type": "noul",
        "instructions": (
            "If this page has any tables, TOC columns, or stat charts, are all rows, columns, and "
            "values captured cleanly in the extracted draft? Answer yes if the page has no tables "
            "or if all tables are accurately preserved."
        ),
    },
    "numbers_and_dice_ok": {
        "type": "noul",
        "instructions": (
            "Do all printed numbers, dice expressions (such as 1D6, 2D4, 1D8), M.D.C./S.D.C./HP/attribute "
            "values, percentages, bonuses, and page numbers in the extracted draft match the printed PDF "
            "without OCR mistakes (such as ID6, lD8, 106 for 1D6, II for 11, or 1()6 for 106)?"
        ),
    },
    "text_complete": {
        "type": "noul",
        "instructions": (
            "Is all visible body text, headings, sidebars, and captions on the printed PDF page "
            "present in the extracted draft without dropped columns, missing entries, or truncated paragraphs?"
        ),
    },
    "has_ocr_glitches": {
        "type": "noul",
        "instructions": (
            "Does the extracted draft contain noticeable OCR misspellings or garbled characters compared "
            "to the printed PDF (such as AUgnment, Slats, Ibs, LQ., Book!i, or broken words)?"
        ),
    },
    "draft_fidelity": {
        "type": "score",
        "instructions": (
            "Rate the overall fidelity of the extracted draft compared to the original printed PDF page "
            "for tabletop RPG conversion."
        ),
        "criteria": [
            "0: Broken — major omissions, scrambled columns, or unreadable/missing tables",
            "1: Poor — noticeable OCR typos, garbled dice/numbers, or missing rows/lines",
            "2: Fair — mostly accurate with minor OCR glitches or layout quirks",
            "3: High — clean, complete, and faithful to the printed page",
        ],
    },
}

VISUAL_SCHEMA = {
    "type": "OBJECT",
    "properties": {
        "blocks": {
            "type": "ARRAY",
            "items": {
                "type": "OBJECT",
                "properties": {
                    "kind": {
                        "type": "STRING",
                        "enum": ["heading", "text", "table", "statblock", "list", "caption", "sidebar"],
                    },
                    "box": {
                        "type": "ARRAY",
                        "items": {"type": "NUMBER"},
                        "description": "Approximate [left, top, right, bottom] normalized to 0..1 from top-left.",
                    },
                    "text": {"type": "STRING"},
                    "rows": {
                        "type": "ARRAY",
                        "items": {"type": "ARRAY", "items": {"type": "STRING"}},
                    },
                },
                "required": ["kind", "text"],
            },
        }
    },
    "required": ["blocks"],
}


def config_path() -> Path:
    """User-private API key location outside the git repository."""
    if os.name == "nt":
        base = Path(os.environ.get("LOCALAPPDATA") or (Path.home() / "AppData" / "Local"))
        return base / "Maelstrom VTT" / "gemini.json"
    base = Path(os.environ.get("XDG_CONFIG_HOME") or (Path.home() / ".config"))
    return base / "maelstrom-vtt" / "gemini.json"


def load_api_key(explicit: str | None = None, path: Path | None = None) -> tuple[str | None, str]:
    """Return (api_key, source_label) without ever storing secrets in the repo."""
    if explicit and explicit.strip():
        return explicit.strip(), "argument"
    for env_name in ("GEMINI_API_KEY", "GOOGLE_API_KEY"):
        value = os.environ.get(env_name, "").strip()
        if value:
            return value, f"env:{env_name}"
    cfg = path or config_path()
    if cfg.is_file():
        try:
            data = json.loads(cfg.read_text(encoding="utf-8"))
            value = str(data.get("apiKey", "")).strip()
            if value:
                return value, str(cfg)
        except (OSError, ValueError):
            pass
    return None, "none"


def save_api_key(api_key: str, path: Path | None = None) -> Path:
    """Save or clear the user's Gemini API key in the private local config file."""
    cfg = path or config_path()
    cleaned = (api_key or "").strip()
    if not cleaned:
        if cfg.exists():
            cfg.unlink()
        return cfg
    atomic(cfg, json.dumps({"apiKey": cleaned}, indent=2) + "\n")
    try:
        os.chmod(cfg, 0o600)
    except OSError:
        pass
    return cfg


def mask_api_key(api_key: str | None) -> str:
    if not api_key:
        return "Not configured"
    if len(api_key) <= 10:
        return "*" * len(api_key)
    return f"{api_key[:6]}…{api_key[-4:]}"


def single_page_pdf_bytes(doc: fitz.Document, page_number_1based: int) -> bytes:
    with fitz.open() as part:
        part.insert_pdf(
            doc,
            from_page=page_number_1based - 1,
            to_page=page_number_1based - 1,
            links=False,
            annots=False,
        )
        return part.tobytes(deflate=True)


def draft_plain_text(draft: dict) -> str:
    """Extract safe plain-text representation of the extraction snapshot for auditing."""
    parts = []
    for block in draft.get("blocks", []):
        kind = block.get("kind", "text")
        if "cells" in block and block["cells"]:
            rows = [" | ".join(str(c) for c in row) for row in block["cells"]]
            parts.append("[TABLE]\n" + "\n".join(rows))
        elif kind != "image" and block.get("html"):
            try:
                text = "".join(ET.fromstring(block["html"]).itertext()).strip()
            except ET.ParseError:
                text = str(block["html"]).strip()
            if text:
                prefix = f"[{kind.upper()}] " if kind != "paragraph" else ""
                parts.append(prefix + text)
    return "\n\n".join(parts)


def draft_fingerprint(draft: dict) -> str:
    if draft.get("draftHash"):
        return str(draft["draftHash"])
    payload = json.dumps(draft.get("blocks", []), sort_keys=True, ensure_ascii=False)
    return hashlib.sha256(payload.encode("utf-8")).hexdigest()


_RETRY_IN_RE = re.compile(r"retry\s+in\s+(\d+(?:\.\d+)?)\s*s", re.IGNORECASE)


def _retry_delay_seconds(code: int, detail: str, attempt: int, retry_after: str | None = None) -> float:
    """Compute retry wait for HTTP 429 / 5xx responses, honoring Google's retry-in hint."""
    if retry_after:
        try:
            val = float(retry_after.strip())
            if val > 0:
                return min(75.0, val + 1.5)
        except ValueError:
            pass
    m = _RETRY_IN_RE.search(detail or "")
    if m:
        try:
            return min(75.0, max(2.0, float(m.group(1)) + 2.0))
        except ValueError:
            pass
    if code == 429:
        return min(65.0, 10.0 * (2**attempt))
    return min(30.0, 1.5 * (2**attempt))


def _post_json(url: str, api_key: str, payload: dict, timeout: int = 90, retries: int = 5) -> dict:
    body = json.dumps(payload).encode("utf-8")
    headers = {
        "Content-Type": "application/json",
        "x-goog-api-key": api_key,
    }
    last_err: Exception | None = None
    for attempt in range(retries):
        req = urllib.request.Request(url, data=body, headers=headers, method="POST")
        try:
            with urllib.request.urlopen(req, timeout=timeout) as resp:
                return json.loads(resp.read().decode("utf-8"))
        except urllib.error.HTTPError as exc:
            detail = exc.read().decode("utf-8", errors="replace")[:400]
            if exc.code in (429, 500, 502, 503, 504) and attempt + 1 < retries:
                retry_after = exc.headers.get("Retry-After") if exc.headers else None
                wait = _retry_delay_seconds(exc.code, detail, attempt, retry_after=retry_after)
                if exc.code == 429:
                    print(
                        f"  Gemini rate limit (HTTP 429) — waiting {int(round(wait))}s before retry {attempt + 2}/{retries}…",
                        flush=True,
                    )
                time.sleep(wait)
                last_err = RuntimeError(f"Gemini HTTP {exc.code}: {detail}")
                continue
            raise RuntimeError(f"Gemini HTTP {exc.code}: {detail}") from exc
        except (urllib.error.URLError, TimeoutError, OSError) as exc:
            if attempt + 1 < retries:
                time.sleep(min(20.0, 1.5 * (2**attempt)))
                last_err = RuntimeError(f"Gemini connection error: {exc}")
                continue
            raise RuntimeError(f"Gemini connection error: {exc}") from exc
    raise last_err or RuntimeError("Gemini request failed")


def test_api_key(api_key: str, model: str = DEFAULT_DECISION_MODEL, requester=_post_json) -> dict:
    """Verify the API key against Gemini Decision 2 with a tiny 1-question check."""
    t0 = time.perf_counter()
    res = requester(
        DECISIONS_ENDPOINT,
        api_key,
        {
            "model": model,
            "input": "Roll 1D6 for initiative.",
            "questions": {
                "has_dice": {
                    "type": "noul",
                    "instructions": "Does this text contain a dice notation?",
                }
            },
        },
        timeout=20,
        retries=1,
    )
    ms = round((time.perf_counter() - t0) * 1000, 1)
    score = res.get("answers", {}).get("has_dice", {}).get("noul")
    if score is None:
        raise RuntimeError("Unexpected Decisions API response.")
    return {"ok": True, "model": model, "elapsedMs": ms, "sampleScore": round(float(score), 3)}


def audit_page(
    pdf_bytes: bytes,
    draft_text: str,
    api_key: str,
    model: str = DEFAULT_DECISION_MODEL,
    requester=_post_json,
) -> dict:
    """Compare one raw PDF page against its extracted draft text using Gemini Decision 2."""
    b64 = base64.b64encode(pdf_bytes).decode("ascii")
    draft_snippet = draft_text.strip() or "[NO TEXT EXTRACTED]"
    payload = {
        "model": model,
        "input": [
            {"type": "text", "text": "ORIGINAL PRINTED PDF PAGE:\n"},
            {"type": "document", "mime_type": "application/pdf", "data": b64},
            {"type": "text", "text": "\n\nEXTRACTED DRAFT TEXT TO AUDIT:\n" + draft_snippet},
        ],
        "questions": AUDIT_QUESTIONS,
    }
    t0 = time.perf_counter()
    raw = requester(DECISIONS_ENDPOINT, api_key, payload, timeout=90)
    elapsed_ms = round((time.perf_counter() - t0) * 1000, 1)
    answers = raw.get("answers") or {}
    usage = raw.get("usage") or {}

    def _noul(name: str) -> float:
        return round(float(answers.get(name, {}).get("noul", 0.0)), 4)

    cat = answers.get("page_category") or {}
    fid = answers.get("draft_fidelity") or {}
    return {
        "model": model,
        "elapsedMs": elapsed_ms,
        "inputTokens": int(usage.get("total_input_tokens", 0)),
        "outputTokens": int(usage.get("total_output_tokens", 0)),
        "category": str(cat.get("choice", "unknown")),
        "categoryConfidence": round(float(cat.get("confidence", 0.0)), 4),
        "fidelityScore": round(float(fid.get("score", 0.0)), 3),
        "fidelityConfidence": round(float(fid.get("confidence", 0.0)), 4),
        "checks": {
            "readingOrderOk": _noul("reading_order_ok"),
            "tablesComplete": _noul("tables_complete"),
            "numbersAndDiceOk": _noul("numbers_and_dice_ok"),
            "textComplete": _noul("text_complete"),
            "hasOcrGlitches": _noul("has_ocr_glitches"),
        },
    }


def audit_flags(audit: dict | None) -> list[str]:
    """Derive human-readable filter flags from a Gemini Decision 2 audit."""
    if not audit:
        return []
    flags = ["Gemini audited"]
    checks = audit.get("checks") or {}
    if float(audit.get("fidelityScore", 3.0)) < 2.0:
        flags.append("Gemini: Low fidelity")
    if float(checks.get("readingOrderOk", 1.0)) < 0.65:
        flags.append("Gemini: Check reading order")
    if float(checks.get("tablesComplete", 1.0)) < 0.65:
        flags.append("Gemini: Check tables")
    if float(checks.get("numbersAndDiceOk", 1.0)) < 0.65:
        flags.append("Gemini: Check numbers/dice")
    if float(checks.get("textComplete", 1.0)) < 0.65:
        flags.append("Gemini: Missing text")
    if float(checks.get("hasOcrGlitches", 0.0)) >= 0.55:
        flags.append("Gemini: OCR glitches")
    return flags


def needs_visual_reread(audit: dict | None) -> bool:
    """Return True when Decision 2 indicates a page benefits from a visual Flash re-read."""
    if not audit:
        return True
    checks = audit.get("checks") or {}
    return (
        float(audit.get("fidelityScore", 0.0)) < 2.35
        or float(checks.get("hasOcrGlitches", 0.0)) >= 0.50
        or float(checks.get("numbersAndDiceOk", 1.0)) < 0.70
        or float(checks.get("tablesComplete", 1.0)) < 0.70
        or float(checks.get("readingOrderOk", 1.0)) < 0.70
        or float(checks.get("textComplete", 1.0)) < 0.70
    )


def _normalize_box(box) -> list[float]:
    if isinstance(box, (list, tuple)) and len(box) == 4:
        try:
            vals = [float(v) for v in box]
            if max(vals) > 1.01 and max(vals) <= 1000.0:
                vals = [v / 1000.0 for v in vals]
            x, y, r, b = (round(min(1.0, max(0.0, v)), 6) for v in vals)
            if x < r and y < b:
                return [x, y, r, b]
        except (TypeError, ValueError):
            pass
    return [0.02, 0.02, 0.98, 0.98]


def parse_visual_blocks(data: dict) -> list[dict]:
    """Validate structured Gemini visual blocks into safe viewer blocks."""
    raw_blocks = data.get("blocks") if isinstance(data, dict) else None
    if not isinstance(raw_blocks, list):
        raise ValueError("Gemini visual reading returned no blocks array.")
    out = []
    allowed = {"heading", "text", "table", "statblock", "list", "caption", "sidebar"}
    for entry in raw_blocks:
        if not isinstance(entry, dict):
            continue
        kind = str(entry.get("kind", "text")).lower()
        if kind not in allowed:
            kind = "text"
        box = _normalize_box(entry.get("box"))
        text = str(entry.get("text", "")).strip()
        rows = entry.get("rows")
        if kind == "table" and isinstance(rows, list) and rows:
            cells = []
            max_cols = 0
            clean_rows = [r for r in rows if isinstance(r, list) and r]
            for ri, row in enumerate(clean_rows):
                max_cols = max(max_cols, len(row))
                for ci, val in enumerate(row):
                    cells.append([ri, ci, 1, 1, str(val).strip()])
            if cells:
                out.append(
                    {
                        "kind": "table",
                        "box": box,
                        "text": text,
                        "shape": [len(clean_rows), max_cols],
                        "cells": cells,
                    }
                )
                continue
        if text:
            out.append({"kind": kind, "box": box, "text": text})
    if not out:
        raise ValueError("Gemini visual reading produced no usable blocks.")
    return out


def visual_read_page(
    pdf_bytes: bytes,
    api_key: str,
    model: str = DEFAULT_VISUAL_MODEL,
    requester=_post_json,
) -> dict:
    """Visually read one raw PDF page into structured blocks/tables via Gemini Flash."""
    b64 = base64.b64encode(pdf_bytes).decode("ascii")
    prompt = (
        "Read this tabletop RPG PDF page visually in true human reading order (respecting multi-column "
        "layouts, text wrapped around art, and columns restarting after full-width rules or headings). "
        "Transcribe printed text verbatim without modernizing, spell-correcting game terms, or dropping "
        "numbers, dice notation (e.g. 1D6, 2D4), M.D.C./S.D.C./HP/attribute values, or table rows. "
        "Return JSON with a `blocks` array. For tables or two-column index/price tables, set kind='table' "
        "and populate `rows` as a 2D array of cell strings. Provide approximate normalized [left, top, right, bottom] "
        "boxes in 0..1 when clear."
    )
    payload = {
        "contents": [
            {
                "parts": [
                    {"inline_data": {"mime_type": "application/pdf", "data": b64}},
                    {"text": prompt},
                ]
            }
        ],
        "generationConfig": {
            "temperature": 0.0,
            "responseMimeType": "application/json",
            "responseSchema": VISUAL_SCHEMA,
        },
    }
    candidates_models = [model] + [m for m in DEFAULT_VISUAL_FALLBACKS if m != model]
    last_err: Exception | None = None
    for candidate_model in candidates_models:
        t0 = time.perf_counter()
        try:
            raw = requester(
                GENERATE_ENDPOINT.format(model=candidate_model), api_key, payload, timeout=90, retries=2
            )
            elapsed_ms = round((time.perf_counter() - t0) * 1000, 1)
            candidates = raw.get("candidates") or []
            if not candidates:
                raise RuntimeError("Gemini visual reading returned no candidates.")
            parts = candidates[0].get("content", {}).get("parts") or []
            raw_text = "".join(str(p.get("text", "")) for p in parts).strip()
            parsed = json.loads(raw_text)
            blocks = parse_visual_blocks(parsed)
            usage = raw.get("usageMetadata") or {}
            return {
                "model": candidate_model,
                "elapsedMs": elapsed_ms,
                "inputTokens": int(usage.get("promptTokenCount", 0)),
                "outputTokens": int(usage.get("candidatesTokenCount", 0)),
                "blocks": blocks,
            }
        except Exception as exc:
            last_err = exc
            msg = str(exc)
            if any(tok in msg for tok in ("HTTP 429", "HTTP 503", "HTTP 404", "timed out")):
                continue
            raise
    raise last_err or RuntimeError("Gemini visual reading failed")
