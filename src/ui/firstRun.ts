// The GM's first-run checklist ("Getting started"): its steps, which of them
// the table's real state has done, and whether the card shows. Plain code (no
// React, no imports) so scripts/check-first-run.mjs runs it in Node.
//
// A step once done stays done (kept per campaign in the GM's own settings,
// DiceSettings.firstRun): a fight that ends or a player who leaves does not
// untick it. The card shows for a campaign until every step is done or the GM
// closes it; "Show the checklist again" (Settings) shows it until closed again.

export type FirstRunStep = "campaign" | "book" | "map" | "invite" | "character" | "fight" | "dice";

// What the table shows now (the GM's screen).
export type FirstRunFacts = Record<FirstRunStep, boolean>;

// What is kept for one campaign: the steps done, and the card closed (true),
// shown again by hand (false) or as it comes (left out).
export type FirstRunKept = { done?: string[]; hidden?: boolean };

// Each step: what to do, a one-line hint, and the window its button opens
// (a kraken_windows window id), or the tour stop it shows.
export type StepInfo = { id: FirstRunStep; label: string; hint: string; button: string; window?: string; tour?: number; byHand?: boolean };

export const STEPS: StepInfo[] = [
  { id: "campaign", label: "Make a campaign", hint: "Done: you are hosting it. Save & Backups keeps it safe.", button: "Save & Backups", window: "campaign" },
  { id: "book", label: "Make a book active", hint: "Modules: switch on the rulebooks and adventures this campaign uses.", button: "Open Modules", window: "books:activation" },
  { id: "map", label: "Open a map on the table", hint: "Adventures: pick a scene, or drop a map picture on the table.", button: "Open Adventures", window: "library" },
  { id: "invite", label: "Invite your players", hint: "They open the address in a browser; Players lists it with the password.", button: "Open Players", window: "players", byHand: true },
  { id: "character", label: "Make a character", hint: "Character Selection: start the wizard, or make one by hand.", button: "Open Characters", window: "charselect" },
  { id: "fight", label: "Start a fight", hint: "Combat Tracker: add creatures, roll initiative, start round 1.", button: "Open Combat", window: "combat" },
  { id: "dice", label: "Roll some dice", hint: "Click a die in the tray under the chat, or type /roll 1d20.", button: "Show me", tour: 2 },
];

export const STEP_IDS: FirstRunStep[] = STEPS.map((step) => step.id);

// The table's state as the facts each step reads.
export function factsOf(table: {
  hosting: boolean;
  activeBooks: number;
  mapOpen: boolean;
  players: { role: string }[];
  records: { type?: string }[];
  combatRound: number;
  chat: { roll?: unknown }[];
}): FirstRunFacts {
  return {
    campaign: table.hosting,
    book: table.activeBooks > 0,
    map: table.mapOpen,
    invite: table.players.some((seat) => seat.role === "player"),
    character: table.records.some((record) => record.type === "character"),
    fight: table.combatRound > 0,
    dice: table.chat.some((line) => Boolean(line.roll)),
  };
}

export type ChecklistState = {
  steps: (StepInfo & { done: boolean })[];
  // Every step done so far (kept and new), in the steps' order.
  done: FirstRunStep[];
  // Steps done now that were not kept yet: the caller keeps them.
  added: FirstRunStep[];
  allDone: boolean;
  visible: boolean;
};

export function checklist(facts: Partial<FirstRunFacts>, kept: FirstRunKept | undefined): ChecklistState {
  const before = new Set((kept?.done ?? []).filter((id): id is FirstRunStep => (STEP_IDS as string[]).includes(id)));
  const added = STEP_IDS.filter((id) => facts[id] === true && !before.has(id));
  const doneSet = new Set([...before, ...added]);
  const done = STEP_IDS.filter((id) => doneSet.has(id));
  const allDone = done.length === STEP_IDS.length;
  // Closed: hidden. Shown again by hand: until closed. Otherwise until all done.
  const visible = kept?.hidden === true ? false : kept?.hidden === false ? true : !allDone;
  return { steps: STEPS.map((step) => ({ ...step, done: doneSet.has(step.id) })), done, added, allDone, visible };
}

