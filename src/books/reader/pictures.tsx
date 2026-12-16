import { useEffect, useState, useSyncExternalStore } from "react";
import type { Session, ShownImage } from "../../session/useSession";
import { Icon } from "../../ui/icons";
import { useWindows } from "../../ui/Windows";
import { slotDrag } from "../../ui/linkDrag";
import { imageWindow, type MapSpot } from "../../table/imageWindow";
import { GM } from "../../ui/gmTitle";
import { type MenuItem, useContextMenu } from "./useContextMenu";
import { ShareButton } from "./bookSounds";

// Books, as FG's Library: the Books window lists the campaign's active books
// (by category, with their covers), and Activation every module for its game;
// a book opens to its chapters and pages, with pictures and links; a picture
// or map opens in the Pictures window, a tab each. The players read only the
// books the GM opens to them (never an adventure); the GM shows them a
// picture or map with the share symbol, and it opens as a tab on their screens.

// The pictures open on this screen (tabs), besides those the GM has shown;
// which are out in a window of their own; and which shown ones this screen
// closed (a shown picture comes back when the GM shows it again).
export type Tab = { book: string; file: string; name: string };

// A map link's spot (data-at "x,y,r", see electron/books.cjs aroundOf): where the map opens.
export function spotOf(at: string | undefined): MapSpot | undefined {
  const [x, y, r] = String(at ?? "").split(",").map(Number);
  return at && Number.isFinite(x) && Number.isFinite(y) ? { x, y, r: Number.isFinite(r) ? r : 0 } : undefined;
}
export const keyOf = (item: { book: string; file: string }) => `${item.book}|${item.file}`;
type PictureState = { tabs: Tab[]; active: string; out: Set<string>; hidden: Set<string> };
const EMPTY_PICTURES: PictureState = { tabs: [], active: "", out: new Set(), hidden: new Set() };
const pictureScopeOf = (session: Session) => {
  const table = session.hostInfo ? `host:${session.hostInfo.port}` : (session.remoteLabel || "");
  const seatName = session.players.find((item) => item.id === session.selfId)?.name ?? session.selfId ?? "";
  return `${table}|${session.role ?? ""}|${seatName}`;
};
export const pictures = (() => {
  const scopes = new Map<string, PictureState>();
  let currentScope = "";
  const listeners = new Set<() => void>();
  const stateOf = (scope = currentScope): PictureState => scopes.get(scope) ?? EMPTY_PICTURES;
  const setScopeState = (scope: string, next: PictureState) => {
    scopes.set(scope, next);
    for (const listener of listeners) listener();
  };
  if (typeof window !== "undefined") {
    window.addEventListener("kraken:table-left", () => {
      if (scopes.size === 0) return;
      scopes.clear();
      currentScope = "";
      for (const listener of listeners) listener();
    });
  }
  return {
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    setScope(scope: string) {
      currentScope = scope;
    },
    get: (scope?: string) => stateOf(scope ?? currentScope),
    clear() {
      scopes.clear();
      currentScope = "";
      for (const listener of listeners) listener();
    },
    open(tab: Tab, scope = currentScope) {
      const cur = stateOf(scope);
      const k = keyOf(tab);
      const tabs = cur.tabs.some((item) => keyOf(item) === k) ? cur.tabs : [...cur.tabs, tab];
      const hidden = new Set([...cur.hidden].filter((key) => key !== k));
      setScopeState(scope, { ...cur, tabs, active: k, hidden });
    },
    close(key: string, scope = currentScope) {
      const cur = stateOf(scope);
      const tabs = cur.tabs.filter((item) => keyOf(item) !== key);
      const out = new Set([...cur.out].filter((item) => item !== key));
      const hidden = new Set([...cur.hidden, key]);
      const active = cur.active === key ? (tabs.length ? keyOf(tabs.at(-1)!) : "") : cur.active;
      setScopeState(scope, { tabs, active, out, hidden });
    },
    setOut(key: string, on: boolean, scope = currentScope) {
      const cur = stateOf(scope);
      const out = new Set(on ? [...cur.out, key] : [...cur.out].filter((item) => item !== key));
      setScopeState(scope, { ...cur, out });
    },
    unhide(key: string, scope = currentScope) {
      const cur = stateOf(scope);
      const hidden = new Set([...cur.hidden].filter((item) => item !== key));
      setScopeState(scope, { ...cur, hidden });
    },
    activate(key: string, scope = currentScope) {
      const cur = stateOf(scope);
      setScopeState(scope, { ...cur, active: key });
    },
  };
})();

