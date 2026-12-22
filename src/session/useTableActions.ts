import { useCallback } from "react";
import { throwIntent } from "../dice/diceStore";
import type { CombatVfxEvent } from "../table/combatVfxPrefs";
import type { ReadAloud } from "./chatTypes";
import type { SendMessage } from "./requests";
import { type TableOptions } from "./tableTypes";

type TableActionsInput = {
  send: SendMessage;
  manualFor: (kind: string) => string;
  withManual: (kind: string, advantage: unknown, go: (manual?: number[]) => void) => void;
  setReadAloudNow: (reading: ReadAloud | null) => void;
};

export function useTableActions({
  send, manualFor, withManual, setReadAloudNow,
}: TableActionsInput) {
  // The calendar: the GM sets or moves the date; anyone writes notes on a day (calendar.cjs).
  // The GM reads boxed text aloud: to chat, and over the map as a bubble for everyone.
  const sendReadAloud = useCallback((text: string, title?: string) => send({ type: "read-aloud", text, title }), [send]);
  const revealChat = useCallback((msgId: string) => send({ type: "chat-reveal", msgId }), [send]);
  const rerollChat = useCallback((msgId: string, resource: "inspiration" | "luck-reroll" | "luck-plus") => send({ type: "roll-reroll", msgId, resource, ...throwIntent() }), [send]);
  const dismissReadAloud = useCallback(() => setReadAloudNow(null), []);
  const calendarOp = useCallback((message: Record<string, unknown>) => send({ type: "calendar", ...message }), [send]);
  // The clocks: the GM adds, ticks, changes, removes them; and sets the Score panel (clocks.cjs).
  const clocksOp = useCallback((message: Record<string, unknown>) => send({ type: "clocks", ...message }), [send]);
  // Forged in the Dark: a scoundrel's roll or sheet action (id), or the crew's and the Score panel's (id ""): electron/forged.cjs.
  const forgedAction = useCallback((id: string, action: string, args: Record<string, unknown> = {}) => send({ type: "forged", ...(id ? { id } : {}), action, args, ...throwIntent() }), [send]);
  // The Players window's controls (the GM's), a player's own presence, the GM's pause and view pull.
  const kickPlayer = useCallback((name: string, ban = false) => send({ type: "kick", name, ...(ban ? { ban: true } : {}) }), [send]);
  const unbanPlayer = useCallback((name: string) => send({ type: "bans", action: "unban", name }), [send]);
  const ringPlayer = useCallback((name: string) => send({ type: "ring", name }), [send]);
  // A player's own (afk, idle, hand), or with name the GM's for that player.
  const setPresence = useCallback((change: { afk?: boolean; idle?: boolean; hand?: boolean }, name?: string) => send({ type: "presence", ...change, ...(name ? { name } : {}) }), [send]);
  const pullView = useCallback((view: { x: number; y: number; width: number; height: number }) => send({ type: "view-pull", ...view }), [send]);
  const viewAs = useCallback((name: string) => send({ type: "playtest", preview: Boolean(name), as: name }), [send]);
  const setPaused = useCallback((paused: boolean) => send({ type: "table-options", options: { paused } }), [send]);
  // The combat tracker: every action goes to the host, which applies FG's rules.
  // The tracker's rolls are thrown from where they were asked for.
  // A cast from this screen may be asked to place its area's template first (place: the
  // map can); a power's own action key travels as castAction (a sheet's per-action Cast
  // buttons name it `action`, which would replace the tracker action itself).
  const ct = useCallback(
    (action: string, payload: Record<string, unknown> = {}) => {
      if (action === "cast") {
        const { action: castAction, ...rest } = payload;
        return send({ type: "ct", place: true, ...rest, action, ...(castAction ? { castAction } : {}), ...throwIntent() });
      }
      // A roll of the creature's own die (an attack, a save, a death save): manual dice asked first.
      if (["attack", "save", "death-save"].includes(action) && manualFor(action)) {
        const intent = throwIntent();
        withManual(action, payload.advantage, (manual) => send({ type: "ct", action, ...payload, ...(manual ? { manual } : {}), ...intent }));
        return true;
      }
      return send({ type: "ct", action, ...payload, ...throwIntent() });
    },
    [send],
  );
  const setTableOptions = useCallback((patch: Partial<TableOptions>) => send({ type: "table-options", options: patch }), [send]);
  const torchAction = useCallback((action: "relight" | "snuff", tokenId: string) => send({ type: "torch-action", action, tokenId }), [send]);
  // member: that character alone (FG's XP dropped on a PC); none: the party, split. reason: optional 1-2 sentence GM note.
  // The party sheet's GM actions; the host splits and posts them as FG does.
  const partyAwardXP = useCallback((xp: number, member?: string, reason?: string) => send({ type: "party-award-xp", xp, ...(member ? { member } : {}), ...(reason?.trim() ? { reason: reason.trim() } : {}) }), [send]);
  // FG's Party Attack: a d20 + bonus at each member's AC.
  const partyAttack = useCallback((bonus: number, secret = false) => send({ type: "party-attack", bonus, ...(secret ? { secret: true } : {}) }), [send]);
  const partyAward = useCallback((kind: "quests" | "encounters" | "awards" | "all", id?: string) => send({ type: "party-award", kind, id }), [send]);
  const partyAddAward = useCallback((spec: { reason: string; xp: number; member?: string; awardNow?: boolean }) => send({ type: "party-add-award", reason: spec.reason, xp: spec.xp, ...(spec.member ? { member: spec.member } : {}), ...(spec.awardNow ? { awardNow: true } : {}) }), [send]);
  const partyDistribute = useCallback(() => send({ type: "party-distribute" }), [send]);
  // FG's Sell (unassigned parcel items at a percent of their cost) and Identified / Identify All (no id).
  const partySell = useCallback((percent: number) => send({ type: "party-sell", percent }), [send]);
  const partyIdentify = useCallback((id: string, on = true) => send({ type: "party-identify", id, on }), [send]);
  const partyGroup = useCallback((kind: "check" | "save", attribute: string, cl: number) => send({ type: "party-group", kind, attribute, cl }), [send]);
  // The party sheet's group roll for every game: a check, save or skill; rolled now, or asked of the players.
  const partyRoll = useCallback((spec: { kind: "check" | "save" | "skill"; attribute?: string; skill?: string; dc?: number; mode: "roll" | "ask"; members?: string[] }) => send({ type: "party-group", ...spec }), [send]);

  return {
    sendReadAloud, revealChat, rerollChat, dismissReadAloud, calendarOp, clocksOp, forgedAction, kickPlayer, unbanPlayer, ringPlayer,
    setPresence, pullView, viewAs, setPaused, ct, setTableOptions, torchAction, partyAwardXP, partyAttack,
    partyAward, partyAddAward, partyDistribute, partySell, partyIdentify, partyGroup, partyRoll,
    theaterCommand: (payload: Record<string, unknown>) => send({ type: "theater", ...payload }),
    sendCombatVfxTest: (vfx: Partial<CombatVfxEvent>) => send({ type: "combat-vfx-test", vfx }),
    // The Effects list: apply, remove, update, snuff, relight; the GM's own: save, delete (electron/effects.cjs).
    effects: (action: string, payload: Record<string, unknown> = {}) => send({ type: "effects", action, ...payload }),
    // The party's watch order and formation (a player moves their own characters).
    partyOrder: (change: { action: "place" | "remove" | "watch" | "fill" | "rotate" | "clear"; id?: string; x?: number; y?: number; watch?: number; columns?: number; direction?: "left" | "right" }) => send({ type: "party-order", ...change }),
    // The party's stash: put a row of a character's gear in (put: character, key), or take an item out (take: id, character).
    partyStash: (change: { action: "put"; character: string; key: string } | { action: "take"; id: string; character: string }) => send({ type: "party-stash", ...change }),
  };
}
