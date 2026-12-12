import { Vector3, type Quaternion } from "three";
import type { Body } from "cannon-es";
import { model, type ShapeKind } from "./models";

export type Area = { left: number; top: number; right: number; bottom: number };
export const RAIL_BOUNCE = 0.66;
export const FELT_BOUNCE = 0.34;

// Cannon resolves normal face and edge contacts, including spin. A very fast
// impact can put the entire centre across a rail in one solver step. Reflect
// that overshoot immediately, preserving travel along the rail at a corner.
export function catchEscapedDie(body: Body, area: Area) {
  const p = body.position;
  const v = body.velocity;
  // A later throw can get squeezed under a die whose flight was already
  // recorded. The earlier die is kinematic, so it cannot yield to the impact.
  if (p.y < 0) {
    p.y = Math.max(0.5, -p.y * FELT_BOUNCE);
    if (v.y < 0) v.y *= -FELT_BOUNCE;
    body.aabbNeedsUpdate = true;
  }
  if (p.x < area.left || p.x > area.right) {
    const side = p.x < area.left ? 1 : -1;
    const edge = side === 1 ? area.left : area.right;
    p.x = edge + side * Math.min((area.right - area.left) / 2, Math.max(0.5, Math.abs(p.x - edge) * RAIL_BOUNCE));
    if (v.x * side < 0) v.x *= -RAIL_BOUNCE;
    body.aabbNeedsUpdate = true;
  }
  if (p.z < area.top || p.z > area.bottom) {
    const side = p.z < area.top ? 1 : -1;
    const edge = side === 1 ? area.top : area.bottom;
    p.z = edge + side * Math.min((area.bottom - area.top) / 2, Math.max(0.5, Math.abs(p.z - edge) * RAIL_BOUNCE));
    if (v.z * side < 0) v.z *= -RAIL_BOUNCE;
    body.aabbNeedsUpdate = true;
  }
}

// A top-down perspective camera sees a smaller rectangle above the felt.
// Project the recorded centre onto that rectangle so the apparent bounce
// stays in sync with the physics. Only near an edge do we need to test the
// corners of the spinning die against the four sloping planes of the view.
const corner = new Vector3();
export function fitDieToView(
  position: Vector3, rotation: Quaternion, kind: ShapeKind,
  width: number, depth: number, eye: number,
) {
  const w = width / 2, h = depth / 2;
  // A collision in a crowded throw can launch a die right over the camera.
  // Compress only the high part of the arc, smoothly, leaving normal hops alone.
  const rise = eye / 4;
  if (position.y > rise) position.y = rise * (2 - rise / position.y);
  const zoom = 1 - position.y / eye;
  const x = (position.x - w) * zoom;
  const z = (position.z - h) * zoom;
  const across = w * zoom, down = h * zoom;
  position.x = w + x;
  position.z = h + z;
  // All current meshes fit within one world unit of the centre.
  if (across - Math.abs(x) > 1 + w / eye && down - Math.abs(z) > 1 + h / eye) return;

  let left = -Infinity, right = Infinity, top = -Infinity, bottom = Infinity;
  for (const vertex of model(kind).shape.vertices) {
    corner.copy(vertex).applyQuaternion(rotation);
    const scale = zoom - corner.y / eye;
    left = Math.max(left, -w * scale - corner.x);
    right = Math.min(right, w * scale - corner.x);
    top = Math.max(top, -h * scale - corner.z);
    bottom = Math.min(bottom, h * scale - corner.z);
  }
  position.x = w + Math.max(left, Math.min(right, x));
  position.z = h + Math.max(top, Math.min(bottom, z));
}

// Recorded positions and the kinematic bodies for later throws share these
// frames. Keep them aligned when the window or the roll size changes.
export function resizeThrow(frames: Float32Array, scaleX: number, scaleZ: number) {
  for (let at = 0; at < frames.length; at += 7) {
    frames[at] *= scaleX;
    frames[at + 2] *= scaleZ;
  }
}
