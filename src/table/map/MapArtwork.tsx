import { useEffect, useRef } from "react";
import { cssX, cssY } from "../../ui/pageZoom";
import { PinDefs, PinMedallion, pinKind } from "../MapPin";
import { capture } from "./mapTools";
import type { MapModel } from "./useMapModel";

// Lit text is drawn under the darkness. Map pins and other unlit labels go above.
export function MapLabels({ model, level }: { model: MapModel; level: "lit" | "above" }) {
  const { map, gm, scene, actions, records } = model.table;
  const { frame, size } = model.grid;
  const { editorOpen, editTab, selectedLabel, labelDrag, setLabelDrag, hoveredPin, setHoveredPin, labelDragged } = model.editor;
  const { pinsShown, pinScale } = model.panels;
  const { picking } = model.selection;
  const { camera } = model.viewport;
  const { openPin, worldAt } = model.art;
  const list = (map.labels ?? []).filter(label => level === "lit" ? label.lit : !label.lit);
  const cleanupDragRef = useRef<(() => void) | null>(null);
  useEffect(() => () => { cleanupDragRef.current?.(); }, []);

  // The GM drags a pin or label to move it; a click without a drag still opens a pin.
  function grabLabel(event: React.PointerEvent, label: { id: string; x: number; y: number }) {
    event.stopPropagation();
    if (!gm || !actions.label || event.button !== 0) return;
    cleanupDragRef.current?.();
    const start = worldAt(cssX(event.clientX), cssY(event.clientY));
    if (!start) return;
    const offset = { x: label.x - start.x, y: label.y - start.y };
    const from = { x: cssX(event.clientX), y: cssY(event.clientY) };
    const view = event.currentTarget.ownerDocument.defaultView ?? window;
    let moved = false;
    const at = (clientX: number, clientY: number) => {
      const point = worldAt(clientX, clientY);
      return point ? { x: Math.round(point.x + offset.x), y: Math.round(point.y + offset.y) } : null;
    };
    const detach = () => {
      view.removeEventListener("pointermove", move);
      view.removeEventListener("pointerup", up);
      view.removeEventListener("pointercancel", cancel);
      view.removeEventListener("blur", cancel);
      if (cleanupDragRef.current === detach) cleanupDragRef.current = null;
    };
    const move = (moveEvent: PointerEvent) => {
      if (!moved && Math.hypot(cssX(moveEvent.clientX) - from.x, cssY(moveEvent.clientY) - from.y) < 5) return;
      moved = true;
      const point = at(cssX(moveEvent.clientX), cssY(moveEvent.clientY));
      if (point) setLabelDrag({ id: label.id, ...point });
    };
    const cancel = () => {
      detach();
      setLabelDrag(null);
    };
    const up = (upEvent: PointerEvent) => {
      detach();
      if (!moved) return setLabelDrag(null);
      labelDragged.current = true;
      view.setTimeout(() => (labelDragged.current = false), 0);
      const point = at(cssX(upEvent.clientX), cssY(upEvent.clientY));
      if (point) actions.label?.("update", { id: label.id, patch: point });
      // Kept where it was dropped until the table says so.
      view.setTimeout(() => setLabelDrag((current) => (current?.id === label.id ? null : current)), 600);
    };
    cleanupDragRef.current = detach;
    view.addEventListener("pointermove", move);
    view.addEventListener("pointerup", up);
    view.addEventListener("pointercancel", cancel);
    view.addEventListener("blur", cancel);
  }

  return list.length ? (
    // Text on the map (FG's text layers): outlined, with a shadow; size in squares.
    <svg className="overlay labels" data-labels={level} width={frame.worldWidth} height={frame.worldHeight} viewBox={`0 0 ${frame.worldWidth} ${frame.worldHeight}`}>
      <defs>
        <PinDefs />
        {list
          .filter((label) => label.shadow.blur > 0 || label.shadow.offset > 0)
          .map((label) => (
            <filter key={`f-${label.id}`} id={`shadow-${label.id}`} x="-50%" y="-50%" width="200%" height="200%">
              <feDropShadow dx={label.shadow.offset * size * 0.05} dy={label.shadow.offset * size * 0.05} stdDeviation={label.shadow.blur * size * 0.03} floodColor={label.shadow.color} />
            </filter>
          ))}
      </defs>
      {list
        .filter((label) => (map.groups ?? []).find((group) => group.name === label.group)?.shown !== false)
        .filter((label) => pinsShown || !label.link)
        .map((shownLabel) => {
          const label = labelDrag && labelDrag.id === shownLabel.id ? { ...shownLabel, x: labelDrag.x, y: labelDrag.y } : shownLabel;
          // The GM drags pins always, and plain text while the editor's Text tab is open.
          const grabbable = gm && Boolean(actions.label) && (Boolean(label.link) || (editorOpen && editTab === "text"));
          const fontSize = label.size * size * 0.8;
          const anchor = label.anchor === "left" ? "start" : label.anchor === "right" ? "end" : "middle";
          const baseline = label.anchor === "top" ? "hanging" : label.anchor === "bottom" ? "auto" : "central";
          const icon = { pin: "📍", trap: "⚠", door: "🚪", chest: "🧰" }[label.icon as "pin"] ?? "";
          // A pin (a link, or the pin icon): silent medallion on the map; its label appears only on hover or drag.
          if (label.link || label.icon === "pin") {
            const kind = pinKind(label.link, records);
            const r = size * 0.3 * pinScale;
            return (
              <g key={label.id} className={["map-pin", grabbable ? "grabbable" : "", labelDrag?.id === label.id ? "lifted" : ""].filter(Boolean).join(" ")} transform={`rotate(${label.rotation} ${label.x} ${label.y})`} opacity={label.hidden ? 0.45 : 1} data-label={label.id} data-label-text={label.text} data-pin-kind={kind} style={!picking && (label.link || grabbable) ? { pointerEvents: "auto", cursor: grabbable ? (labelDrag?.id === label.id ? "grabbing" : "grab") : "pointer" } : undefined} onPointerEnter={() => setHoveredPin(label.id)} onPointerLeave={() => setHoveredPin((cur) => (cur === label.id ? null : cur))} onPointerDown={!picking && (label.link || grabbable) ? (event) => (grabbable ? grabLabel(event, shownLabel) : event.stopPropagation()) : undefined} onClick={!picking && label.link ? () => !labelDragged.current && openPin(label.link as { kind: string; id: string }, label.text) : undefined} filter={label.shadow.blur > 0 || label.shadow.offset > 0 ? `url(#shadow-${label.id})` : undefined}>
                <g transform={`translate(${label.x} ${label.y})`}>
                  <PinMedallion kind={kind} r={r} shared={gm && Boolean(label.public)} />
                </g>
                {gm && editorOpen && selectedLabel === label.id ? <circle cx={label.x} cy={label.y - r * 1.55} r={r * 1.4} fill="none" stroke="#ff9f1a" strokeWidth={3 / camera.scale} /> : null}
              </g>
            );
          }
          return (
            <g key={label.id} transform={`rotate(${label.rotation} ${label.x} ${label.y})`} opacity={label.hidden ? 0.45 : 1} data-label={label.id} data-label-text={label.text} style={!picking && (label.link || grabbable) ? { pointerEvents: "auto", cursor: grabbable ? (labelDrag?.id === label.id ? "grabbing" : "grab") : "pointer" } : undefined} onPointerDown={!picking && (label.link || grabbable) ? (event) => (grabbable ? grabLabel(event, shownLabel) : event.stopPropagation()) : undefined} onClick={!picking && label.link ? () => !labelDragged.current && openPin(label.link as { kind: string; id: string }, label.text) : undefined} filter={label.shadow.blur > 0 || label.shadow.offset > 0 ? `url(#shadow-${label.id})` : undefined}>
              <text x={label.x} y={label.y} textAnchor={anchor} dominantBaseline={baseline} fontFamily={`"${label.font}", Cinzel, sans-serif`} fontSize={fontSize} fill={label.color} stroke={label.outline.width > 0 ? label.outline.color : "none"} strokeWidth={label.outline.width * fontSize * 0.04} paintOrder="stroke" strokeLinejoin="round">
                {icon ? `${icon} ` : ""}
                {label.text}
              </text>
              {gm && editorOpen && selectedLabel === label.id ? <circle cx={label.x} cy={label.y} r={fontSize * 0.7} fill="none" stroke="#ff9f1a" strokeWidth={3 / camera.scale} /> : null}
            </g>
          );
        })}
      {(() => {
        const activeId = labelDrag?.id ?? hoveredPin;
        if (!activeId || !pinsShown) return null;
        const shown = list.find((l) => l.id === activeId && (l.link || l.icon === "pin") && l.text);
        if (!shown) return null;
        const label = labelDrag && labelDrag.id === shown.id ? { ...shown, x: labelDrag.x, y: labelDrag.y } : shown;
        const r = size * 0.3 * pinScale;
        const words = Math.max(label.size * size * 0.8 * pinScale, 14 / camera.scale);
        const flipLeft = label.x > scene.width * 0.72;
        const tx = flipLeft ? label.x - r * 1.45 : label.x + r * 1.45;
        const ty = label.y - r * 1.55;
        return (
          <text key={`hover-${label.id}`} className="map-pin-hover-label" x={tx} y={ty} textAnchor={flipLeft ? "end" : "start"} dominantBaseline="central" fontFamily={`"${label.font}", Cinzel, sans-serif`} fontSize={words} fill="#f8f2e4" stroke="rgba(12, 10, 8, 0.94)" strokeWidth={words * 0.22} paintOrder="stroke" strokeLinejoin="round" style={{ pointerEvents: "none" }}>
            {label.text}
          </text>
        );
      })()}
    </svg>
  ) : null;
}

