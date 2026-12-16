import { useState, type CSSProperties } from "react";
import { useEncounterPlacements, type EncounterFaction, type EncounterOverlaySpot, type EncounterPlacementOverlay } from "../encounterPlacement";
import { sideColor } from "../../ui/accessibility";
import { cssX, cssY } from "../../ui/pageZoom";
import type { MapModel } from "./useMapModel";

const FACTION_BORDER: Record<EncounterFaction, string> = {
  friend: "#56B33F",
  foe: "#C23741",
  neutral: "#E5C138",
  none: "#F2F4F8",
};

function matchesScene(overlay: EncounterPlacementOverlay, sceneId: string, sceneName: string, imageUrl: string): boolean {
  if (overlay.sceneId && overlay.sceneId === sceneId) return true;
  const ovName = overlay.mapName.trim().toLowerCase();
  const scName = sceneName.trim().toLowerCase();
  if (ovName && scName && ovName === scName) return true;
  if (overlay.mapFile && imageUrl) {
    const fileBase = overlay.mapFile.split("/").pop()?.toLowerCase() ?? "";
    if (fileBase && decodeURIComponent(imageUrl).toLowerCase().includes(fileBase)) return true;
  }
  return false;
}

/**
 * GM-only map overlay showing pre-placed encounter token positions directly on the map.
 * Visible whenever an Encounter window is open (or after clicking "Show on map"), without adding
 * anything to the Combat Tracker or exposing hidden creatures to players.
 * When the encounter is unlocked, the GM can drag any placed token right on the map to move it.
 */
export function EncounterPlacementLayer({ model }: { model: MapModel }) {
  const { gm, gmSeat, scene } = model.table;
  const { frame, size } = model.grid;
  const { tokens } = model.layers;
  const { worldAt } = model.art;
  const overlays = useEncounterPlacements();
  const [dragging, setDragging] = useState<{
    encounterId: string;
    rowKey: string;
    spotIndex: number;
    pointerId: number;
    x: number;
    y: number;
  } | null>(null);

  if (!gm && !gmSeat) return null;
  const matching = overlays.filter((ov) => ov.spots.length > 0 && matchesScene(ov, scene.id, scene.name, scene.imageUrl ?? ""));
  if (!matching.length) return null;

  const tokenSize = Math.max(24, size * 0.88);
  const toWorld = (spot: EncounterOverlaySpot) =>
    spot.isBookCoord
      ? { x: frame.padX + scene.width / 2 + spot.x, y: frame.padY + scene.height / 2 + spot.y }
      : { x: spot.x, y: spot.y };

  return (
    <div className="encounter-placement-layer" data-encounter-placement-layer aria-label="Encounter token placements">
      {matching.map((overlay) =>
        overlay.spots.map((spot) => {
          const isThisDrag =
            dragging &&
            dragging.encounterId === overlay.encounterId &&
            dragging.rowKey === spot.rowKey &&
            dragging.spotIndex === spot.spotIndex;
          const pos = isThisDrag ? { x: dragging.x, y: dragging.y } : toWorld(spot);
          const canDrag = overlay.editable && !overlay.fromBook && Boolean(overlay.onMoveSpot);
          // Once a live token is already standing on this exact square (e.g. after "Add to tracker"),
          // skip drawing a read-only preview ghost over top of it so the live token stays unobstructed.
          if (!canDrag && tokens.some((tok) => Math.hypot(tok.x - pos.x, tok.y - pos.y) < tokenSize * 0.45)) {
            return null;
          }
          const initials = spot.name
            .split(/\s+/)
            .filter(Boolean)
            .slice(0, 2)
            .map((w) => w[0]?.toUpperCase() ?? "")
            .join("");

          const borderColor = sideColor(FACTION_BORDER[spot.faction] ?? FACTION_BORDER.foe, false) ?? FACTION_BORDER.foe;
          return (
            <div
              key={`${overlay.encounterId}:${spot.rowKey}:${spot.spotIndex}`}
              className={`encounter-ghost-token faction-${spot.faction}${canDrag ? " draggable" : ""}${isThisDrag ? " dragging" : ""}`}
              data-encounter-ghost={`${spot.rowKey}:${spot.spotIndex}`}
              data-faction={spot.faction}
              title={`${spot.name} (${overlay.encounterName})${canDrag ? " — drag to reposition" : " — pre-placed encounter position"}`}
              style={
                {
                  left: pos.x - tokenSize / 2,
                  top: pos.y - tokenSize / 2,
                  width: tokenSize,
                  height: tokenSize,
                  borderColor,
                  "--ghost-faction": borderColor,
                } as CSSProperties
              }
              onPointerDown={
                canDrag
                  ? (event) => {
                      if (event.button !== 0) return;
                      event.stopPropagation();
                      event.preventDefault();
                      (event.currentTarget as HTMLElement).setPointerCapture(event.pointerId);
                      setDragging({
                        encounterId: overlay.encounterId,
                        rowKey: spot.rowKey,
                        spotIndex: spot.spotIndex,
                        pointerId: event.pointerId,
                        x: pos.x,
                        y: pos.y,
                      });
                    }
                  : undefined
              }
              onPointerMove={
                canDrag
                  ? (event) => {
                      if (!isThisDrag || dragging.pointerId !== event.pointerId) return;
                      event.stopPropagation();
                      const pt = worldAt(cssX(event.clientX), cssY(event.clientY));
                      if (pt) setDragging((cur) => (cur ? { ...cur, x: pt.x, y: pt.y } : null));
                    }
                  : undefined
              }
              onPointerUp={
                canDrag
                  ? (event) => {
                      if (!isThisDrag || dragging.pointerId !== event.pointerId) return;
                      event.stopPropagation();
                      try {
                        (event.currentTarget as HTMLElement).releasePointerCapture(event.pointerId);
                      } catch {
                        /* already released */
                      }
                      const finalX = dragging.x;
                      const finalY = dragging.y;
                      setDragging(null);
                      overlay.onMoveSpot?.(spot.rowKey, spot.spotIndex, Math.round(finalX), Math.round(finalY));
                    }
                  : undefined
              }
            >
              {spot.tokenUrl ? (
                <img src={spot.tokenUrl} alt={spot.name} draggable={false} />
              ) : (
                <span className="encounter-ghost-initials">{initials || "?"}</span>
              )}
              <span className="encounter-ghost-check" aria-hidden>✓</span>
              <span className="encounter-ghost-name">{spot.name}</span>
            </div>
          );
        }),
      )}
    </div>
  );
}
