import * as THREE from "three";

// Build a curved tapered crescent ribbon BufferGeometry (angle 0..sweep) for melee blade slashes.
export function buildSlashGeometry(radius: number, innerRatio: number, sweepRad: number, segments = 36): THREE.BufferGeometry {
  const positions = new Float32Array((segments + 1) * 2 * 3);
  const uvs = new Float32Array((segments + 1) * 2 * 2);
  const indices: number[] = [];
  for (let i = 0; i <= segments; i++) {
    const u = i / segments;
    const a = (u - 0.5) * sweepRad;
    const taper = Math.sin(u * Math.PI);
    const rOut = radius * (0.9 + 0.16 * taper);
    const rIn = radius * (innerRatio + (1 - innerRatio) * (1 - taper) * 0.72);
    const cos = Math.cos(a);
    const sin = Math.sin(a);
    const v = i * 2;
    positions[v * 3] = cos * rIn;
    positions[v * 3 + 1] = sin * rIn;
    positions[v * 3 + 2] = 0;
    positions[(v + 1) * 3] = cos * rOut;
    positions[(v + 1) * 3 + 1] = sin * rOut;
    positions[(v + 1) * 3 + 2] = 0;
    uvs[v * 2] = u;
    uvs[v * 2 + 1] = 0;
    uvs[(v + 1) * 2] = u;
    uvs[(v + 1) * 2 + 1] = 1;
    if (i < segments) {
      indices.push(v, v + 1, v + 2, v + 1, v + 3, v + 2);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  geo.setAttribute("uv", new THREE.BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  return geo;
}

// Build a variable-width ribbon BufferGeometry along a polyline (for lightning bolts, laser beams & projectile trails).
export function buildRibbonGeometry(points: { x: number; y: number }[], width: number, taperEnd = true): THREE.BufferGeometry {
  const n = points.length;
  const positions = new Float32Array(n * 2 * 3);
  const uvs = new Float32Array(n * 2 * 2);
  const indices: number[] = [];
  for (let i = 0; i < n; i++) {
    const prev = points[Math.max(0, i - 1)];
    const next = points[Math.min(n - 1, i + 1)];
    const dx = next.x - prev.x;
    const dy = next.y - prev.y;
    const len = Math.hypot(dx, dy) || 1;
    const nx = -dy / len;
    const ny = dx / len;
    const u = i / Math.max(1, n - 1);
    const w = width * (taperEnd ? 0.35 + 0.65 * Math.sin(u * Math.PI) : 1) * 0.5;
    const v = i * 2;
    positions[v * 3] = points[i].x - nx * w;
    positions[v * 3 + 1] = points[i].y - ny * w;
    positions[v * 3 + 2] = 0;
    positions[(v + 1) * 3] = points[i].x + nx * w;
    positions[(v + 1) * 3 + 1] = points[i].y + ny * w;
    positions[(v + 1) * 3 + 2] = 0;
    uvs[v * 2] = u;
    uvs[v * 2 + 1] = 0;
    uvs[(v + 1) * 2] = u;
    uvs[(v + 1) * 2 + 1] = 1;
    if (i < n - 1) {
      indices.push(v, v + 1, v + 2, v + 1, v + 3, v + 2);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  geo.setAttribute("uv", new THREE.BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  return geo;
}

// Generate a fractal jagged lightning polyline between two world points.
export function makeLightningPath(x1: number, y1: number, x2: number, y2: number, jitter: number, segments = 14): { x: number; y: number }[] {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const dist = Math.hypot(dx, dy) || 1;
  const nx = -dy / dist;
  const ny = dx / dist;
  const pts: { x: number; y: number }[] = [{ x: x1, y: y1 }];
  for (let i = 1; i < segments; i++) {
    const t = i / segments;
    const env = Math.sin(t * Math.PI);
    const off = (Math.random() - 0.5) * 2 * jitter * env;
    pts.push({ x: x1 + dx * t + nx * off, y: y1 + dy * t + ny * off });
  }
  pts.push({ x: x2, y: y2 });
  return pts;
}
