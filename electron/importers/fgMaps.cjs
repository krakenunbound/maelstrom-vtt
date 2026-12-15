const { zipSync, strToU8 } = require("fflate");
const { readModule, modulePicture } = require("./fgModule.cjs");

// An FG adventure module's maps as a prepared map bundle Kraken opens the
// way it opens any (bundle.json with Foundry-shaped scenes, and the
// pictures), plus what Kraken keeps per scene itself: FG's shortcuts as pins
// (labels linked to the story entry or encounter) and FG's FX layers.
//
// FG keeps an image's layers with walls (occluders), lights and shortcuts in
// image-centred coordinates; Kraken's scenes start at the picture's top left.
// FG's y axis points up (Unity), so y is flipped.

const list = (value) => (Array.isArray(value) ? value : value && typeof value === "object" ? [value] : []);
const nums = (text) =>
  String(text ?? "")
    .split(",")
    .filter((part) => part.trim() !== "")
    .map(Number)
    .filter((value) => Number.isFinite(value));

// A picture's pixel size from its header (PNG, JPEG, WebP).
function pictureSize(bytes) {
  const b = Buffer.from(bytes);
  if (b.length > 24 && b.toString("ascii", 1, 4) === "PNG") return { width: b.readUInt32BE(16), height: b.readUInt32BE(20) };
  if (b.length > 30 && b.toString("ascii", 0, 4) === "RIFF" && b.toString("ascii", 8, 12) === "WEBP") {
    const chunk = b.toString("ascii", 12, 16);
    if (chunk === "VP8X") return { width: 1 + b.readUIntLE(24, 3), height: 1 + b.readUIntLE(27, 3) };
    if (chunk === "VP8 ") return { width: b.readUInt16LE(26) & 0x3fff, height: b.readUInt16LE(28) & 0x3fff };
    if (chunk === "VP8L") {
      const bits = b.readUInt32LE(21);
      return { width: (bits & 0x3fff) + 1, height: ((bits >> 14) & 0x3fff) + 1 };
    }
  }
  if (b[0] === 0xff && b[1] === 0xd8) {
    let at = 2;
    while (at < b.length - 9) {
      if (b[at] !== 0xff) {
        at += 1;
        continue;
      }
      const marker = b[at + 1];
      const length = b.readUInt16BE(at + 2);
      if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker)) return { width: b.readUInt16BE(at + 7), height: b.readUInt16BE(at + 5) };
      at += 2 + length;
    }
  }
  return null;
}

// A layer's offset from its 4x4 matrix (column-major: the translation is 12, 13).
function layerOffset(layer) {
  const matrix = nums(layer?.matrix);
  return matrix.length === 16 ? { x: matrix[12], y: matrix[13] } : { x: 0, y: 0 };
}

// A layer's scale and turn from its matrix (column-major 4x4).
function layerShape(layer) {
  const m = nums(layer?.matrix);
  if (m.length !== 16) return { sx: 1, sy: 1, rotation: 0 };
  const sx = Math.hypot(m[0], m[1]) || 1;
  const sy = Math.hypot(m[4], m[5]) || 1;
  // FG's y is up, the screen's down: a turn counter-clockwise in FG is clockwise here.
  const rotation = Math.round((-Math.atan2(m[1], m[0]) * 180) / Math.PI);
  return { sx, sy, rotation: ((rotation % 360) + 360) % 360 };
}

// FG's #AARRGGBB (or #RRGGBB) colour as #RRGGBB.
function fgColor(value, fallback) {
  const match = /^#(?:[0-9a-f]{2})?([0-9a-f]{6})$/i.exec(String(value ?? ""));
  return match ? `#${match[1].toUpperCase()}` : fallback;
}

// FG's text layer fonts (file names) as the label fonts Kraken has.
function fgFont(file) {
  const name = String(file ?? "").toLowerCase();
  if (name.includes("bebas")) return "Bebas Neue";
  if (name.includes("cinzel")) return "Cinzel";
  if (name.includes("signika")) return "Signika";
  if (name.includes("courier") || name.includes("mono")) return "Courier New";
  if (name.includes("georgia") || name.includes("serif")) return "Georgia";
  return "Bebas Neue";
}

