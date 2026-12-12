import * as THREE from "three";
import * as CANNON from "cannon-es";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import type { DiceFont, DiceInclusion, DiceLook, DiceTheme } from "./diceStore";
import { dicePacks } from "./dicePacks";
import { materialResources, meshResources, protectDie, ResourceCache } from "./resources";
import { clearGildedMaps } from "./gilded";
import { applyGilded, boundaryLoop, createInlayMaterial, crystalGeometry, gemGeometry, getGemMaterial, gildedMaps, gildedNumber, inclusionMaterial, insetFaceGeometry, isGilded, jewelAnchor, KRAKEN_PAINTED, themeProfile, type GildedTheme, type NumberStyle } from "./gilded";

// The dice themselves, from The Gilded Die (F:\dice_table): rounded convex
// shells, centred numerals, procedural themes. Shapes, textures and materials
// are made once and shared by every die thrown with them.

export type DiceKind = "d4" | "d6" | "d8" | "d10" | "d12" | "d20" | "d100";
type Face = number[];
export type ShapeData = { vertices: THREE.Vector3[]; faces: Face[]; values: string[]; radius: number };
type FaceGroup = { normal: THREE.Vector3; center: THREE.Vector3; right: THREE.Vector3; up: THREE.Vector3; edges: { a: THREE.Vector3; b: THREE.Vector3 }[] };

const UP = new THREE.Vector3(0, 1, 0);

function orientFaces(vertices: THREE.Vector3[], faces: Face[]) {
  faces.forEach((face) => {
    const [a, b, c] = face.map((index) => vertices[index]);
    const normal = new THREE.Vector3().crossVectors(new THREE.Vector3().subVectors(b, a), new THREE.Vector3().subVectors(c, a));
    const center = face.reduce((sum, index) => sum.add(vertices[index]), new THREE.Vector3()).multiplyScalar(1 / face.length);
    if (normal.dot(center) < 0) face.reverse();
  });
}

function geometryShape(geometry: THREE.BufferGeometry, values: string[], radius: number): ShapeData {
  const source = geometry.index ? geometry.toNonIndexed() : geometry;
  const position = source.getAttribute("position");
  const vertices: THREE.Vector3[] = [];
  const faces: Face[] = [];
  for (let i = 0; i < position.count; i += 3) {
    const face: Face = [];
    for (let j = 0; j < 3; j++) {
      const vertex = new THREE.Vector3().fromBufferAttribute(position, i + j);
      let index = vertices.findIndex((candidate) => candidate.distanceToSquared(vertex) < 0.000001);
      if (index < 0) {
        index = vertices.length;
        vertices.push(vertex);
      }
      face.push(index);
    }
    faces.push(face);
  }
  return { vertices, faces, values, radius };
}

function cubeShape(): ShapeData {
  const vertices = [-1, 1].flatMap((x) => [-1, 1].flatMap((y) => [-1, 1].map((z) => new THREE.Vector3(x, y, z).multiplyScalar(0.46))));
  const faces = [[0, 1, 3, 2], [4, 6, 7, 5], [0, 4, 5, 1], [2, 3, 7, 6], [0, 2, 6, 4], [1, 5, 7, 3]];
  orientFaces(vertices, faces);
  return { vertices, faces, values: ["1", "6", "2", "5", "3", "4"], radius: 0.74 };
}

// A true pentagonal trapezohedron: two poles and an alternating, offset ten-point equator.
function d10Shape(percentile = false): ShapeData {
  const vertices = [new THREE.Vector3(0, 0.76, 0), new THREE.Vector3(0, -0.76, 0)];
  const half = Math.PI / 5;
  const equator = (0.76 * (1 - Math.cos(half))) / (1 + Math.cos(half));
  for (let i = 0; i < 10; i++) {
    const angle = (i * Math.PI * 2) / 10 + Math.PI / 10;
    vertices.push(new THREE.Vector3(Math.cos(angle) * 0.62, i % 2 ? -equator : equator, Math.sin(angle) * 0.62));
  }
  const faces: Face[] = [];
  for (let i = 0; i < 5; i++) {
    const a = 2 + i * 2;
    const b = 2 + ((i * 2 + 1) % 10);
    const c = 2 + ((i * 2 + 2) % 10);
    const d = 2 + ((i * 2 + 3) % 10);
    faces.push([0, a, b, c]);
    faces.push([1, b, c, d]);
  }
  orientFaces(vertices, faces);
  return { vertices, faces, values: percentile ? ["00", "10", "20", "30", "40", "50", "60", "70", "80", "90"] : ["0", "1", "2", "3", "4", "5", "6", "7", "8", "9"], radius: 0.82 };
}

// The tens die of a percentile pair is its own kind here, for its labels.
export type ShapeKind = DiceKind | "d100tens";

function makeShape(kind: ShapeKind): ShapeData {
  if (kind === "d6") return cubeShape();
  if (kind === "d10" || kind === "d100") return d10Shape();
  if (kind === "d100tens") return d10Shape(true);
  const config = {
    d4: [new THREE.TetrahedronGeometry(0.7), ["1", "2", "3", "4"], 0.78],
    d8: [new THREE.OctahedronGeometry(0.74), ["1", "2", "3", "4", "5", "6", "7", "8"], 0.78],
    d12: [new THREE.DodecahedronGeometry(0.73), Array.from({ length: 12 }, (_, i) => `${i + 1}`), 0.82],
    d20: [new THREE.IcosahedronGeometry(0.76), Array.from({ length: 20 }, (_, i) => `${i + 1}`), 0.84],
  }[kind] as [THREE.BufferGeometry, string[], number];
  return geometryShape(config[0], config[1], config[2]);
}

function makeFaces(shape: ShapeData): FaceGroup[] {
  type Edge = { a: THREE.Vector3; b: THREE.Vector3; count: number };
  const groups: { normal: THREE.Vector3; center: THREE.Vector3; triangles: number; edges: Map<string, Edge> }[] = [];
  shape.faces.forEach((face) => {
    const [a, b, c] = face.map((index) => shape.vertices[index]);
    const normal = new THREE.Vector3().crossVectors(new THREE.Vector3().subVectors(b, a), new THREE.Vector3().subVectors(c, a)).normalize();
    const center = face.reduce((sum, index) => sum.add(shape.vertices[index]), new THREE.Vector3()).multiplyScalar(1 / face.length);
    const group = groups.find((candidate) => candidate.normal.dot(normal) > 0.995);
    const target = group ?? { normal, center: new THREE.Vector3(), triangles: 0, edges: new Map<string, Edge>() };
    target.center.add(center);
    target.triangles++;
    face.forEach((start, index) => {
      const end = face[(index + 1) % face.length];
      const key = start < end ? `${start}:${end}` : `${end}:${start}`;
      const edge = target.edges.get(key);
      if (edge) edge.count++;
      else target.edges.set(key, { a: shape.vertices[start], b: shape.vertices[end], count: 1 });
    });
    if (!group) groups.push(target);
  });
  return groups.map((group) => {
    group.center.multiplyScalar(1 / group.triangles);
    const preferred = [UP, new THREE.Vector3(0, 0, 1), new THREE.Vector3(1, 0, 0)]
      .map((axis) => axis.clone().addScaledVector(group.normal, -axis.dot(group.normal)))
      .find((axis) => axis.lengthSq() > 0.08)!
      .normalize();
    const boundary = [...group.edges.values()].filter((edge) => edge.count === 1);
    const height = (edge: Edge) => edge.a.clone().add(edge.b).multiplyScalar(0.5).sub(group.center).dot(preferred);
    const baseline = boundary.reduce((lowest, edge) => (height(edge) < height(lowest) ? edge : lowest));
    const right = new THREE.Vector3().subVectors(baseline.b, baseline.a).normalize();
    const up = new THREE.Vector3().crossVectors(group.normal, right).normalize();
    if (up.dot(preferred) < 0) {
      right.negate();
      up.negate();
    }
    return { normal: group.normal, center: group.center, right, up, edges: [...group.edges.values()] };
  });
}

// The numbers' lettering: the Gilded Die's Georgia, a heavy sans, carved
// capitals (Cinzel, bundled with Kraken) and an italic script.
const FONT_FACES: Record<DiceFont, (px: number) => string> = {
  classic: (px) => `700 ${px}px Georgia`,
  bold: (px) => `900 ${px}px "Arial Black", "Segoe UI Black", Impact, sans-serif`,
  runic: (px) => `700 ${px}px Cinzel, "Trajan Pro", Georgia, serif`,
  script: (px) => `italic 700 ${px}px "Palatino Linotype", Palatino, "Book Antiqua", serif`,
  glow: (px) => `700 ${px}px Cinzel, Georgia, serif`,
  metal: (px) => `700 ${px}px Cinzel, Georgia, serif`,
  engrave: (px) => `700 ${px}px Cinzel, Georgia, serif`,
};

