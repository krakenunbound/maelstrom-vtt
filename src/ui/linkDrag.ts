import type { QuickSlot } from "../session/useSession";

export const SLOT_DRAG = "text/kraken-slot";
// A random table's result dragged from its window (into the chat's entry, its words).
export const TABLE_RESULT_DRAG = "application/x-kraken-table-result";
// A character or creature as a token (from the Party Sheet, the tracker): {name, record, ct, art (its token picture's address)}. Map Studio's
// Play test reads it (it cannot look the record up), and puts that token where it is dropped.
export const TOKEN_DRAG = "application/x-kraken-token";

// What a thing gives a drag, so it can be dropped on a quick slot, into a
// note or a story: the same link everywhere.
export function slotDrag(slot: QuickSlot) {
  return {
    draggable: true,
    onDragStart: (event: React.DragEvent) => {
      event.stopPropagation();
      // Only the link: a window's anchor is a picture, and the browser would carry its file too (dropped on the
      // table, that file became a map of the anchor, shared to the players).
      event.dataTransfer.clearData();
      event.dataTransfer.setData(SLOT_DRAG, JSON.stringify(slot));
      // A sound goes into a book's story as well.
      if (slot.kind === "sound") event.dataTransfer.setData("text/kraken-sound", JSON.stringify({ sound: slot.sound, kind: slot.soundKind, label: slot.label }));
      // A character (or an NPC, a campaign record) goes onto the combat tracker, the party sheet or the map as well.
      // (A book's own record, "book|path", is not the campaign's: it does not.)
      if ((slot.kind === "sheet" || slot.kind === "record") && !slot.record.includes("|")) event.dataTransfer.setData("application/x-kraken-record", slot.record);
      event.dataTransfer.effectAllowed = "copyMove";
    },
  };
}

export const LINK_ICON: Record<QuickSlot["kind"], string> = { book: "book", picture: "map", sheet: "character", sound: "sound", note: "chat", record: "shield", dice: "tower", macro: "scroll", window: "dock", scene: "map" };
// A link read from a drop, if it is one.
export function linkFrom(event: React.DragEvent): QuickSlot | null {
  try {
    const link = JSON.parse(event.dataTransfer.getData(SLOT_DRAG)) as QuickSlot;
    return link && typeof link.kind === "string" ? link : null;
  } catch {
    return null;
  }
}
export const hasLink = (event: React.DragEvent) => [...event.dataTransfer.types].includes(SLOT_DRAG);
