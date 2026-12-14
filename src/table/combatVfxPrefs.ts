// Per-device Combat Map VFX & Stage performance preferences with smart hardware
// auto-detection. Stored locally in localStorage so each player's choice sticks
// permanently across sessions and never gets overwritten once manually changed.

import { detectLightDevice } from "../dice/perf";
import { reducedMotion } from "../ui/accessibility";

export type CombatVfxCategory = "melee" | "ranged" | "spells" | "healing" | "misses" | "crits";
export const COMBAT_VFX_CATEGORIES: { id: CombatVfxCategory; label: string; hint: string }[] = [
  { id: "melee", label: "Melee strikes", hint: "Sword slash arcs, thrust streaks and blunt impacts on melee hits." },
  { id: "ranged", label: "Ranged projectiles", hint: "Flying arrows, crossbow bolts, thrown weapons and energy beams." },
  { id: "spells", label: "Spell blasts & beams", hint: "Fireball bursts, lightning arcs, frost cones and elemental impacts." },
  { id: "healing", label: "Healing & buffs", hint: "Rising light motes and warm aura pulses for healing and blessings." },
  { id: "misses", label: "Miss / parry sparks", hint: "Subtle metallic glancing sparks when an attack misses." },
  { id: "crits", label: "Critical hit flares", hint: "Extra golden shockwave burst on natural 20s and critical hits." },
];

export type TableCombatVfxOptions = {
  mode: "off" | "all" | "custom";
  intensity: "subtle" | "standard" | "cinematic";
  categories: Record<CombatVfxCategory, boolean>;
};

export const DEFAULT_TABLE_COMBAT_VFX: TableCombatVfxOptions = {
  mode: "off",
  intensity: "standard",
  categories: { melee: true, ranged: true, spells: true, healing: true, misses: true, crits: true },
};

export type LocalVfxMode = "auto" | "follow" | "custom" | "off";
export type LocalVfxQuality = "auto" | "full" | "light";
export type LocalStageFxMode = "auto" | "on" | "off";

export type LocalCombatVfxPrefs = {
  mode: LocalVfxMode;
  quality: LocalVfxQuality;
  categories: Record<CombatVfxCategory, boolean>;
  // True once the player manually changes any VFX switch: auto-detect will never overwrite their choice.
  manualOverride: boolean;
  // Stage / Theater of the Mind local hardware toggles (weather particles & slow Ken Burns pan).
  stageWeather: LocalStageFxMode;
  stageMotion: LocalStageFxMode;
  stageManualOverride: boolean;
};

const STORAGE_KEY = "kraken-combat-vfx-local";
const SESSION_SLOW_KEY = "kraken-combat-vfx-auto-slow";

const WEAK_GPU_RE = /\b(SwiftShader|llvmpipe|Software|Microsoft Basic|ANGLE \(Microsoft|VirtualBox|VMware|Parallels|PowerVR|Mali-4\d\d|Mali-T[678]\d\d|Adreno \(TM\) [345]\d\d|Intel\(R\) HD Graphics [23456]\d{2}\b|Intel\(R\) UHD Graphics 6[0123]0\b|Radeon R[2345]\b)\b/i;

function defaultPrefs(): LocalCombatVfxPrefs {
  return {
    mode: "auto",
    quality: "auto",
    categories: { melee: true, ranged: true, spells: true, healing: true, misses: true, crits: true },
    manualOverride: false,
    stageWeather: "auto",
    stageMotion: "auto",
    stageManualOverride: false,
  };
}

function readPrefs(): LocalCombatVfxPrefs {
  const def = defaultPrefs();
  try {
    const raw = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "null") as Partial<LocalCombatVfxPrefs> | null;
    if (!raw || typeof raw !== "object") return def;
    const cats = { ...def.categories };
    if (raw.categories && typeof raw.categories === "object") {
      for (const item of COMBAT_VFX_CATEGORIES) {
        if (typeof raw.categories[item.id] === "boolean") cats[item.id] = raw.categories[item.id];
      }
    }
    return {
      mode: raw.mode === "auto" || raw.mode === "follow" || raw.mode === "custom" || raw.mode === "off" ? raw.mode : def.mode,
      quality: raw.quality === "auto" || raw.quality === "full" || raw.quality === "light" ? raw.quality : def.quality,
      categories: cats,
      manualOverride: Boolean(raw.manualOverride),
      stageWeather: raw.stageWeather === "auto" || raw.stageWeather === "on" || raw.stageWeather === "off" ? raw.stageWeather : "auto",
      stageMotion: raw.stageMotion === "auto" || raw.stageMotion === "on" || raw.stageMotion === "off" ? raw.stageMotion : "auto",
      stageManualOverride: Boolean(raw.stageManualOverride),
    };
  } catch {
    return def;
  }
}

