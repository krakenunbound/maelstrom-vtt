import * as THREE from "three";
import { textureAnisotropy, scratchTexture, gildedMaps } from "./gildedPaint";

// The Gilded Die"s (I:\dice_table) themes as their maker drew them: each
// one"s own finish (glass, metal, enamel, gems), the way its numbers are
// lettered, an inner crystal for the gem dice, enamel or stained-glass face
// inlays, gems on the reliquary"s corners and edges, the trail it leaves and
// the colours of its sparks. Kraken"s dice use these when a set is "made of"
// its own design (material "design"); its textures go on any material.

export type GildedTheme =
  | "aether" | "reliquary" | "rosewindow" | "classic" | "gilded" | "emerald" | "frost" | "obsidian" | "dragonhide"
  | "bloodstone" | "bone" | "leviathan" | "magma" | "starfall" | "arcane" | "void" | "hero" | "monster" | "wizard"
  | "bard" | "necromancer" | "goblin" | "wyrm" | "ghost" | "undead" | "traveller" | "mythos";
export type NumberStyle = "ink" | "glow" | "engrave" | "metal" | "pips";
export type FaceMode = "none" | "enamel" | "glass";
export type TrailStyle = "spark" | "glow" | "wisp" | "ion" | "embers" | "notes" | "holy" | "charge";
// Themes Kraken already painted before (its own textures stay).
export const KRAKEN_PAINTED = new Set(["classic", "dragonhide", "starfall", "bone", "magma", "leviathan"]);
export const isGilded = (theme: string): theme is GildedTheme => theme in PROFILES;
// The Gilded Die's studio: a dark room with a few lit panels, so glass,
// metal and clearcoat catch bright highlights against deep shadow.
export function disposeStudio(scene: THREE.Scene) {
  scene.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (mesh.geometry) mesh.geometry.dispose();
    const mats = Array.isArray(mesh.material) ? mesh.material : mesh.material ? [mesh.material] : [];
    for (const mat of mats) mat.dispose();
  });
}

export function studioScene() {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color("#12141a");
  const panel = (color: string, x: number, y: number, z: number, size: number) => {
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(size, size), new THREE.MeshBasicMaterial({ color }));
    mesh.position.set(x, y, z);
    mesh.lookAt(0, 0, 0);
    scene.add(mesh);
  };
  panel("#fff1d4", -5, 4.6, 2, 7);
  panel("#c5dcff", 5.2, 2.4, -3, 6);
  panel("#ffd5ea", 0.6, 5.2, 4.4, 3.5);
  panel("#8ec8ff", -3.2, 1.4, -6, 5);
  panel("#1c2028", 0, -4.2, 1, 12);
  return scene;
}

// The colours a set's trail and sparks come in: its theme's, or its accent and numbers'.
export function sparkColors(look: { theme: string; accent?: string; ink: string }) {
  return isGilded(look.theme) ? themeSparkColors(look.theme) : [look.accent ?? "#d8b46a", look.ink];
}

type ThemeProfile = {
  roughness: number;
  metalness: number;
  clearcoat: number;
  clearcoatRoughness: number;
  transmission: number;
  thickness: number;
  ior: number;
  iridescence: number;
  envMapIntensity: number;
  bumpScale: number;
  emissive: string;
  emissiveIntensity: number;
  sheen: number;
  anisotropy: number;
  numberStyle: NumberStyle;
  pips: boolean;
  faceMode: FaceMode;
  inclusion: boolean;
  pulse: number;
  accent: string;
  spark: string;
  ambient: number;
  attenuation: string;
  attenuationDistance: number;
  trail: TrailStyle;
};

