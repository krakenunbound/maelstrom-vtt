import { useCallback, useEffect } from "react";
import { throwIntent } from "../dice/diceStore";
import { setItemUser, type DropTarget } from "../effects/drops";
import type { createItemUses } from "./itemUses";
import type { createSessionRequests, SendMessage } from "./requests";
import { type RecordInput, type RecordPatch, type ContentRequest, type TableRecord } from "./recordTypes";

type RecordOperationsInput = {
  requests: ReturnType<typeof createSessionRequests>;
  itemUses: ReturnType<typeof createItemUses>;
  stateRef: React.RefObject<{ records: Record<string, TableRecord> }>;
  socketRef: React.RefObject<WebSocket | null>;
  send: SendMessage;
  withManual: (kind: string, advantage: unknown, go: (manual?: number[]) => void) => void;
};

export function useRecordOperations({
  requests, socketRef, send, withManual, itemUses, stateRef,
}: RecordOperationsInput) {
  // The creation wizard's character: the host builds it and answers with its id.
  const buildCharacter = useCallback((spec: unknown, owner = "") => {
    return requests.id({ type: "build-character", spec, owner });
  }, []);

  // Traveller's character wizard (the GM's KrakenCharWizardMGT2, run on the host): start, call its steps, build.
  const lifeAction = useCallback((body: { action: "start" | "view" | "call" | "details" | "build" | "cancel"; name?: string; fn?: string; args?: unknown[]; build?: unknown }) => {
    return requests.request({ type: "mgt2-life", ...body }).then(reply => ({ id: String(reply.id ?? ""), life: reply.life ?? null }));
  }, []);

  // Starships (the 2d6 games): the GM makes one from a design; its sheet's edits (a player takes a station).
  const shipAction = useCallback((body: { action: "create"; name: string; design: string } | { action: "edit"; id: string; changes: { path: string; value: unknown }[] }) => {
    return requests.id({ type: "starship", ...body });
  }, []);

  // The GM's account controls: list, create (name, password), password (a new one), remove.
  const accountAction = useCallback((input: { action: "list" | "create" | "password" | "remove"; name?: string; password?: string }) => {
    const socket = socketRef.current;
    if (socket && socket.readyState === WebSocket.OPEN) socket.send(JSON.stringify({ type: "accounts", ...input }));
  }, []);

  // FG's Character Selection: take a character no one holds; it becomes this seat's.
  // The GM's say over a character: give it to a player, release it (players may look it over and take it), or keep it.
  const characterOwner = useCallback((id: string, action: "give" | "release" | "keep", player = "") => {
    return requests.id({ type: "character-owner", id, action, player });
  }, []);
  const takeCharacter = useCallback((id: string) => {
    return requests.id({ type: "take-character", id });
  }, []);

  // A character file from another table (Kraken, FG, Foundry, Roll20): the host reads it.
  const importCharacter = useCallback((text: string, owner = "", source = "auto") => {
    return requests.id({ type: "character-import", text, owner, source });
  }, []);

  // Record changes go to the host, which answers with the record's id or why not.
  const op = useCallback(
    (message: { op: "create"; input: RecordInput; blank?: boolean } | { op: "update"; id: string; patch: RecordPatch; replace?: boolean } | { op: "delete"; id: string }) => {
      return requests.id({ type: "op", ...message });
    },
    [],
  );
  // The campaign's content (electron/content.cjs): copies, story, tables, identifying, encounters,
  // parcels, quests; the host answers with what it made or did, or why not.
  const content = useCallback(<T = unknown,>(type: ContentRequest, body: Record<string, unknown>) => {
    return requests.request({ ...body, type }).then(reply => reply.result as T);
  }, []);

  // The walk a dragged token would take there (the host's: a player is never sent the walls): square centres round
  // the walls, or the straight line.
  const tokenRoute = useCallback((id: string, x: number, y: number) => {
    return requests.request({ type: "token-route", id, x, y }).then(reply => reply.result as { points: { x: number; y: number }[]; routed: boolean; blocked?: boolean });
  }, []);

  // A SIEGE check for a character; the host rolls it and posts the result.
  const siegeCheck = useCallback((id: string, attribute: string, cl = 0, save = false, extra?: { label?: string; bonus?: number; addLevel?: boolean; kind?: string; skill?: string; dc?: number; advantage?: string }) => {
    const socket = socketRef.current;
    if (!socket || socket.readyState !== WebSocket.OPEN) return;
    const intent = throwIntent();
    withManual(extra?.kind ?? (save ? "save" : "check"), extra?.advantage, (manual) => socketRef.current?.readyState === WebSocket.OPEN && socketRef.current.send(JSON.stringify({ type: "siege-check", id, attribute, cl, ...(save ? { label: `${attribute[0].toUpperCase()}${attribute.slice(1)} save` } : {}), ...(extra ?? {}), ...(manual ? { manual } : {}), ...intent })));
  }, []);

  // Dual class or reclass at a level up (the Adventurer's Backpack).
  const changeClass = useCallback((id: string, mode: "dual" | "reclass", className: string) => {
    const socket = socketRef.current;
    if (socket && socket.readyState === WebSocket.OPEN) socket.send(JSON.stringify({ type: "class-change", id, mode, className }));
  }, []);

  // Ironsworn and Starforged: a character's moves, tracks and assets (id), or the oracles, Delve's sites and the
  // tracker's foes (no id). The host does it (electron/ironsworn.cjs) and answers with what happened.
  const ironsworn = useCallback((action: string, id = "", args: Record<string, unknown> = {}) => {
    return requests.action({ type: "ironsworn", id, action, args, ...throwIntent() });
  }, []);
  // Bookkeeping (electron/bookkeeping.cjs): a character's ammunition picked up, an item used (on whom),
  // a ration eaten, skins filled, a pack opened, an item put in a container; answered with what happened.
  const bookkeeping = useCallback((id: string, action: string, args: Record<string, unknown> = {}) => {
    const message = { type: "bookkeeping", id, action, args, ...throwIntent() };
    if (action !== "use") return requests.action(message);
    const key = String(args.item ?? "");
    const character = stateRef.current.records[id];
    const inventory = character?.data.inventorylist as Record<string, { name?: string }> | undefined;
    const label = `${character?.name ?? "Character"}’s ${inventory?.[key]?.name || "item"}`;
    return itemUses.send(id, key, label, receipt => requests.action({ ...message, receipt }));
  }, [requests, itemUses, stateRef]);
  // Cards and token drops have no status line of their own. The session shows
  // the refusal or reconnect outcome, and only a confirmed use should flash.
  const consumeItem = useCallback((id: string, item: string, to?: DropTarget) =>
    bookkeeping(id, "use", { item, to }).then(() => true, () => false), [bookkeeping]);
  // A rest by the game's rules: a character's (id), or the GM's whole party (id null).
  const rest = useCallback((id: string | null, kind: string, args: { hitDice?: number } = {}) => {
    return requests.action({ type: "rest", ...(id ? { id } : {}), args: { kind, ...(id ? {} : { party: true }), ...args }, ...throwIntent() });
  }, []);
  // Declarative custom pack action (game.json actions.sheetActions).
  const packAction = useCallback((id: string | null, action: string, args: Record<string, unknown> = {}) => {
    return requests.action({ type: "pack-action", ...(id ? { id } : {}), action, args, ...throwIntent() });
  }, []);
  useEffect(() => {
    setItemUser(consumeItem);
    return () => setItemUser(null);
  }, [consumeItem]);
  // Cairn: rest, Fatigue, spells, Scars, Growth (the host does it: electron/cairn.cjs).
  const cairnAction = useCallback((id: string, action: string, args: Record<string, unknown> = {}) => {
    const socket = socketRef.current;
    if (!socket || socket.readyState !== WebSocket.OPEN) return Promise.reject(new Error("Not connected."));
    socket.send(JSON.stringify({ type: "cairn", id, action, args, ...throwIntent() }));
    return Promise.resolve();
  }, []);
  // Fate: a character's rolls, invokes, fate points, stress, consequences and
  // milestones (id), or the table's own (no id: the scene's aspects, the GM's pool).
  const fateAction = useCallback((id: string | null, action: string, args: Record<string, unknown> = {}) => {
    const socket = socketRef.current;
    if (!socket || socket.readyState !== WebSocket.OPEN) return Promise.reject(new Error("Not connected."));
    socket.send(JSON.stringify({ type: "fate", ...(id ? { id } : {}), action, args, ...throwIntent() }));
    return Promise.resolve();
  }, []);
  // Apeira Astra: experience spent on a skill's next level or a characteristic +1 (the host checks the cost).
  const improveCharacter = useCallback((id: string, what: { skill?: string; attribute?: string }) => {
    const socket = socketRef.current;
    if (!socket || socket.readyState !== WebSocket.OPEN) return Promise.reject(new Error("Not connected."));
    socket.send(JSON.stringify({ type: "character-improve", id, ...what }));
    return Promise.resolve();
  }, []);
  // Apeira Astra: Marks and tricks (award / take: the GM's; learn: the player's, a trick with an unspent Mark; forget: the GM's correction).
  const markCharacter = useCallback((id: string, action: "award" | "learn" | "forget" | "take", trick = "") => {
    const socket = socketRef.current;
    if (!socket || socket.readyState !== WebSocket.OPEN) return Promise.reject(new Error("Not connected."));
    socket.send(JSON.stringify({ type: "character-mark", id, action, ...(trick ? { trick } : {}) }));
    return Promise.resolve();
  }, []);
  // choices (5E, the level up dialog): hit points rolled or fixed, a subclass, an Ability Score Improvement or a feat.
  const levelUp = useCallback((id: string, packageKey?: string, choices?: { hp?: "roll" | "average"; subclass?: string; asi?: Record<string, number>; feat?: string; expertise?: string[]; spells?: string[] }) => {
    const socket = socketRef.current;
    if (!socket || socket.readyState !== WebSocket.OPEN) return;
    socket.send(JSON.stringify({ type: "level-up", id, ...(packageKey ? { package: packageKey } : {}), ...(choices ? { choices } : {}) }));
  }, []);

  return {
    buildCharacter, lifeAction, shipAction, accountAction, characterOwner, takeCharacter, importCharacter,
    op, content, tokenRoute, siegeCheck, changeClass, ironsworn, bookkeeping, consumeItem, rest, packAction, cairnAction, fateAction,
    improveCharacter, markCharacter, levelUp,
    // The character sheet: fields typed on it (the host works the numbers out again).
    editCharacter: (id: string, changes: { path: string; value: unknown }[]) => send({ type: "character-edit", id, changes }),
    // A record dropped on the sheet (FG's sheet drop): a race or class, a spell, an item.
    dropOnCharacter: (id: string, recordId: string) => send({ type: "character-drop", id, recordId }),
  };
}
