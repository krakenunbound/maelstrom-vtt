import { useMemo } from "react";
import { colorWithAlpha, gridStops, sceneFrame } from "../../foundry/geometry";
import { gridFromSquare, gridKind, gridSizeY, hexCorners, hexOf, withGrid } from "../../../shared/map/geometry.mjs";
import type { TableMap } from "../../session/useSession";
import { fxMaskImage } from "../fxMask";
import type { MapScene, Camera, Point } from "./mapTypes";

export function useMapGrid(scene: MapScene, map: TableMap, camera: Camera, gridDrag: { start: Point; at: Point } | null, gridLinked: boolean) {
  const frame = sceneFrame(scene);
  // Each FX layer's mask picture, made again only when its painted areas change.
  const fxMasks = useMemo(() => {
    const out = new Map<string, string>();
    for (const layer of map.fx ?? []) {
      const image = fxMaskImage(layer.mask, frame.worldWidth, frame.worldHeight);
      if (image) out.set(layer.id, image);
    }
    return out;
  }, [map.fx, frame.worldWidth, frame.worldHeight]);
  const size = scene.grid.size > 0 ? scene.grid.size : 100;
  // A cell's height: the width unless the GM unlinked them (Grid tab, Width x Height).
  const sizeY = gridSizeY(scene);
  // Tokens fill the smaller side of a cell, so they stay round in an unlinked grid.
  const tokenUnit = Math.min(size, sizeY);
  const gridSettings = map.sceneId === scene.id ? map.settings.grid : { show: true, alpha: null, color: null };
  const gridStroke = colorWithAlpha(gridSettings.color ?? scene.grid.color, gridSettings.alpha ?? scene.grid.alpha);
  const kindOfGrid = gridKind(scene);
  // Live proportional grid preview while dragging the Draw Grid tool: linked cells stay strict 1:1
  // squares (scaling uniformly as you drag) and the entire map grid updates in real time.
  const gridPreview = useMemo(() => {
    if (!gridDrag) return null;
    const rawW = Math.abs(gridDrag.at.x - gridDrag.start.x);
    const rawH = Math.abs(gridDrag.at.y - gridDrag.start.y);
    const side = Math.max(rawW, rawH);
    const w = gridLinked ? side : rawW;
    const h = gridLinked ? side : rawH;
    const end = gridLinked
      ? { x: gridDrag.start.x + (gridDrag.at.x >= gridDrag.start.x ? side : -side), y: gridDrag.start.y + (gridDrag.at.y >= gridDrag.start.y ? side : -side) }
      : gridDrag.at;
    const drawn = gridFromSquare(gridDrag.start, end, { x: frame.padX, y: frame.padY }, gridLinked);
    return { x: Math.min(gridDrag.start.x, end.x), y: Math.min(gridDrag.start.y, end.y), w, h, end, drawn };
  }, [gridDrag, gridLinked, frame.padX, frame.padY]);
  const gridSceneView = gridPreview?.drawn ? withGrid(scene, gridPreview.drawn) : scene;
  const liveGridSize = gridSceneView.grid.size > 0 ? gridSceneView.grid.size : 100;
  const liveGridSizeY = gridSizeY(gridSceneView);
  const showGridNow = gridSettings.show || Boolean(gridPreview?.drawn);
  const drawSquare = kindOfGrid === "square" && liveGridSize > 0 && showGridNow;
  const offX = ((Number(gridSceneView.grid.offsetX) || 0) % liveGridSize + liveGridSize) % liveGridSize;
  const offY = ((Number(gridSceneView.grid.offsetY) || 0) % liveGridSizeY + liveGridSizeY) % liveGridSizeY;
  const vertical = drawSquare ? gridStops(scene.width, liveGridSize).map((x) => x + offX).filter((x) => x <= scene.width) : [];
  const horizontal = drawSquare ? gridStops(scene.height, liveGridSizeY).map((y) => y + offY).filter((y) => y <= scene.height) : [];
  const gridDash = gridSettings.style === "dashed" ? `${6 / camera.scale} ${4 / camera.scale}` : gridSettings.style === "dotted" ? `${1 / camera.scale} ${4 / camera.scale}` : undefined;
  // Hex grids: one path of every hex over the scene (FG's hex rows and columns).
  const hexPath = useMemo(() => {
    if (!showGridNow || (kindOfGrid !== "hexrow" && kindOfGrid !== "hexcol")) return "";
    const origin = { x: frame.padX, y: frame.padY };
    const a = hexOf(gridSceneView, origin.x, origin.y);
    const b = hexOf(gridSceneView, origin.x + scene.width, origin.y + scene.height);
    const parts: string[] = [];
    const span = Math.abs(b.q - a.q) + Math.abs(b.r - a.r) + 4;
    if (span > 400) return "";
    for (let q = Math.min(a.q, b.q) - span; q <= Math.max(a.q, b.q) + span; q += 1) {
      for (let r = Math.min(a.r, b.r) - span; r <= Math.max(a.r, b.r) + span; r += 1) {
        const corners = hexCorners(gridSceneView, q, r);
        const cx = (corners[0] + corners[6]) / 2;
        const cy = (corners[1] + corners[7]) / 2;
        if (cx < origin.x - liveGridSize || cy < origin.y - liveGridSize || cx > origin.x + scene.width + liveGridSize || cy > origin.y + scene.height + liveGridSize) continue;
        parts.push(`M${corners.slice(0, 2).join(",")}L${corners.slice(2).join(" ")}Z`);
      }
    }
    return parts.join("");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [kindOfGrid, showGridNow, liveGridSize, gridSceneView.grid.offsetX, gridSceneView.grid.offsetY, scene.width, scene.height, frame.padX, frame.padY]);
  return {
    frame, fxMasks, size, sizeY, tokenUnit, gridSettings, gridStroke, kindOfGrid, gridPreview, drawSquare, vertical,
    horizontal, gridDash, hexPath,
  };
}
