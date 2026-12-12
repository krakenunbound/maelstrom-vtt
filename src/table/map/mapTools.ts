export function initials(name: string): string {
  const words = name.replace(/\(.*?\)/g, "").trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return "?";
  if (words.length === 1) return words[0].slice(0, 2).toUpperCase();
  return (words[0][0] + words[words.length - 1][0]).toUpperCase();
}

// Pointer capture fails for a pointer the browser no longer tracks; the drag still works without it.
export function capture(element: Element, pointerId: number) {
  try {
    element.setPointerCapture(pointerId);
  } catch {
    /* keep going */
  }
}

// A token's box on the map in pixels: its squares both ways, or its own width and height (a cart 2 x 1).
export const tokenBox = (token: { squares: number; w?: number; h?: number }, unit: number) => ({ w: (token.w ?? token.squares) * unit, h: (token.h ?? token.squares) * unit });

// The image window's own choices, kept on this screen (not the table's).
export function readFlag(key: string, fallback: boolean) {
  try {
    const value = window.localStorage.getItem(key);
    return value === null ? fallback : value === "1";
  } catch {
    return fallback;
  }
}
export function keepFlag(key: string, on: boolean) {
  try {
    window.localStorage.setItem(key, on ? "1" : "0");
  } catch {
    /* this visit only */
  }
}
