import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { bookOf } from "../shared/table/restore.mjs";
import { Icon } from "./ui/icons";
import { imageWindow, mapWindow, quickMap, studioOpener, type ImageRef, type QuickMapAsk } from "./table/imageWindow";
import { gridLabel, preferredCandidateIndex, preferredSceneIndex } from "./foundry/geometry";
import { withGrid } from "../shared/map/geometry.mjs";
import type { ImportCandidate } from "./foundry/importBundle";
import { useSession } from "./session/useSession";
import { SetupScreen } from "./setup/SetupScreen";
import { AskHost } from "./ui/Ask";
import { focusView, forgetView, resetAllViews } from "./table/map/camera";
import { exploredStore } from "./table/explored";
import type { MapScene } from "./table/map/mapTypes";
import { forgetMapTiles } from "./table/mapTiles";
import { readSceneImage } from "./table/sceneImages";
import { diceStore } from "./dice/diceStore";
import { agentCommands } from "./ui/agentCommands";
import { hasLink } from "./ui/linkDrag";
import { GM, setGmTitle } from "./ui/gmTitle";
import { reducedMotion } from "./ui/accessibility";
import { rulesetNamed } from "../shared/rulesets/registry.mjs";
import { tokenShapeOf } from "./table/tokenShape";
import { commonName, type TableAdventure, type ShelfBook, releaseImages, toTable } from "./foundry/tableAdventure";
import { diceSettings } from "./dice/applyDiceSettings";
import { targetersOf, targetLinksOf, targetedTokens } from "./table/combatTargets";

const loadBundleTools = () => import("./foundry/importBundle");

const EMPTY_FLOATS: never[] = [];
const EMPTY_BUBBLES: never[] = [];
const loadTable = () => import("./ui/tabletop");

// Share the browser's module request with Play and Join. A failed speculative
// load leaves the form usable and will be tried again on submission.
function prepareTable() {
  void loadTable().catch(() => {});
}

