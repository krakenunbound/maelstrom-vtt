// What a door is made of (its kind): the GM sets it in the map editor's door
// properties (or kraken_door kind), an import reads it where the map says
// (Foundry's door sound). Opening or closing a door plays its kind's sound for
// every seat and writes "<character> opens the rusty metal door" in chat. A
// door with no kind is a plain door: the plain sound and "the door".
//
// Sounds: sfx/Doors/<folder>/Open and sfx/Doors/<folder>/Close in a sound
// pack (or the GM's own sounds); a kind with none falls back to the plain
// door's, then to the hand-played door effects (sfx/Effects/Doors/...).

export const DOOR_KINDS = [
  {
    kind: "wood",
    label: "Wooden",
    noun: "wooden door",
    folder: "Wood",
    fallback: { open: "sfx/Effects/Doors/Wooden Door", close: "sfx/Effects/Doors/Slam" },
    make: { open: "a heavy wooden door opening, a creak of old hinges and wood, a medieval dungeon door", close: "a heavy wooden door swinging shut with a solid wooden thud and a latch click" },
  },
  {
    kind: "metal",
    label: "Metal",
    noun: "metal door",
    folder: "Metal",
    fallback: { open: "sfx/Effects/Doors/Iron Door", close: "sfx/Effects/Doors/Slam" },
    make: { open: "a heavy iron door opening, a deep metallic groan and scrape", close: "a heavy iron door slamming shut with a deep ringing metallic boom" },
  },
  {
    kind: "rusty",
    label: "Rusty metal",
    noun: "rusty metal door",
    folder: "Rusty",
    fallback: { open: "sfx/Effects/Doors/Iron Door", close: "sfx/Effects/Doors/Slam" },
    make: { open: "a rusty iron door forced open, loud screeching rusted hinges and grinding metal", close: "a rusty iron door pushed shut, squealing rusted hinges and a dull metallic clang" },
  },
  {
    kind: "oiled",
    label: "Well-oiled",
    noun: "well-oiled door",
    folder: "Oiled",
    fallback: { open: "sfx/Effects/Doors/Wooden Door", close: "sfx/Effects/Doors/Slam" },
    make: { open: "a well-oiled door opening smoothly and quietly, a soft latch click and a gentle swish, no creak", close: "a well-oiled door closing smoothly and quietly with a soft latch click, no creak" },
  },
  {
    kind: "grate",
    label: "Metal grate",
    noun: "metal grate",
    folder: "Grate",
    fallback: { open: "sfx/Effects/Doors/Portcullis", close: "sfx/Effects/Doors/Portcullis" },
    make: { open: "an iron portcullis grate being raised, rattling chains and a clanking winch", close: "an iron portcullis grate dropping shut with a rattle of chains and a heavy iron crash" },
  },
  {
    kind: "scifi",
    label: "Sci-Fi bulkhead",
    noun: "bulkhead door",
    folder: "Sci-Fi",
    fallback: { open: "sfx/Effects/Doors/Sci-Fi Door/Open", close: "sfx/Effects/Doors/Sci-Fi Door/Close" },
    make: { open: "a futuristic starship sliding bulkhead door opening with a crisp pneumatic hiss and smooth hydraulic metallic swoosh", close: "a futuristic starship sliding bulkhead door closing with a smooth hydraulic slide and crisp magnetic seal click" },
  },
  {
    kind: "airlock",
    label: "Airlock",
    noun: "airlock",
    folder: "Airlock",
    fallback: { open: "sfx/Effects/Doors/Airlock/Open", close: "sfx/Effects/Doors/Airlock/Close" },
    make: { open: "a heavy spacecraft airlock door depressurising and unsealing with pneumatic locks and hydraulic hiss", close: "a heavy spacecraft airlock door sealing shut with hydraulic pistons and pressurized lock clamps" },
  },
];
export const WINDOW_KINDS = [
  {
    kind: "hinged",
    label: "Hinged window",
    noun: "hinged window",
    folder: "Hinged",
    fallback: { open: "sfx/Windows/Plain/Open", close: "sfx/Windows/Plain/Close" },
    make: {
      open: "a wooden casement hinged window unlatching with a small metal clasp click and swinging open on light creaky hinges with a gentle glass pane rattle",
      close: "a wooden casement hinged window swinging shut with a crisp wooden thud, faint glass rattle, and small metal clasp latching shut",
    },
  },
  {
    kind: "sliding",
    label: "Sliding window",
    noun: "sliding window",
    folder: "Sliding",
    fallback: { open: "sfx/Windows/Plain/Open", close: "sfx/Windows/Plain/Close" },
    make: {
      open: "a wooden sash sliding window unlatching and sliding upward along wooden tracks with a woody scrape and faint glass rattle",
      close: "a wooden sash sliding window sliding down wooden tracks and settling shut onto the wooden sill with a soft thump and latch click",
    },
  },
  {
    kind: "shutters",
    label: "Wooden shutters",
    noun: "wooden shutters",
    folder: "Shutters",
    fallback: { open: "sfx/Windows/Plain/Open", close: "sfx/Windows/Plain/Close" },
    make: {
      open: "exterior wooden window shutters unbolting and swinging wide open on iron hinges with a dry wooden creak and light knock against stone",
      close: "wooden window shutters swinging closed together with a solid wooden clap and small iron latch dropping shut",
    },
  },
];
const BY_KIND = new Map(DOOR_KINDS.map((item) => [item.kind, item]));
const BY_WINDOW_KIND = new Map(WINDOW_KINDS.map((item) => [item.kind, item]));
export const PLAIN_DOOR = {
  folder: "Plain",
  fallback: { open: "sfx/Effects/Doors/Wooden Door", close: "sfx/Effects/Doors/Slam" },
  make: { open: "a door opening, a short creak of hinges and a latch", close: "a door closing with a thud and a latch click" },
};
export const PLAIN_WINDOW = {
  folder: "Plain",
  fallback: { open: "sfx/Doors/Plain/Open", close: "sfx/Doors/Plain/Close" },
  make: {
    open: "a wooden window unlatching with a small click and opening with a gentle wooden creak and faint glass rattle",
    close: "a wooden window closing shut with a light wooden thump, faint glass rattle, and latch click",
  },
};
export const DOOR_LOCK_SOUNDS = {
  locked: {
    folder: "sfx/Doors/Locked",
    seconds: 1.8,
    prompt: "trying a locked medieval wooden door, iron door handle jiggling and rattling firmly against a heavy deadbolt, unable to open",
  },
  unlock: {
    folder: "sfx/Doors/Unlock",
    seconds: 1.8,
    prompt: "a heavy iron key turning in a medieval door lock and a solid deadbolt clicking cleanly unlocked",
  },
};
export const WINDOW_LOCK_SOUNDS = {
  locked: {
    folder: "sfx/Windows/Locked",
    seconds: 1.8,
    prompt: "trying a locked wooden window, wooden sash rattling and bumping firmly against a brass latch, unable to open",
  },
  unlock: {
    folder: "sfx/Windows/Unlock",
    seconds: 1.5,
    prompt: "a small brass window latch unfastening and clicking cleanly unlocked",
  },
};

