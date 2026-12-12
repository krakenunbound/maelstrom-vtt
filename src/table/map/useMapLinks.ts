import type { TableRecord, MapToken } from "../../session/useSession";
import { matchSound } from "../../books/reader/bookSounds";
import { useBookWindows } from "../../books/reader/useBookWindows";
import { pinClick } from "../mapDrops";
import { useWindows } from "../../ui/Windows";
import { showSheetTab } from "../../core/sheet/sheetTab";
import { ACT_TAB, actorFor, whisperTargetOf } from "../tokenRing";
import { sound } from "../../sound/soundEngine";
import type { MapActions, MapScene } from "./mapTypes";

type MapLinksInput = {
  gm: boolean;
  me: string;
  tokens: MapToken[];
  records: TableRecord[];
  targeted: string[];
  actions: MapActions;
  scene: MapScene;
  setHint: React.Dispatch<React.SetStateAction<string>>;
};

export function useMapLinks({
  gm, me, tokens, records, targeted, actions, scene, setHint,
}: MapLinksInput) {
  // A token's combat tracker entry: the one tied to that very token, else (a
  // token placed before the fight) the first for its record.
  const entryFor = (hit: MapToken | null) => {
    if (!hit) return null;
    const entries = actions.combat?.entries ?? [];
    return entries.find((item) => item.tokenId === hit.id) ?? (hit.recordId ? entries.find((item) => item.recordId === hit.recordId) : undefined) ?? null;
  };

  const bookWindows = useBookWindows();
  const windows = useWindows();
  // FG's double-click on a token: its sheet (a character, the GM's or its player's) or its record (the GM's).
  // The ring's Whisper and Act on it (tokenRing.ts): a player's character targets the token and its sheet opens at its
  // combat tab when the game's sheet has one.
  const whisperTarget = (token: MapToken) => whisperTargetOf(token, gm);
  const actOn = (token: MapToken): (() => void) | null => {
    const actor = actorFor(token, gm, me, tokens, records);
    if (!actor) return null;
    return () => {
      // As Ctrl+click: the target is the acting character's (its tracker entry, when it is in the fight).
      const actorToken = tokens.find((item) => item.mine && item.recordId === actor.id);
      if (!targeted.includes(token.id)) actions.ct("target", { tokenId: token.id, sourceId: actorToken ? entryFor(actorToken)?.id : undefined });
      showSheetTab(actor.id, ACT_TAB);
      windows.open("sheet", actor.name, actor.id);
    };
  };
  const openTokenRecord = (token: MapToken) => {
    const record = token.recordId ? records.find((item) => item.id === token.recordId) : null;
    if (!record) return;
    if (record.type === "character" && (gm || token.mine)) windows.open("sheet", record.name, record.id);
    else if (gm) windows.open("record", record.name, record.id);
  };
  // FG's reach underlay: a ring on hover, the creature's reach (an NPC's own or the longest "reach N ft." of its
  // actions; 5 ft else), in squares beyond its edge.
  const reachSquares = (token: MapToken) => {
    const record = token.recordId ? records.find((item) => item.id === token.recordId) : null;
    const data = (record?.data ?? {}) as Record<string, unknown>;
    const own = Number(/(\d+)/.exec(String(data.reach ?? ""))?.[1]);
    const fromActions = Object.values((data.actions ?? {}) as Record<string, { desc?: string }>)
      .map((row) => Number(/reach (\d+)\s*ft/i.exec(String(row?.desc ?? ""))?.[1]))
      .filter(Number.isFinite);
    const feet = Number.isFinite(own) && own > 0 ? own : fromActions.length ? Math.max(...fromActions) : 5;
    return feet / (scene.grid.distance > 0 ? scene.grid.distance : 5);
  };
  // A map pin (FG's shortcut): its story entry opens in the book; an encounter goes to the tracker.
  // Another map: its picture in the image window. Any other record (a story entry, a creature): its window.
  // A sound: the GM's plays for the table (a second click stops it), a player's on their own screen only.
  function playPinSound(id: string, kind: "oneshots" | "sfx" | "ambience" | "music", table: boolean) {
    if (sound.isPlaying(id)) {
      if (table) {
        if (kind === "ambience") for (const loop of (actions.soundscape?.ambience ?? []).filter((item) => item.id === id || item.id.startsWith(`${id}/`))) actions.soundCommand?.({ type: "ambience", action: "remove", id: loop.id });
        else if (kind === "music") actions.soundCommand?.({ type: "music", action: "stop" });
        else actions.soundCommand?.({ type: "sound-stop", id });
      }
      sound.stop(id);
      return;
    }
    if (!table) void sound.play(id, kind);
    else if (kind === "ambience") actions.soundCommand?.({ type: "ambience", action: "add", id });
    else if (kind === "music") actions.soundCommand?.({ type: "music", action: "play", id });
    else actions.soundCommand?.({ type: "sound-play", id });
  }
  function openPin(link: { kind: string; id: string }, text = "") {
    const click = pinClick(link, gm);
    if (click.do === "record") {
      windows.open(click.id.includes("|") ? "bookrecord" : "record", text || "Record", click.id);
      return;
    }
    if (click.do === "note") {
      windows.open("note", text || "Note", click.id);
      return;
    }
    if (click.do === "book") {
      if (click.page) bookWindows.openPage(click.book, click.page, text);
      else bookWindows.openBook(click.book, text || click.book);
      return;
    }
    if (click.do === "picture") {
      bookWindows.openPicture({ book: click.book, file: click.file, name: text || click.file.split("/").pop() || "Picture" });
      return;
    }
    if (click.do === "sound") {
      playPinSound(click.sound, click.kind, click.table);
      return;
    }
    if (click.do !== "fg") return;
    const [record, ...rest] = link.id.split("@");
    // A map made before pins dropped FG's "@*" (this module) kept it in front of the book's name.
    const module = rest.join("@").replace(/^\*@/, "");
    // FG's sound pin (a Sound: Context or sound set): Maelstrom's own sound of its name, for the table (the GM's).
    if (/^sound/.test(record)) {
      if (!gm) return;
      void Promise.all([actions.bookFetch?.<{ name: string }>("record", { book: module, path: `${record}@${module}` }).catch(() => null), actions.soundList?.()])
        .then(([found, library]) => {
          const name = found?.name || text;
          const id = library ? matchSound(name, "ambience", library.groups) || matchSound(name, "sfx", library.groups) : "";
          if (id) playPinSound(id, id.startsWith("ambience/") ? "ambience" : "sfx", true);
          else setHint(`No sound matches "${name}": drop one from the Sound window onto the map to make a sound pin.`);
        })
        .catch(() => undefined);
      return;
    }
    const page = /^reference\.refmanualdata\.([^.]+)$/.exec(record)?.[1];
    if (page) bookWindows.openPage(module, page, text);
    else if (/^encounter\./.test(record)) {
      if (gm) windows.open("story", text || "Story", `${record}@${module}`);
    } else if (/^image\./.test(record)) {
      void actions.bookFetch?.<{ name: string; data: { image?: { bitmap?: string; layers?: { layer?: unknown } } } }>("record", { book: module, path: `${record}@${module}` })
        .then((found) => {
          const layers = ([] as { type?: string; bitmap?: string }[]).concat((found.data.image?.layers?.layer as never) ?? []);
          const file = layers.find((layer) => layer.type === "image" && layer.bitmap)?.bitmap ?? found.data.image?.bitmap;
          if (file) bookWindows.openPicture({ book: module, file, name: found.name });
        })
        .catch(() => undefined);
    } else if (gm) bookWindows.openRecord(module, `${record}@${module}`, text);
  }

  return {
    entryFor, whisperTarget, actOn, openTokenRecord, reachSquares, openPin,
  };
}