export function App() {
  const [table, setTable] = useState<typeof import("./ui/tabletop")>();
  const requireTable = useCallback(async () => {
    try {
      setTable(await loadTable());
    } catch (cause) {
      throw new Error("Could not load the tabletop. Check your connection and try again.", { cause });
    }
  }, []);
  const session = useSession(requireTable);
  // This person's own settings (floats and speech bubbles on the map).
  const diceSettingsNow = useSyncExternalStore(diceStore.subscribe, diceStore.settings);
  // The game's word for the GM (AD&D: the DM), read by every window's words as they draw.
  setGmTitle(rulesetNamed(session.ruleset)?.gm);
  // What the map is given stays the same object until it changes, so the map
  // (walls, lighting, tokens) is not drawn again for every chat line or roll.
  // Its actions are the session's own, always the latest.
  const sessionRef = useRef(session);
  sessionRef.current = session;
  const mapActions = useMemo(
    () =>
      new Proxy({} as typeof session, {
        get: (_target, key) => {
          // The map toolbar's Share: with an image open in the image window (only the GM sees it), that image
          // is put on the table first, then shared; else the table's map is shared.
          if (key === "shareMap")
            return (to?: string[]) => {
              if (live.current.prepNow) void live.current.playImage().then(() => sessionRef.current.shareMap(to));
              else sessionRef.current.shareMap(to);
            };
          return (sessionRef.current as unknown as Record<string | symbol, unknown>)[key];
        },
      }),
    [],
  );
  const recordList = useMemo(() => Object.values(session.records), [session.records]);
  const targeted = useMemo(() => targetedTokens(session), [session.combat, session.map.tokens, session.role]);
  const targeters = useMemo(() => targetersOf(session), [session.combat, session.map.tokens, diceSettingsNow.colorSafe]);
  const targetLinks = useMemo(() => targetLinksOf(session), [session.combat, session.map.tokens, session.records, diceSettingsNow.colorSafe]);
  const tokenShape = tokenShapeOf(session.options.tokenShape);
  const tokenLook = useMemo(
    () => ({
      facing: session.options.facingIndicator !== false,
      fill: (session.options.tokenFill === "100" ? 1 : 0.8) as 0.8 | 1,
      initIndicator: session.options.initIndicator ?? "glow",
      shape: tokenShape,
    }),
    [session.options.facingIndicator, session.options.tokenFill, session.options.initIndicator, tokenShape],
  );
  const myName = session.players.find((seat) => seat.id === session.selfId)?.name ?? "";
  const urls = useRef<string[]>([]);
  const fileInput = useRef<HTMLInputElement>(null);
  const [candidates, setCandidates] = useState<ImportCandidate[]>([]);
  const [adventureIndex, setAdventureIndex] = useState(0);
  const [pack, setPack] = useState<TableAdventure | null>(null);
  const [sceneIndex, setSceneIndex] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const dm = session.role === "dm";
  const campaignId = dm ? (session.hostInfo?.campaignId ?? "") : "";
  const restored = useRef("");
  // FG's image window: an image opened privately (the GM's alone), its bundle
  // kept to put it in play. The same master as the table's (one per picture).
  const [prep, setPrep] = useState<{ scene: MapScene; bytes: Uint8Array; book: string; own?: boolean; file?: string } | null>(null);
  const prepUrls = useRef<string[]>([]);
  // The table map whose window the GM closed: not opened again by itself (until another map is).
  const [mapHeld, setMapHeld] = useState("");

  useEffect(() => {
    const owned = urls.current;
    return () => {
      releaseImages(owned);
      revokePrep();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  // The image window's pictures, let go when it closes or shows another.
  function revokePrep() {
    releaseImages(prepUrls.current);
  }

  // The agent bridge drives the window like a GM would: host a campaign, leave.
  useEffect(() => {
    const kraken = window.kraken;
    if (!kraken?.onAgentCommand) return;
    return kraken.onAgentCommand(async (command) => {
      const current = sessionRef.current;
      if (command.kind === "leave") {
        if (!current.connected) return { left: false, reason: "Not hosting." };
        current.leave(true);
        return { left: true };
      }
      if (command.kind === "host") {
        if (current.connected) current.leave(true);
        // The GM plays under the name kept with the campaign.
        const touched = await kraken.touchCampaign({ id: command.campaignId, port: command.port }).catch(() => null);
        // internet: players anywhere (upnp: the router's port opened by itself; listed: on the Find a game list).
        const internet = Boolean(command.internet || command.upnp || command.listed);
        const failed = await current.host({ name: touched?.gmName || "DM", port: command.port, password: command.password, lan: true, cloud: internet, upnp: Boolean(command.upnp), listed: Boolean(command.listed), campaignId: command.campaignId });
        if (failed) throw new Error(failed);
        const invite = await kraken.invite?.().catch(() => null);
        return { hosting: true, campaignId: command.campaignId, port: command.port, ...(invite ? { invite: invite.internet || invite.lan[0] || invite.local, invites: invite } : {}) };
      }
      if (command.kind === "dice-settings") return diceSettings(command.patch ?? {});
      if (command.kind === "open-adventure") {
        if (!current.connected || current.role !== "dm") throw new Error("Not hosting.");
        return live.current.openBytes(new Uint8Array(command.bytes), command.name);
      }
      if (command.kind === "quick-map") {
        if (!current.connected || current.role !== "dm") throw new Error("Not hosting.");
        return live.current.makeQuickMap({ id: String(command.id ?? ""), party: command.party, enemies: command.enemies, ...(command.image ? { image: command.image } : {}), ...(command.bytes ? { bytes: new Uint8Array(command.bytes), name: command.name } : {}) });
      }
      if (command.kind === "scenes" && command.preload) return live.current.preloadNamed(command.adventure, command.preload);
      if (command.kind === "scenes") return live.current.scenes(command.adventure, command.scene);
      // FG's image window: open an image (the GM's alone), put it in play, a play test, close it.
      if (command.kind === "image") {
        if (!current.connected || current.role !== "dm") throw new Error("Not hosting.");
        if (command.action === "open") return live.current.openImage({ book: command.book ?? "", name: command.name, file: command.file, own: command.own });
        if (command.action === "play") return live.current.playImage();
        if (command.action === "close") {
          live.current.closeImage();
          return { closed: true };
        }
        if (command.action === "studio") {
          const open = live.current.prepNow;
          if (!open) throw new Error("Open the image first (action open).");
          await live.current.openInStudio(open.scene);
          return { studio: open.scene.name };
        }
        // Assets' Make it a map: the picture joins Campaign > Images (a record of the campaign's own) and opens to edit.
        if (command.action === "make") {
          const file = String(command.file ?? "");
          const book = String(command.book ?? "");
          if (!file || !book) throw new Error("Give the book and the picture's file (kraken_books contents lists a book's assets).");
          const name = command.name || file.split("/").pop()?.replace(/\.[a-z0-9]+$/i, "") || "Map";
          const known = Object.values(current.records).find((record) => record.type === "image" && (record.data as { file?: string; book?: string })?.file === file && (record.data as { book?: string })?.book === book);
          const id = known?.id ?? (await current.op({ op: "create", input: { type: "image", name, visibility: "gm", data: { book, file, category: "Maps" } } }));
          const opened = await live.current.openImage({ book, file, name });
          return { record: id, ...opened };
        }
        if (command.action === "preview") {
          current.visionPreview(Boolean(command.on));
          return { previewing: Boolean(command.on) };
        }
        if (command.action === "test") {
          current.playtest(Boolean(command.on));
          return { testing: Boolean(command.on) };
        }
        throw new Error("open, play, test or close?");
      }
      if (command.kind === "deck-plan") {
        // A ship's deck plans, drawn here and opened as a map (its decks the scenes).
        if (!current.connected || current.role !== "dm") throw new Error("Not hosting.");
        const { makeDeckBundle } = await import("./ships/deckRender");
        const made = await makeDeckBundle(command.ship);
        return live.current.openBytes(made.bytes, made.name);
      }
      return agentCommands.run(command);
    });
  }, []);

  async function publishCurrent(next: MapScene) {
    if (session.role !== "dm") return;
    try {
      await session.publish(next);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not share that map.");
    }
  }

  function revoke() {
    releaseImages(urls.current);
  }

  function saveView(adventure: string, sceneId: string, closed = false) {
    if (!campaignId) return;
    void window.kraken?.saveView(campaignId, { adventure, sceneId, ...(closed ? { closed } : {}) }).catch(() => undefined);
  }

  let lastPublished: Promise<unknown> = Promise.resolve();
  function showAdventure(candidate: ImportCandidate, sceneId?: string, closed = false) {
    revoke();
    const loaded = candidate.load();
    const table = toTable(loaded, urls.current);
    const saved = sceneId ? table.scenes.findIndex((item) => item.id === sceneId) : -1;
    const index = saved >= 0 ? saved : preferredSceneIndex(table.scenes);
    // Keep a closed map closed across restarts, and never ambush the GM with an unrelated
    // alphabetically-first fallback map if a saved sceneId was renamed or removed.
    const holdClosed = closed || Boolean(sceneId && saved < 0);
    setPack(table);
    setSceneIndex(index);
    const next = table.scenes[index];
    if (next) {
      if (holdClosed) setMapHeld(next.id);
      forgetView(next.id);
      lastPublished = publishCurrent(next);
      saveView(candidate.name, next.id, holdClosed);
    } else {
      lastPublished = Promise.resolve();
    }
    return table;
  }

  // The books on the shelf, with which are active in this campaign.
  const shelf = async () => (await session.bookFetch<{ books: ShelfBook[] }>("list").catch(() => ({ books: [] as ShelfBook[] }))).books;

  // Put the campaign back the way the DM left it: the same adventure and scene.
  // A book's maps are read from the book itself, and only while that book is
  // active in the campaign; the campaign keeps a copy of the GM's own picture
  // or bundle alone (bundle.zip). A copy of a book's maps left there by an
  // older Kraken is removed, never shown.
  useEffect(() => {
    if (!campaignId || restored.current === campaignId) return;
    restored.current = campaignId;
    const kraken = window.kraken;
    if (!kraken) return;
    let cancel = false;
    void (async () => {
      try {
        const { view, hasBundle } = await kraken.campaignView(campaignId);
        if (cancel) return;
        const books = await shelf();
        let bytes: Uint8Array | null = null;
        if (hasBundle) {
          const kept = await kraken.campaignBundle(campaignId);
          const { inspectZip } = kept ? await loadBundleTools() : { inspectZip: () => [] as ImportCandidate[] };
          const keptFound = kept ? inspectZip(new Uint8Array(kept)) : [];
          // An older Kraken kept a copy of a book's maps here: it goes.
          if (keptFound.some((candidate) => bookOf({ adventure: candidate.name, sceneId: "" }, books).fromBook)) await kraken.saveBundle(campaignId, null);
          else if (kept) bytes = new Uint8Array(kept);
        }
        const fromBook = view ? bookOf(view, books) : { fromBook: false, book: null };
        if (fromBook.fromBook) {
          // A book's map: from the book, while it is active; else nothing (and the view is forgotten).
          if (!fromBook.book?.active) {
            await kraken.saveView(campaignId, null).catch(() => undefined);
            return;
          }
          bytes = await session.fgMaps(fromBook.book.name);
        }
        if (!bytes || cancel) return;
        const { inspectZip } = await loadBundleTools();
        const found = inspectZip(bytes);
        if (found.length === 0 || cancel) return;
        const named = view ? found.findIndex((candidate) => candidate.name === view.adventure) : -1;
        const index = named >= 0 ? named : fromBook.fromBook ? 0 : preferredCandidateIndex(found);
        // The GM closed its window last time: it stays closed until a map is opened.
        if (view?.closed) setMapHeld(view.sceneId);
        setBusy(true);
        setCandidates(found);
        setAdventureIndex(index);
        showAdventure(found[index], view?.sceneId, Boolean(view?.closed));
      } catch (caught) {
        if (!cancel) setError(caught instanceof Error ? caught.message : "Could not reopen this campaign's map.");
      } finally {
        if (!cancel) setBusy(false);
      }
    })();
    return () => {
      cancel = true;
    };
    // showAdventure is recreated each render; the restore runs once per campaign.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [campaignId]);

  useEffect(() => {
    if (!session.connected) {
      forgetMapTiles();
      exploredStore.clear();
      resetAllViews();
      restored.current = "";
      revoke();
      revokePrep();
      setPrep(null);
      setMapHeld("");
      setPack(null);
      setCandidates([]);
    }
  }, [session.connected]);

  // Several map bundles at once (a purchased set's floors, each its own .zip): one adventure of them all,
  // every scene to switch between, kept with the campaign as one zip of the bundles.
  async function openFiles(files: File[]) {
    if (!dm || files.length === 0) return;
    try {
      const zips = files.filter((file) => /\.zip$/i.test(file.name));
      if (zips.length > 1) {
        const inner: Record<string, Uint8Array> = {};
        for (const file of zips) inner[file.name] = new Uint8Array(await file.arrayBuffer());
        const shared = commonName(zips.map((file) => file.name.replace(/\.zip$/i, "")));
        const { zipSync } = await import("fflate");
        await openBytes(zipSync(inner, { level: 0 }), `${shared || "Maps"}.zip`);
      } else await openBytes(new Uint8Array(await files[0].arrayBuffer()), files[0].name);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not read that bundle.");
    }
  }

  // A bundle's bytes (from a file the GM picked, or from the agent) onto the table.
  async function openBytes(bytes: Uint8Array, name: string) {
    setError(null);
    setBusy(true);
    await new Promise((resolve) => setTimeout(resolve, 0));
    try {
      const { bundleMusic, imageMime, inspectZip, PICTURE, pictureBundle, UVTT, uvttBundle } = await loadBundleTools();
      // A bare picture becomes a one-scene map with a usable square grid ready for play.
      if (PICTURE.test(name)) {
        const picture = await createImageBitmap(new Blob([bytes as Uint8Array<ArrayBuffer>], { type: imageMime(name) }));
        bytes = pictureBundle(bytes, name, { width: picture.width, height: picture.height }, { grid: 50, gridType: 1 });
        picture.close();
      }
      // A Universal VTT map (Dungeondraft, DungeonFog): its picture with its walls, doors and lights.
      else if (UVTT.test(name)) bytes = uvttBundle(bytes, name);
      const found = inspectZip(bytes);
      if (found.length === 0) throw new Error(`No prepared map bundle was in ${name}.`);
      // Its sounds into the GM's sound library for good (Foundry's playlists to Music, a scene's ambient
      // sounds to Ambience, the rest to Effects), never twice.
      const music = /\.zip$/i.test(name) ? bundleMusic(bytes) : [];
      const keep = window.kraken?.keepSound ?? window.kraken?.addSound;
      if (music.length && keep) {
        for (const track of music) await keep(track.kind, track.list, track.file, track.bytes).catch(() => undefined);
      }
      const index = preferredCandidateIndex(found);
      setCandidates(found);
      setAdventureIndex(index);
      const table = showAdventure(found[index]);
      // A map opened (Open map, the agent): its window opens, even where the GM had closed the table's map.
      reopenMap();
      // The campaign keeps the GM's own picture or bundle; a book's maps stay in the
      // book (read from it again when the campaign is hosted, while it is active).
      if (campaignId) {
        const books = await shelf();
        const ofBook = found.some((candidate) => bookOf({ adventure: candidate.name, sceneId: "" }, books).fromBook) || table.scenes.some((scene) => /^fg-/.test(scene.id));
        await window.kraken?.saveBundle(campaignId, ofBook ? null : bytes);
      }
      // Ensure the host has actually received scene-open before kraken_open_adventure resolves.
      await lastPublished;
      return { adventures: found.map((candidate) => candidate.name), opened: found[index].name, scene: table.scenes[preferredSceneIndex(table.scenes)]?.id ?? "", ...(music.length ? { music: music.map((track) => `${track.list}/${track.file}`), sounds: music.map((track) => `${track.kind}/${track.list}/${track.file}`) } : {}) };
    } finally {
      setBusy(false);
    }
  }

  // What the agent sees of the adventures, and how it switches the scene on the table.
  // Preload for players (Foundry's Preload Scene): a scene's picture sent to every player's browser before it is
  // shown, so it opens at once. Returns how many players were asked.
  async function preloadScene(target: MapScene) {
    if (!dm || !window.kraken) throw new Error(GM("Only the GM preloads a scene."));
    if (!target.imageUrl) throw new Error(`${target.name} has no picture to preload.`);
    const response = await readSceneImage(target.imageUrl);
    if (!response.ok) throw new Error("Could not read the map image.");
    const bytes = await response.arrayBuffer();
    return window.kraken.preloadSceneImage(bytes, response.headers.get("content-type")?.split(";")[0] || "image/jpeg");
  }
  function scenes(adventure?: string, sceneName?: string) {
    let table = pack;
    let at = adventureIndex;
    if (adventure) {
      const wanted = adventure.toLowerCase();
      const norm = (value: string) => value.toLowerCase().replace(/[^a-z0-9]+/g, "");
      const wantedNorm = norm(adventure);
      let index = candidates.findIndex((candidate) => candidate.name.toLowerCase() === wanted);
      if (index < 0 && wantedNorm) index = candidates.findIndex((candidate) => norm(candidate.name) === wantedNorm);
      if (index < 0) throw new Error(`No adventure "${adventure}" is open. Open: ${candidates.map((candidate) => candidate.name).join(", ") || "none"}.`);
      if (index !== adventureIndex || !pack) {
        revoke();
        table = toTable(candidates[index].load(), urls.current);
        at = index;
        setPack(table);
        setAdventureIndex(index);
      }
    }
    if (!table) throw new Error("No adventure is open (kraken_open_adventure).");
    let index = table === pack ? sceneIndex : preferredSceneIndex(table.scenes);
    if (sceneName) {
      const wanted = sceneName.toLowerCase();
      index = table.scenes.findIndex((item) => item.id === sceneName || item.name.toLowerCase() === wanted);
      if (index < 0) throw new Error(`No scene "${sceneName}" in ${table.name}.`);
    }
    const shown = table.scenes[index];
    if (shown && (table !== pack || index !== sceneIndex)) {
      setSceneIndex(index);
      void publishCurrent(shown);
      saveView(candidates[at]?.name ?? table.name, shown.id);
    }
    // Asked for by name: its window opens, even where the GM had closed it.
    if (shown && (adventure || sceneName)) {
      reopenMap();
      saveView(candidates[at]?.name ?? table.name, shown.id);
    }
    return {
      adventures: candidates.map((candidate) => candidate.name),
      adventure: candidates[at]?.name ?? table.name,
      scenes: table.scenes.map((item) => ({ id: item.id, name: item.name })),
      onTable: shown ? { id: shown.id, name: shown.name } : null,
    };
  }
  // An image opened in the image window: from the Images list, a book, the
  // Library, the agent. Already on the table: the table's map is that image.
  async function openImage(image: ImageRef) {
    if (!dm) throw new Error(GM("Only the GM opens images to edit."));
    let bytes: Uint8Array;
    try {
      // A map or picture the book keeps as an image record (its walls, lights, pins).
      // By its file when the book names one (a caption need not be the record's name).
      bytes = image.own && image.file ? await session.ownMap(image.file) : await session.fgMaps(image.book, image.file ? "" : (image.name ?? ""), image.file ?? "");
    } catch (caught) {
      // Any other picture the book shows (a handout, a painting in its text):
      // an image of its own, its master kept by the picture itself.
      if (!image.file || image.own) throw caught;
      const response = await fetch(session.bookUrl("picture", image.book, image.file));
      if (!response.ok) throw caught;
      const raw = new Uint8Array(await response.arrayBuffer());
      const shown = await createImageBitmap(new Blob([raw as Uint8Array<ArrayBuffer>]));
      const ext = /\.[a-z0-9]+$/i.exec(image.file)?.[0] ?? ".png";
      const { pictureBundle } = await loadBundleTools();
      bytes = pictureBundle(raw, `${image.name || image.file.split("/").pop()?.replace(/\.[a-z0-9]+$/i, "") || "Picture"}${ext}`, { width: shown.width, height: shown.height });
      shown.close();
    }
    const { inspectZip } = await loadBundleTools();
    const found = inspectZip(bytes);
    if (found.length === 0) throw new Error("That picture could not be opened.");
    revokePrep();
    const opened = toTable(found[0].load(), prepUrls.current);
    const wanted = (image.name ?? "").toLowerCase();
    // By name when asked so; by file, the record that is the map (most walls, then lights:
    // a book often keeps a handout of the same picture beside its map).
    const byName = image.file ? null : opened.scenes.find((item) => wanted && item.name.toLowerCase() === wanted);
    const chosen = byName ?? [...opened.scenes].sort((a, b) => (b.walls?.length ?? 0) - (a.walls?.length ?? 0) || (b.lights?.length ?? 0) - (a.lights?.length ?? 0))[0];
    if (!chosen) throw new Error("That picture could not be opened.");
    const onTable = pack?.scenes[sceneIndex]?.id === chosen.id;
    // A book's map link to a lair: the map opens on it (see focusView), wherever it is shown.
    const focus = () => image.at && focusView(chosen.id, image.at);
    if (onTable) {
      if (prep) closeImage();
      revokePrep();
      // Opened by the GM: no longer held closed.
      setMapHeld("");
      saveView(candidates[adventureIndex]?.name ?? pack?.name ?? "", chosen.id);
      focus();
      mapWindow.front?.();
      return { opened: chosen.name, id: chosen.id, onTable: true };
    }
    // Opened afresh: fitted and centred in its window, not where it was last left (or on the lair it was opened for).
    forgetView(chosen.id);
    focus();
    const alreadyPrep = prep?.scene.id === chosen.id;
    setPrep({ scene: chosen, bytes, book: image.book, ...(image.own ? { own: true, file: image.file } : image.file ? { file: image.file } : {}) });
    await session.publish(chosen, { prep: true });
    // Already the same image shown (in a window minimized, or behind others): to the front again.
    // For a newly opened image, Desktop's mapOpenKey effect opens imageprep cleanly once preparing===true commits.
    if (alreadyPrep) mapWindow.front?.();
    return { opened: chosen.name, id: chosen.id, onTable: false };
  }
  // FG's Quick Map: the picture (an image as the Images list opens it, or a file's bytes) made a map and put on the
  // table, then the host puts the party and the encounter's creatures in their zones once the table shows it.
  async function makeQuickMap(ask: QuickMapAsk) {
    if (!dm) throw new Error(GM("Only the GM makes a quick map."));
    let sceneId = "";
    if (ask.image) {
      const opened = await openImage(ask.image);
      sceneId = opened.id;
      if (!opened.onTable) {
        // The image window's image put in play (it is set a moment after it opens).
        for (let wait = 0; wait < 50 && live.current.prepNow?.scene.id !== opened.id; wait++) await new Promise((resolve) => setTimeout(resolve, 100));
        await live.current.playImage();
      }
    } else if (ask.bytes) {
      const opened = await openBytes(ask.bytes, ask.name || "Quick map.png");
      sceneId = opened.scene;
    }
    const placed = await sessionRef.current.content<Record<string, unknown>>("encounter", { action: "quick-map", id: ask.id, party: ask.party, enemies: ask.enemies, ...(sceneId ? { scene: sceneId } : {}) });
    return { ...placed, sceneId };
  }
  // Map Studio on this image: its picture (as this window has it) and its master.
  async function openInStudio(shown: MapScene) {
    const kraken = window.kraken;
    if (!kraken?.studioOpenImage) throw new Error("Map Studio runs in the Maelstrom VTT app.");
    if (!shown.imageUrl) throw new Error("This map has no picture to paint on.");
    const picture = new Uint8Array(await (await readSceneImage(shown.imageUrl)).arrayBuffer());
    const { url } = await kraken.studioOpenImage({ sceneId: shown.id, name: shown.name, picture });
    studioOpener.open?.(url);
  }
  // Saved from Map Studio: the image open here is read again (its picture may be new).
  useEffect(() => {
    return window.kraken?.onStudioSaved?.((saved) => {
      const open = live.current.prepNow;
      if (open && open.scene.id === saved.sceneId && saved.picture) void live.current.openImage(open.own ? { book: "", own: true, file: open.file, name: open.scene.name } : { book: open.book, ...(open.file ? { file: open.file } : {}), name: open.scene.name }).catch(() => undefined);
    });
  }, []);
  // A map opened on purpose: no longer held closed, and its window to the front once the scene is set.
  function reopenMap() {
    setMapHeld("");
    setTimeout(() => mapWindow.front?.(), 0);
  }
  // The GM closed the table map's window: remembered, so hosting again does not open it.
  function closeTableMap(sceneId: string) {
    setMapHeld(sceneId);
    saveView(candidates[adventureIndex]?.name ?? pack?.name ?? "", sceneId, true);
  }
  function closeImage() {
    session.prepClose();
    setPrep(null);
    revokePrep();
  }
  // Put in play: the image window's image becomes the table's (the players see it).
  async function playImage() {
    if (!prep) throw new Error("No image is open in the image window.");
    const { bytes, book, scene: shown } = prep;
    await openBytes(bytes, `${book}.zip`);
    setPrep(null);
    revokePrep();
    return { onTable: shown.name };
  }
  // The agent's preload (kraken_scenes preload): a scene of an open adventure by name or id
  // without switching or publishing that adventure to the table yet.
  async function preloadNamed(adventure: string | undefined, sceneName: string) {
    const tempUrls: string[] = [];
    try {
      let sourcePack = pack;
      if (adventure) {
        const wantedAdv = adventure.toLowerCase();
        const norm = (value: string) => value.toLowerCase().replace(/[^a-z0-9]+/g, "");
        const wantedNorm = norm(adventure);
        let index = candidates.findIndex((candidate) => candidate.name.toLowerCase() === wantedAdv);
        if (index < 0 && wantedNorm) index = candidates.findIndex((candidate) => norm(candidate.name) === wantedNorm);
        if (index < 0) throw new Error(`No adventure "${adventure}" is open. Open: ${candidates.map((candidate) => candidate.name).join(", ") || "none"}.`);
        sourcePack = index === adventureIndex && pack ? pack : toTable(candidates[index].load(), tempUrls);
      }
      const wanted = sceneName.toLowerCase();
      const target = sourcePack?.scenes.find((item) => item.id === sceneName || item.name.toLowerCase() === wanted);
      if (!target) throw new Error(`No scene "${sceneName}" in ${sourcePack?.name ?? "the open adventure"}.`);
      return { preloaded: target.name, players: await preloadScene(target) };
    } finally {
      releaseImages(tempUrls);
    }
  }
  const live = useRef({ openBytes, scenes, preloadNamed, openImage, closeImage, playImage, openInStudio, makeQuickMap, prepNow: prep });
  live.current = { openBytes, scenes, preloadNamed, openImage, closeImage, playImage, openInStudio, makeQuickMap, prepNow: prep };
  // A map's quick slot (its window's pin): that scene back on the table; its book's maps opened again first
  // when another adventure is open.
  useEffect(() => {
    if (!dm) return;
    const onOpen = (event: Event) => {
      const { adventure, scene: wanted } = (event as CustomEvent<{ adventure?: string; scene?: string }>).detail ?? {};
      if (!adventure || !wanted) return;
      void (async () => {
        try {
          if (live.current.prepNow) live.current.closeImage();
          try {
            live.current.scenes(adventure, wanted);
            return;
          } catch {
            /* not open now: opened again below */
          }
          const books = await shelf();
          const from = bookOf({ adventure, sceneId: wanted }, books);
          if (!from.fromBook || !from.book?.active) throw new Error(`${adventure} is not open, and no active book has it.`);
          await live.current.openBytes(await session.fgMaps(from.book.name), from.book.name);
          const targetAdventure = from.book.title || adventure;
          for (let wait = 0; wait < 40; wait++) {
            await new Promise((resolve) => setTimeout(resolve, 100));
            try {
              live.current.scenes(targetAdventure, wanted);
              return;
            } catch {
              /* not read yet */
            }
          }
          throw new Error(`That map is no longer in ${adventure}.`);
        } catch (caught) {
          setError(caught instanceof Error ? caught.message : String(caught));
        }
      })();
    };
    window.addEventListener("kraken:open-scene", onOpen);
    return () => window.removeEventListener("kraken:open-scene", onOpen);
    // live.current holds the current handlers; the listener stays for the sitting.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dm]);
  // The GM's screen opens every picture in the image window; a player's keeps its viewer.
  useEffect(() => {
    imageWindow.open = dm ? (image) => live.current.openImage(image) : null;
    quickMap.make = dm ? (ask) => live.current.makeQuickMap(ask) : null;
    return () => {
      imageWindow.open = null;
      quickMap.make = null;
    };
  }, [dm]);
  // The table left: the image window goes with it.
  useEffect(() => {
    if (session.connected) return;
    setPrep(null);
    revokePrep();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [session.connected]);

  // 1-Click Blank Tactical Grid Map (Owlbear-style zero-prep whiteboard/parchment map).
  const createBlankGridMap = async (style: "parchment" | "slate" | "white" = "parchment") => {
    const w = 1600;
    const h = 1200;
    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.fillStyle = style === "slate" ? "#1e242d" : style === "white" ? "#f4f4f0" : "#e8dcc4";
    ctx.fillRect(0, 0, w, h);
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/png"));
    if (!blob) return;
    const raw = new Uint8Array(await blob.arrayBuffer());
    await openBytes(raw, "Blank Grid Map.png");
    // Open LOS/fog off by default so players immediately see the tactical scratchpad.
    session.setSight(false);
  };
  const blankMapRef = useRef<() => Promise<void>>(() => Promise.resolve());
  blankMapRef.current = () => createBlankGridMap("parchment");
  useEffect(() => {
    if (!dm) return;
    const onBlank = () => {
      void blankMapRef.current().catch((err) => setError(err instanceof Error ? err.message : String(err)));
    };
    window.addEventListener("kraken:new-blank-map", onBlank);
    return () => window.removeEventListener("kraken:new-blank-map", onBlank);
  }, [dm]);

  // Smart Image Drop Pill: when dropping a picture file onto an already-open map, let the GM pick Map / Token / Tile.
  const [pendingDrop, setPendingDrop] = useState<{ file: File } | null>(null);
  function onDrop(event: React.DragEvent) {
    event.preventDefault();
    if (!dm) return;
    // A Maelstrom link or internal tabletop drag (token, combat tracker entry, card, effect) is never a picture to open as a map.
    if (hasLink(event) || [...event.dataTransfer.types].some((type) => type.startsWith("application/x-kraken-"))) return;
    const files = [...event.dataTransfer.files];
    if (!files.length) return;
    if (scene && files.length === 1 && /\.(png|jpe?g|webp|gif)$/i.test(files[0].name)) {
      setPendingDrop({ file: files[0] });
      return;
    }
    void openFiles(files);
  }
  const applySmartDrop = async (choice: "map" | "token" | "tile") => {
    const file = pendingDrop?.file;
    setPendingDrop(null);
    if (!file) return;
    if (choice === "map") {
      await openFiles([file]);
      return;
    }
    const cleanName = file.name.replace(/\.[a-z0-9]+$/i, "").replace(/[_-]+/g, " ").trim() || "Token";
    if (choice === "token" && window.kraken?.campaignAssetAdd) {
      const added = await window.kraken.campaignAssetAdd("tokens", file.name, await file.arrayBuffer()).catch(() => null);
      const cx = scene ? Math.round(scene.width / 2) : 400;
      const cy = scene ? Math.round(scene.height / 2) : 300;
      session.placeToken(null, cx, cy, cleanName, added?.id ? { art: added.id } : undefined);
    } else if (choice === "tile" && window.kraken?.addDecal) {
      const bytes = new Uint8Array(await file.arrayBuffer());
      const made = await window.kraken.addDecal(file.name, bytes, "tile").catch(() => null);
      if (made?.id) {
        const cx = scene ? Math.round(scene.width / 2) : 400;
        const cy = scene ? Math.round(scene.height / 2) : 300;
        session.tile("add", { tile: { decal: made.id, name: cleanName, x: cx, y: cy, width: 250, height: 250, level: "below" } });
      }
    } else {
      await openFiles([file]);
    }
  };

  if (!session.connected || !table) {
    return (
      <>
        <SetupScreen
          busy={session.connecting}
          error={session.error}
          canHost={session.canHost}
          onHost={session.host}
          onJoin={session.join}
          onPrepareTable={prepareTable}
        />
        {/* The in-app asks and notes on the start screen too (a restore said after the table closed). */}
        <AskHost />
      </>
    );
  }

  const { Desktop, WindowProvider, MapView } = table;
  const tableScene = dm ? (pack?.scenes[sceneIndex] ?? null) : session.playerScene;
  // The GM's map window shows the image window's image while one is open.
  const scene = dm && prep ? prep.scene : tableScene;
  const testing = dm && Boolean(session.map.testing);
  // The player vision preview: the GM's window draws the map as the players see it.
  const previewing = dm && Boolean(session.map.previewing);
  // Compact Rust-style image strip for private prep images & maps: clean titlebar,
  // right-aligned Share / Full screen / chevron row, collapsible tools & editor actions.
  const isPrepMap = Boolean(
    prep &&
      (prep.book.startsWith("@maps/") ||
        !prep.file ||
        (prep.scene.walls?.length ?? 0) > 0 ||
        (prep.scene.lights?.length ?? 0) > 0 ||
        (prep.scene.grid?.type ?? 0) !== 0),
  );
  const imageBook = prep?.own ? "@own" : prep?.book ?? "";
  const sharedImage = prep?.file ? session.bookShelf.images.find((s) => s.book === imageBook && s.file === prep.file) : undefined;
  const imageTools =
    dm && prep
      ? {
          main: (
            <>
              {!testing && isPrepMap ? (
                <button type="button" data-action="image-play" title="Put this battle map on the table for the players (with tokens, walls, and lighting)" onClick={() => void playImage().catch((caught: Error) => setError(caught.message))}>
                  Put on table
                </button>
              ) : null}
              {prep.file ? (
                <button
                  type="button"
                  data-action="image-share"
                  aria-pressed={Boolean(sharedImage)}
                  title={sharedImage ? "Stop sharing this picture" : "Show players this picture while keeping their current map"}
                  onClick={() => (sharedImage ? session.hideImage(sharedImage.id) : session.showImage(imageBook, prep.file!, prep.scene.name))}
                >
                  <Icon name="share" size={15} />
                  {sharedImage ? "Shared" : "Share"}
                </button>
              ) : null}
              {testing ? (
                <button type="button" data-action="image-test" aria-pressed={true} title={GM("End the play test: back to the GM's view")} onClick={() => session.playtest(false)}>
                  End play test
                </button>
              ) : null}
            </>
          ),
          editor: !testing ? (
            <>
              {!isPrepMap ? (
                <button type="button" data-action="image-play" title="Replace the players' map with this scene" onClick={() => void playImage().catch((caught: Error) => setError(caught.message))}>
                  Put on table
                </button>
              ) : null}
              <button type="button" data-action="image-test" aria-pressed={false} title="Play test: a test token on the image, seen as a player sees it (walls, doors, light)" onClick={() => session.playtest(true)}>
                Play test
              </button>
              <button type="button" data-action="image-studio" title="Open in Map Studio" onClick={() => void openInStudio(prep.scene).catch((caught: Error) => setError(caught.message))}>
                Map Studio
              </button>
              <button type="button" data-action="image-close" title="Close the image (back to the table's map)" onClick={closeImage}>
                Close
              </button>
            </>
          ) : null,
        }
      : undefined;
  const sceneBar = !prep && (scene ? (
    <div className="toolbar" data-adventure={dm ? pack?.name ?? scene.name : scene.name}>
      {dm && pack && candidates.length > 1 ? (
        <select
          aria-label="Adventure"
          value={adventureIndex}
          onChange={(event) => {
            const index = Number(event.target.value);
            setAdventureIndex(index);
            const candidate = candidates[index];
            if (!candidate) return;
            try {
              showAdventure(candidate);
            } catch (caught) {
              setError(caught instanceof Error ? caught.message : "Could not read that bundle.");
            }
          }}
        >
          {candidates.map((candidate, index) => (
            <option key={`${candidate.name}-${index}`} value={index}>
              {candidate.name}
            </option>
          ))}
        </select>
      ) : (
        <strong className="adventure-name">{dm ? pack?.name ?? scene.name : scene.name}</strong>
      )}
      {dm && pack && pack.scenes.length > 1 ? (
        <select
          aria-label="Scene"
          value={scene.id}
          onChange={(event) => {
            if (!pack) return;
            const index = pack.scenes.findIndex((item) => item.id === event.target.value);
            if (index < 0) return;
            setSceneIndex(index);
            const next = pack.scenes[index];
            if (next) {
              void publishCurrent(next);
              saveView(candidates[adventureIndex]?.name ?? pack.name, next.id);
            }
          }}
        >
          {pack.scenes.map((item) => (
            <option key={item.id} value={item.id}>
              {item.name}
            </option>
          ))}
        </select>
      ) : null}
      {dm && pack && window.kraken && pack.scenes.findIndex((item) => item.id === scene.id) + 1 < pack.scenes.length
        ? (() => {
            const next = pack.scenes[pack.scenes.findIndex((item) => item.id === scene.id) + 1];
            return (
              <button
                type="button"
                className="ghost icon-only"
                data-action="preload-next-scene"
                aria-label={`Preload ${next.name} for the players`}
                title={`Preload the next scene (${next.name}) for the players: their browsers fetch its picture now, so it opens at once when you show it`}
                onClick={() => {
                  void preloadScene(next).catch((caught) => setError(caught instanceof Error ? caught.message : "Could not preload that scene."));
                }}
              >
                <Icon name="import" size={14} />
              </button>
            );
          })()
        : null}
      <span className="grid-label">{gridLabel(withGrid({ ...scene, grid: scene.baseGrid ?? scene.grid }, session.map.sceneId === scene.id ? session.map.settings.grid : null).grid)}</span>
      {dm ? (
        <button
          type="button"
          className={session.map.sceneHidden ? "share-toggle" : "share-toggle on"}
          data-action="table-share"
          aria-pressed={!session.map.sceneHidden}
          title={session.map.sceneHidden ? "Not shared: the players see no map. Share it: it opens on their screens" : "Shared: the players see this map. Click to stop sharing it (they see no map)"}
          onClick={() => session.shareTableMap(Boolean(session.map.sceneHidden))}
        >
          <Icon name={session.map.sceneHidden ? "eye-off" : "share"} size={14} /> {session.map.sceneHidden ? "Not shared · Share" : "Shared"}
        </button>
      ) : null}
      {dm ? (
        <button type="button" className="ghost" data-action="table-test" aria-pressed={testing} title={testing ? "End the play test" : "Play test: a test token on this map, seen as a player sees it"} onClick={() => session.playtest(!testing)}>
          {testing ? "End play test" : "Play test"}
        </button>
      ) : null}
      {dm && window.kraken ? (
        <button type="button" className="ghost" data-action="table-studio" title="Open this map in Map Studio: paint art, walls, doors, lights and regions; Save to Maelstrom updates the table" onClick={() => void openInStudio(scene).catch((caught: Error) => setError(caught.message))}>
          Open in Map Studio
        </button>
      ) : null}
    </div>
  ) : null);

  // The table before a map is open: the decal alone (maps and books open from
  // the Books window, or a map bundle dropped on the table).
  const emptyGM = (
    <div className="desktop-start">
      {busy ? <p className="desktop-hint">Reading the bundle…</p> : null}
      {error ? (
        <p className="error" role="alert">
          {error}
        </p>
      ) : null}
    </div>
  );

  return (
    <div
      className="app-root"
      onDragOver={(event) => {
        if (dm && [...event.dataTransfer.types].includes("Files")) event.preventDefault();
      }}
      onDrop={onDrop}
    >
      <WindowProvider>
        <Desktop
          session={session}
          scene={
            scene ? (
              <MapView scene={scene} gm={dm && !testing && !previewing} map={session.map} calendar={session.calendar} records={recordList} pings={session.pings} floats={diceSettingsNow.tokenFloats === false ? EMPTY_FLOATS : session.floats} bubbles={diceSettingsNow.speechBubbles === false ? EMPTY_BUBBLES : session.bubbles} notice={session.notice} actions={mapActions} targeted={targeted} targeters={targeters} targetLinks={targetLinks} templateAsk={session.templateAsk} onTemplateDone={session.clearTemplateAsk} fxMode={reducedMotion() ? (diceSettingsNow.tokenEffectsLocal === "off" || (!diceSettingsNow.tokenEffectsLocal && session.options.tokenEffects === "off") ? "off" : "icons") : diceSettingsNow.tokenEffectsLocal || session.options.tokenEffects || "full"} tokenLook={tokenLook} me={testing ? "@test" : myName} startEditing={false} imageTools={imageTools} gmSeat={dm} readAloud={session.readAloudNow} onReadAloudDone={session.dismissReadAloud} viewPull={session.viewPull} combatVfx={session.combatVfx} combatVfxOptions={session.options.combatVfx} modulePlaytest={Boolean(session.options.modulePlaytest)} />
            ) : null
          }
          sceneId={scene?.id ?? ""}
          sceneName={scene?.name ?? ""}
          sceneBar={sceneBar}
          preparing={dm && Boolean(prep)}
          preparingMap={dm && isPrepMap}
          mapLink={
            dm && prep
              ? prep.file
                ? { kind: "picture", book: prep.own ? "" : prep.book, file: prep.file, label: prep.scene.name }
                : prep.book
                  ? { kind: "scene", adventure: prep.book, scene: prep.scene.id, label: prep.scene.name }
                  : { kind: "window", window: "imageprep", title: prep.scene.name, label: prep.scene.name }
              : dm && pack && tableScene
                ? { kind: "scene", adventure: candidates[adventureIndex]?.name ?? pack.name, scene: tableScene.id, label: tableScene.name }
                : scene
                  ? { kind: "window", window: "map", title: scene.name || "Map", label: scene.name || "Map" }
                  : null
          }
          onMapClosed={prep ? closeImage : dm && tableScene ? () => closeTableMap(tableScene.id) : undefined}
          mapHeld={mapHeld}
          emptyGM={emptyGM}
          onOpenAdventure={() => fileInput.current?.click()}
          openMaps={(bytes, name) => openBytes(bytes, name)}
          overlay={
            <>
              {pendingDrop ? (
                <div className="smart-drop-pill" role="dialog" aria-label={`Drop ${pendingDrop.file.name}`} data-smart-drop-pill>
                  <span>Drop <strong>{pendingDrop.file.name}</strong> as:</span>
                  <button type="button" className="play-button" data-drop-choice="map" onClick={() => void applySmartDrop("map")}>
                    Open as Map
                  </button>
                  <button type="button" className="ghost" data-drop-choice="token" onClick={() => void applySmartDrop("token")}>
                    Drop as Token
                  </button>
                  <button type="button" className="ghost" data-drop-choice="tile" onClick={() => void applySmartDrop("tile")}>
                    Add as Tile
                  </button>
                  <button type="button" className="ghost" aria-label="Cancel drop" onClick={() => setPendingDrop(null)}>
                    ×
                  </button>
                </div>
              ) : null}
              {error && scene ? (
                <p className="toast" role="alert">
                  {error}
                </p>
              ) : null}
              {dm ? (
                <input
                  ref={fileInput}
                  className="file-input"
                  type="file"
                  accept=".zip,application/zip,.png,.jpg,.jpeg,.webp,.gif,image/*,.dd2vtt,.df2vtt,.uvtt"
                  aria-label="Map bundle or picture"
                  multiple
                  title="A map bundle (.zip), several (a set's floors: one adventure of them all), a Universal VTT map or a picture"
                  onChange={(event) => {
                    const files = [...(event.target.files ?? [])];
                    if (files.length) void openFiles(files);
                    event.target.value = "";
                  }}
                />
              ) : null}
            </>
          }
        />
      </WindowProvider>
    </div>
  );
}
