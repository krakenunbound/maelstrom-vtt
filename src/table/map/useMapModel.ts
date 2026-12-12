import { cssRect, cssX, cssY } from "../../ui/pageZoom";
import { watchTiles, type TileSet } from "../mapTiles";
import { useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { diceStore, altHeld } from "../../dice/diceStore";
import { useMapShown } from "../../books/ReadAloudBubble";
import { backgroundRect, sceneFrame } from "../../foundry/geometry";
import { type SceneWall } from "../../foundry/sceneObjects";
import { diagonalRule, gridDistance, gridKind, gridOrigin, snapCenter, withGrid } from "../../../shared/map/geometry.mjs";
import type { EditWall, MapTemplate, MapToken } from "../../session/useSession";
import { matchSound, useBookWindows } from "../../books/Books";
import { pinClick } from "../mapDrops";
import { useWindowSlot, useWindows } from "../../ui/Windows";
import { place as placeArea } from "../../../shared/actions/areas.mjs";
import { rulerPoints, useRulerBroadcast, useRulerKeys } from "../Ruler";
import { useExplored } from "../explored";
import { showSheetTab } from "../../core/sheet/sheetTab";
import { ACT_TAB, actorFor, whisperTargetOf } from "../tokenRing";
import { agentCommands } from "../../ui/agentCommands";
import { sound } from "../../sound/soundEngine";
import { isVideoScene } from "../MapVideo";
import { reducedMotion } from "../../ui/accessibility";
import type { MapScene, Camera, Point, Tool, Drag, Measure, Menu, MapViewProps } from "./mapTypes";
import { views, focusWanted, focusListeners, PLAYER_SQUARE_PX, fitCamera, clampScale, pullsSeen } from "./camera";
import { tokenBox, readFlag, keepFlag } from "./mapTools";
import { NO_PICKS, pickCount, createMapSelection } from "./selection";
import { useMapEditorState } from "./useMapEditorState";
import { useMapGrid } from "./useMapGrid";

// The GM's copied tokens (Ctrl+C), kept across scenes for a paste on another map.
const tokenClipboard: { items: { recordId: string | null; name: string; dx: number; dy: number }[] } = { items: [] };

// Each layer and gesture sees one render of the same map. Keep state and effect lifetimes here.
export function useMapModel({
  scene: sceneIn,
  gm = true,
  map,
  records = [],
  pings = [],
  floats = [],
  bubbles = [],
  notice = null,
  actions,
  targeted = [],
  targeters = {},
  targetLinks = [],
  templateAsk = null,
  onTemplateDone = () => undefined,
  fxMode = "full",
  tokenLook = { facing: true, fill: 0.8, initIndicator: "glow", shape: "circle" },
  me = "",
  startEditing = false,
  gmSeat = gm,
  readAloud = null,
  onReadAloudDone = () => undefined,
  viewPull = null,
  calendar = null,
  combatVfx = [],
  combatVfxOptions,
}: MapViewProps) {
  // The scene with the GM's grid settings over its own (type, cell size, offset...).
  const scene = useMemo(
    () => withGrid({ ...sceneIn, grid: sceneIn.baseGrid ?? sceneIn.grid }, map.sceneId === sceneIn.id ? map.settings.grid : null) as MapScene,
    [sceneIn, map.sceneId, map.settings.grid],
  );
  const [tool, setTool] = useState<Tool>("pan");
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
  const editor = useMapEditorState(startEditing, sceneIn, map);
  const {
    editorOpen, editTab, editTool, setEditTool, wallKind, buildRegionPayload, interiorRegionPayload, boxDrag,
    setWallDrag, setWallBox, picks, setPicks, setPickDrag, setPickBox, selectedWalls,
    setSelectedWalls, setSelectedLight, pending, setPending, maskMode, selectedLabel, setSelectedLabel,
    paintStyle, selectedFx, setSelectedFx,
    setSelectedTile, tileDrag, setTileDraft, paintStroke, setHover, setStroke,
  } = editor;
  // Who may move a token: the GM (also while their screen is drawn as a player's), its player, or (party movement
  // on) any player of the party.
  const canMove = (token: { mine?: boolean; party?: boolean }) => gm || gmSeat || Boolean(token.mine) || Boolean(token.party);
  // This seat's colour (Settings > You at the table): its drawings' colour unless another is picked.
  // This map on screen: a read-aloud shows over it (not floating over the table).
  useMapShown();
  const myColor = useSyncExternalStore(diceStore.subscribe, diceStore.settings).color ?? (gmSeat ? "#f4f1ea" : "#ffcc33");
  const [resizing, setResizing] = useState<{ pointerId: number; id: string; index: 0 | 1; points: number[] } | null>(null);
  const [found, setFound] = useState<{ id: string; at: number } | null>(null);
  const [hint, setHint] = useState("");
  const viewport = useRef<HTMLDivElement>(null);
  const pan = useRef<{ id: number; x: number; y: number } | null>(null);
  // Fingers on the map (CSS pixels), and a two-finger pinch: where it began and the camera then.
  const touches = useRef(new Map<number, { x: number; y: number }>());
  const pinch = useRef<{ distance: number; mid: { x: number; y: number }; camera: { x: number; y: number; scale: number } } | null>(null);
  const [drag, setDrag] = useState<Drag | null>(null);
  const [measure, setMeasure] = useState<Measure | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  // While the GM is in player vision preview, clicking a token sees strictly through that token's eyes;
  // clicking open ground returns to the party's combined view.
  useEffect(() => {
    if (!gmSeat || !map.previewing) return;
    const wanted = selected && map.tokens.some((token) => token.id === selected) ? selected : "";
    if ((map.previewTokenId ?? "") !== wanted) actions.visionPreview?.(true, wanted);
  }, [gmSeat, map.previewing, map.previewTokenId, map.tokens, selected, actions]);
  // Several tokens picked at once (Shift+click, or Shift+drag a box): dragged together.
  const [picked, setPicked] = useState<string[]>([]);
  const [box, setBox] = useState<{ pointerId: number; start: Point; at: Point; target?: boolean } | null>(null);
  // The Grid tab's draw tool: a square dragged over one square of the picture sets the grid's size and where it starts.
  const [gridDrag, setGridDrag] = useState<{ pointerId: number; start: Point; at: Point } | null>(null);
  // The Grid tab's Width x Height link: linked unless this map's cells have a height of their own.
  const [gridLinked, setGridLinked] = useState(true);
  const unlinkedHere = map.sceneId === sceneIn.id && map.settings.grid.sizeY != null;
  useEffect(() => {
    setGridLinked(!unlinkedHere);
  }, [sceneIn.id, unlinkedHere]);
  // The Area template tool: its shape, and the one being dragged out; where a spell's template is aimed.
  const [tplShape, setTplShape] = useState<MapTemplate["shape"]>("circle");
  const [tplDrag, setTplDrag] = useState<{ pointerId: number; start: Point; at: Point } | null>(null);
  const [aim, setAim] = useState<Point | null>(null);
  const templateAskRef = useRef(templateAsk);
  templateAskRef.current = templateAsk;
  const onTemplateDoneRef = useRef(onTemplateDone);
  onTemplateDoneRef.current = onTemplateDone;
  // Shift+wheel over a token turns it (FG's token orientation): set each render, read by the wheel handler.
  const turnRef = useRef<(tokenId: string, direction: number, fine: boolean) => boolean>(() => false);
  // Ctrl+wheel over a token: the GM sizes it, about a tenth a notch (a size sent but not yet back is built on).
  const sizeRef = useRef<(tokenId: string, direction: number) => boolean>(() => false);
  const sizing = useRef(new Map<string, { squares: number; at: number }>());
  const elevateRef = useRef<(tokenId: string, direction: number) => boolean>(() => false);
  const [menu, setMenu] = useState<Menu | null>(null);
  const [camera, setCamera] = useState<Camera>(() => views.get(sceneIn.id)?.camera ?? { x: 0, y: 0, scale: 0.1 });
  const [vpSize, setVpSize] = useState<{ w: number; h: number }>({ w: 0, h: 0 });
  const cameraRef = useRef(camera);
  cameraRef.current = camera;
  // Where the pointer is on the map (a paste lands there), and whether it is over the map at all.
  const pointerWorld = useRef({ x: 0, y: 0 });
  const pointerOver = useRef(false);
  useEffect(() => {
    const element = viewport.current;
    if (!element) return;
    const onMove = (event: PointerEvent) => {
      const box = cssRect(element);
      const current = cameraRef.current;
      pointerWorld.current = { x: (cssX(event.clientX) - box.left - current.x) / current.scale, y: (cssY(event.clientY) - box.top - current.y) / current.scale };
      pointerOver.current = true;
    };
    const onLeave = () => (pointerOver.current = false);
    element.addEventListener("pointermove", onMove);
    element.addEventListener("pointerleave", onLeave);
    return () => {
      element.removeEventListener("pointermove", onMove);
      element.removeEventListener("pointerleave", onLeave);
    };
  }, []);
  const [panning, setPanning] = useState(false);
  const [natural, setNatural] = useState<{ width: number; height: number } | null>(null);
  const [imageFailed, setImageFailed] = useState(false);
  // FG's play mode, and Foundry's layers: the lines (walls, doors, windows)
  // show only while they are being edited (the map editor's Walls tab), the
  // light handles only on its Lights tab; the scene's counts sit in the
  // Walls tab, not over the map.
  const linesShown = gm && editorOpen && editTab === "walls";
  const [trayOpen, setTrayOpen] = useState(true);
  const [settingsOpen, setSettingsOpen] = useState(false);
  // The image window's own controls (FG's): the tool strip shown or not (kept
  // on this screen; locked with it hidden, the picture alone), the navigation
  // pad (pan and zoom by buttons), and the map's pins shown or hidden.
  // In a window, the map's toolbars sit in its title bar (useWindowSlot), not over the map.
  const headSlot = useWindowSlot();
  const [stripOpen, setStripOpenState] = useState(() => readFlag("kraken-map-strip", true));
  const setStripOpen = (on: boolean) => {
    setStripOpenState(on);
    keepFlag("kraken-map-strip", on);
  };
  const [navOpen, setNavOpen] = useState(() => readFlag("kraken-map-nav", false));
  const [pinsShown, setPinsShown] = useState(() => readFlag("kraken-map-pins", true));
  // Every pin's size on this screen (Ctrl+wheel over the map, as FG's): kept between sessions.
  const [pinScale, setPinScale] = useState(() => {
    try {
      const value = Number(window.localStorage.getItem("kraken-pin-scale"));
      return value >= 0.4 && value <= 4 ? value : 1;
    } catch {
      return 1;
    }
  });
  useEffect(() => {
    try {
      window.localStorage.setItem("kraken-pin-scale", String(pinScale));
    } catch {
      /* not kept: this session only */
    }
  }, [pinScale]);
  // Ctrl held over the map: the pointer says the wheel resizes pins (and the token under it).
  const [ctrlHeld, setCtrlHeld] = useState(false);
  const [lightMenu, setLightMenu] = useState<{ id: string; left: number; top: number } | null>(null);
  const [doorMenu, setDoorMenu] = useState<{ id: string; left: number; top: number } | null>(null);
  const lightDrag = useRef<{ pointerId: number; id: string } | null>(null);
  const grid = useMapGrid(scene, map, camera, gridDrag, gridLinked);
  const {
    frame, size, sizeY, tokenUnit,
  } = grid;
  // The walls the GM sees: the table's own (editable) ONLY when the server map matches this scene, else this scene's own walls.
  const sameMap = map.sceneId === scene.id;
  const mapWalls = sameMap ? map.walls : undefined;
  const liveWalls = useMemo(
    () =>
      (mapWalls ?? []).map((wall: EditWall) => ({
        ...wall,
        category: (wall.kind === "secret" ? "secret" : wall.kind === "door" ? "door" : wall.kind === "window" ? "window" : wall.kind === "terrain" ? "terrain" : wall.kind === "invisible" ? "invisible" : wall.kind === "ethereal" || wall.kind === "illusion" ? "ethereal" : wall.kind === "shadow" ? "blank" : "normal") as SceneWall["category"],
      })),
    [mapWalls],
  );
  const wallsShown: SceneWall[] = mapWalls ? liveWalls : scene.walls;
  const backdrop = backgroundRect(scene, frame, natural);
  const strokeWidth = 1 / camera.scale;
  const units = scene.grid.units || "ft";
  const tokens = sameMap ? map.tokens : [];
  const doorStates = useMemo(() => Object.fromEntries((sameMap ? map.doors : []).map((door) => [door.id, door.state])), [sameMap, map.doors]);
  const vision = !gm ? (map.sceneId === scene.id ? map.vision : []) : null;
  const mine = tokens.filter((token) => token.mine);
  const hasPlayerSight = mine.length > 0 || tokens.some((token) => Boolean((token as { party?: boolean }).party)) || (vision !== null && vision.length > 0);
  const panCleanup = useRef<(() => void) | null>(null);
  useEffect(() => () => panCleanup.current?.(), []);

  // Areas a player has seen stay dimly shown after their tokens move on: the
  // host keeps them (saved with the campaign) and sends this seat its own.
  const exploredPolygons = useExplored(scene.id);

  useEffect(() => {
    setNatural(null);
    setImageFailed(false);
    setSelected(null);
    setMenu(null);
  }, [scene.id, scene.imageUrl]);

  // The first view of a scene: the GM sees all of it; a player starts on
  // their own token, close enough to see the squares.
  // A big map as tiles (mapTiles.ts): decoded and cut in a worker, the
  // coarsest level first, only the tiles in view drawn at the detail the zoom
  // needs (decoding a 4600x6400 picture on the window's thread stood it still
  // ~300 ms at every scene change). A small picture is drawn as it is.
  const [tileSet, setTileSet] = useState<TileSet | null>(null);
  // An animated map: a video, not tiles; its first frame the still (MapVideo.tsx).
  const videoMap = isVideoScene(scene);
  const [videoStill, setVideoStill] = useState<string | null>(null);
  const lightingImage = useMemo(
    () =>
      scene.imageUrl && !imageFailed && (!videoMap || videoStill)
        ? { url: videoMap ? (videoStill as string) : scene.imageUrl, left: backdrop.left, top: backdrop.top, width: backdrop.width, height: backdrop.height }
        : null,
    [scene.imageUrl, imageFailed, videoMap, videoStill, backdrop.left, backdrop.top, backdrop.width, backdrop.height],
  );
  useEffect(() => {
    setTileSet(null);
    if (!scene.imageUrl || videoMap) return;
    return watchTiles(scene.imageUrl, (set) => {
      setTileSet(set);
      if (set.width > 0) setNatural({ width: set.width, height: set.height });
    });
  }, [scene.imageUrl, videoMap]);
  const framedFor = useRef(views.get(sceneIn.id)?.framed ?? "");
  // The camera as the last fit set it (null once the GM pans or zooms it away).
  const fitted = useRef<Camera | null>(null);
  // The view kept as it changes, for when the map moves to another window.
  // Not the placeholder it starts with: framed in this very commit, the camera set is not here yet, and kept with the
  // framing it would come back at 10% and never be framed again (the map moved behind every window, or back).
  const placeholder = useRef(camera);
  useEffect(() => {
    if (camera === placeholder.current && !views.has(scene.id)) return;
    if (framedFor.current.startsWith(`${scene.id}|`)) views.set(scene.id, { camera, framed: framedFor.current });
  }, [camera, scene.id]);
  // A focus asked for while this map is showing: framed again at once.
  const [focusTick, setFocusTick] = useState(0);
  useEffect(() => {
    const listener = () => setFocusTick((tick) => tick + 1);
    focusListeners.add(listener);
    return () => void focusListeners.delete(listener);
  }, []);
  useLayoutEffect(() => {
    const element = viewport.current;
    if (!element) return;
    const apply = () => {
      const rect = cssRect(element);
      if (rect.width < 10 || rect.height < 10) return;
      // Opened on a spot (a book's map link): centred on it, zoomed to show it and a few squares round it.
      const at = focusWanted.get(scene.id);
      if (at && gm) {
        focusWanted.delete(scene.id);
        const frame = sceneFrame(scene);
        const point = { x: frame.padX + scene.width / 2 + at.x, y: frame.padY + scene.height / 2 + at.y };
        const span = 2 * (Math.max(0, at.r) + 4 * size);
        const whole = fitCamera(rect.width, rect.height, frame, scene.width, scene.height).scale;
        framedFor.current = `${scene.id}|focus`;
        fitted.current = null;
        setCamera(centeredOn(rect, point, Math.max(whole, Math.min(1.5, Math.min(rect.width, rect.height) / span))));
        return;
      }
      const own = mine[0];
      const key = `${scene.id}|${own ? "token" : "fit"}`;
      // Fitted, and not moved since: the window took its size (it opens, it is resized), fitted again to it.
      const untouched = fitted.current !== null && fitted.current === cameraRef.current;
      if (untouched && framedFor.current === `${scene.id}|fit` && (gm || !own)) {
        const refit = fitCamera(rect.width, rect.height, sceneFrame(scene), scene.width, scene.height);
        fitted.current = refit;
        setCamera(refit);
        return;
      }
      if (framedFor.current === key || (framedFor.current.startsWith(`${scene.id}|`) && !own)) return;
      framedFor.current = key;
      if (!gm && own) setCamera(centeredOn(rect, own, PLAYER_SQUARE_PX / size));
      else {
        const first = fitCamera(rect.width, rect.height, sceneFrame(scene), scene.width, scene.height);
        fitted.current = first;
        setCamera(first);
      }
    };
    apply();
    // Watched from the window the map is in (its own, on another monitor, tells of its size only to its own observer).
    const Observer = (element.ownerDocument.defaultView as (Window & typeof globalThis) | null)?.ResizeObserver ?? ResizeObserver;
    const observer = new Observer(() => {
      const box = cssRect(element);
      if (box) setVpSize((cur) => (cur.w === box.width && cur.h === box.height ? cur : { w: box.width, h: box.height }));
      apply();
    });
    const initBox = cssRect(element);
    if (initBox) setVpSize((cur) => (cur.w === initBox.width && cur.h === initBox.height ? cur : { w: initBox.width, h: initBox.height }));
    observer.observe(element);
    return () => observer.disconnect();
  }, [scene.id, scene.width, scene.height, scene.padding, scene.grid.size, gm, mine[0]?.id, focusTick]);

  useEffect(() => {
    const element = viewport.current;
    if (!element) return;
    const onWheel = (event: WheelEvent) => {
      event.preventDefault();
      // Alt+wheel over a token raises or lowers it (elevation), for the GM or its player.
      if (altHeld(event) && !event.shiftKey) {
        const over = (event.target as HTMLElement | null)?.closest?.("[data-token]")?.getAttribute("data-token");
        const step = -Math.sign(event.deltaY || event.deltaX);
        if (over && step && elevateRef.current(over, step)) return;
      }
      if (event.ctrlKey && !event.shiftKey && !altHeld(event)) {
        const over = (event.target as HTMLElement | null)?.closest?.("[data-token]")?.getAttribute("data-token");
        const step = -Math.sign(event.deltaY || event.deltaX);
        if (over && step && sizeRef.current(over, step)) return;
        // Anywhere else on the map: every pin bigger or smaller (FG's Ctrl+wheel), not the map's zoom.
        if (step) {
          setPinScale((current) => Math.round(Math.min(4, Math.max(0.4, current * (step > 0 ? 1.15 : 1 / 1.15))) * 100) / 100);
          return;
        }
      }
      if (event.shiftKey) {
        const over = (event.target as HTMLElement | null)?.closest?.("[data-token]")?.getAttribute("data-token");
        const turn = Math.sign(event.deltaY || event.deltaX);
        if (over && turn && turnRef.current(over, turn, event.ctrlKey || altHeld(event))) return;
      }
      const rect = cssRect(element);
      const pointerX = cssX(event.clientX) - rect.left;
      const pointerY = cssY(event.clientY) - rect.top;
      // Proportional to the wheel, so a mouse notch and a trackpad both feel right.
      const delta = event.deltaMode === 1 ? event.deltaY * 33 : event.deltaY;
      const factor = Math.exp(-Math.max(-300, Math.min(300, delta)) * 0.0022);
      setCamera((current) => {
        const scale = clampScale(current.scale * factor);
        const worldX = (pointerX - current.x) / current.scale;
        const worldY = (pointerY - current.y) / current.scale;
        return { scale, x: pointerX - worldX * scale, y: pointerY - worldY * scale };
      });
    };
    element.addEventListener("wheel", onWheel, { passive: false });
    return () => element.removeEventListener("wheel", onWheel);
  }, []);
  useEffect(() => {
    const view = viewport.current?.ownerDocument.defaultView ?? window;
    const track = (event: KeyboardEvent) => setCtrlHeld(event.ctrlKey);
    const off = () => setCtrlHeld(false);
    view.addEventListener("keydown", track);
    view.addEventListener("keyup", track);
    view.addEventListener("blur", off);
    return () => {
      view.removeEventListener("keydown", track);
      view.removeEventListener("keyup", track);
      view.removeEventListener("blur", off);
    };
  }, []);

  // Keyboard: arrows move the selected token a square, Delete removes it (GM),
  // H hides or shows it (GM), Escape lets go.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (target && (target.closest("input, textarea, select") || target.isContentEditable)) return;
      if (!viewport.current?.offsetParent) return;
      const token = tokens.find((item) => item.id === selected);
      if (event.key === "Escape") {
        setSelected(null);
        setPicked([]);
        setPicks(NO_PICKS);
        setMenu(null);
        if (templateAskRef.current) {
          onTemplateDoneRef.current();
          setAim(null);
        }
        return;
      }
      // Ctrl+Z (map editor closed): the selected token's last move back; a player's own token if none is selected.
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "z" && !editorOpen && actions.undoMove) {
        const undoing = token && (gm || token.mine) ? token : gm ? null : mine.find((item) => item.undo);
        if (undoing?.undo) {
          event.preventDefault();
          actions.undoMove(undoing.id);
        }
        return;
      }
      const mod = event.ctrlKey || event.metaKey;
      const key = event.key.toLowerCase();
      if (gm && mod && editorOpen && editTab === "walls" && pointerOver.current && key === "a") {
        event.preventDefault();
        const allIds = (map.walls ?? []).map((wall) => wall.id);
        setEditTool("select");
        setSelectedWalls(allIds);
        return;
      }
      // The GM's select all, copy and paste of tokens (Foundry's), while the pointer is over the map
      // (so Ctrl+A in the chat still selects its words). Paste puts the copies at the pointer, as laid out.
      if (gm && mod && !editorOpen && pointerOver.current && ["a", "c", "v"].includes(key)) {
        if (key === "a") {
          event.preventDefault();
          setPicked(tokens.map((item) => item.id));
          setSelected(tokens[0]?.id ?? null);
        } else if (key === "c") {
          const list = picked.length ? tokens.filter((item) => picked.includes(item.id)) : token ? [token] : [];
          if (list.length) tokenClipboard.items = list.map((item) => ({ recordId: item.recordId ?? null, name: item.name, dx: item.x - list[0].x, dy: item.y - list[0].y }));
        } else if (tokenClipboard.items.length) {
          event.preventDefault();
          const at = pointerWorld.current;
          for (const item of tokenClipboard.items) actions.placeToken(item.recordId, at.x + item.dx, at.y + item.dy, item.name);
        }
        return;
      }
      // + and - zoom about the middle of the view (Foundry's Zoom In / Zoom Out).
      if (!mod && (event.key === "+" || event.key === "=" || event.key === "-")) {
        const box = cssRect(viewport.current);
        if (!box) return;
        event.preventDefault();
        const factor = event.key === "-" ? 1 / 1.25 : 1.25;
        setCamera((current) => {
          const scale = clampScale(current.scale * factor);
          const midX = box.width / 2;
          const midY = box.height / 2;
          return { scale, x: midX - ((midX - current.x) / current.scale) * scale, y: midY - ((midY - current.y) / current.scale) * scale };
        });
        return;
      }
      // Arrows, or the number pad with its diagonals (7 9 1 3), whatever Num Lock says.
      const step =
        { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[event.key] ??
        { Numpad7: [-1, -1], Numpad8: [0, -1], Numpad9: [1, -1], Numpad4: [-1, 0], Numpad6: [1, 0], Numpad1: [-1, 1], Numpad2: [0, 1], Numpad3: [1, 1] }[event.code];
      // Map editor, Select or Box tool: arrow keys nudge what is picked (1 px, Shift = 10 px).
      if (step && gm && editorOpen && (editTool === "pick" || editTool === "marquee") && pickCount(picks) > 0 && actions.wall && !mod) {
        event.preventDefault();
        const px = event.shiftKey ? 10 : 1;
        actions.wall("move-items", { ...picks, dx: step[0] * px, dy: step[1] * px });
        return;
      }
      // Map Editor → Walls: arrow keys nudge selected walls (1 px, Shift = 10 px) for pixel-perfect re-alignment.
      if (step && gm && editorOpen && editTab === "walls" && selectedWalls.length > 0 && actions.wall && !mod) {
        event.preventDefault();
        const px = event.shiftKey ? 10 : 1;
        actions.wall("move", { ids: selectedWalls, dx: step[0] * px, dy: step[1] * px });
        return;
      }
      // Nothing of this seat's selected: the keys pan the map (Foundry's Pan).
      if (step && (!token || !canMove(token))) {
        if (mod) return;
        event.preventDefault();
        setCamera((current) => ({ ...current, x: current.x + step[0] * 120, y: current.y + step[1] * 120 }));
        return;
      }
      if (!token || !canMove(token)) return;
      if (step) {
        event.preventDefault();
        const group = picked.includes(token.id) ? tokens.filter((item) => picked.includes(item.id) && canMove(item)) : [];
        if (group.length > 1 && actions.moveTokens) actions.moveTokens(group.map((item) => ({ id: item.id, x: item.x + step[0] * size, y: item.y + step[1] * sizeY })), true);
        else actions.moveToken(token.id, token.x + step[0] * size, token.y + step[1] * sizeY, true);
      } else if (gm && (event.key === "Delete" || event.key === "Backspace")) {
        // The picked tokens together (Shift+click, the box, Ctrl+A), else the selected one.
        for (const item of groupOf(token)) actions.removeToken(item.id);
        setSelected(null);
        setPicked([]);
      } else if (gm && event.key.toLowerCase() === "h") {
        for (const item of groupOf(token)) actions.updateToken(item.id, { hidden: !token.hidden });
      }
    };
    // The window the map is in: the main one, or its own on another monitor.
    const view = viewport.current?.ownerDocument.defaultView ?? window;
    view.addEventListener("keydown", onKey);
    return () => view.removeEventListener("keydown", onKey);
  }, [tokens, selected, picked, gm, gmSeat, size, sizeY, actions, editorOpen, editTab, selectedWalls, map.walls, editTool, picks]);

  const focusRef = useRef({ tokens, lookAt });
  focusRef.current = { tokens, lookAt };
  useEffect(() => {
    const onFocus = (event: Event) => {
      const { tokens: list, lookAt: center } = focusRef.current;
      const token = list.find((item) => item.id === (event as CustomEvent<string>).detail);
      if (token) center(token);
    };
    // Centred and selected (FG's CMAT "select", at this person's turn).
    const onSelect = (event: Event) => {
      const { tokens: list, lookAt: center } = focusRef.current;
      const token = list.find((item) => item.id === (event as CustomEvent<string>).detail);
      if (!token) return;
      center(token);
      setSelected(token.id);
    };
    window.addEventListener("kraken:focus-token", onFocus);
    window.addEventListener("kraken:select-token", onSelect);
    return () => {
      window.removeEventListener("kraken:focus-token", onFocus);
      window.removeEventListener("kraken:select-token", onSelect);
    };
  }, []);

  function centeredOn(rect: DOMRect, point: Point, scale: number): Camera {
    const next = clampScale(scale);
    return { scale: next, x: rect.width / 2 - point.x * next, y: rect.height / 2 - point.y * next };
  }

  function zoomAboutCenter(factor: number) {
    const element = viewport.current;
    if (!element) return;
    const rect = cssRect(element);
    setCamera((current) => {
      const scale = clampScale(current.scale * factor);
      const worldX = (rect.width / 2 - current.x) / current.scale;
      const worldY = (rect.height / 2 - current.y) / current.scale;
      return { scale, x: rect.width / 2 - worldX * scale, y: rect.height / 2 - worldY * scale };
    });
  }

  // Pull the players to the GM's view (the toolbar's button, or Shift+click with the ping tool): the centre (or the
  // point clicked) and how much of the map shows here. Only the table's own map, shared, is pulled to.
  const canPull = gm && gmSeat && Boolean(actions.pullView) && !map.prep && map.sceneId === scene.id && !map.sceneHidden;
  function pullHere(point?: Point) {
    const element = viewport.current;
    if (!element || !canPull) return;
    const rect = cssRect(element);
    const width = rect.width / camera.scale;
    const height = rect.height / camera.scale;
    const centre = point ?? { x: (rect.width / 2 - camera.x) / camera.scale, y: (rect.height / 2 - camera.y) / camera.scale };
    actions.pullView?.({ x: Math.round(centre.x), y: Math.round(centre.y), width: Math.round(width), height: Math.round(height) });
  }
  // A player's map pulled by the GM: it glides there (at once with reduced motion), showing as much as the GM's did;
  // mid-drag, it says so instead, with a button to look.
  const [pullWaiting, setPullWaiting] = useState<import("../../session/useSession").ViewPull | null>(null);
  const busyRef = useRef(false);
  busyRef.current = Boolean(drag) || panning;
  const glideFrame = useRef(0);
  useEffect(() => () => cancelAnimationFrame(glideFrame.current), []);
  function glideTo(pull: import("../../session/useSession").ViewPull) {
    const element = viewport.current;
    if (!element) return;
    cancelAnimationFrame(glideFrame.current);
    glideFrame.current = 0;
    const rect = cssRect(element);
    const scale = clampScale(Math.min(rect.width / pull.width, rect.height / pull.height));
    const target = { x: rect.width / 2 - pull.x * scale, y: rect.height / 2 - pull.y * scale, scale };
    const start = cameraRef.current;
    if (reducedMotion()) return setCamera(target);
    const began = performance.now();
    const step = (now: number) => {
      const t = Math.min(1, (now - began) / 600);
      const ease = 1 - (1 - t) ** 3;
      setCamera({ x: start.x + (target.x - start.x) * ease, y: start.y + (target.y - start.y) * ease, scale: start.scale + (target.scale - start.scale) * ease });
      if (t < 1) glideFrame.current = requestAnimationFrame(step);
      else glideFrame.current = 0;
    };
    glideFrame.current = requestAnimationFrame(step);
  }
  useEffect(() => {
    // Each pull once, and only while it is news (a map window opened later does not replay an old one).
    if (!viewPull || gmSeat || viewPull.id <= pullsSeen.last || Date.now() - viewPull.at > 8000) return;
    pullsSeen.last = viewPull.id;
    if (busyRef.current) setPullWaiting(viewPull);
    else {
      setPullWaiting(null);
      glideTo(viewPull);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [viewPull?.id]);

  // The navigation pad: a step of a fifth of the view.
  function panBy(dx: number, dy: number) {
    const element = viewport.current;
    if (!element) return;
    const rect = cssRect(element);
    setCamera((current) => ({ ...current, x: current.x + dx * rect.width * 0.2, y: current.y + dy * rect.height * 0.2 }));
  }

  function fit() {
    const element = viewport.current;
    if (!element) return;
    const rect = cssRect(element);
    setCamera(fitCamera(rect.width, rect.height, frame, scene.width, scene.height));
  }

  function lookAt(token: MapToken, close = false) {
    const element = viewport.current;
    if (!element) return;
    setSelected(token.id);
    // Found from the toolbar: close in (a square about 110 px), so a lost player sees just where they are.
    setCamera((current) => centeredOn(cssRect(element), token, close ? 110 / size : Math.max(current.scale, PLAYER_SQUARE_PX / size)));
    if (close) {
      setFound({ id: token.id, at: Date.now() });
      window.setTimeout(() => setFound((current) => (current && Date.now() - current.at >= 1900 ? null : current)), 2000);
    }
  }
  function findMine() {
    const token = tokens.find((item) => item.id === selected && (gm || item.mine)) ?? mine[0];
    if (token) {
      lookAt(token, true);
      setHint("");
    } else {
      setHint(gm ? "Select a token first." : "Your token is not on this map.");
      window.setTimeout(() => setHint(""), 3000);
    }
  }
  // The nearest line this seat may rub out, within a few screen pixels.
  function lineAt(point: Point) {
    const reach = 10 / camera.scale;
    let best: { id: string; distance: number } | null = null;
    for (const line of map.drawings ?? []) {
      if (!gm && line.by !== me) continue;
      const [ax, ay, bx = ax, by = ay] = line.points;
      const inside =
        line.shape === "circle"
          ? Math.hypot(point.x - ax, point.y - ay) <= Math.hypot(bx - ax, by - ay)
          : line.shape === "rect" || line.shape === "cone" || line.shape === "ellipse"
            ? point.x >= Math.min(ax, bx) - reach && point.x <= Math.max(ax, bx) + reach && point.y >= Math.min(ay, by) - reach && point.y <= Math.max(ay, by) + reach
            : false;
      if (inside && (!best || best.distance > 0)) best = { id: line.id, distance: 0 };
      for (let index = 0; index + 3 < line.points.length; index += 2) {
        const [x1, y1, x2, y2] = line.points.slice(index, index + 4);
        const length = Math.hypot(x2 - x1, y2 - y1) || 1;
        const along = Math.max(0, Math.min(1, ((point.x - x1) * (x2 - x1) + (point.y - y1) * (y2 - y1)) / (length * length)));
        const distance = Math.hypot(point.x - (x1 + along * (x2 - x1)), point.y - (y1 + along * (y2 - y1))) - line.width / 2;
        if (distance < reach && (!best || distance < best.distance)) best = { id: line.id, distance };
      }
    }
    return best?.id ?? null;
  }

  // Alt+wheel over a token: up or down a grid unit (5 ft), for the GM or the token's player.
  elevateRef.current = (tokenId, direction) => {
    const token = tokens.find((item) => item.id === tokenId);
    if (!token || !(gm || token.mine)) return false;
    const unit = scene.grid.distance > 0 ? scene.grid.distance : 5;
    actions.updateToken(token.id, { elevation: Math.round(((token.elevation ?? 0) + direction * unit) * 10) / 10 });
    return true;
  };
  sizeRef.current = (tokenId, direction) => {
    const token = tokens.find((item) => item.id === tokenId);
    if (!token || !gm) return false;
    const pending = sizing.current.get(tokenId);
    const from = pending && Date.now() - pending.at < 1500 ? pending.squares : token.squares;
    const next = Math.min(50, Math.max(0.25, Math.round(from * (direction > 0 ? 1.1 : 1 / 1.1) * 20) / 20));
    if (next === from) return true;
    sizing.current.set(tokenId, { squares: next, at: Date.now() });
    actions.updateToken(token.id, { squares: next });
    return true;
  };
  // Shift+wheel over a token: a turn of 45 degrees (Ctrl or Alt: 15), for the GM or the token's player.
  turnRef.current = (tokenId, direction, fine) => {
    const token = tokens.find((item) => item.id === tokenId);
    if (!token || !(gm || token.mine)) return false;
    const step = fine ? 15 : 45;
    const next = ((Math.round(((token.facing ?? 0) + direction * step) / step) * step) % 360 + 360) % 360;
    actions.updateToken(token.id, { facing: next });
    return true;
  };

  function worldAt(clientX: number, clientY: number): Point | null {
    const element = viewport.current;
    if (!element) return null;
    const rect = cssRect(element);
    const current = cameraRef.current;
    return { x: (clientX - rect.left - current.x) / current.scale, y: (clientY - rect.top - current.y) / current.scale };
  }

  function viewCenter(): Point | null {
    const element = viewport.current;
    if (!element) return null;
    const rect = cssRect(element);
    return worldAt(rect.left + rect.width / 2, rect.top + rect.height / 2);
  }

  // The table's diagonal rule (the scene's, else the campaign's): 1, 1.5 or raw.
  const diagonal = map.settings.diagonalRule ?? "1";
  function distanceLabel(from: Point, to: Point): string {
    return `${gridDistance(scene, from, to, diagonalRule(diagonal))} ${units}`;
  }

  const selection = createMapSelection(scene, map, gm, camera, editor, grid);
  const { doorGroupFor } = selection;
  // One more painted area for the chosen effect's mask (the areas add up; the mask turns on).
  function paintFxArea(area: { polygon: number[] } | { stroke: { width: number; points: number[] } }) {
    const layer = (map.fx ?? []).find((item) => item.id === selectedFx);
    if (!layer || !actions.fx) return;
    // A double-click leaves its corner twice: the same corner once.
    const corners: number[] = [];
    if ("polygon" in area) {
      for (let i = 0; i + 1 < area.polygon.length; i += 2) {
        const [x, y] = [area.polygon[i], area.polygon[i + 1]];
        if (corners.length < 2 || corners[corners.length - 2] !== x || corners[corners.length - 1] !== y) corners.push(x, y);
      }
    }
    const polygons = "polygon" in area ? [...layer.mask.polygons, corners] : layer.mask.polygons;
    const strokes = "stroke" in area ? [...(layer.mask.strokes ?? []), area.stroke] : layer.mask.strokes ?? [];
    actions.fx("update", { id: layer.id, patch: { mask: { use: true, polygons, strokes } } });
  }
  function finishShape() {
    if (editTab === "fx" && editTool === "poly" && pending.length >= 6 && selectedFx) {
      paintFxArea({ polygon: pending });
      setPending([]);
      setHover(null);
      return;
    }
    if (editTab === "paint" && editTool === "poly" && pending.length >= 6 && actions.paint) {
      actions.paint({ shape: "poly", points: pending, color: paintStyle.color, width: paintStyle.width, alpha: paintStyle.alpha, ...(paintStyle.fill ? { fill: paintStyle.fill, fillAlpha: paintStyle.fillAlpha } : {}), ...(paintStyle.group ? { group: paintStyle.group } : {}) });
      setPending([]);
      setHover(null);
      return;
    }
    if (editTab === "mask" && editTool === "poly" && pending.length >= 6 && actions.mask) actions.mask(maskMode, { points: pending });
    else if (editTab === "regions" && editTool === "poly" && pending.length >= 6 && actions.region) actions.region("add", { region: buildRegionPayload(pending) });
    else if (editTab === "lights" && editTool === "poly" && pending.length >= 6 && actions.region) actions.region("add", { region: interiorRegionPayload(pending) });
    else if (editTab === "walls" && editTool === "poly" && pending.length >= 6 && actions.wall) actions.wall("add", { wall: { points: pending, closed: true, kind: wallKind, ...doorGroupFor(wallKind) } });
    setPending([]);
    setHover(null);
  }
  // Esc ends a chain, Enter closes a shape, Delete removes the selection, Ctrl+Z undoes.
  // The handler is this render's (through a ref), so Enter uses the mask mode,
  // paint style and effect chosen now, not those when the editor opened.
  const editorKey = useRef<(event: KeyboardEvent) => void>(() => undefined);
  editorKey.current = (event: KeyboardEvent) => {
    if ((event.target as HTMLElement)?.closest?.("input, textarea, select")) return;
    if (event.key === "Escape") {
      setPending([]);
      setHover(null);
    } else if (event.key === "Enter") finishShape();
    else if ((event.key === "Delete" || event.key === "Backspace") && editTab === "text" && selectedLabel && actions.label) {
      actions.label("remove", { id: selectedLabel });
      setSelectedLabel(null);
    } else if ((event.key === "Delete" || event.key === "Backspace") && selectedWalls.length && actions.wall) {
      actions.wall("remove", { ids: selectedWalls });
      setSelectedWalls([]);
    } else if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "z" && actions.mapUndo) {
      event.preventDefault();
      actions.mapUndo();
    }
  };
  useEffect(() => {
    if (!gm || !editorOpen) return;
    const onKey = (event: KeyboardEvent) => editorKey.current(event);
    const view = viewport.current?.ownerDocument.defaultView ?? window;
    view.addEventListener("keydown", onKey);
    return () => view.removeEventListener("keydown", onKey);
  }, [gm, editorOpen]);
  useEffect(() => {
    setPending([]);
    setHover(null);
  }, [editTool, editorOpen]);
  // Another scene: nothing half-made or chosen on the last one carries over
  // (a wall chain's points, chosen walls, tokens, lights, text, effects, images).
  useEffect(() => {
    setPending([]);
    setHover(null);
    setWallDrag(null);
    setWallBox(null);
    setPicks(NO_PICKS);
    setPickDrag(null);
    setPickBox(null);
    setSelectedWalls([]);
    setSelectedLight(null);
    setSelectedLabel(null);
    setSelectedFx(null);
    setSelectedTile(null);
    setTileDraft(null);
    tileDrag.current = null;
    paintStroke.current = null;
    boxDrag.current = null;
    setStroke(null);
    setDrag(null);
    setMeasure(null);
    setPicked([]);
    setBox(null);
    setGridDrag(null);
  }, [scene.id]);

  // The ruler measured now (square centres), shown to everyone on the map as it moves.
  // A right-click that has not left its square (a menu opened) is no ruler, here or for the table.
  const measureRaw = measure ? rulerPoints(scene, measure.start, measure.waypoints, measure.at) : null;
  const measurePoints = measureRaw && (measureRaw.length > 4 || measureRaw[0] !== measureRaw[2] || measureRaw[1] !== measureRaw[3]) ? measureRaw : null;
  useRulerBroadcast(map.sceneId === scene.id && !map.prep ? measurePoints : null, actions.ruler);
  useRulerKeys(viewport, measure ? { add: () => setMeasure((current) => (current ? { ...current, waypoints: [...current.waypoints, current.at].slice(0, 30) } : current)), undo: () => setMeasure((current) => (current ? { ...current, waypoints: current.waypoints.slice(0, -1) } : current)) } : null);
  const placeable = records.filter((record) => record.type === "character" && (gm || record.owner === me));
  const dragging = drag ? tokens.find((token) => token.id === drag.id) : null;
  const dragTo = drag ? { x: drag.start.x + drag.at.x - drag.grab.x, y: drag.start.y + drag.at.y - drag.grab.y } : null;
  // The token under a point: the top-most one (the last drawn), as a click finds it.
  const tokenAt = (at: Point | null) => {
    if (!at) return null;
    for (let index = tokens.length - 1; index >= 0; index -= 1) {
      const token = tokens[index];
      const box = tokenBox(token, tokenUnit);
      if (Math.abs(at.x - token.x) <= box.w / 2 && Math.abs(at.y - token.y) <= box.h / 2) return token;
    }
    return null;
  };
  // The agent's right-click (kraken_token_hud): a token's ring opened (by id or name), its full menu, or closed.
  const hudLive = useRef({ tokens, camera, gm });
  hudLive.current = { tokens, camera, gm };
  useEffect(
    () =>
      agentCommands.register("token-hud", (command) => {
        if (command.kind !== "token-hud") return null;
        if (command.close) {
          setMenu(null);
          return { open: null };
        }
        const { tokens: all, camera: view, gm: isGm } = hudLive.current;
        const wanted = String(command.token ?? "").toLowerCase();
        const token = all.find((item) => item.id === command.token) ?? all.find((item) => item.name.toLowerCase() === wanted);
        if (!token) throw new Error(`No token "${command.token}" on the map shown.`);
        if (!isGm && !token.mine) throw new Error(`${token.name} is not yours.`);
        setSelected(token.id);
        setMenu({ id: token.id, left: token.x * view.scale + view.x, top: token.y * view.scale + view.y, full: Boolean(command.full) });
        return { open: token.id, name: token.name, full: Boolean(command.full) };
      }),
    [],
  );
  // The GM hears the placed sounds as a player would, from the selected token or else the middle of the view (no
  // walls muffle them: the GM hears the whole table). Players' are worked out by the host.
  const gmListener = (() => {
    if (!gm) return null;
    const chosen = tokens.find((item) => item.id === selected);
    if (chosen) return { x: chosen.x, y: chosen.y };
    const box = cssRect(viewport.current);
    return box ? { x: (box.width / 2 - camera.x) / camera.scale, y: (box.height / 2 - camera.y) / camera.scale } : null;
  })();
  const gmHeardKey = gmListener ? `${Math.round(gmListener.x / 10)},${Math.round(gmListener.y / 10)}` : "";
  useEffect(() => {
    // The vision preview is a player's view (no mapSounds): the host says what it hears then.
    if (!gm || !gmListener || !Array.isArray(map.mapSounds)) return;
    const perFoot = size / (scene.grid.distance > 0 ? scene.grid.distance : 5);
    const heard = (map.mapSounds ?? [])
      .filter((item) => item.on)
      .map((item) => {
        const reach = item.radius * perFoot;
        const distance = Math.hypot(gmListener.x - item.x, gmListener.y - item.y);
        return { id: item.id, sound: item.sound, gain: reach > 0 && distance < reach ? Math.round(item.volume * (1 - distance / reach) * 100) / 100 : 0 };
      })
      .filter((item) => item.gain > 0.01);
    sound.setPlaced(heard);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [gm, gmHeardKey, map.mapSounds, size, scene.grid.distance]);
  useEffect(() => (gm ? () => sound.setPlaced([]) : undefined), [gm]);
  // The tokens an action on this one also reaches: every picked token when it is one of them, else it alone.
  const groupOf = (token: MapToken) => (picked.length > 1 && picked.includes(token.id) ? tokens.filter((item) => picked.includes(item.id)) : [token]);
  // A token's combat tracker entry: the one tied to that very token, else (a
  // token placed before the fight) the first for its record.
  const entryFor = (hit: MapToken | null) => {
    if (!hit) return null;
    const entries = actions.combat?.entries ?? [];
    return entries.find((item) => item.tokenId === hit.id) ?? (hit.recordId ? entries.find((item) => item.recordId === hit.recordId) : undefined) ?? null;
  };
  const ghost = drag && dragTo && drag.moved ? (drag.snap ? snapCenter(scene, dragTo.x, dragTo.y, dragging ?? drag.squares) : dragTo) : null;
  // A token's drag: Space drops a waypoint where the token would land, Backspace takes the last one off.
  useRulerKeys(
    viewport,
    drag?.moved && !drag.group?.length
      ? {
          add: () =>
            setDrag((current) => {
              if (!current) return current;
              const to = { x: current.start.x + current.at.x - current.grab.x, y: current.start.y + current.at.y - current.grab.y };
              const point = current.snap ? snapCenter(scene, to.x, to.y, dragging ?? current.squares) : to;
              return { ...current, waypoints: [...(current.waypoints ?? []), point].slice(0, 30) };
            }),
          undo: () => setDrag((current) => (current ? { ...current, waypoints: (current.waypoints ?? []).slice(0, -1) } : current)),
        }
      : null,
  );
  // The walk the drop would take (no waypoints, snapped, one token): asked of the host as the square under the pointer
  // changes, so the drag shows the way round the walls that the move will take.
  const [route, setRoute] = useState<{ key: string; points: Point[] } | null>(null);
  const routeKey = drag && ghost && drag.snap && !drag.group?.length && !(drag.waypoints ?? []).length && drag.squares <= 1 ? `${drag.id}|${Math.round(ghost.x)}|${Math.round(ghost.y)}` : "";
  useEffect(() => {
    if (!routeKey || !drag || !ghost || !actions.tokenRoute) return;
    let live = true;
    actions
      .tokenRoute(drag.id, ghost.x, ghost.y)
      .then((answer) => live && setRoute({ key: routeKey, points: answer.points }))
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [routeKey]); // eslint-disable-line react-hooks/exhaustive-deps
  // The dragged token's path: where it starts, its waypoints (or the walk round the walls), where it lands.
  const routed = route && route.key === routeKey && route.points.length > 2 ? route.points : null;
  const dragPath = drag && ghost ? (routed ?? [drag.start, ...(drag.waypoints ?? []), ghost]).flatMap((point) => [point.x, point.y]) : [];
  // Who targets with Ctrl+click or the target toolbar:
  // - For the GM during active combat: ALWAYS the creature whose turn it currently is (undefined -> host uses combat.active),
  //   so having another token (like a PC) selected on the map never makes that PC accidentally target itself!
  // - Outside active combat (or for a player): the selected token's creature if this seat controls it and it is not the clicked target.
  const targeterId = (clickedTokenId?: string) => {
    const activeToken = tokens.find((item) => item.active);
    if (gm && activeToken) return undefined;
    const token = selected ? tokens.find((item) => item.id === selected) : null;
    if (!token || !(gm || token.mine)) return undefined;
    if (clickedTokenId && token.id === clickedTokenId) return undefined;
    return entryFor(token)?.id;
  };
  // The grid in the terms the area module uses (feet a square, pixels a square, its corner).
  const gridInfo = { gridPx: size, gridPxY: sizeY, originX: gridOrigin(scene).x, originY: gridOrigin(scene).y, feetPerSquare: Number(scene.grid.distance) > 0 ? Number(scene.grid.distance) : 5, gridless: gridKind(scene) === "none" };
  // A spell's template asked for: shown at once beside its caster (then it follows the mouse), and
  // put away after a minute and a half if it is never placed, so a later click does not cast it.
  useEffect(() => {
    if (!templateAsk) return;
    const caster = tokens.find((token) => token.id === templateAsk.casterTokenId);
    if (caster) setAim({ x: caster.x + size * 3, y: caster.y });
    const timer = window.setTimeout(() => {
      onTemplateDoneRef.current();
      setAim(null);
    }, 90000);
    return () => window.clearTimeout(timer);
    // Once per request: the caster's place when it came.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [templateAsk]);
  // A spell's template where it is aimed now (the caster's token for cones, lines and emanations).
  const askedShape = (() => {
    if (!templateAsk || !aim) return null;
    const caster = tokens.find((token) => token.id === templateAsk.casterTokenId) ?? null;
    return { ...placeArea(templateAsk.area, caster, aim.x, aim.y, gridInfo), color: templateAsk.color, label: templateAsk.name } as Omit<MapTemplate, "id" | "by" | "width"> & { width?: number };
  })();
  // A template dragged out by hand: a circle's radius, a cone's or line's length, a square's side, to 5-foot steps.
  const draggedShape = (() => {
    if (!tplDrag) return null;
    const feet = (px: number) => Math.max(gridInfo.feetPerSquare, Math.round(px / size) * gridInfo.feetPerSquare);
    const dx = tplDrag.at.x - tplDrag.start.x;
    const dy = tplDrag.at.y - tplDrag.start.y;
    const reach = tplShape === "square" ? Math.max(Math.abs(dx), Math.abs(dy)) * 2 : Math.hypot(dx, dy);
    return { shape: tplShape, x: Math.round(tplDrag.start.x), y: Math.round(tplDrag.start.y), size: feet(reach), width: 5, angle: Math.round((Math.atan2(dy, dx) * 180) / Math.PI), color: myColor, label: "" };
  })();
  // A ruler from one token to another: how much higher the second stands.
  const riseOf = (points: number[]) => {
    const from = tokenAt({ x: points[0], y: points[1] });
    const to = tokenAt({ x: points[points.length - 2], y: points[points.length - 1] });
    return from && to && from !== to ? (to.elevation ?? 0) - (from.elevation ?? 0) : 0;
  };

  // What a press on the map does now, shown by the pointer: the hand pans; a
  // crosshair draws, pings, aims an area or draws walls; the arrow picks.
  const editing = gm && editorOpen && editTool;
  const pointerMode = editing ? (editTool === "select" ? "select" : "place") : tool === "pan" ? "pan" : tool === "erase" ? "erase" : "place";
  return {
    table: {
      sceneIn, gm, map, records, pings, floats, bubbles, notice, actions, targeted, targeters, targetLinks, templateAsk,
      onTemplateDone, fxMode, tokenLook, me, gmSeat, readAloud, onReadAloudDone, calendar, combatVfx,
      combatVfxOptions, scene,
    },
    links: {
      tool, setTool, whisperTarget, actOn, openTokenRecord, reachSquares,
    },
    editor,
    gestures: {
      canMove, myColor, resizing, setResizing, found, hint, setHint, viewport, pan, touches, pinch, drag, setDrag,
      measure, setMeasure, selected, setSelected, picked, setPicked, box, setBox,
    },
    templates: {
      gridDrag, setGridDrag, gridLinked, setGridLinked, tplShape, setTplShape, tplDrag, setTplDrag, setAim,
    },
    viewport: {
      menu, setMenu, camera, setCamera, vpSize, cameraRef, panning, setPanning, natural, setNatural, imageFailed,
      setImageFailed, linesShown,
    },
    panels: {
      trayOpen, setTrayOpen, settingsOpen, setSettingsOpen, headSlot, stripOpen, setStripOpen, navOpen, setNavOpen,
      pinsShown, setPinsShown, pinScale, ctrlHeld, lightMenu, setLightMenu, doorMenu, setDoorMenu, lightDrag,
    },
    grid,
    layers: {
      mapWalls, wallsShown, backdrop, strokeWidth, units, tokens, doorStates, vision, mine, hasPlayerSight, panCleanup,
      exploredPolygons, tileSet, videoMap, setVideoStill, lightingImage,
    },
    navigation: {
      centeredOn, zoomAboutCenter, canPull, pullHere, pullWaiting, setPullWaiting, glideTo, panBy, fit, lookAt, findMine,
      lineAt,
    },
    art: {
      openPin, worldAt, viewCenter, diagonal, distanceLabel,
    },
    selection,
    commands: {
      paintFxArea, finishShape,
    },
    play: {
      measurePoints, placeable, dragging, dragTo, tokenAt, groupOf, entryFor, ghost, dragPath, targeterId, gridInfo,
      askedShape, draggedShape, riseOf, pointerMode,
    },
  };
}

export type MapModel = ReturnType<typeof useMapModel>;
