import { cssRect } from "../../ui/pageZoom";
import { hasOpenDialogOrMenuPopover } from "../../ui/popoverSafe";
import { useEffect } from "react";
import type { TableMap, TemplateAsk, MapToken } from "../../session/useSession";
import type { MapActions, Camera, Point, Menu, Tool } from "./mapTypes";
import { clampScale } from "./camera";
import { NO_PICKS, pickCount } from "./selection";
import type { useMapEditorState } from "./useMapEditorState";

// The GM's copied tokens (Ctrl+C), kept across scenes for a paste on another map with full visual/tactical state.
type CopiedToken = { recordId: string | null; name: string; dx: number; dy: number; extra: Record<string, unknown> };
const tokenClipboard: { items: CopiedToken[] } = { items: [] };
function cloneTokenExtra(item: MapToken): Record<string, unknown> {
  return {
    squares: item.squares,
    ...(item.w ? { w: item.w, h: item.h } : {}),
    faction: item.faction,
    hidden: item.hidden,
    elevation: item.elevation,
    facing: item.facing,
    light: item.light,
    auras: item.auras,
    flipX: item.flipX,
    flipY: item.flipY,
    bar2: item.bar2,
    ...(item.artId ? { art: item.artId } : {}),
    ...(item.artScale ? { artScale: item.artScale } : {}),
    ...(item.unidentified ? { unidentified: item.unidentified } : {}),
  };
}

type MapKeyboardInput = {
  viewport: React.RefObject<HTMLDivElement | null>;
  setCtrlHeld: React.Dispatch<React.SetStateAction<boolean>>;
  tokens: MapToken[];
  selected: string | null;
  setSelected: React.Dispatch<React.SetStateAction<string | null>>;
  setPicked: React.Dispatch<React.SetStateAction<string[]>>;
  setMenu: React.Dispatch<React.SetStateAction<Menu | null>>;
  templateAskRef: React.RefObject<TemplateAsk | null>;
  onTemplateDoneRef: React.RefObject<() => void>;
  setAim: React.Dispatch<React.SetStateAction<Point | null>>;
  actions: MapActions;
  gm: boolean;
  mine: MapToken[];
  pointerOver: React.RefObject<boolean>;
  map: TableMap;
  picked: string[];
  pointerWorld: React.RefObject<{ x: number; y: number; }>;
  setCamera: React.Dispatch<React.SetStateAction<Camera>>;
  canMove: (token: { mine?: boolean; party?: boolean; }) => boolean;
  size: number;
  sizeY: number;
  groupOf: (token: MapToken) => MapToken[];
  gmSeat: boolean;
  editor: ReturnType<typeof useMapEditorState>;
  setTool?: React.Dispatch<React.SetStateAction<Tool>>;
};

