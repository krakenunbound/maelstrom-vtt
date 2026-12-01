// Per-device 3D dice performance mode.
// Stored locally in localStorage (never synced over the table) so an older iPad
// or low-power tablet automatically gets smooth 3D dice without sacrificing any
// shadows, reflections, or physics polish on capable desktop machines.

export type DiceQuality = "auto" | "full" | "light";
export type EffectiveDiceQuality = "full" | "light";

export type DeviceHints = {
  userAgent?: string;
  maxTouchPoints?: number;
  hardwareConcurrency?: number;
  deviceMemory?: number;
  renderer?: string;
  isElectron?: boolean;
};

const STORAGE_KEY = "kraken-dice-quality";
const SESSION_SLOW_KEY = "kraken-dice-auto-light";

const MOBILE_UA_RE = /\b(iPad|iPhone|iPod|Android|Mobile|Tablet|Silk)\b/i;
const SLOW_GPU_RE = /\b(SwiftShader|llvmpipe|Software|Microsoft Basic|PowerVR|Mali-4\d\d|Mali-T[678]\d\d|Adreno \(TM\) [345]\d\d|Apple A(?:7|8|9|10|11|12)\b|Intel\(R\) HD Graphics [2345]\d{2}\b)\b/i;

export function detectLightDevice(hints?: DeviceHints): boolean {
  const nav = typeof navigator !== "undefined" ? (navigator as Navigator & { deviceMemory?: number }) : null;
  const ua = hints?.userAgent ?? nav?.userAgent ?? "";
  const touchPoints = hints?.maxTouchPoints ?? nav?.maxTouchPoints ?? 0;
  const cores = hints?.hardwareConcurrency ?? nav?.hardwareConcurrency ?? 0;
  const memory = hints?.deviceMemory ?? nav?.deviceMemory ?? 0;
  const renderer = hints?.renderer ?? "";
  const isElectron = hints?.isElectron ?? (typeof window !== "undefined" && Boolean((window as unknown as { kraken?: unknown }).kraken));

  if (renderer && SLOW_GPU_RE.test(renderer)) return true;

  // Desktop Electron stays on full quality unless a software/weak GPU or the runtime watchdog triggers.
  if (isElectron) return false;

  // iPadOS Safari reports "Macintosh" in UA with maxTouchPoints > 1.
  const isIpadOS = touchPoints > 1 && /Macintosh/i.test(ua);
  if (isIpadOS || MOBILE_UA_RE.test(ua)) return true;

  if (touchPoints > 0 && ((cores > 0 && cores <= 4) || (memory > 0 && memory <= 4))) return true;
  if (memory > 0 && memory <= 2) return true;

  return false;
}

function readMode(): DiceQuality {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw === "auto" || raw === "full" || raw === "light") return raw;
  } catch {
    // Private browsing or non-browser test environment.
  }
  return "auto";
}

function readSessionSlow(): boolean {
  try {
    return sessionStorage.getItem(SESSION_SLOW_KEY) === "1";
  } catch {
    return false;
  }
}

let currentMode: DiceQuality = readMode();
let detectedLight: boolean = detectLightDevice();
let runtimeSlow: boolean = readSessionSlow();
const listeners = new Set<() => void>();

function notify() {
  listeners.forEach((fn) => fn());
}

export const dicePerf = {
  mode(): DiceQuality {
    return currentMode;
  },
  effective(): EffectiveDiceQuality {
    if (currentMode === "full") return "full";
    if (currentMode === "light") return "light";
    return detectedLight || runtimeSlow ? "light" : "full";
  },
  setMode(next: DiceQuality) {
    if (next === currentMode) return;
    currentMode = next;
    if (next === "full") {
      runtimeSlow = false;
      try {
        sessionStorage.removeItem(SESSION_SLOW_KEY);
      } catch {
        // Ignore storage restrictions.
      }
    }
    try {
      localStorage.setItem(STORAGE_KEY, next);
    } catch {
      // Ignore storage restrictions.
    }
    notify();
  },
  inspectRenderer(gl: WebGLRenderingContext | WebGL2RenderingContext | null) {
    if (!gl || detectedLight) return;
    try {
      const ext = gl.getExtension("WEBGL_debug_renderer_info");
      const renderer = ext ? String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) ?? "") : "";
      if (renderer && detectLightDevice({ renderer })) {
        detectedLight = true;
        if (currentMode === "auto") notify();
      }
    } catch {
      // Extension unavailable or blocked.
    }
  },
  reportSlow() {
    if (currentMode !== "auto" || runtimeSlow) return;
    runtimeSlow = true;
    try {
      sessionStorage.setItem(SESSION_SLOW_KEY, "1");
    } catch {
      // Ignore storage restrictions.
    }
    notify();
  },
  subscribe(listener: () => void) {
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  },
};
