import { pickerPreview, usePreviewed, type PreviewKey } from "../pickerPreview";
import { TOWER_LOOKS, TowerArt, towerLook } from "../TowerArt";
import { useEffect, useMemo, useState, type DragEvent, useRef } from "react";
import type { DecalItem, PictureKind, Session, WallpaperFit } from "../../session/useSession";
import { Emblem } from "../Emblem";
import { bundledPicture, useBundledArtwork } from "../bundledArtwork";

// The picture on the table's background, for every seat: FG's desktop decal.
export function TableDecal({ session }: { session: Session }) {
  const id = usePreviewed("decal", session.options.decal);
  const builtin = bundledPicture(session.role, "decal", id);
  useBundledArtwork("decal", builtin);
  if (id === "") return null;
  if (id === "kraken") return <Emblem />;
  const url = builtin || session.decalUrl(id);
  // FG's DECALPOS: in the middle, covering the table, or as large as fits (Maelstrom's emblem stays in the middle).
  return url ? <img key={id} className="emblem decal" data-fit={session.options.decalFit ?? "center"} src={url} alt="" draggable={false} /> : <Emblem />;
}

const KRAKEN: DecalItem = { id: "kraken", name: "Kraken", group: "Maelstrom" };
const cleanError = (error: unknown) => (error instanceof Error ? error.message.replace(/^Error invoking remote method '[^']+': (Error: )?/, "") : "Could not add that picture.");

// The game this campaign is played with (Kraken's own pictures come in a set for each).
// A picture's game folder or name and the campaign's game, spelled loosely: "D&D 5e" and "Traveller 2e"
// go with campaigns of "D&D 5E" and "Traveller" (case, spaces and signs aside, one the start of the other).
function sameGame(folder: string | undefined, game: string): boolean {
  const plain = (text: string) => text.toLowerCase().replace(/[^a-z0-9]/g, "");
  const a = plain(folder ?? "");
  const b = plain(game);
  return !!a && !!b && (a.startsWith(b) || b.startsWith(a));
}

function useCampaignRuleset(session: Session) {
  const [ruleset, setRuleset] = useState("");
  const campaignId = session.hostInfo?.campaignId ?? "";
  useEffect(() => {
    let live = true;
    void window.kraken
      ?.campaigns()
      .then((list) => live && setRuleset(list.find((item) => item.id === campaignId)?.ruleset ?? ""))
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [campaignId]);
  return ruleset;
}

// Choose the background decal, as FG's Select Decal, or the desktop's
// wallpaper (FG's desktop theme): pictures by name, a set for each game
// (this campaign's first), a search, none at all. Better than FG: Browse picks
// a picture from anywhere on this computer (or drop one here); it is copied
// into Kraken's assets folder, so every campaign can use it from then on.
export function DecalPicker({ session, kind = "decal", onClose }: { session: Session; kind?: PictureKind; onClose?: () => void }) {
  const wallpaper = kind === "wallpaper";
  const gmIcon = kind === "gmicon";
  // The dice tower: Kraken's drawn looks first, then the GM's own tower pictures.
  const tower = kind === "tower";
  const current = wallpaper ? session.options.wallpaper : gmIcon ? session.options.gmIcon : tower ? session.options.towerStyle || "stone" : session.options.decal;
  const [items, setItems] = useState<DecalItem[] | null>(null);
  const [failed, setFailed] = useState("");
  const [search, setSearch] = useState("");
  const [group, setGroup] = useState("");
  const [chosen, setChosen] = useState(current);
  const [dropping, setDropping] = useState(false);
  // A click makes it the table's at once (no Apply); Revert, or Cancel in the picker's own window, puts back what was
  // there when the picker opened.
  const previewKey: PreviewKey = wallpaper ? "wallpaper" : gmIcon ? "gmIcon" : tower ? "towerStyle" : "decal";
  const kept = useRef(false);
  // The wallpaper's position (as Windows'), set at once like the pictures.
  const [fit, setFit] = useState<WallpaperFit>(session.options.wallpaperFit ?? "tile");
  const opened = useRef({ id: current, fit: session.options.wallpaperFit ?? "tile" });
  useEffect(() => {
    setChosen(current);
  }, [current]);
  useEffect(() => {
    setFit(session.options.wallpaperFit ?? "tile");
  }, [session.options.wallpaperFit]);
  const choose = (id: string) => {
    setChosen(id);
    if (wallpaper && id) {
      // Panoramic Scene wallpapers (with or without leading numbering) fill the screen; standard tiled wallpapers return to Tile.
      const nextFit: WallpaperFit = /(?:^|\/)(?:\d+[\s_-]+)?Scene[\s_-]/i.test(id) ? "fill" : "tile";
      if (nextFit !== fit) setFit(nextFit);
      apply(id, nextFit);
    } else {
      apply(id);
    }
  };
  useEffect(
    () => () => {
      // Kept: the preview stays until the table's own setting has come back, so nothing flickers to the old one.
      const clear = () => {
        pickerPreview.clear(previewKey);
        if (wallpaper) pickerPreview.clear("wallpaperFit");
      };
      if (kept.current) window.setTimeout(clear, 1500);
      else clear();
    },
    [previewKey, wallpaper],
  );
  const kraken = window.kraken;
  const ruleset = useCampaignRuleset(session);
  const [refreshing, setRefreshing] = useState(false);

  useEffect(() => {
    let live = true;
    session
      .decalList(kind)
      .then((list) => live && setItems(list))
      .catch(() => live && setItems([]));
    return () => {
      live = false;
    };
  }, [session.decalList, kind, session.contentAt]);

  async function refresh() {
    setRefreshing(true);
    setFailed("");
    try {
      setItems(await session.decalList(kind, true));
    } catch (error) {
      setFailed(cleanError(error));
    } finally {
      setRefreshing(false);
    }
  }

  const all = useMemo(
    () => [
      ...(tower
        ? TOWER_LOOKS.map((look): DecalItem => ({ id: look.id, name: look.name, group: "Maelstrom" }))
        : wallpaper || gmIcon
          ? []
          : [KRAKEN]),
      ...(items ?? []),
    ],
    [items, wallpaper, gmIcon, tower],
  );
  // A chip for each set: this campaign's game first, then Kraken's, then the rest.
  const sets = useMemo(() => {
    const names = [...new Set(all.map((item) => item.ruleset ?? item.group))];
    return names.sort((a, b) => Number(sameGame(b, ruleset)) - Number(sameGame(a, ruleset)) || Number(b === "Maelstrom") - Number(a === "Maelstrom"));
  }, [all, ruleset]);
  const shown = useMemo(() => {
    const wanted = search.trim().toLowerCase();
    const mine = (item: DecalItem) => Number(sameGame(item.ruleset, ruleset));
    return all
      .filter((item) => !group || (item.ruleset ?? item.group) === group)
      .filter((item) => !wanted || `${item.group} ${item.name} ${item.ruleset ?? ""}`.toLowerCase().includes(wanted))
      .sort((a, b) => mine(b) - mine(a));
  }, [all, group, search, ruleset]);

  const [savedNote, setSavedNote] = useState(false);
  function apply(id: string, at: WallpaperFit = fit) {
    // The table's own setting, not a preview: it comes straight back (and a change made elsewhere shows at once).
    pickerPreview.clear(previewKey);
    if (wallpaper) pickerPreview.clear("wallpaperFit");
    kept.current = true;
    session.setTableOptions(wallpaper ? { wallpaper: id, wallpaperFit: at } : gmIcon ? { gmIcon: id } : tower ? { towerStyle: id || "stone" } : { decal: id });
    setSavedNote(true);
    window.setTimeout(() => setSavedNote(false), 1800);
  }
  // Back to what was there when the picker opened.
  function revert() {
    setChosen(opened.current.id);
    if (wallpaper) setFit(opened.current.fit);
    apply(opened.current.id, opened.current.fit);
  }

  function added(item: DecalItem) {
    setItems((list) => [item, ...(list ?? []).filter((other) => other.id !== item.id)]);
    choose(item.id);
    setSearch("");
    setGroup("");
  }

  async function browse() {
    setFailed("");
    try {
      const item = await kraken?.pickDecal(kind);
      if (item) added(item);
    } catch (error) {
      setFailed(cleanError(error));
    }
  }

  async function drop(event: DragEvent) {
    event.preventDefault();
    setDropping(false);
    const file = event.dataTransfer.files[0];
    if (!file || !kraken) return;
    setFailed("");
    try {
      added(await kraken.addDecal(file.name, new Uint8Array(await file.arrayBuffer()), kind));
    } catch (error) {
      setFailed(cleanError(error));
    }
  }

  return (
    <div
      className={dropping ? "decal-picker dropping" : "decal-picker"}
      data-kind={kind}
      onDragOver={(event) => {
        if ([...event.dataTransfer.types].includes("Files")) {
          event.preventDefault();
          setDropping(true);
        }
      }}
      onDragLeave={() => setDropping(false)}
      onDrop={(event) => void drop(event)}
    >
      {sets.length > 1 ? (
        <div className="decal-sets" role="tablist" aria-label="Sets">
          <button type="button" role="tab" aria-selected={group === ""} className={group === "" ? "decal-set on" : "decal-set"} onClick={() => setGroup("")}>
            All
          </button>
          {sets.map((name) => (
            <button key={name} type="button" role="tab" aria-selected={group === name} className={group === name ? "decal-set on" : "decal-set"} data-set={name} onClick={() => setGroup(name)}>
              {name}
              {name === ruleset ? <span className="decal-set-mark">this campaign</span> : null}
            </button>
          ))}
        </div>
      ) : null}
      <div className={wallpaper ? "decal-grid walls" : "decal-grid"} role="listbox" aria-label={wallpaper ? "Wallpapers" : "Decals"}>
        {shown.map((item) => (
          <button
            key={item.id}
            type="button"
            role="option"
            aria-selected={chosen === item.id}
            className={chosen === item.id ? "decal-tile on" : "decal-tile"}
            data-decal={item.id}
            title={`${item.group}\n${item.name}`}
            onClick={() => choose(item.id)}
            onDoubleClick={() => onClose?.()}
          >
            {wallpaper ? (
              <span className="decal-thumb wall" style={{ backgroundImage: `url("${session.decalUrl(item.id, "wallpaper")}")` }} />
            ) : (
              <span className={gmIcon ? "decal-thumb icon" : tower ? "decal-thumb tower" : "decal-thumb"}>
                {tower && towerLook(item.id) ? <TowerArt on={chosen === item.id} style={item.id} size={52} /> : item.id === "kraken" ? <Emblem className="decal-image" /> : <img className="decal-image" src={session.decalUrl(item.id, kind)} alt="" loading="lazy" draggable={false} />}
              </span>
            )}
            <span className="decal-name">{item.name}</span>
            {group === "" && item.group !== "Maelstrom" && item.group !== item.name ? <span className="decal-group">{item.group}</span> : null}
          </button>
        ))}
        {items === null ? <p className="hint">Gathering pictures…</p> : null}
        {items !== null && shown.length === 0 ? <p className="hint decal-empty">Nothing by that name.</p> : null}
      </div>
      <div className="decal-search">
        <input type="search" placeholder={wallpaper ? "Search wallpapers" : gmIcon ? "Search icons" : tower ? "Search towers" : "Search decals"} aria-label="Search" value={search} onChange={(event) => setSearch(event.target.value)} />
        <button type="button" className="ghost" data-action="decal-refresh" disabled={refreshing} title="Re-read this assets folder for newly added files without restarting" onClick={() => void refresh()}>
          {refreshing ? "Refreshing…" : "Refresh"}
        </button>
        {kraken ? (
          <button type="button" className="ghost" title="Open the folder Maelstrom keeps these in" onClick={() => void kraken.openDecalFolder(kind)}>
            Assets folder
          </button>
        ) : null}
      </div>
      {tower ? <p className="hint">How the dice tower looks on the table, for everyone. Browse or drop a picture of your own (a PNG with a clear background stands best); it is kept in your assets folder for every campaign.</p> : null}
      {gmIcon ? <p className="hint">Your picture beside everything you say in chat, for the whole table. It follows you into every new campaign.</p> : null}
      {wallpaper ? <p className="hint">A wallpaper repeats across the desktop, so a picture that tiles works best. A picture you add is kept in your assets folder for every campaign.</p> : null}
      {failed ? (
        <p className="error" role="alert">
          {failed}
        </p>
      ) : null}
      <div className="decal-actions">
        {kraken ? (
          <button type="button" data-action="decal-browse" onClick={() => void browse()}>
            Browse…
          </button>
        ) : null}
        {kind === "decal" ? (
          <label className="wallpaper-fit" title="A decal picture in the middle of the table, covering it, or as large as fits. Maelstrom's own emblem stays in the middle.">
            Position{" "}
            <select
              data-setting="decal-fit"
              value={session.options.decalFit ?? "center"}
              onChange={(event) => session.setTableOptions({ decalFit: event.target.value } as never)}
            >
              <option value="center">In the middle</option>
              <option value="fill">Covering the table</option>
              <option value="fit">As large as fits</option>
            </select>
          </label>
        ) : null}
        {wallpaper ? (
          <label className="wallpaper-fit" title="How the picture meets the screen, as Windows' desktop background">
            Position{" "}
            <select
              data-setting="wallpaper-fit"
              value={fit}
              onChange={(event) => {
                const next = event.target.value as WallpaperFit;
                setFit(next);
                apply(chosen, next);
              }}
            >
              <option value="fill">Fill</option>
              <option value="fit">Fit</option>
              <option value="stretch">Stretch</option>
              <option value="tile">Tile</option>
              <option value="center">Centre</option>
            </select>
          </label>
        ) : null}
        {tower ? null : (
          <button type="button" data-action="decal-empty" onClick={() => choose("")}>
            {wallpaper ? "Use Theme Wallpaper" : gmIcon ? "Name Only" : "Use Empty Decal"}
          </button>
        )}
        <span className="spacer" />
        {savedNote ? <span className="hint decal-saved">Applied</span> : null}
        <button type="button" data-action="decal-revert" title="Put back what was there when this opened" disabled={chosen === opened.current.id && (!wallpaper || fit === opened.current.fit)} onClick={revert}>
          Revert
        </button>
        {onClose ? (
          <button type="button" className="primary" data-action="decal-done" onClick={onClose}>
            Done
          </button>
        ) : null}
      </div>
    </div>
  );
}