// Image layers (FG's image layers, Foundry's tiles), in their order. An
// "above" layer is faded on this screen while one of this seat's tokens (the
// GM's: the selected one) is under it, as Foundry's roofs. In the Images tab
// the GM picks, drags (Shift: no snapping) and resizes them from a corner.
export function MapTiles({ model, level }: { model: MapModel; level: "below" | "above" | "unlit" }) {
  const { map, gm, scene } = model.table;
  const { editorOpen, editTab, tileDraft, selectedTile, setSelectedTile, tileDrag } = model.editor;
  const { camera } = model.viewport;
  const { picking } = model.selection;
  const { tokens } = model.layers;
  const { selected } = model.gestures;
  const { worldAt } = model.art;
  // "unlit": the tiles no darkness dims (FG's layers that ignore lights), drawn above the lighting.
  const list = (map.sceneId === scene.id ? map.tiles ?? [] : []).filter((tile) => (level === "unlit" ? Boolean(tile.unlit) && tile.level !== "above" : tile.level === level && !(level === "below" && tile.unlit)) && (!tile.group || (map.groups ?? []).find((group) => group.name === tile.group)?.shown !== false));
  if (!list.length) return null;
  // Image layers stay put under the Select and Box tools: the click goes to what is drawn on the map.
  const editing = gm && editorOpen && editTab === "images" && !picking;
  const watchers = tokens.filter((token) => (gm ? token.id === selected : token.mine));
  return list.map((shown) => {
    const tile = tileDraft && tileDraft.id === shown.id ? tileDraft : shown;
    const under = level === "above" && watchers.some((token) => token.x >= tile.x && token.x <= tile.x + tile.width && token.y >= tile.y && token.y <= tile.y + tile.height);
    const opacity = tile.alpha * (tile.hidden ? 0.45 : 1) * (under ? 0.25 : 1);
    const picked = editing && selectedTile === tile.id;
    return (
      <div
        key={tile.id}
        className={["map-tile", picked ? "picked" : "", tile.hidden ? "hidden" : "", editing ? "editing" : ""].filter(Boolean).join(" ")}
        data-tile={tile.id}
        data-tile-level={tile.level}
        data-tile-faded={under ? "1" : "0"}
        style={{ left: tile.x, top: tile.y, width: tile.width, height: tile.height, opacity, transform: `rotate(${tile.rotation}deg)`, pointerEvents: editing ? "auto" : "none" }}
        onPointerDown={
          editing
            ? (event) => {
                if (event.button !== 0) return;
                event.stopPropagation();
                setSelectedTile(tile.id);
                const point = worldAt(cssX(event.clientX), cssY(event.clientY));
                if (!point || tile.locked) return;
                capture(event.currentTarget, event.pointerId);
                tileDrag.current = { pointerId: event.pointerId, id: tile.id, mode: "move", start: point, tile: shown };
              }
            : undefined
        }
      >
        {tile.scroll ? (
          // Tile Scroll's moving water or clouds: the picture repeated, drifting one tile's length a cycle.
          <div
            className="map-tile-scroll"
            role="img"
            aria-label={tile.name}
            style={{
              backgroundImage: `url("${tile.url}")`,
              transform: `scale(${tile.flipX ? -1 : 1}, ${tile.flipY ? -1 : 1})`,
              animationDuration: `${Math.max(2, 1 / tile.scroll.speed).toFixed(1)}s`,
              ["--scroll-x" as string]: `${Math.round(Math.cos((tile.scroll.direction * Math.PI) / 180) * tile.width)}px`,
              ["--scroll-y" as string]: `${Math.round(Math.sin((tile.scroll.direction * Math.PI) / 180) * tile.height)}px`,
            }}
          />
        ) : (
          <img
            src={tile.url}
            alt={tile.name}
            draggable={false}
            className={tile.spin ? "map-tile-spin" : undefined}
            style={{
              transform: `scale(${tile.flipX ? -1 : 1}, ${tile.flipY ? -1 : 1})`,
              // Tile Scroll's turning fan or wheel: a whole turn in 360 / its degrees a second.
              ...(tile.spin ? { animationDuration: `${(360 / Math.abs(tile.spin)).toFixed(2)}s`, animationDirection: tile.spin < 0 ? "reverse" : "normal" } : {}),
            }}
          />
        )}
        {picked && !tile.locked ? (
          <span
            className="map-tile-grip"
            title="Drag to resize (Shift keeps its shape)"
            style={{ width: 14 / camera.scale, height: 14 / camera.scale }}
            onPointerDown={(event) => {
              if (event.button !== 0) return;
              event.stopPropagation();
              const point = worldAt(cssX(event.clientX), cssY(event.clientY));
              if (!point) return;
              capture(event.currentTarget, event.pointerId);
              tileDrag.current = { pointerId: event.pointerId, id: tile.id, mode: "resize", start: point, tile: shown };
            }}
          />
        ) : null}
      </div>
    );
  });
}
