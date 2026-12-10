"use strict";
// Map Studio opens Universal VTT maps (.dd2vtt from Dungeondraft, .df2vtt from DungeonFog, .uvtt) and a
// Dungeondraft project (.dungeondraft_map) through the Universal VTT exports saved beside it: the
// stand-alone Map Maker's src/project/uvtt.rs and dungeondraft.rs, ported. Import only: Maelstrom never
// writes these files (maps for other VTTs are the stand-alone's).
const fs = require("node:fs");
const path = require("node:path");
const os = require("node:os");
const crypto = require("node:crypto");

const FEET_PER_SQUARE = 5;
const MAX_FILE = 100 * 1024 * 1024;
const MAX_EXPORTS = 32;

function fail(message) {
  const error = new Error(message);
  error.studio = true;
  throw error;
}

function color(value, fallback) {
  const hex = String(value ?? fallback).replace(/^#/, "");
  if (!(hex.length === 6 || hex.length === 8) || !/^[0-9a-f]+$/i.test(hex)) fail("Invalid Universal VTT light color.");
  // Dungeondraft writes AARRGGBB; the editor keeps the colour apart from the strength.
  return `#${hex.slice(-6).toLowerCase()}`;
}
const finite = (v) => typeof v === "number" && Number.isFinite(v);
const point = (p) => ({ x: Number(p?.x) || 0, y: Number(p?.y) || 0 });

// A Universal VTT map as a Map Studio project: its picture on a locked Map picture layer, its walls,
// doors (windows in Dungeondraft's), secret doors and lights. assets: { imageImport, validateProject }.
async function importUvtt(data, filename, assets) {
  const text = Buffer.from(data).toString("utf8").replace(/^﻿/, "");
  let map;
  try {
    map = JSON.parse(text);
  } catch {
    fail("Invalid Universal VTT map");
  }
  const dungeondraft = /\.dd2vtt$/i.test(filename);
  const res = map?.resolution ?? {};
  const grid = Number(res.pixels_per_grid);
  if (!finite(grid) || grid < 5 || grid > 1000) fail("Invalid Universal VTT pixels_per_grid.");
  const origin = point(res.map_origin);
  const size = point(res.map_size);
  const pixel = (p) => [(Number(p.x) - origin.x) * grid, (Number(p.y) - origin.y) * grid];
  let encoded = String(map.image ?? "");
  const url = /^data:image\/[^;]+;base64,(.*)$/s.exec(encoded);
  if (url) encoded = url[1];
  const bitmap = Buffer.from(encoded, "base64");
  if (!bitmap.length) fail("Invalid embedded map image");
  // This edition of the Inn's Cellar exports the bookcase passage as an ordinary closed portal.
  const cellar = dungeondraft && crypto.createHash("sha256").update(bitmap).digest("hex") === "f1b0ded75e3b4f4885f7d87d1f611c507659c060521cebf2be36c71f6768430a";
  let meta;
  try {
    meta = await require("sharp")(bitmap, { limitInputPixels: 300_000_000 }).metadata();
  } catch {
    fail("Unreadable embedded map image");
  }
  const { width, height } = meta;
  if (Math.round(size.x * grid) !== width || Math.round(size.y * grid) !== height) fail("The embedded image dimensions do not match the Universal VTT grid.");

  const walls = [];
  for (const raw of [...(map.line_of_sight ?? []), ...(map.objects_line_of_sight ?? [])]) {
    const pathPoints = (Array.isArray(raw) ? raw : []).map(point).filter((p, i, all) => i === 0 || p.x !== all[i - 1].x || p.y !== all[i - 1].y);
    if (pathPoints.length >= 2) walls.push({ id: `wall-${walls.length}`, type: "wall", points: pathPoints.flatMap(pixel) });
  }
  (map.portals ?? []).forEach((portal, index) => {
    const [a, b] = (portal.bounds ?? []).map(point);
    if (!a || !b || (a.x === b.x && a.y === b.y)) fail("A Universal VTT portal needs distinct endpoints.");
    let type;
    let flags;
    if (portal.secret === true || (cellar && a.x === 26 && Math.abs(a.y - 10.017461) < 1e-6 && b.x === 26 && Math.abs(b.y - 9.017461) < 1e-6)) {
      type = "secret";
      flags = ["toggleable", "hidden", ...(portal.closed === false ? ["open"] : [])];
    } else if (dungeondraft && portal.closed === false) [type, flags] = ["window", ["toggleable", "allow_vision"]];
    else if (portal.closed === false) [type, flags] = ["door", ["toggleable", "open"]];
    else [type, flags] = ["door", ["toggleable"]];
    walls.push({ id: `portal-${index}`, type, flags, points: [...pixel(a), ...pixel(b)] });
  });

  const baked = Boolean(map.environment?.baked_lighting);
  const lights = (map.lights ?? []).map((light, index) => {
    const [x, y] = pixel(point(light.position));
    const range = finite(Number(light.range)) ? Math.max(0, Number(light.range)) * FEET_PER_SQUARE : 0;
    const dim = Math.min(10000, Math.max(0.01, range));
    const intensity = light.intensity ?? 1;
    return { id: `light-${index}`, x, y, color: color(light.color, "ffffff"), bright: Math.min(dim, Math.max(0, dim / 2)), dim, strength: intensity * 100, on: !baked && intensity > 0 && range > 0, shadows: light.shadows ?? true };
  });

  const name = (path.parse(String(filename)).name.trim() || "Universal VTT map").slice(0, 120);
  const ambient = color(baked ? null : map.environment?.ambient_light, "ffffff");
  const project = {
    version: 1, name, width, height, grid, gridDistance: FEET_PER_SQUARE, gridUnits: "ft", gridShow: false, background: "#000000",
    walls, lights, effects: [], ambient: { preset: "custom", color: ambient, alpha: 1, shadows: false },
    layers: [{ id: "map", name: "Map picture", visible: true, locked: true }, { id: "objects", name: "Objects", visible: true, locked: false }],
    activeLayer: "objects", objects: [],
  };
  // The whole map checked before its picture joins the library.
  const checked = assets.validateProject(project);
  const asset = await assets.imageImport(bitmap, `${name}.png`);
  checked.objects = [{ id: "map-picture", assetId: asset.id, name, x: 0, y: 0, width, height, rotation: 0, visible: true, layer: "map" }];
  return assets.validateProject(checked);
}

const separator = (c) => /[\s\-_–—.]/.test(c);

// The Universal VTT exports beside a Dungeondraft project (named after it, a few folders deep at most).
function exportsBeside(file, stem) {
  const found = [];
  const walk = (dir, depth) => {
    if (depth > 3 || found.length > MAX_EXPORTS) return;
    let entries;
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true }).sort((a, b) => (a.name < b.name ? -1 : 1));
    } catch {
      return;
    }
    for (const entry of entries) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(full, depth + 1);
      else if (/\.(dd2vtt|uvtt|df2vtt)$/i.test(entry.name)) {
        const rest = path.parse(entry.name).name.toLowerCase();
        if (rest.startsWith(stem) && (rest.length === stem.length || separator(rest[stem.length]))) found.push(full);
      }
    }
  };
  walk(path.dirname(file), 1);
  return found;
}

