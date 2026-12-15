import { cssX, cssY } from "../../ui/pageZoom";
import { altHeld } from "../../dice/diceStore";
import { gridFromSquare, gridOrigin, simplifyPolyline } from "../../../shared/map/geometry.mjs";
import type { MapModel } from "./useMapModel";
import { NO_PICKS, mergePicks } from "./selection";

export function pointerMotionHandlers(model: MapModel) {
  const { gm, map, actions, templateAsk, scene } = model.table;
  const { editorOpen, editTab, editTool, wallKind, buildRegionPayload, interiorRegionPayload, tplMove, setTplMove, gridSnap, boxDrag, wallDrag, setWallDrag, wallBox,
    setWallBox, picks, setPicks, pickDrag, setPickDrag, pickBox, setPickBox, setSelectedWalls, pending, setPending,
    maskMode, maskBrush, paintStyle, fxBrush, tileDrag, tileDraft, setTileDraft, paintStroke, wallTraceRef, setWallTracePreview, setHover, drawColor,
    stroke, setStroke, fadeMode } = model.editor;
  const { canMove, resizing, setResizing, setHint, pan, drag, setDrag, measure, setMeasure, setSelected, setPicked, box,
    setBox } = model.gestures;
  const { gridDrag, setGridDrag, gridLinked, tplDrag, setTplDrag, setAim } = model.templates;
  const { camera, setPanning } = model.viewport;
  const { lightDrag } = model.panels;
  const { frame, size, sizeY, gridPreview } = model.grid;
  const { tokens } = model.layers;
  const { worldAt } = model.art;
  const { snapPoint, movedWalls, wallHitsBox, doorGroupFor, picksInBox, withDoorSides } = model.selection;
  const { paintFxArea } = model.commands;
  const { dragTo, ghost, targeterId, draggedShape } = model.play;
  return {
    onPointerMove(event: React.PointerEvent<HTMLDivElement>) {
      if (templateAsk) {
        const point = worldAt(cssX(event.clientX), cssY(event.clientY));
        if (point) setAim(point);
      }
      if (tplMove && tplMove.pointerId === event.pointerId) {
        const point = worldAt(cssX(event.clientX), cssY(event.clientY));
        if (point) {
          if (tplMove.rotate) {
            const angle = (Math.atan2(point.y - tplMove.origY, point.x - tplMove.origX) * 180) / Math.PI;
            setTplMove({ ...tplMove, angle: Math.round(angle) });
          } else {
            setTplMove({ ...tplMove, x: Math.round(tplMove.origX + (point.x - tplMove.start.x)), y: Math.round(tplMove.origY + (point.y - tplMove.start.y)) });
          }
        }
        return;
      }
      if (tplDrag && tplDrag.pointerId === event.pointerId) {
        const point = worldAt(cssX(event.clientX), cssY(event.clientY));
        if (point) setTplDrag({ ...tplDrag, at: point });
        return;
      }
      if (box && box.pointerId === event.pointerId) {
        const point = worldAt(cssX(event.clientX), cssY(event.clientY));
        if (point) setBox({ ...box, at: point });
        return;
      }
      if (gridDrag && gridDrag.pointerId === event.pointerId) {
        const point = worldAt(cssX(event.clientX), cssY(event.clientY));
        if (point) setGridDrag({ ...gridDrag, at: point });
        return;
      }
      if (tileDrag.current && tileDrag.current.pointerId === event.pointerId) {
        const point = worldAt(cssX(event.clientX), cssY(event.clientY));
        if (!point) return;
        const { start, tile, mode } = tileDrag.current;
        const dx = point.x - start.x;
        const dy = point.y - start.y;
        if (mode === "move") {
          // Snaps its corner to the grid unless Shift is held.
          let x = tile.x + dx;
          let y = tile.y + dy;
          if (!event.shiftKey && gridSnap && size > 0) {
            const corner = gridOrigin(scene);
            x = corner.x + Math.round((x - corner.x) / (size / 2)) * (size / 2);
            y = corner.y + Math.round((y - corner.y) / (sizeY / 2)) * (sizeY / 2);
          }
          setTileDraft({ ...tile, x: Math.round(x), y: Math.round(y) });
        } else {
          // The corner handle: Shift keeps the picture's shape.
          let width = Math.max(8, tile.width + dx);
          let height = Math.max(8, tile.height + dy);
          if (event.shiftKey) height = (width * tile.height) / tile.width;
          if (!event.shiftKey && gridSnap && size > 0) {
            width = Math.max(size / 2, Math.round(width / (size / 2)) * (size / 2));
            height = Math.max(sizeY / 2, Math.round(height / (sizeY / 2)) * (sizeY / 2));
          }
          setTileDraft({ ...tile, width: Math.round(width), height: Math.round(height) });
        }
        return;
      }
      if (wallTraceRef.current && wallTraceRef.current.pointerId === event.pointerId) {
        const point = worldAt(cssX(event.clientX), cssY(event.clientY));
        const trace = wallTraceRef.current;
        const [lastX, lastY] = trace.points.slice(-2);
        if (point && Math.hypot(point.x - lastX, point.y - lastY) >= Math.max(4, 6 / camera.scale) && trace.points.length < 2000) {
          trace.points.push(Math.round(point.x), Math.round(point.y));
          setWallTracePreview({ tab: trace.tab, points: [...trace.points] });
        }
        return;
      }
      if (paintStroke.current && paintStroke.current.pointerId === event.pointerId) {
        const point = worldAt(cssX(event.clientX), cssY(event.clientY));
        const current = paintStroke.current;
        const [lastX, lastY] = current.points.slice(-2);
        if (point && Math.hypot(point.x - lastX, point.y - lastY) > 3 / camera.scale && current.points.length < 3990) {
          current.points.push(Math.round(point.x), Math.round(point.y));
          setStroke({ pointerId: -1, points: [...current.points] });
        }
        return;
      }
      if (wallBox && wallBox.pointerId === event.pointerId) {
        const point = worldAt(cssX(event.clientX), cssY(event.clientY));
        if (point) setWallBox((cur) => (cur ? { ...cur, at: point } : null));
        return;
      }
      if (pickBox && pickBox.pointerId === event.pointerId) {
        const point = worldAt(cssX(event.clientX), cssY(event.clientY));
        if (point) setPickBox((cur) => (cur ? { ...cur, at: point } : null));
        return;
      }
      if (pickDrag && pickDrag.pointerId === event.pointerId) {
        const point = worldAt(cssX(event.clientX), cssY(event.clientY));
        if (point) setPickDrag((cur) => (cur ? { ...cur, at: point, moved: cur.moved || Math.hypot(point.x - cur.start.x, point.y - cur.start.y) > 4 / camera.scale } : null));
        return;
      }
      if (wallDrag && wallDrag.pointerId === event.pointerId) {
        const point = worldAt(cssX(event.clientX), cssY(event.clientY));
        if (point) setWallDrag({ ...wallDrag, at: point, snap: !event.shiftKey, moved: wallDrag.moved || Math.hypot(point.x - wallDrag.start.x, point.y - wallDrag.start.y) > 4 / camera.scale });
        return;
      }
      if (gm && editorOpen && (pending.length >= 2 || (editTab === "walls" && (editTool === "line" || editTool === "rect" || editTool === "poly")) || ((editTab === "lights" || editTab === "regions") && (editTool === "rect" || editTool === "poly")) || ((editTab === "fx" || editTab === "mask") && (editTool === "free" || editTool === "rect" || editTool === "poly")))) {
        // Where the next point goes (snapped), shown before it is placed.
        const point = worldAt(cssX(event.clientX), cssY(event.clientY));
        if (point) setHover(editTool === "free" ? { x: Math.round(point.x), y: Math.round(point.y) } : snapPoint(point, !event.shiftKey));
      }
      if (lightDrag.current && lightDrag.current.pointerId === event.pointerId) return;
      if (drag && drag.pointerId === event.pointerId) {
        const point = worldAt(cssX(event.clientX), cssY(event.clientY));
        if (!point) return;
        // Pointer to pointer: a plain click on a big token (its centre away from the pointer) is not a move.
        const moved = drag.moved || Math.hypot(point.x - drag.grab.x, point.y - drag.grab.y) > size * 0.2;
        setDrag({ ...drag, at: point, moved, snap: !altHeld(event) });
        return;
      }
      if (measure && measure.pointerId === event.pointerId) {
        const point = worldAt(cssX(event.clientX), cssY(event.clientY));
        if (measure.viaTool) {
          if (point) setMeasure((current) => (current ? { ...current, at: point } : current));
          return;
        }
        // The left button pressed while the right is held comes as a move (one pointer): a waypoint.
        const left = (event.buttons & 1) === 1;
        // From the ruler as it is now: the left press and its release can both come before a redraw.
        if (point) setMeasure((current) => (current ? { ...current, at: point, left, waypoints: left && !current.left ? [...current.waypoints, point].slice(0, 30) : current.waypoints } : current));
        return;
      }
      if (resizing && resizing.pointerId === event.pointerId) {
        const point = worldAt(cssX(event.clientX), cssY(event.clientY));
        if (point) {
          const next = [...resizing.points];
          next[resizing.index * 2] = Math.round(point.x);
          next[resizing.index * 2 + 1] = Math.round(point.y);
          setResizing({ ...resizing, points: next });
        }
        return;
      }
      if (stroke && stroke.pointerId === event.pointerId && stroke.shape && stroke.shape !== "free") {
        const point = worldAt(cssX(event.clientX), cssY(event.clientY));
        if (point) setStroke({ ...stroke, points: [stroke.points[0], stroke.points[1], Math.round(point.x), Math.round(point.y)] });
        return;
      }
      if (stroke && stroke.pointerId === event.pointerId) {
        const point = worldAt(cssX(event.clientX), cssY(event.clientY));
        const [lastX, lastY] = stroke.points.slice(-2);
        if (point && Math.hypot(point.x - lastX, point.y - lastY) > 3 / camera.scale && stroke.points.length < 3990) setStroke({ ...stroke, points: [...stroke.points, Math.round(point.x), Math.round(point.y)] });
        return;
      }
      // Panning is tracked directly on the window (onPanMove) so we do not double-apply deltas here.
    },
    onPointerUp(event: React.PointerEvent<HTMLDivElement>) {
      if (gridDrag && gridDrag.pointerId === event.pointerId) {
        setGridDrag(null);
        const end = gridPreview?.end ?? gridDrag.at;
        const drawn = gridFromSquare(gridDrag.start, end, { x: frame.padX, y: frame.padY }, gridLinked);
        if (!drawn) {
          setHint("Drag from one corner of a square in the picture to the opposite corner.");
          return;
        }
        actions.updateSettings({ grid: { size: drawn.size, sizeY: drawn.sizeY, offsetX: drawn.offsetX, offsetY: drawn.offsetY } });
        setHint(drawn.sizeY ? `Grid set: ${drawn.size} × ${drawn.sizeY} px cells.` : `Grid set: ${drawn.size} px squares.`);
        return;
      }
      if (tplMove && tplMove.pointerId === event.pointerId) {
        const moved = tplMove;
        setTplMove(null);
        if (moved.rotate) {
          if (moved.angle !== moved.origAngle) actions.template?.("move", { id: moved.id, patch: { angle: moved.angle } });
        } else if (Math.hypot(moved.x - moved.origX, moved.y - moved.origY) > 2) {
          actions.template?.("move", { id: moved.id, patch: { x: moved.x, y: moved.y } });
        }
        return;
      }
      if (tplDrag && tplDrag.pointerId === event.pointerId) {
        const shape = draggedShape;
        setTplDrag(null);
        // Placed, the creatures inside become the targets of the selected creature (else yours, the GM's: whose turn it is).
        if (shape && Math.hypot(tplDrag.at.x - tplDrag.start.x, tplDrag.at.y - tplDrag.start.y) * camera.scale > 6) actions.template?.("place", { template: shape, target: true, id: targeterId() });
        return;
      }
      if (boxDrag.current && boxDrag.current.pointerId === event.pointerId) {
        const start = boxDrag.current;
        boxDrag.current = null;
        // Dragged far enough, the box is drawn where the drag ended; a click leaves its first corner for a second click.
        if (Math.hypot(cssX(event.clientX) - start.x, cssY(event.clientY) - start.y) > 6 && pending.length >= 2 && actions.wall) {
          const raw = worldAt(cssX(event.clientX), cssY(event.clientY));
          if (raw) {
            const point = snapPoint(raw, !event.shiftKey);
            const [x1, y1] = pending;
            if (Math.abs(point.x - x1) > 1 && Math.abs(point.y - y1) > 1) actions.wall("add", { wall: { points: [x1, y1, point.x, y1, point.x, point.y, x1, point.y], closed: true, kind: wallKind, ...doorGroupFor(wallKind) } });
            setPending([]);
            setHover(null);
          }
        }
        return;
      }
      if (pickBox && pickBox.pointerId === event.pointerId) {
        const dragged = pickBox;
        setPickBox(null);
        if (Math.hypot(dragged.at.x - dragged.start.x, dragged.at.y - dragged.start.y) * camera.scale < 5) {
          if (!dragged.add) setPicks(NO_PICKS);
          return;
        }
        const inside = picksInBox(Math.min(dragged.start.x, dragged.at.x), Math.min(dragged.start.y, dragged.at.y), Math.max(dragged.start.x, dragged.at.x), Math.max(dragged.start.y, dragged.at.y));
        setPicks((current) => (dragged.add ? mergePicks(current, inside) : inside));
        return;
      }
      if (pickDrag && pickDrag.pointerId === event.pointerId) {
        const drag = pickDrag;
        setPickDrag(null);
        if (!drag.moved || !actions.wall) return;
        const dx = Math.round(drag.at.x - drag.start.x);
        const dy = Math.round(drag.at.y - drag.start.y);
        if (dx || dy) actions.wall("move-items", { ...picks, dx, dy });
        return;
      }
      if (wallBox && wallBox.pointerId === event.pointerId) {
        const dragged = wallBox;
        setWallBox(null);
        if (Math.hypot(dragged.at.x - dragged.start.x, dragged.at.y - dragged.start.y) * camera.scale < 5) {
          if (!dragged.add) setSelectedWalls([]);
          return;
        }
        const left = Math.min(dragged.start.x, dragged.at.x);
        const right = Math.max(dragged.start.x, dragged.at.x);
        const top = Math.min(dragged.start.y, dragged.at.y);
        const bottom = Math.max(dragged.start.y, dragged.at.y);
        const inside = (map.walls ?? []).filter((wall) => wallHitsBox(wall, left, top, right, bottom)).map((wall) => wall.id);
        const grouped = withDoorSides(inside);
        setSelectedWalls((current) => (dragged.add ? [...new Set([...current, ...grouped])] : grouped));
        return;
      }
      if (wallDrag && wallDrag.pointerId === event.pointerId) {
        const drag = wallDrag;
        setWallDrag(null);
        if (!drag.moved || !actions.wall) return;
        const moved = movedWalls(drag);
        if (drag.mode === "corner") actions.wall("move-point", { from: drag.start, to: moved.to });
        else actions.wall("move", { ids: drag.ids, dx: moved.dx, dy: moved.dy });
        return;
      }
      if (box && box.pointerId === event.pointerId && box.target) {
        setBox(null);
        if (Math.hypot(box.at.x - box.start.x, box.at.y - box.start.y) * camera.scale < 6) return;
        actions.ct("target-box", { id: targeterId(), x1: Math.round(box.start.x), y1: Math.round(box.start.y), x2: Math.round(box.at.x), y2: Math.round(box.at.y), add: event.shiftKey });
        return;
      }
      if (box && box.pointerId === event.pointerId) {
        const left = Math.min(box.start.x, box.at.x);
        const right = Math.max(box.start.x, box.at.x);
        const top = Math.min(box.start.y, box.at.y);
        const bottom = Math.max(box.start.y, box.at.y);
        const inside = tokens.filter((token) => canMove(token) && token.x >= left && token.x <= right && token.y >= top && token.y <= bottom).map((token) => token.id);
        setPicked((current) => [...new Set([...current, ...inside])]);
        if (inside.length) setSelected(inside[0]);
        setBox(null);
        return;
      }
      if (tileDrag.current && tileDrag.current.pointerId === event.pointerId) {
        const { id, tile } = tileDrag.current;
        tileDrag.current = null;
        if (tileDraft && tileDraft.id === id && (tileDraft.x !== tile.x || tileDraft.y !== tile.y || tileDraft.width !== tile.width || tileDraft.height !== tile.height)) {
          actions.tile?.("update", { id, patch: { x: tileDraft.x, y: tileDraft.y, width: tileDraft.width, height: tileDraft.height } });
        }
        setTileDraft(null);
        return;
      }
      if (wallTraceRef.current && wallTraceRef.current.pointerId === event.pointerId) {
        const trace = wallTraceRef.current;
        wallTraceRef.current = null;
        setWallTracePreview(null);
        const rawEnd = worldAt(cssX(event.clientX), cssY(event.clientY));
        if (rawEnd) {
          const [lastX, lastY] = trace.points.slice(-2);
          if (Math.hypot(rawEnd.x - lastX, rawEnd.y - lastY) >= 2) trace.points.push(Math.round(rawEnd.x), Math.round(rawEnd.y));
        }
        const eps = Math.max(4, Math.min(8, (size || 70) * 0.08));
        const simplified = simplifyPolyline(trace.points, eps);
        if (simplified.length >= 4) {
          const nearStart = simplified.length >= 6 && Math.hypot(simplified[0] - simplified[simplified.length - 2], simplified[1] - simplified[simplified.length - 1]) <= Math.max(14, 18 / camera.scale);
          const closeLoop = (trace.closed || nearStart) && simplified.length >= 6;
          if (nearStart && simplified.length >= 8) simplified.splice(-2, 2);
          if (trace.tab === "walls" && actions.wall) {
            actions.wall("add", { wall: { points: simplified, closed: closeLoop, kind: wallKind, ...doorGroupFor(wallKind) } });
          } else if (trace.tab === "mask" && actions.mask && simplified.length >= 6) {
            actions.mask(maskMode, { points: simplified });
          } else if ((trace.tab === "regions" || trace.tab === "lights") && actions.region && simplified.length >= 6) {
            actions.region("add", { region: (trace.tab === "lights" ? interiorRegionPayload : buildRegionPayload)(simplified) });
          }
        }
        return;
      }
      if (paintStroke.current && paintStroke.current.pointerId === event.pointerId && paintStroke.current.mask) {
        actions.mask?.(maskMode, { points: paintStroke.current.points, width: maskBrush });
        paintStroke.current = null;
        setStroke(null);
        return;
      }
      if (paintStroke.current && paintStroke.current.pointerId === event.pointerId && paintStroke.current.fx) {
        paintFxArea({ stroke: { width: fxBrush, points: paintStroke.current.points } });
        paintStroke.current = null;
        setStroke(null);
        return;
      }
      if (wallTraceRef.current && wallTraceRef.current.pointerId === event.pointerId) {
        const point = worldAt(cssX(event.clientX), cssY(event.clientY));
        const trace = wallTraceRef.current;
        const [lastX, lastY] = trace.points.slice(-2);
        if (point && Math.hypot(point.x - lastX, point.y - lastY) >= Math.max(4, 6 / camera.scale) && trace.points.length < 2000) {
          trace.points.push(Math.round(point.x), Math.round(point.y));
          setWallTracePreview({ tab: trace.tab, points: [...trace.points] });
        }
        return;
      }
      if (paintStroke.current && paintStroke.current.pointerId === event.pointerId) {
        const points = paintStroke.current.points.length >= 4 ? paintStroke.current.points : [...paintStroke.current.points, paintStroke.current.points[0] + 1, paintStroke.current.points[1] + 1];
        actions.paint?.({ points, color: paintStyle.color, width: paintStyle.width, alpha: paintStyle.alpha, ...(paintStyle.group ? { group: paintStyle.group } : {}) });
        paintStroke.current = null;
        setStroke(null);
        return;
      }
      if (lightDrag.current && lightDrag.current.pointerId === event.pointerId) {
        const point = worldAt(cssX(event.clientX), cssY(event.clientY));
        if (point) actions.updateLight(lightDrag.current.id, { x: Math.round(point.x), y: Math.round(point.y) });
        lightDrag.current = null;
        return;
      }
      if (drag && drag.pointerId === event.pointerId) {
        if (drag.moved && drag.group?.length && actions.moveTokens) {
          // The others move as far as the one held; each snaps and is stopped by walls on its own.
          const target = dragTo ?? drag.start;
          const lead = ghost ?? target;
          const dx = lead.x - drag.start.x;
          const dy = lead.y - drag.start.y;
          actions.moveTokens([{ id: drag.id, x: target.x, y: target.y }, ...drag.group.map((item) => ({ id: item.id, x: item.x + dx, y: item.y + dy }))], !altHeld(event));
        } else if (drag.moved && dragTo) actions.moveToken(drag.id, dragTo.x, dragTo.y, !altHeld(event), drag.waypoints);
        setDrag(null);
        return;
      }
      if (measure && measure.pointerId === event.pointerId) {
        if (measure.viaTool) {
          setMeasure(null);
          return;
        }
        // Letting go of the left button alone keeps measuring; the right ends it.
        if ((event.buttons & 2) === 2) {
          setMeasure((current) => (current ? { ...current, left: false } : current));
          return;
        }
        setMeasure(null);
        return;
      }
      if (resizing && resizing.pointerId === event.pointerId) {
        actions.updateDrawing?.(resizing.id, resizing.points);
        setResizing(null);
        return;
      }
      if (stroke && stroke.pointerId === event.pointerId) {
        const shaped = stroke.shape && stroke.shape !== "free";
        // A click is a dot: a short line where it was (a shape needs a drag).
        if (shaped && (stroke.points.length < 4 || Math.hypot(stroke.points[2] - stroke.points[0], stroke.points[3] - stroke.points[1]) < 4 / camera.scale)) {
          setStroke(null);
          return;
        }
        const points = stroke.points.length >= 4 ? stroke.points : [...stroke.points, stroke.points[0] + 1, stroke.points[1] + 1];
        actions.draw(points, drawColor, Math.max(2, Math.round(4 / camera.scale)), stroke.shape ?? "free", fadeMode);
        setStroke(null);
        return;
      }
      if (pan.current?.id === event.pointerId) {
        pan.current = null;
        setPanning(false);
      }
    },
  };
}