export type HardwareProfile = {
  tier: "capable" | "light" | "weak";
  reason: string;
  renderer: string;
};

function probeHardware(): HardwareProfile {
  const nav = typeof navigator !== "undefined" ? (navigator as Navigator & { deviceMemory?: number }) : null;
  const cores = nav?.hardwareConcurrency ?? 0;
  const mem = nav?.deviceMemory ?? 0;
  let renderer = "";
  try {
    if (typeof document !== "undefined") {
      const c = document.createElement("canvas");
      const gl = (c.getContext("webgl") || c.getContext("experimental-webgl")) as WebGLRenderingContext | null;
      if (gl) {
        const ext = gl.getExtension("WEBGL_debug_renderer_info");
        renderer = ext ? String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) ?? "") : "";
        gl.getExtension("WEBGL_lose_context")?.loseContext();
      }
      c.width = 0;
      c.height = 0;
    }
  } catch {
    // WebGL blocked or unavailable
  }

  if (renderer && WEAK_GPU_RE.test(renderer)) {
    return { tier: "weak", reason: `Software/low-power GPU detected (${renderer.slice(0, 48)})`, renderer };
  }
  if ((mem > 0 && mem <= 2) || (cores > 0 && cores <= 2)) {
    return { tier: "weak", reason: `Low-spec device (${cores || "?"} cores, ${mem || "?"} GB RAM)`, renderer };
  }
  if (detectLightDevice({ renderer })) {
    return { tier: "light", reason: "Mobile or power-saving device detected", renderer };
  }
  return { tier: "capable", reason: renderer ? `Capable GPU (${renderer.slice(0, 48)})` : "Capable desktop hardware", renderer };
}

function readSessionSlow(): boolean {
  try {
    return sessionStorage.getItem(SESSION_SLOW_KEY) === "1";
  } catch {
    return false;
  }
}

let state: LocalCombatVfxPrefs = readPrefs();
let hardware: HardwareProfile | null = null;
let runtimeSlow = readSessionSlow();
let consecutiveSlowFrames = 0;
const listeners = new Set<() => void>();

function getHardware(): HardwareProfile {
  if (!hardware) hardware = probeHardware();
  return hardware;
}

function notify() {
  listeners.forEach((fn) => fn());
}

function persist() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Ignore storage restrictions
  }
  notify();
}

