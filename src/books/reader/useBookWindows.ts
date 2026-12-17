import { useMemo } from "react";
import { useWindows } from "../../ui/Windows";
import { imageWindow, type MapSpot } from "../../table/imageWindow";
import { type Tab, pictures, keyOf } from "./pictures";

// Which page a book opens at (a link to another book's page, or "Open in Book" from a pop-out page).
export const startAt = new Map<string, string>();
export const jumpListeners = new Set<(book: string, page: string) => void>();

export function useBookWindows() {
  const windows = useWindows();
  return useMemo(
    () => ({
      openBook(book: string, title: string, page = "") {
        if (page) {
          startAt.set(book, page);
          for (const listen of jumpListeners) listen(book, page);
        }
        windows.open("book", title, book);
      },
      // One page of a book in its own lightweight pop-out window (fast from a map pin or the page's green icon,
      // without moving or reloading the full Reference Book).
      openPage(book: string, page: string, title = "") {
        windows.open("bookpage", title || "Page", `${book}|${page}`);
      },
      // A record a page links to (a creature, spell, item...), in a window of its own (FG's link window).
      openRecord(book: string, path: string, name: string) {
        windows.open("bookrecord", name || "Record", `${book}|${path}`);
      },
      // An equipment table (FG 5E's Armor Table...): the Items list, on that type.
      openItems(type: string) {
        windows.open("records", type, `item|${type}`);
      },
      // A class's spell list (FG 5E's spell list window): the Spells list, that class's.
      openSpells(cls: string) {
        windows.open("records", `${cls} Spells`, `spell||${cls}`);
      },
      openPicture(tab: Tab, at?: MapSpot) {
        // The GM: every picture opens in the image window, its one master (to
        // share, edit and test), wherever it was clicked. A player: the viewer.
        if (imageWindow.open) {
          const own = tab.book === "@own";
          // Should it fail, the picture still opens (in the viewer): never a dead end.
          void imageWindow.open({ book: own ? "" : tab.book, file: tab.file, name: tab.name, ...(own ? { own: true } : {}), ...(at ? { at } : {}) }).catch(() => {
            pictures.open(tab);
            windows.open("images", "Pictures");
          });
          return;
        }
        // Out on its own already: that window comes to the front.
        if (pictures.get().out.has(keyOf(tab))) windows.open("picture", tab.name, keyOf(tab));
        else {
          pictures.open(tab);
          windows.open("images", "Pictures");
        }
      },
    }),
    [windows],
  );
}
