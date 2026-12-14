import type { QuickSlot, Session } from "../session/useSession";
import { useWindows } from "./Windows";
import { useBookWindows } from "../books/reader/useBookWindows";
import { sound } from "../sound/soundEngine";
import { chatRunner } from "./chatRunner";

// Opens a link, wherever it was dropped: a book at its page, a picture, a
// sheet, a note; a sound plays (for the table, from the GM; here, for a player).
export function useOpenLink(session: Session) {
  const windows = useWindows();
  const { openBook, openPage, openPicture } = useBookWindows();
  return (link: QuickSlot) => {
    if (link.kind === "book") {
      if (link.page) openPage(link.book, link.page, link.label);
      else openBook(link.book, link.label);
    }
    else if (link.kind === "picture") {
      // A book map dragged without an image file path (e.g. a scene name) opens as that book's interactive map.
      if (session.role === "dm" && link.book && link.file && !/\.[a-z0-9]{2,5}$/i.test(link.file)) {
        window.dispatchEvent(new CustomEvent("kraken:open-scene", { detail: { adventure: link.book, scene: link.file } }));
      } else {
        openPicture({ book: link.book, file: link.file, name: link.label });
      }
    }
    else if (link.kind === "sheet") windows.open("sheet", link.label, link.record);
    else if (link.kind === "note") windows.open("note", link.label, link.record);
    // A book's own record ("book|path"): its window in the book; a campaign record: its own.
    else if (link.kind === "record") windows.open(link.record.includes("|") ? "bookrecord" : "record", link.label, link.record);
    // Dice and macros run as the chat would run them (who speaks, the tower).
    else if (link.kind === "dice") {
      // Its label too ([DAMAGE] fire, a roll's own name), unless it is only the formula again.
      const label = link.label && link.label !== link.formula ? link.label : "";
      if (chatRunner.run) chatRunner.run(`/roll ${link.formula}${label ? ` #${label}` : ""}`);
      else session.roll(link.formula, label, "", false, "public", "");
    } else if (link.kind === "macro") {
      // Multi-line macro runner with @selected and @target substitution.
      const entries = session.combat?.entries ?? [];
      const activeEntry = entries.find((e) => e.id === session.combat?.active) ?? entries.find((e) => e.mine) ?? null;
      const mySeatName = session.players.find((p) => p.id === session.selfId)?.name ?? "";
      const ownChar = Object.values(session.records ?? {}).find((r) => r.type === "character" && mySeatName && r.owner === mySeatName);
      const selectedName = activeEntry?.name || ownChar?.name || mySeatName || "Character";
      const firstTargetId = activeEntry?.targets?.[0] ?? entries.find((e) => e.mine && e.targets?.length)?.targets?.[0] ?? null;
      const targetName = (firstTargetId ? entries.find((e) => e.id === firstTargetId)?.name : null) || "target";
      const lines = link.text
        .split(/\r?\n/)
        .map((line) => line.trim())
        .filter(Boolean)
        .slice(0, 12);
      for (const rawLine of lines) {
        const expanded = rawLine.replace(/@selected\b/gi, selectedName).replace(/@target\b/gi, targetName);
        chatRunner.run?.(expanded);
      }
    }
    // A desktop window (Cards, Notes, the party sheet...): opened, or brought forward.
    else if (link.kind === "window") windows.open(link.window as never, link.title, link.payload);
    // A map back on the table (the GM's app opens its adventure again if another is open).
    else if (link.kind === "scene") {
      if (session.role === "dm") window.dispatchEvent(new CustomEvent("kraken:open-scene", { detail: { adventure: link.adventure, scene: link.scene } }));
    }
    else if (link.kind === "sound") {
      if (sound.isPlaying(link.sound)) {
        if (session.role === "dm") stopSoundForTable(session, link.sound, link.soundKind);
        sound.stop(link.sound);
      } else if (session.role === "dm") playSoundForTable(session, link.sound, link.soundKind);
      else {
        const resolved = link.soundKind === "ambience" || link.soundKind === "music" || link.soundKind === "oneshots" || link.soundKind === "sfx" ? link.soundKind : "sfx";
        void sound.play(link.sound, resolved);
      }
    }
  };
}
export function playSoundForTable(session: Session, id: string, kind: string) {
  const resolved = kind === "ambience" || kind === "music" ? kind : id.split("/")[0];
  if (resolved === "ambience") session.soundCommand({ type: "ambience", action: "add", id });
  else if (resolved === "music") session.soundCommand({ type: "music", action: "play", id });
  else session.soundCommand({ type: "sound-play", id });
}
export function stopSoundForTable(session: Session, id: string, kind: string) {
  const resolved = kind === "ambience" || kind === "music" ? kind : id.split("/")[0];
  if (resolved === "ambience") for (const loop of session.soundscape.ambience.filter((item) => item.id === id || item.id.startsWith(`${id}/`))) session.soundCommand({ type: "ambience", action: "remove", id: loop.id });
  else if (resolved === "music") session.soundCommand({ type: "music", action: "stop" });
  else session.soundCommand({ type: "sound-stop", id });
}
