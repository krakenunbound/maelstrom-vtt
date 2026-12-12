// What may be dropped on a creature (a token, a tracker row, a sheet, a party
// row), as FG's drops on a creature: a chat roll (damage by its type, healing,
// an attack against its defence, an effect line), a sheet's action (an attack,
// a damage roll, a spell: rolled against that creature only), or an entry from
// the Effects list. Shared by every drop target so they all behave the same.
import type { RollDrop } from "../ui/ChatDock";

export const ROLL_DRAG = "application/x-kraken-roll";
// A sheet's or combat tracker's action: { kind: "attack" | "damage" | "cast" | "use", recordId?, entryId?, weapon?, power?, ... }
export const ACTION_DRAG = "application/x-kraken-action";
// An ability/weapon/spell card from the Cards window.
export const CARD_DRAG_TYPE = "application/x-kraken-card";
// An Effects list entry: { preset } (a list id) or { effect: { label, duration, icon } }.
export const EFFECT_DRAG = "application/x-kraken-effect";
export const CREATURE_DROPS = [ROLL_DRAG, ACTION_DRAG, CARD_DRAG_TYPE, EFFECT_DRAG];
// A side's icon from the combat tracker (friend, neutral, foe), the GM's: dropped on a creature's tracker row or token, its side.
export const SET_FACTION_DRAG = "application/x-kraken-set-faction";

export type ActionDrop = {
  kind: "attack" | "damage" | "cast" | "use";
  recordId?: string;
  entryId?: string;
  weapon?: string;
  power?: string;
  action?: string;
  full?: boolean;
  mode?: string;
  slot?: number;
  item?: string;
};
// An item used on the creature it is dropped on (a potion dragged from the sheet's Supplies: bookkeeping's use).
let itemUser: ((recordId: string, item: string, to: DropTarget) => Promise<boolean>) | null = null;
export const setItemUser = (use: typeof itemUser) => {
  itemUser = use;
};
export type EffectDrop = { preset?: string; effect?: { label: string; duration?: number; icon?: string } };
// Where it lands: a tracker entry, a token or a character record.
export type DropTarget = { entryId?: string; tokenId?: string; recordId?: string };
type Senders = { ct: (action: string, payload?: Record<string, unknown>) => void; effects?: (action: string, payload?: Record<string, unknown>) => void; entryOfRecord?: (recordId: string) => string | undefined };

export const carriesCreatureDrop = (types: readonly string[]) => CREATURE_DROPS.some((type) => types.includes(type));

