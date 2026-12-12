export function pointInPoly(x: number, y: number, poly: number[]): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 2; i < poly.length; j = i, i += 2) {
    const xi = poly[i];
    const yi = poly[i + 1];
    const xj = poly[j];
    const yj = poly[j + 1];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

export function rayClipDist(ox: number, oy: number, angle: number, maxDist: number, clip?: number[]): number {
  if (!clip || clip.length < 6) return maxDist;
  const rx = Math.cos(angle);
  const ry = Math.sin(angle);
  let best = maxDist;
  for (let i = 0, j = clip.length - 2; i < clip.length; j = i, i += 2) {
    const cx = clip[j];
    const cy = clip[j + 1];
    const sx = clip[i] - cx;
    const sy = clip[i + 1] - cy;
    const denom = rx * sy - ry * sx;
    if (Math.abs(denom) < 1e-8) continue;
    const qx = cx - ox;
    const qy = cy - oy;
    const t = (qx * sy - qy * sx) / denom;
    const u = (qx * ry - qy * rx) / denom;
    if (t >= 0 && t < best && u >= -1e-4 && u <= 1 + 1e-4) best = t;
  }
  return best;
}