export function useMapKeyboard({
  viewport, setCtrlHeld, tokens, selected, setSelected, setPicked, setMenu, templateAskRef,
  onTemplateDoneRef, setAim, actions, gm, mine, pointerOver, map, picked, pointerWorld, setCamera, canMove,
  size, sizeY, groupOf, gmSeat, editor, setTool,
}: MapKeyboardInput) {
  const {
    editorOpen, setPicks, editTab, setEditTool, setSelectedWalls, editTool, picks, selectedWalls,
  } = editor;
  useEffect(() => {
    const view = viewport.current?.ownerDocument.defaultView ?? window;
    const track = (event: KeyboardEvent) => setCtrlHeld(event.ctrlKey);
    const off = () => setCtrlHeld(false);
    view.addEventListener("keydown", track);
    view.addEventListener("keyup", track);
    view.addEventListener("blur", off);
    return () => {
      view.removeEventListener("keydown", track);
      view.removeEventListener("keyup", track);
      view.removeEventListener("blur", off);
    };
  }, []);

  // Keyboard: arrows move the selected token a square, Delete removes it (GM),
  // H hides or shows it (GM), Escape lets go.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (target && (target.closest("input, textarea, select") || target.isContentEditable)) return;
      if (!viewport.current?.offsetParent) return;
      // Never hijack keys while a modal/command palette, open menu popover, or another floating window has focus
      // (exclude non-interactive top-layer overlays like the always-open 3D DiceLayer popover).
      if (hasOpenDialogOrMenuPopover()) return;
      const doc = viewport.current?.ownerDocument ?? document;
      const activeWin = (doc.activeElement as HTMLElement | null)?.closest(".window");
      const activeKind = activeWin?.getAttribute("data-window");
      if (activeWin && activeKind !== "map" && activeKind !== "imageprep" && !pointerOver.current) return;
      const token = tokens.find((item) => item.id === selected);
      if (event.key === "Escape") {
        setSelected(null);
        setPicked([]);
        setPicks(NO_PICKS);
        setMenu(null);
        if (templateAskRef.current) {
          onTemplateDoneRef.current();
          setAim(null);
        }
        return;
      }
      // Ctrl+Z (map editor closed): the selected token's last move back; a player's own token if none is selected.
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "z" && !editorOpen && actions.undoMove) {
        const undoing = token && (gm || token.mine) ? token : gm ? null : mine.find((item) => item.undo);
        if (undoing?.undo) {
          event.preventDefault();
          actions.undoMove(undoing.id);
        }
        return;
      }
      const mod = event.ctrlKey || event.metaKey;
      const key = event.key.toLowerCase();
      if (gm && editorOpen && event.key === "Alt" && (editTab === "walls" || editTab === "mask" || editTab === "regions" || editTab === "lights")) {
        event.preventDefault();
        return;
      }
      if (gm && mod && editorOpen && editTab === "walls" && pointerOver.current && key === "a") {
        event.preventDefault();
        const allIds = (map.walls ?? []).map((wall) => wall.id);
        setEditTool("select");
        setSelectedWalls(allIds);
        return;
      }
      // The GM's select all, copy, paste and duplicate of tokens (Foundry/Owlbear), while the pointer is over the map.
      if (gm && mod && !editorOpen && pointerOver.current && ["a", "c", "v", "d"].includes(key)) {
        if (key === "a") {
          event.preventDefault();
          setPicked(tokens.map((item) => item.id));
          setSelected(tokens[0]?.id ?? null);
        } else if (key === "c") {
          const list = picked.length ? tokens.filter((item) => picked.includes(item.id)) : token ? [token] : [];
          if (list.length) tokenClipboard.items = list.map((item) => ({ recordId: item.recordId ?? null, name: item.name, dx: item.x - list[0].x, dy: item.y - list[0].y, extra: cloneTokenExtra(item) }));
        } else if (key === "v" && tokenClipboard.items.length) {
          event.preventDefault();
          const at = pointerWorld.current;
          for (const item of tokenClipboard.items) actions.placeToken(item.recordId, at.x + item.dx, at.y + item.dy, item.name, item.extra);
        } else if (key === "d") {
          const list = picked.length ? tokens.filter((item) => picked.includes(item.id)) : token ? [token] : [];
          if (list.length) {
            event.preventDefault();
            for (const item of list) actions.placeToken(item.recordId ?? null, item.x + size, item.y + sizeY, item.name, cloneTokenExtra(item));
          }
        }
        return;
      }
      // Single-key map tool shortcuts (V pan, M measure, P ping, D draw, T template) when map editor is closed.
      if (!mod && !event.altKey && !editorOpen && setTool) {
        const toolMap: Record<string, Tool> = { v: "pan", m: "measure", p: "ping", d: "draw", t: "template" };
        const nextTool = toolMap[key];
        if (nextTool && !(nextTool === "draw" && !gm && map.settings?.playerDrawing === false)) {
          event.preventDefault();
          setTool(nextTool);
          return;
        }
      }
      // + and - zoom about the middle of the view (Foundry's Zoom In / Zoom Out).
      if (!mod && (event.key === "+" || event.key === "=" || event.key === "-")) {
        const box = cssRect(viewport.current);
        if (!box) return;
        event.preventDefault();
        const factor = event.key === "-" ? 1 / 1.25 : 1.25;
        setCamera((current) => {
          const scale = clampScale(current.scale * factor);
          const midX = box.width / 2;
          const midY = box.height / 2;
          return { scale, x: midX - ((midX - current.x) / current.scale) * scale, y: midY - ((midY - current.y) / current.scale) * scale };
        });
        return;
      }
      // Arrows, or the number pad with its diagonals (7 9 1 3), whatever Num Lock says.
      const step =
        { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[event.key] ??
        { Numpad7: [-1, -1], Numpad8: [0, -1], Numpad9: [1, -1], Numpad4: [-1, 0], Numpad6: [1, 0], Numpad1: [-1, 1], Numpad2: [0, 1], Numpad3: [1, 1] }[event.code];
      // Map editor, Select or Box tool: arrow keys nudge what is picked (1 px, Shift = 10 px).
      if (step && gm && editorOpen && (editTool === "pick" || editTool === "marquee") && pickCount(picks) > 0 && actions.wall && !mod) {
        event.preventDefault();
        const px = event.shiftKey ? 10 : 1;
        actions.wall("move-items", { ...picks, dx: step[0] * px, dy: step[1] * px });
        return;
      }
      // Map Editor → Walls: arrow keys nudge selected walls (1 px, Shift = 10 px) for pixel-perfect re-alignment.
      if (step && gm && editorOpen && editTab === "walls" && selectedWalls.length > 0 && actions.wall && !mod) {
        event.preventDefault();
        const px = event.shiftKey ? 10 : 1;
        actions.wall("move", { ids: selectedWalls, dx: step[0] * px, dy: step[1] * px });
        return;
      }
      // Nothing of this seat's selected: the keys pan the map (Foundry's Pan).
      if (step && (!token || !canMove(token))) {
        if (mod) return;
        event.preventDefault();
        setCamera((current) => ({ ...current, x: current.x + step[0] * 120, y: current.y + step[1] * 120 }));
        return;
      }
      if (!token || !canMove(token)) return;
      if (step) {
        event.preventDefault();
        const group = picked.includes(token.id) ? tokens.filter((item) => picked.includes(item.id) && canMove(item)) : [];
        if (group.length > 1 && actions.moveTokens) actions.moveTokens(group.map((item) => ({ id: item.id, x: item.x + step[0] * size, y: item.y + step[1] * sizeY })), true);
        else actions.moveToken(token.id, token.x + step[0] * size, token.y + step[1] * sizeY, true);
      } else if (gm && (event.key === "Delete" || event.key === "Backspace")) {
        // The picked tokens together (Shift+click, the box, Ctrl+A), else the selected one.
        for (const item of groupOf(token)) actions.removeToken(item.id);
        setSelected(null);
        setPicked([]);
      } else if (gm && event.key.toLowerCase() === "h") {
        for (const item of groupOf(token)) actions.updateToken(item.id, { hidden: !token.hidden });
      } else if (!mod && !event.altKey && (key === "q" || key === "e")) {
        // Non-wheel token rotation (Q = -45°, E = +45°; Shift = 15° fine step).
        event.preventDefault();
        const delta = (event.shiftKey ? 15 : 45) * (key === "q" ? -1 : 1);
        for (const item of groupOf(token)) actions.updateToken(item.id, { facing: (((item.facing ?? 0) + delta) % 360 + 360) % 360 });
      }
    };
    // The window the map is in: the main one, or its own on another monitor.
    const view = viewport.current?.ownerDocument.defaultView ?? window;
    view.addEventListener("keydown", onKey);
    return () => view.removeEventListener("keydown", onKey);
  }, [tokens, selected, picked, gm, gmSeat, size, sizeY, actions, editorOpen, editTab, selectedWalls, map.walls, editTool, picks]);
}
