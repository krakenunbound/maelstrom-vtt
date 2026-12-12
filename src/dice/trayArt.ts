import * as THREE from "three";
import { disposeStudio, studioScene } from "./gilded";
import { D66_SIDES, D66_TRAY_FACES, FATE_FACES, FATE_SIDES, SIX_SIDED, rolling, type DiceLook } from "./diceStore";
import { buildDie, model, type ShapeKind } from "./models";
import { dicePacks } from "./dicePacks";
import { dicePerf } from "./perf";

// The dice in the chat's tray and Dice picker: real 3D dice in each look, lit and turned to show
// their highest number. Stock looks use snapshots from this same renderer. Custom dice
// render progressively on one shared, auto-disposing offscreen WebGL context.

const SIZE_FULL = 128;
const SIZE_LIGHT = 96;
const STUDIO_IDLE_MS = 5000;
// Render strictly one thumbnail at a time with a breather between dice (like old-school
// progressive image loading) so the live 3D DicePreview and browser UI stay silky smooth.
const SLICE_GAP_FULL_MS = 45;
const SLICE_GAP_LIGHT_MS = 85;

const KINDS: Record<number, { kind: ShapeKind; face: string }> = {
  3: { kind: "d6", face: "3" },
  4: { kind: "d4", face: "4" },
  6: { kind: "d6", face: "6" },
  8: { kind: "d8", face: "8" },
  10: { kind: "d10", face: "0" },
  12: { kind: "d12", face: "12" },
  20: { kind: "d20", face: "20" },
  [D66_SIDES]: { kind: "d6", face: "66" },
  100: { kind: "d100tens", face: "00" },
  // A Fate die: a d6 of plus, minus and blank, its plus up.
  [FATE_SIDES]: { kind: "d6", face: "+" },
};
const TRAY_SIDES = Object.keys(KINDS).map(Number);

const MAX_CACHE = 512;
const cache = new Map<string, string>();
let lastPackVersion = dicePacks.version();
dicePacks.subscribe(() => {
  const version = dicePacks.version();
  if (version !== lastPackVersion) {
    lastPackVersion = version;
    cache.clear();
  }
});

function canonicalLook(look: DiceLook): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const k of Object.keys(look).sort()) {
    const v = (look as Record<string, unknown>)[k];
    if (v === undefined) continue;
    if (v && typeof v === "object" && !Array.isArray(v)) {
      const nested: Record<string, unknown> = {};
      for (const nk of Object.keys(v as Record<string, unknown>).sort()) {
        const nv = (v as Record<string, unknown>)[nk];
        if (nv !== undefined) nested[nk] = nv;
      }
      out[k] = nested;
    } else {
      out[k] = v;
    }
  }
  return out;
}
export function keyOf(look: DiceLook, sides: number): string {
  return `${sides}|${JSON.stringify(canonicalLook({ ...look, pips: Boolean(look.pips) }))}`;
}
// Load only the active quality, once per page. No WebGL context or procedural
// textures are needed for the default tray or any of the built-in picker tiles.
type Quality = "light" | "full";
const sheets: Partial<Record<Quality, Record<string, string>>> = {};
const loading: Partial<Record<Quality, Promise<void>>> = {};
function loadStock() {
  const quality = dicePerf.effective();
  return loading[quality] ??= (quality === "light" ? import("./thumbnails/light.json") : import("./thumbnails/full.json"))
    .then((module) => { sheets[quality] = module.default; })
    .catch(() => { /* A missing chunk falls back to the regular renderer. */ });
}

function getCache(key: string): string | undefined {
  const stock = sheets[dicePerf.effective()]?.[key];
  if (stock) return stock;
  const value = cache.get(key);
  if (value !== undefined) {
    // True LRU: promote hit to most-recently-used so active entries are never evicted mid-batch.
    cache.delete(key);
    cache.set(key, value);
  }
  return value;
}
function putCache(key: string, value: string) {
  if (cache.has(key)) cache.delete(key);
  cache.set(key, value);
  while (cache.size > MAX_CACHE) {
    const oldest = cache.keys().next().value;
    if (oldest !== undefined) cache.delete(oldest);
    else break;
  }
}