// What can be done with a picture or map, wherever it is: open it in
// Pictures, put it out on its own (a window of its own, so a map stays up
// while the book is read) or back in, share it or stop (the GM), close it.
export function usePictureActions(session: Session) {
  const windows = useWindows();
  const gm = session.role === "dm";
  const scope = pictureScopeOf(session);
  const shownOf = (tab: Tab) => session.bookShelf.images.find((item) => keyOf(item) === keyOf(tab));
  const toPictures = (tab: Tab) => {
    pictures.setScope(scope);
    pictures.open(tab, scope);
    windows.open("images", "Pictures");
  };
  const outOnItsOwn = (tab: Tab) => {
    pictures.setScope(scope);
    pictures.open(tab, scope);
    pictures.setOut(keyOf(tab), true, scope);
    windows.open("picture", tab.name, keyOf(tab));
  };
  const backIn = (tab: Tab) => {
    pictures.setScope(scope);
    pictures.setOut(keyOf(tab), false, scope);
    windows.close(`picture:${keyOf(tab)}`);
    toPictures(tab);
  };
  const close = (tab: Tab) => {
    pictures.setScope(scope);
    pictures.close(keyOf(tab), scope);
    windows.close(`picture:${keyOf(tab)}`);
  };
  const items = (tab: Tab, where: "book" | "tab" | "own"): MenuItem[] => {
    const shown = shownOf(tab);
    const list: MenuItem[] = [];
    if (where === "book") list.push({ label: "Open in Pictures", icon: "eye", run: () => toPictures(tab) });
    if (where !== "own") list.push({ label: "Out on its own", icon: "popout", run: () => outOnItsOwn(tab) });
    else list.push({ label: "Back in", icon: "dock", run: () => backIn(tab) });
    if (gm) list.push(shown ? { label: "Stop sharing", icon: "eye-off", run: () => session.hideImage(shown.id) } : { label: "Share with the players", icon: "share", run: () => session.showImage(tab.book, tab.file, tab.name) });
    // FG's share with one: shown to that player alone (more can be added; Share with the players shows everyone).
    if (gm && (!shown || shown.to))
      for (const seat of session.players.filter((item) => item.role === "player" && !shown?.to?.some((name) => name.toLowerCase() === item.name.toLowerCase())))
        list.push({ label: `Show to ${seat.name}`, icon: "character", run: () => session.showImage(tab.book, tab.file, tab.name, [seat.name]) });
    if (gm && shown?.to && shown.to.length) list.push({ label: "Share with everyone", icon: "share", run: () => session.showImage(tab.book, tab.file, tab.name) });
    if (where !== "book") list.push({ label: "Close", icon: "close", run: () => close(tab) });
    return list;
  };
  return { toPictures, outOnItsOwn, backIn, close, items, shownOf };
}

