// Outdoor time-of-day lighting and automatic window/door sunlight spill parameters.
// Shared between the host lighting engine (electron/mapState.cjs) and the UI (SceneSettings.tsx).

function lerp(a, b, t) {
  return a + (b - a) * Math.min(1, Math.max(0, t));
}

function hexToRgb(hex) {
  const m = /^#?([0-9a-f]{6})$/i.exec(String(hex || ""));
  if (!m) return [255, 255, 255];
  const n = parseInt(m[1], 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function rgbToHex(r, g, b) {
  const clamp = (v) => Math.round(Math.min(255, Math.max(0, v))).toString(16).padStart(2, "0");
  return `#${clamp(r)}${clamp(g)}${clamp(b)}`;
}

function lerpHex(a, b, t) {
  const [ar, ag, ab] = hexToRgb(a);
  const [br, bg, bb] = hexToRgb(b);
  return rgbToHex(lerp(ar, br, t), lerp(ag, bg, t), lerp(ab, bb, t));
}

// Smooth 24-hour outdoor lighting curve from the campaign's Game Calendar clock.
// Keyframes: [hourFloat, darkness, tintHex, sunHex]
const CLOCK_STOPS = [
  [0.0, 0.85, "#4b6496", "#9ab8ea"],
  [5.0, 0.85, "#4b6496", "#9ab8ea"],
  [6.5, 0.25, "#f4a86e", "#ffbe82"],
  [8.5, 0.0, "#fff8e8", "#fff0cf"],
  [12.0, 0.0, "#ffffff", "#fff6e0"],
  [16.5, 0.0, "#fff9ec", "#fff2d4"],
  [18.5, 0.35, "#e28d54", "#ffb06e"],
  [20.5, 0.82, "#51699b", "#9ab8ea"],
  [22.0, 0.85, "#4b6496", "#9ab8ea"],
  [24.0, 0.85, "#4b6496", "#9ab8ea"],
];

export function clockPhase(hour) {
  const h = ((Number(hour) || 0) % 24 + 24) % 24;
  if (h < 5 || h >= 21) return "Night";
  if (h < 6.5) return "Dawn";
  if (h < 9.5) return "Morning";
  if (h < 17) return "Day";
  if (h < 19.5) return "Dusk";
  return "Twilight";
}

export function clockLighting(hour, minute = 0) {
  const h = (((Number(hour) || 0) + (Number(minute) || 0) / 60) % 24 + 24) % 24;
  let prev = CLOCK_STOPS[0];
  let next = CLOCK_STOPS[CLOCK_STOPS.length - 1];
  for (let i = 0; i < CLOCK_STOPS.length - 1; i++) {
    if (h >= CLOCK_STOPS[i][0] && h <= CLOCK_STOPS[i + 1][0]) {
      prev = CLOCK_STOPS[i];
      next = CLOCK_STOPS[i + 1];
      break;
    }
  }
  const span = Math.max(0.001, next[0] - prev[0]);
  const t = (h - prev[0]) / span;
  const darkness = Math.round(lerp(prev[1], next[1], t) * 100) / 100;
  const tint = lerpHex(prev[2], next[2], t);
  const sunColor = lerpHex(prev[3], next[3], t);
  return { darkness, tint, sunColor, phase: clockPhase(h) };
}

// How strongly outdoor light spills inward through exterior windows & open exterior doors.
// bounceFactor/bounceCut drive realistic indirect daylight bouncing around sunlit rooms (stopped by walls & closed doors);
// shutterCut lets a faint playable amount of daytime light leak around closed shutters.
export function outdoorSunSpec(outdoorDarkness, sunColor = null) {
  const d = Math.min(1, Math.max(0, Number(outdoorDarkness) || 0));
  if (d >= 0.94) return null;
  if (d < 0.2) {
    return {
      brightFactor: 0.6,
      dimFactor: 1.0,
      bounceFactor: 1.55,
      bounceCut: 0.84,
      shutterCut: 0.52,
      color: sunColor || "#fff4d8",
    };
  }
  if (d < 0.55) {
    const t = (d - 0.2) / 0.35;
    return {
      brightFactor: lerp(0.6, 0.25, t),
      dimFactor: lerp(1.0, 0.72, t),
      bounceFactor: lerp(1.55, 1.05, t),
      bounceCut: lerp(0.84, 0.42, t),
      shutterCut: lerp(0.52, 0.26, t),
      color: sunColor || lerpHex("#fff4d8", "#ffb874", t),
    };
  }
  // Night / moonlight: soft cool moonlight shafts through windows & open doors, no daytime room bounce
  const t = (d - 0.55) / 0.39;
  return {
    brightFactor: 0,
    dimFactor: lerp(0.55, 0.28, t),
    bounceFactor: 0,
    bounceCut: 0,
    shutterCut: 0,
    color: sunColor || "#9ab8ea",
  };
}
