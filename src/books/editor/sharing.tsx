import { useId, useRef } from "react";
import type { Session, TableRecord, Visibility } from "../../session/useSession";
import { Icon } from "../../ui/icons";
import { hasLink, linkFrom } from "../../ui/linkDrag";
import { GM } from "../../ui/gmTitle";

// Editing the campaign's records, as FG's record windows do once their lock
// is open: the GM's (or the owner's) pencil in the window's header, then the
// record's fields (the game's manifest names them, records.<type>.fields;
// else the fields it and its kind's other records carry), its text in the
// core's editor. The kinds the core knows have their own window: a random
// table (rolled from any window, its rows and columns edited), a story with
// its pages, an encounter, a treasure parcel, a quest. FG's right-click
// Duplicate and Delete (with Undo), Copy to campaign for a book's record,
// and the eye's menu: share with everyone, with some players, or none.

// --- Shared with whom -----------------------------------------------------------
export const isShared = (record: TableRecord) => record.visibility === "all";
export const sharedWith = (record: TableRecord): string[] => (Array.isArray(record.visibility) ? record.visibility : []);

// The players the GM can share with: those seated, those holding a character, those it is shared with now.
export function playerNames(session: Session, record?: TableRecord) {
  const names = new Map<string, string>();
  const add = (name: string) => name && !names.has(name.toLowerCase()) && names.set(name.toLowerCase(), name);
  for (const seat of session.players) if (seat.role === "player") add(seat.name);
  for (const entry of session.roster) add(entry.owner);
  if (record) for (const name of sharedWith(record)) add(name);
  return [...names.values()].sort((a, b) => a.localeCompare(b));
}
export const shareWords = (record: TableRecord) =>
  isShared(record) ? "Shared with everyone" : sharedWith(record).length ? `Shared with ${sharedWith(record).join(", ")}` : record.visibility === "owner" && record.owner ? `${record.owner}'s` : GM("The GM's alone");
export function shareRecord(session: Session, record: TableRecord, visibility: Visibility) {
  return session.op({ op: "update", id: record.id, patch: { visibility } });
}

// One more player for a record (a row dropped on their portrait, FG's share with one).
export function shareWithPlayer(session: Session, record: TableRecord, name: string) {
  if (isShared(record) || sharedWith(record).some((item) => item.toLowerCase() === name.toLowerCase())) return Promise.resolve(record.id);
  return shareRecord(session, record, [...sharedWith(record), name]);
}

// A player's portrait as a drop place (the GM's): a record, a note or a story
// dragged onto it is shared with that player; a picture is shown to them.
export function shareDrop(session: Session, player: string) {
  return {
    onDragOver: (event: React.DragEvent) => {
      // A link to share, or words (a number) to whisper to them (FG's text dropped on a portrait).
      if (!hasLink(event) && ![...event.dataTransfer.types].includes("text/plain")) return;
      event.preventDefault();
      event.currentTarget.classList.add("share-drop");
    },
    onDragLeave: (event: React.DragEvent) => event.currentTarget.classList.remove("share-drop"),
    onDrop: (event: React.DragEvent) => {
      event.currentTarget.classList.remove("share-drop");
      const link = linkFrom(event);
      if (!link) {
        const words = event.dataTransfer.getData("text/plain").trim().slice(0, 500);
        if (!words) return;
        event.preventDefault();
        session.sendChat(words, { to: [player] });
        return;
      }
      event.preventDefault();
      if (link.kind === "picture") return session.showImage(link.book, link.file, link.label, [player]);
      const record = link.kind === "record" || link.kind === "note" ? session.records[link.record] : null;
      if (record) void shareWithPlayer(session, record, player);
    },
  };
}

// The eye (FG's sharing icon) and its menu: everyone, each player, the GM alone.
export function ShareMenu({ session, record, words = false }: { session: Session; record: TableRecord; words?: boolean }) {
  const menuId = useId();
  const menu = useRef<HTMLDivElement>(null);
  const names = playerNames(session, record);
  const some = sharedWith(record);
  // A record of a book shared with the players: they see it through the book (the host marks it viaBook).
  const viaBook = Boolean((record as { viaBook?: boolean }).viaBook);
  const on = isShared(record) || some.length > 0 || viaBook;
  const toggle = (name: string) => {
    const has = some.some((item) => item.toLowerCase() === name.toLowerCase());
    const next = has ? some.filter((item) => item.toLowerCase() !== name.toLowerCase()) : [...some, name];
    void shareRecord(session, record, next.length ? next : "gm");
  };
  return (
    <>
      <button
        type="button"
        className={isShared(record) || viaBook ? "records-share on" : some.length ? "records-share some" : "records-share"}
        data-action="record-share"
        aria-pressed={on}
        aria-haspopup="menu"
        title={viaBook ? "The players see it: its book is shared with them (Modules > Players)" : `${shareWords(record)}: click to choose who sees it`}
        {...({ popovertarget: menuId } as object)}
      >
        <Icon name={on ? "eye" : "eye-off"} size={15} />
        {words ? ` ${isShared(record) ? "Shared" : some.length ? `With ${some.join(", ")}` : "Share with the players"}` : null}
      </button>
      <div
        ref={menu}
        id={menuId}
        className="context-menu share-menu"
        {...({ popover: "auto" } as object)}
        role="menu"
        aria-label={`Share ${record.name}`}
        data-share-menu={record.id}
        onKeyDown={(event) => {
          if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
          event.preventDefault();
          const items = [...(menu.current?.querySelectorAll<HTMLButtonElement>("button") ?? [])];
          const at = items.indexOf(document.activeElement as HTMLButtonElement);
          items[(at + (event.key === "ArrowDown" ? 1 : -1) + items.length) % items.length]?.focus();
        }}
      >
        <button type="button" role="menuitemradio" aria-checked={isShared(record)} data-share="all" onClick={() => (void shareRecord(session, record, "all"), menu.current?.hidePopover())}>
          <Icon name="eye" size={14} /> Everyone
        </button>
        {names.length ? <hr /> : null}
        {names.map((name) => (
          <button key={name} type="button" role="menuitemcheckbox" aria-checked={some.some((item) => item.toLowerCase() === name.toLowerCase())} data-share-player={name} onClick={() => toggle(name)}>
            <Icon name="character" size={14} /> {name}
          </button>
        ))}
        <hr />
        <button type="button" role="menuitemradio" aria-checked={!on} data-share="gm" onClick={() => (void shareRecord(session, record, "gm"), menu.current?.hidePopover())}>
          <Icon name="eye-off" size={14} />{GM(" GM only")}
        </button>
      </div>
    </>
  );
}