// Files named like the project, in the folders given (and Downloads, Desktop, Documents/Kraken VTT), a few deep.
function findProject(roots, filename, data) {
  const target = filename.toLowerCase();
  const out = [];
  const walk = (dir, depth) => {
    if (depth > 6 || out.length) return;
    let entries;
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(full, depth + 1);
      else if (entry.name.toLowerCase() === target) {
        try {
          if (fs.statSync(full).size === data.length && fs.readFileSync(full).equals(data)) out.push(full);
        } catch {
          /* unreadable: not it */
        }
      }
      if (out.length) return;
    }
  };
  for (const root of roots) if (!out.length) walk(root, 1);
  return out[0] ?? null;
}

// A Dungeondraft project: its Universal VTT exports opened (the first, then the others as more tabs).
async function importDungeondraftMap(data, filename, assets, { source = "", folders = [] } = {}) {
  const bytes = Buffer.from(data);
  const stem = path.parse(String(filename)).name;
  if (!stem) fail("Missing Dungeondraft project name.");
  let project;
  try {
    project = JSON.parse(bytes.toString("utf8").replace(/^﻿/, ""));
  } catch {
    fail("Invalid Dungeondraft project");
  }
  const world = project?.world ?? {};
  if (!(Number(world.width) > 0 && Number(world.height) > 0 && world.levels && typeof world.levels === "object")) fail("This file is missing its Dungeondraft map levels.");
  const dimensions = `${world.width}x${world.height}`;
  const home = os.homedir();
  const roots = [...folders, path.join(home, "Downloads"), path.join(home, "Desktop"), path.join(home, "Documents", "Maelstrom VTT"), path.join(home, "Documents", "Kraken VTT")];
  const explicit = source && path.isAbsolute(source) && fs.existsSync(source) && path.basename(source).toLowerCase() === path.basename(filename).toLowerCase() && fs.readFileSync(source).equals(bytes) ? source : null;
  const file = explicit ?? findProject(roots, path.basename(filename), bytes);
  const companions = file ? exportsBeside(file, stem.toLowerCase()) : [];
  if (!companions.length) fail("No matching Universal VTT exports were found beside this Dungeondraft project. Open a .dd2vtt export directly, or keep the project with its exports in Downloads, Desktop or your Dungeondraft folders.");
  if (companions.length > MAX_EXPORTS) fail(`This project has more than ${MAX_EXPORTS} matching exports. Open the exports individually.`);
  const projects = [];
  const skipped = [];
  for (const full of companions) {
    const name = path.basename(full);
    try {
      if (fs.statSync(full).size > MAX_FILE) fail("File exceeds the import size limit.");
      const opened = await importUvtt(fs.readFileSync(full), name, assets);
      const title = path.parse(name).name;
      let label = [...title].slice([...stem].length).join("").replace(/^[\s\-_–—.]+/, "");
      const cut = label.indexOf(` - ${dimensions} - `);
      if (cut >= 0) label = label.slice(0, cut);
      if (label) opened.name = label.slice(0, 120);
      projects.push(opened);
    } catch (error) {
      skipped.push(`${name}: ${error.message}`);
    }
  }
  if (!projects.length) fail(`Could not open any companion exports. ${skipped.join(" ")}`);
  const [first, ...rest] = projects;
  return { project: first, additionalProjects: rest, skippedExports: skipped };
}

module.exports = { importUvtt, importDungeondraftMap };