// Encoding is asynchronous. The browser falls back to PNG if WebP is unavailable.
function snapshot(canvas: HTMLCanvasElement, quality: number): Promise<string> {
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (!blob) return reject(new Error("Dice snapshot failed."));
      const reader = new FileReader();
      reader.onerror = () => reject(reader.error);
      reader.onload = () => resolve(String(reader.result));
      reader.readAsDataURL(blob);
    }, "image/webp", quality);
  });
}

type Studio = {
  light: boolean;
  canvas: HTMLCanvasElement;
  renderer: THREE.WebGLRenderer;
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  pmrem: THREE.PMREMGenerator | null;
  envTarget: THREE.WebGLRenderTarget | null;
  toCamera: THREE.Vector3;
  tilt: THREE.Quaternion;
};

let sharedStudio: Studio | null = null;
let studioDisposeTimer: number | null = null;
let foregroundActive = 0;

function disposeSharedStudio() {
  if (studioDisposeTimer !== null) {
    window.clearTimeout(studioDisposeTimer);
    studioDisposeTimer = null;
  }
  const s = sharedStudio;
  if (!s) return;
  sharedStudio = null;
  try {
    s.envTarget?.dispose();
    s.pmrem?.dispose();
    s.renderer.dispose();
    s.renderer.forceContextLoss();
  } catch {
    // Ignore WebGL cleanup errors on already-lost contexts.
  }
}

function scheduleStudioDispose() {
  if (studioDisposeTimer !== null) window.clearTimeout(studioDisposeTimer);
  studioDisposeTimer = window.setTimeout(() => {
    studioDisposeTimer = null;
    if (foregroundActive === 0) disposeSharedStudio();
  }, STUDIO_IDLE_MS);
}

function createStudio(light: boolean): Studio {
  const size = light ? SIZE_LIGHT : SIZE_FULL;
  const canvas = document.createElement("canvas");
  const renderer = new THREE.WebGLRenderer({
    canvas,
    alpha: true,
    antialias: !light,
    preserveDrawingBuffer: true,
    powerPreference: light ? "default" : "high-performance",
  });
  if (!light && dicePerf.mode() === "auto") {
    dicePerf.inspectRenderer(renderer.getContext());
    if (dicePerf.effective() === "light") {
      renderer.dispose();
      renderer.forceContextLoss();
      return createStudio(true);
    }
  }
  renderer.setPixelRatio(1);
  renderer.setSize(size, size, false);
  renderer.setClearColor(0x000000, 0);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = light ? 1.15 : 1.1;
  // Cut multi-pass glass refraction cost by 4x (full) / 16x (light) on small 96-128px thumbnails.
  if ("transmissionResolutionScale" in renderer) {
    (renderer as THREE.WebGLRenderer & { transmissionResolutionScale: number }).transmissionResolutionScale = light ? 0.25 : 0.5;
  }
  const scene = new THREE.Scene();
  let pmrem: THREE.PMREMGenerator | null = null;
  let envTarget: THREE.WebGLRenderTarget | null = null;
  if (!light) {
    pmrem = new THREE.PMREMGenerator(renderer);
    const studio = studioScene();
    envTarget = pmrem.fromScene(studio, 0.04);
    disposeStudio(studio);
    scene.environment = envTarget.texture;
    scene.environmentIntensity = 1.2;
    scene.add(new THREE.HemisphereLight("#f7e8cf", "#1a1d22", 1.3));
  } else {
    scene.add(new THREE.HemisphereLight("#fff3dc", "#2a2f3a", 1.8));
    const rim = new THREE.DirectionalLight("#c9dcff", 1.1);
    rim.position.set(3, -1, -2);
    scene.add(rim);
  }
  const key = new THREE.DirectionalLight("#fff1d6", light ? 2.6 : 2.4);
  key.position.set(-2, 3, 4);
  scene.add(key);
  const camera = new THREE.PerspectiveCamera(26, 1, 0.1, 50);
  camera.position.set(0, 0, 5);
  camera.lookAt(0, 0, 0);
  return {
    light,
    canvas,
    renderer,
    scene,
    camera,
    pmrem,
    envTarget,
    toCamera: new THREE.Vector3(0, 0, 1),
    tilt: new THREE.Quaternion().setFromEuler(new THREE.Euler(-0.38, 0.42, 0.08)),
  };
}

