import { gridOrigin, hexCorners, hexOf } from "../../../shared/map/geometry.mjs";
import type { EditWall, TableMap } from "../../session/useSession";
import type { MapScene, Camera, Point } from "./mapTypes";
import type { useMapEditorState } from "./useMapEditorState";
import type { useMapGrid } from "./useMapGrid";

// The map editor's Select and Box tools: what is picked, by kind.
type PickKind = "walls" | "lights" | "regions" | "labels" | "fx";
export type Picks = Record<PickKind, string[]>;
export const NO_PICKS: Picks = { walls: [], lights: [], regions: [], labels: [], fx: [] };
export const pickCount = (picks: Picks) => picks.walls.length + picks.lights.length + picks.regions.length + picks.labels.length + picks.fx.length;
export function togglePick(picks: Picks, kind: PickKind, ids: string[], remove: boolean): Picks {
  const list = remove ? picks[kind].filter((id) => !ids.includes(id)) : [...new Set([...picks[kind], ...ids])];
  return { ...picks, [kind]: list };
}
export function mergePicks(a: Picks, b: Picks): Picks {
  return { walls: [...new Set([...a.walls, ...b.walls])], lights: [...new Set([...a.lights, ...b.lights])], regions: [...new Set([...a.regions, ...b.regions])], labels: [...new Set([...a.labels, ...b.labels])], fx: [...new Set([...a.fx, ...b.fx])] };
}
function insidePolygon(point: { x: number; y: number }, points: number[]): boolean {
  let inside = false;
  for (let i = 0, j = points.length - 2; i < points.length - 1; j = i, i += 2) {
    const [xi, yi, xj, yj] = [points[i], points[i + 1], points[j], points[j + 1]];
    if (yi > point.y !== yj > point.y && point.x < ((xj - xi) * (point.y - yi)) / (yj - yi || 1e-9) + xi) inside = !inside;
  }
  return inside;
}
function polygonArea(points: number[]): number {
  let sum = 0;
  for (let i = 0, j = points.length - 2; i < points.length - 1; j = i, i += 2) sum += points[j] * points[i + 1] - points[i] * points[j + 1];
  return Math.abs(sum / 2);
}
function nearPolyline(point: { x: number; y: number }, points: number[], reach: number): boolean {
  for (let i = 0; i + 1 < points.length; i += 2) {
    const [x1, y1] = [points[i], points[i + 1]];
    const [x2, y2] = i + 3 < points.length ? [points[i + 2], points[i + 3]] : [x1, y1];
    const dx = x2 - x1;
    const dy = y2 - y1;
    const t = Math.max(0, Math.min(1, ((point.x - x1) * dx + (point.y - y1) * dy) / (dx * dx + dy * dy || 1)));
    if (Math.hypot(point.x - (x1 + t * dx), point.y - (y1 + t * dy)) <= reach) return true;
  }
  return false;
}