const PROFILES: Record<GildedTheme, ThemeProfile> = {
  aether: { roughness: 0.035, metalness: 0, clearcoat: 1, clearcoatRoughness: 0.04, transmission: 0.97, thickness: 0.72, ior: 1.5, iridescence: 0.12, envMapIntensity: 1.45, bumpScale: 0, emissive: "#000000", emissiveIntensity: 0, sheen: 0, anisotropy: 0, numberStyle: "metal", pips: false, faceMode: "none", inclusion: true, pulse: 0.28, accent: "#4aa6ff", spark: "#9fd4ff", ambient: 0.85, attenuation: "#8ec4ff", attenuationDistance: 0.62, trail: "glow" },
  reliquary: { roughness: 0.15, metalness: 1, clearcoat: 0.4, clearcoatRoughness: 0.18, transmission: 0, thickness: 0, ior: 1.5, iridescence: 0, envMapIntensity: 1.75, bumpScale: 0.006, emissive: "#000000", emissiveIntensity: 0, sheen: 0, anisotropy: 0.35, numberStyle: "metal", pips: false, faceMode: "enamel", inclusion: false, pulse: 0, accent: "#f2f5f8", spark: "#8eb6ff", ambient: 0.45, attenuation: "#ffffff", attenuationDistance: 1, trail: "spark" },
  rosewindow: { roughness: 0.3, metalness: 0.88, clearcoat: 0.55, clearcoatRoughness: 0.22, transmission: 0, thickness: 0, ior: 1.5, iridescence: 0.15, envMapIntensity: 1.35, bumpScale: 0, emissive: "#3a2a10", emissiveIntensity: 0.04, sheen: 0, anisotropy: 0, numberStyle: "metal", pips: false, faceMode: "glass", inclusion: false, pulse: 0.08, accent: "#ffd27a", spark: "#ffe08a", ambient: 0.7, attenuation: "#ffffff", attenuationDistance: 1, trail: "glow" },
  classic: { roughness: 0.16, metalness: 0.04, clearcoat: 0.9, clearcoatRoughness: 0.16, transmission: 0, thickness: 0, ior: 1.45, iridescence: 0, envMapIntensity: 1.2, bumpScale: 0.012, emissive: "#3a0a14", emissiveIntensity: 0.05, sheen: 0.15, anisotropy: 0, numberStyle: "ink", pips: true, faceMode: "none", inclusion: false, pulse: 0, accent: "#e25a70", spark: "#ffb0c0", ambient: 0.2, attenuation: "#ffffff", attenuationDistance: 1, trail: "spark" },
  gilded: { roughness: 0.24, metalness: 1, clearcoat: 0.25, clearcoatRoughness: 0.3, transmission: 0, thickness: 0, ior: 1.5, iridescence: 0, envMapIntensity: 1.45, bumpScale: 0.008, emissive: "#6a4a12", emissiveIntensity: 0.12, sheen: 0, anisotropy: 0.35, numberStyle: "engrave", pips: true, faceMode: "none", inclusion: false, pulse: 0, accent: "#ffd56a", spark: "#ffe09a", ambient: 0.28, attenuation: "#ffffff", attenuationDistance: 1, trail: "spark" },
  emerald: { roughness: 0.04, metalness: 0.02, clearcoat: 1, clearcoatRoughness: 0.05, transmission: 0.9, thickness: 0.7, ior: 1.57, iridescence: 0.22, envMapIntensity: 1.4, bumpScale: 0.008, emissive: "#043222", emissiveIntensity: 0.08, sheen: 0, anisotropy: 0, numberStyle: "metal", pips: false, faceMode: "none", inclusion: true, pulse: 0.18, accent: "#3dff9a", spark: "#b8ffd8", ambient: 0.55, attenuation: "#1fa36a", attenuationDistance: 0.45, trail: "glow" },
  frost: { roughness: 0.05, metalness: 0.02, clearcoat: 1, clearcoatRoughness: 0.06, transmission: 0.88, thickness: 0.62, ior: 1.31, iridescence: 0.48, envMapIntensity: 1.35, bumpScale: 0.02, emissive: "#d7f4ff", emissiveIntensity: 0.08, sheen: 0.2, anisotropy: 0, numberStyle: "ink", pips: false, faceMode: "none", inclusion: true, pulse: 0.16, accent: "#d7f4ff", spark: "#f4fbff", ambient: 0.7, attenuation: "#e7f7ff", attenuationDistance: 0.7, trail: "glow" },
  obsidian: { roughness: 0.045, metalness: 0.12, clearcoat: 1, clearcoatRoughness: 0.05, transmission: 0.42, thickness: 0.8, ior: 1.5, iridescence: 0.08, envMapIntensity: 1.5, bumpScale: 0.01, emissive: "#1a1030", emissiveIntensity: 0.12, sheen: 0, anisotropy: 0, numberStyle: "glow", pips: false, faceMode: "none", inclusion: true, pulse: 0.2, accent: "#8aa0ff", spark: "#c5d4ff", ambient: 0.35, attenuation: "#0a0612", attenuationDistance: 0.28, trail: "glow" },
  dragonhide: { roughness: 0.48, metalness: 0.06, clearcoat: 0.28, clearcoatRoughness: 0.4, transmission: 0, thickness: 0, ior: 1.4, iridescence: 0.05, envMapIntensity: 0.85, bumpScale: 0.045, emissive: "#0c2416", emissiveIntensity: 0.04, sheen: 0.55, anisotropy: 0, numberStyle: "ink", pips: false, faceMode: "none", inclusion: false, pulse: 0, accent: "#3d8f5c", spark: "#d8c07a", ambient: 0.12, attenuation: "#ffffff", attenuationDistance: 1, trail: "embers" },
  bloodstone: { roughness: 0.32, metalness: 0.18, clearcoat: 0.55, clearcoatRoughness: 0.25, transmission: 0, thickness: 0, ior: 1.5, iridescence: 0.1, envMapIntensity: 1.15, bumpScale: 0.02, emissive: "#2a0a10", emissiveIntensity: 0.08, sheen: 0, anisotropy: 0, numberStyle: "metal", pips: false, faceMode: "none", inclusion: false, pulse: 0.06, accent: "#ffb45a", spark: "#ffd27a", ambient: 0.22, attenuation: "#ffffff", attenuationDistance: 1, trail: "spark" },
  bone: { roughness: 0.62, metalness: 0.02, clearcoat: 0.08, clearcoatRoughness: 0.6, transmission: 0, thickness: 0, ior: 1.4, iridescence: 0, envMapIntensity: 0.55, bumpScale: 0.02, emissive: "#000000", emissiveIntensity: 0, sheen: 0.25, anisotropy: 0, numberStyle: "engrave", pips: true, faceMode: "none", inclusion: false, pulse: 0, accent: "#e6d3ae", spark: "#f3ead4", ambient: 0.08, attenuation: "#ffffff", attenuationDistance: 1, trail: "wisp" },
  leviathan: { roughness: 0.18, metalness: 0.22, clearcoat: 0.85, clearcoatRoughness: 0.12, transmission: 0, thickness: 0, ior: 1.45, iridescence: 0.9, envMapIntensity: 1.3, bumpScale: 0.02, emissive: "#06343a", emissiveIntensity: 0.06, sheen: 0.35, anisotropy: 0, numberStyle: "ink", pips: false, faceMode: "none", inclusion: false, pulse: 0.1, accent: "#7dfff0", spark: "#d9fff6", ambient: 0.4, attenuation: "#ffffff", attenuationDistance: 1, trail: "glow" },
  magma: { roughness: 0.55, metalness: 0.08, clearcoat: 0.2, clearcoatRoughness: 0.4, transmission: 0, thickness: 0, ior: 1.45, iridescence: 0, envMapIntensity: 0.8, bumpScale: 0.04, emissive: "#ff5a1a", emissiveIntensity: 0.7, sheen: 0, anisotropy: 0, numberStyle: "glow", pips: false, faceMode: "none", inclusion: false, pulse: 0.45, accent: "#ff6a2a", spark: "#ffb15a", ambient: 0.55, attenuation: "#ffffff", attenuationDistance: 1, trail: "embers" },
  starfall: { roughness: 0.28, metalness: 0.12, clearcoat: 0.7, clearcoatRoughness: 0.2, transmission: 0, thickness: 0, ior: 1.45, iridescence: 0.18, envMapIntensity: 1.15, bumpScale: 0.012, emissive: "#9ec4ff", emissiveIntensity: 0.55, sheen: 0, anisotropy: 0, numberStyle: "glow", pips: false, faceMode: "none", inclusion: false, pulse: 0.35, accent: "#8eb6ff", spark: "#e7f1ff", ambient: 0.75, attenuation: "#ffffff", attenuationDistance: 1, trail: "glow" },
  arcane: { roughness: 0.34, metalness: 0.2, clearcoat: 0.45, clearcoatRoughness: 0.25, transmission: 0, thickness: 0, ior: 1.45, iridescence: 0.12, envMapIntensity: 1.05, bumpScale: 0.018, emissive: "#f0d78c", emissiveIntensity: 0.55, sheen: 0, anisotropy: 0, numberStyle: "glow", pips: false, faceMode: "none", inclusion: false, pulse: 0.4, accent: "#d7b25a", spark: "#ffe7a8", ambient: 0.6, attenuation: "#ffffff", attenuationDistance: 1, trail: "charge" },
  void: { roughness: 0.08, metalness: 0.08, clearcoat: 0.9, clearcoatRoughness: 0.08, transmission: 0.72, thickness: 0.85, ior: 1.48, iridescence: 0.28, envMapIntensity: 1.25, bumpScale: 0.01, emissive: "#6a2ad4", emissiveIntensity: 0.35, sheen: 0, anisotropy: 0, numberStyle: "glow", pips: false, faceMode: "none", inclusion: true, pulse: 0.32, accent: "#b06bff", spark: "#e4c8ff", ambient: 0.8, attenuation: "#1a0a28", attenuationDistance: 0.4, trail: "wisp" },
  hero: { roughness: 0.18, metalness: 0.92, clearcoat: 0.65, clearcoatRoughness: 0.16, transmission: 0, thickness: 0, ior: 1.5, iridescence: 0.08, envMapIntensity: 1.55, bumpScale: 0.006, emissive: "#fff1c4", emissiveIntensity: 0.16, sheen: 0.15, anisotropy: 0.25, numberStyle: "metal", pips: false, faceMode: "none", inclusion: false, pulse: 0.22, accent: "#ffe7a0", spark: "#fff6d0", ambient: 0.55, attenuation: "#ffffff", attenuationDistance: 1, trail: "holy" },
  monster: { roughness: 0.62, metalness: 0.08, clearcoat: 0.18, clearcoatRoughness: 0.45, transmission: 0, thickness: 0, ior: 1.4, iridescence: 0, envMapIntensity: 0.75, bumpScale: 0.04, emissive: "#4a1020", emissiveIntensity: 0.1, sheen: 0.28, anisotropy: 0, numberStyle: "ink", pips: false, faceMode: "none", inclusion: false, pulse: 0.08, accent: "#ff6a4a", spark: "#ff8a68", ambient: 0.22, attenuation: "#ffffff", attenuationDistance: 1, trail: "embers" },
  wizard: { roughness: 0.38, metalness: 0.22, clearcoat: 0.5, clearcoatRoughness: 0.22, transmission: 0, thickness: 0, ior: 1.45, iridescence: 0.16, envMapIntensity: 1.15, bumpScale: 0.012, emissive: "#7eb6ff", emissiveIntensity: 0.42, sheen: 0, anisotropy: 0, numberStyle: "glow", pips: false, faceMode: "none", inclusion: false, pulse: 0.36, accent: "#9fd0ff", spark: "#c5e4ff", ambient: 0.7, attenuation: "#ffffff", attenuationDistance: 1, trail: "charge" },
  bard: { roughness: 0.48, metalness: 0.16, clearcoat: 0.28, clearcoatRoughness: 0.35, transmission: 0, thickness: 0, ior: 1.42, iridescence: 0.06, envMapIntensity: 0.95, bumpScale: 0.01, emissive: "#ffd27a", emissiveIntensity: 0.42, sheen: 0.55, anisotropy: 0, numberStyle: "metal", pips: false, faceMode: "none", inclusion: false, pulse: 0.16, accent: "#ffd27a", spark: "#ffd27a", ambient: 0.7, attenuation: "#ffffff", attenuationDistance: 1, trail: "notes" },
  necromancer: { roughness: 0.46, metalness: 0.14, clearcoat: 0.22, clearcoatRoughness: 0.4, transmission: 0, thickness: 0, ior: 1.45, iridescence: 0, envMapIntensity: 0.85, bumpScale: 0.02, emissive: "#7dff6a", emissiveIntensity: 0.38, sheen: 0, anisotropy: 0, numberStyle: "glow", pips: false, faceMode: "none", inclusion: false, pulse: 0.3, accent: "#9dff78", spark: "#b6ff9a", ambient: 0.48, attenuation: "#ffffff", attenuationDistance: 1, trail: "wisp" },
  goblin: { roughness: 0.48, metalness: 0.74, clearcoat: 0.2, clearcoatRoughness: 0.42, transmission: 0, thickness: 0, ior: 1.45, iridescence: 0, envMapIntensity: 1.05, bumpScale: 0.028, emissive: "#3d4320", emissiveIntensity: 0.06, sheen: 0, anisotropy: 0.22, numberStyle: "ink", pips: false, faceMode: "none", inclusion: false, pulse: 0, accent: "#d6e25a", spark: "#d6e25a", ambient: 0.16, attenuation: "#ffffff", attenuationDistance: 1, trail: "spark" },
  wyrm: { roughness: 0.36, metalness: 0.42, clearcoat: 0.48, clearcoatRoughness: 0.28, transmission: 0, thickness: 0, ior: 1.45, iridescence: 0.12, envMapIntensity: 1.2, bumpScale: 0.038, emissive: "#ff9a3a", emissiveIntensity: 0.28, sheen: 0.2, anisotropy: 0, numberStyle: "metal", pips: false, faceMode: "none", inclusion: false, pulse: 0.22, accent: "#ffb15a", spark: "#ffc27a", ambient: 0.4, attenuation: "#ffffff", attenuationDistance: 1, trail: "embers" },
  ghost: { roughness: 0.06, metalness: 0, clearcoat: 0.85, clearcoatRoughness: 0.08, transmission: 0.9, thickness: 0.55, ior: 1.2, iridescence: 0.35, envMapIntensity: 1.3, bumpScale: 0, emissive: "#e7fff8", emissiveIntensity: 0.32, sheen: 0.45, anisotropy: 0, numberStyle: "glow", pips: false, faceMode: "none", inclusion: false, pulse: 0.42, accent: "#d8fff6", spark: "#f4fffc", ambient: 0.85, attenuation: "#c8fff4", attenuationDistance: 0.8, trail: "wisp" },
  undead: { roughness: 0.72, metalness: 0.04, clearcoat: 0.06, clearcoatRoughness: 0.6, transmission: 0, thickness: 0, ior: 1.4, iridescence: 0, envMapIntensity: 0.5, bumpScale: 0.022, emissive: "#8fbf7a", emissiveIntensity: 0.14, sheen: 0.22, anisotropy: 0, numberStyle: "engrave", pips: false, faceMode: "none", inclusion: false, pulse: 0.1, accent: "#c8e6b0", spark: "#d5e8c4", ambient: 0.28, attenuation: "#ffffff", attenuationDistance: 1, trail: "wisp" },
  traveller: { roughness: 0.22, metalness: 0.94, clearcoat: 0.4, clearcoatRoughness: 0.22, transmission: 0, thickness: 0, ior: 1.5, iridescence: 0.05, envMapIntensity: 1.4, bumpScale: 0.01, emissive: "#39e7ff", emissiveIntensity: 0.34, sheen: 0, anisotropy: 0.55, numberStyle: "metal", pips: false, faceMode: "none", inclusion: false, pulse: 0.14, accent: "#7af6ff", spark: "#b8fbff", ambient: 0.45, attenuation: "#ffffff", attenuationDistance: 1, trail: "ion" },
  mythos: { roughness: 0.4, metalness: 0.1, clearcoat: 0.35, clearcoatRoughness: 0.3, transmission: 0, thickness: 0, ior: 1.45, iridescence: 0.42, envMapIntensity: 0.9, bumpScale: 0.02, emissive: "#c6ff4a", emissiveIntensity: 0.3, sheen: 0.15, anisotropy: 0, numberStyle: "glow", pips: false, faceMode: "none", inclusion: false, pulse: 0.26, accent: "#d8ff6a", spark: "#e4ff8a", ambient: 0.55, attenuation: "#ffffff", attenuationDistance: 1, trail: "wisp" },
};