function ensureStudio(): Studio {
  const wantLight = dicePerf.effective() === "light";
  if (sharedStudio && sharedStudio.light !== wantLight) {
    disposeSharedStudio();
  }
  if (!sharedStudio) {
    sharedStudio = createStudio(wantLight);
  }
  scheduleStudioDispose();
  return sharedStudio;
}

async function renderOne(studio: Studio, look: DiceLook, sides: number, key: string): Promise<string> {
  const version = dicePacks.version();
  const { kind, face } = KINDS[sides] ?? KINDS[20];
  const { shape, faces } = model(kind);
  const values =
    sides === FATE_SIDES
      ? FATE_FACES
      : sides === D66_SIDES
        ? D66_TRAY_FACES
        : SIX_SIDED[sides] ?? shape.values;
  const die = buildDie(kind, look, values);
  const index = Math.max(0, values.indexOf(face));
  const facing = new THREE.Quaternion().setFromUnitVectors(faces[index % faces.length].normal.clone().normalize(), studio.toCamera);
  die.quaternion.copy(studio.tilt).multiply(facing);
  const shell = (die.children[0] as THREE.Mesh).geometry;
  shell.computeBoundingSphere();
  die.scale.setScalar((kind === "d6" ? 1.12 : sides === 4 ? 1.08 : 1.18) / Math.max(0.2, shell.boundingSphere?.radius ?? 1));
  studio.scene.add(die);
  // A cold shader compile can outlive the idle timeout on an older laptop.
  if (studioDisposeTimer !== null) window.clearTimeout(studioDisposeTimer);
  studioDisposeTimer = null;
  // Keep the Auto watchdog on the live path, excluding procedural texture creation.
  const gpuStart = performance.now();
  let dataUrl: string;
  try {
    if (studio.renderer.extensions.has("KHR_parallel_shader_compile")) {
      await studio.renderer.compileAsync(studio.scene, studio.camera);
    }
    studio.renderer.render(studio.scene, studio.camera);
    dataUrl = await snapshot(studio.canvas, studio.light ? 0.82 : 0.9);
    if (!document.hidden) dicePerf.reportRenderCost(performance.now() - gpuStart);
  } finally {
    studio.scene.remove(die);
    scheduleStudioDispose();
  }
  const neededIds = [
    ...(look.theme === "picture" ? [look.texture, look.glowTexture] : []),
    ...(look.emblem && look.emblem.includes("/") ? [look.emblem] : []),
  ].filter((id): id is string => Boolean(id));
  if (version === dicePacks.version() && neededIds.every((id) => Boolean(dicePacks.loaded(id)))) putCache(key, dataUrl);
  return dataUrl;
}

function nextSlice(gapMs: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve) => {
    if (signal?.aborted) return resolve();
    let timer: number | null = null;
    let raf: number | null = null;
    const done = () => {
      if (timer !== null) {
        window.clearTimeout(timer);
        timer = null;
      }
      if (raf !== null && typeof cancelAnimationFrame === "function") {
        cancelAnimationFrame(raf);
        raf = null;
      }
      signal?.removeEventListener("abort", done);
      resolve();
    };
    signal?.addEventListener("abort", done, { once: true });
    if (typeof document !== "undefined" && document.hidden) {
      timer = window.setTimeout(done, Math.max(64, gapMs));
    } else if (gapMs > 0) {
      timer = window.setTimeout(() => {
        timer = null;
        if (typeof requestAnimationFrame === "function") {
          raf = requestAnimationFrame(() => {
            raf = null;
            done();
          });
        } else {
          done();
        }
      }, gapMs);
    } else if (typeof requestAnimationFrame === "function") {
      raf = requestAnimationFrame(() => {
        raf = null;
        done();
      });
    } else {
      timer = window.setTimeout(done, 16);
    }
  });
}

