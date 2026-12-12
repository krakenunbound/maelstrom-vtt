"""Conservative layout heuristics for PDF drafts. Never infer game mechanics."""

from __future__ import annotations

import re
from bisect import bisect
from collections import defaultdict
from html import escape
from statistics import median

import cv2
import numpy as np

cv2.setNumThreads(1)


def bounds(words):
    return min(w.x for w in words), min(w.y for w in words), max(w.r for w in words), max(w.b for w in words)


def area(box):
    return max(0, box[2] - box[0]) * max(0, box[3] - box[1])


def overlap(a, b):
    return area((max(a[0], b[0]), max(a[1], b[1]), min(a[2], b[2]), min(a[3], b[3])))


def inside(w, box):
    return box[0] <= w.cx < box[2] and box[1] <= w.cy < box[3]


def clusters(items, tolerance):
    groups = []
    for v in sorted(items):
        if not groups or v - groups[-1][0] > tolerance:
            groups.append([])
        groups[-1].append(v)
    return [median(group) for group in groups]


def rows_of(words):
    rows = []
    for word in sorted(words, key=lambda w: (w.cy, w.x)):
        if not rows or word.cy - rows[-1][0].cy > 0.5 * min(rows[-1][0].height, word.height):
            rows.append([])
        rows[-1].append(word)
    return [sorted(r, key=lambda w: w.x) for r in rows]