const FX_MAP = { rain: "rain", snow: "snow", blizzard: "blizzard", myst: "fog", clouds: "clouds", water: "water", ocean: "water" };

// A pin's words: the entry's name without FG's sort code ("000.002.31 21. Cave of the Bats" -> "21. Cave of the
// Bats"; the room's own number stays).
const pinText = (name) => String(name ?? "").replace(/^\d+(\.\d+)+\s+/, "").slice(0, 200);

// One FG image record as a scene for the bundle, and Kraken's extras for it.
// names: the module's records' names by path ("encounter.id-00007"), for an older module's pins (they carry no name).
// A map from a Foundry module (electron/importers/foundryModule.cjs keeps its Foundry scene whole): the
// scene as the table reads an Adventure Bundler scene, its notes as pins to their story pages, and the
// pictures its tiles and placed creatures use carried with it.
function foundryImageScene(record, moduleName, sceneId, label, sceneOf = () => null) {
  const given = record.data.foundryScene;
  const picture = modulePicture(given.background?.src, moduleName);
  if (!picture) return null;
  const size = pictureSize(picture.bytes);
  if (!size) return null;
  const file = `${sceneId}${String(given.background.src).slice(String(given.background.src).lastIndexOf(".")).toLowerCase()}`;
  const extraFiles = {};
  for (const src of [...(given.tiles ?? []).map((tile) => tile.texture?.src), ...(given.tokens ?? []).map((token) => token.texture?.src)]) {
    if (!src || extraFiles[src]) continue;
    const found = modulePicture(src, moduleName);
    if (found) extraFiles[src] = found.bytes;
  }
  const grid = Number(typeof given.grid === "number" ? given.grid : given.grid?.size) || 100;
  const pins = (given.notes ?? [])
    .filter((note) => note.krakenLink)
    .map((note) => ({
      x: Math.round(Number(note.x) || 0),
      y: Math.round(Number(note.y) || 0),
      text: pinText(String(note.text ?? "").trim() || String(note.krakenLink).replace(/@.*$/, "")),
      icon: "pin",
      size: Math.round(Math.min(0.6, Math.max(0.2, (Number(note.iconSize) || 40) / grid)) * 100) / 100,
      group: "Map keys",
      link: { kind: "fg", id: note.krakenLink, class: String(note.krakenLink).split(".")[0] },
    }));
  return {
    // Stairs to another floor (foundryModule.cjs: a record path) lead to that floor's scene on the table.
    scene: { ...given, _id: sceneId, name: record.name, background: { ...(given.background ?? {}), src: file }, notes: [], regions: (given.regions ?? []).map((region) => { const to = region.flags?.kraken; if (!to?.toPath) return region; const id = sceneOf(to.toPath); return id ? { ...region, flags: { ...region.flags, kraken: { to: { sceneId: id, x: to.x, y: to.y } } } } : null; }).filter(Boolean) },
    gridOffset: { x: 0, y: 0 },
    legacyGridOffset: { x: 0, y: 0 },
    file,
    bytes: picture.bytes,
    extraFiles,
    pins,
    fx: [],
    tiles: [],
    texts: [],
    groups: [],
    baseAt: { x: 0, y: 0 },
    label,
  };
}

