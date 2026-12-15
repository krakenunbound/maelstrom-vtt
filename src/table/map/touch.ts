import { cssRect, cssX, cssY } from "../../ui/pageZoom";
import { clampScale } from "./camera";
import type { MapModel } from "./useMapModel";
import { capture } from "./mapTools";

export function touchHandlers(model: MapModel) {
  const { tplMove, setTplMove, boxDrag, wallDrag, setWallDrag, wallBox, setWallBox, pickDrag, setPickDrag, pickBox,
    setPickBox, tileDrag, setTileDraft, paintStroke, stroke, setStroke, wallTraceRef, setWallTracePreview } = model.editor;
  const { resizing, setResizing, viewport, pan, touches, pinch, drag, setDrag, measure, setMeasure, box, setBox } = model.gestures;
  const { gridDrag, setGridDrag, tplDrag, setTplDrag } = model.templates;
  const { setCamera, cameraRef, setPanning } = model.viewport;
  const { lightDrag } = model.panels;
  return {
    // Touch (a tablet player, docs/feature-parity.md S10): one finger pans or drags a token as the mouse does;
    // a second finger turns it into a pinch that zooms about the fingers' midpoint. Seen before any token's own
    // handler, so a finger on a token still joins the pinch.
    onPointerDownCapture(event: React.PointerEvent<HTMLDivElement>) {
      if (event.pointerType !== "touch") return;
      touches.current.set(event.pointerId, { x: cssX(event.clientX), y: cssY(event.clientY) });
      if (touches.current.size !== 2) return;
      const element = viewport.current;
      if (!element) return;
      const rect = cssRect(element);
      const [a, b] = [...touches.current.values()];
      pinch.current = { distance: Math.max(1, Math.hypot(a.x - b.x, a.y - b.y)), mid: { x: (a.x + b.x) / 2 - rect.left, y: (a.y + b.y) / 2 - rect.top }, camera: cameraRef.current };
      // The first finger's pan or token drag gives way to the pinch.
      pan.current = null;
      setPanning(false);
      setDrag(null);
      setMeasure(null);
      capture(event.currentTarget, event.pointerId);
      event.stopPropagation();
    },
    onPointerMoveCapture(event: React.PointerEvent<HTMLDivElement>) {
      if (event.pointerType !== "touch" || !touches.current.has(event.pointerId)) return;
      touches.current.set(event.pointerId, { x: cssX(event.clientX), y: cssY(event.clientY) });
      const start = pinch.current;
      const element = viewport.current;
      if (!start || touches.current.size < 2 || !element) return;
      event.stopPropagation();
      const rect = cssRect(element);
      const [a, b] = [...touches.current.values()];
      const mid = { x: (a.x + b.x) / 2 - rect.left, y: (a.y + b.y) / 2 - rect.top };
      const scale = clampScale(start.camera.scale * (Math.hypot(a.x - b.x, a.y - b.y) / start.distance));
      // The map point under the fingers when the pinch began stays under them as they move apart and drag.
      const worldX = (start.mid.x - start.camera.x) / start.camera.scale;
      const worldY = (start.mid.y - start.camera.y) / start.camera.scale;
      setCamera({ scale, x: mid.x - worldX * scale, y: mid.y - worldY * scale });
    },
    onPointerUpCapture(event: React.PointerEvent<HTMLDivElement>) {
      if (event.pointerType !== "touch") return;
      touches.current.delete(event.pointerId);
      if (touches.current.size < 2) pinch.current = null;
    },
    onPointerCancelCapture(event: React.PointerEvent<HTMLDivElement>) {
      // A drag the system took away (a touch turned into a scroll, the window lost): cancel active pointer gestures cleanly.
      const pid = event.pointerId;
      if (drag && drag.pointerId === pid) setDrag(null);
      if (pan.current?.id === pid) {
        pan.current = null;
        setPanning(false);
      }
      if (measure?.pointerId === pid) setMeasure(null);
      if (stroke?.pointerId === pid) setStroke(null);
      if (box?.pointerId === pid) setBox(null);
      if (tplDrag?.pointerId === pid) setTplDrag(null);
      if (tplMove?.pointerId === pid) setTplMove(null);
      if (wallDrag?.pointerId === pid) setWallDrag(null);
      if (wallBox?.pointerId === pid) setWallBox(null);
      if (pickDrag?.pointerId === pid) setPickDrag(null);
      if (pickBox?.pointerId === pid) setPickBox(null);
      if (gridDrag?.pointerId === pid) setGridDrag(null);
      if (resizing?.pointerId === pid) setResizing(null);
      if (boxDrag.current?.pointerId === pid) boxDrag.current = null;
      if (tileDrag.current?.pointerId === pid) {
        tileDrag.current = null;
        setTileDraft(null);
      }
      if (paintStroke.current?.pointerId === pid) {
        paintStroke.current = null;
        setStroke(null);
      }
      if (wallTraceRef.current?.pointerId === pid) {
        wallTraceRef.current = null;
        setWallTracePreview(null);
      }
      if (lightDrag.current?.pointerId === pid) lightDrag.current = null;
      if (event.pointerType !== "touch") return;
      touches.current.delete(pid);
      if (touches.current.size < 2) pinch.current = null;
    },
  };
}