function engravedTexture(value: string, color: string, font: DiceFont = "classic") {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 256;
  const ctx = canvas.getContext("2d")!;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.font = (FONT_FACES[font] ?? FONT_FACES.classic)(value.length > 1 ? (font === "bold" ? 116 : 132) : font === "bold" ? 148 : 162);
  // Fate's plus and minus are short, fat bars, so a minus turned on its side still reads as a minus, not "|".
  const bars = value === "+" ? [[56, 104, 144, 48], [104, 56, 48, 144]] : value === "−" ? [[56, 104, 144, 48]] : null;
  const draw = (dx: number, fill: string) => {
    ctx.fillStyle = fill;
    if (bars) for (const [x, y, w, h] of bars) ctx.fillRect(x + dx, y + dx, w, h);
    else ctx.fillText(value, 128 + dx, 128 + dx);
  };
  draw(4, "rgba(0,0,0,.6)");
  draw(0, color);
  if (value === "6" || value === "9") ctx.fillRect(91, 204, 74, 8);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

// A dice pack's picture as a texture: drawn once loaded (the body colour until then).
const pictures = new ResourceCache<THREE.Texture>(32, texture => [texture]);
let lastPackVersion = dicePacks.version();
dicePacks.subscribe(() => {
  const version = dicePacks.version();
  if (version === lastPackVersion) return;
  lastPackVersion = version;
  pictures.clear();
  if (!dicePacks.connected()) {
    for (const cache of [shells, labels, glassInners, inclusionCache, crystals, inlays]) cache.clear();
    clearGildedMaps();
    return;
  }
  for (const key of shells.keys()) if (key.startsWith("picture|")) shells.delete(key);
  for (const key of labels.keys()) if (key.startsWith("emblem|")) labels.delete(key);
});
function pictureTexture(id: string, until: string) {
  let texture = pictures.get(id);
  if (!texture) {
    const ready = dicePacks.loaded(id);
    let source: HTMLCanvasElement | HTMLImageElement;
    if (ready) {
      source = ready;
    } else {
      const blank = document.createElement("canvas");
      blank.width = blank.height = 4;
      const ctx = blank.getContext("2d")!;
      ctx.fillStyle = until;
      ctx.fillRect(0, 0, 4, 4);
      source = blank;
    }
    const made = new THREE.Texture(source);
    made.colorSpace = THREE.SRGBColorSpace;
    made.wrapS = made.wrapT = THREE.RepeatWrapping;
    made.anisotropy = 4;
    made.needsUpdate = true;
    if (!ready) {
      void dicePacks
        .image(id)
        .then((image) => {
          made.image = image;
          made.needsUpdate = true;
        })
        // Not loaded: the next die asks again (its shell made afresh, not the one wearing the blank).
        .catch(() => {
          if (pictures.get(id) !== made) return;
          pictures.delete(id);
          for (const key of [...shells.keys()]) if (key.split("|").includes(id)) shells.delete(key);
        });
    }
    pictures.set(id, made);
    texture = made;
  }
  return texture;
}
function pictureMaps(look: DiceLook): { map?: THREE.Texture; bumpMap?: THREE.Texture; emissiveMap?: THREE.Texture } {
  if (!look.texture) return {};
  const map = pictureTexture(look.texture, look.body);
  const emissiveMap = look.glowTexture ? pictureTexture(look.glowTexture, "#000000") : undefined;
  return { map, bumpMap: map, emissiveMap };
}

function themeMaps(theme: DiceTheme, color: string, accentColor = "#d8b46a"): { map?: THREE.Texture; bumpMap?: THREE.Texture; emissiveMap?: THREE.Texture } {
  if (theme === "classic") return {};
  // The Gilded Die's newer themes, as it paints them.
  if (isGilded(theme) && !KRAKEN_PAINTED.has(theme)) return gildedMaps(theme, color);
  const size = 384;
  const albedo = document.createElement("canvas");
  const bump = document.createElement("canvas");
  albedo.width = albedo.height = bump.width = bump.height = size;
  const ctx = albedo.getContext("2d")!;
  const btx = bump.getContext("2d")!;
  const base = new THREE.Color(color);
  const dark = base.clone().offsetHSL(0, 0.03, -0.2);
  const light = base.clone().offsetHSL(0, -0.03, 0.2);
  const accent = new THREE.Color(accentColor);
  let seed = ({ dragonhide: 9217, starfall: 4109, bone: 7741, magma: 6389, leviathan: 2851, marble: 3307, swirl: 5519, speckle: 8093, wood: 1201, runes: 6661, stripes: 4421 } as Record<string, number>)[theme] ?? 1;
  const random = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  ctx.fillStyle = base.getStyle();
  ctx.fillRect(0, 0, size, size);
  btx.fillStyle = "#777";
  btx.fillRect(0, 0, size, size);

  if (theme === "dragonhide") {
    const scale = 42;
    for (let row = -1; row < 11; row++)
      for (let column = -1; column < 11; column++) {
        const x = column * scale + (row % 2 ? scale / 2 : 0);
        const y = row * 34;
        ctx.beginPath();
        ctx.arc(x, y, scale * 0.58, 0.08 * Math.PI, 0.92 * Math.PI);
        ctx.strokeStyle = dark.getStyle();
        ctx.lineWidth = 7;
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(x, y - 2, scale * 0.47, 0.1 * Math.PI, 0.9 * Math.PI);
        ctx.strokeStyle = light.getStyle();
        ctx.globalAlpha = 0.38;
        ctx.lineWidth = 3;
        ctx.stroke();
        ctx.globalAlpha = 1;
        btx.beginPath();
        btx.arc(x, y, scale * 0.56, 0.08 * Math.PI, 0.92 * Math.PI);
        btx.strokeStyle = "#292929";
        btx.lineWidth = 8;
        btx.stroke();
      }
  } else if (theme === "starfall") {
    const nebula = ctx.createRadialGradient(110, 130, 8, 150, 150, 180);
    nebula.addColorStop(0, "rgba(64,150,205,.78)");
    nebula.addColorStop(0.42, "rgba(126,64,155,.48)");
    nebula.addColorStop(1, "rgba(4,9,31,0)");
    ctx.fillStyle = nebula;
    ctx.fillRect(0, 0, size, size);
    for (let i = 0; i < 230; i++) {
      const x = random() * size;
      const y = random() * size;
      const r = random() > 0.95 ? 1.8 : 0.55;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fillStyle = random() > 0.86 ? "#ffe6a8" : "#eaf4ff";
      ctx.globalAlpha = 0.45 + random() * 0.55;
      ctx.fill();
    }
    ctx.globalAlpha = 1;
    for (let i = 0; i < 90; i++) {
      const x = random() * size;
      const y = random() * size;
      btx.fillStyle = random() > 0.75 ? "#999" : "#6c6c6c";
      btx.fillRect(x, y, 1.5, 1.5);
    }
  } else if (theme === "bone") {
    for (let i = 0; i < 420; i++) {
      const shade = 120 + Math.floor(random() * 90);
      ctx.fillStyle = `rgba(${shade},${Math.floor(shade * 0.87)},${Math.floor(shade * 0.63)},${0.015 + random() * 0.045})`;
      ctx.beginPath();
      ctx.arc(random() * size, random() * size, 2 + random() * 15, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.strokeStyle = "rgba(60,42,28,.48)";
    ctx.lineWidth = 1.5;
    btx.strokeStyle = "#3b3b3b";
    btx.lineWidth = 2;
    for (let crack = 0; crack < 18; crack++) {
      let x = random() * size;
      let y = random() * size;
      ctx.beginPath();
      btx.beginPath();
      ctx.moveTo(x, y);
      btx.moveTo(x, y);
      for (let step = 0; step < 5; step++) {
        x += (random() - 0.5) * 28;
        y += 9 + random() * 19;
        ctx.lineTo(x, y);
        btx.lineTo(x, y);
      }
      ctx.stroke();
      btx.stroke();
    }
  } else if (theme === "magma") {
    ctx.fillStyle = "#140e12";
    ctx.fillRect(0, 0, size, size);
    btx.fillStyle = "#8a8a8a";
    btx.fillRect(0, 0, size, size);
    for (let vein = 0; vein < 18; vein++) {
      let x = random() * size;
      let y = -20;
      ctx.beginPath();
      btx.beginPath();
      ctx.moveTo(x, y);
      btx.moveTo(x, y);
      while (y < size + 20) {
        x += (random() - 0.5) * 34;
        y += 18 + random() * 25;
        ctx.lineTo(x, y);
        btx.lineTo(x, y);
      }
      ctx.shadowColor = "#ff4d0a";
      ctx.shadowBlur = 13;
      ctx.strokeStyle = random() > 0.65 ? "#ffd35a" : "#f04a16";
      ctx.lineWidth = 1.5 + random() * 3;
      ctx.stroke();
      ctx.shadowBlur = 0;
      btx.strokeStyle = "#202020";
      btx.lineWidth = 4;
      btx.stroke();
    }
  } else if (theme === "marble") {
    // Veins of the accent colour wandering through the stone, soft and sharp.
    for (let vein = 0; vein < 22; vein++) {
      let x = random() * size;
      let y = random() * size;
      let angle = random() * Math.PI * 2;
      ctx.beginPath();
      btx.beginPath();
      ctx.moveTo(x, y);
      btx.moveTo(x, y);
      for (let step = 0; step < 40; step++) {
        angle += (random() - 0.5) * 0.7;
        x += Math.cos(angle) * 9;
        y += Math.sin(angle) * 9;
        ctx.lineTo(x, y);
        btx.lineTo(x, y);
      }
      ctx.strokeStyle = accent.getStyle();
      ctx.globalAlpha = vein % 4 === 0 ? 0.85 : 0.34;
      ctx.lineWidth = vein % 4 === 0 ? 2.2 : 5 + random() * 7;
      ctx.filter = vein % 4 === 0 ? "none" : "blur(3px)";
      ctx.stroke();
      ctx.filter = "none";
      btx.strokeStyle = "#6a6a6a";
      btx.lineWidth = 1.5;
      btx.stroke();
    }
    ctx.globalAlpha = 1;
  } else if (theme === "swirl") {
    // Two colours stirred together, like swirled resin.
    for (let band = 0; band < 26; band++) {
      ctx.beginPath();
      const offset = band * 0.42;
      for (let t = 0; t <= 1; t += 0.01) {
        const r = t * size * 0.75;
        const a = offset + t * 9;
        const x = size / 2 + Math.cos(a) * r;
        const y = size / 2 + Math.sin(a) * r;
        if (t === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.strokeStyle = (band % 2 ? accent : light).getStyle();
      ctx.globalAlpha = band % 2 ? 0.5 : 0.18;
      ctx.lineWidth = 9 + random() * 10;
      ctx.filter = "blur(4px)";
      ctx.stroke();
    }
    ctx.filter = "none";
    ctx.globalAlpha = 1;
  } else if (theme === "speckle") {
    // Flecks of the accent colour and a little gold, as glitter in resin.
    for (let i = 0; i < 900; i++) {
      const x = random() * size;
      const y = random() * size;
      const big = random() > 0.93;
      ctx.fillStyle = random() > 0.82 ? "#f6dc9a" : accent.getStyle();
      ctx.globalAlpha = 0.35 + random() * 0.65;
      ctx.beginPath();
      ctx.arc(x, y, big ? 2.2 : 0.5 + random() * 1.1, 0, Math.PI * 2);
      ctx.fill();
      if (big) {
        btx.fillStyle = "#a0a0a0";
        btx.fillRect(x - 1, y - 1, 2, 2);
      }
    }
    ctx.globalAlpha = 1;
  } else if (theme === "wood") {
    // Growth rings and grain, darker in the accent colour.
    for (let ring = 0; ring < 46; ring++) {
      ctx.beginPath();
      btx.beginPath();
      const y0 = ring * (size / 40) - 20;
      for (let x = -10; x <= size + 10; x += 6) {
        const y = y0 + Math.sin(x * 0.018 + ring * 0.31) * 10 + Math.sin(x * 0.07 + ring) * 2.5;
        if (x < 0) {
          ctx.moveTo(x, y);
          btx.moveTo(x, y);
        } else {
          ctx.lineTo(x, y);
          btx.lineTo(x, y);
        }
      }
      ctx.strokeStyle = accent.getStyle();
      ctx.globalAlpha = 0.18 + random() * 0.32;
      ctx.lineWidth = 1 + random() * 3.5;
      ctx.stroke();
      btx.strokeStyle = "#5c5c5c";
      btx.lineWidth = 1.5;
      btx.stroke();
    }
    ctx.globalAlpha = 1;
  } else if (theme === "runes") {
    // Runes carved all over, filled with the accent colour.
    const glyphs = "ᚠᚢᚦᚨᚱᚲᚷᚹᚺᚾᛁᛃᛇᛈᛉᛊᛏᛒᛖᛗᛚᛜᛞᛟ";
    ctx.textAlign = btx.textAlign = "center";
    ctx.textBaseline = btx.textBaseline = "middle";
    for (let row = 0; row < 7; row++)
      for (let column = 0; column < 7; column++) {
        const glyph = glyphs[Math.floor(random() * glyphs.length)];
        const x = column * (size / 6.5) + (row % 2) * 18 + 10;
        const y = row * (size / 6.5) + 14;
        ctx.font = btx.font = `700 ${26 + Math.floor(random() * 10)}px "Segoe UI Historic", "Noto Sans Runic", serif`;
        ctx.fillStyle = accent.getStyle();
        ctx.globalAlpha = 0.5;
        ctx.shadowColor = accent.getStyle();
        ctx.shadowBlur = 8;
        ctx.fillText(glyph, x, y);
        ctx.shadowBlur = 0;
        btx.fillStyle = "#3a3a3a";
        btx.fillText(glyph, x, y);
      }
    ctx.globalAlpha = 1;
  } else if (theme === "stripes") {
    // Bold diagonal bands in the accent colour.
    ctx.save();
    ctx.translate(size / 2, size / 2);
    ctx.rotate(-Math.PI / 4);
    for (let band = -10; band < 10; band++) {
      if (band % 2) continue;
      ctx.fillStyle = accent.getStyle();
      ctx.globalAlpha = 0.85;
      ctx.fillRect(-size, band * 30, size * 2, 30);
      btx.save();
      btx.translate(size / 2, size / 2);
      btx.rotate(-Math.PI / 4);
      btx.fillStyle = "#8a8a8a";
      btx.fillRect(-size, band * 30, size * 2, 2);
      btx.restore();
    }
    ctx.restore();
    ctx.globalAlpha = 1;
  } else {
    for (let wave = -2; wave < 14; wave++) {
      ctx.beginPath();
      btx.beginPath();
      for (let x = -10; x <= size + 10; x += 8) {
        const y = wave * 32 + Math.sin(x * 0.045 + wave * 0.8) * 11;
        if (x < 0) {
          ctx.moveTo(x, y);
          btx.moveTo(x, y);
        } else {
          ctx.lineTo(x, y);
          btx.lineTo(x, y);
        }
      }
      ctx.strokeStyle = wave % 2 ? dark.getStyle() : light.getStyle();
      ctx.globalAlpha = 0.42;
      ctx.lineWidth = 4;
      ctx.stroke();
      btx.strokeStyle = wave % 2 ? "#555" : "#9a9a9a";
      btx.lineWidth = 5;
      btx.stroke();
    }
    ctx.globalAlpha = 1;
    for (let i = 0; i < 75; i++) {
      ctx.fillStyle = "rgba(205,255,235,.55)";
      ctx.beginPath();
      ctx.arc(random() * size, random() * size, 0.5 + random() * 1.4, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  const map = new THREE.CanvasTexture(albedo);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  const bumpMap = new THREE.CanvasTexture(bump);
  bumpMap.wrapS = bumpMap.wrapT = THREE.RepeatWrapping;
  return { map, bumpMap };
}

function visualGeometry(kind: ShapeKind, shape: ShapeData) {
  if (kind === "d6") return new RoundedBoxGeometry(0.92, 0.92, 0.92, 6, 0.11);
  const radius = kind === "d4" ? 0.055 : kind === "d10" || kind === "d100" || kind === "d100tens" ? 0.042 : kind === "d20" ? 0.044 : 0.05;
  const planes = shape.faces.map((face) => {
    const [a, b, c] = face.map((index) => shape.vertices[index]);
    const normal = new THREE.Vector3().crossVectors(new THREE.Vector3().subVectors(b, a), new THREE.Vector3().subVectors(c, a)).normalize();
    const center = face.reduce((sum, index) => sum.add(shape.vertices[index]), new THREE.Vector3()).multiplyScalar(1 / face.length);
    return { normal, distance: normal.dot(center) };
  });
  const inradius = Math.min(...planes.map((plane) => plane.distance));
  const innerScale = Math.max(0.72, 1 - radius / inradius);
  const inner = shape.vertices.map((vertex) => vertex.clone().multiplyScalar(innerScale));
  const positions: number[] = [];
  shape.faces.forEach((face, faceIndex) => {
    const outer = face.map((index) => inner[index].clone().addScaledVector(planes[faceIndex].normal, radius));
    for (let i = 1; i < outer.length - 1; i++) positions.push(...outer[0].toArray(), ...outer[i].toArray(), ...outer[i + 1].toArray());
  });
  const faceGeometry = new THREE.BufferGeometry();
  faceGeometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  faceGeometry.computeVertexNormals();
  const parts: THREE.BufferGeometry[] = [faceGeometry];
  const edges = new Set<string>();
  shape.faces.forEach((face) =>
    face.forEach((start, index) => {
      const end = face[(index + 1) % face.length];
      edges.add(start < end ? `${start}:${end}` : `${end}:${start}`);
    }),
  );
  edges.forEach((key) => {
    const [aIndex, bIndex] = key.split(":").map(Number);
    const start = inner[aIndex];
    const end = inner[bIndex];
    const direction = new THREE.Vector3().subVectors(end, start);
    const edge = new THREE.CylinderGeometry(radius, radius, direction.length(), 12, 1, false).toNonIndexed();
    edge.deleteAttribute("uv");
    edge.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(UP, direction.normalize()));
    edge.translate((start.x + end.x) / 2, (start.y + end.y) / 2, (start.z + end.z) / 2);
    parts.push(edge);
  });
  inner.forEach((vertex) => {
    const cap = new THREE.SphereGeometry(radius, 12, 8).toNonIndexed();
    cap.deleteAttribute("uv");
    cap.translate(vertex.x, vertex.y, vertex.z);
    parts.push(cap);
  });
  const geometry = mergeGeometries(parts, false)!;
  const position = geometry.getAttribute("position");
  const uv: number[] = [];
  for (let i = 0; i < position.count; i++) {
    const vertex = new THREE.Vector3().fromBufferAttribute(position, i).normalize();
    uv.push(0.5 + Math.atan2(vertex.z, vertex.x) / (Math.PI * 2), 0.5 - Math.asin(THREE.MathUtils.clamp(vertex.y, -1, 1)) / Math.PI);
  }
  geometry.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  return geometry;
}

// --- Shared, made once ------------------------------------------------------

type Model = { shape: ShapeData; faces: FaceGroup[]; geometry: THREE.BufferGeometry };
const models = new Map<ShapeKind, Model>();
const shells = new ResourceCache<THREE.Material>(32, materialResources);
// A 256x256 RGBA face costs 256 KiB before GPU mipmaps. Keep 40 MiB
// of standard faces available for reuse, plus any still on the table.
const labels = new ResourceCache<THREE.Material>(160, materialResources);
const planes = new Map<number, THREE.PlaneGeometry>();

export function model(kind: ShapeKind): Model {
  let found = models.get(kind);
  if (!found) {
    const shape = makeShape(kind);
    found = { shape, faces: makeFaces(shape), geometry: visualGeometry(kind, shape) };
    models.set(kind, found);
  }
  return found;
}

// A dice pack's picture laid flat on each face at one size (the die's width shows about three quarters of
// the picture), so its pattern reads on every die. The shared geometry wraps the whole die once, as a globe
// map, which suits the painted themes but smears a picture's skulls, scales or runes into a sliver a face.
const PICTURE_SCALE = 0.8;
const pictureGeometries = new Map<ShapeKind, THREE.BufferGeometry>();
function pictureGeometry(kind: ShapeKind) {
  let found = pictureGeometries.get(kind);
  if (!found) {
    found = model(kind).geometry.clone();
    if (!found.getAttribute("normal")) found.computeVertexNormals();
    const position = found.getAttribute("position");
    const normal = found.getAttribute("normal");
    const uv: number[] = [];
    const p = new THREE.Vector3();
    const n = new THREE.Vector3();
    const t = new THREE.Vector3();
    const b = new THREE.Vector3();
    for (let i = 0; i < position.count; i++) {
      p.fromBufferAttribute(position, i);
      n.fromBufferAttribute(normal, i).normalize();
      // The face's own plane: two directions across it, the same for every point of a flat face.
      t.crossVectors(Math.abs(n.y) > 0.9 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 1, 0), n).normalize();
      b.crossVectors(n, t);
      uv.push(p.dot(t) * PICTURE_SCALE + 0.5, p.dot(b) * PICTURE_SCALE + 0.5);
    }
    found.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
    pictureGeometries.set(kind, found);
  }
  return found;
}

// Merge coplanar triangle faces into single convex polygon faces (e.g. a d12's
// 36 triangles become 12 true pentagons) so cannon-es ConvexPolyhedron never
// snags on fake internal diagonal edges.
function mergedPolyFaces(vertices: THREE.Vector3[], faces: Face[]): Face[] {
  const groups: { normal: THREE.Vector3; center: THREE.Vector3; verts: Set<number> }[] = [];
  for (const face of faces) {
    const [a, b, c] = face.map((i) => vertices[i]);
    const normal = new THREE.Vector3().crossVectors(new THREE.Vector3().subVectors(b, a), new THREE.Vector3().subVectors(c, a)).normalize();
    let group = groups.find((g) => g.normal.dot(normal) > 0.995);
    if (!group) {
      group = { normal, center: new THREE.Vector3(), verts: new Set<number>() };
      groups.push(group);
    }
    for (const idx of face) group.verts.add(idx);
  }
  return groups.map((group) => {
    const indices = [...group.verts];
    const center = indices.reduce((sum, idx) => sum.add(vertices[idx]), new THREE.Vector3()).multiplyScalar(1 / indices.length);
    const ref = new THREE.Vector3().subVectors(vertices[indices[0]], center).normalize();
    const tangent = new THREE.Vector3().crossVectors(group.normal, ref).normalize();
    indices.sort((i, j) => {
      const vi = new THREE.Vector3().subVectors(vertices[i], center);
      const vj = new THREE.Vector3().subVectors(vertices[j], center);
      return Math.atan2(vi.dot(tangent), vi.dot(ref)) - Math.atan2(vj.dot(tangent), vj.dot(ref));
    });
    // Ensure outward CCW winding relative to center.
    const [a, b, c] = indices.slice(0, 3).map((idx) => vertices[idx]);
    const n = new THREE.Vector3().crossVectors(new THREE.Vector3().subVectors(b, a), new THREE.Vector3().subVectors(c, a));
    if (n.dot(center) < 0) indices.reverse();
    return indices;
  });
}

// Each body gets its own collider (cannon keeps per-shape world vertices).
export function collider(kind: ShapeKind): CANNON.Shape {
  const { shape, geometry } = model(kind);
  // The size the die is drawn (its bevelled shell), so it touches what it is seen to touch.
  geometry.computeBoundingBox();
  const drawn = geometry.boundingBox!.max.x - geometry.boundingBox!.min.x;
  if (kind === "d6") {
    const half = drawn / 2;
    return new CANNON.Box(new CANNON.Vec3(half, half, half));
  }
  const xs = shape.vertices.map((v) => v.x);
  const fit = Math.min(1, drawn / (Math.max(...xs) - Math.min(...xs)));
  const polyFaces = kind === "d12" ? mergedPolyFaces(shape.vertices, shape.faces) : shape.faces.map((face) => [...face]);
  return new CANNON.ConvexPolyhedron({
    vertices: shape.vertices.map((v) => new CANNON.Vec3(v.x * fit, v.y * fit, v.z * fit)),
    faces: polyFaces,
  });
}

// What the dice are made of: how they take the light. Resin is the Gilded
// Die's; glass lets the light through, tinted by the body; metal mirrors the
// room; pearl shimmers; stone and wood are matte. A glowing set shines on its own.
function shellMaterial(look: DiceLook) {
  const material_ = look.material ?? "plastic";
  const key = `${look.theme}|${look.body}|${look.accent}|${material_}|${look.inclusion ?? ""}|${look.effect === "glow" ? "glow" : ""}|${look.texture ?? ""}|${look.glowTexture ?? ""}`;
  let material = shells.get(key);
  if (!material && material_ === "design" && isGilded(look.theme)) {
    // Made as its design is: the Gilded Die's own finish for it.
    const physical = new THREE.MeshPhysicalMaterial();
    applyGilded(physical, look.theme, look.body, KRAKEN_PAINTED.has(look.theme) ? themeMaps(look.theme, look.body, look.accent) : undefined);
    if (physical.emissiveIntensity > 0) physical.userData.pulse = { base: physical.emissiveIntensity, amount: themeProfile(look.theme).pulse };
    material = physical;
    shells.set(key, material);
  }
  if (!material) {
    const maps = look.theme === "picture" ? pictureMaps(look) : themeMaps(look.theme, look.body, look.accent);
    const solid = look.theme === "classic";
    const base = {
      color: solid ? look.body : "#ffffff",
      map: maps.map,
      bumpMap: maps.bumpMap,
      bumpScale: look.theme === "bone" ? 0.018 : 0.028,
      roughness: look.theme === "bone" ? 0.62 : look.theme === "magma" ? 0.5 : 0.4,
      metalness: 0.015,
      clearcoat: look.theme === "starfall" || look.theme === "leviathan" ? 0.38 : 0.2,
      clearcoatRoughness: 0.4,
    };
    const physical = new THREE.MeshPhysicalMaterial(base);
    if (material_ === "glass") {
      // True translucent cut crystal & gemstone glass over transparent tabletop canvases.
      // Note: Three.js transmission refracts the empty black WebGL clear buffer on alpha:true canvases and
      // hides transparent inner inclusions; real alpha transparency + back-facet depth + clearcoat + subtle
      // internal jewel scattering gives vivid see-through emerald/ruby/sapphire glass AND crystal-clear 3D inclusions!
      const tint = new THREE.Color(look.body);
      const hsl = { h: 0, s: 0, l: 0 };
      tint.getHSL(hsl);
      const obsidian = hsl.l < 0.06;
      const clearCrystal = hsl.l > 0.85 && hsl.s < 0.2;
      const hasInc = Boolean(look.inclusion);
      const opacity = obsidian ? 0.86 : hasInc ? 0.34 : clearCrystal ? 0.36 : 0.62;
      Object.assign(physical, {
        transparent: true,
        opacity,
        transmission: 0,
        roughness: obsidian ? 0.05 : 0.035,
        metalness: obsidian ? 0.14 : 0.06,
        clearcoat: 1,
        clearcoatRoughness: 0.03,
        ior: 1.54,
        envMapIntensity: 2.1,
        specularIntensity: 1,
        depthWrite: !hasInc,
      });
      physical.color = obsidian ? tint.clone() : clearCrystal ? new THREE.Color("#f0f7ff") : tint.clone();
      if (!obsidian && !clearCrystal) {
        physical.emissive = tint.clone();
        physical.emissiveIntensity = hasInc ? 0.16 : 0.28;
      }
    } else if (material_ === "metal") {
      // Picture metal keeps sculpted relief textures vividly legible under studio lighting while still gleaming like cast alloy.
      const pictured = look.theme === "picture";
      Object.assign(physical, {
        metalness: pictured ? 0.42 : 0.92,
        roughness: pictured ? 0.30 : 0.24,
        clearcoat: pictured ? 0.42 : 0.3,
        clearcoatRoughness: 0.2,
        envMapIntensity: pictured ? 2.05 : 1.45,
        ...(pictured ? { bumpScale: 0.045 } : {}),
      });
      if (solid) physical.color = new THREE.Color(look.body);
    } else if (material_ === "pearl") {
      // A shimmer over the dice's own colour, not over it.
      Object.assign(physical, { roughness: 0.3, clearcoat: 0.8, clearcoatRoughness: 0.15, iridescence: 0.45, iridescenceIOR: 1.4, sheen: 0.25 });
      physical.iridescenceThicknessRange = [220, 480];
      physical.sheenColor = new THREE.Color(look.accent ?? "#ffffff").lerp(new THREE.Color(look.body), 0.5);
      if (solid) physical.color = new THREE.Color(look.body);
    } else if (material_ === "stone") {
      Object.assign(physical, { roughness: 0.88, clearcoat: 0, bumpScale: base.bumpScale * 2.2 });
    } else if (material_ === "wood") {
      Object.assign(physical, { roughness: 0.68, clearcoat: 0.35, clearcoatRoughness: 0.5, bumpScale: base.bumpScale * 1.4 });
    }
    if (maps.emissiveMap) {
      // A theme's own glow (stars, veins, runes) shines through any material.
      physical.emissive = new THREE.Color("#ffffff");
      physical.emissiveMap = maps.emissiveMap;
      physical.emissiveIntensity = look.theme === "picture" ? 0.9 : 0.45;
    }
    if (look.effect === "glow") {
      physical.emissive = new THREE.Color(look.body).lerp(new THREE.Color(look.accent ?? "#ffffff"), 0.35);
      physical.emissiveIntensity = 0.55;
      if (maps.map) physical.emissiveMap = maps.map;
    }
    material = physical;
    shells.set(key, material);
  }
  return material;
}

const STYLED = new Set(["glow", "metal", "engrave"]);
function labelMaterial(value: string, ink: string, font: DiceFont = "classic", pips = false, largePips = false) {
  const style: NumberStyle | null = pips ? "pips" : STYLED.has(font) ? (font as NumberStyle) : null;
  const key = `${value}|${ink}|${font}|${style ?? ""}|${largePips ? "lg" : ""}`;
  let material = labels.get(key);
  if (!material) {
    // Glowing, gilt and engraved numbers, and pips, as the Gilded Die letters them.
    // FrontSide keeps numbers crisp on the outward-facing facets without showing backwards through translucent glass.
    const map = style ? gildedNumber(value, ink, style, largePips) : engravedTexture(value, ink, font);
    material = new THREE.MeshBasicMaterial({ map, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, side: THREE.FrontSide, toneMapped: !style });
    labels.set(key, material);
  }
  return material;
}

// Which face value represents the maximum / critical face for a die shape (for optional class/pack emblems).
function maxFaceValue(kind: ShapeKind, values: string[]): string | null {
  if (values.includes("+") || values.length <= 3) return null;
  if (kind === "d4") return "4";
  if (kind === "d6") return values.includes("6") ? "6" : null;
  if (kind === "d8") return "8";
  if (kind === "d10" || kind === "d100") return "0";
  if (kind === "d100tens") return "00";
  if (kind === "d12") return "12";
  if (kind === "d20") return "20";
  return null;
}

// Draw one of the 12 sculpted collector class emblems on a 256x256 canvas (centred at 128,128).
function drawClassEmblem(ctx: CanvasRenderingContext2D, emblem: string) {
  ctx.save();
  ctx.translate(128, 128);
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  if (emblem === "axe") {
    // Fierce twin-bladed hooked Barbarian greataxe
    // Central haft + spear-tip finial + diamond pommel
    ctx.beginPath();
    ctx.moveTo(0, -100);
    ctx.lineTo(10, -76);
    ctx.lineTo(9, 74);
    ctx.lineTo(15, 86);
    ctx.lineTo(0, 98);
    ctx.lineTo(-15, 86);
    ctx.lineTo(-9, 74);
    ctx.lineTo(-10, -76);
    ctx.closePath();
    ctx.fill();
    // Flared double crescent axe blades with sharp upper & lower horns
    for (const side of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(side * 12, -38);
      ctx.quadraticCurveTo(side * 44, -44, side * 78, -74);
      ctx.quadraticCurveTo(side * 96, -16, side * 74, 38);
      ctx.quadraticCurveTo(side * 42, 12, side * 12, 16);
      ctx.closePath();
      ctx.fill();
    }
    // Small notched collar ring below axe head
    ctx.fillRect(-16, 22, 32, 9);
  } else if (emblem === "lute") {
    // Ornate Bardic lyre
    ctx.lineWidth = 14;
    ctx.beginPath();
    ctx.moveTo(-54, -64);
    ctx.bezierCurveTo(-82, -20, -76, 48, -32, 70);
    ctx.lineTo(32, 70);
    ctx.bezierCurveTo(76, 48, 82, -20, 54, -64);
    ctx.stroke();
    // Top scroll horns & crossbar
    ctx.lineWidth = 12;
    ctx.beginPath();
    ctx.moveTo(-64, -58);
    ctx.lineTo(64, -58);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(-56, -66, 11, 0, Math.PI * 2);
    ctx.arc(56, -66, 11, 0, Math.PI * 2);
    ctx.fill();
    // Soundbox base
    ctx.beginPath();
    ctx.roundRect(-42, 48, 84, 34, 14);
    ctx.fill();
    // Strings
    ctx.lineWidth = 6;
    for (const sx of [-24, -8, 8, 24]) {
      ctx.beginPath();
      ctx.moveTo(sx, -56);
      ctx.lineTo(sx, 50);
      ctx.stroke();
    }
  } else if (emblem === "sunburst") {
    // Sanctified Cleric 8-point radiant sunburst
    for (let i = 0; i < 8; i++) {
      ctx.save();
      ctx.rotate((i * Math.PI) / 4);
      const long = i % 2 === 0;
      const tip = long ? 94 : 74;
      const base = long ? 16 : 12;
      ctx.beginPath();
      ctx.moveTo(0, -tip);
      ctx.lineTo(base, -34);
      ctx.lineTo(-base, -34);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }
    ctx.beginPath();
    ctx.arc(0, 0, 32, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalCompositeOperation = "destination-out";
    ctx.beginPath();
    ctx.arc(0, 0, 15, 0, Math.PI * 2);
    ctx.fill();
  } else if (emblem === "paw") {
    // Wild Druid bear paw print
    ctx.beginPath();
    ctx.ellipse(0, 26, 44, 36, 0, 0, Math.PI * 2);
    ctx.fill();
    const toes: [number, number, number, number, number][] = [
      [-58, -12, 16, 23, -0.4],
      [-22, -46, 17, 25, -0.14],
      [22, -46, 17, 25, 0.14],
      [58, -12, 16, 23, 0.4],
    ];
    for (const [tx, ty, rx, ry, rot] of toes) {
      ctx.beginPath();
      ctx.ellipse(tx, ty, rx, ry, rot, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalCompositeOperation = "destination-out";
    ctx.beginPath();
    ctx.moveTo(0, 14);
    ctx.quadraticCurveTo(14, 32, 0, 48);
    ctx.quadraticCurveTo(-14, 32, 0, 14);
    ctx.fill();
  } else if (emblem === "swords") {
    // Fighter crossed broadswords
    for (const dir of [-1, 1]) {
      ctx.save();
      ctx.rotate(dir * 0.72);
      // Blade
      ctx.beginPath();
      ctx.moveTo(0, -92);
      ctx.lineTo(13, -64);
      ctx.lineTo(11, 34);
      ctx.lineTo(-11, 34);
      ctx.lineTo(-13, -64);
      ctx.closePath();
      ctx.fill();
      // Crossguard
      ctx.beginPath();
      ctx.roundRect(-34, 30, 68, 14, 5);
      ctx.fill();
      // Grip & pommel
      ctx.fillRect(-7, 44, 14, 34);
      ctx.beginPath();
      ctx.arc(0, 82, 12, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  } else if (emblem === "palm") {
    // Monk open ki palm over flowing wind waves
    ctx.beginPath();
    ctx.roundRect(-30, -16, 60, 56, 22);
    ctx.fill();
    const fingers: [number, number, number, number, number][] = [
      [-34, -46, 13, 44, -0.12],
      [-14, -68, 14, 58, -0.04],
      [7, -72, 14, 62, 0.04],
      [27, -56, 13, 48, 0.14],
      [-48, -2, 13, 36, -0.68],
    ];
    for (const [fx, fy, fw, fh, rot] of fingers) {
      ctx.save();
      ctx.translate(fx, fy);
      ctx.rotate(rot);
      ctx.beginPath();
      ctx.roundRect(-fw / 2, -fh / 2, fw, fh, fw / 2);
      ctx.fill();
      ctx.restore();
    }
    // Ki wave ribbon underneath
    ctx.lineWidth = 12;
    ctx.beginPath();
    ctx.moveTo(-74, 64);
    ctx.bezierCurveTo(-36, 44, 24, 86, 74, 56);
    ctx.stroke();
  } else if (emblem === "shield") {
    // Paladin winged kite shield
    ctx.beginPath();
    ctx.moveTo(0, -76);
    ctx.lineTo(44, -58);
    ctx.lineTo(38, 16);
    ctx.quadraticCurveTo(26, 62, 0, 84);
    ctx.quadraticCurveTo(-26, 62, -38, 16);
    ctx.lineTo(-44, -58);
    ctx.closePath();
    ctx.fill();
    // Angelic side wings
    for (const side of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(side * 46, -40);
      ctx.bezierCurveTo(side * 96, -64, side * 98, -10, side * 78, 16);
      ctx.bezierCurveTo(side * 66, 28, side * 52, 26, side * 44, 10);
      ctx.closePath();
      ctx.fill();
    }
    // Inner sacred cross/star cutout
    ctx.globalCompositeOperation = "destination-out";
    ctx.beginPath();
    ctx.moveTo(0, -40);
    ctx.lineTo(10, -10);
    ctx.lineTo(28, -2);
    ctx.lineTo(10, 8);
    ctx.lineTo(0, 44);
    ctx.lineTo(-10, 8);
    ctx.lineTo(-28, -2);
    ctx.lineTo(-10, -10);
    ctx.closePath();
    ctx.fill();
  } else if (emblem === "arrows") {
    // Ranger crossed fletched arrows + compass star
    for (const dir of [-1, 1]) {
      ctx.save();
      ctx.rotate(dir * 0.78);
      ctx.lineWidth = 11;
      ctx.beginPath();
      ctx.moveTo(0, -74);
      ctx.lineTo(0, 74);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(0, -94);
      ctx.lineTo(20, -56);
      ctx.lineTo(0, -66);
      ctx.lineTo(-20, -56);
      ctx.closePath();
      ctx.fill();
      for (const fy of [48, 66]) {
        ctx.beginPath();
        ctx.moveTo(0, fy);
        ctx.lineTo(22, fy + 16);
        ctx.moveTo(0, fy);
        ctx.lineTo(-22, fy + 16);
        ctx.stroke();
      }
      ctx.restore();
    }
    ctx.beginPath();
    ctx.arc(0, 0, 14, 0, Math.PI * 2);
    ctx.fill();
  } else if (emblem === "dagger") {
    // Rogue domino mask pierced by a sleek stiletto dagger
    ctx.beginPath();
    ctx.moveTo(0, -90);
    ctx.lineTo(11, -24);
    ctx.lineTo(0, 88);
    ctx.lineTo(-11, -24);
    ctx.closePath();
    ctx.fill();
    ctx.beginPath();
    ctx.roundRect(-30, -40, 60, 12, 5);
    ctx.fill();
    // Domino mask across center
    ctx.beginPath();
    ctx.moveTo(-78, 4);
    ctx.bezierCurveTo(-72, -28, -24, -26, 0, -10);
    ctx.bezierCurveTo(24, -26, 72, -28, 78, 4);
    ctx.bezierCurveTo(72, 40, 26, 42, 0, 22);
    ctx.bezierCurveTo(-26, 42, -72, 40, -78, 4);
    ctx.closePath();
    ctx.fill();
    ctx.globalCompositeOperation = "destination-out";
    ctx.beginPath();
    ctx.ellipse(-36, 8, 20, 10, 0.14, 0, Math.PI * 2);
    ctx.ellipse(36, 8, 20, 10, -0.14, 0, Math.PI * 2);
    ctx.fill();
  } else if (emblem === "flame") {
    // Sorcerer roaring arcane dragon-flame
    ctx.beginPath();
    ctx.moveTo(4, -92);
    ctx.bezierCurveTo(46, -54, 78, -6, 62, 46);
    ctx.bezierCurveTo(50, 82, 16, 92, -8, 86);
    ctx.bezierCurveTo(-56, 76, -78, 28, -56, -24);
    ctx.bezierCurveTo(-44, -50, -24, -64, -22, -40);
    ctx.bezierCurveTo(-18, -66, -12, -82, 4, -92);
    ctx.closePath();
    ctx.fill();
    ctx.globalCompositeOperation = "destination-out";
    ctx.beginPath();
    ctx.moveTo(2, -26);
    ctx.bezierCurveTo(28, 4, 30, 44, 0, 56);
    ctx.bezierCurveTo(-28, 44, -24, 6, 2, -26);
    ctx.closePath();
    ctx.fill();
  } else if (emblem === "eye") {
    // Warlock all-seeing eldritch eye
    ctx.beginPath();
    ctx.moveTo(-88, 0);
    ctx.quadraticCurveTo(0, -68, 88, 0);
    ctx.quadraticCurveTo(0, 68, -88, 0);
    ctx.closePath();
    ctx.fill();
    // Eldritch radial spikes above & below
    for (const [ang, len] of [[-Math.PI / 2, 86], [-Math.PI / 2 - 0.35, 76], [-Math.PI / 2 + 0.35, 76], [Math.PI / 2, 84], [Math.PI / 2 - 0.35, 72], [Math.PI / 2 + 0.35, 72]]) {
      ctx.lineWidth = 9;
      ctx.beginPath();
      ctx.moveTo(Math.cos(ang) * 44, Math.sin(ang) * 44);
      ctx.lineTo(Math.cos(ang) * len, Math.sin(ang) * len);
      ctx.stroke();
    }
    ctx.globalCompositeOperation = "destination-out";
    ctx.beginPath();
    ctx.arc(0, 0, 28, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalCompositeOperation = "source-over";
    // Slit pupil
    ctx.beginPath();
    ctx.ellipse(0, 0, 9, 24, 0, 0, Math.PI * 2);
    ctx.fill();
  } else {
    // "spellbook": Wizard open grimoire + floating arcane star
    ctx.lineWidth = 11;
    // Left & right open pages
    ctx.beginPath();
    ctx.moveTo(0, 66);
    ctx.quadraticCurveTo(-38, 44, -80, 58);
    ctx.lineTo(-80, -18);
    ctx.quadraticCurveTo(-38, -32, 0, -6);
    ctx.quadraticCurveTo(38, -32, 80, -18);
    ctx.lineTo(80, 58);
    ctx.quadraticCurveTo(38, 44, 0, 66);
    ctx.closePath();
    ctx.fill();
    ctx.globalCompositeOperation = "destination-out";
    ctx.lineWidth = 8;
    ctx.beginPath();
    ctx.moveTo(0, -12);
    ctx.lineTo(0, 72);
    ctx.moveTo(-62, 6);
    ctx.lineTo(-18, 12);
    ctx.moveTo(-62, 26);
    ctx.lineTo(-18, 32);
    ctx.moveTo(18, 12);
    ctx.lineTo(62, 6);
    ctx.moveTo(18, 32);
    ctx.lineTo(62, 26);
    ctx.stroke();
    // Floating arcane star above the spine
    ctx.globalCompositeOperation = "source-over";
    ctx.beginPath();
    ctx.moveTo(0, -92);
    ctx.lineTo(12, -58);
    ctx.lineTo(42, -48);
    ctx.lineTo(12, -38);
    ctx.lineTo(0, -12);
    ctx.lineTo(-12, -38);
    ctx.lineTo(-42, -48);
    ctx.lineTo(-12, -58);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();
}

function emblemMaterial(emblem: string, ink: string, font: DiceFont = "classic") {
  const key = `emblem|${emblem}|${ink}|${font}|${dicePacks.version()}`;
  let material = labels.get(key);
  if (!material) {
    let map: THREE.Texture;
    if (emblem.includes("/")) {
      map = pictureTexture(emblem, ink);
    } else {
      const canvas = document.createElement("canvas");
      canvas.width = canvas.height = 256;
      const ctx = canvas.getContext("2d")!;
      // Draw solid shape onto offscreen canvas, then composite with metallic/glow shading & crisp drop shadow.
      const shape = document.createElement("canvas");
      shape.width = shape.height = 256;
      const sctx = shape.getContext("2d")!;
      sctx.fillStyle = sctx.strokeStyle = "#ffffff";
      drawClassEmblem(sctx, emblem);
      const baseColor = new THREE.Color(ink);
      const hi = baseColor.clone().lerp(new THREE.Color("#ffffff"), 0.45).getStyle();
      const lo = baseColor.clone().multiplyScalar(0.72).getStyle();
      const grad = sctx.createLinearGradient(0, 28, 0, 228);
      grad.addColorStop(0, hi);
      grad.addColorStop(0.5, ink);
      grad.addColorStop(1, lo);
      sctx.globalCompositeOperation = "source-in";
      sctx.fillStyle = grad;
      sctx.fillRect(0, 0, 256, 256);
      // Soft dark bevel shadow behind crest for instant contrast on any metal/stone/enamel texture
      ctx.save();
      ctx.shadowColor = font === "glow" ? ink : "rgba(0,0,0,0.82)";
      ctx.shadowBlur = font === "glow" ? 18 : 10;
      ctx.shadowOffsetX = font === "glow" ? 0 : 2;
      ctx.shadowOffsetY = font === "glow" ? 0 : 4;
      ctx.drawImage(shape, 0, 0);
      ctx.restore();
      ctx.drawImage(shape, 0, 0);
      const tex = new THREE.CanvasTexture(canvas);
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.anisotropy = 4;
      map = tex;
    }
    material = new THREE.MeshBasicMaterial({ map, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, side: THREE.FrontSide, toneMapped: false });
    labels.set(key, material);
  }
  return material;
}

function plane(size: number) {
  let geometry = planes.get(size);
  if (!geometry) {
    geometry = new THREE.PlaneGeometry(size, size);
    planes.set(size, geometry);
  }
  return geometry;
}

let shadowMat: THREE.MeshPhysicalMaterial | null = null;
// A dark, unmarked shadow silhouette die for secret / behind-the-screen / Dice Tower rolls:
// players see the polyhedron tumble across the tabletop without any readable faces or pips.
export function buildShadowDie(kind: ShapeKind) {
  const { geometry } = model(kind);
  if (!shadowMat) {
    shadowMat = new THREE.MeshPhysicalMaterial({
      color: new THREE.Color("#0b0f17"),
      emissive: new THREE.Color("#141d2e"),
      emissiveIntensity: 0.35,
      roughness: 0.38,
      metalness: 0.15,
      transparent: true,
      opacity: 0.74,
      depthWrite: true,
    });
  }
  const group = new THREE.Group();
  const shell = new THREE.Mesh(geometry, shadowMat);
  shell.castShadow = true;
  shell.receiveShadow = false;
  group.add(shell);
  return group;
}

// A die, with these labels on its faces (in the order of model(kind).faces).
export function buildDie(kind: ShapeKind, set: DiceLook, values: string[]) {
  // A percentile roll uses the ordinary d10 colour for units and d100 for tens.
  const colorKey = kind === "d100tens" ? "d100" : kind === "d100" ? "d10" : kind;
  const body = set.dieColors?.[colorKey];
  const look = body ? { ...set, body } : set;
  const { faces, geometry } = model(kind);
  const group = new THREE.Group();
  const shell = new THREE.Mesh(look.theme === "picture" ? pictureGeometry(kind) : geometry, shellMaterial(look));
  shell.castShadow = shell.receiveShadow = true;
  group.add(shell);
  // Real glass dice get a subtle back-facet inner shell so internal crystal depth and refracted colour read
  // cleanly even over a transparent WebGL overlay canvas.
  const isGlass = look.material === "glass" && look.theme !== "picture";
  if (isGlass) {
    shell.renderOrder = 2;
    group.add(glassInner(kind, look.body, Boolean(look.inclusion)));
  }
  // Custom 3D inclusions suspended inside translucent glass dice (nebula, crystal, ember, goldleaf, kraken, shards).
  if (look.inclusion) {
    shell.renderOrder = 2;
    group.add(...inclusionMeshes(kind, look.inclusion, look.body, look.accent));
  }
  // Its own design: the Gilded Die's inner crystal, face inlays and gems.
  const profile = look.material === "design" && isGilded(look.theme) ? themeProfile(look.theme) : null;
  const theme = look.theme as GildedTheme;
  if (profile) {
    shell.renderOrder = profile.transmission > 0 ? 2 : 0;
    if (profile.inclusion && !look.inclusion) group.add(...crystal(kind, theme, look.body));
  }
  // Pips are for numbers: a Fate die keeps its plus and minus.
  const pips = Boolean(look.pips) && kind === "d6" && !values.includes("+");
  const largePips = pips;
  const maxVal = look.emblem ? maxFaceValue(kind, values) : null;
  const size = largePips ? 0.82 : kind === "d20" ? 0.39 : kind === "d12" ? 0.43 : kind === "d4" ? 0.43 : 0.5;
  const emblemSize = kind === "d20" ? 0.52 : kind === "d12" ? 0.62 : kind === "d4" ? 0.56 : kind === "d6" ? 0.72 : 0.62;
  const visual = kind === "d100" || kind === "d100tens" ? "d10" : kind;
  const inlaid = Boolean(profile && profile.faceMode !== "none");
  const inset = profile ? (visual === "d6" ? 0.15 : visual === "d20" ? 0.04 : visual === "d4" ? 0.09 : 0.06) * (profile.faceMode === "glass" ? 0.62 : 1) : 0;
  faces.forEach((face, index) => {
    if (inlaid) {
      const inlay = inlayMaterial(theme, look.body, index);
      const loop = boundaryLoop(face.edges.filter((edge) => (edge as { count?: number }).count === 1));
      if (inlay && loop.length >= 3) {
        // One inlay shape per face of each die and inset, shared by every die (not made again each roll).
        const key = `${kind}|${index}|${inset}`;
        let shape = inlayShapes.get(key);
        if (!shape) {
          shape = insetFaceGeometry(loop, face.normal, face.center, inset, 0.01);
          inlayShapes.set(key, shape);
        }
        const mesh = new THREE.Mesh(shape, inlay);
        mesh.renderOrder = 3;
        group.add(mesh);
      }
    }
    const faceValue = values[index % values.length];
    const useEmblem = Boolean(maxVal && look.emblem && faceValue === maxVal);
    const label = new THREE.Mesh(plane(useEmblem ? emblemSize : size), useEmblem ? emblemMaterial(look.emblem!, look.ink, look.font) : labelMaterial(faceValue, look.ink, look.font, pips, largePips));
    label.position.copy(face.center).addScaledVector(face.normal, inlaid ? 0.02 : 0.004);
    label.renderOrder = 4;
    let right = face.right;
    let up = face.up;
    if (kind === "d10" || kind === "d100" || kind === "d100tens") {
      const vertices = face.edges.flatMap((edge) => [edge.a, edge.b]);
      const tip = vertices.reduce((sharpest, vertex) => (Math.abs(vertex.y) > Math.abs(sharpest.y) ? vertex : sharpest));
      up = tip.clone().sub(face.center).addScaledVector(face.normal, -tip.clone().sub(face.center).dot(face.normal)).normalize();
      right = new THREE.Vector3().crossVectors(up, face.normal).normalize();
    }
    label.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(right, up, face.normal));
    group.add(label);
  });
  if (profile && look.theme === "reliquary") group.add(gems(kind));
  protectDie(group);
  return group;
}

// Subtle back-face crystal shell inside translucent glass dice: shows back-facet refraction & jewel depth.
const glassInners = new ResourceCache<THREE.Material>(32, materialResources);
function glassInner(kind: ShapeKind, body: string, hasInclusion: boolean) {
  const key = `${body}|${hasInclusion ? "inc" : "plain"}`;
  let mat = glassInners.get(key);
  if (!mat) {
    const tint = new THREE.Color(body);
    const hsl = { h: 0, s: 0, l: 0 };
    tint.getHSL(hsl);
    const clear = hsl.l > 0.85 && hsl.s < 0.2;
    mat = new THREE.MeshPhysicalMaterial({
      color: clear ? new THREE.Color("#dbe9ff") : tint.clone(),
      emissive: clear ? new THREE.Color("#000000") : tint.clone(),
      emissiveIntensity: clear ? 0 : hasInclusion ? 0.18 : 0.24,
      roughness: 0.05,
      metalness: 0.1,
      clearcoat: 1,
      clearcoatRoughness: 0.04,
      envMapIntensity: 2.2,
      transparent: true,
      opacity: hasInclusion ? 0.22 : clear ? 0.2 : 0.34,
      side: THREE.BackSide,
      depthWrite: false,
    });
    glassInners.set(key, mat);
  }
  const mesh = new THREE.Mesh(model(kind).geometry, mat);
  mesh.scale.setScalar(0.985);
  mesh.renderOrder = 1;
  return mesh;
}

// Deterministic hash for repeatable 3D inclusion scatter inside each die shape.
function incRng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

// Radius inside the die shape where suspended 3D inclusions fit comfortably without poking through faces.
function innerRadius(kind: ShapeKind) {
  return kind === "d4" ? 0.36 : kind === "d8" ? 0.44 : kind === "d10" || kind === "d100" || kind === "d100tens" ? 0.42 : 0.52;
}

// 3D objects suspended inside clear/translucent glass dice (nebula, crystal, ember, goldleaf, kraken, shards).
const inclusionCache = new ResourceCache<THREE.Mesh[]>(24, meshResources);
function inclusionMeshes(kind: ShapeKind, inclusion: DiceInclusion, body: string, accent: string) {
  const key = `${kind}|${inclusion}|${body}|${accent}`;
  let found = inclusionCache.get(key);
  if (!found) {
    const r = innerRadius(kind);
    const safeAccent = accent || "#4cc8ff";
    const rand = incRng(kind.length * 911 + inclusion.charCodeAt(0) * 131 + (parseInt(safeAccent.slice(1), 16) || 0));
    const list: THREE.Mesh[] = [];
    const main = new THREE.Color(safeAccent);
    const tint = new THREE.Color(body || "#1a2840");

    if (inclusion === "crystal") {
      const geo = crystalGeometry(model(kind).shape, body);
      const coreMat = inclusionMaterial(safeAccent, 0.85);
      coreMat.userData.pulse = { base: 0.85, amount: 0.24 };
      const heartMat = inclusionMaterial("#f5fbff", 1.35);
      heartMat.vertexColors = false;
      heartMat.color.copy(main).lerp(new THREE.Color("#ffffff"), 0.65);
      heartMat.userData.pulse = { base: 1.35, amount: 0.24 };
      const core = new THREE.Mesh(geo, coreMat);
      core.scale.setScalar(0.58);
      const heart = new THREE.Mesh(geo, heartMat);
      heart.scale.setScalar(0.32);
      list.push(core, heart);
    } else if (inclusion === "nebula") {
      // Multi-lobe swirling luminous cosmic cloud + bright filament core + suspended starlight motes.
      const lobeGeo = new THREE.IcosahedronGeometry(r * 0.52, 1);
      const pos = lobeGeo.attributes.position;
      for (let i = 0; i < pos.count; i++) {
        const vx = pos.getX(i), vy = pos.getY(i), vz = pos.getZ(i);
        const warp = 0.78 + 0.34 * Math.sin(vx * 7.2 + vy * 5.4) * Math.cos(vz * 6.1);
        pos.setXYZ(i, vx * warp, vy * warp, vz * warp);
      }
      lobeGeo.computeVertexNormals();
      const outerCloud = new THREE.MeshStandardMaterial({
        color: main.clone().lerp(tint, 0.3),
        emissive: main.clone().lerp(tint, 0.25),
        emissiveIntensity: 0.95,
        roughness: 0.3,
        transparent: true,
        opacity: 0.62,
        depthWrite: false,
      });
      outerCloud.userData.pulse = { base: 0.95, amount: 0.22 };
      const innerCloud = new THREE.MeshStandardMaterial({
        color: main.clone().lerp(new THREE.Color("#ffffff"), 0.35),
        emissive: main,
        emissiveIntensity: 1.65,
        roughness: 0.18,
        transparent: true,
        opacity: 0.88,
        depthWrite: false,
      });
      innerCloud.userData.pulse = { base: 1.65, amount: 0.28 };
      const heartMat = new THREE.MeshBasicMaterial({ color: main.clone().lerp(new THREE.Color("#ffffff"), 0.72), transparent: true, opacity: 0.92, depthWrite: false });
      const offsets: [number, number, number, number, THREE.Material][] = [
        [0, 0, 0, 1.0, outerCloud],
        [r * 0.22, r * 0.14, -r * 0.12, 0.74, innerCloud],
        [-r * 0.2, -r * 0.14, r * 0.16, 0.68, innerCloud],
        [r * 0.08, -r * 0.18, -r * 0.18, 0.56, outerCloud],
        [0, 0.03, 0, 0.38, heartMat],
      ];
      for (const [ox, oy, oz, sc, mat] of offsets) {
        const m = new THREE.Mesh(lobeGeo, mat);
        m.position.set(ox, oy, oz);
        m.rotation.set(rand() * 6.28, rand() * 6.28, rand() * 6.28);
        m.scale.set(sc * 1.15, sc * 0.85, sc);
        list.push(m);
      }
      const starGeo = new THREE.OctahedronGeometry(r * 0.055, 0);
      const starMat = new THREE.MeshBasicMaterial({ color: main.clone().lerp(new THREE.Color("#ffffff"), 0.8) });
      for (let i = 0; i < 16; i++) {
        const s = new THREE.Mesh(starGeo, starMat);
        const theta = rand() * Math.PI * 2;
        const phi = Math.acos(2 * rand() - 1);
        const dist = r * (0.28 + rand() * 0.56);
        s.position.set(dist * Math.sin(phi) * Math.cos(theta), dist * Math.sin(phi) * Math.sin(theta), dist * Math.cos(phi));
        s.scale.setScalar(0.55 + rand() * 0.85);
        list.push(s);
      }
    } else if (inclusion === "ember") {
      // Glowing molten coal core + incandescent inner flame + floating sparks.
      const coreGeo = new THREE.DodecahedronGeometry(r * 0.42, 0);
      const coalMat = new THREE.MeshStandardMaterial({
        color: new THREE.Color("#2a0c08"),
        emissive: main,
        emissiveIntensity: 1.1,
        roughness: 0.7,
        metalness: 0.1,
      });
      coalMat.userData.pulse = { base: 1.1, amount: 0.32 };
      const flameMat = new THREE.MeshBasicMaterial({ color: main.clone().lerp(new THREE.Color("#fff2b8"), 0.55), transparent: true, opacity: 0.88, depthWrite: false });
      const core = new THREE.Mesh(coreGeo, coalMat);
      core.rotation.set(0.4, 0.8, 0.2);
      const inner = new THREE.Mesh(new THREE.OctahedronGeometry(r * 0.28, 0), flameMat);
      list.push(core, inner);
      const sparkGeo = new THREE.TetrahedronGeometry(r * 0.075, 0);
      const sparkMat = new THREE.MeshBasicMaterial({ color: main.clone().lerp(new THREE.Color("#ffe599"), 0.45) });
      for (let i = 0; i < 14; i++) {
        const sp = new THREE.Mesh(sparkGeo, sparkMat);
        const theta = rand() * Math.PI * 2;
        const phi = Math.acos(2 * rand() - 1);
        const dist = r * (0.44 + rand() * 0.4);
        sp.position.set(dist * Math.sin(phi) * Math.cos(theta), dist * Math.sin(phi) * Math.sin(theta), dist * Math.cos(phi));
        sp.rotation.set(rand() * 6.28, rand() * 6.28, rand() * 6.28);
        sp.scale.setScalar(0.5 + rand() * 0.9);
        list.push(sp);
      }
    } else if (inclusion === "goldleaf") {
      // Shimmering 3D metallic gold/silver foil flakes drifting at varied angles inside clear glass.
      const flakeGeo = new THREE.CircleGeometry(r * 0.16, 5);
      const foilMat = new THREE.MeshStandardMaterial({
        color: main,
        emissive: main,
        emissiveIntensity: 0.28,
        metalness: 1,
        roughness: 0.14,
        side: THREE.DoubleSide,
      });
      for (let i = 0; i < 24; i++) {
        const f = new THREE.Mesh(flakeGeo, foilMat);
        const theta = rand() * Math.PI * 2;
        const phi = Math.acos(2 * rand() - 1);
        const dist = r * (0.12 + rand() * 0.68);
        f.position.set(dist * Math.sin(phi) * Math.cos(theta), dist * Math.sin(phi) * Math.sin(theta), dist * Math.cos(phi));
        f.rotation.set(rand() * 6.28, rand() * 6.28, rand() * 6.28);
        f.scale.set(0.45 + rand() * 0.9, 0.35 + rand() * 0.75, 1);
        list.push(f);
      }
    } else if (inclusion === "kraken") {
      // Coiled 3D abyssal tentacle spiral + glowing bioluminescent pearls suspended inside sea glass.
      const tentMat = new THREE.MeshStandardMaterial({
        color: tint.clone().multiplyScalar(0.55).lerp(new THREE.Color("#183238"), 0.45),
        emissive: main,
        emissiveIntensity: 0.22,
        roughness: 0.35,
        metalness: 0.35,
      });
      const pearlMat = new THREE.MeshStandardMaterial({
        color: main.clone().lerp(new THREE.Color("#ffffff"), 0.45),
        emissive: main,
        emissiveIntensity: 1.25,
        roughness: 0.15,
      });
      pearlMat.userData.pulse = { base: 1.25, amount: 0.25 };
      const segGeo = new THREE.SphereGeometry(r * 0.14, 10, 8);
      for (let i = 0; i < 14; i++) {
        const t = i / 13;
        const ang = t * Math.PI * 2.7;
        const rad = r * (0.48 * (1 - t * 0.55));
        const y = (t - 0.5) * r * 0.85;
        const seg = new THREE.Mesh(segGeo, tentMat);
        seg.position.set(Math.cos(ang) * rad, y, Math.sin(ang) * rad);
        seg.scale.setScalar(1.05 - t * 0.62);
        list.push(seg);
        if (i % 2 === 0 && i < 12) {
          const pearl = new THREE.Mesh(segGeo, pearlMat);
          pearl.position.set(Math.cos(ang) * (rad + r * 0.09), y, Math.sin(ang) * (rad + r * 0.09));
          pearl.scale.setScalar(0.32);
          list.push(pearl);
        }
      }
    } else {
      // "shards": floating faceted crystal prisms suspended at varied angles inside glass.
      const shardGeo = new THREE.OctahedronGeometry(r * 0.17, 0);
      const shardMat = new THREE.MeshPhysicalMaterial({
        color: main,
        emissive: main,
        emissiveIntensity: 0.65,
        roughness: 0.12,
        metalness: 0.2,
        clearcoat: 1,
      });
      shardMat.userData.pulse = { base: 0.65, amount: 0.2 };
      for (let i = 0; i < 12; i++) {
        const sh = new THREE.Mesh(shardGeo, shardMat);
        const theta = rand() * Math.PI * 2;
        const phi = Math.acos(2 * rand() - 1);
        const dist = r * (0.14 + rand() * 0.58);
        sh.position.set(dist * Math.sin(phi) * Math.cos(theta), dist * Math.sin(phi) * Math.sin(theta), dist * Math.cos(phi));
        sh.rotation.set(rand() * 6.28, rand() * 6.28, rand() * 6.28);
        sh.scale.set(0.55 + rand() * 0.45, 1.0 + rand() * 0.75, 0.55 + rand() * 0.45);
        list.push(sh);
      }
    }
    for (const m of list) m.renderOrder = 1;
    inclusionCache.set(key, list);
    found = list;
  }
  return found.map((mesh) => {
    const copy = new THREE.Mesh(mesh.geometry, mesh.material);
    copy.position.copy(mesh.position);
    copy.rotation.copy(mesh.rotation);
    copy.scale.copy(mesh.scale);
    copy.renderOrder = mesh.renderOrder;
    return copy;
  });
}

// The gem dice's inner crystal: a faceted core in the theme's accent and a bright heart.
const crystals = new ResourceCache<THREE.Mesh[]>(24, meshResources);
function crystal(kind: ShapeKind, theme: GildedTheme, body: string) {
  const key = `${kind}|${theme}|${body}`;
  let found = crystals.get(key);
  if (!found) {
    const profile = themeProfile(theme);
    const geometry = crystalGeometry(model(kind).shape, body);
    const coreMaterial = inclusionMaterial(profile.accent, theme === "aether" ? 0.85 : 0.55);
    const heartMaterial = inclusionMaterial("#f7fbff", theme === "aether" ? 1.35 : 0.95);
    heartMaterial.vertexColors = false;
    heartMaterial.color.set(theme === "emerald" ? "#eafff4" : theme === "void" ? "#f3e6ff" : theme === "obsidian" ? "#c9d4ff" : "#f4fbff");
    coreMaterial.userData.pulse = { base: coreMaterial.emissiveIntensity, amount: profile.pulse };
    heartMaterial.userData.pulse = { base: heartMaterial.emissiveIntensity, amount: profile.pulse };
    const core = new THREE.Mesh(geometry, coreMaterial);
    core.scale.setScalar(theme === "obsidian" ? 0.5 : 0.6);
    const heart = new THREE.Mesh(geometry, heartMaterial);
    heart.scale.setScalar(0.34);
    found = [core, heart];
    crystals.set(key, found);
  }
  // Each die its own meshes, sharing the geometry and materials.
  return found.map((mesh) => {
    const copy = new THREE.Mesh(mesh.geometry, mesh.material);
    copy.scale.copy(mesh.scale);
    return copy;
  });
}

const inlays = new ResourceCache<THREE.Material | null>(128, materialResources);
const inlayShapes = new Map<string, THREE.BufferGeometry>();
function inlayMaterial(theme: GildedTheme, body: string, index: number) {
  const key = `${theme}|${body}|${index % 8}`;
  if (!inlays.has(key)) inlays.set(key, createInlayMaterial(theme, body, index));
  return inlays.get(key) ?? null;
}

// The reliquary's gems: one on every corner and every edge.
const jewelDummy = new THREE.Object3D();
// Each kind's gem places, worked out once and shared by every die of it (each die its own mesh).
const jewelPlaces = new Map<ShapeKind, THREE.InstancedBufferAttribute>();
function gems(kind: ShapeKind) {
  const kept = jewelPlaces.get(kind);
  if (kept) {
    const jewels = new THREE.InstancedMesh(gemGeometry(), getGemMaterial(), kept.count);
    jewels.instanceMatrix = kept;
    return jewels;
  }
  const { shape } = model(kind);
  const visual = kind === "d100" || kind === "d100tens" ? "d10" : kind;
  const anchors = shape.vertices.map((vertex) => ({ point: jewelAnchor(visual, vertex), scale: visual === "d20" || visual === "d12" ? 0.72 : 1 }));
  const seen = new Set<string>();
  shape.faces.forEach((face) =>
    face.forEach((start, index) => {
      const end = face[(index + 1) % face.length];
      const key = start < end ? `${start}:${end}` : `${end}:${start}`;
      if (seen.has(key)) return;
      seen.add(key);
      anchors.push({ point: jewelAnchor(visual, shape.vertices[start].clone().add(shape.vertices[end]).multiplyScalar(0.5)), scale: visual === "d20" ? 0.42 : 0.55 });
    }),
  );
  const jewels = new THREE.InstancedMesh(gemGeometry(), getGemMaterial(), anchors.length);
  anchors.forEach((anchor, index) => {
    jewelDummy.position.copy(anchor.point);
    jewelDummy.scale.setScalar(anchor.scale);
    jewelDummy.updateMatrix();
    jewels.setMatrixAt(index, jewelDummy.matrix);
  });
  jewels.instanceMatrix.needsUpdate = true;
  jewelPlaces.set(kind, jewels.instanceMatrix);
  return jewels;
}

// Glowing designs breathe: every pulsing material's glow, at this time (seconds).
export function pulseDice(group: THREE.Object3D, time: number) {
  let pulsing = group.userData.pulsing as THREE.MeshStandardMaterial[] | undefined;
  if (!pulsing) {
    pulsing = [];
    group.traverse((object) => {
      const material = (object as THREE.Mesh).material as THREE.MeshStandardMaterial | undefined;
      const pulse = material?.userData?.pulse as { base: number; amount: number } | undefined;
      if (pulse && pulse.amount > 0) pulsing!.push(material!);
    });
    group.userData.pulsing = pulsing;
  }
  if (pulsing.length === 0) return;
  const phase = (group.userData.phase ??= Math.random() * Math.PI * 2) as number;
  const wave = Math.sin(time * 2.4 + phase);
  for (let i = 0; i < pulsing.length; i++) {
    const material = pulsing[i];
    const pulse = material.userData.pulse as { base: number; amount: number };
    material.emissiveIntensity = pulse.base * (1 + wave * pulse.amount);
  }
}

// The face that points up when the die rests with this rotation.
export function topFace(kind: ShapeKind, quaternion: THREE.Quaternion) {
  const { faces } = model(kind);
  let best = 0;
  let bestDot = -Infinity;
  faces.forEach((face, index) => {
    const y = face.normal.clone().applyQuaternion(quaternion).y;
    if (y > bestDot) {
      bestDot = y;
      best = index;
    }
  });
  return best;
}

// The way a face's number reads (its label's up), in the die's own space: as buildDie lays it.
export function labelUp(kind: ShapeKind, index: number) {
  const face = model(kind).faces[index];
  if (!face) return new THREE.Vector3(0, 1, 0);
  if (kind === "d10" || kind === "d100" || kind === "d100tens") {
    const vertices = face.edges.flatMap((edge) => [edge.a, edge.b]);
    const tip = vertices.reduce((sharpest, vertex) => (Math.abs(vertex.y) > Math.abs(sharpest.y) ? vertex : sharpest));
    return tip.clone().sub(face.center).addScaledVector(face.normal, -tip.clone().sub(face.center).dot(face.normal)).normalize();
  }
  return face.up.clone();
}

// The face it rests on (the one pointing down).
export function bottomFace(kind: ShapeKind, quaternion: THREE.Quaternion) {
  const { faces } = model(kind);
  let best = 0;
  let lowest = Infinity;
  faces.forEach((face, index) => {
    const y = face.normal.clone().applyQuaternion(quaternion).y;
    if (y < lowest) {
      lowest = y;
      best = index;
    }
  });
  return best;
}

// A tens die for percentile rolls: a lighter shade of the set.
export function tensLook(look: DiceLook): DiceLook {
  return { ...look, body: new THREE.Color(look.body).offsetHSL(0.04, -0.08, 0.16).getStyle() };
}
