import { useEffect, useMemo, useState } from "react";
import type { KrakenPacksView } from "../kraken";
import { Icon } from "../ui/icons";

// Kraken packs (the Books window's Packs tab, the GM's own app): the GM's FG
// books made into Kraken's own files (.kpack), one per book, in one folder
// (Documents/Maelstrom VTT/Packs). Copy that folder to any computer with Kraken
// and the books open there with no Fantasy Grounds and no .mod files. A pack
// is made from the FG module once; "Make again" after the module changes.
export function PacksPanel({ ruleset }: { ruleset: string }) {
  const api = window.kraken?.packs;
  const [view, setView] = useState<KrakenPacksView | null>(null);
  const [every, setEvery] = useState(false);
  const [error, setError] = useState("");
  const [refreshing, setRefreshing] = useState(false);
  const [refreshTick, setRefreshTick] = useState(0);
  const wanted = every ? "" : ruleset;
  useEffect(() => {
    if (!api) return;
    let live = true;
    const load = () =>
      api
        .view({ ruleset: wanted })
        .then((next) => {
          if (live) {
            setView(next);
            setError("");
          }
        })
        .catch((reason: Error) => live && setError(reason.message));
    load();
    const off = api.onEvent(load);
    // While packs are being made, how far along.
    const timer = window.setInterval(() => view?.making && load(), 1000);
    return () => {
      live = false;
      off();
      window.clearInterval(timer);
    };
  }, [api, wanted, Boolean(view?.making)]);
  const missing = useMemo(() => (view?.books ?? []).filter((book) => !book.packOnly && (!book.pack || !book.pack.current) && !book.state), [view]);
  if (!api) return null;
  const make = (ids: string[]) =>
    api
      .make(ids)
      .then(() => api.view({ ruleset: wanted }).then(setView))
      .catch((reason: Error) => setError(reason.message));
  const failedOf = (id: string) => view?.failed.find((item) => item.id === id)?.error ?? "";
  const refresh = async () => {
    setRefreshing(true);
    setError("");
    try {
      await window.kraken?.contentRefresh?.();
      setView(await api.view({ ruleset: wanted }));
      setRefreshTick((n) => n + 1);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not refresh the packs folder.");
    } finally {
      setRefreshing(false);
    }
  };
  const browseImport = async (mode: "file" | "folder") => {
    const migrate = window.kraken?.migrate;
    if (!migrate) return;
    setError("");
    try {
      const picked = await migrate.pick(mode);
      if (!picked) return;
      await migrate.importPack({ path: picked });
      setView(await api.view({ ruleset: wanted }));
      setRefreshTick((n) => n + 1);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not import that file or folder.");
    }
  };
  return (
    <div className="packs-panel" data-packs>
      <p className="hint">
        Your .mod modules as <b>Maelstrom packs</b>: one file per book, with its pages, records, maps (walls and doors too) and pictures. Copy the packs folder to any computer with Maelstrom and the books open there, with no .mod files. A pack is yours: keep it to yourself.
      </p>
      <div className="packs-bar">
        <button type="button" className="ghost" data-action="packs-folder" title={view?.folder ?? ""} onClick={() => void api.openFolder()}>
          <Icon name="open" size={15} /> Open the packs folder
        </button>
        {window.kraken?.migrate ? (
          <>
            <button type="button" className="ghost" data-action="packs-browse-file" title="Import any .mod, Foundry .zip, or .kpack from anywhere on disk" onClick={() => void browseImport("file")}>
              Import file…
            </button>
            <button type="button" className="ghost" data-action="packs-browse-folder" title="Import an unpacked FG module folder or Foundry module folder from anywhere on disk" onClick={() => void browseImport("folder")}>
              Import folder…
            </button>
          </>
        ) : null}
        <button type="button" className="ghost" data-action="packs-refresh" disabled={refreshing} title="Re-read your Packs folder and modules without restarting" onClick={() => void refresh()}>
          {refreshing ? "Refreshing…" : "Refresh"}
        </button>
        <label title="Show the books of every game, not only this campaign's">
          <input type="checkbox" checked={every} data-packs-every onChange={(event) => setEvery(event.target.checked)} /> Every game
        </label>
        <button type="button" data-action="packs-make-all" disabled={missing.length === 0} title="Make a pack of each book here that has none, or an older one" onClick={() => void make(missing.map((book) => book.id))}>
          Make {missing.length || "no"} pack{missing.length === 1 ? "" : "s"}
        </button>
      </div>
      {view?.making ? (
        <p className="packs-making" data-packs-making={view.making.id}>
          Making {view.books.find((book) => book.id === view.making?.id)?.title ?? view.making.id}
          {view.making.total ? `: pictures ${view.making.done ?? 0} of ${view.making.total}` : "…"}
          {view.making.waiting ? ` (${view.making.waiting} more waiting)` : ""}
        </p>
      ) : null}
      {error ? <p className="hint">{error}</p> : null}
      <div className="packs-list" role="list">
        {!view ? <p className="hint">Looking for your books…</p> : null}
        {view && view.books.length === 0 ? <p className="hint">No .mod modules for {wanted || "any game"} on this computer.</p> : null}
        {(view?.books ?? []).map((book) => {
          const failed = book.state === "failed" ? failedOf(book.id) : "";
          const status = book.state === "making" ? "Making…" : book.state === "waiting" ? "Waiting" : failed ? "Could not make it" : book.packOnly ? "Pack (no .mod here)" : book.pack ? (book.pack.current ? "Pack made" : "Pack older than the module") : "No pack yet";
          return (
            <div key={book.id} className={book.pack?.current ? "packs-row done" : "packs-row"} role="listitem" data-pack-book={book.id} data-pack-state={book.state || (book.pack ? (book.pack.current ? "made" : "old") : "none")}>
              <span className="packs-title">
                <b>{book.title}</b>
                <small>
                  {book.ruleset || "Any game"}
                  {book.hasBook ? "" : " · pictures and tokens"} · {status}
                </small>
                {failed ? <small className="packs-error">{failed}</small> : null}
              </span>
              {book.packOnly ? null : (
                <button type="button" className="ghost" data-pack-make={book.id} disabled={book.state === "making" || book.state === "waiting"} onClick={() => void make([book.id])}>
                  {book.pack ? "Make again" : "Make pack"}
                </button>
              )}
            </div>
          );
        })}
      </div>
      <FoundryModules onMade={() => void api.view({ ruleset: wanted }).then(setView)} making={view?.making?.id ?? ""} refreshTick={refreshTick} />
    </div>
  );
}

