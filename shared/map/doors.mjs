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
];
const BY_KIND = new Map(DOOR_KINDS.map((item) => [item.kind, item]));
export const PLAIN_DOOR = {
  folder: "Plain",
  fallback: { open: "sfx/Effects/Doors/Wooden Door", close: "sfx/Effects/Doors/Slam" },
  make: { open: "a door opening, a short creak of hinges and a latch", close: "a door closing with a thud and a latch click" },
};

// A door kind as kept on a wall ("" for none).
export function cleanDoorKind(value) {
  const kind = String(value ?? "").trim().toLowerCase();
  return BY_KIND.has(kind) ? kind : "";
}

// "the rusty metal door", or "the door".
export function doorNoun(kind) {
  return `the ${BY_KIND.get(cleanDoorKind(kind))?.noun ?? "door"}`;
}

// The chat line's words after the name: "opens the rusty metal door".
export function doorWords(action, kind) {
  return `${action === "close" ? "closes" : "opens"} ${doorNoun(kind)}`;
}

// The GM's own sounds for one door ({ open, close }: a library sound id or folder each), null when it has none.
export function cleanDoorSounds(value) {
  if (!value || typeof value !== "object") return null;
  const one = (item) => (typeof item === "string" && /^(sfx|oneshots)\/./.test(item.trim()) ? item.trim().slice(0, 300) : "");
  const open = one(value.open);
  const close = one(value.close);
  return open || close ? { ...(open ? { open } : {}), ...(close ? { close } : {}) } : null;
}

// The sound folders to try, in order, for a door opened or closed (secret: a secret door; own: the door's own sounds).
export function doorSoundFolders(kind, action, secret = false, own = null) {
  const which = action === "close" ? "close" : "open";
  const item = BY_KIND.get(cleanDoorKind(kind));
  const word = which === "close" ? "Close" : "Open";
  const out = [];
  const mine = cleanDoorSounds(own)?.[which];
  if (mine) out.push(mine);
  if (item) out.push(`sfx/Doors/${item.folder}/${word}`);
  if (!item && secret && which === "open") out.push("sfx/Effects/Secret Door");
  out.push(`sfx/Doors/${PLAIN_DOOR.folder}/${word}`);
  if (item) out.push(item.fallback[which]);
  out.push(PLAIN_DOOR.fallback[which]);
  return [...new Set(out)];
}

// Foundry's door sound (a wall's doorSound, Foundry's CONFIG.Wall.doorSounds) as a kind; "" when it names
// none of ours (stoneBasic, stoneRocky, stoneSandy, magicDoor, magicWall, slidingModern, futuristic*).
const FOUNDRY = { woodBasic: "wood", woodCreaky: "wood", woodHeavy: "wood", slidingWood: "wood", metal: "metal", slidingMetal: "metal", slidingMetalHeavy: "metal", industrial: "metal", industrialCreaky: "rusty", jail: "grate", jailCreaky: "grate", jailHeavy: "grate" };
export function doorKindFromFoundry(doorSound) {
  return FOUNDRY[String(doorSound ?? "")] ?? "";
}