export function createMapSelection(scene: MapScene, map: TableMap, gm: boolean, camera: Camera, editor: ReturnType<typeof useMapEditorState>, grid: ReturnType<typeof useMapGrid>) {
  const { editorOpen, editTab, editTool, gridSnap, picks, pickDrag, pickBox, pointSnap } = editor;
  const { size, sizeY, kindOfGrid } = grid;
  // Wall points snap to the grid's corners (hex corners on a hex grid) and to
  // existing wall ends (FG's Grid Snap and Point Snap); Shift draws free.
  function snapPoint(point: Point, snapping: boolean, leaveOut: string[] = []): Point {
    const round = (value: number) => Math.round(value * 10) / 10;
    if (snapping && pointSnap) {
      const reach = 10 / camera.scale;
      let best: Point | null = null;
      let bestDistance = reach;
      for (const wall of map.walls ?? []) {
        if (leaveOut.includes(wall.id)) continue;
        for (const end of [
          { x: wall.x1, y: wall.y1 },
          { x: wall.x2, y: wall.y2 },
        ]) {
          const distance = Math.hypot(end.x - point.x, end.y - point.y);
          if (distance < bestDistance) {
            best = end;
            bestDistance = distance;
          }
        }
      }
      if (best) return best;
    }
    if (snapping && gridSnap) {
      if (kindOfGrid === "square") {
        const origin = gridOrigin(scene);
        const half = size / 2;
        const halfY = sizeY / 2;
        // Corners and the middle of each side (Foundry's half-square snap).
        return { x: round(Math.round((point.x - origin.x) / half) * half + origin.x), y: round(Math.round((point.y - origin.y) / halfY) * halfY + origin.y) };
      }
      if (kindOfGrid === "hexrow" || kindOfGrid === "hexcol") {
        const { q, r } = hexOf(scene, point.x, point.y);
        const corners = hexCorners(scene, q, r);
        let best = { x: point.x, y: point.y };
        let bestDistance = Infinity;
        for (let i = 0; i < 12; i += 2) {
          const distance = Math.hypot(corners[i] - point.x, corners[i + 1] - point.y);
          if (distance < bestDistance) {
            best = { x: round(corners[i]), y: round(corners[i + 1]) };
            bestDistance = distance;
          }
        }
        return best;
      }
    }
    return { x: round(point.x), y: round(point.y) };
  }
  // Where a drag puts the walls: a corner snaps (to other walls' ends, or the
  // grid when it is on); walls moved keep their shape, their first end snapped.
  function movedWalls(drag: { mode: "walls" | "corner"; ids: string[]; start: Point; at: Point; snap?: boolean }) {
    const allowSnap = drag.snap !== false;
    if (drag.mode === "corner") {
      const leaveOut = (map.walls ?? []).filter((wall) => (Math.abs(wall.x1 - drag.start.x) < 0.6 && Math.abs(wall.y1 - drag.start.y) < 0.6) || (Math.abs(wall.x2 - drag.start.x) < 0.6 && Math.abs(wall.y2 - drag.start.y) < 0.6)).map((wall) => wall.id);
      const to = snapPoint(drag.at, allowSnap, leaveOut);
      return { dx: to.x - drag.start.x, dy: to.y - drag.start.y, to };
    }
    const first = (map.walls ?? []).find((wall) => drag.ids.includes(wall.id));
    let dx = drag.at.x - drag.start.x;
    let dy = drag.at.y - drag.start.y;
    if (first && allowSnap) {
      const landed = snapPoint({ x: first.x1 + dx, y: first.y1 + dy }, true, drag.ids);
      dx = landed.x - first.x1;
      dy = landed.y - first.y1;
    }
    return { dx: Math.round(dx * 10) / 10, dy: Math.round(dy * 10) / 10, to: drag.at };
  }
  // Exact segment-vs-AABB intersection so dragging a marquee box selects every wall inside or crossing the box.
  function wallHitsBox(wall: EditWall, left: number, top: number, right: number, bottom: number): boolean {
    const inside = (x: number, y: number) => x >= left && x <= right && y >= top && y <= bottom;
    if (inside(wall.x1, wall.y1) || inside(wall.x2, wall.y2)) return true;
    const dx = wall.x2 - wall.x1;
    const dy = wall.y2 - wall.y1;
    let t0 = 0;
    let t1 = 1;
    for (const [p, q] of [
      [-dx, wall.x1 - left],
      [dx, right - wall.x1],
      [-dy, wall.y1 - top],
      [dy, bottom - wall.y1],
    ]) {
      if (p === 0) {
        if (q < 0) return false;
      } else {
        const r = q / p;
        if (p < 0) {
          if (r > t1) return false;
          if (r > t0) t0 = r;
        } else {
          if (r < t0) return false;
          if (r < t1) t1 = r;
        }
      }
    }
    return t0 <= t1;
  }
  // A door drawn as a box or shape is one door (FG's): its sides share a group.
  function doorGroupFor(kind: string): { group?: string } {
    return kind === "door" || kind === "secret" ? { group: `door-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}` } : {};
  }
  // A door's sides go together: picking one picks the whole door.
  // --- the Select and Box tools -------------------------------------------------
  const picking = Boolean(gm && editorOpen && (editTool === "pick" || editTool === "marquee"));
  // What is under a point. The open tab's own kind comes first (a trap on the Regions tab even with a
  // pin or a wall inside it; a light on Lights; a wall on Walls; a pin or text on Text); then small
  // things (a light, a pin or text, a wall); then the smallest region or effect area that holds it
  // (so a trap inside a courtyard is picked, not the courtyard).
  function itemAt(point: Point): { kind: PickKind; id: string } | null {
    const reach = 12 / camera.scale;
    const finders: Record<"lights" | "labels" | "walls" | "areas", () => { kind: PickKind; id: string } | null> = {
      lights: () => {
        let best: { kind: PickKind; id: string } | null = null;
        let bestDistance = reach;
        for (const light of map.sceneLights ?? []) {
          const distance = Math.hypot(light.x - point.x, light.y - point.y);
          if (distance < bestDistance) [best, bestDistance] = [{ kind: "lights", id: light.id }, distance];
        }
        return best;
      },
      labels: () => {
        const label = (map.labels ?? []).find((item) => Math.hypot(item.x - point.x, item.y - point.y) < Math.max(size * item.size * 0.6, reach));
        return label ? { kind: "labels", id: label.id } : null;
      },
      walls: () => {
        const wall = wallAt(point);
        return wall ? { kind: "walls", id: wall } : null;
      },
      areas: () => areaAt(point, reach),
    };
    const first = ({ regions: "areas", fx: "areas", lights: "lights", walls: "walls", text: "labels" } as Record<string, keyof typeof finders>)[editTab];
    const order: (keyof typeof finders)[] = [...(first ? [first] : []), ...(["lights", "labels", "walls", "areas"] as const).filter((kind) => kind !== first)];
    for (const kind of order) {
      const found = finders[kind]();
      if (found) return found;
    }
    return null;
  }
  // The smallest region, else the smallest effect area, holding a point (effects first on the FX tab).
  function areaAt(point: Point, reach: number): { kind: PickKind; id: string } | null {
    let region: { id: string; area: number } | null = null;
    for (const item of map.regions ?? []) {
      if (!insidePolygon(point, item.points)) continue;
      const area = polygonArea(item.points);
      if (!region || area < region.area) region = { id: item.id, area };
    }
    let effect: { id: string; area: number } | null = null;
    for (const layer of map.fx ?? []) {
      const polygon = (layer.mask?.polygons ?? []).find((points) => insidePolygon(point, points));
      const area = polygon ? polygonArea(polygon) : (layer.mask?.strokes ?? []).some((stroke) => nearPolyline(point, stroke.points, stroke.width / 2 + reach)) ? Infinity : null;
      if (area !== null && (!effect || area < effect.area)) effect = { id: layer.id, area };
    }
    const regionHit = region ? { kind: "regions" as const, id: region.id } : null;
    const effectHit = effect ? { kind: "fx" as const, id: effect.id } : null;
    return editTab === "fx" ? effectHit ?? regionHit : regionHit ?? effectHit;
  }
  // A box picks every wall it touches, and lights, pins, text and areas wholly inside it.
  function picksInBox(left: number, top: number, right: number, bottom: number): Picks {
    const inside = (x: number, y: number) => x >= left && x <= right && y >= top && y <= bottom;
    const allInside = (points: number[]) => points.length >= 2 && points.every((value, index) => (index % 2 === 0 ? value >= left && value <= right : value >= top && value <= bottom));
    return {
      walls: withDoorSides((map.walls ?? []).filter((wall) => wallHitsBox(wall, left, top, right, bottom)).map((wall) => wall.id)),
      lights: (map.sceneLights ?? []).filter((light) => inside(light.x, light.y)).map((light) => light.id),
      regions: (map.regions ?? []).filter((region) => allInside(region.points)).map((region) => region.id),
      labels: (map.labels ?? []).filter((label) => inside(label.x, label.y)).map((label) => label.id),
      fx: (map.fx ?? [])
        .filter((layer) => (layer.mask?.polygons?.length || layer.mask?.strokes?.length) && (layer.mask.polygons ?? []).every(allInside) && (layer.mask.strokes ?? []).every((stroke) => allInside(stroke.points)))
        .map((layer) => layer.id),
    };
  }
  // The picked things as they are, or where the drag is taking them: orange outlines and rings.
  function pickOverlay() {
    const dx = pickDrag?.moved ? pickDrag.at.x - pickDrag.start.x : 0;
    const dy = pickDrag?.moved ? pickDrag.at.y - pickDrag.start.y : 0;
    const shift = (points: number[]) => points.map((value, index) => (index % 2 === 0 ? value + dx : value + dy)).join(" ");
    const stroke = 3 / camera.scale;
    const ring = 14 / camera.scale;
    const color = "#ff9f1a";
    return (
      <g className="pick-overlay" data-picked={pickCount(picks)}>
        {(map.walls ?? [])
          .filter((wall) => picks.walls.includes(wall.id))
          .map((wall) => (
            <line key={`pw-${wall.id}`} x1={wall.x1 + dx} y1={wall.y1 + dy} x2={wall.x2 + dx} y2={wall.y2 + dy} stroke={color} strokeWidth={6 / camera.scale} strokeLinecap="round" opacity={0.85} data-picked-wall={wall.id} />
          ))}
        {(map.regions ?? [])
          .filter((region) => picks.regions.includes(region.id))
          .map((region) => (
            <polygon key={`pr-${region.id}`} points={shift(region.points)} fill="rgba(255, 159, 26, 0.18)" stroke={color} strokeWidth={stroke} strokeDasharray={`${8 / camera.scale} ${5 / camera.scale}`} data-picked-region={region.id} />
          ))}
        {(map.fx ?? [])
          .filter((layer) => picks.fx.includes(layer.id))
          .map((layer) => (
            <g key={`pf-${layer.id}`} data-picked-fx={layer.id}>
              {(layer.mask?.polygons ?? []).map((points, index) => (
                <polygon key={index} points={shift(points)} fill="rgba(255, 159, 26, 0.12)" stroke={color} strokeWidth={stroke} strokeDasharray={`${4 / camera.scale} ${4 / camera.scale}`} />
              ))}
              {(layer.mask?.strokes ?? []).map((line, index) => (
                <polyline key={`s${index}`} points={shift(line.points)} fill="none" stroke={color} strokeOpacity={0.35} strokeWidth={line.width} strokeLinecap="round" strokeLinejoin="round" />
              ))}
            </g>
          ))}
        {(map.sceneLights ?? [])
          .filter((light) => picks.lights.includes(light.id))
          .map((light) => (
            <circle key={`pl-${light.id}`} cx={light.x + dx} cy={light.y + dy} r={ring} fill="none" stroke={color} strokeWidth={stroke} data-picked-light={light.id} />
          ))}
        {(map.labels ?? [])
          .filter((label) => picks.labels.includes(label.id))
          .map((label) => (
            <circle key={`pp-${label.id}`} cx={label.x + dx} cy={label.y + dy} r={ring} fill="none" stroke={color} strokeWidth={stroke} strokeDasharray={`${3 / camera.scale} ${3 / camera.scale}`} data-picked-label={label.id} />
          ))}
        {pickBox ? (
          <rect
            x={Math.min(pickBox.start.x, pickBox.at.x)}
            y={Math.min(pickBox.start.y, pickBox.at.y)}
            width={Math.abs(pickBox.at.x - pickBox.start.x)}
            height={Math.abs(pickBox.at.y - pickBox.start.y)}
            fill="rgba(255, 159, 26, 0.08)"
            stroke={color}
            strokeWidth={1.5 / camera.scale}
            strokeDasharray={`${6 / camera.scale} ${4 / camera.scale}`}
            data-pick-box
          />
        ) : null}
      </g>
    );
  }
  function withDoorSides(ids: string[]): string[] {
    const walls = map.walls ?? [];
    const groupOf = (wall: EditWall) => wall.group ?? /^(fg-.+)-\d+$/.exec(wall.id)?.[1] ?? null;
    const groups = new Set(walls.filter((wall) => ids.includes(wall.id)).map(groupOf).filter(Boolean));
    return [...new Set([...ids, ...walls.filter((wall) => groups.has(groupOf(wall))).map((wall) => wall.id)])];
  }
  // A wall end near a point (to drag a corner).
  function cornerAt(point: Point): Point | null {
    const reach = 9 / camera.scale;
    let best: Point | null = null;
    let bestDistance = reach;
    for (const wall of map.walls ?? [])
      for (const end of [
        { x: wall.x1, y: wall.y1 },
        { x: wall.x2, y: wall.y2 },
      ]) {
        const distance = Math.hypot(end.x - point.x, end.y - point.y);
        if (distance < bestDistance) {
          best = end;
          bestDistance = distance;
        }
      }
    return best;
  }
  function wallAt(point: Point): string | null {
    let best: string | null = null;
    let bestDistance = 8 / camera.scale;
    for (const wall of map.walls ?? []) {
      const dx = wall.x2 - wall.x1;
      const dy = wall.y2 - wall.y1;
      const length = dx * dx + dy * dy || 1;
      const t = Math.max(0, Math.min(1, ((point.x - wall.x1) * dx + (point.y - wall.y1) * dy) / length));
      const distance = Math.hypot(point.x - (wall.x1 + t * dx), point.y - (wall.y1 + t * dy));
      if (distance < bestDistance) {
        best = wall.id;
        bestDistance = distance;
      }
    }
    return best;
  }
  return {
    snapPoint, movedWalls, wallHitsBox, doorGroupFor, picking, itemAt, picksInBox, pickOverlay, withDoorSides,
    cornerAt, wallAt,
  };
}
