import { useEffect, useRef } from "react";
import type { Session } from "../session/useSession";
import { agentCommands } from "./agentCommands";
import type { useWindows } from "./Windows";
import { cardsStore } from "../cards/cardsStore";
import { entryId, type SidebarEntry } from "./Sidebar";
import { GM } from "./gmTitle";

// Register once per desktop. Always resolve commands against the current seat and open windows.
export function useWindowCommands(
  windows: ReturnType<typeof useWindows>, launchers: SidebarEntry[], records: Session["records"], mapTitle: string,
) {
  const characters = Object.values(records)
    .filter((record) => record.type === "character")
    .sort((a, b) => a.name.localeCompare(b.name));
  const state = { windows, launchers, characters, records, mapTitle };
  const live = useRef(state);
  live.current = state;
  useEffect(
    () =>
      agentCommands.register("windows", (command) => {
        if (command.kind !== "windows") return null;
        const { windows: manager, launchers: kinds, characters: sheets } = live.current;
        const list = () => manager.windows.map((item) => ({ key: item.key, kind: item.kind, title: item.title, poppedOut: item.popped, minimized: Boolean(item.minimized) }));
        if (command.action === "list") return { open: list(), kinds: [...kinds.map((item) => entryId(item)), "sheet", "book", "images", "picture", "note", "themes", "decals", "wallpapers", "gmicons", "towers", "deathmarkers", "krits", "dice", "system", "charselect", "cards"] };
        let key: string = command.window ?? "";
        if (command.window === "note") {
          const id = String(command.record ?? "");
          if (!id) throw new Error("Which note? record is its id.");
          if (command.action === "open") manager.open("note", id, id);
          key = `note:${id}`;
        } else if (command.window === "picture") {
          // record: "<book>|<file>", a picture out on its own.
          const picture = String(command.record ?? "");
          if (!picture.includes("|")) throw new Error('Which picture? record is "<book id>|<file>" (kraken_books contents).');
          if (command.action === "open") manager.open("picture", picture.split("|")[1].split("/").pop() ?? picture, picture);
          key = `picture:${picture}`;
        } else if (command.window === "record") {
          // record: a record's id, or its name.
          const wanted = String(command.record ?? "");
          const found = live.current.records[wanted] ?? Object.values(live.current.records).find((item) => item.name.toLowerCase() === wanted.toLowerCase());
          if (!found) throw new Error(`No record "${wanted}" shown here.`);
          if (command.action === "open") manager.open("record", found.name, found.id);
          key = `record:${found.id}`;
        } else if (command.window === "book") {
          const book = String(command.record ?? "");
          if (!book) throw new Error("Which book? Give its id (kraken_books list).");
          if (command.action === "open") manager.open("book", book, book);
          key = `book:${book}`;
        } else if (command.window === "sheet") {
          const wanted = String(command.record ?? "").toLowerCase();
          const record = sheets.find((item) => item.id === command.record || item.name.toLowerCase() === wanted);
          if (!record) throw new Error(`No character "${command.record ?? ""}".`);
          if (command.action === "open") manager.open("sheet", record.name, record.id);
          key = `sheet:${record.id}`;
        } else {
          const launcher =
            command.window === "themes"
              ? { kind: "themes" as const, title: "Themes" }
              : command.window === "decals"
                ? { kind: "decals" as const, title: "Background Decal" }
              : command.window === "wallpapers"
                ? { kind: "wallpapers" as const, title: "Desktop Wallpaper" }
                : command.window === "dice"
                  ? { kind: "dice" as const, title: "Dice" }
                  : command.window === "map"
                    ? live.current.mapTitle
                      ? { kind: "map" as const, title: live.current.mapTitle }
                      : (() => {
                          throw new Error("No map is open on the table.");
                        })()
                  : command.window === "gmicons"
                    ? { kind: "gmicons" as const, title: GM("GM Icon") }
                  : command.window === "towers"
                    ? { kind: "towers" as const, title: "Dice Tower" }
                  : command.window === "deathmarkers"
                    ? { kind: "deathmarkers" as const, title: "Death Markers" }
                  : command.window === "charselect"
                    ? { kind: "charselect" as const, title: "Character Selection" }
                  : command.window === "readaloud"
                    ? { kind: "readaloud" as const, title: "Read aloud" }
                  : command.window === "krits"
                    ? { kind: "krits" as const, title: "Critical Hits & Fumbles" }
                  : command.window === "cards"
                    ? cardsStore.settings().on
                      ? { kind: "cards" as const, title: "Cards" }
                      : (() => {
                          throw new Error("Ability cards are off at this seat: turn them on in Settings first.");
                        })()
                  : kinds.find((item) => entryId(item) === command.window || (item.kind === command.window && !item.payload)) ?? kinds.find((item) => item.kind === command.window);
          if (!launcher) throw new Error(`No window "${command.window ?? ""}". Kinds: ${kinds.map((item) => entryId(item)).join(", ")}, sheet.`);
          if (command.action === "open") manager.open(launcher.kind, launcher.title, "payload" in launcher ? launcher.payload : undefined);
          // (The window's own key: "characters" is the sidebar's Characters, Character Selection's window.)
          if ("payload" in launcher && launcher.payload) key = `${launcher.kind}:${launcher.payload}`;
          else key = launcher.kind;
        }
        if (command.action === "open") return { opened: key };
        if (!manager.windows.some((item) => item.key === key)) throw new Error(`${key} is not open.`);
        if (command.action === "close") manager.close(key);
        if (command.action === "dock") manager.dockBack(key);
        if (command.action === "minimize") manager.minimize(key);
        if (command.action === "restore") manager.restore(key);
        if (command.action === "popout" && !manager.popOut(key)) throw new Error("The window could not pop out.");
        return { [command.action]: key };
      }),
    [],
  );
}