// Pictures: a tab for each picture the GM has shown, and each opened here
// (not those out on their own, or closed here). Right-click for what can be done.
export function ImagesWindow({ session }: { session: Session }) {
  const gm = session.role === "dm";
  const scope = pictureScopeOf(session);
  pictures.setScope(scope);
  const local = useSyncExternalStore(pictures.subscribe, () => pictures.get(scope));
  const actions = usePictureActions(session);
  const menu = useContextMenu();
  const shown = session.bookShelf.images;
  const tabs: (Tab & { shown?: ShownImage })[] = [
    ...shown.map((item) => ({ book: item.book, file: item.file, name: item.name, shown: item })),
    ...local.tabs.filter((tab) => !shown.some((item) => keyOf(item) === keyOf(tab))),
  ].filter((tab) => !local.out.has(keyOf(tab)) && !local.hidden.has(keyOf(tab)));
  // A picture the GM has just shown comes back, and to the front.
  useEffect(() => {
    const latest = shown.find((item) => item.id === session.imageShown?.id);
    if (latest) {
      pictures.unhide(keyOf(latest), scope);
      pictures.activate(keyOf(latest), scope);
    }
  }, [session.imageShown, scope]);
  const active = tabs.find((tab) => keyOf(tab) === local.active) ?? tabs.at(-1);
  if (!active) return <p className="hint">{gm ? "Open a picture or map from a book." : GM("The GM has not shown you any pictures yet.")}</p>;
  return (
    <div className="images-window">
      <div className="images-tabs" role="tablist">
        {tabs.map((tab) => (
          <div key={keyOf(tab)} className={keyOf(tab) === keyOf(active) ? "images-tab on" : "images-tab"} role="tab" aria-selected={keyOf(tab) === keyOf(active)} onContextMenu={(event) => menu.show(event, actions.items(tab, "tab"))}>
            <button type="button" data-image-tab={tab.name} onClick={() => pictures.activate(keyOf(tab), scope)} {...slotDrag({ kind: "picture", book: tab.book, file: tab.file, label: tab.name })}>
              {gm && tab.shown ? <Icon name="share" size={12} /> : null} {tab.name}
            </button>
            <button type="button" className="images-tab-close" aria-label={`Close ${tab.name}`} title="Close" onClick={() => actions.close(tab)}>
              ×
            </button>
          </div>
        ))}
      </div>
      <PictureView session={session} tab={active} shown={active.shown} onMenu={(event) => menu.show(event, actions.items(active, "tab"))} />
      {menu.element}
    </div>
  );
}

// One picture or map, in a window of its own (out of Pictures, so it stays
// up beside the book). Right-click to put it back in, share it, close it.
export function PictureWindow({ session, payload }: { session: Session; payload: string }) {
  const scope = pictureScopeOf(session);
  pictures.setScope(scope);
  const local = useSyncExternalStore(pictures.subscribe, () => pictures.get(scope));
  const actions = usePictureActions(session);
  const menu = useContextMenu();
  const shown = session.bookShelf.images.find((item) => keyOf(item) === payload);
  const [book, ...rest] = payload.split("|");
  const tab = local.tabs.find((item) => keyOf(item) === payload) ?? (shown ? { book: shown.book, file: shown.file, name: shown.name } : { book, file: rest.join("|"), name: rest.join("|").split("/").pop() ?? "Picture" });
  return (
    <div className="images-window picture-window">
      <PictureView session={session} tab={tab} shown={shown} onMenu={(event) => menu.show(event, actions.items(tab, "own"))} />
      {menu.element}
    </div>
  );
}

// FG's lock on every image: unlocked, the image opens in the image window to
// edit (walls, doors, lights, paint, effects, a play test), the same master
// wherever it is opened.
function UnlockButton({ tab }: { tab: Tab }) {
  const [state, setState] = useState("");
  return (
    <button
      type="button"
      className="image-unlock"
      data-action="image-unlock"
      title={state || "Locked: unlock to edit it in the image window (walls, doors, lights, paint), the same image wherever it is opened"}
      aria-label={`Unlock ${tab.name} to edit`}
      onClick={() => {
        setState("Opening…");
        const own = tab.book === "@own";
        void imageWindow
          .open?.({ book: own ? "" : tab.book, file: tab.file, name: tab.name, ...(own ? { own: true } : {}) })
          .then(() => setState(""))
          .catch((error: Error) => setState(error.message));
      }}
    >
      <Icon name="lock" size={14} /> {state ? state : "Unlock to edit"}
    </button>
  );
}

function PictureView({ session, tab, shown, onMenu }: { session: Session; tab: Tab; shown?: ShownImage; onMenu: (event: React.MouseEvent) => void }) {
  const gm = session.role === "dm";
  return (
    <div className="images-view" onContextMenu={onMenu} title="Right-click for more">
      {gm ? (
        <div className="images-share">
          <ShareButton shared={Boolean(shown)} what={tab.name} onClick={() => (shown ? session.hideImage(shown.id) : session.showImage(tab.book, tab.file, tab.name))} />
          <span>{shown ? "Shown to the players" : "Not shared"}</span>
          <UnlockButton tab={tab} />
        </div>
      ) : null}
      <img src={tab.book === "@art" ? session.artUrl(tab.file) : session.bookUrl("picture", tab.book, tab.file)} alt={tab.name} data-image={tab.file} />
    </div>
  );
}