function projectedImageScene(record, moduleName, sceneId, label) {
  const proj = record.data?.scene;
  if (!proj || proj.sceneVersion !== 1 || proj.coordSpace !== "top-left-px") return null;
  if (!proj.bitmap) return null;
  const picture = modulePicture(proj.bitmap, moduleName);
  if (!picture) return null;
  const size = pictureSize(picture.bytes);
  // Never silently draw stale projected geometry over a changed bitmap
  if (!size || size.width !== proj.width || size.height !== proj.height) return null;
  const ext = proj.bitmap.includes(".") ? proj.bitmap.slice(proj.bitmap.lastIndexOf(".")).toLowerCase() : ".png";
  const file = `${sceneId}${ext}`;
  const tiles = (proj.tiles ?? []).map((tile) => {
    const pic = tile.bitmap ? modulePicture(tile.bitmap, moduleName) : null;
    return pic ? { ...tile, bytes: pic.bytes } : tile;
  });
  return {
    scene: {
      _id: sceneId,
      name: record.name,
      width: size.width,
      height: size.height,
      padding: 0,
      backgroundColor: "#000000",
      grid: proj.grid ?? { size: 50, type: 1, distance: 5, units: "ft", color: "#000000", alpha: 0.2 },
      background: { src: file },
      walls: proj.walls ?? [],
      lights: proj.lights ?? [],
      ...(Array.isArray(proj.regions) && proj.regions.length ? { regions: proj.regions } : {}),
      tokens: proj.tokens ?? [],
      notes: [],
      darkness: proj.darkness ?? 0,
      ...(proj.ambient ? { ambient: proj.ambient } : {}),
      ...(proj.tokenLock ? { tokenLock: true } : {}),
      ...(proj.playerDrawing === false ? { playerDrawing: false } : {}),
      ...(proj.previewVision ? { previewVision: true } : {}),
    },
    gridOffset: proj.gridOffset ?? { x: 0, y: 0 },
    legacyGridOffset: proj.legacyGridOffset ?? null,
    file,
    bytes: picture.bytes,
    pins: proj.pins ?? [],
    fx: proj.fx ?? [],
    tiles,
    texts: proj.texts ?? [],
    groups: proj.groups ?? [],
    baseAt: proj.baseAt ?? { x: 0, y: 0 },
    label,
    fromProjection: true,
  };
}

function projectScene(record, moduleName, label = moduleName, names = new Map()) {
  const raw = imageScene(record, moduleName, "proj", label, names, () => null, { skipProjection: true });
  if (!raw?.scene) return null;
  const bitmap = record.data?.foundryScene?.background?.src
    ?? (list(record.data?.image?.layers?.layer).find((l) => l.type === "image" && l.bitmap)?.bitmap ?? record.data?.image?.bitmap ?? "");
  const cleanBitmap = String(bitmap).split("@")[0].replaceAll("\\", "/");
  return {
    sceneVersion: 1,
    coordSpace: "top-left-px",
    bitmap: cleanBitmap,
    width: raw.scene.width,
    height: raw.scene.height,
    grid: raw.scene.grid,
    gridOffset: raw.gridOffset ?? { x: 0, y: 0 },
    legacyGridOffset: raw.legacyGridOffset ?? null,
    darkness: raw.scene.darkness ?? 0,
    ...(raw.scene.ambient ? { ambient: raw.scene.ambient } : {}),
    ...(raw.scene.tokenLock ? { tokenLock: true } : {}),
    ...(raw.scene.playerDrawing === false ? { playerDrawing: false } : {}),
    ...(raw.scene.previewVision ? { previewVision: true } : {}),
    walls: raw.scene.walls ?? [],
    lights: raw.scene.lights ?? [],
    ...(Array.isArray(raw.scene.regions) && raw.scene.regions.length ? { regions: raw.scene.regions } : {}),
    pins: raw.pins ?? [],
    fx: raw.fx ?? [],
    tiles: (raw.tiles ?? []).map(({ bytes, ...rest }) => rest),
    texts: raw.texts ?? [],
    groups: raw.groups ?? [],
    baseAt: raw.baseAt ?? { x: 0, y: 0 },
  };
}

