// The whole screen's size (FG's /scaleui), kept in this browser.
// Kept standalone so src/main.tsx can restore UI scale on startup without pulling chatCommands,
// soundEngine, or diceStore into the initial entry chunk.
const DEFAULT_UI_SCALE = 0.9;

function applyUiScale(value: number) {
  if (window.kraken?.setUiScale) {
    document.documentElement.style.removeProperty("zoom");
    document.documentElement.style.setProperty("--ui-scale", "1");
    window.kraken.setUiScale(value);
  } else if (value === 1) {
    document.documentElement.style.removeProperty("zoom");
    document.documentElement.style.setProperty("--ui-scale", "1");
  } else {
    document.documentElement.style.setProperty("zoom", String(value));
    document.documentElement.style.setProperty("--ui-scale", String(value));
  }
  window.dispatchEvent(new Event("kraken:ui-scale"));
}

export function getUiScale() {
  try {
    const saved = Number(window.localStorage.getItem("kraken-ui-scale"));
    return saved >= 0.5 && saved <= 2 ? saved : DEFAULT_UI_SCALE;
  } catch {
    return DEFAULT_UI_SCALE;
  }
}

export function setUiScale(value: number) {
  applyUiScale(value);
  try {
    window.localStorage.setItem("kraken-ui-scale", String(value));
  } catch {
    /* only this screen forgets */
  }
}

export function restoreUiScale() {
  applyUiScale(getUiScale());
}
