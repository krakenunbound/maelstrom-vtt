import { useEffect, useRef, useState } from "react";
import type { MapTile, TableMap, WallKind } from "../../session/useSession";
import { type EditTab, type EditTool, type LabelStyle, type PaintStyle, type RegionDraft } from "../editor/editorTypes";
import type { MapScene, Point, DrawShape } from "./mapTypes";
import { DRAW_SHAPES } from "./drawingTools";
import { type Picks, NO_PICKS } from "./selection";

// Editor state stays mounted while the editor is closed, so switching tools preserves its drafts.
export function useMapEditorState(startEditing: boolean, sceneIn: MapScene, map: TableMap) {
  const [editorOpen, setEditorOpen] = useState(startEditing);
  // Sync initial editor state per scene: battle maps open unlocked for prep, pure artwork/portraits stay unobstructed.
  useEffect(() => {
    setEditorOpen(startEditing);
  }, [startEditing, sceneIn.id]);
  const [editTab, setEditTab] = useState<EditTab>("walls");
  const [editTool, setEditTool] = useState<EditTool>(null);
  const [wallKind, setWallKind] = useState<WallKind>("wall");
  const [regionDraft, setRegionDraft] = useState<RegionDraft>({
    kind: "trap",
    name: "",
    note: "",
    damage: "2d6",
    damageType: "piercing",
    saveAttr: "dex",
    saveDc: "14",
    cost: 2,
    to: "",
    teleportScope: "single",
    teleportRadius: 20,
    teleportTrigger: "enter",
    teleportRotate: 0,
    teleportSilent: false,
    teleportSyncDoors: false,
    teleportClearFog: false,
    teleportBlackout: 0,
  });
  const [tplMove, setTplMove] = useState<{ pointerId: number; id: string; start: Point; origX: number; origY: number; origAngle: number; rotate: boolean; x: number; y: number; angle: number } | null>(null);
  const buildRegionPayload = (points: number[]) => ({
    kind: regionDraft.kind,
    name: regionDraft.name.trim() || (regionDraft.kind === "difficult" ? "Difficult terrain" : regionDraft.kind[0].toUpperCase() + regionDraft.kind.slice(1)),
    note: regionDraft.note.trim(),
    points,
    ...(regionDraft.kind === "trap" || regionDraft.kind === "pit"
      ? {
          trap: {
            ...(regionDraft.damage.trim() ? { damage: regionDraft.damage.trim() } : {}),
            ...(regionDraft.damageType.trim() ? { damageType: regionDraft.damageType.trim() } : {}),
            ...(regionDraft.saveAttr.trim() ? { save: { attribute: regionDraft.saveAttr.trim(), ...(regionDraft.saveDc ? { dc: Number(regionDraft.saveDc) } : {}) } } : {}),
          },
        }
      : {}),
    ...(regionDraft.kind === "difficult" ? { cost: regionDraft.cost } : {}),
    ...(regionDraft.kind === "teleport"
      ? {
          to: regionDraft.to.trim(),
          teleport: {
            scope: regionDraft.teleportScope,
            ...(regionDraft.teleportScope === "nearby" ? { radius: regionDraft.teleportRadius } : {}),
            trigger: regionDraft.teleportTrigger,
            ...(regionDraft.teleportRotate ? { rotate: regionDraft.teleportRotate, preserveRelative: true } : {}),
            ...(regionDraft.teleportScope !== "single" ? { preserveRelative: true } : {}),
            ...(regionDraft.teleportSilent ? { silent: true } : {}),
            ...(regionDraft.teleportSyncDoors ? { syncDoors: true } : {}),
            ...(regionDraft.teleportClearFog ? { clearFog: true } : {}),
            ...(regionDraft.teleportBlackout > 0 ? { blackoutSeconds: regionDraft.teleportBlackout } : {}),
          },
        }
      : {}),
  });
  const interiorRegionPayload = (points: number[]) => {
    const count = (map.regions ?? []).filter((item) => item.kind === "interior").length;
    return { kind: "interior", name: count ? `Interior ${count + 1}` : "Interior", note: "", points, darkness: 0.92, windowLight: true, windowReach: 20 };
  };
  // Grid snap for walls is off unless the GM turns it on (kept on this screen): a
  // wall goes where it is drawn. Point snap (to the ends of walls) stays on.
  const [gridSnap, setGridSnapState] = useState(() => {
    try {
      return window.localStorage.getItem("kraken-wall-snap") === "on";
    } catch {
      return false;
    }
  });
  const setGridSnap = (on: boolean) => {
    setGridSnapState(on);
    try {
      window.localStorage.setItem("kraken-wall-snap", on ? "on" : "off");
    } catch {
      /* for this visit */
    }
  };
  // A box drawn by dragging (press, drag, let go), and walls or a corner being dragged.
  const boxDrag = useRef<{ pointerId: number; x: number; y: number } | null>(null);
  const [wallDrag, setWallDrag] = useState<{ pointerId: number; mode: "walls" | "corner"; ids: string[]; start: Point; at: Point; moved: boolean; snap?: boolean } | null>(null);
  const [wallBox, setWallBox] = useState<{ pointerId: number; start: Point; at: Point; add: boolean } | null>(null);
  // The map editor's Select (one thing) and Box (many) tools, on any tab: what is picked, and a
  // drag of it or a box being drawn. Walls, lights, regions, pins and text, effects' painted areas;
  // the map picture and tokens stay put.
  const [picks, setPicks] = useState<Picks>(NO_PICKS);
  const [pickDrag, setPickDrag] = useState<{ pointerId: number; start: Point; at: Point; moved: boolean } | null>(null);
  const [pickBox, setPickBox] = useState<{ pointerId: number; start: Point; at: Point; add: boolean } | null>(null);
  const [pointSnap, setPointSnap] = useState(true);
  const [selectedWalls, setSelectedWalls] = useState<string[]>([]);
  const [selectedLight, setSelectedLight] = useState<string | null>(null);
  const [lightPreset, setLightPreset] = useState("torch");
  const [lightStartOff, setLightStartOff] = useState(false);
  const [pending, setPending] = useState<number[]>([]);
  const [maskMode, setMaskMode] = useState<"reveal" | "hide">("reveal");
  // The mask's brush (FG's freehand mask): its width in map pixels.
  const [maskBrush, setMaskBrush] = useState(100);
  const [labelStyle, setLabelStyle] = useState<LabelStyle>({ text: "", font: "Bebas Neue", size: 1, color: "#ffffff", outline: { width: 2, color: "#000000" }, shadow: { offset: 0, blur: 0, color: "#000000" }, group: "", icon: "" });
  const [selectedLabel, setSelectedLabel] = useState<string | null>(null);
  // A pin or label the GM is dragging (FG): where it is now, until let go.
  const [labelDrag, setLabelDrag] = useState<{ id: string; x: number; y: number } | null>(null);
  const [hoveredPin, setHoveredPin] = useState<string | null>(null);
  const labelDragged = useRef(false);
  const [paintStyle, setPaintStyle] = useState<PaintStyle>({ color: "#c0392b", width: 6, alpha: 1, fill: null, fillAlpha: 0.4, group: "" });
  const [selectedFx, setSelectedFx] = useState<string | null>(null);
  const [selectedVfxProp, setSelectedVfxProp] = useState<string | null>(null);
  const vfxPropDrag = useRef<{ id: string; end: 1 | 2; startX: number; startY: number; origX: number; origY: number } | null>(null);
  // The FX tab's brush: how wide it paints an effect's area, in map pixels.
  const [fxBrush, setFxBrush] = useState(90);
  // Image layers: the one selected in the Images tab, and a move or resize under way.
  const [selectedTile, setSelectedTile] = useState<string | null>(null);
  const tileDrag = useRef<{ pointerId: number; id: string; mode: "move" | "resize"; start: Point; tile: MapTile } | null>(null);
  const [tileDraft, setTileDraft] = useState<MapTile | null>(null);
  const paintStroke = useRef<{ pointerId: number; points: number[]; fx?: string; mask?: boolean } | null>(null);
  const wallTraceRef = useRef<{ pointerId: number; tab: "walls" | "mask" | "regions" | "lights"; closed: boolean; points: number[] } | null>(null);
  const [wallTracePreview, setWallTracePreview] = useState<{ tab: "walls" | "mask" | "regions" | "lights"; points: number[] } | null>(null);
  const [hover, setHover] = useState<{ x: number; y: number } | null>(null);
  const [drawColor, setDrawColor] = useState<string | null>(null);
  const [stroke, setStroke] = useState<{ pointerId: number; points: number[]; shape?: DrawShape } | null>(null);
  // What the pen draws (kept on this screen), and a shape's handle being dragged.
  // FG's pointers: what is drawn now fades after a few seconds (an arrow, a circle, a cone shown to the table).
  const [fadeMode, setFadeMode] = useState(false);
  const [drawShape, setDrawShape] = useState<DrawShape>(() => {
    try {
      const kept = window.localStorage.getItem("kraken-draw-shape") as DrawShape | null;
      return kept && DRAW_SHAPES.some((item) => item.id === kept) ? kept : "free";
    } catch {
      return "free";
    }
  });
  return {
    editorOpen, setEditorOpen, editTab, setEditTab, editTool, setEditTool, wallKind, setWallKind, regionDraft,
    setRegionDraft, tplMove, setTplMove, buildRegionPayload, interiorRegionPayload, gridSnap, setGridSnap, boxDrag,
    wallDrag, setWallDrag, wallBox, setWallBox, picks, setPicks, pickDrag, setPickDrag, pickBox, setPickBox,
    pointSnap, setPointSnap, selectedWalls, setSelectedWalls, selectedLight, setSelectedLight, lightPreset,
    setLightPreset, lightStartOff, setLightStartOff, pending, setPending, maskMode, setMaskMode, maskBrush,
    setMaskBrush, labelStyle, setLabelStyle, selectedLabel, setSelectedLabel, labelDrag, setLabelDrag, hoveredPin,
    setHoveredPin, labelDragged, paintStyle, setPaintStyle, selectedFx, setSelectedFx, selectedVfxProp,
    setSelectedVfxProp, vfxPropDrag, fxBrush, setFxBrush, selectedTile, setSelectedTile, tileDrag, tileDraft,
    setTileDraft, paintStroke, wallTraceRef, wallTracePreview, setWallTracePreview, hover, setHover, drawColor, setDrawColor, stroke, setStroke, fadeMode, setFadeMode,
    drawShape, setDrawShape,
  };
}
