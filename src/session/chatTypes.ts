export type RollTerm =
  | { kind: "number"; sign: number; value: number }
  | { kind: "dice"; sign: number; count: number; sides: number; rolls: number[]; kept: boolean[]; sum: number };

// What the modifier stack added to a roll (its slots and keys), listed on the card.
export type RollMod = { label: string; value?: number; key?: string };
export type RollResult = { formula: string; label: string; total: number; terms: RollTerm[]; tag?: string; result?: string; outcomeLabel?: string; outcomeTone?: string; displayTotal?: number; luckBonus?: number; diceBadges?: { label: string; value: string | number; chosen?: boolean }[]; target?: string; against?: number; by?: string; card?: string; apply?: DamageCard; mods?: RollMod[]; links?: { class: string; recordname: string; name: string }[]; tableName?: string; tableText?: string; tableColumns?: { label?: string; text: string }[] };

// The seat's modifier stack (FG's modifier box): up to six labelled numbers, their total, and the keys on (ADV, Cover...).
// mode: who sees this seat's rolls (the chat bar's roll mode, kept by the host).
export type ModifierStack = { slots: { label: string; value: number }[]; keys: string[]; total: number; mode?: RollMode };

// A damage or healing roll's card (combat.cjs landOn): each creature it landed on, what it took
// after its save and resistances, the multiplier the GM chose (null: waiting, autoApply off).
export type DamageCard = { kind: "damage" | "heal"; type: string; name: string; total: number; auto: boolean; targets: { id: string; name: string; base?: number; taken: number; mult: number | "heal" | null; note?: string; save?: string; hidden?: boolean }[] };

// kind: what the line is (FG's chat commands): said, an emote, an action, out of character, the GM's story, a mood.
export type ChatKind = "say" | "emote" | "action" | "ooc" | "story" | "mood" | "readaloud";
export type ChatVote = { id: string; question: string; yes: string[]; no: string[] };

// A ready check (the GM's /readycheck): the players still away (waiting), those who answered I'm back, and whether it is open.
export type ChatReady = { id: string; waiting: string[]; back: string[]; open: boolean };
export type ChatKritApproval = {
  id: string;
  kind: "crit" | "fumble";
  title: string;
  attacker: string;
  target: string | null;
  weapon: string;
  lines: string[];
  proposed: string[];
  status: "pending" | "applied" | "substituted" | "skipped";
  revealed: boolean;
  applied?: string[];
};
export type ChatLine = {
  msgId?: string;
  id: string;
  from: string;
  text: string;
  at: number;
  roll?: RollResult;
  secret?: boolean;
  shownTo?: string;
  tower?: boolean;
  revealed?: boolean;
  gm?: boolean;
  kind?: ChatKind;
  mood?: string;
  to?: string[];
  self?: boolean;
  // Spoken in a language (FG's chat language): its sounds for a seat whose characters do not know it, and (the GM's) who understood.
  lang?: string;
  garbled?: boolean;
  understood?: string[];
  vote?: ChatVote;
  ready?: ChatReady;
  // Local-only or GM-only DM approval card for a critical hit or fumble ("Ask DM first").
  kritApproval?: ChatKritApproval;
  // Shown on this screen only (/help, /info): never sent.
  local?: boolean;
  // Read aloud: where the words are from (a page, a story).
  title?: string;
  // A link on the line (anything dropped into the chat's entry): opened with a click, dragged on.
  link?: QuickSlot;
  // The GM's Share (FG's): a record's words, as the players know it.
  share?: { name: string; type: string; text: string };
  // The record that speaks (a character, or a creature the GM speaks or rolls as): its portrait.
  recordId?: string;
  // A player speaking as themselves: their character, whose token shows beside the line.
  iconRecord?: string;
  // Ask the players (a party roll): who rolls, and what each rolled.
  prompt?: ChatPrompt;
  // Natural 20 cheer audio category: player roll ("player"), monster/enemy roll ("monster"), or omitted (plain DM roll, silent).
  naturalCheer?: "player" | "monster";
};

// A party roll the GM asked the players for (FG's party sheet roll, as a card each owner clicks).
export type ChatPrompt = { id: string; kind: string; attribute?: string; skill?: string; dc?: number; label: string; rows: { id: string; name: string; owner: string; total?: number; success?: boolean | null }[]; done?: boolean };

// The GM's read-aloud, shown over the map as a speech bubble for everyone.
export type ReadAloud = { text: string; title: string; at: number };

// Who sees a roll (Foundry's roll modes): everyone, the GM and you, the GM alone, you alone.
export type RollMode = "public" | "gm" | "blind" | "self";
export type ChatSend = { kind?: ChatKind; mood?: string; to?: string[]; as?: string; link?: QuickSlot; share?: boolean; lang?: string };

// A link: anything that can be clicked or dragged in Kraken, and dropped on a
// quick slot, into a note or a story: a book (at a page), a picture or map,
// a character's sheet, a sound, a note.
export type QuickSlot =
  | { kind: "book"; book: string; page?: string; label: string }
  | { kind: "picture"; book: string; file: string; label: string }
  | { kind: "sheet"; record: string; label: string }
  | { kind: "sound"; sound: string; soundKind: string; label: string }
  | { kind: "note"; record: string; label: string }
  // A record in the campaign's lists (an NPC, an item, a spell...).
  | { kind: "record"; record: string; label: string }
  // Dice held in the hand (3d6, 1d20+2): rolled with a click.
  | { kind: "dice"; formula: string; label: string }
  // A chat line run again with a click (/roll 4d6k3, /emote ..., or words said).
  | { kind: "macro"; text: string; label: string }
  // A window of the desktop (Cards, Notes, the party sheet, the combat tracker...): opened with a click.
  | { kind: "window"; window: string; title: string; payload?: string; label: string }
  // A map: an adventure's scene (a book's maps, the GM's own map), back on the table with a click (the GM's).
  | { kind: "scene"; adventure: string; scene: string; label: string };
export type KrakenLink = QuickSlot;