function waitIdle(delayMs: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve) => {
    if (signal?.aborted) return resolve();
    let timer: number | null = null;
    let idleId: number | null = null;
    const done = () => {
      if (timer !== null) {
        window.clearTimeout(timer);
        timer = null;
      }
      if (idleId !== null && typeof cancelIdleCallback === "function") {
        cancelIdleCallback(idleId);
        idleId = null;
      }
      signal?.removeEventListener("abort", done);
      resolve();
    };
    signal?.addEventListener("abort", done, { once: true });
    timer = window.setTimeout(() => {
      timer = null;
      if (typeof requestIdleCallback === "function") {
        idleId = requestIdleCallback(() => {
          idleId = null;
          done();
        }, { timeout: 600 });
      } else {
        done();
      }
    }, delayMs);
  });
}

// Serialize WebGL studio access so concurrent calls (Chat tray + Dice window + idle warmer)
// never compete or create duplicate WebGL contexts, while yielding every frame.
let workChain: Promise<void> = Promise.resolve();
function runSerialized<T>(fn: () => Promise<T>): Promise<T> {
  const next = workChain.then(fn, fn);
  workChain = next.then(() => undefined, () => undefined);
  return next;
}

export type RenderTrayOptions = {
  signal?: AbortSignal;
  onProgress?: (pictures: Record<number, string>) => void;
};

export type RenderSetsOptions = {
  signal?: AbortSignal;
  onProgress?: (pictures: string[]) => void;
  priorityIndices?: number[];
};

// Instant synchronous cache peek (no WebGL work) so UI opens with zero flicker when pre-warmed.
export function peekTray(look: DiceLook): Record<number, string> {
  const out: Record<number, string> = {};
  for (const sides of TRAY_SIDES) {
    const hit = getCache(keyOf(look, sides));
    if (hit) out[sides] = hit;
  }
  return out;
}

export function peekSets(looks: DiceLook[]): string[] {
  return looks.map((look) => getCache(keyOf(look, 20)) ?? "");
}

// The tray's dice in this look, rendered progressively across frames (never blocking the main thread).
export async function renderTray(look: DiceLook, opts?: RenderTrayOptions): Promise<Record<number, string>> {
  const signal = opts?.signal;
  await loadStock();
  const out = peekTray(look);
  if (Object.keys(out).length && !signal?.aborted) opts?.onProgress?.({ ...out });
  const missing = TRAY_SIDES.filter((sides) => !out[sides]);
  if (missing.length === 0 || signal?.aborted) return out;
  foregroundActive += 1;
  try {
    await dicePacks.preload([look]);
    if (signal?.aborted) return out;
    await runSerialized(async () => {
      for (let i = 0; i < missing.length && !signal?.aborted; i++) {
        const studio = ensureStudio();
        const sides = missing[i];
        const key = keyOf(look, sides);
        const hit = getCache(key);
        out[sides] = hit ?? await renderOne(studio, look, sides, key);
        opts?.onProgress?.({ ...out });
        if (i + 1 < missing.length && !signal?.aborted) await nextSlice(studio.light ? 36 : 20, signal);
      }
    });
  } finally {
    foregroundActive = Math.max(0, foregroundActive - 1);
    scheduleStudioDispose();
  }
  return out;
}