function imageScene(record, moduleName, sceneId, label = moduleName, names = new Map(), sceneOf = () => null, { skipProjection = false } = {}) {
  if (!skipProjection && record.data?.scene) {
    const projected = projectedImageScene(record, moduleName, sceneId, label);
    if (projected) return projected;
  }
  if (record.data?.foundryScene) return foundryImageScene(record, moduleName, sceneId, label, sceneOf);
  const image = record.data?.image ?? {};
  const layers = list(image.layers?.layer);
  // FG Unity's layers; an older module's image is its bitmap alone (no layers).
  const base = layers.find((layer) => layer.type === "image" && layer.bitmap) ?? (image.bitmap ? { type: "image", bitmap: image.bitmap } : null);
  const picture = base ? modulePicture(base.bitmap, moduleName) : null;
  if (!picture) return null;
  const size = pictureSize(picture.bytes);
  if (!size) return null;
  // FG writes no size for its default grid (50 pixels): a map with the grid on and no size is that.
  const [gridW] = nums(image.gridsize).length && nums(image.gridsize)[0] > 0 ? nums(image.gridsize) : [50];
  const [offsetX = 0, offsetY = 0] = nums(image.gridoffset);
  // The record's explicit scale also gives the unit. FG maps can instead store just the distance.
  const scaleMatch = /^\s*(\d+(?:\.\d+)?)\s*([a-z]*)/i.exec(String(record.data?.scale ?? ""));
  const imageDistance = Number(image.distancebaseunit ?? record.data?.distancebaseunit);
  const squareDistance = scaleMatch && Number(scaleMatch[1]) > 0
    ? { value: Number(scaleMatch[1]), units: (scaleMatch[2] || "ft").toLowerCase() }
    : { value: Number.isFinite(imageDistance) && imageDistance > 0 ? imageDistance : 5, units: "ft" };
  // The picture layer's own place: an older module's is 0 (FG's origin the picture's centre); a newer one's
  // is half the picture (its origin the picture's top left, y up: Ghosts of Saltmarsh's (925, -925) on a 1850
  // map). Every layer is placed from it, so walls, pins and tiles land on the picture either way.
  const baseAt = layerOffset(base);
  const offsetOf = (layer) => {
    const shift = layerOffset(layer);
    return { x: shift.x - baseAt.x, y: shift.y - baseAt.y };
  };
  // FG point (a wall's, a light's, a mask's) -> scene pixel. FG keeps these in the image's own coordinates
  // (not moved with their layer): from its origin, y up. Measured on Saltmarsh's maps: walls land on the
  // picture's lines this way (with the layer's place added again they fell off the picture).
  const at = (x, y) => ({ x: size.width / 2 + x - baseAt.x, y: size.height / 2 - (y - baseAt.y) });
  // FG's lighting. Off (an older module, most maps): daylight. On: dark but where its lights reach, unless the
  // map has ambient light: its colour sets how light the map is (sunlight near day, dusk, moonlight half, black
  // none) and tints it; with an ambient mask the ambient light falls only inside the mask, the rest stays dark.
  const lighting = image.uselighting === "on" || image.uselighting === true;
  const ambientData = image.ambient && typeof image.ambient === "object" ? image.ambient : null;
  const ambientOn = Boolean(ambientData) && [true, 1, "1", "on", "true"].includes(ambientData.on);
  const argb = /^#?([0-9a-f]{2})([0-9a-f]{6})$/i.exec(String(ambientData?.ambientcolor ?? ""));
  const ambientColor = argb ? `#${argb[2]}` : null;
  const ambientLevel = argb
    ? (() => {
        const [r, g, b] = [0, 2, 4].map((at) => parseInt(argb[2].slice(at, at + 2), 16) / 255);
        return (parseInt(argb[1], 16) / 255) * Math.min(1, 0.2126 * r + 0.7152 * g + 0.0722 * b);
      })()
    : 1;
  const ambientDark = Math.round((1 - ambientLevel) * 100) / 100;
  const walls = [];
  let n = 0;
  for (const layer of layers) {
    for (const occluder of list(layer.occluders?.occluder)) {
      const points = nums(occluder.points);
      if (occluder.closed && points.length >= 6) points.push(points[0], points[1]);
      // A toggleable occluder is a door; hidden too (FG's Toggleable Wall), a secret one the players do not see.
      const secret = occluder.hidden && !occluder.allow_vision && !occluder.terrain && !occluder.pit;
      // FG marks terrain toggleable too (the GM may switch it): it is never a door.
      const door = occluder.toggleable && !occluder.terrain ? (secret ? 2 : 1) : 0;
      const vision = Boolean(occluder.allow_vision);
      // FG's terrain wall (trees, rocks, a hedge): seen into, not through: a limited wall (the second one blocks).
      const sense = vision ? 0 : occluder.terrain ? 10 : 20;
      const move = occluder.allow_move ? 0 : 20;
      const dir = occluder.single_sided ? (occluder.counterclockwise ? 2 : 1) : 0;
      for (let i = 0; i + 3 < points.length; i += 2) {
        const a = at(points[i], points[i + 1]);
        const b = at(points[i + 2], points[i + 3]);
        if (a.x === b.x && a.y === b.y) continue;
        walls.push({
          _id: `fg-${occluder.id ?? n}-${i / 2}`,
          c: [a.x, a.y, b.x, b.y].map((value) => Math.round(value * 10) / 10),
          sight: sense,
          light: sense,
          sound: occluder.terrain ? 10 : 20,
          move,
          dir,
          door,
          ds: occluder.open ? 1 : 0,
          ...(occluder.hidden ? { flags: { kraken: { hidden: true } } } : {}),
        });
        n += 1;
      }
    }
  }
  const lights = [];
  for (const layer of layers) {
    for (const light of list(layer.lights?.light)) {
      const [x, y] = nums(light.position);
      if (!Number.isFinite(x)) continue;
      // FG range: bright squares, bright intensity, dim squares, dim intensity.
      const [bright = 0, , dim = bright] = nums(light.range);
      const point = at(x, y);
      const color = /^#([0-9a-f]{2})?([0-9a-f]{6})$/i.exec(String(light.color ?? ""))?.[2];
      lights.push({ _id: `fg-light-${light.id}`, x: point.x, y: point.y, hidden: light.on === false, config: { bright: bright * 5, dim: Math.max(dim, bright) * 5, color: color ? `#${color}` : "#FFB347" } });
    }
  }
  // FG's shortcuts: map pins that open the story entry or encounter.
  const pins = [];
  for (const layer of layers.filter((item) => item.type === "shortcut" && item.shortcut?.record)) {
    const shift = offsetOf(layer);
    const point = { x: size.width / 2 + shift.x, y: size.height / 2 - shift.y };
    const encounter = String(layer.name ?? "").startsWith("Encounter:");
    // The record it opens, without FG's module part ("@*": this module; "@Book": that one).
    const target = String(layer.shortcut.record).replace(/@.*$/, "");
    pins.push({
      x: Math.round(point.x),
      y: Math.round(point.y),
      // A pin with no name of its own (most modules') shows the name of the entry it opens.
      text: pinText(String(layer.name ?? "").replace(/^Encounter:\s*/, "") || names.get(target) || ""),
      icon: encounter ? "trap" : "pin",
      size: 0.4,
      group: encounter ? "Encounters" : "Map keys",
      link: { kind: "fg", id: `${target}@${label}`, class: String(layer.shortcut.class ?? "") },
    });
  }
  // An older module's pins (no layers: image > shortcuts > shortcut), at picture pixels from its top left; a
  // battle is an encounter, anything else a map key, named by the entry it opens.
  if (!layers.length) {
    for (const shortcut of list(image.shortcuts?.shortcut)) {
      const x = Number(shortcut.x);
      const y = Number(shortcut.y);
      const target = String(shortcut.recordname ?? "").replace(/@.*$/, "");
      if (!Number.isFinite(x) || !Number.isFinite(y) || !target) continue;
      const kind = String(shortcut.class ?? "");
      const encounter = kind === "battle";
      pins.push({
        x: Math.round(x),
        y: Math.round(y),
        text: pinText(names.get(target) ?? ""),
        icon: encounter ? "trap" : "pin",
        // Sized to the picture (an older module's map rarely has a grid): a small DM map gets small labels.
        size: Math.round(Math.min(0.4, Math.max(0.08, size.width / (90 * (gridW > 0 ? gridW : 100)))) * 100) / 100,
        group: encounter ? "Encounters" : "Map keys",
        link: { kind: "fg", id: `${target}@${label}`, class: kind },
      });
    }
  }
  // The ambient mask's shapes (FG: the ambient light falls inside them), in scene pixels.
  const ambientAreas =
    ambientOn && (ambientData.useambientmask === "on" || ambientData.useambientmask === true)
      ? layers.flatMap((layer) => [].concat(layer.ambientmask?.points ?? []).filter((points) => typeof points === "string").map((points) => nums(points).flatMap((value, index, all) => (index % 2 ? [] : (() => {
          const p = at(value, all[index + 1]);
          return [Math.round(p.x), Math.round(p.y)];
        })())))).filter((points) => points.length >= 6)
      : [];
  const sceneDarkness = !lighting && !ambientOn ? 0 : ambientOn && !ambientAreas.length ? ambientDark : 1;
  const ambient = ambientOn ? { color: ambientColor, darkness: ambientDark, areas: ambientAreas } : null;
  const fx = layers
    .filter((layer) => layer.type === "fx" && FX_MAP[layer.fx?.type])
    .map((layer) => ({
      name: String(layer.name ?? layer.fx.type),
      type: FX_MAP[layer.fx.type],
      shown: !layer.invisible,
      intensity: Number(layer.fx.RainIntensity ?? layer.fx.WaterIntensity ?? 0.5),
      speed: Number(layer.fx.RainSpeed ?? layer.fx.MystSpeed ?? 0.5),
      direction: Math.round((Number(layer.fx.RainDirection ?? 0.7) % 1) * 360),
      // Each of the mask's shapes (FG keeps one <points> a shape; a weather area may have several: one is a string, several a list).
      mask: layer.fx.usemask && layer.fx.mask?.points ? { use: true, mode: "inside", polygons: [].concat(layer.fx.mask.points).filter((points) => typeof points === "string").map((points) => nums(points).flatMap((value, index, all) => (index % 2 ? [] : (() => {
        const p = at(value, all[index + 1]);
        return [Math.round(p.x), Math.round(p.y)];
      })()))) } : { use: false, mode: "inside", polygons: [] },
    }));
  // FG's folders: layer groups. A layer in a folder (its parentid) is in that group.
  const folders = new Map(layers.filter((layer) => layer.type === "folder").map((layer) => [String(layer.id), { name: String(layer.name ?? "Folder").slice(0, 40), shown: !layer.invisible }]));
  const groupOf = (layer) => folders.get(String(layer.parentid ?? ""))?.name ?? "";
  // The base picture's other image layers (seasons, overlays, a second map piece): image layers (tiles), in FG's order.
  const tiles = [];
  for (const layer of layers) {
    if (layer === base || layer.type !== "image" || typeof layer.bitmap !== "string" || !layer.bitmap) continue;
    const art = modulePicture(layer.bitmap, moduleName);
    const own = art ? pictureSize(art.bytes) : null;
    if (!own) continue;
    const shape = layerShape(layer);
    const shift = offsetOf(layer);
    const width = own.width * shape.sx;
    const height = own.height * shape.sy;
    const center = { x: size.width / 2 + shift.x, y: size.height / 2 - shift.y };
    tiles.push({
      name: String(layer.name ?? "").slice(0, 60),
      x: Math.round(center.x - width / 2),
      y: Math.round(center.y - height / 2),
      width: Math.round(width),
      height: Math.round(height),
      rotation: shape.rotation,
      // FG's hidden layer: the GM sees it faintly and can show it (a season, a revealed secret).
      hidden: Boolean(layer.invisible),
      group: groupOf(layer),
      // FG's layer that ignores lights (uselights false): drawn above the darkness, never dimmed.
      ...(String(layer.uselights) === "false" ? { unlit: true } : {}),
      bitmap: String(layer.bitmap).split("@")[0].replaceAll("\\", "/"),
      file: layer.bitmap.slice(layer.bitmap.lastIndexOf("/") + 1),
      bytes: art.bytes,
    });
  }
  // FG's text layers: labels (a number is a numbered label of its group).
  const texts = [];
  for (const layer of layers.filter((item) => item.type === "text" && String(item.displayText ?? item.name ?? "").trim())) {
    const shift = offsetOf(layer);
    const words = String(layer.displayText ?? layer.name).slice(0, 200);
    const fontSize = Number(layer.fontsize);
    texts.push({
      x: Math.round(size.width / 2 + shift.x),
      y: Math.round(size.height / 2 - shift.y),
      text: words,
      font: fgFont(layer.fontname),
      // FG's font size is in squares, a little larger than Kraken's.
      size: Number.isFinite(fontSize) && fontSize > 0 ? Math.min(20, fontSize / 1.25) : 1,
      color: fgColor(layer.textColor, "#FFFFFF"),
      outline: { width: Math.min(10, Number(layer.strokeSize) * 4 || 0), color: fgColor(layer.strokeColor, "#000000") },
      rotation: layerShape(layer).rotation,
      hidden: Boolean(layer.invisible),
      group: groupOf(layer) || "Text",
      // FG's text with lighting on: dark where the map is dark (drawn under the darkness).
      ...(layer.uselighting === true || layer.uselighting === "true" || layer.uselighting === "on" ? { lit: true } : {}),
      ...(/^\d+$/.test(words.trim()) ? { number: Number(words.trim()) } : {}),
    });
  }
  // Text is the players' to see (FG shares text layers); map keys and encounter pins stay the GM's.
  const groups = [...folders.values()].map((folder) => ({ ...folder, players: true }));
  if (texts.some((item) => item.group === "Text") && !groups.some((group) => group.name === "Text")) groups.push({ name: "Text", shown: true, players: true });
  const cleanBitmap = String(base.bitmap).split("@")[0];
  const file = `${sceneId}${cleanBitmap.includes(".") ? cleanBitmap.slice(cleanBitmap.lastIndexOf(".")).toLowerCase() : ".png"}`;
  return {
    scene: {
      _id: sceneId,
      name: record.name,
      width: size.width,
      height: size.height,
      padding: 0,
      backgroundColor: "#000000",
      grid: { size: gridW, type: image.grid === "on" ? (image.gridtype === "hexcolumn" ? 4 : image.gridtype === "hexrow" ? 2 : 1) : 0, distance: squareDistance.value, units: squareDistance.units, color: "#000000", alpha: 0.2 },
      background: { src: file },
      walls,
      lights,
      ...(Array.isArray(record.data?.regions) && record.data.regions.length ? { regions: record.data.regions } : {}),
      tokens: [],
      notes: [],
      darkness: sceneDarkness,
      ...(ambient ? { ambient } : {}),
      // FG's Token Movement Lock (players' moves wait for the GM), its player drawing switch, its vision preview.
      ...(image.tokenlock === "on" || image.tokenlock === true ? { tokenLock: true } : {}),
      ...(image.allowplayerdrawing === "off" || image.allowplayerdrawing === false ? { playerDrawing: false } : {}),
      ...(image.previewvision === "on" || image.previewvision === true ? { previewVision: true } : {}),
    },
    // FG's grid offset, in scene pixels from the picture's corner.
    // FG's grid offset is from the picture's top left, y down (measured on N1's and B3's maps: it lands on the artist's lines).
    gridOffset: gridW > 0 ? { x: ((offsetX % gridW) + gridW) % gridW, y: ((offsetY % gridW) + gridW) % gridW } : { x: 0, y: 0 },
    // The offset as Maelstrom worked it out before (from the centre): a map opened then is put right when opened again.
    legacyGridOffset: gridW > 0 ? { x: Math.round((((size.width / 2 + offsetX) % gridW) + gridW) % gridW * 10) / 10, y: Math.round((((size.height / 2 - offsetY) % gridW) + gridW) % gridW * 10) / 10 } : null,
    file,
    bytes: picture.bytes,
    pins,
    fx,
    tiles,
    texts,
    groups,
    baseAt,
  };
}

