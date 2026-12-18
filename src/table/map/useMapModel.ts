import { cssRect, cssX, cssY } from "../../ui/pageZoom";
import { hasOpenDialogOrMenuPopover } from "../../ui/popoverSafe";
import { watchTiles, type TileSet } from "../mapTiles";
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { diceStore } from "../../dice/diceStore";
import { useMapShown } from "../../books/ReadAloudBubble";
import { backgroundRect } from "../../foundry/geometry";
import type { SceneWall } from "../../foundry/sceneObjects";
import { diagonalRule, gridDistance, withGrid } from "../../../shared/map/geometry.mjs";
import type { EditWall, MapTemplate, MapToken } from "../../session/useSession";
import { useWindowSlot } from "../../ui/Windows";
import { rulerPoints, useRulerBroadcast, useRulerKeys } from "../Ruler";
import { useExplored } from "../explored";
import { agentCommands } from "../../ui/agentCommands";
import { sound } from "../../sound/soundEngine";
import { isVideoScene } from "../MapVideo";
import type { MapScene, Camera, Point, Tool, Drag, Measure, Menu, MapViewProps } from "./mapTypes";
import { views } from "./camera";
import { tokenBox, readFlag, keepFlag } from "./mapTools";
import { NO_PICKS, createMapSelection } from "./selection";
import { useMapEditorState } from "./useMapEditorState";
import { useMapGrid } from "./useMapGrid";
import { useMapLinks } from "./useMapLinks";
import { useMapNavigation } from "./useMapNavigation";
import { useMapKeyboard } from "./useMapKeyboard";
import { useMapTargeting } from "./useMapTargeting";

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
  imageTools,
  readAloud = null,
  onReadAloudDone = () => undefined,
  viewPull = null,
  calendar = null,
  combatVfx = [],
  combatVfxOptions,
  modulePlaytest = false,
}: MapViewProps) {
  // The scene with the GM's grid settings over its own (type, cell size, offset...).
  const scene = useMemo(
    () => withGrid({ ...sceneIn, grid: sceneIn.baseGrid ?? sceneIn.grid }, map.sceneId === sceneIn.id ? map.settings.grid : null) as MapScene,
    [sceneIn, map.sceneId, map.settings.grid],
  );
  const [tool, setTool] = useState<Tool>("pan");

  const editor = useMapEditorState(startEditing, sceneIn, map);
  const {
    editorOpen, editTab, editTool, wallKind, buildRegionPayload, interiorRegionPayload, boxDrag,
    setWallDrag, setWallBox, setPicks, setPickDrag, setPickBox, selectedWalls,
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
  const [camera, setCameraRaw] = useState<Camera>(() => views.get(sceneIn.id)?.camera ?? { x: 0, y: 0, scale: 0.1 });
  const onManualCamera = useRef<() => void>(() => undefined);
  const setCamera = useCallback<React.Dispatch<React.SetStateAction<Camera>>>((next) => {
    onManualCamera.current();
    setCameraRaw(next);
  }, []);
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
  // Pure artwork/portraits opened in prep (no walls, lights, or grid) start with the full battle-map toolbar tucked
  // away so their title bar stays clean; battle maps (and the live table map) keep the user's saved toolbar state.
  const isArtworkPrep =
    Boolean(map.prep) &&
    scene.walls.length === 0 &&
    scene.lights.length === 0 &&
    scene.grid.type === 0 &&
    (map.walls?.length ?? 0) === 0 &&
    (map.lights?.length ?? 0) === 0;
  const [mapStripOpen, setMapStripOpen] = useState(() => readFlag("kraken-map-strip", true));
  const [prepStripOpen, setPrepStripOpen] = useState(false);
  useEffect(() => {
    if (isArtworkPrep) setPrepStripOpen(false);
  }, [sceneIn.id, isArtworkPrep]);
  const stripOpen = isArtworkPrep ? prepStripOpen : mapStripOpen;
  const setStripOpen = (on: boolean) => {
    if (isArtworkPrep) setPrepStripOpen(on);
    else {
      setMapStripOpen(on);
      keepFlag("kraken-map-strip", on);
    }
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
  const coarsestTileUrl = tileSet && tileSet.levels.length > 0 && tileSet.levels[0].tiles.length === 1 ? tileSet.levels[0].tiles[0].url : null;
  const lightingImage = useMemo(
    () =>
      scene.imageUrl && !imageFailed && (!videoMap || videoStill)
        ? { url: videoMap ? (videoStill as string) : (coarsestTileUrl ?? scene.imageUrl), left: backdrop.left, top: backdrop.top, width: backdrop.width, height: backdrop.height }
        : null,
    [scene.imageUrl, coarsestTileUrl, imageFailed, videoMap, videoStill, backdrop.left, backdrop.top, backdrop.width, backdrop.height],
  );
  useEffect(() => {
    setTileSet(null);
    if (!scene.imageUrl || videoMap) return;
    return watchTiles(scene.imageUrl, (set) => {
      setTileSet(set);
      if (set.width > 0) setNatural({ width: set.width, height: set.height });
    });
  }, [scene.imageUrl, videoMap]);
  const {
    entryFor, whisperTarget, actOn, openTokenRecord, reachSquares, openPin,
  } = useMapLinks({
    gm, me, tokens, records, targeted, actions, scene, setHint,
  });
  const navigation = useMapNavigation({
    scene, sceneIn, viewport, gm, gmSeat, size, tokens, mine, camera, setCamera, setCameraRaw, onManualCamera, cameraRef, setVpSize,
    elevateRef, sizeRef, setPinScale, turnRef, actions, map, drag, panning, viewPull, frame, setFound,
    selected, setSelected, setHint,
  });
  // The tokens an action on this one also reaches: every picked token when it is one of them, else it alone.
  const groupOf = (token: MapToken) => (picked.length > 1 && picked.includes(token.id) ? tokens.filter((item) => picked.includes(item.id)) : [token]);
  useMapKeyboard({
    viewport, setCtrlHeld, tokens, selected, setSelected, setPicked, setMenu, templateAskRef,
    onTemplateDoneRef, setAim, actions, gm, mine, pointerOver, map, picked, pointerWorld, setCamera, canMove,
    size, sizeY, groupOf, gmSeat, editor, setTool,
  });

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
    const target = event.target as HTMLElement | null;
    if (target && (target.closest("input, textarea, select") || target.isContentEditable)) return;
    if (!viewport.current?.offsetParent) return;
    if (hasOpenDialogOrMenuPopover()) return;
    const doc = viewport.current.ownerDocument ?? document;
    const activeWin = (doc.activeElement as HTMLElement | null)?.closest(".window");
    const activeKind = activeWin?.getAttribute("data-window");
    if (activeWin && activeKind !== "map" && activeKind !== "imageprep" && !pointerOver.current) return;
    if (event.key === "Escape") {
      setPending([]);
      setHover(null);
      editor.wallTraceRef.current = null;
      editor.setWallTracePreview(null);
    } else if (event.key === "Enter") finishShape();
    else if ((event.key === "Delete" || event.key === "Backspace") && editTab === "text" && selectedLabel && actions.label) {
      actions.label("remove", { id: selectedLabel });
      setSelectedLabel(null);
    } else if ((event.key === "Delete" || event.key === "Backspace") && editTab === "walls" && selectedWalls.length && actions.wall) {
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
    const onBlur = () => {
      editor.wallTraceRef.current = null;
      editor.setWallTracePreview(null);
      lightDrag.current = null;
      paintStroke.current = null;
      setStroke(null);
    };
    const view = viewport.current?.ownerDocument.defaultView ?? window;
    view.addEventListener("keydown", onKey);
    view.addEventListener("blur", onBlur);
    return () => {
      view.removeEventListener("keydown", onKey);
      view.removeEventListener("blur", onBlur);
    };
  }, [gm, editorOpen]);
  useEffect(() => {
    setPending([]);
    setHover(null);
    editor.wallTraceRef.current = null;
    editor.setWallTracePreview(null);
  }, [editTool, editorOpen]);
  // Another scene: nothing half-made or chosen on the last one carries over
  // (a wall chain's points, chosen walls, tokens, lights, text, effects, images).
  useEffect(() => {
    setPending([]);
    setHover(null);
    editor.wallTraceRef.current = null;
    editor.setWallTracePreview(null);
    lightDrag.current = null;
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

  const targeting = useMapTargeting({
    drag, dragTo, scene, dragging, viewport, setDrag, gm, selected, tokens, size, sizeY, templateAsk, setAim,
    onTemplateDoneRef, aim, tplDrag, tplShape, myColor, tokenAt, actions, entryFor,
  });

  // What a press on the map does now, shown by the pointer: the hand pans; a
  // crosshair draws, pings, aims an area or draws walls; the arrow picks.
  const editing = gm && editorOpen && editTool;
  const pointerMode = editing ? (editTool === "select" ? "select" : "place") : tool === "pan" ? "pan" : tool === "erase" ? "erase" : "place";
  return {
    table: {
      sceneIn, gm, map, records, pings, floats, bubbles, notice, actions, targeted, targeters, targetLinks, templateAsk,
      onTemplateDone, fxMode, tokenLook, me, gmSeat, imageTools, readAloud, onReadAloudDone, calendar, combatVfx,
      combatVfxOptions, modulePlaytest, scene,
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
    navigation: { ...navigation, lineAt },
    art: {
      openPin, worldAt, viewCenter, diagonal, distanceLabel,
    },
    selection,
    commands: {
      paintFxArea, finishShape,
    },
    play: {
      measurePoints, placeable, dragging, dragTo, tokenAt, groupOf, entryFor, ...targeting, pointerMode,
    },
  };
}

export type MapModel = ReturnType<typeof useMapModel>;