// Foundry VTT's modules on this computer (what the GM bought for Foundry: adventures, map packs), made packs:
// their maps (walls, doors, lights, sounds, pins), story, creatures, items and tables come with the GM.
function FoundryModules({ onMade, making, refreshTick }: { onMade: () => void; making: string; refreshTick: number }) {
  const api = window.kraken?.packs;
  const [open, setOpen] = useState(false);
  const [view, setView] = useState<Awaited<ReturnType<NonNullable<NonNullable<typeof api>["foundry"]>>> | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    if (!open || !api?.foundry) return;
    let live = true;
    void api
      .foundry()
      .then((next) => live && setView(next))
      .catch((reason: Error) => live && setError(reason.message));
    return () => {
      live = false;
    };
  }, [open, api, making, refreshTick]);
  if (!api?.foundry || !api.makeFoundry) return null;
  const make = (ids: string[]) =>
    api.makeFoundry!(ids)
      .then(() => {
        onMade();
        return api.foundry!().then(setView);
      })
      .catch((reason: Error) => setError(reason.message));
  const missingFoundry = (view?.modules ?? []).filter((m) => !m.made && !m.state);
  return (
    <section className="packs-foundry" data-packs-foundry>
      <div className="packs-bar">
        <button type="button" className="ghost" data-action="packs-foundry" aria-expanded={open} onClick={() => setOpen((was) => !was)} title="Bring in what you bought for Foundry VTT: adventures and map packs">
          <Icon name="open" size={15} /> From Foundry VTT
        </button>
        {open && missingFoundry.length > 0 ? (
          <button type="button" data-action="packs-foundry-make-all" onClick={() => void make(missingFoundry.map((m) => m.id))}>
            Make {missingFoundry.length} Foundry pack{missingFoundry.length === 1 ? "" : "s"}
          </button>
        ) : null}
      </div>
      {open ? (
        <div className="packs-list" role="list">
          {error ? <p className="hint">{error}</p> : null}
          {!view ? <p className="hint">Looking for your Foundry modules…</p> : null}
          {view && view.modules.length === 0 ? <p className="hint">No Foundry modules with maps, journals or creatures in {view.folder}.</p> : null}
          {(view?.modules ?? []).map((module) => (
            <div key={module.id} className={module.made ? "packs-row done" : "packs-row"} role="listitem" data-foundry-module={module.id} data-pack-state={module.state || (module.made ? "made" : "none")}>
              <span className="packs-title">
                <b>{module.title}</b>
                <small>
                  {module.system === "dnd5e" ? "D&D 5E" : module.system || "Any game"} · {module.packs.join(", ")} · {module.state === "making" ? "Making…" : module.state === "waiting" ? "Waiting" : module.made ? "Pack made" : "No pack yet"}
                </small>
                {/* What its pack could not bring over: said, never silent. */}
                {module.made && module.notes?.length ? (
                  <small className="hint" data-foundry-notes>
                    {module.notes.join(" ")}
                  </small>
                ) : null}
              </span>
              <button type="button" className="ghost" data-foundry-make={module.id} disabled={Boolean(module.state)} onClick={() => void make([module.id])}>
                {module.made ? "Make again" : "Make pack"}
              </button>
            </div>
          ))}
        </div>
      ) : null}
    </section>
  );
}