export const combatVfxPrefs = {
  get(): LocalCombatVfxPrefs {
    return state;
  },
  hardware(): HardwareProfile {
    return getHardware();
  },
  isRuntimeSlow(): boolean {
    return runtimeSlow;
  },
  setMode(mode: LocalVfxMode) {
    state = { ...state, mode, manualOverride: mode !== "auto" };
    if (mode === "follow" || mode === "custom") {
      runtimeSlow = false;
      consecutiveSlowFrames = 0;
      try { sessionStorage.removeItem(SESSION_SLOW_KEY); } catch { /* ignore */ }
    }
    persist();
  },
  setQuality(quality: LocalVfxQuality) {
    state = { ...state, quality, manualOverride: state.manualOverride || quality !== "auto" };
    persist();
  },
  setCategory(category: CombatVfxCategory, enabled: boolean) {
    state = {
      ...state,
      mode: "custom",
      manualOverride: true,
      categories: { ...state.categories, [category]: enabled },
    };
    persist();
  },
  setStageWeather(stageWeather: LocalStageFxMode) {
    state = { ...state, stageWeather, stageManualOverride: state.stageManualOverride || stageWeather !== "auto" };
    persist();
  },
  setStageMotion(stageMotion: LocalStageFxMode) {
    state = { ...state, stageMotion, stageManualOverride: state.stageManualOverride || stageMotion !== "auto" };
    persist();
  },
  resetAuto() {
    runtimeSlow = false;
    consecutiveSlowFrames = 0;
    try { sessionStorage.removeItem(SESSION_SLOW_KEY); } catch { /* ignore */ }
    state = { ...defaultPrefs() };
    persist();
  },
  // Live frame-time watchdog during VFX playback: if 6+ consecutive frames exceed 48ms (~20 FPS),
  // auto-throttle ONLY when in "auto" mode without a manual override.
  reportFrameMs(ms: number) {
    if (state.manualOverride || state.mode !== "auto" || runtimeSlow) return;
    if (ms > 48) {
      consecutiveSlowFrames += 1;
      if (consecutiveSlowFrames >= 6) {
        runtimeSlow = true;
        try { sessionStorage.setItem(SESSION_SLOW_KEY, "1"); } catch { /* ignore */ }
        notify();
      }
    } else {
      consecutiveSlowFrames = 0;
    }
  },
  effectiveQuality(): "full" | "light" {
    if (state.quality === "full") return "full";
    if (state.quality === "light") return "light";
    const hw = getHardware();
    return hw.tier !== "capable" || runtimeSlow ? "light" : "full";
  },
  // True if Combat Map VFX should play a given category on this screen.
  // When `ignoreTableOff` is true (local test preview), skips the DM's table master switch.
  shouldPlay(tableOpts: Partial<TableCombatVfxOptions> | undefined, category: CombatVfxCategory, ignoreTableOff = false): boolean {
    const table = { ...DEFAULT_TABLE_COMBAT_VFX, ...(tableOpts ?? {}), categories: { ...DEFAULT_TABLE_COMBAT_VFX.categories, ...(tableOpts?.categories ?? {}) } };
    if (!ignoreTableOff) {
      if (table.mode === "off") return false;
      if (table.mode === "custom" && table.categories[category] === false) return false;
    }
    if (state.mode === "off") return false;
    if (state.mode === "custom") return state.categories[category] !== false;
    if (state.mode === "follow") return true;
    // mode === "auto": respect reduced motion, weak hardware, and runtime FPS watchdog.
    if (reducedMotion()) return false;
    const hw = getHardware();
    if (hw.tier === "weak" || runtimeSlow) return false;
    return true;
  },
  // Stage weather & motion auto-decisions (also respect manual overrides & reduced motion).
  stageWeatherEnabled(): boolean {
    if (state.stageWeather === "on") return true;
    if (state.stageWeather === "off") return false;
    if (reducedMotion()) return false;
    const hw = getHardware();
    return hw.tier !== "weak" && !runtimeSlow;
  },
  stageMotionEnabled(): boolean {
    if (state.stageMotion === "on") return true;
    if (state.stageMotion === "off") return false;
    if (reducedMotion()) return false;
    const hw = getHardware();
    return hw.tier !== "weak" && !runtimeSlow;
  },
  statusSummary(tableOpts?: Partial<TableCombatVfxOptions>): { active: boolean; text: string } {
    const tableMode = tableOpts?.mode ?? "off";
    const hw = getHardware();
    if (state.mode === "off") return { active: false, text: "Off on this device (your choice is saved)." };
    if (tableMode === "off") return { active: false, text: "Off at the table (GM has Combat Map VFX disabled)." };
    if (state.mode === "follow") return { active: true, text: `Active — following table settings (${this.effectiveQuality()} quality, manual override saved).` };
    if (state.mode === "custom") return { active: true, text: `Active — using your custom categories (${this.effectiveQuality()} quality, saved).` };
    if (reducedMotion()) return { active: false, text: "Auto-paused because Reduce Motion is enabled." };
    if (runtimeSlow) return { active: false, text: "Auto-paused after low frame rate on this device. Choose 'Follow table' to override." };
    if (hw.tier === "weak") return { active: false, text: `Auto-paused: ${hw.reason}. Choose 'Follow table' to override.` };
    if (hw.tier === "light") return { active: true, text: `Auto-tuned to Light quality: ${hw.reason}.` };
    return { active: true, text: `Auto: Full quality (${hw.reason}).` };
  },
  subscribe(fn: () => void) {
    listeners.add(fn);
    return () => {
      listeners.delete(fn);
    };
  },
};

// Local client-side event bus so Settings "Test locally" buttons can fire VFX
// directly on the open MapView without touching anyone else's screen.
export type CombatVfxPoint = { x: number; y: number; tokenId?: string; size?: number };
export type CombatVfxArea = { shape: "circle" | "cone" | "line" | "square"; x: number; y: number; size: number; width?: number; angle: number; spread?: number };
export type CombatVfxEvent = {
  id: string;
  sceneId: string;
  category: CombatVfxCategory;
  style: string;
  intensity: "subtle" | "standard" | "cinematic";
  crit?: boolean;
  miss?: boolean;
  label?: string;
  from?: CombatVfxPoint | null;
  to?: CombatVfxPoint[];
  area?: CombatVfxArea | null;
  waitDice?: boolean;
  localTest?: boolean;
  at: number;
};

const testListeners = new Set<(kind: string) => void>();
export const combatVfxTestBus = {
  fire(kind: string) {
    testListeners.forEach((fn) => fn(kind));
  },
  subscribe(fn: (kind: string) => void) {
    testListeners.add(fn);
    return () => {
      testListeners.delete(fn);
    };
  },
};