const GLASS_COLORS = ["#d64558", "#f0c14a", "#3eaf62", "#3d78e0", "#8a4ad4", "#e07a32", "#2aabb8", "#e25b8c"];

export function themeProfile(theme: GildedTheme) {
  return PROFILES[theme];
}

const EXTRA_SPARKS: Partial<Record<GildedTheme, string[]>> = {
  rosewindow: GLASS_COLORS,
  dragonhide: ["#d8c07a", "#ff7a32"],
  magma: ["#ffb15a", "#ff4d16", "#ffd26f"],
  arcane: ["#ffe7a8", "#7ec8ff", "#f0d78c"],
  void: ["#e4c8ff", "#6a2ad4"],
  hero: ["#fff6d0", "#ffe08a", "#ffffff"],
  monster: ["#ff6a4a", "#6a1830"],
  wizard: ["#9fd0ff", "#f0d78c"],
  bard: ["#ffd27a", "#ff8fb8", "#fff6d8"],
  necromancer: ["#b6ff9a", "#3d6b32"],
  goblin: ["#d6e25a", "#8d9348"],
  wyrm: ["#ffb15a", "#ff6a2a", "#ffd27a"],
  ghost: ["#e8fff8", "#9ad7ff"],
  undead: ["#c8e6b0", "#8a9078"],
  traveller: ["#7af6ff", "#e8fbff"],
  mythos: ["#d8ff6a", "#6ecf8a", "#143028"],
};

