import { type SceneFrame } from "../../foundry/geometry";
import type { Camera } from "./mapTypes";

// Where each scene was being looked at (this screen): the map put into a window of
// its own, or back, or drawn again, shows just what it showed, never framed anew.
export const views = new Map<string, { camera: Camera; framed: string }>();

// A map opened afresh (not moved to another window) is framed anew: fitted and centred.
export function forgetView(sceneId: string) {
  views.delete(sceneId);
}

// A spot to open a map on (a book's link to a lair: FG's x, y from the picture's centre, y down; r its spread),
// taken by the map view the next time it frames that scene, at once when it is showing it already.
export const focusWanted = new Map<string, { x: number; y: number; r: number }>();
export const focusListeners = new Set<() => void>();
export function focusView(sceneId: string, at: { x: number; y: number; r: number }) {
  focusWanted.set(sceneId, at);
  views.delete(sceneId);
  for (const listener of focusListeners) listener();
}

const MIN_SCALE = 0.02;
const MAX_SCALE = 8;

// A player opens the map at a zoom where a square is this many screen pixels.
export const PLAYER_SQUARE_PX = 64;

export function fitCamera(viewWidth: number, viewHeight: number, frame: SceneFrame, mapWidth: number, mapHeight: number): Camera {
  const scale = Math.min(viewWidth / mapWidth, viewHeight / mapHeight) * 0.96;
  const centerX = frame.padX + mapWidth / 2;
  const centerY = frame.padY + mapHeight / 2;
  return { scale, x: viewWidth / 2 - centerX * scale, y: viewHeight / 2 - centerY * scale };
}

export function clampScale(scale: number): number {
  return Math.min(MAX_SCALE, Math.max(MIN_SCALE, scale));
}

// The GM's view pulls already followed (one per pull, whichever map window shows it).
export const pullsSeen = { last: 0 };

// Release all cached scene cameras and focus targets when leaving a table / switching campaigns.
export function resetAllViews() {
  views.clear();
  focusWanted.clear();
  pullsSeen.last = 0;
}