export const SCIFI_DOOR_LOCK_SOUNDS = {
  locked: {
    folder: "sfx/Doors/Sci-Fi/Locked",
    seconds: 1.8,
    prompt: "futuristic starship electronic bulkhead door locked access denied, sharp low-pitched sci-fi computer rejection double-beep followed by a dull pneumatic lock clunk",
  },
  unlock: {
    folder: "sfx/Doors/Sci-Fi/Unlock",
    seconds: 1.8,
    prompt: "futuristic starship electronic keypad door unlocking, bright ascending sci-fi confirmation chime followed by a crisp pneumatic latch release click",
  },
};

const SCIFI_CAMPAIGN_RE = /traveller|mgt2|astra|starforged|starfinder|star wars|stars without number|sci-fi|scifi|mothership|alien|cyberpunk|rifts|eclipse phase|coriolis|lancer|shadowrun/i;

// True when this campaign uses a sci-fi ruleset or sci-fi theme (e.g. Traveller, Starforged, Apeira Astra, Savage Rifts).
// Plain doors (no explicit wood/metal kind set by the module) automatically use electronic/hydraulic sci-fi bulkhead sounds.
export function isSciFiCampaign(ruleset = "", theme = "", campaignName = "") {
  const th = String(theme ?? "").trim().toLowerCase();
  if (th === "iron" || th === "savage-worlds") return true;
  return SCIFI_CAMPAIGN_RE.test(`${ruleset ?? ""} ${campaignName ?? ""}`);
}

// A door or window kind as kept on a wall ("" for none).
export function cleanDoorKind(value) {
  const kind = String(value ?? "").trim().toLowerCase();
  return BY_KIND.has(kind) || BY_WINDOW_KIND.has(kind) ? kind : "";
}

// "the rusty metal door", "the wooden shutters", "the door", or "the window".
export function doorNoun(kind, isWindow = false) {
  const cleaned = cleanDoorKind(kind);
  if (isWindow) return `the ${BY_WINDOW_KIND.get(cleaned)?.noun ?? "window"}`;
  return `the ${BY_KIND.get(cleaned)?.noun ?? "door"}`;
}

// The chat line's words after the name: "opens the rusty metal door", "tries the locked door", or "unlocks the window".
export function doorWords(action, kind, isWindow = false) {
  const cleaned = cleanDoorKind(kind);
  const rawNoun = isWindow ? (BY_WINDOW_KIND.get(cleaned)?.noun ?? "window") : (BY_KIND.get(cleaned)?.noun ?? "door");
  if (action === "locked") return `tries the locked ${rawNoun}`;
  if (action === "unlock") return `unlocks the ${rawNoun}`;
  return `${action === "close" ? "closes" : "opens"} the ${rawNoun}`;
}

