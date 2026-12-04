// What a link dropped on the table's map makes, and what a map pin's click does: one place for both, with no imports,
// so a Node check reads the same decisions MapView acts on (scripts/check-map-links.mjs).
//   dropped: a campaign record or note (a pin to it); a book page (a pin that opens the book there); a book picture
//   (a pin that opens it; with the map editor's Images tab open, an image layer where it fell, as a picture file
//   dropped there is); a sound (an ambience loop: a sound placed on the map, heard near it; any other: a sound pin).
//   clicked: a sound pin plays for the table (the GM's) or on the player's own screen (a pin the GM made public).

export type PinLink = { kind: string; id: string };
export type DroppedLink = { kind?: string; record?: string; id?: string; label?: string; book?: string; page?: string; file?: string; sound?: string; soundKind?: string };
export type MapDrop =
  | { do: "pin"; text: string; link: PinLink }
  | { do: "map-sound"; sound: string; name: string }
  | { do: "tile"; book: string; file: string; name: string }
  | { do: "none"; why: string };
export type PinClick =
  | { do: "record" | "note"; id: string }
  | { do: "book"; book: string; page: string }
  | { do: "picture"; book: string; file: string }
  | { do: "sound"; sound: string; kind: SoundKindName; table: boolean }
  | { do: "fg"; id: string }
  | { do: "none" };
export type SoundKindName = "oneshots" | "sfx" | "ambience" | "music";

// A pin's link id is kept to 160 characters (electron/mapState.cjs cleanLabel): a longer one would point nowhere.
const MAX_ID = 160;
const SOUND_KINDS: SoundKindName[] = ["oneshots", "sfx", "ambience", "music"];
const leaf = (path: string) => path.split("/").filter(Boolean).pop() ?? path;

// A sound's kind: the one it was dragged with, else its id's first folder (sfx/..., ambience/...).
export function soundKindOf(sound: string, kind?: string): SoundKindName {
  if (kind && (SOUND_KINDS as string[]).includes(kind)) return kind as SoundKindName;
  const first = sound.split("/")[0];
  return (SOUND_KINDS as string[]).includes(first) ? (first as SoundKindName) : "sfx";
}

export function dropOnMap(dropped: DroppedLink | null, { imagesTab = false }: { imagesTab?: boolean } = {}): MapDrop {
  if (!dropped?.kind) return { do: "none", why: "" };
  const pin = (text: string, kind: string, id: string): MapDrop =>
    id.length > MAX_ID ? { do: "none", why: "That link is too long for a map pin." } : { do: "pin", text: (text || "Pin").slice(0, 120), link: { kind, id } };
  if ((dropped.kind === "record" || dropped.kind === "note") && (dropped.record || dropped.id)) return pin(dropped.label ?? "", dropped.kind, String(dropped.record || dropped.id));
  if (dropped.kind === "book" && dropped.book) return pin(dropped.label ?? "", "book", dropped.page ? `${dropped.book}|${dropped.page}` : dropped.book);
  if (dropped.kind === "picture" && dropped.book && dropped.file) {
    if (imagesTab) return { do: "tile", book: dropped.book, file: dropped.file, name: dropped.label || leaf(dropped.file) };
    return pin(dropped.label || leaf(dropped.file), "picture", `${dropped.book}|${dropped.file}`);
  }
  if (dropped.kind === "sound" && dropped.sound) {
    if (soundKindOf(dropped.sound, dropped.soundKind) === "ambience") return { do: "map-sound", sound: dropped.sound, name: dropped.label || leaf(dropped.sound) };
    return pin(dropped.label || leaf(dropped.sound), "sound", dropped.sound);
  }
  return { do: "none", why: "" };
}

// The first "|" parts a book from its page or picture (a book's id has none).
const split = (id: string) => {
  const at = id.indexOf("|");
  return at < 0 ? [id, ""] : [id.slice(0, at), id.slice(at + 1)];
};

export function pinClick(link: PinLink | null, gm: boolean): PinClick {
  if (!link?.id) return { do: "none" };
  if (link.kind === "record" || link.kind === "note") return { do: link.kind, id: link.id };
  if (link.kind === "book") {
    const [book, page] = split(link.id);
    return { do: "book", book, page };
  }
  if (link.kind === "picture") {
    const [book, file] = split(link.id);
    return file ? { do: "picture", book, file } : { do: "none" };
  }
  // The GM plays it for the table; a player (who sees the pin only when the GM made it public) hears it on their own screen.
  if (link.kind === "sound") return { do: "sound", sound: link.id, kind: soundKindOf(link.id), table: gm };
  if (link.kind === "fg") return { do: "fg", id: link.id };
  return { do: "none" };
}