// Applies a drop to a creature. Returns false when the drag held none of these.
export function dropOnCreature(data: DataTransfer, to: DropTarget, send: Senders, gm: boolean): boolean {
  const read = <T>(type: string): T | null => {
    try {
      const raw = data.getData(type);
      return raw ? (JSON.parse(raw) as T) : null;
    } catch {
      return null;
    }
  };
  const effect = read<EffectDrop>(EFFECT_DRAG);
  if (effect && send.effects) {
    send.effects("apply", { to, ...(effect.preset ? { preset: effect.preset } : { effect: effect.effect }) });
    return true;
  }
  // A character record (a party row, a sheet) is hit through its tracker entry.
  const targetEntry = to.entryId ?? (to.recordId ? send.entryOfRecord?.(to.recordId) : undefined);
  const target = targetEntry ? { targetId: targetEntry } : { tokenId: to.tokenId };
  const roll = read<RollDrop>(ROLL_DRAG);
  if (roll && gm) {
    if (roll.kind === "effect" && roll.label && send.effects) send.effects("apply", { to, effect: { label: roll.label } });
    else if (roll.card && (roll.kind === "damage" || roll.kind === "heal")) send.ct("apply-card", { card: roll.card, ...target, mult: 1 });
    else send.ct("apply-roll", { ...target, roll });
    return true;
  }
  const action = read<ActionDrop>(ACTION_DRAG);
  if (action?.kind === "use") {
    if (action.recordId && action.item) itemUser?.(action.recordId, action.item, to);
    return true;
  }
  if (action) {
    // Only fire targeted drops onto creatures currently on the Combat Tracker so dropping onto a
    // non-CT token or party row never clears existing targets or wastes a spell slot untargeted.
    if (!targetEntry) return false;
    // FG's drop of an action on a creature (PC sheet, Cards button, or Monster CT attack/spell):
    // that creature becomes the only target, then the action rolls automatically.
    const source = action.entryId || (action.recordId ? send.entryOfRecord?.(action.recordId) : undefined);
    if (source) {
      send.ct("clear-targets", { id: source });
      send.ct("target", { sourceId: source, ...target, on: true });
    }
    const who = action.recordId ? { recordId: action.recordId } : { id: action.entryId };
    if (action.kind === "attack") send.ct("attack", { ...who, weapon: action.weapon, ...(action.full ? { full: true } : {}), ...(action.mode ? { mode: action.mode } : {}) });
    else if (action.kind === "damage") send.ct("damage-roll", { ...who, weapon: action.weapon });
    else if (action.kind === "cast") send.ct("cast", { ...who, power: action.power, ...(action.action ? { action: action.action } : {}), ...(action.slot ? { slot: action.slot } : {}) });
    return true;
  }
  const card = read<{ id?: string; recordId?: string; entryId?: string; kind?: string; name?: string; powerKey?: string; slot?: number; weapon?: string; item?: string; use?: boolean; spent?: boolean }>(CARD_DRAG_TYPE);
  if (card && card.recordId) {
    if (card.kind === "item" && card.use) {
      void itemUser?.(card.recordId, card.item || card.name || "", to).then(used => {
        if (used) window.dispatchEvent(new CustomEvent("kraken-item-used", { detail: { recordId: card.recordId, cardId: card.id } }));
      });
      return true;
    }
    if (card.kind === "spell" && !card.spent) {
      if (!targetEntry) return false;
      const source = card.entryId || send.entryOfRecord?.(card.recordId);
      if (source) {
        send.ct("clear-targets", { id: source });
        send.ct("target", { sourceId: source, ...target, on: true });
      }
      send.ct("cast", { recordId: card.recordId, power: card.powerKey || card.name, ...(card.slot ? { slot: card.slot } : {}) });
      window.dispatchEvent(new CustomEvent("kraken-card-used", { detail: card.id ?? "" }));
      return true;
    }
    if (card.kind === "weapon" && card.weapon) {
      if (!targetEntry) return false;
      const source = card.entryId || send.entryOfRecord?.(card.recordId);
      if (source) {
        send.ct("clear-targets", { id: source });
        send.ct("target", { sourceId: source, ...target, on: true });
      }
      send.ct("attack", { recordId: card.recordId, weapon: card.weapon });
      window.dispatchEvent(new CustomEvent("kraken-card-used", { detail: card.id ?? "" }));
      return true;
    }
  }
  return false;
}

// The drop handlers for an element that stands for a creature (a sheet's portrait).
type DropSession = { role: string | null; ct: Senders["ct"]; effects: NonNullable<Senders["effects"]>; combat: { entries: { id: string; recordId?: string | null }[] } };
export function creatureDrop(session: DropSession, to: DropTarget) {
  return {
    onDragOver: (event: { dataTransfer: DataTransfer; preventDefault: () => void }) => {
      if (carriesCreatureDrop([...event.dataTransfer.types])) event.preventDefault();
    },
    onDrop: (event: { dataTransfer: DataTransfer; preventDefault: () => void; stopPropagation: () => void }) => {
      if (!carriesCreatureDrop([...event.dataTransfer.types])) return;
      event.preventDefault();
      event.stopPropagation();
      dropOnCreature(event.dataTransfer, to, { ct: session.ct, effects: session.effects, entryOfRecord: (recordId) => session.combat.entries.find((item) => item.recordId === recordId)?.id }, session.role === "dm");
    },
  };
}
