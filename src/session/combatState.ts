import type { TokenHealth, TrackedEffect } from "./mapState";

export type CombatEntry = {
  // Its reaction and opportunity attacks spent this round (reset at start of turn).
  reacted?: boolean;
  aooUsed?: number;
  aooMax?: number;
  // The GM's: an NPC's actions marked used (FG 5E's [USED]; a recharge power rolls back).
  spent?: string[];
  // 5E: death saves of a Dying character.
  deathsaves?: { success: number; failure: number };
  id: string;
  recordId: string | null;
  tokenId: string | null;
  name: string;
  faction: "friend" | "neutral" | "foe" | "none";
  initresult: number;
  /** Card-based initiative label (e.g., "A♠", "Joker ★"). */
  initCard?: string;
  /** Custom ruleset pack: declarative tracker.columns values. */
  customCols?: { label: string; value: string; color?: string }[];
  init?: number;
  hidden: boolean;
  owner: string;
  mine: boolean;
  // Its status words (empty when the GM's Settings show players none of a creature's health).
  health: TokenHealth;
  // What is left of its hit points, 0..1 (a bar, when the Settings show players a bar).
  bar?: number;
  // Active concentration spell name (PC or NPC), shown on the tracker row.
  concentrating?: string;
  // Delaying (the row's Delay), out of the order until its Act now.
  delayed?: boolean;
  hp?: number;
  wounds?: number;
  temp?: number;
  ac?: number;
  effects: TrackedEffect[];
  targets: string[];
  attacks?: { key: string; name: string; bonus: number; bonuses?: number[]; thaco?: number; damage: string }[];
  /** AD&D 2E and Basic Fantasy: the level this character turns undead at. */
  turns?: number;
  /** Basic Fantasy: a monster's morale score (the GM's view). */
  morale?: number;
  /** A starship (the 2d6 games): its weapons and who mans them. */
  ship?: { record: string; thrust: number; criticals: Record<string, number>; weapons: { key: string; name: string; damage: string; range: string; gunner: string; gunnerName: string; mine: boolean; disabled: boolean }[] };
  powers?: { key: string; name: string; uses: number; used: number; damage: string; save: string }[];
  /** Cairn: STR now and its maximum, a detachment, a lost first turn. */
  cairn?: { str: number; max: number; detachment: number; lostTurn: number };
  /** Ironsworn and Starforged: a foe's rank, progress (ticks) and harm; a character's initiative (in control), momentum, health and spirit. */
  iron?: { rank?: string; ticks?: number; harm?: number; defeated?: boolean; control?: boolean; momentum?: number; health?: number; spirit?: number };
  /** Fate: stress boxes, consequences, a hit waiting to be absorbed (its options), taken out or conceded. */
  fate?: FateEntry;
};
export type FateEntry = {
  out: string;
  tracks?: { key: string; label: string; boxes: { value: number; marked: boolean }[] }[];
  consequences?: { key: string; label: string; value: number; text: string }[];
  pending?: { shifts: number; track: string; by: string; options: { index: number; words: string; box: number; consequences: string[] }[] };
  fatepoints?: number;
  kind?: string;
  aspects?: string[];
  taken: number;
};
export type CombatView = { round: number; active: string | null; deckCount?: number; entries: CombatEntry[]; timer?: TurnTimer };

// The turn timer (the table option turnTimer): the seconds a turn has and the milliseconds left as the host sent it;
// endsAt is this browser's own clock, set as the message arrives (no two clocks need agree).
export type TurnTimer = { seconds: number; left: number; endAtZero?: boolean; endsAt?: number };
export const withClock = (view: CombatView): CombatView => (view.timer ? { ...view, timer: { ...view.timer, endsAt: Date.now() + view.timer.left } } : view);
