import { type ReactNode } from "react";
import type { CalendarView, DecalItem, SceneLightRecord, TableMap, WallKind } from "../../session/useSession";
import type { SceneSettingsPatch } from "../SceneSettings";

// The GM's map editor, as FG's image layer panel: tabs across the top (FG's
// Line Of Sight, Lighting and Grid so far), a tool row for the tab and a
// rounded properties box. Every control is a table message the GM's agent
// has as a tool too (kraken_wall, kraken_light, kraken_scene_settings,
// kraken_map_undo).
export type EditTab = "walls" | "lights" | "mask" | "text" | "grid" | "paint" | "fx" | "images" | "regions";
export type EditTool = "select" | "pick" | "marquee" | "line" | "rect" | "poly" | "light" | "cell" | "text" | "number" | "free" | "ellipse" | "grid" | null;
export type RegionDraft = {
  kind: "trap" | "pit" | "difficult" | "teleport";
  name: string;
  note: string;
  damage: string;
  damageType: string;
  saveAttr: string;
  saveDc: string;
  cost: number;
  to: string;
  teleportScope: "single" | "region" | "nearby";
  teleportRadius: number;
  teleportTrigger: "enter" | "door-close" | "manual";
  teleportRotate: 0 | 90 | 180 | 270;
  teleportSilent: boolean;
  teleportSyncDoors: boolean;
  teleportClearFog: boolean;
  teleportBlackout: number;
};

// What the Paint tab draws next.
export type PaintStyle = { color: string; width: number; alpha: number; fill: string | null; fillAlpha: number; group: string };

// What the Text tab places next (FG's text properties).
export type LabelStyle = { text: string; font: string; size: number; color: string; outline: { width: number; color: string }; shadow: { offset: number; blur: number; color: string }; group: string; icon: string };

export type MapEditorProps = {
  map: TableMap;
  calendar?: CalendarView | null;
  tab: EditTab;
  setTab: (tab: EditTab) => void;
  tool: EditTool;
  setTool: (tool: EditTool) => void;
  kind: WallKind;
  setKind: (kind: WallKind) => void;
  snap: boolean;
  setSnap: (on: boolean) => void;
  pointSnap: boolean;
  setPointSnap: (on: boolean) => void;
  selected: string[];
  setSelected: (ids: string[]) => void;
  selectedLight: string | null;
  setSelectedLight?: (id: string | null) => void;
  focusLight?: (light: SceneLightRecord) => void;
  lightPreset: string;
  setLightPreset: (preset: string) => void;
  lightStartOff?: boolean;
  setLightStartOff?: (off: boolean) => void;
  gridScene: { size: number; sizeY?: number; type: number; color: string; alpha: number; distance: number; units: string; offsetX?: number; offsetY?: number };
  // The Grid tab's Width x Height link (square cells), which the draw tool follows too.
  gridLinked: boolean;
  setGridLinked: (linked: boolean) => void;
  paintStyle: PaintStyle;
  setPaintStyle: (style: PaintStyle) => void;
  selectedFx: string | null;
  setSelectedFx: (id: string | null) => void;
  selectedVfxProp?: string | null;
  setSelectedVfxProp?: (id: string | null) => void;
  // The FX tab's brush width (map pixels).
  fxBrush: number;
  setFxBrush: (width: number) => void;
  labelStyle: LabelStyle;
  setLabelStyle: (style: LabelStyle) => void;
  selectedLabel: string | null;
  maskMode: "reveal" | "hide";
  setMaskMode: (mode: "reveal" | "hide") => void;
  maskBrush: number;
  setMaskBrush: (width: number) => void;
  selectedTile: string | null;
  setSelectedTile: (id: string | null) => void;
  viewCenter: () => { x: number; y: number } | null;
  // The tile library: its pictures and their addresses.
  tilePictures: (refresh?: boolean) => Promise<DecalItem[]>;
  tileUrl: (id: string) => string;
  regionDraft: RegionDraft;
  setRegionDraft: (draft: RegionDraft) => void;
  pickedTokens?: string[];
  selectedToken?: string | null;
  modulePlaytest?: boolean;
  bookFixFlags?: import("../../session/useSession").BookFixFlags;
  setBookFixFlag?: import("../../session/useSession").Session["setBookFixFlag"];
  inspectBookFixes?: import("../../session/useSession").Session["inspectBookFixes"];
  applyBookFixes?: import("../../session/useSession").Session["applyBookFixes"];
  actions: {
    tile: (action: string, payload?: Record<string, unknown>) => void;
    fx: (action: string, payload?: Record<string, unknown>) => void;
    clearDrawings: () => void;
    label: (action: string, payload?: Record<string, unknown>) => void;
    mapGroup: (action: string, payload?: Record<string, unknown>) => void;
    mask: (action: string, payload?: Record<string, unknown>) => void;
    wall: (action: string, payload?: Record<string, unknown>) => void;
    setDoor?: (id: string, state?: number) => void;
    setDoorKind: (id: string, kind: string) => void;
    region?: (action: string, payload?: Record<string, unknown>) => void;
    mapUndo: () => void;
    updateSettings: (patch: SceneSettingsPatch) => void;
    updateLight: (id: string, patch: Partial<SceneLightRecord>) => void;
    removeLight: (id: string) => void;
  };
  onClose: () => void;
  // The Select and Box tools (any tab): how many things are picked, letting go of them, and moving them.
  picked?: number;
  clearPicks?: () => void;
  nudgePicks?: (dx: number, dy: number) => void;
  // The scene's count of walls, doors, windows, lights, creatures and traps (shown under Walls).
  summary?: ReactNode;
};
