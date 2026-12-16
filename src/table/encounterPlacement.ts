import { useSyncExternalStore } from "react";

export const ENCOUNTER_SPOT_DRAG = "application/x-maelstrom-encounter-spot";

export type EncounterFaction = "friend" | "foe" | "neutral" | "none";

export type EncounterOverlaySpot = {
  rowKey: string;
  spotIndex: number;
  name: string;
  faction: EncounterFaction;
  tokenUrl: string;
  x: number;
  y: number;
  isBookCoord: boolean;
  mapName?: string;
};

export type EncounterPlacementOverlay = {
  encounterId: string;
  encounterName: string;
  editable: boolean;
  fromBook: boolean;
  mapFile: string;
  mapName: string;
  sceneId?: string;
  spots: EncounterOverlaySpot[];
  onMoveSpot?: (rowKey: string, spotIndex: number, worldX: number, worldY: number) => void;
  onPlaceSpot?: (rowKey: string, worldX: number, worldY: number) => void;
};

export type DroppedEncounterSpot = {
  encounterId: string;
  rowKey: string;
  name: string;
};

const overlays = new Map<string, EncounterPlacementOverlay>();
const listeners = new Set<() => void>();
let snapshot: EncounterPlacementOverlay[] = [];

function emit() {
  snapshot = [...overlays.values()];
  for (const listener of listeners) listener();
}

export const encounterPlacementStore = {
  set(overlay: EncounterPlacementOverlay) {
    overlays.set(overlay.encounterId, overlay);
    emit();
  },
  remove(encounterId: string) {
    if (overlays.delete(encounterId)) emit();
  },
  get(encounterId: string) {
    return overlays.get(encounterId) ?? null;
  },
  placeDropped(payload: DroppedEncounterSpot, worldX: number, worldY: number): boolean {
    const overlay = overlays.get(payload.encounterId);
    if (!overlay?.onPlaceSpot) return false;
    overlay.onPlaceSpot(payload.rowKey, Math.round(worldX), Math.round(worldY));
    return true;
  },
  subscribe(listener: () => void) {
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  },
  snapshot: () => snapshot,
};

export function useEncounterPlacements(): EncounterPlacementOverlay[] {
  return useSyncExternalStore(encounterPlacementStore.subscribe, encounterPlacementStore.snapshot, encounterPlacementStore.snapshot);
}
