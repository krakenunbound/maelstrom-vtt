import { cssRect } from "../../ui/pageZoom";
import { useEffect } from "react";
import type { TableMap, TemplateAsk, MapToken } from "../../session/useSession";
import type { MapActions, Camera, Point, Menu } from "./mapTypes";
import { clampScale } from "./camera";
import { NO_PICKS, pickCount } from "./selection";
import type { useMapEditorState } from "./useMapEditorState";

// The GM's copied tokens (Ctrl+C), kept across scenes for a paste on another map.
const tokenClipboard: { items: { recordId: string | null; name: string; dx: number; dy: number }[] } = { items: [] };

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
};

export function useMapKeyboard({
  viewport, setCtrlHeld, tokens, selected, setSelected, setPicked, setMenu, templateAskRef,
  onTemplateDoneRef, setAim, actions, gm, mine, pointerOver, map, picked, pointerWorld, setCamera, canMove,
  size, sizeY, groupOf, gmSeat, editor,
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
      // Never hijack keys while a modal/command palette or another floating window has focus.
      if (document.querySelector("[data-quick-search], [data-shortcuts-modal], dialog[open], :popover-open")) return;
      const activeWin = (document.activeElement as HTMLElement | null)?.closest(".window");
      if (activeWin && activeWin.getAttribute("data-window") !== "map" && !pointerOver.current) return;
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
      if (gm && mod && editorOpen && editTab === "walls" && pointerOver.current && key === "a") {
        event.preventDefault();
        const allIds = (map.walls ?? []).map((wall) => wall.id);
        setEditTool("select");
        setSelectedWalls(allIds);
        return;
      }
      // The GM's select all, copy and paste of tokens (Foundry's), while the pointer is over the map
      // (so Ctrl+A in the chat still selects its words). Paste puts the copies at the pointer, as laid out.
      if (gm && mod && !editorOpen && pointerOver.current && ["a", "c", "v"].includes(key)) {
        if (key === "a") {
          event.preventDefault();
          setPicked(tokens.map((item) => item.id));
          setSelected(tokens[0]?.id ?? null);
        } else if (key === "c") {
          const list = picked.length ? tokens.filter((item) => picked.includes(item.id)) : token ? [token] : [];
          if (list.length) tokenClipboard.items = list.map((item) => ({ recordId: item.recordId ?? null, name: item.name, dx: item.x - list[0].x, dy: item.y - list[0].y }));
        } else if (tokenClipboard.items.length) {
          event.preventDefault();
          const at = pointerWorld.current;
          for (const item of tokenClipboard.items) actions.placeToken(item.recordId, at.x + item.dx, at.y + item.dy, item.name);
        }
        return;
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
      }
    };
    // The window the map is in: the main one, or its own on another monitor.
    const view = viewport.current?.ownerDocument.defaultView ?? window;
    view.addEventListener("keydown", onKey);
    return () => view.removeEventListener("keydown", onKey);
  }, [tokens, selected, picked, gm, gmSeat, size, sizeY, actions, editorOpen, editTab, selectedWalls, map.walls, editTool, picks]);
}
