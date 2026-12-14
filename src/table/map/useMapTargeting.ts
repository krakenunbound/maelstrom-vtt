import { useEffect, useState } from "react";
import { gridKind, gridOrigin, snapCenter } from "../../../shared/map/geometry.mjs";
import type { TemplateAsk, MapTemplate, MapToken } from "../../session/useSession";
import { place as placeArea } from "../../../shared/actions/areas.mjs";
import { useRulerKeys } from "../Ruler";
import type { MapActions, MapScene, Point, Drag } from "./mapTypes";
import type { useMapLinks } from "./useMapLinks";

type MapTargetingInput = {
  drag: Drag | null;
  dragTo: Point | null;
  scene: MapScene;
  dragging: MapToken | null | undefined;
  viewport: React.RefObject<HTMLDivElement | null>;
  setDrag: React.Dispatch<React.SetStateAction<Drag | null>>;
  gm: boolean;
  selected: string | null;
  tokens: MapToken[];
  size: number;
  sizeY: number;
  templateAsk: TemplateAsk | null;
  setAim: React.Dispatch<React.SetStateAction<Point | null>>;
  onTemplateDoneRef: React.RefObject<() => void>;
  aim: Point | null;
  tplDrag: { pointerId: number; start: Point; at: Point; } | null;
  tplShape: "circle" | "square" | "line" | "cone";
  myColor: string;
  tokenAt: (at: Point | null) => MapToken | null;
  actions: MapActions;
  entryFor: ReturnType<typeof useMapLinks>["entryFor"];
};

export function useMapTargeting({
  drag, dragTo, scene, dragging, viewport, setDrag, gm, selected, tokens, size, sizeY, templateAsk, setAim,
  onTemplateDoneRef, aim, tplDrag, tplShape, myColor, tokenAt, actions, entryFor,
}: MapTargetingInput) {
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
  // A template dragged out by hand: origin snaps to half-grid intersections/centers when grid is active;
  // radius/length snaps to 5-foot steps.
  const draggedShape = (() => {
    if (!tplDrag) return null;
    const snapAxis = (v: number, origin: number, step: number) => (gridInfo.gridless || step <= 0 ? Math.round(v) : Math.round(origin + Math.round((v - origin) / (step / 2)) * (step / 2)));
    const ox = snapAxis(tplDrag.start.x, gridInfo.originX, size);
    const oy = snapAxis(tplDrag.start.y, gridInfo.originY, sizeY);
    const feet = (px: number) => Math.max(gridInfo.feetPerSquare, Math.round(px / size) * gridInfo.feetPerSquare);
    const dx = tplDrag.at.x - ox;
    const dy = tplDrag.at.y - oy;
    const reach = tplShape === "square" ? Math.max(Math.abs(dx), Math.abs(dy)) * 2 : Math.hypot(dx, dy);
    return { shape: tplShape, x: ox, y: oy, size: feet(reach), width: 5, angle: Math.round((Math.atan2(dy, dx) * 180) / Math.PI), color: myColor, label: "" };
  })();
  // A ruler from one token to another: how much higher the second stands.
  const riseOf = (points: number[]) => {
    const from = tokenAt({ x: points[0], y: points[1] });
    const to = tokenAt({ x: points[points.length - 2], y: points[points.length - 1] });
    return from && to && from !== to ? (to.elevation ?? 0) - (from.elevation ?? 0) : 0;
  };

  return {
    ghost, dragPath, targeterId, gridInfo, askedShape, draggedShape, riseOf,
  };
}
