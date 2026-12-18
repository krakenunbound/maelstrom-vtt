import { useCallback } from "react";
import { speakingAs } from "../ui/chat/voice";
import type { MapToken, SceneLightRecord, TableMap } from "./mapState";
import type { SendMessage } from "./requests";

type MapActionsInput = {
  send: SendMessage;
  setMap: React.Dispatch<React.SetStateAction<TableMap>>;
};

export function useMapActions({
  send, setMap,
}: MapActionsInput) {
  // Map actions. The host decides (walls, ownership) and sends everyone their view.
  const placeToken = useCallback((recordId: string | null, x?: number, y?: number, name?: string, extra?: Record<string, unknown>) => {
    send({ type: "token-place", recordId, x, y, name, ...(extra ?? {}) });
  }, [send]);
  const moveToken = useCallback((id: string, x: number, y: number, snap = true, via?: { x: number; y: number }[]) => {
    if (!Number.isFinite(x) || !Number.isFinite(y)) return;
    setMap((current) => ({ ...current, tokens: current.tokens.map((token) => (token.id === id ? { ...token, x, y } : token)) }));
    send({ type: "token-move", id, x, y, snap, ...(via?.length ? { via } : {}) });
  }, [send]);
  // A group dragged together: each token to its own place, in one message.
  const moveTokens = useCallback((moves: { id: string; x: number; y: number }[], snap = true) => {
    const at = new Map(moves.map((move) => [move.id, move]));
    setMap((current) => ({ ...current, tokens: current.tokens.map((token) => (at.has(token.id) ? { ...token, x: at.get(token.id)!.x, y: at.get(token.id)!.y } : token)) }));
    send({ type: "token-move", moves, snap });
  }, [send]);
  const removeToken = useCallback((id: string) => send({ type: "token-remove", id }), [send]);
  const updateToken = useCallback(
    (id: string, patch: Partial<Pick<MapToken, "name" | "hidden" | "squares" | "faction" | "owner" | "vision" | "facing" | "unidentified" | "senses" | "elevation" | "flipX" | "flipY" | "locked" | "auras" | "bar2">> & { light?: string | MapToken["light"]; artScale?: number | null; forRecord?: boolean }) => send({ type: "token-update", id, patch }),
    [send],
  );
  const updateSettings = useCallback((patch: import("../table/SceneSettings").SceneSettingsPatch) => send({ type: "scene-settings", patch }), [send]);
  // fade: FG's pointer, gone after a few seconds.
  const draw = useCallback((points: number[], color: string | null, width: number, shape?: string, fade?: boolean) => send({ type: "draw", points, ...(color ? { color } : {}), width, ...(shape && shape !== "free" ? { shape } : {}), ...(fade ? { fade: true } : {}) }), [send]);
  // A shape's two points moved (its handles dragged): the drawer's own, or the GM's any.
  const updateDrawing = useCallback((id: string, points: number[]) => send({ type: "draw-update", id, points }), [send]);
  const eraseDrawing = useCallback((id: string) => send({ type: "draw-erase", id }), [send]);
  const clearDrawings = useCallback(() => send({ type: "draw-clear" }), [send]);
  // Death markers: the GM removes one (right-click) or clears them all.
  const removeDeathMarker = useCallback((id: string) => send({ type: "death-marker", action: "remove", id }), [send]);
  const clearDeathMarkers = useCallback(() => send({ type: "death-marker", action: "clear" }), [send]);
  // The GM's map editor: walls and undo.
  const wall = useCallback((action: string, payload: Record<string, unknown> = {}) => send({ type: "wall", action, ...payload }), [send]);
  const mapUndo = useCallback(() => send({ type: "map-undo" }), [send]);
  // The GM's image window: closed, or a play test (a test token, the players' view) on or off.
  const prepClose = useCallback(() => send({ type: "prep-close" }), [send]);
  const playtest = useCallback(
    (on: boolean, at?: { x: number; y: number }, opts?: { lamp?: string; vision?: number; ambient?: string; place?: boolean }) =>
      send({ type: "playtest", on, ...(at ? { at } : {}), ...(opts ?? {}) }),
    [send],
  );
  // The player vision preview (the players' view of the GM's map, or a single token's eyes), and the table map shared or not.
  const visionPreview = useCallback((on: boolean, tokenId?: string) => send({ type: "playtest", preview: on, ...(tokenId !== undefined ? { tokenId } : {}) }), [send]);
  const shareTableMap = useCallback((on: boolean) => send(on ? { type: "map-share" } : { type: "scene-share", on: false }), [send]);
  const mask = useCallback((action: string, payload: Record<string, unknown> = {}) => send({ type: "mask", action, ...payload }), [send]);
  const paint = useCallback((payload: Record<string, unknown>) => send({ type: "draw", ...payload }), [send]);
  const fx = useCallback((action: string, payload: Record<string, unknown> = {}) => send({ type: "fx", action, ...payload }), [send]);
  const tile = useCallback((action: string, payload: Record<string, unknown> = {}) => send({ type: "tile", action, ...payload }), [send]);
  const label = useCallback((action: string, payload: Record<string, unknown> = {}) => send({ type: "label", action, ...payload }), [send]);
  const mapGroup = useCallback((action: string, payload: Record<string, unknown> = {}) => send({ type: "map-group", action, ...payload }), [send]);
  const placeLight = useCallback((light: Partial<SceneLightRecord> & { preset?: string }) => send({ type: "light-place", light }), [send]);
  const updateLight = useCallback((id: string, patch: Partial<SceneLightRecord>) => send({ type: "light-update", id, patch }), [send]);
  const removeLight = useCallback((id: string) => send({ type: "light-remove", id }), [send]);
  // as: who opens it (the character spoken as in chat), for the host's line "<as> opens the door".
  const setDoor = useCallback((id: string, state?: number) => send({ type: "door", id, state, as: speakingAs.get() || undefined }), [send]);
  const setDoorDefault = useCallback((id: string, state: number) => send({ type: "door-default", id, state }), [send]);
  const setDoorKind = useCallback((id: string, kind: string) => send({ type: "door-kind", id, kind }), [send]);
  const setDoorSounds = useCallback((id: string, sounds: { open?: string; close?: string }) => send({ type: "door-sounds", id, ...sounds }), [send]);
  const setSight = useCallback((on: boolean) => send({ type: "sight", on }), [send]);
  const setLocked = useCallback((on: boolean) => send({ type: "lock", on }), [send]);
  const ping = useCallback((x: number, y: number, alert?: boolean) => send({ type: "ping", x, y, ...(alert ? { alert: true } : {}) }), [send]);
  // This seat's ruler as it is drawn (none: let go), for the other seats on the map.
  const ruler = useCallback((points: number[]) => send({ type: "ruler", points }), [send]);
  // The GM: forget what a player (or everyone: "") has explored of this scene.
  const resetExplored = useCallback((player: string) => send({ type: "explored-reset", player }), [send]);
  // Undo a token's last move (Ctrl+Z); the GM's yes or no to moves asked for while movement is locked.
  const undoMove = useCallback((id: string) => send({ type: "token-undo", id }), [send]);
  // The GM's sounds placed on the map (add, update, remove).
  const mapSound = useCallback((action: string, payload: Record<string, unknown> = {}) => send({ type: "map-sound", action, ...payload }), [send]);
  // A trap: its rolls, applied, let go (tokenId), shown to the players or hidden (region, on); a secret door found.
  const trap = useCallback((action: string, payload: Record<string, unknown> = {}) => send({ type: "trap", action, ...payload }), [send]);
  // Tabletop Map Editor Regions tab (add, update, remove).
  const region = useCallback((action: string, payload: Record<string, unknown> = {}) => send({ type: "map-region", action, ...payload }), [send]);
  const doorFound = useCallback((id: string, on: boolean) => send({ type: "door-found", id, on }), [send]);
  const approveMoves = useCallback((ids: string[] | "all", accept: boolean) => send({ type: "move-approve", ...(ids === "all" ? { all: true } : { ids }), accept }), [send]);
  // The GM: the map opens on every player's screen.
  // to: only these players (FG's share with chosen players); none: everyone.
  const shareMap = useCallback((to?: string[]) => send({ type: "map-share", ...(to?.length ? { to } : {}) }), [send]);

  return {
    placeToken, moveToken, moveTokens, removeToken, updateToken, updateSettings, draw, updateDrawing,
    eraseDrawing, clearDrawings, removeDeathMarker, clearDeathMarkers, wall, mapUndo, prepClose, playtest,
    visionPreview, shareTableMap, mask, paint, fx, tile, label, mapGroup, placeLight, updateLight,
    removeLight, setDoor, setDoorDefault, setDoorKind, setDoorSounds, setSight, setLocked, ping, ruler, resetExplored,
    undoMove, mapSound, trap, region, doorFound, approveMoves, shareMap,
    // Area templates by hand (the map toolbar's Area template tool): place, move, remove, clear.
    template: (action: string, payload: Record<string, unknown> = {}) => send({ type: "template", action, ...payload }),
  };
}
