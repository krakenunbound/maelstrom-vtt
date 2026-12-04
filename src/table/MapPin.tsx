// A map pin's look: a medallion (enamel in the colour of what it opens, a gold bezel, a glyph) on a short
// gold point whose tip is the pin's place. Our own drawing; each kind of link has its colour and glyph.
import type { TableRecord } from "../session/useSession";

export type PinKind =
  | "story" | "map" | "encounter" | "creature" | "parcel" | "item" | "quest" | "table"
  | "sound" | "note" | "location" | "character" | "link";

// FG's record paths (a converted book's pins) and campaign record types, as a kind of pin.
const FG_KINDS: [RegExp, PinKind][] = [
  [/^reference\.refmanualdata\.|^encounter\.|^story\./, "story"],
  [/^image\./, "map"],
  [/^battle\./, "encounter"],
  [/^npc\./, "creature"],
  [/^treasureparcels?\./, "parcel"],
  [/^item\./, "item"],
  [/^quest\./, "quest"],
  [/^tables?\./, "table"],
  [/^sound|^soundset|^soundcontext/, "sound"],
  [/^notes?\./, "note"],
  [/^location|^places?\./, "location"],
  [/^charsheet\./, "character"],
];
const RECORD_KINDS: Record<string, PinKind> = {
  story: "story", page: "story", npc: "creature", creature: "creature", item: "item", parcel: "parcel", treasure: "parcel",
  encounter: "encounter", battle: "encounter", quest: "quest", table: "table", note: "note", image: "map", map: "map",
  location: "location", sound: "sound", soundset: "sound", character: "character", vehicle: "item",
};
export function pinKind(link: { kind: string; id: string } | null, records: TableRecord[]): PinKind {
  if (!link) return "link";
  if (link.kind === "note") return "note";
  if (link.kind === "sound") return "sound";
  // A book's page dropped on the map, and a book's picture.
  if (link.kind === "book") return "story";
  if (link.kind === "picture") return "map";
  if (link.kind === "fg") return FG_KINDS.find(([test]) => test.test(link.id))?.[1] ?? "link";
  if (link.kind === "record") {
    const type = String(records.find((record) => record.id === link.id)?.type ?? "").toLowerCase();
    return RECORD_KINDS[type] ?? "link";
  }
  return "link";
}

export const PIN_LOOKS: Record<PinKind, { color: string; label: string }> = {
  story: { color: "#2f5f9e", label: "Story" },
  map: { color: "#2b7a56", label: "Map" },
  encounter: { color: "#9e2f2a", label: "Encounter" },
  creature: { color: "#6e3584", label: "Creature" },
  parcel: { color: "#a6741f", label: "Parcel" },
  item: { color: "#8a6a2a", label: "Item" },
  quest: { color: "#b55a22", label: "Quest" },
  table: { color: "#3f4d5c", label: "Table" },
  sound: { color: "#1d7f86", label: "Sound" },
  note: { color: "#6a5536", label: "Note" },
  location: { color: "#55692b", label: "Location" },
  character: { color: "#285f86", label: "Character" },
  link: { color: "#4a4f57", label: "Link" },
};