// Every map of an FG module as a bundle (zip bytes) and Kraken's extras per scene id.
// A playable map: in FG's Maps (or Region map) category, or with a grid or walls.
// Handouts, portraits and book pictures stay in Images & Maps.
function isMap(record) {
  const category = String(record.data?.fgCategory ?? "");
  if (/^(maps|region map)$/i.test(category)) return true;
  const image = record.data?.image ?? {};
  if (image.grid === "on") return true;
  // An older module's map: a grid size and no grid switch.
  if (image.grid !== "off" && Number(String(image.gridsize ?? "").split(",")[0]) > 0) return true;
  return list(image.layers?.layer).some((layer) => layer.occluders);
}

// picture(sceneId): the picture Map Studio painted for that image in this
// campaign (its bytes, WebP), used in place of the book's.
function fgModuleBundle(moduleName, { only, all = false, file = "", picture = () => null } = {}) {
  const module = readModule(moduleName, { only: new Set(["image"]) });
  // The book's own name (moduleName may be its file, as the shelf resolves it): scene ids, pins and the adventure go by the name.
  // Never a file's whole path (a book with no name of its own goes by its file's name).
  const label = String(module.info?.name || require("path").basename(String(moduleName)).replace(/\.(mod|kpack)$/i, ""));
  const files = {};
  const scenes = [];
  const extras = {};
  const slug = (text) => String(text).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40);
  // A map's scene id from the book and its name; a second map of the same name in the book gets a short hash of its
  // record's path too, so the two never share walls, tokens and paint (the first keeps the id it always had).
  const baseIdOf = (record) => `fg-${slug(label).slice(0, 16)}-${slug(record.name)}`.slice(0, 70);
  const everyImage = module.records.filter((item) => item.type === "image");
  const sceneIdOf = (record) => {
    const base = baseIdOf(record);
    const first = everyImage.find((item) => baseIdOf(item) === base);
    if (!first || first === record) return base;
    const hash = require("crypto").createHash("sha1").update(String(record.data?.fgPath ?? record.id ?? record.name)).digest("hex").slice(0, 8);
    return `${base.slice(0, 61)}-${hash}`;
  };
  // The names an older module's pins show: its records by path, read (once, the importer keeps the module) only
  // when a map has such pins.
  let names = null;
  const namesFor = (record) => {
    const unnamed = list(record.data?.image?.layers?.layer).some((layer) => layer.type === "shortcut" && !String(layer.name ?? "").trim());
    if (!unnamed && !list(record.data?.image?.shortcuts?.shortcut).length) return new Map();
    if (!names) {
      names = new Map();
      for (const item of readModule(moduleName).records) {
        const at = String(item.data?.fgPath ?? "").replace(/@.*$/, "");
        if (at && typeof item.name === "string") names.set(at, item.name);
      }
    }
    return names;
  };
  // A picture asked for by its file (a book page's picture): the image record that draws it.
  const images = module.records.filter((item) => item.type === "image" && (!file || JSON.stringify(item.data).includes(file)));
  // A name asked for: that map exactly, when there is one by that name; else those whose names hold it.
  const exact = only ? images.filter((record) => only.some((name) => String(record.name).toLowerCase() === String(name).toLowerCase())) : [];
  for (const record of exact.length ? exact : images) {
    if (only && !exact.length && !only.some((name) => String(record.name).toLowerCase().includes(String(name).toLowerCase()))) continue;
    if (!only && !all && !isMap(record)) continue;
    const id = sceneIdOf(record);
    const made = imageScene(record, moduleName, id, label, namesFor(record), (at) => {
      const found = everyImage.find((item) => String(item.data?.fgPath ?? "").replace(/@.*$/, "") === at);
      return found ? sceneIdOf(found) : null;
    });
    if (!made) continue;
    const painted = picture(id);
    if (painted) {
      made.file = made.file.replace(/\.[^./]+$/, "") + ".studio.webp";
      made.scene.background = { ...made.scene.background, src: made.file };
      files[made.file] = new Uint8Array(painted);
    } else files[made.file] = new Uint8Array(made.bytes);
    // A Foundry map's tile and creature pictures, by the paths its scene names them by.
    for (const [src, bytes] of Object.entries(made.extraFiles ?? {})) if (!files[src]) files[src] = new Uint8Array(bytes);
    scenes.push(made.scene);
    extras[id] = { pins: [...made.pins, ...made.texts], fx: made.fx, tiles: made.tiles, groups: made.groups, gridOffset: made.gridOffset, legacyGridOffset: made.legacyGridOffset, walls: made.scene.walls.length, lights: made.scene.lights.length, frame: { image: String(record.data.fgPath ?? "").replace(/@.*$/, ""), module: label, width: made.scene.width, height: made.scene.height, base: made.baseAt }, ...(record.data.kraken && typeof record.data.kraken === "object" ? { own: record.data.kraken } : {}) };
  }
  if (scenes.length === 0) throw new Error(`No maps in ${label}.`);
  files["bundle.json"] = strToU8(JSON.stringify({ adventureData: { name: label, scenes } }));
  return { bytes: zipSync(files, { level: 0 }), name: `${label}.zip`, scenes: scenes.map((scene) => ({ id: scene._id, name: scene.name, walls: scene.walls.length, lights: scene.lights.length })), extras };
}

// A map record's picture file (its base layer's, or an older module's bitmap).
function mapPicture(record) {
  const image = record?.data?.image ?? {};
  const layer = list(image.layers?.layer).find((item) => item.type === "image" && item.bitmap);
  return String(layer?.bitmap ?? image.bitmap ?? "");
}

module.exports = { fgModuleBundle, pictureSize, imageScene, projectScene, isMap, mapPicture };