export function themeSparkColors(theme: GildedTheme) {
  return EXTRA_SPARKS[theme] ?? [PROFILES[theme].spark];
}

export { clearGildedMaps, gildedMaps } from "./gildedPaint";
let gemMaterial: THREE.MeshPhysicalMaterial | null = null;
let gemGeo: THREE.SphereGeometry | null = null;
// The theme"s finish on a shell. maps: Kraken"s own textures for the themes it painted first.
export function applyGilded(material: THREE.MeshPhysicalMaterial, theme: GildedTheme, color: string, kraken?: { map?: THREE.Texture; bumpMap?: THREE.Texture }) {
  const profile = PROFILES[theme];
  material.color.set(profile.transmission > 0 || theme === "gilded" || theme === "reliquary" || theme === "rosewindow" ? color : "#ffffff");
  material.roughness = profile.roughness;
  material.metalness = profile.metalness;
  material.clearcoat = profile.clearcoat;
  material.clearcoatRoughness = profile.clearcoatRoughness;
  material.transmission = profile.transmission;
  material.thickness = profile.thickness;
  material.ior = profile.ior;
  material.iridescence = profile.iridescence;
  material.iridescenceIOR = 1.3;
  material.iridescenceThicknessRange = [120, 420];
  material.envMapIntensity = profile.envMapIntensity;
  material.emissive.set(profile.emissive);
  material.emissiveIntensity = profile.emissiveIntensity;
  material.sheen = profile.sheen;
  material.sheenColor.set(color);
  material.sheenRoughness = 0.45;
  material.anisotropy = profile.anisotropy;
  material.specularIntensity = profile.metalness > 0.5 ? 1 : 0.7;
  material.attenuationColor.set(profile.attenuation);
  material.attenuationDistance = profile.attenuationDistance;
  material.transparent = profile.transmission > 0;
  material.opacity = 1;
  if (theme === "reliquary") {
    material.color.set("#f4f7fb");
    material.bumpMap = scratchTexture();
    material.bumpScale = profile.bumpScale;
  } else if (theme === "rosewindow") {
    material.color.set("#f3e2b0");
  } else if (theme === "gilded") {
    const maps = kraken ?? gildedMaps(theme, color);
    material.map = maps.map ?? null;
    material.bumpMap = maps.bumpMap ?? null;
    material.bumpScale = profile.bumpScale;
    material.color.set("#ffffff");
  } else if (profile.transmission > 0 && theme !== "void") {
    // Kraken's table shows through a transparent layer, not the Gilded Die's dark
    // room: the glass takes more of its own colour so it is not lost.
    const clear = new THREE.Color(theme === "frost" ? "#f5fbff" : theme === "obsidian" ? "#10131c" : theme === "emerald" ? "#d9ffe8" : theme === "ghost" ? "#e7fff8" : "#f7fbff");
    material.color.copy(theme === "frost" || theme === "ghost" || theme === "obsidian" ? clear : new THREE.Color(color).lerp(clear, 0.35));
  } else if (theme !== "aether") {
    const maps = kraken ?? gildedMaps(theme, color);
    material.map = maps.map ?? null;
    material.bumpMap = maps.bumpMap ?? null;
    material.bumpScale = profile.bumpScale;
    material.emissiveMap = (maps as { emissiveMap?: THREE.Texture }).emissiveMap ?? null;
    if (!maps.map) material.color.set(color);
    else
    material.color.set("#ffffff");
  }
  return material;
}