// Each glyph drawn in a 24-unit box centred on 0,0 (white strokes, round ends).
const GLYPHS: Record<PinKind, string> = {
  story: "M-8 -6 C-5 -8 -2 -8 0 -6 C2 -8 5 -8 8 -6 V7 C5 5 2 5 0 7 C-2 5 -5 5 -8 7 Z M0 -6 V7",
  map: "M-9 -6 L-3 -8 L3 -6 L9 -8 V6 L3 8 L-3 6 L-9 8 Z M-3 -8 V6 M3 -6 V8",
  encounter: "M-7 -8 L7 6 M-8 4 L-4 8 M7 -8 L-7 6 M8 4 L4 8",
  creature: "M-7 -1 C-7 -7 7 -7 7 -1 C7 3 4 4 4 7 H-4 C-4 4 -7 3 -7 -1 Z M-3 -1 H-2 M2 -1 H3 M-2 7 V4 M2 7 V4",
  parcel: "M-7 -2 C-7 7 7 7 7 -2 C7 -5 3 -5 2 -6 L4 -9 H-4 L-2 -6 C-3 -5 -7 -5 -7 -2 Z M-3 -6 H3",
  item: "M-8 -3 H8 V7 H-8 Z M-8 -3 C-8 -8 8 -8 8 -3 M-2 1 H2",
  quest: "M-6 -8 H6 C8 -8 8 -5 6 -5 M-6 -8 C-8 -8 -8 -5 -6 -5 V8 H6 V-5 M-3 -1 H3 M-3 3 H3",
  table: "M-7 -7 H7 V7 H-7 Z M-3 -3 H-2.9 M3 3 H3.1 M3 -3 H3.1 M-3 3 H-2.9",
  sound: "M-8 -3 H-4 L2 -8 V8 L-4 3 H-8 Z M5 -4 C7 -2 7 2 5 4 M7 -7 C11 -3 11 3 7 7",
  note: "M6 -9 L-5 2 L-6 7 L-1 6 L10 -5 Z M-5 2 L-1 6",
  location: "M-8 8 V-3 L-5 -3 V-7 L-2 -7 V-3 L2 -3 V-7 L5 -7 V-3 L8 -3 V8 Z M-2 8 V3 H2 V8",
  character: "M0 -1 C-4 -1 -4 -8 0 -8 C4 -8 4 -1 0 -1 Z M-8 8 C-8 2 8 2 8 8",
  link: "M-2 3 L-5 6 C-7 8 -10 5 -8 3 L-4 -1 C-2 -3 1 -2 1 0 M2 -3 L5 -6 C7 -8 10 -5 8 -3 L4 1 C2 3 -1 2 -1 0",
};

// The medallion, its tip at 0,0 (the pin's place), r: the medallion's radius in map pixels.
export function PinMedallion({ kind, r, shared = false }: { kind: PinKind; r: number; shared?: boolean }) {
  const look = PIN_LOOKS[kind];
  const cy = -r * 1.55;
  const glyphScale = r / 15.5;
  return (
    <g className="pin-medallion" data-pin-kind={kind}>
      <ellipse cx={0} cy={0} rx={r * 0.5} ry={r * 0.18} fill="rgba(0,0,0,0.45)" />
      <path d={`M0 0 L${-r * 0.42} ${cy + r * 0.7} L${r * 0.42} ${cy + r * 0.7} Z`} fill="url(#pin-gold)" stroke="#5a3d12" strokeWidth={r * 0.06} strokeLinejoin="round" />
      <circle cx={0} cy={cy} r={r} fill="url(#pin-gold)" stroke="#4a320e" strokeWidth={r * 0.07} />
      <circle cx={0} cy={cy} r={r * 0.78} fill={look.color} stroke="rgba(0,0,0,0.5)" strokeWidth={r * 0.05} />
      <circle cx={0} cy={cy} r={r * 0.78} fill="url(#pin-sheen)" />
      {shared ? (
        // A pin the players see too (the GM's view): a small eye on the bezel.
        <g transform={`translate(${r * 0.78} ${cy - r * 0.78})`}>
          <circle r={r * 0.36} fill="#1b1b1b" stroke="url(#pin-gold)" strokeWidth={r * 0.08} />
          <path d={`M${-r * 0.24} 0 Q0 ${-r * 0.2} ${r * 0.24} 0 Q0 ${r * 0.2} ${-r * 0.24} 0 Z`} fill="none" stroke="#fdf8ec" strokeWidth={r * 0.06} />
          <circle r={r * 0.07} fill="#fdf8ec" />
        </g>
      ) : null}
      <path d={GLYPHS[kind]} transform={`translate(0 ${cy}) scale(${glyphScale})`} fill="none" stroke="#fdf8ec" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round" />
    </g>
  );
}

// The gradients every medallion on the map shares (once per pin layer).
export function PinDefs() {
  return (
    <>
      <linearGradient id="pin-gold" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stopColor="#fbe7a6" />
        <stop offset="0.45" stopColor="#d4a744" />
        <stop offset="1" stopColor="#8a6120" />
      </linearGradient>
      <radialGradient id="pin-sheen" cx="0.35" cy="0.3" r="0.75">
        <stop offset="0" stopColor="rgba(255,255,255,0.45)" />
        <stop offset="0.5" stopColor="rgba(255,255,255,0.06)" />
        <stop offset="1" stopColor="rgba(0,0,0,0.25)" />
      </radialGradient>
    </>
  );
}