// The kept entry after a change (steps done, ticked by hand, closed, shown again).
export function keep(kept: FirstRunKept | undefined, change: { done?: string[]; tick?: FirstRunStep; hidden?: boolean }): FirstRunKept {
  const done = new Set([...(kept?.done ?? []), ...(change.done ?? []), ...(change.tick ? [change.tick] : [])]);
  const next: FirstRunKept = { done: STEP_IDS.filter((id) => done.has(id)) };
  const hidden = change.hidden ?? kept?.hidden;
  if (hidden !== undefined) next.hidden = hidden;
  return next;
}

// A player's own Getting started: apart from the GM's, with only what a player
// does (the GM's steps are the GM's: books, maps, invites, fights). Kept in the
// player's own settings under PLAYER_KEY, the same way, on the GM's app that
// keeps that person's settings.
export type PlayerStep = "character" | "token" | "roll" | "chat" | "look";
export type PlayerStepInfo = { id: PlayerStep; label: string; hint: string; button: string; window?: string; tour?: number; byHand?: boolean };
export const PLAYER_KEY = "@player";
export const PLAYER_STEPS: PlayerStepInfo[] = [
  { id: "character", label: "Take your character", hint: "Claim a character, fill in a blank sheet by hand, or use the wizard where available.", button: "Open Characters", window: "charselect" },
  { id: "token", label: "Find your token", hint: "When the GM shares a map, your character stands on it: drag the token to move.", button: "Show me", tour: 1 },
  { id: "roll", label: "Roll some dice", hint: "Click a number on your sheet, click a die in the tray under the chat, or type /roll 1d20.", button: "Show me", tour: 2 },
  { id: "chat", label: "Say hello", hint: "Type in the chat and press Enter. /w and a name whispers to one person.", button: "Show me", tour: 2 },
  { id: "look", label: "Make it yours", hint: "Settings: your own theme, dice, sounds and text size. Only your screen changes.", button: "Open Settings", window: "settings", byHand: true },
];
export const PLAYER_STEP_IDS: PlayerStep[] = PLAYER_STEPS.map((step) => step.id);

// The player's screen as the facts each step reads. me: the seat's name (its characters' owner).
export function playerFactsOf(table: {
  me: string;
  records: { id?: string; type?: string; owner?: string }[];
  tokens: { mine?: boolean }[];
  chat: { from?: string; text?: string; roll?: unknown; local?: boolean; recordId?: string; iconRecord?: string }[];
  themeOverride?: string;
}): Record<PlayerStep, boolean> {
  const mine = new Set(table.records.filter((record) => record.type === "character" && table.me && record.owner === table.me).map((record) => record.id ?? ""));
  const said = (line: (typeof table.chat)[number]) => !line.local && ((!!table.me && line.from === table.me) || mine.has(line.recordId ?? "\u0000") || mine.has(line.iconRecord ?? "\u0000"));
  return {
    character: mine.size > 0,
    token: table.tokens.some((token) => token.mine === true),
    roll: table.chat.some((line) => Boolean(line.roll) && said(line)),
    chat: table.chat.some((line) => !line.roll && Boolean(line.text?.trim()) && said(line)),
    look: Boolean(table.themeOverride),
  };
}

export type PlayerChecklistState = Omit<ChecklistState, "steps" | "done" | "added"> & { steps: (PlayerStepInfo & { done: boolean })[]; done: PlayerStep[]; added: PlayerStep[] };