// A d20 of each look for the Dice picker: renders priority (visible) sets first, preloads pack
// textures in small chunks, yields every frame within a strict time budget, and streams results.
export async function renderSets(looks: DiceLook[], opts?: RenderSetsOptions): Promise<string[]> {
  const signal = opts?.signal;
  await loadStock();
  const out = peekSets(looks);
  if (out.some(Boolean) && !signal?.aborted) opts?.onProgress?.([...out]);
  // Build deduplicated ordered work queue: priority indices first, then remaining sets in order.
  const orderedIndices: number[] = [];
  const seenIndex = new Set<number>();
  for (const idx of opts?.priorityIndices ?? []) {
    if (idx >= 0 && idx < looks.length && !seenIndex.has(idx)) {
      seenIndex.add(idx);
      orderedIndices.push(idx);
    }
  }
  for (let idx = 0; idx < looks.length; idx++) {
    if (!seenIndex.has(idx)) orderedIndices.push(idx);
  }
  const missingByKey = new Map<string, { look: DiceLook; key: string; indices: number[] }>();
  for (const idx of orderedIndices) {
    if (out[idx]) continue;
    const look = looks[idx];
    const key = keyOf(look, 20);
    const existing = missingByKey.get(key);
    if (existing) existing.indices.push(idx);
    else missingByKey.set(key, { look, key, indices: [idx] });
  }
  const queue = [...missingByKey.values()];
  if (queue.length === 0 || signal?.aborted) return out;

  foregroundActive += 1;
  try {
    for (let cursor = 0; cursor < queue.length && !signal?.aborted; cursor++) {
      const job = queue[cursor];
      // Preload textures for just this one die before drawing it.
      await dicePacks.preload([job.look]);
      if (signal?.aborted) break;

      let gapMs = SLICE_GAP_FULL_MS;
      await runSerialized(async () => {
        if (signal?.aborted) return;
        const studio = ensureStudio();
        gapMs = studio.light ? SLICE_GAP_LIGHT_MS : SLICE_GAP_FULL_MS;
        const hit = getCache(job.key);
        const url = hit ?? await renderOne(studio, job.look, 20, job.key);
        for (const idx of job.indices) out[idx] = url;
        opts?.onProgress?.([...out]);
      });
      if (cursor + 1 < queue.length && !signal?.aborted) await nextSlice(gapMs, signal);
    }
  } finally {
    foregroundActive = Math.max(0, foregroundActive - 1);
    scheduleStudioDispose();
  }
  return out;
}

// Gentle, strictly throttled background pre-warmer: runs after the table settles, renders 1 die
// per idle tick, pauses automatically whenever dice are rolling, the tab is hidden, or a foreground
// render is active, and caps itself on Light devices so laptops/tablets never feel sluggish.
export function warmDiceArt(looks: DiceLook[], opts?: { initialDelayMs?: number }): () => void {
  const controller = new AbortController();
  const { signal } = controller;
  const delay = opts?.initialDelayMs ?? 4500;
  void (async () => {
    await loadStock();
    if (signal.aborted || looks.every((look) => getCache(keyOf(look, 20)))) return;
    await waitIdle(delay, signal);
    const seenKeys = new Set<string>();
    let warmed = 0;
    for (const look of looks) {
      if (signal.aborted) return;
      const light = dicePerf.effective() === "light";
      // On Light devices, only warm the first 18 core sets in the background (rest render on demand).
      if (light && warmed >= 18) return;
      const key = keyOf(look, 20);
      if (seenKeys.has(key) || getCache(key)) continue;
      seenKeys.add(key);

      // Pause quietly while hidden, rolling dice, or when the user has the Dice picker open.
      while (!signal.aborted && ((typeof document !== "undefined" && document.hidden) || rolling.busy() || foregroundActive > 0)) {
        await waitIdle(600, signal);
      }
      if (signal.aborted) return;

      try {
        await dicePacks.preload([look]);
        if (signal.aborted) return;
        await runSerialized(async () => {
          if (signal.aborted || document.hidden || foregroundActive > 0 || rolling.busy()) return;
          if (getCache(key)) return;
          const studio = ensureStudio();
          await renderOne(studio, look, 20, key);
        });
        warmed += 1;
      } catch {
        // Never disrupt table play if a background thumbnail fails.
      }
      await waitIdle(dicePerf.effective() === "light" ? 260 : 110, signal);
    }
  })();
  return () => controller.abort();
}
