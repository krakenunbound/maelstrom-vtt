import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { type Session } from "../session/useSession";
import { diceStore, rolling } from "../dice/diceStore";
import { Icon } from "./icons";
import { useWindows } from "./Windows";

// FG's Desktop: Combat actions and Interface actions (TOAST_COMBAT, TOAST_INTERFACE, this person's seconds): a note
// in the corner for each attack, damage, healing, save and effect this person sees in the chat, and for a record added
// or deleted (not a book's, copied in when it is made active; a burst is one note).
type ActionToast = { id: number; kind: "combat" | "record"; title: string; text: string; open?: { id: string; name: string } };
let toastCount = 0;

// A record's kind in the GM's words (not its type's id: "treasureparcel" is a parcel), as the sidebar's lists say it.
const RECORD_WORDS: Record<string, string> = { treasureparcel: "parcel", battle: "encounter", battlerandom: "random encounter", npc: "NPC", item: "item", table: "table", story: "story", note: "note", character: "character", image: "image", quest: "quest", effect: "effect", spell: "spell" };
const recordWord = (type: string) => RECORD_WORDS[type] ?? type.replace(/([a-z])([A-Z])/g, "$1 $2").toLowerCase();
export function ActionToasts({ session }: { session: Session }) {
  const settings = useSyncExternalStore(diceStore.subscribe, diceStore.settings);
  const [toasts, setToasts] = useState<ActionToast[]>([]);
  // The chat lines already seen, by when, who and what (not the time alone: a player's clock may differ from the
  // GM's; not the line object: a damage card's update replaces it).
  const seen = useRef<Set<string> | null>(null);
  const keyOf = (line: { at: number; from: string; text?: string; roll?: { label?: string } }) => `${line.at}|${line.from}|${line.roll?.label ?? line.text ?? ""}`;
  const known = useRef<Map<string, { id: string; name: string; type: string }> | null>(null);
  const windows = useWindows();
  const show = (kind: ActionToast["kind"], title: string, text: string, seconds: number, open?: ActionToast["open"]) => {
    if (!seconds) return;
    const id = ++toastCount;
    setToasts((now) => [...now, { id, kind, title, text, ...(open ? { open } : {}) }].slice(-4));
    window.setTimeout(() => setToasts((now) => now.filter((item) => item.id !== id)), seconds * 1000);
  };
  // Combat: the chat's new lines.
  useEffect(() => {
    if (!seen.current) {
      seen.current = new Set(session.chat.map(keyOf));
      return;
    }
    const fresh = session.chat.filter((line) => !seen.current?.has(keyOf(line)));
    for (const line of fresh) seen.current.add(keyOf(line));
    if (seen.current.size > 2000) seen.current = new Set(session.chat.map(keyOf));
    if (!fresh.length) return;
    for (const line of fresh.slice(-4)) {
      const label = String(line.roll?.label ?? "");
      const tag = /^\[(ATTACK|DAMAGE|HEAL|SAVE|EFFECT|CONCENTRATION)\]/i.exec(label)?.[1] ?? /^\[(EFFECT)\]|^Effect \[/.exec(line.text ?? "")?.[0];
      if (!tag) continue;
      const words = label ? `${label.replace(/\[(?:TYPE|MANUAL)[^\]]*\]/g, "").replace(/\s+/g, " ").trim()}${line.roll ? ` = ${line.roll.total}` : ""}` : String(line.text ?? "");
      const secs = settings.toastCombat ?? 0;
      if (secs > 0) rolling.whenSettled(() => show("combat", line.from, words.slice(0, 160), secs));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [session.chat]);
  // Records: added or deleted (the campaign's own; a book's copied in on activation are not news).
  useEffect(() => {
    const now = new Map(Object.values(session.records).filter((record) => !record.source).map((record) => [record.id, { id: record.id, name: record.name, type: record.type }]));
    const before = known.current;
    known.current = now;
    if (!before) return;
    const added = [...now.entries()].filter(([id]) => !before.has(id)).map(([, record]) => record);
    const gone = [...before.entries()].filter(([id]) => !now.has(id)).map(([, record]) => record);
    // "New parcel: Shipwreck Treasure Hoard" (a click opens it); "Deleted note: Old plans".
    const say = (list: { id: string; name: string; type: string }[], verb: string) => {
      if (!list.length) return;
      const one = list.length === 1 ? list[0] : null;
      show("record", one ? `${verb} ${recordWord(one.type)}:` : verb, one ? one.name : list.length > 3 ? `${list.length} records` : list.map((record) => `${recordWord(record.type)} ${record.name}`).join(", "), settings.toastInterface ?? 3, verb === "New" && one ? { id: one.id, name: one.name } : undefined);
    };
    say(added, "New");
    say(gone, "Deleted");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [session.records]);
  if (!toasts.length) return null;
  return (
    <div className="action-toasts" role="status" aria-live="polite">
      {toasts.map((toast) => (
        <p key={toast.id} className={`action-toast ${toast.kind}`} data-action-toast={toast.kind}>
          <b>{toast.title}</b>{" "}
          {toast.open ? (
            <button type="button" className="link action-toast-open" title={`Open ${toast.open.name}`} onClick={() => windows.open("record", toast.open!.name, toast.open!.id)}>
              {toast.text}
            </button>
          ) : (
            toast.text
          )}
        </p>
      ))}
    </div>
  );
}

// A ready check the GM called: until this player answers I'm back, a banner at the top of their screen (chat may be closed
// or scrolled while they were away).
export function ReadyBanner({ session }: { session: Session }) {
  if (session.role === "dm") return null;
  const me = session.players.find((seat) => seat.id === session.selfId)?.name ?? "";
  const ready = [...session.chat].reverse().find((line) => line.ready)?.ready;
  if (!me || !ready?.open || !ready.waiting.includes(me)) return null;
  return (
    <div className="ready-banner" role="alert" data-ready-banner>
      <span>The GM asks: are you back at the table?</span>
      <button type="button" className="play-button" data-action="ready-back" onClick={() => session.tableCommand({ type: "ready-back", id: ready.id })}>
        I'm back
      </button>
    </div>
  );
}

export function TableToast({ session, mapOpen }: { session: Session; mapOpen: boolean }) {
  const { error, clearError } = session;
  const notice = mapOpen ? null : session.notice;
  useEffect(() => {
    if (!error) return;
    const timer = setTimeout(clearError, 6000);
    return () => clearTimeout(timer);
  }, [error, clearError]);
  if (!error && !notice) return null;
  return (
    <div className={`table-toast${error ? " is-error" : ""}`} role={error ? "alert" : "status"} data-table-toast={error ? "error" : "notice"} onClick={error ? clearError : undefined}>
      {error ?? notice}
    </div>
  );
}

// How long this sitting has run: since the table opened on this screen, kept across a reload of the page.
export function SessionClock() {
  const [now, setNow] = useState(() => Date.now());
  const [start] = useState(() => {
    const kept = Number(sessionStorage.getItem("kraken-session-start"));
    if (Number.isFinite(kept) && kept > 0 && Date.now() - kept < 24 * 3600 * 1000) return kept;
    const at = Date.now();
    sessionStorage.setItem("kraken-session-start", String(at));
    return at;
  });
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 30000);
    return () => window.clearInterval(timer);
  }, []);
  useEffect(() => () => sessionStorage.removeItem("kraken-session-start"), []);
  const minutes = Math.max(0, Math.floor((now - start) / 60000));
  const shown = `${Math.floor(minutes / 60)}:${String(minutes % 60).padStart(2, "0")}`;
  return (
    <span className="session-clock" data-session-minutes={minutes} title={`This session has run ${Math.floor(minutes / 60)} h ${minutes % 60} min (since the table opened)`}>
      <Icon name="hourglass" size={13} /> {shown}
    </span>
  );
}