const GLASS_PALETTE = GLASS_COLORS;

export function createInlayMaterial(theme: GildedTheme, color: string, faceIndex: number, economy = false) {
  const profile = PROFILES[theme];
  if (profile.faceMode === "none") return null;
  if (profile.faceMode === "enamel") {
    const primary = new THREE.Color(color);
    const palette = [primary.clone(), new THREE.Color("#141218"), primary.clone().offsetHSL(-0.02, 0.06, -0.12)];
    const material = new THREE.MeshPhysicalMaterial({
      color: palette[faceIndex % palette.length],
      roughness: 0.34,
      metalness: 0.08,
      clearcoat: economy ? 0.28 : 0.72,
      clearcoatRoughness: 0.22,
      envMapIntensity: economy ? 0.85 : 1.15,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });
    return material;
  }
  const glass = new THREE.Color(GLASS_PALETTE[faceIndex % GLASS_PALETTE.length]);
  return new THREE.MeshPhysicalMaterial({
    color: glass,
    roughness: 0.08,
    metalness: 0.04,
    clearcoat: economy ? 0.3 : 1,
    clearcoatRoughness: 0.08,
    iridescence: economy ? 0 : 0.65,
    iridescenceIOR: 1.25,
    iridescenceThicknessRange: [180, 520],
    emissive: glass.clone().multiplyScalar(0.35),
    emissiveIntensity: economy ? 0.12 : 0.28,
    envMapIntensity: economy ? 0.9 : 1.45,
    sheen: economy ? 0 : 0.25,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
}

export function inclusionMaterial(emissive: string, intensity: number) {
  return new THREE.MeshStandardMaterial({
    color: "#ffffff",
    vertexColors: true,
    roughness: 0.22,
    metalness: 0.06,
    emissive,
    emissiveIntensity: intensity,
    flatShading: true,
    envMapIntensity: 1.15,
  });
}

export function gemGeometry() {
  gemGeo ??= new THREE.SphereGeometry(0.034, 14, 10);
  gemGeo.userData.shared = true;
  return gemGeo;
}

export function getGemMaterial() {
  if (!gemMaterial) {
    gemMaterial = new THREE.MeshPhysicalMaterial({
      color: "#3d6dff",
      emissive: "#1d4bff",
      emissiveIntensity: 0.35,
      roughness: 0.06,
      metalness: 0.18,
      clearcoat: 1,
      clearcoatRoughness: 0.04,
      envMapIntensity: 1.8,
      iridescence: 0.35,
      ior: 1.7,
    });
    gemMaterial.userData.shared = true;
  }
  return gemMaterial;
}

function drawPips(ctx: CanvasRenderingContext2D, value: string, ink: string, large = false) {
  const layouts: Record<string, [number, number][]> = {
    "1": [[0, 0]],
    "2": [[-1, -1], [1, 1]],
    "3": [[-1, -1], [0, 0], [1, 1]],
    "4": [[-1, -1], [1, -1], [-1, 1], [1, 1]],
    "5": [[-1, -1], [1, -1], [0, 0], [-1, 1], [1, 1]],
    "6": [[-1, -1], [1, -1], [-1, 0], [1, 0], [-1, 1], [1, 1]],
  };
  const spacing = large ? 68 : 48;
  const radius = large ? 30 : 15;
  const spots = layouts[value] ?? layouts["1"];
  spots.forEach(([x, y]) => {
    const px = 128 + x * spacing;
    const py = 128 + y * spacing;
    ctx.fillStyle = "rgba(0,0,0,.45)";
    ctx.beginPath();
    ctx.arc(px + 3, py + 4, radius + 2, 0, Math.PI * 2);
    ctx.fill();
    const dot = ctx.createRadialGradient(px - radius * 0.28, py - radius * 0.32, radius * 0.15, px, py, radius);
    dot.addColorStop(0, "#ffffff");
    dot.addColorStop(0.45, ink);
    dot.addColorStop(1, "#1a100c");
    ctx.fillStyle = dot;
    ctx.beginPath();
    ctx.arc(px, py, radius, 0, Math.PI * 2);
    ctx.fill();
  });
}

function drawNumeral(ctx: CanvasRenderingContext2D, text: string, ink: string, style: NumberStyle) {
  // Fate's minus and plus as fat bars ("▬", "✚"), so a minus on its side never reads as "|".
  const fate = text === "−" || text === "+";
  const value = text === "−" ? "▬" : text === "+" ? "✚" : text;
  const size = fate ? 150 : value.length > 2 ? 92 : value.length > 1 ? 118 : 148;
  ctx.font = fate ? `900 ${size}px "Segoe UI Symbol", "DejaVu Sans", sans-serif` : `700 ${size}px Cinzel, Georgia`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.lineJoin = "round";
  if (style === "glow") {
    ctx.shadowColor = ink;
    ctx.shadowBlur = 28;
    ctx.fillStyle = ink;
    ctx.fillText(value, 128, 132);
    ctx.shadowBlur = 12;
    ctx.fillText(value, 128, 132);
    ctx.shadowBlur = 0;
    ctx.fillStyle = "#fffaf0";
    ctx.fillText(value, 128, 132);
  } else if (style === "engrave") {
    ctx.fillStyle = "rgba(255,244,220,.55)";
    ctx.fillText(value, 126, 129);
    ctx.fillStyle = "#24160f";
    ctx.fillText(value, 129, 134);
    ctx.strokeStyle = "rgba(0,0,0,.35)";
    ctx.lineWidth = 4;
    ctx.strokeText(value, 129, 134);
  } else if (style === "metal") {
    ctx.lineWidth = value.length > 1 ? 14 : 16;
    ctx.strokeStyle = "rgba(40,18,8,.8)";
    ctx.strokeText(value, 128, 134);
    const gradient = ctx.createLinearGradient(70, 70, 190, 200);
    gradient.addColorStop(0, "#fff8e8");
    gradient.addColorStop(0.45, ink);
    gradient.addColorStop(1, "#7a4a22");
    ctx.fillStyle = gradient;
    ctx.fillText(value, 128, 132);
  } else {
    ctx.lineWidth = value.length > 1 ? 12 : 14;
    ctx.strokeStyle = "rgba(0,0,0,.55)";
    ctx.strokeText(value, 128, 134);
    ctx.fillStyle = ink;
    ctx.fillText(value, 128, 130);
  }
  if ((value === "6" || value === "9") && style !== "glow") {
    ctx.fillStyle = style === "engrave" ? "#24160f" : ink;
    ctx.fillRect(86, 196, 84, 8);
  }
}

// A face"s number in the theme"s lettering (or a d6"s pips).
export function gildedNumber(value: string, ink: string, style: NumberStyle, largePips = false) {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 256;
  const ctx = canvas.getContext("2d")!;
  if (style === "pips" && value.length === 1 && value >= "1" && value <= "6") drawPips(ctx, value, ink, largePips);
  else drawNumeral(ctx, value, ink, style === "pips" ? "ink" : style);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = textureAnisotropy;
  return texture;
}

export function insetFaceGeometry(loop: THREE.Vector3[], normal: THREE.Vector3, center: THREE.Vector3, inset: number, lift: number) {
  const points = loop.map((vertex) => {
    const offset = vertex.clone().sub(center);
    offset.addScaledVector(normal, -offset.dot(normal));
    const length = offset.length();
    if (length < 1e-5) return center.clone().addScaledVector(normal, lift);
    offset.multiplyScalar(Math.max(length * 0.28, length - inset) / length);
    return center.clone().add(offset).addScaledVector(normal, lift);
  });
  const positions: number[] = [];
  for (let i = 1; i < points.length - 1; i++) positions.push(...points[0].toArray(), ...points[i].toArray(), ...points[i + 1].toArray());
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geometry.computeVertexNormals();
  return geometry;
}

export function jewelAnchor(kind: string, vertex: THREE.Vector3) {
  if (kind === "d6" || kind === "d100") {
    const box = vertex.clone();
    box.x = Math.sign(box.x) * Math.min(Math.abs(box.x), 0.4);
    box.y = Math.sign(box.y) * Math.min(Math.abs(box.y), 0.4);
    box.z = Math.sign(box.z) * Math.min(Math.abs(box.z), 0.4);
    return box;
  }
  return vertex.clone().multiplyScalar(0.98);
}
export function boundaryLoop(edges: { a: THREE.Vector3; b: THREE.Vector3 }[]) {
  if (!edges.length) return [];
  const neighbors = new Map<THREE.Vector3, THREE.Vector3[]>();
  const link = (a: THREE.Vector3, b: THREE.Vector3) => {
    const list = neighbors.get(a);
    if (list) list.push(b);
    else neighbors.set(a, [b]);
  };
  edges.forEach((edge) => { link(edge.a, edge.b); link(edge.b, edge.a); });
  const start = edges[0].a;
  const loop: THREE.Vector3[] = [start];
  let previous: THREE.Vector3 = start;
  let cursor: THREE.Vector3 | undefined = neighbors.get(start)?.[0];
  for (let guard = 0; guard < edges.length + 2; guard++) {
    if (!cursor || cursor === start) break;
    const point: THREE.Vector3 = cursor;
    loop.push(point);
    const next: THREE.Vector3 | undefined = neighbors.get(point)?.find((vertex) => vertex !== previous);
    previous = point;
    cursor = next;
  }
  return loop;
}

export function crystalGeometry(shape: { vertices: THREE.Vector3[]; faces: number[][] }, color: string) {
  const positions: number[] = [];
  const colors: number[] = [];
  const base = new THREE.Color(color);
  shape.faces.forEach((face, faceIndex) => {
    const verts = face.map((index) => shape.vertices[index]);
    const shade = base.clone().offsetHSL(((faceIndex % 7) - 3) * 0.015, 0.06, ((faceIndex * 13) % 10) / 26 - 0.2);
    const push = (vertex: THREE.Vector3) => {
      positions.push(vertex.x, vertex.y, vertex.z);
      colors.push(shade.r, shade.g, shade.b);
    };
    for (let i = 1; i < verts.length - 1; i++) {
      push(verts[0]);
      push(verts[i]);
      push(verts[i + 1]);
    }
  });
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
  geometry.computeVertexNormals();
  return geometry;
}
