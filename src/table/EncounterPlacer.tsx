// The map's side of FG's encounter placement (src/table/encounterPlacing.ts): while the GM places an encounter,
// a layer over the map takes each left click as the next creature's spot (the wheel still zooms through it),
// and a banner names the creature to place next. Escape or right-click stops.
import { useEffect, useRef } from "react";
import { encounterPlacing, usePlacing } from "./encounterPlacing";
import { cssX, cssY } from "../ui/pageZoom";

export function EncounterPlacer({ worldAt, gm }: { worldAt: (clientX: number, clientY: number) => { x: number; y: number } | null; gm: boolean }) {
  const placing = usePlacing();
  const layer = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!placing) return;
    // The window the map is in: the main one, or its own on another monitor.
    const view = layer.current?.ownerDocument.defaultView ?? window;
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.preventDefault();
      event.stopPropagation();
      encounterPlacing.stop();
    };
    view.addEventListener("keydown", onKey, true);
    return () => view.removeEventListener("keydown", onKey, true);
  }, [placing]);
  if (!gm || !placing) return null;
  const step = placing.steps[placing.at];
  const ofRow = placing.steps.filter((item) => item.row === step.row);
  const nth = placing.steps.slice(0, placing.at + 1).filter((item) => item.row === step.row).length;
  return (
    <>
      <div
        ref={layer}
        className="encounter-placer"
        data-encounter-placing={placing.encounter}
        onPointerDown={(event) => {
          event.stopPropagation();
          if (event.button === 2) {
            encounterPlacing.stop();
            return;
          }
          if (event.button !== 0) return;
          event.preventDefault();
          const point = worldAt(cssX(event.clientX), cssY(event.clientY));
          if (point) void encounterPlacing.click(Math.round(point.x), Math.round(point.y));
        }}
        onContextMenu={(event) => {
          event.preventDefault();
          event.stopPropagation();
        }}
      />
      <p className="encounter-placer-banner" role="status" data-placing-row={step.row}>
        <strong>{`${placing.encounter}: `}</strong>
        {`click the square for ${step.name}${ofRow.length > 1 ? ` (${nth} of ${ofRow.length})` : ""}`}
        <span className="hint">{` · ${placing.at + 1}/${placing.steps.length} · Escape or right-click: stop`}</span>
        {placing.error ? <span className="encounter-placer-error">{` ${placing.error}`}</span> : null}
      </p>
    </>
  );
}