export function playerChecklist(facts: Partial<Record<PlayerStep, boolean>>, kept: FirstRunKept | undefined): PlayerChecklistState {
  const before = new Set((kept?.done ?? []).filter((id): id is PlayerStep => (PLAYER_STEP_IDS as string[]).includes(id)));
  const added = PLAYER_STEP_IDS.filter((id) => facts[id] === true && !before.has(id));
  const doneSet = new Set([...before, ...added]);
  const done = PLAYER_STEP_IDS.filter((id) => doneSet.has(id));
  const allDone = done.length === PLAYER_STEP_IDS.length;
  const visible = kept?.hidden === true ? false : kept?.hidden === false ? true : !allDone;
  return { steps: PLAYER_STEPS.map((step) => ({ ...step, done: doneSet.has(step.id) })), done, added, allDone, visible };
}

export function keepPlayer(kept: FirstRunKept | undefined, change: { done?: string[]; tick?: PlayerStep; hidden?: boolean }): FirstRunKept {
  const done = new Set([...(kept?.done ?? []), ...(change.done ?? []), ...(change.tick ? [change.tick] : [])]);
  const next: FirstRunKept = { done: PLAYER_STEP_IDS.filter((id) => done.has(id)) };
  const hidden = change.hidden ?? kept?.hidden;
  if (hidden !== undefined) next.hidden = hidden;
  return next;
}

// The player's tour: only what a player has (their sidebar, a shared map, chat and dice, their characters, the
// party, their own Settings).
export const PLAYER_TOUR: TourStop[] = [
  { id: "sidebar", title: "The sidebar", text: "Your windows start here: Characters, Books, Audio, Player Notes, the party and Settings. The arrow at the bottom folds it to icons.", targets: [".sidebar"] },
  { id: "map", title: "The map", text: "When the GM shares a map, it opens in its own window. Drag your token to move it; the toolbar measures and pings.", targets: ['[data-window="map"] .scene-bar', '[data-window="map"]'], missing: "No map is shared yet: when the GM shares one, its window appears here." },
  { id: "chat", title: "Chat and dice", text: "Everyone talks and rolls here. Click or drag a die from the tray under the chat, or type /roll 1d20; rolls from your sheet land here too.", targets: [".dice-tray", ".chat-dock"] },
  { id: "characters", title: "Your characters", text: "Character Selection: take or build a character. Its card opens the sheet; click a number on the sheet to roll it.", targets: ['[data-launch="characters"]'] },
  { id: "party", title: "Party sheet", text: "The whole party at a glance, and the GM's calls for a group check.", targets: ['[data-launch="party"]'] },
  { id: "settings", title: "Your settings", text: "Your own theme, dice, sounds, text size and turn alerts, and this checklist and tour again (You).", targets: ['[data-launch="settings"]'] },
];

// The guided tour's stops: what each points at (the first selector found), and what it says.
export type TourStop = { id: string; title: string; text: string; targets: string[]; missing?: string };
export const TOUR: TourStop[] = [
  { id: "sidebar", title: "The sidebar", text: "Every window starts here: tools along the top, then the Library, Player, Campaign and World lists. The arrow at the bottom folds it to icons.", targets: [".sidebar"] },
  { id: "map", title: "The map window", text: "The table's map opens in its own window. Its toolbar holds the tools: select, measure, draw, walls, lights, fog and the map's settings.", targets: ['[data-window="map"] .scene-bar', '[data-window="map"]'], missing: "No map is open yet: open one from Adventures and its window appears here." },
  { id: "chat", title: "Chat and dice", text: "Everyone talks and rolls here. Click or drag a die from the tray under the chat, or type /roll 1d20; rolls from sheets land here too.", targets: [".dice-tray", ".chat-dock"] },
  { id: "combat", title: "Combat tracker", text: "Add creatures, roll initiative and run the turns. The round shows on its button while a fight is on.", targets: ['[data-launch="combat"]'] },
  { id: "party", title: "Party sheet", text: "The whole party at a glance: their health, defences, coin and shared treasure, and group checks.", targets: ['[data-launch="party"]'] },
  { id: "settings", title: "Settings", text: "The table's rules and look, your dice, and this checklist and tour again (Table & Tools).", targets: ['[data-launch="settings"]'] },
];