def grid_boxes(ink):
    """Look for connected horizontal and vertical rulings, in raster and vector books alike."""
    h, w = ink.shape
    horiz = cv2.morphologyEx(ink, cv2.MORPH_OPEN, np.ones((1, max(18, w // 28)), np.uint8))
    vert = cv2.morphologyEx(ink, cv2.MORPH_OPEN, np.ones((max(14, h // 65), 1), np.uint8))
    linework = cv2.dilate(horiz | vert, np.ones((3, 3), np.uint8))
    contours = cv2.findContours(linework, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)[0]
    for c in contours:
        x, y, dx, dy = cv2.boundingRect(c)
        if dx < w * 0.10 or dy < h * 0.023 or dx * dy > w * h * 0.92:
            continue
        box = x / w, y / h, (x + dx) / w, (y + dy) / h
        xs = np.nonzero((vert[y : y + dy, x : x + dx] > 0).sum(axis=0) > 0.51 * dy)[0]
        ys = np.nonzero((horiz[y : y + dy, x : x + dx] > 0).sum(axis=1) > 0.55 * dx)[0]
        xs = clusters(((x + i) / w for i in xs), 0.004)
        ys = clusters(((y + i) / h for i in ys), 0.004)
        if len(xs) >= 2 and len(ys) >= 2:
            yield box, xs, ys


def analysis_raster(im):
    gray = cv2.cvtColor(np.asarray(im), cv2.COLOR_RGB2GRAY)
    h, w = gray.shape
    scale = 1150 / max(w, h)
    return cv2.threshold(
        cv2.resize(gray, (round(w * scale), round(h * scale)), interpolation=cv2.INTER_AREA),
        170,
        255,
        cv2.THRESH_BINARY_INV,
    )[1]


def artwork(ink, words, images, excluded):
    """Return placed images and possible illustrations embedded in scanned page pixels."""
    candidates = [(box, "embedded") for box in images if 0.005 < area(box) < 0.80]
    if any(area(box) > 0.72 for box in images) or not candidates:
        h, w = ink.shape
        mask = ink.copy()
        for word in words:
            mask[
                max(0, int(word.y * h) - 1) : int(word.b * h) + 2,
                max(0, int(word.x * w) - 1) : int(word.r * w) + 2,
            ] = 0
        for box in excluded:
            x, y, r, b = box
            mask[int(y * h) : int(b * h), int(x * w) : int(r * w)] = 0
        expanded = cv2.dilate(mask, np.ones((10, 10), np.uint8))
        for c in cv2.findContours(expanded, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)[0]:
            x, y, dx, dy = cv2.boundingRect(c)
            if dx < w * 0.09 or dy < h * 0.05 or dx * dy < 0.012 * w * h:
                continue
            box = x / w, y / h, (x + dx) / w, (y + dy) / h
            if area(box) > 0.84 or cv2.countNonZero(mask[y : y + dy, x : x + dx]) < dx * dy * 0.035:
                continue
            candidates.append((box, "region"))
    output = []
    for box, kind in sorted(candidates, key=lambda a: -area(a[0])):
        if any(overlap(box, prev["box"]) > 0.66 * area(box) for prev in output):
            continue
        if any(overlap(box, g) > area(box) * 0.25 for g in excluded):
            continue
        covered = sum(inside(word, box) for word in words)
        output.append({"box": box, "kind": kind, "intersectsWords": covered})
    return sorted(output, key=lambda v: (v["box"][1], v["box"][0]))


def gutters(words):
    """Find repeated vertical whitespace between text runs without assuming a fixed midpoint."""
    if len(words) < 30:
        return []
    occupancy = np.zeros(501, dtype=int)
    typical = median(w.height for w in words)
    for word in words:
        if word.height < 1.55 * typical:
            occupancy[round(word.x * 500) : round(word.r * 500) + 1] += 1
    typical_count = float(np.percentile(occupancy[60:440], 75))
    if typical_count < 4:
        return []
    spaces = np.nonzero(occupancy <= max(1, typical_count * 0.09))[0]
    runs = np.split(spaces, np.where(np.diff(spaces) > 1)[0] + 1)
    candidates = []
    for run in runs:
        if len(run) < 5:
            continue
        mid = (int(run[0]) + int(run[-1])) / 1000
        if not 0.16 < mid < 0.84:
            continue
        left = [w for w in words if mid - 0.19 < w.cx < mid]
        right = [w for w in words if mid < w.cx < mid + 0.19]
        if min(len(left), len(right)) < (8 if len(run) >= 14 else 15):
            continue

        def active(side):
            return {int(w.cy * 25) for w in side}

        if len(active(left) & active(right)) < 4:
            continue
        narrow = int(run[len(run) // 2])
        candidates.append((len(run) / (1 + occupancy[narrow]), mid))
    cuts = []
    strongest = max((score for score, _ in candidates), default=0)
    for score, mid in sorted(candidates, reverse=True):
        # Repeated ordinary word spaces are common in aligned lists. Do not
        # treat them as gutters when there is one much wider column break.
        if score < strongest * 0.24 and score < 8:
            continue
        if all(abs(mid - c) > 0.195 for c in cuts):
            cuts.append(mid)
    return sorted(cuts[:3])


def make_table(box, matrix, kind):
    # Do not guess that a numeric first row is a header.
    header = not any(re.search(r"\d", x) for x in matrix[0])
    html = []
    for i, row in enumerate(matrix):
        tag = "th" if i == 0 and header else "td"
        html.append("<tr>" + "".join(f"<{tag}>{escape(s)}</{tag}>" for s in row) + "</tr>")
    return {
        "kind": "table",
        "box": box,
        "method": kind,
        "cells": matrix,
        "html": "<table>\n" + "\n".join(html) + "\n</table>",
    }


def grid_tables(ink, words):
    tables, frames, used = [], [], set()
    for box, xs, ys in grid_boxes(ink):
        body = [w for w in words if inside(w, box) and w not in used]
        if len(body) < 3:
            continue
        if len(xs) < 3 or len(ys) < 3 or len(xs) > 32 or len(ys) > 100:
            if len(xs) == len(ys) == 2:
                frames.append(box)
            continue
        cells = [[[] for _ in xs[1:]] for _ in ys[1:]]
        for word in body:
            cells[bisect(ys[1:-1], word.cy)][bisect(xs[1:-1], word.cx)].append(word)
        if sum(bool(cell) for row in cells for cell in row) < max(4, len(cells) * 1.35):
            continue
        matrix = [[" ".join(w.text for line in rows_of(cell) for w in line) for cell in row] for row in cells]
        tables.append(make_table(box, matrix, "ruled"))
        used.update(body)
    return tables, frames, used


def range_tables(lines):
    """A run of printed number ranges can anchor multi-line results without a grid."""
    pattern = re.compile(r"^\d{1,4}[-–—]\d{1,4}$")
    runs = []
    for i, row in enumerate(lines):
        if len(row) < 2:
            continue
        # An open upper band can end an aligned range table. A modifier
        # in surrounding prose must not seed a table by itself.
        terminal = re.fullmatch(r"(\d{1,4})\+", row[0].text)
        if terminal and runs:
            previous = lines[runs[-1][-1]][0].text
            if not pattern.fullmatch(previous) or int(terminal[1]) != int(re.split("[-–—]", previous)[1]) + 1:
                continue
        elif not pattern.fullmatch(row[0].text):
            continue
        if (
            not runs
            or i - runs[-1][-1] > 6
            or lines[runs[-1][-1]][0].text.endswith("+")
            or abs(row[0].x - lines[runs[-1][0]][0].x) > 0.028
            or abs(row[1].x - lines[runs[-1][0]][1].x) > 0.025
        ):
            runs.append([])
        runs[-1].append(i)
    used, tables = set(), []
    for run in runs:
        if len(run) < 3:
            continue
        # Estimate further columns from repeated left edges after large gaps.
        starts = [median(lines[i][1].x for i in run)]
        candidates = []
        for i in run:
            row = lines[i]
            for prev, w in zip(row[1:], row[2:]):
                if w.x - prev.r > 0.012:
                    candidates.append(w.x)
        for x in clusters(candidates, 0.014):
            if sum(abs(v - x) < 0.009 for v in candidates) >= len(run) * 0.45 and x - starts[-1] > 0.05:
                starts.append(x)
        end = run[-1] + 1
        while (
            end < len(lines)
            and end - run[-1] < 5
            and lines[end][0].x >= starts[0] - 0.008
            and (lines[end][0].cy - lines[end - 1][0].cy < 1.6 * lines[end][0].height)
        ):
            end += 1
        if any(i in used for i in range(run[0], end)):
            continue
        matrix = []
        for begin, stop in zip(run, run[1:] + [end]):
            cells = [[] for _ in range(1 + len(starts))]
            for i in range(begin, stop):
                for j, w in enumerate(lines[i]):
                    col = 0 if i == begin and j == 0 else max(1, bisect(starts, w.x + 0.009))
                    cells[col].append(w.text)
            matrix.append([" ".join(v) for v in cells])
        start = run[0]
        if (
            start > 0
            and start - 1 not in used
            and len(lines[start - 1]) <= 12
            and lines[start][0].cy - lines[start - 1][0].cy < 1.9 * lines[start][0].height
        ):
            header = [[] for _ in matrix[0]]
            for word in lines[start - 1]:
                header[bisect(starts, word.cx)].append(word.text)
            if all(header):
                matrix.insert(0, [" ".join(v) for v in header])
                start -= 1
        selected = [w for row in lines[start:end] for w in row]
        tables.append(make_table(bounds(selected), matrix, "ranges"))
        used.update(range(start, end))
    return tables, used


def aligned_tables(lines):
    """Unruled tables require repeated column starts and row spacing. Never drop an unmatched cell."""
    tables, used = range_tables(lines)
    runs = []
    for i, line in enumerate(lines):
        if i in used:
            continue
        cells = []
        for word in line:
            if not cells or word.x - cells[-1][-1].r > max(0.014, word.height * 1.25):
                cells.append([])
            cells[-1].append(word)
        if not 2 <= len(cells) <= 14 or sum(len(w.text) for w in line) > 150:
            continue
        starts = [cell[0].x for cell in cells]
        if (
            not runs
            or runs[-1][-1][0] + 1 != i
            or len(runs[-1][0][1]) != len(starts)
            or (
                max(abs(a - b) for a, b in zip(starts, runs[-1][0][1])) > 0.016
                or line[0].cy - lines[i - 1][0].cy > line[0].height * 2.4
            )
        ):
            runs.append([])
        runs[-1].append((i, starts, [" ".join(w.text for w in cell) for cell in cells]))
    for run in runs:
        if len(run) < 3:
            continue
        matrix = [entry[2] for entry in run]
        if len(matrix[0]) == 2 and not any(re.search(r"\d", row[0] + row[-1]) for row in matrix):
            continue
        covered = [w for i, _, _ in run for w in lines[i]]
        tables.append(make_table(bounds(covered), matrix, "aligned"))
        used.update(i for i, _, _ in run)
    return tables, used


def inline(words):
    groups = []
    for word in words:
        style = word.bold, word.italic
        if not groups or style != groups[-1][0]:
            groups.append((style, []))
        groups[-1][1].append(word.text)
    parts = []
    for (bold, italic), tokens in groups:
        value = escape(" ".join(tokens))
        if italic:
            value = "<i>" + value + "</i>"
        if bold:
            value = "<b>" + value + "</b>"
        parts.append(value)
    return " ".join(parts)


def prose(lines, typical, left, right):
    blocks = []
    para = []

    def emit():
        if para:
            raw = " ".join(inline(line) for line in para)
            # Only an explicit discretionary hyphen may be removed automatically.
            raw = re.sub("\u00ad (?=[a-z])", "", raw)
            blocks.append(
                {
                    "kind": "paragraph",
                    "box": bounds([w for row in para for w in row]),
                    "html": "<p>" + raw + "</p>",
                }
            )
            para.clear()

    for line in lines:
        if not line:
            emit()
            continue
        x, y, r, b = bounds(line)
        height = median(word.height for word in line)
        value = " ".join(w.text for w in line)
        heading = (
            len(value) < 115
            and any(c.isalpha() for c in value)
            and (
                height > typical * 1.23
                or (len(value) < 72 and (all(w.bold for w in line) or (value.isupper() and len(value) > 3)))
            )
        )
        if heading:
            emit()
            blocks.append({"kind": "heading", "box": (x, y, r, b), "html": "<h>" + escape(value) + "</h>"})
            continue
        if para:
            prev = para[-1]
            px, py, pr, pb = bounds(prev)
            leading = y - py
            sep = value.startswith(("•", "●", "▪", "◦")) or re.match(r"^\d+[.)]\s", value)
            indent = x - px > 0.009 and x - left < 0.055
            change = line[0].line[:-1] != prev[-1].line[:-1]
            short = right - pr > (right - left) * 0.13
            if (
                leading > 1.46 * typical
                or sep
                or indent
                or (change and (short or prev[-1].text.endswith((".", "!", "?", ":"))))
                or (short and prev[-1].text.endswith((".", "!", "?")))
                or abs(x - px) > 0.09
            ):
                emit()
        para.append(line)
    emit()
    return blocks


def layout(words, ink, images, column_count=None):
    tables, frames, used = grid_tables(ink, words)
    remaining = [w for w in words if w not in used]
    cuts = gutters(remaining) if column_count is None else [n / column_count for n in range(1, column_count)]
    typical = median([w.height for w in remaining if len(w.text) > 1] or [0.014])
    columns = defaultdict(list)
    spans = list(tables)
    anchors = defaultdict(list)
    for word in remaining:
        anchors[word.line].append(word)
    for line in anchors.values():
        # A line spanning a gutter splits the page into bands. A large internal gap instead
        # indicates two columns accidentally reported as a single PDF line.
        x, y, r, b = bounds(line)
        crossing = [c for c in cuts if x < c - 0.015 and r > c + 0.015]
        wide = crossing and any(
            (
                any(w.x < c < w.r for w in line)
                or min(abs(w.r - c) for w in line) + min(abs(w.x - c) for w in line) < 0.016
            )
            for c in crossing
        )
        if wide and (median(w.height for w in line) > 1.15 * typical or len(line) > 9):
            spans.extend(prose([sorted(line, key=lambda w: w.x)], typical, x, r))
        else:
            for word in line:
                columns[bisect(cuts, word.cx)].append(word)
    artwork_boxes = artwork(ink, words, images, [t["box"] for t in tables])
    blocks = []
    edges = [0] + cuts + [1]
    for col, ws in sorted(columns.items()):
        lines = rows_of(ws)
        unruled, covered = aligned_tables(lines)
        blocks.extend(unruled)
        lines = [[] if i in covered else row for i, row in enumerate(lines)]
        left, right = min(w.x for w in ws), max(w.r for w in ws)
        breaks = sorted(
            [
                item["box"][1]
                for item in spans
                if item["box"][0] < edges[col + 1] and item["box"][2] > edges[col]
            ]
        )
        split_lines = []
        last_y = -1
        for line in lines:
            if line:
                if bisect(breaks, line[0].cy) != bisect(breaks, last_y):
                    split_lines.append([])
                last_y = line[0].cy
            split_lines.append(line)
        blocks.extend(prose(split_lines, typical, left, right))
    blocks.extend(spans)
    return blocks, cuts, frames, artwork_boxes


def reading_order(blocks, cuts):
    def spanning(b):
        x, _, r, _ = b["box"]
        return any(x < c - 0.014 and c + 0.014 < r for c in cuts)

    breaks = sorted(b["box"][1] for b in blocks if spanning(b))

    def key(b):
        x, y, r, _ = b["box"]
        return (bisect(breaks, y), -1 if spanning(b) else bisect(cuts, (x + r) / 2), y, x)

    return sorted(blocks, key=key)
