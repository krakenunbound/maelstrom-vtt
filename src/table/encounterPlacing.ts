// FG's encounter placement, reached from the encounter's window and drawn on the map: the GM clicks a square for
// each of its creatures in turn (the next one's name in a banner over the map); each click puts that creature's
// hidden token there, snapped to the grid, and the encounter keeps the spot for this map. Escape or right-click stops.
import { useSyncExternalStore } from "react";

export type PlacingStep = { row: string; name: string };
export type Placing = {
  encounter: string;
  steps: PlacingStep[];
  at: number;
  // One click: the step's row and the map point (the host snaps it); first: the row's first spot this time
  // (its spots on this map replaced, not added to).
  place: (step: PlacingStep, x: number, y: number, first: boolean) => Promise<unknown>;
  error?: string;
};

let current: Placing | null = null;
let pending = false;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((listener) => listener());

export const encounterPlacing = {
  start(next: Omit<Placing, "at">) {
    current = next.steps.length ? { ...next, at: 0 } : null;
    emit();
  },
  stop() {
    current = null;
    emit();
  },
  async click(x: number, y: number) {
    const now = current;
    // One click at a time: a double-click does not place the same creature twice.
    if (!now || pending) return;
    pending = true;
    const step = now.steps[now.at];
    const first = now.steps.findIndex((item) => item.row === step.row) === now.at;
    try {
      await now.place(step, x, y, first);
      if (current !== now) return;
      current = now.at + 1 < now.steps.length ? { ...now, at: now.at + 1, error: undefined } : null;
    } catch (error) {
      if (current !== now) return;
      current = { ...now, error: error instanceof Error ? error.message : "Could not place it there." };
    } finally {
      pending = false;
    }
    emit();
  },
  get: () => current,
};

export function usePlacing() {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => current,
  );
}

// How many spots a row wants: its count, or the most its dice make (1d4+1: 5), at most 20.
export function spotsWanted(count: unknown) {
  const value = String(count ?? "1").replace(/\s+/g, "");
  if (/^\d+$/.test(value)) return Math.max(1, Math.min(20, Number(value)));
  const dice = /^(\d*)d(\d+)([+-]\d+)?$/i.exec(value);
  if (dice) return Math.max(1, Math.min(20, (Number(dice[1]) || 1) * Number(dice[2]) + Number(dice[3] ?? 0)));
  return 1;
}
