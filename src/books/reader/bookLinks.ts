import type { BookInfo, QuickSlot } from "../../session/useSession";
import { linkOfRecordname } from "../../../shared/text/formatted.mjs";
import { SLOT_DRAG } from "../../ui/QuickSlots";

export type ShelfKind = { id: string; label: string; icon: string; hint: string; count: number; groups: { name: string; books: { item: BookInfo; parts: { item: BookInfo }[] }[] }[] };

// A page with no sounds of its own (one object, so it never looks changed).
export const NO_SOUNDS = { links: {}, blocks: [] };

// Dragging any <a class="book-link"> inside a book page puts a standard QuickSlot
// link on the drag payload so the DM can drop it straight into a Note, Story block,
// or Quick Access bar slot (F1-F12), just like FG's link icons.
export function startBookLinkDrag(event: React.DragEvent) {
  const link = (event.target as HTMLElement | null)?.closest<HTMLAnchorElement>("a.book-link");
  if (!link) return;
  const target = link.dataset;
  const label = (target.name || link.textContent || "Link").trim().slice(0, 80);
  let slot: QuickSlot | null = null;
  if (target.kraken) {
    slot = linkOfRecordname(target.kraken) as QuickSlot | null;
  } else if (target.page && target.book) {
    slot = { kind: "book", book: target.book, page: target.page, label };
  } else if (target.file && target.book) {
    slot = { kind: "picture", book: target.book, file: target.file, label };
  } else if (target.record && target.book) {
    slot = { kind: "record", record: `${target.book}|${target.record}`, label };
  } else if (target.items) {
    slot = { kind: "window", window: "records", title: target.items, payload: `item|${target.items}`, label: target.items };
  } else if (target.spells) {
    slot = { kind: "window", window: "records", title: `${target.spells} Spells`, payload: `spell||${target.spells}`, label: `${target.spells} Spells` };
  }
  if (!slot) return;
  event.stopPropagation();
  event.dataTransfer.clearData();
  event.dataTransfer.setData(SLOT_DRAG, JSON.stringify(slot));
  event.dataTransfer.setData("text/plain", label);
  event.dataTransfer.effectAllowed = "copyMove";
}
