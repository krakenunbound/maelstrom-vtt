import * as THREE from "three";
import type { DiceFont, DiceLook } from "./diceStore";
import { dicePacks } from "./dicePacks";
import { materialResources, meshResources, protectDie, ResourceCache } from "./resources";
import { clearGildedMaps, applyGilded, boundaryLoop, createInlayMaterial, crystalGeometry, gemGeometry, getGemMaterial, gildedNumber, inclusionMaterial, insetFaceGeometry, isGilded, jewelAnchor, KRAKEN_PAINTED, themeProfile, type GildedTheme, type NumberStyle } from "./gilded";
import { type ShapeKind, model, pictureGeometry } from "./dieGeometry";
import { themeMaps } from "./themeMaps";
import { drawClassEmblem } from "./classEmblem";
import { inclusionCache, inclusionMeshes } from "./inclusions";

// The dice themselves, from The Gilded Die (F:\dice_table): rounded convex
// shells, centred numerals, procedural themes. Shapes, textures and materials
// are made once and shared by every die thrown with them.

export type { DiceKind, ShapeData, ShapeKind } from "./dieGeometry";
export { model, collider } from "./dieGeometry";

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

const shells = new ResourceCache<THREE.Material>(32, materialResources);
// A 256x256 RGBA face costs 256 KiB before GPU mipmaps. Keep 40 MiB
// of standard faces available for reuse, plus any still on the table.
const labels = new ResourceCache<THREE.Material>(160, materialResources);
const planes = new Map<number, THREE.PlaneGeometry>();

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
