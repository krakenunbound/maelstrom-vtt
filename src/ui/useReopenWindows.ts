import { useEffect, useMemo, useRef, useSyncExternalStore } from "react";
import { type Session } from "../session/useSession";
import { diceStore } from "../dice/diceStore";
import { useWindows } from "./Windows";

// FG's Desktop: Restore windows on start (WSAV, this person's, on): the windows open at this table, kept in this
// browser for this person; opened again when they come back (the map is the table's own, opened by itself).
export function useReopenWindows(session: Session, manager: ReturnType<typeof useWindows>) {
  const reopen = useSyncExternalStore(diceStore.subscribe, diceStore.settings).reopenWindows !== false;
  const me = session.players.find((seat) => seat.id === session.selfId)?.name ?? "";
  const table = session.hostInfo?.campaignId ?? session.remoteLabel ?? "";
  const key = me && table ? `kraken-open-windows:${encodeURIComponent(table)}:${encodeURIComponent(me)}` : "";
  const restored = useRef("");
  useEffect(() => {
    if (!key || restored.current === key) return;
    restored.current = key;
    if (!reopen) return;
    try {
      const list = JSON.parse(window.localStorage.getItem(key) ?? "[]") as { kind: string; title: string; payload?: string; minimized?: boolean }[];
      for (const item of Array.isArray(list) ? list.slice(0, 40) : []) {
        if (!item || typeof item.kind !== "string" || item.kind === "map" || item.kind === "imageprep") continue;
        manager.open(item.kind as never, String(item.title ?? ""), item.payload);
        // A window left minimized (tucked in the tray) comes back minimized, not open in front.
        if (item.minimized) manager.minimize(item.payload ? `${item.kind}:${item.payload}` : item.kind);
      }
    } catch {
      /* nothing kept */
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  useEffect(() => {
    for (const item of manager.windows) {
      if ((item.kind !== "note" && item.kind !== "record" && item.kind !== "sheet") || !item.payload) continue;
      const live = session.records[item.payload]?.name;
      if (live && live !== item.title) manager.setTitle(item.key, live);
    }
  }, [manager.windows, manager.setTitle, session.records]);
  const reopenSnapshot = useMemo(
    () => JSON.stringify(manager.windows.filter((item) => item.kind !== "map" && item.kind !== "imageprep").map((item) => ({ kind: item.kind, title: item.title, ...(item.payload ? { payload: item.payload } : {}), ...(item.minimized ? { minimized: true } : {}) }))),
    [manager.windows],
  );
  const lastSavedSnapshot = useRef("");
  useEffect(() => {
    if (!key || restored.current !== key || reopenSnapshot === lastSavedSnapshot.current) return;
    lastSavedSnapshot.current = reopenSnapshot;
    try {
      window.localStorage.setItem(key, reopenSnapshot);
    } catch {
      /* not kept */
    }
  }, [reopenSnapshot, key]);
}
