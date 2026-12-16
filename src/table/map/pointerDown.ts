import { cssX, cssY } from "../../ui/pageZoom";
import { gridOrigin } from "../../../shared/map/geometry.mjs";
import type { MapModel } from "./useMapModel";
import { capture } from "./mapTools";
import { NO_PICKS, togglePick } from "./selection";

export function pointerDownHandlers(model: MapModel) {
  const { gm, gmSeat, map, actions, templateAsk, onTemplateDone, scene } = model.table;
  const { tool } = model.links;
  const { editorOpen, editTab, editTool, wallKind, buildRegionPayload, interiorRegionPayload, boxDrag, setWallDrag,
    setWallBox, picks, setPicks, setPickDrag, setPickBox, selectedWalls, setSelectedWalls, lightPreset,
    lightStartOff, pending, setPending, maskMode, labelStyle, setSelectedLabel, paintStyle, selectedFx,
    paintStroke, wallTraceRef, setWallTracePreview, setStroke, drawShape } = model.editor;
  const { setResizing, setHint, pan, measure, setMeasure, setSelected, setPicked, setBox } = model.gestures;
  const { setGridDrag, setTplDrag, setAim } = model.templates;
  const { setMenu, camera, setCamera, setPanning } = model.viewport;
  const { setLightMenu, setDoorMenu } = model.panels;
  const { size, sizeY } = model.grid;
  const { panCleanup } = model.layers;
  const { pullHere, lineAt } = model.navigation;
  const { worldAt } = model.art;
  const { snapPoint, doorGroupFor, picking, itemAt, withDoorSides, cornerAt, wallAt } = model.selection;
  const { paintFxArea } = model.commands;
  return {
    onPointerDown(event: React.PointerEvent<HTMLDivElement>) {
      if ((event.target as HTMLElement).closest(".map-controls, .map-corner, .map-nav, .legend, .token-tray, .token-menu, .token-hud, .scene-settings, .map-editor, .vision-preview-bar, .playtest-bar")) return;
      if (gmSeat && map.testing && map.test?.placing && event.button === 0) {
        const point = worldAt(event.clientX, event.clientY);
        if (point) {
          event.preventDefault();
          actions.playtest?.(true, point);
          return;
        }
      }
      // A left click while measuring (only while right button is actually held) drops a waypoint there.
      if (measure && event.button === 0) {
        if ((event.buttons & 2) === 2) {
          // From the ruler as it is now, not as this render saw it (two presses can come before a redraw).
          setMeasure((current) => (current ? { ...current, waypoints: [...current.waypoints, current.at].slice(0, 30) } : current));
          return;
        }
        setMeasure(null);
      }
      setMenu(null);
      setLightMenu(null);
      setDoorMenu(null);
      // Middle-mouse drag pans the map from any tool (standard VTT / FG pan).
      if (event.button === 1) {
        event.preventDefault();
        panCleanup.current?.();
        const view = event.currentTarget.ownerDocument.defaultView ?? window;
        const startPan = { id: event.pointerId, x: cssX(event.clientX), y: cssY(event.clientY) };
        pan.current = startPan;
        setPanning(true);
        const onMove = (moveEv: PointerEvent) => {
          if (!pan.current || pan.current.id !== moveEv.pointerId) return;
          const dx = cssX(moveEv.clientX) - pan.current.x;
          const dy = cssY(moveEv.clientY) - pan.current.y;
          pan.current.x = cssX(moveEv.clientX);
          pan.current.y = cssY(moveEv.clientY);
          setCamera((cam) => ({ ...cam, x: cam.x + dx, y: cam.y + dy }));
        };
        const cleanup = () => {
          view.removeEventListener("pointermove", onMove);
          view.removeEventListener("pointerup", onEnd);
          view.removeEventListener("pointercancel", onEnd);
          if (panCleanup.current === cleanup) panCleanup.current = null;
        };
        const onEnd = (endEv: PointerEvent) => {
          if (pan.current && pan.current.id !== endEv.pointerId) return;
          pan.current = null;
          setPanning(false);
          cleanup();
        };
        panCleanup.current = cleanup;
        view.addEventListener("pointermove", onMove);
        view.addEventListener("pointerup", onEnd);
        view.addEventListener("pointercancel", onEnd);
        return;
      }
      if (event.button === 2) {
        // A spell's template being placed: a right-click puts it away (as Escape does).
        if (templateAsk) {
          onTemplateDone();
          setAim(null);
          return;
        }
        // The GM's right-click on a death marker takes it away.
        const marker = gm ? (event.target as Element).closest?.("[data-death-marker]") : null;
        if (marker) {
          actions.removeDeathMarker?.(marker.getAttribute("data-death-marker") ?? "");
          return;
        }
        // A right-click on a template takes it away (its placer's, or any for the GM).
        const held = (event.target as Element).closest?.("[data-template]");
        if (held) {
          actions.template?.("remove", { id: held.getAttribute("data-template") ?? "" });
          return;
        }
        // Right-drag measures, as FG's pointer does.
        const point = worldAt(cssX(event.clientX), cssY(event.clientY));
        if (!point) return;
        capture(event.currentTarget, event.pointerId);
        setMeasure({ pointerId: event.pointerId, start: point, at: point, waypoints: [] });
        return;
      }
      if (event.button !== 0) return;
      if (templateAsk) {
        // The spell's template goes where it is aimed: the host targets everyone inside and casts.
        const point = worldAt(cssX(event.clientX), cssY(event.clientY));
        if (point) actions.ct("cast", { ...(templateAsk.recordId ? { recordId: templateAsk.recordId } : { id: templateAsk.id }), power: templateAsk.power, ...(templateAsk.slot ? { slot: templateAsk.slot } : {}), template: { x: Math.round(point.x), y: Math.round(point.y) } });
        onTemplateDone();
        setAim(null);
        return;
      }
      if (tool === "template") {
        const point = worldAt(cssX(event.clientX), cssY(event.clientY));
        if (!point) return;
        capture(event.currentTarget, event.pointerId);
        setTplDrag({ pointerId: event.pointerId, start: point, at: point });
        return;
      }
      if (tool === "target") {
        // Target mode (FG's): a drag draws a box; every creature inside becomes a target
        // of the selected creature (else your own, the GM's: whose turn it is). Shift adds.
        const point = worldAt(cssX(event.clientX), cssY(event.clientY));
        if (!point) return;
        capture(event.currentTarget, event.pointerId);
        setBox({ pointerId: event.pointerId, start: point, at: point, target: true });
        return;
      }
      setSelected(null);
      if (event.shiftKey && tool === "pan" && !(gm && editorOpen && editTool)) {
        // Shift+drag on the map: a box that picks the tokens in it (yours; the GM's: any).
        const point = worldAt(cssX(event.clientX), cssY(event.clientY));
        if (!point) return;
        capture(event.currentTarget, event.pointerId);
        setBox({ pointerId: event.pointerId, start: point, at: point });
        return;
      }
      setPicked([]);
      if (picking) {
        const raw = worldAt(cssX(event.clientX), cssY(event.clientY));
        if (!raw) return;
        const hit = itemAt(raw);
        const has = hit ? picks[hit.kind].includes(hit.id) : false;
        if (hit && event.shiftKey) {
          // Shift+click adds it, or takes it out.
          setPicks((current) => togglePick(current, hit.kind, hit.kind === "walls" ? withDoorSides([hit.id]) : [hit.id], has));
          return;
        }
        if (hit && (has || editTool === "pick")) {
          // A click picks it (a door's sides together); pressing on something picked drags all that is picked.
          if (!has) setPicks(togglePick(NO_PICKS, hit.kind, hit.kind === "walls" ? withDoorSides([hit.id]) : [hit.id], false));
          capture(event.currentTarget, event.pointerId);
          setPickDrag({ pointerId: event.pointerId, start: raw, at: raw, moved: false });
          return;
        }
        if (editTool === "marquee") {
          capture(event.currentTarget, event.pointerId);
          setPickBox({ pointerId: event.pointerId, start: raw, at: raw, add: event.shiftKey });
          return;
        }
        setPicks(NO_PICKS);
        return;
      }
      if (gm && editorOpen && editTool === "grid" && editTab === "grid") {
        // Draw the grid: from one corner of a square in the picture to the opposite corner.
        const point = worldAt(cssX(event.clientX), cssY(event.clientY));
        if (!point) return;
        capture(event.currentTarget, event.pointerId);
        setGridDrag({ pointerId: event.pointerId, start: point, at: point });
        return;
      }
      if (gm && editorOpen && editTool && editTab === "fx" && actions.fx && selectedFx) {
        // The FX layer's mask: the GM paints its areas, as many as wanted:
        // a rectangle (two clicks), a shape (its corners, double-click to
        // close) or the brush (drag along a river, round a pond).
        const raw = worldAt(cssX(event.clientX), cssY(event.clientY));
        if (!raw) return;
        const point = { x: Math.round(raw.x), y: Math.round(raw.y) };
        if (editTool === "free") {
          capture(event.currentTarget, event.pointerId);
          paintStroke.current = { pointerId: event.pointerId, points: [point.x, point.y], fx: selectedFx };
          setStroke({ pointerId: -1, points: [point.x, point.y] });
        } else if (editTool === "rect") {
          if (pending.length >= 2) {
            const [x1, y1] = pending;
            paintFxArea({ polygon: [x1, y1, point.x, y1, point.x, point.y, x1, point.y] });
            setPending([]);
          } else setPending([point.x, point.y]);
        } else if (editTool === "poly") setPending((current) => [...current, point.x, point.y]);
        return;
      }
      if (gm && editorOpen && editTool && editTab === "paint" && actions.paint) {
        // The GM's paint: freehand by dragging; lines, rectangles, ellipses by two clicks; shapes by corners.
        const raw = worldAt(cssX(event.clientX), cssY(event.clientY));
        if (!raw) return;
        const point = { x: Math.round(raw.x), y: Math.round(raw.y) };
        const style = { color: paintStyle.color, width: paintStyle.width, alpha: paintStyle.alpha, ...(paintStyle.fill ? { fill: paintStyle.fill, fillAlpha: paintStyle.fillAlpha } : {}), ...(paintStyle.group ? { group: paintStyle.group } : {}) };
        if (editTool === "free") {
          capture(event.currentTarget, event.pointerId);
          paintStroke.current = { pointerId: event.pointerId, points: [point.x, point.y] };
          setStroke({ pointerId: -1, points: [point.x, point.y] });
        } else if (editTool === "line" || editTool === "rect" || editTool === "ellipse") {
          if (pending.length >= 2) {
            actions.paint({ ...style, shape: editTool, points: [pending[0], pending[1], point.x, point.y] });
            setPending([]);
          } else setPending([point.x, point.y]);
        } else if (editTool === "poly") setPending((current) => [...current, point.x, point.y]);
        return;
      }
      if (gm && editorOpen && editTool && editTab === "text" && actions.label) {
        // Text: place it, drop the next number, or select a label.
        const raw = worldAt(cssX(event.clientX), cssY(event.clientY));
        if (!raw) return;
        if (editTool === "select") {
          const near = (map.labels ?? []).find((label) => Math.hypot(label.x - raw.x, label.y - raw.y) < Math.max(size * label.size * 0.6, 12 / camera.scale));
          setSelectedLabel(near?.id ?? null);
        } else if (editTool === "number") actions.label("add", { label: { ...labelStyle, text: "#", x: Math.round(raw.x), y: Math.round(raw.y), numbering: true, group: labelStyle.group || "Numbers" } });
        else if (editTool === "text") {
          if (!labelStyle.text.trim()) setHint("Type the text in the Text tab first.");
          else actions.label("add", { label: { ...labelStyle, x: Math.round(raw.x), y: Math.round(raw.y) } });
        }
        return;
      }
      // Holding Alt + drag in the Map Editor enters Freehand Trace mode for walls, mask, and regions,
      // disabling grid snap so the GM can smoothly trace rough cavern walls, cliffs, and irregular rooms.
      if (
        gm &&
        editorOpen &&
        event.altKey &&
        ((editTab === "walls" && actions.wall && (editTool === "line" || editTool === "rect" || editTool === "poly")) ||
          (editTab === "mask" && actions.mask && (editTool === "poly" || editTool === "rect")) ||
          ((editTab === "regions" || (editTab === "lights" && (editTool === "poly" || editTool === "rect"))) && actions.region))
      ) {
        const raw = worldAt(cssX(event.clientX), cssY(event.clientY));
        if (!raw) return;
        const start = [Math.round(raw.x), Math.round(raw.y)];
        const tab = editTab as "walls" | "mask" | "regions" | "lights";
        const closed = editTool === "poly" || tab !== "walls" || wallKind === "terrain";
        capture(event.currentTarget, event.pointerId);
        setPending([]);
        wallTraceRef.current = { pointerId: event.pointerId, tab, closed, points: start };
        setWallTracePreview({ tab, points: start });
        return;
      }
      if (gm && editorOpen && editTool && editTab === "mask" && actions.mask) {
        // The mask: a rectangle, a shape or whole squares, revealed or hidden again.
        const raw = worldAt(cssX(event.clientX), cssY(event.clientY));
        if (!raw) return;
        const point = snapPoint(raw, !event.shiftKey);
        if (editTool === "free") {
          // The brush: drag to reveal (or hide) along the stroke.
          capture(event.currentTarget, event.pointerId);
          paintStroke.current = { pointerId: event.pointerId, points: [Math.round(raw.x), Math.round(raw.y)], mask: true };
          setStroke({ pointerId: -1, points: [Math.round(raw.x), Math.round(raw.y)] });
          return;
        }
        if (editTool === "cell") {
          const corner = gridOrigin(scene);
          const col = Math.floor((raw.x - corner.x) / size);
          const row = Math.floor((raw.y - corner.y) / sizeY);
          const x = corner.x + col * size;
          const y = corner.y + row * sizeY;
          actions.mask(maskMode, { points: [x, y, x + size, y, x + size, y + sizeY, x, y + sizeY] });
        } else if (editTool === "rect") {
          if (pending.length >= 2) {
            const [x1, y1] = pending;
            actions.mask(maskMode, { points: [x1, y1, point.x, y1, point.x, point.y, x1, point.y] });
            setPending([]);
          } else setPending([point.x, point.y]);
        } else if (editTool === "poly") setPending((current) => [...current, point.x, point.y]);
        return;
      }
      if (gm && editorOpen && editTool && (editTab === "regions" || (editTab === "lights" && (editTool === "rect" || editTool === "poly"))) && actions.region) {
        const raw = worldAt(cssX(event.clientX), cssY(event.clientY));
        if (!raw) return;
        const point = snapPoint(raw, !event.shiftKey);
        const payload = (pts: number[]) => (editTab === "lights" ? interiorRegionPayload(pts) : buildRegionPayload(pts));
        if (editTool === "rect") {
          if (pending.length >= 2) {
            const [x1, y1] = pending;
            actions.region("add", { region: payload([x1, y1, point.x, y1, point.x, point.y, x1, point.y]) });
            setPending([]);
          } else setPending([point.x, point.y]);
        } else if (editTool === "poly") setPending((current) => [...current, point.x, point.y]);
        return;
      }
      if (gm && editorOpen && editTool && actions.wall && (editTab === "walls" || (editTab === "lights" && editTool === "light"))) {
        const raw = worldAt(cssX(event.clientX), cssY(event.clientY));
        if (!raw) return;
        const point = snapPoint(raw, !event.shiftKey);
        if (editTool === "select") {
          const id = wallAt(raw);
          // When multiple distinct walls/groups are selected (e.g. Select All or marquee box), clicking any
          // selected wall drags the entire selection together instead of tearing one vertex loose.
          // A single wall or single grouped door box still lets corner handles resize individual corners.
          const selectedGroups = new Set(
            (map.walls ?? [])
              .filter((wall) => selectedWalls.includes(wall.id))
              .map((wall) => wall.group ?? /^(fg-.+)-\d+$/.exec(wall.id)?.[1] ?? wall.id),
          );
          if (id && selectedGroups.size > 1 && selectedWalls.includes(id) && !event.shiftKey) {
            capture(event.currentTarget, event.pointerId);
            setWallDrag({ pointerId: event.pointerId, mode: "walls", ids: selectedWalls, start: raw, at: raw, moved: false, snap: !event.shiftKey });
            return;
          }
          // A corner (a wall end) dragged moves every wall end there; a wall dragged moves the picked walls.
          const corner = event.shiftKey ? null : cornerAt(raw);
          if (corner) {
            capture(event.currentTarget, event.pointerId);
            setWallDrag({ pointerId: event.pointerId, mode: "corner", ids: [], start: corner, at: corner, moved: false, snap: true });
            return;
          }
          if (id) {
            const next = event.shiftKey
              ? selectedWalls.includes(id)
                ? selectedWalls.filter((item) => item !== id)
                : withDoorSides([...selectedWalls, id])
              : selectedWalls.includes(id)
                ? selectedWalls
                : withDoorSides([id]);
            setSelectedWalls(next);
            if (!event.shiftKey && next.includes(id)) {
              capture(event.currentTarget, event.pointerId);
              setWallDrag({ pointerId: event.pointerId, mode: "walls", ids: next, start: raw, at: raw, moved: false, snap: true });
            }
          } else {
            // Dragging on empty space in Select mode draws a marquee selection box to pick multiple walls at once.
            capture(event.currentTarget, event.pointerId);
            setWallBox({ pointerId: event.pointerId, start: raw, at: raw, add: event.shiftKey });
          }
        } else if (editTool === "light") {
          actions.placeLight({ x: Math.round(raw.x), y: Math.round(raw.y), preset: lightPreset, ...(lightStartOff ? { on: false } : {}) });
        } else if (editTool === "line") {
          // Point to point: each click adds a wall from the last point (FG's line, Foundry's chain).
          if (pending.length >= 2) actions.wall("add", { wall: { points: [pending[0], pending[1], point.x, point.y], kind: wallKind } });
          setPending([point.x, point.y]);
        } else if (editTool === "rect") {
          // Drag the box (press, drag, let go) or click its two corners.
          if (pending.length >= 2) {
            const [x1, y1] = pending;
            actions.wall("add", { wall: { points: [x1, y1, point.x, y1, point.x, point.y, x1, point.y], closed: true, kind: wallKind, ...doorGroupFor(wallKind) } });
            setPending([]);
          } else {
            setPending([point.x, point.y]);
            capture(event.currentTarget, event.pointerId);
            boxDrag.current = { pointerId: event.pointerId, x: cssX(event.clientX), y: cssY(event.clientY) };
          }
        } else if (editTool === "poly") {
          setPending((current) => [...current, point.x, point.y]);
        }
        return;
      }
      if (tool !== "pan") {
        const point = worldAt(cssX(event.clientX), cssY(event.clientY));
        if (!point) return;
        if (tool === "measure") {
          capture(event.currentTarget, event.pointerId);
          setMeasure({ pointerId: event.pointerId, start: point, at: point, waypoints: [], left: true, viaTool: true });
          return;
        }
        if (tool === "ping") {
          actions.ping(point.x, point.y, event.altKey);
          // Shift+ping: the players' maps are pulled there too.
          if (event.shiftKey) pullHere(point);
        }
        else if (tool === "erase") {
          const id = lineAt(point);
          if (id) actions.eraseDrawing(id);
        } else {
          capture(event.currentTarget, event.pointerId);
          const handle = (event.target as Element).closest?.("[data-handle]");
          const held = handle ? (map.drawings ?? []).find((line) => line.id === handle.getAttribute("data-handle-of")) : null;
          if (held) setResizing({ pointerId: event.pointerId, id: held.id, index: handle?.getAttribute("data-handle") === "1" ? 1 : 0, points: held.points.slice(0, 4) });
          else setStroke({ pointerId: event.pointerId, points: [Math.round(point.x), Math.round(point.y)], shape: drawShape });
        }
        return;
      }
      event.preventDefault();
      panCleanup.current?.();
      capture(event.currentTarget, event.pointerId);
      const panView = event.currentTarget.ownerDocument.defaultView ?? window;
      pan.current = { id: event.pointerId, x: cssX(event.clientX), y: cssY(event.clientY) };
      setPanning(true);
      // Track pan movement on the window (main or popped-out) so dragging never stalls in popout portals or outside the element.
      const onPanMove = (moveEv: PointerEvent) => {
        const cur = pan.current;
        if (!cur || cur.id !== moveEv.pointerId) return;
        const dx = cssX(moveEv.clientX) - cur.x;
        const dy = cssY(moveEv.clientY) - cur.y;
        cur.x = cssX(moveEv.clientX);
        cur.y = cssY(moveEv.clientY);
        setCamera((cam) => ({ ...cam, x: cam.x + dx, y: cam.y + dy }));
      };
      const cleanupPan = () => {
        panView.removeEventListener("pointermove", onPanMove);
        panView.removeEventListener("pointerup", onPanEnd);
        panView.removeEventListener("pointercancel", onPanEnd);
        if (panCleanup.current === cleanupPan) panCleanup.current = null;
      };
      const onPanEnd = (endEv: PointerEvent) => {
        if (pan.current && pan.current.id !== endEv.pointerId) return;
        pan.current = null;
        setPanning(false);
        cleanupPan();
      };
      panCleanup.current = cleanupPan;
      panView.addEventListener("pointermove", onPanMove);
      panView.addEventListener("pointerup", onPanEnd);
      panView.addEventListener("pointercancel", onPanEnd);
    },
  };
}