// The GM's own sounds for one door or window ({ open, close }: a library sound id or folder each), null when it has none.
export function cleanDoorSounds(value) {
  if (!value || typeof value !== "object") return null;
  const one = (item) => (typeof item === "string" && /^(sfx|oneshots)\/./.test(item.trim()) ? item.trim().slice(0, 300) : "");
  const open = one(value.open);
  const close = one(value.close);
  return open || close ? { ...(open ? { open } : {}), ...(close ? { close } : {}) } : null;
}

// The sound folders to try, in order, for a door or window opened, closed, tried while locked, or unlocked.
// When scifi is true and a door has no explicit kind (e.g. Traveller, Starforged, Apeira Astra, Savage Rifts),
// plain doors default to electronic/hydraulic sci-fi bulkhead sounds rather than wooden door creaks.
export function doorSoundFolders(kind, action, secret = false, own = null, isWindow = false, scifi = false) {
  const cleanedKind = cleanDoorKind(kind);
  const useSciFi = !isWindow && (cleanedKind === "scifi" || cleanedKind === "airlock" || (scifi && !cleanedKind));
  if (action === "locked") {
    if (useSciFi) return [...new Set([SCIFI_DOOR_LOCK_SOUNDS.locked.folder, DOOR_LOCK_SOUNDS.locked.folder, "sfx/Effects/Doors/Locked"])];
    return [...new Set(isWindow ? [WINDOW_LOCK_SOUNDS.locked.folder, DOOR_LOCK_SOUNDS.locked.folder, "sfx/Effects/Doors/Locked"] : [DOOR_LOCK_SOUNDS.locked.folder, "sfx/Effects/Doors/Locked"])];
  }
  if (action === "unlock") {
    if (useSciFi) return [...new Set([SCIFI_DOOR_LOCK_SOUNDS.unlock.folder, "sfx/Effects/Sci-Fi/Locks", DOOR_LOCK_SOUNDS.unlock.folder, "sfx/Effects/Lock Pick"])];
    return [...new Set(isWindow ? [WINDOW_LOCK_SOUNDS.unlock.folder, DOOR_LOCK_SOUNDS.unlock.folder, "sfx/Effects/Lock Pick"] : [DOOR_LOCK_SOUNDS.unlock.folder, "sfx/Effects/Lock Pick"])];
  }
  const which = action === "close" ? "close" : "open";
  const word = which === "close" ? "Close" : "Open";
  const out = [];
  const mine = cleanDoorSounds(own)?.[which];
  if (mine) out.push(mine);
  if (isWindow) {
    const win = BY_WINDOW_KIND.get(cleanedKind);
    if (win) out.push(`sfx/Windows/${win.folder}/${word}`);
    out.push(`sfx/Windows/${PLAIN_WINDOW.folder}/${word}`);
    out.push(PLAIN_WINDOW.fallback[which]);
    out.push(PLAIN_DOOR.fallback[which]);
    return [...new Set(out)];
  }
  const effectiveKind = cleanedKind || (scifi ? "scifi" : "");
  const item = BY_KIND.get(effectiveKind);
  if (item) out.push(`sfx/Doors/${item.folder}/${word}`);
  if (!cleanedKind && !scifi && secret && which === "open") out.push("sfx/Effects/Secret Door");
  if (useSciFi) {
    if (item) out.push(item.fallback[which]);
    out.push(`sfx/Doors/Sci-Fi/${word}`);
    out.push(`sfx/Effects/Doors/Sci-Fi Door/${word}`);
    out.push(`sfx/Doors/Airlock/${word}`);
    out.push(`sfx/Effects/Sci-Fi/Airlock/${word}`);
  }
  out.push(`sfx/Doors/${PLAIN_DOOR.folder}/${word}`);
  if (item && !useSciFi) out.push(item.fallback[which]);
  out.push(PLAIN_DOOR.fallback[which]);
  return [...new Set(out)];
}

// Foundry's door sound (a wall's doorSound, Foundry's CONFIG.Wall.doorSounds) as a kind.
const FOUNDRY = {
  woodBasic: "wood", woodCreaky: "wood", woodHeavy: "wood", slidingWood: "wood",
  metal: "metal", slidingMetal: "metal", slidingMetalHeavy: "metal", industrial: "metal",
  industrialCreaky: "rusty", jail: "grate", jailCreaky: "grate", jailHeavy: "grate",
  slidingModern: "scifi", futuristic: "scifi", futuristicFast: "scifi", futuristicForcefield: "scifi", futuristicHeavy: "airlock",
};
export function doorKindFromFoundry(doorSound) {
  return FOUNDRY[String(doorSound ?? "")] ?? "";
}
