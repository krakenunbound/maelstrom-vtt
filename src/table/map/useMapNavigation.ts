import { cssRect, cssX, cssY } from "../../ui/pageZoom";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { altHeld } from "../../dice/diceStore";
import { type SceneFrame, sceneFrame } from "../../foundry/geometry";
import type { TableMap, ViewPull, MapToken } from "../../session/useSession";
import { reducedMotion } from "../../ui/accessibility";
import type { MapActions, MapScene, Camera, Point, Drag } from "./mapTypes";
import { views, focusWanted, focusListeners, PLAYER_SQUARE_PX, fitCamera, clampScale, pullsSeen } from "./camera";

type MapNavigationInput = {
  scene: MapScene;
  sceneIn: MapScene;
  viewport: React.RefObject<HTMLDivElement | null>;
  gm: boolean;
  gmSeat: boolean;
  size: number;
  tokens: MapToken[];
  mine: MapToken[];
  camera: Camera;
  setCamera: React.Dispatch<React.SetStateAction<Camera>>;
  setCameraRaw: React.Dispatch<React.SetStateAction<Camera>>;
  onManualCamera: React.RefObject<() => void>;
  cameraRef: React.RefObject<Camera>;
  setVpSize: React.Dispatch<React.SetStateAction<{ w: number; h: number; }>>;
  elevateRef: React.RefObject<(tokenId: string, direction: number) => boolean>;
  sizeRef: React.RefObject<(tokenId: string, direction: number) => boolean>;
  setPinScale: React.Dispatch<React.SetStateAction<number>>;
  turnRef: React.RefObject<(tokenId: string, direction: number, fine: boolean) => boolean>;
  actions: MapActions;
  map: TableMap;
  drag: Drag | null;
  panning: boolean;
  viewPull: ViewPull | null;
  frame: SceneFrame;
  setFound: React.Dispatch<React.SetStateAction<{ id: string; at: number; } | null>>;
  selected: string | null;
  setSelected: React.Dispatch<React.SetStateAction<string | null>>;
  setHint: React.Dispatch<React.SetStateAction<string>>;
};

export function useMapNavigation({
  scene, sceneIn, viewport, gm, gmSeat, size, tokens, mine, camera, setCamera, setCameraRaw, onManualCamera, cameraRef, setVpSize,
  elevateRef, sizeRef, setPinScale, turnRef, actions, map, drag, panning, viewPull, frame, setFound,
  selected, setSelected, setHint,
}: MapNavigationInput) {
  const framedFor = useRef(views.get(sceneIn.id)?.framed ?? "");
  const sceneIdRef = useRef(scene.id);
  sceneIdRef.current = scene.id;
  // Any manual camera move (wheel, drag pan, nav pad, pinch, keyboard, token focus) locks out auto-refit
  // until the scene changes or the user clicks Fit again.
  onManualCamera.current = () => {
    framedFor.current = `${sceneIdRef.current}|moved`;
  };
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
        setCameraRaw(centeredOn(rect, point, Math.max(whole, Math.min(1.5, Math.min(rect.width, rect.height) / span))));
        return;
      }
      const own = mine[0];
      const key = `${scene.id}|${own ? "token" : "fit"}`;
      // Auto-fitted and not manually moved since: keep fitting and centring cleanly whenever the window opens or resizes.
      if (framedFor.current === `${scene.id}|fit` && (gm || !own)) {
        const refit = fitCamera(rect.width, rect.height, sceneFrame(scene), scene.width, scene.height);
        setCameraRaw((cur) => (Math.abs(cur.scale - refit.scale) < 1e-5 && Math.abs(cur.x - refit.x) < 0.5 && Math.abs(cur.y - refit.y) < 0.5 ? cur : refit));
        return;
      }
      if (framedFor.current === key || (framedFor.current.startsWith(`${scene.id}|`) && !own)) return;
      framedFor.current = key;
      if (!gm && own) setCameraRaw(centeredOn(rect, own, PLAYER_SQUARE_PX / size));
      else {
        const first = fitCamera(rect.width, rect.height, sceneFrame(scene), scene.width, scene.height);
        setCameraRaw(first);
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
    framedFor.current = `${scene.id}|fit`;
    setCameraRaw(fitCamera(rect.width, rect.height, frame, scene.width, scene.height));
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

  return {
    centeredOn, zoomAboutCenter, canPull, pullHere, pullWaiting, setPullWaiting, glideTo, panBy, fit, lookAt,
    findMine,
  };
}
