import { cssRect, cssX, cssY } from "../../ui/pageZoom";
import { LIGHT_PRESETS } from "../../../shared/map/geometry.mjs";
import type { MapDoor } from "../../session/useSession";
import type { MapModel } from "./useMapModel";
import { capture } from "./mapTools";

// FG's doors: a door is one shape (its sides arrive as wall lines named
// fg-<door>-<n>, or share a group), drawn and clicked as one. A shape that
// closes on itself is a polygon; a single door line stays a line.
type DoorShape = { id: string; group: string; points: number[]; closed: boolean; cx: number; cy: number; state: number; secret: boolean; found: boolean; kind: string };
function doorShapes(doors: MapDoor[]): DoorShape[] {
  const groups = new Map<string, MapDoor[]>();
  for (const door of doors) {
    const key = door.group ?? door.id;
    groups.set(key, [...(groups.get(key) ?? []), door]);
  }
  return [...groups].map(([group, sides]) => {
    const order = (door: MapDoor) => Number(/-(\d+)$/.exec(door.id)?.[1] ?? 0);
    const list = [...sides].sort((a, b) => order(a) - order(b));
    const points = [list[0].x1, list[0].y1, ...list.flatMap((side) => [side.x2, side.y2])];
    const closed = list.length >= 3 && Math.hypot(points[0] - points[points.length - 2], points[1] - points[points.length - 1]) < 1;
    const xs = points.filter((_, index) => index % 2 === 0);
    const ys = points.filter((_, index) => index % 2 === 1);
    return {
      id: list[0].id,
      group,
      points: closed ? points.slice(0, -2) : points,
      closed,
      cx: (Math.min(...xs) + Math.max(...xs)) / 2,
      cy: (Math.min(...ys) + Math.max(...ys)) / 2,
      state: list[0].state,
      secret: Boolean(list[0].secret),
      found: Boolean(list[0].found),
      kind: list[0].kind ?? "",
    };
  });
}

export function MapDoorsAndLights({ model }: { model: MapModel }) {
  const { gm, map, actions, gmSeat, scene } = model.table;
  const { editorOpen, editTab, editTool, selectedLight, setSelectedLight } = model.editor;
  const { viewport } = model.gestures;
  const { camera, linesShown } = model.viewport;
  const { setLightMenu, setDoorMenu, lightDrag } = model.panels;
  const { frame, size } = model.grid;
  const { units, hasPlayerSight } = model.layers;
  const { picking } = model.selection;
  return (
    <>
      {/* GM light bulbs: in play mode, a one-click lightbulb turns any placed torch/sconce on or off; in Map Editor -> Lights, drag to move or click to edit. */}
      {gm && map.sceneLights.length > 0
        ? map.sceneLights.map((light, index) => {
            const editingLights = editorOpen && editTab === "lights";
            const per = size / (scene.grid.distance > 0 ? scene.grid.distance : 5);
            const label = light.name || (light.preset ? LIGHT_PRESETS[light.preset as keyof typeof LIGHT_PRESETS]?.name : "") || "Light";
            const selectedNow = editingLights && light.id === selectedLight;
            return (
              <div
                key={light.id}
                className={["light-handle", light.on ? "on" : "off", editingLights ? "editing" : "play-bulb", selectedNow ? "selected" : "", picking ? "picking" : ""].filter(Boolean).join(" ")}
                data-light={light.id}
                title={
                  editingLights
                    ? `${index + 1}. ${label}: bright ${light.bright} ${units}, dim ${light.dim} ${units}${light.on ? "" : " (off)"}${light.hidden ? " (hidden)" : ""}. Drag to move, click to edit, right-click for menu.`
                    : `${index + 1}. ${label} (${light.on ? "Lit" : "Off"}) — Click to turn ${light.on ? "off" : "on"}, right-click to edit.`
                }
                style={{
                  left: light.x,
                  top: light.y,
                  width: (editingLights ? 22 : 20) / camera.scale,
                  height: (editingLights ? 22 : 20) / camera.scale,
                  ["--reach" as string]: `${light.dim * per * 2}px`,
                  ["--bulb-color" as string]: light.color,
                }}
                onPointerDown={(event) => {
                  if (event.button !== 0) return;
                  if (gm && editorOpen && editTool && !editingLights) return;
                  event.stopPropagation();
                  if (editingLights) {
                    setSelectedLight(light.id);
                    if (viewport.current) capture(viewport.current, event.pointerId);
                    lightDrag.current = { pointerId: event.pointerId, id: light.id };
                  } else {
                    actions.updateLight(light.id, { on: !light.on });
                  }
                }}
                onContextMenu={(event) => {
                  event.preventDefault();
                  event.stopPropagation();
                  const rect = cssRect(viewport.current);
                  if (rect) setLightMenu({ id: light.id, left: cssX(event.clientX) - rect.left, top: cssY(event.clientY) - rect.top });
                }}
              >
                <svg viewBox="0 0 20 20" aria-hidden="true">
                  <path d="M10 2.2a5.2 5.2 0 0 0-3.1 9.4c.6.5 1.1 1.2 1.1 2h4c0-.8.5-1.5 1.1-2A5.2 5.2 0 0 0 10 2.2Z" fill={light.on ? light.color : "rgba(22,26,34,0.85)"} stroke={light.on ? "#fff8dc" : "#9aa3b2"} strokeWidth="1.5" strokeLinejoin="round" />
                  <path d="M8.2 15.8h3.6M8.9 17.9h2.2" stroke={light.on ? "#fff8dc" : "#9aa3b2"} strokeWidth="1.5" strokeLinecap="round" />
                </svg>
              </div>
            );
          })
        : null}
      {/* Doors in play (FG): no lines; a door is one shape. Hovered, the whole
          shape lights up and its door shows, closed or open; a click opens or
          closes all of it. Players see the doors they can see; the GM every
          one, when the walls are not being edited (Line of Sight). */}
      {/* The GM looking as a player (the vision preview, a play test) sees and uses the doors the characters see. */}
      {(gm ? !linesShown : hasPlayerSight || !map.sight || gmSeat) ? (
        <svg className={gm ? "overlay doors" : "overlay doors seen"} width={frame.worldWidth} height={frame.worldHeight} viewBox={`0 0 ${frame.worldWidth} ${frame.worldHeight}`}>
          {doorShapes(map.doors).map((door) => {
            const open = door.state === 1;
            const locked = door.state === 2;
            // Screen-consistent door/window hover glyph (~15x25px / 20x20px on screen) so large grid cells
            // or deep zoom never supersize the icon or engulf the room in a giant hover stroke.
            const icon = 0.85 / camera.scale;
            return (
              <g
                key={door.id}
                className={["player-door", door.secret ? "secret" : "", door.found ? "found" : "", locked ? "locked" : ""].filter(Boolean).join(" ")}
                data-door={door.id}
                data-door-group={door.group}
                data-state={door.state}
                onPointerDown={(event) => {
                  if (gm && editorOpen && editTool && editTab !== "walls") return;
                  event.stopPropagation();
                }}
                onClick={(event) => {
                  if (gm && editorOpen && editTool && editTab !== "walls") return;
                  event.stopPropagation();
                  actions.setDoor(door.id);
                }}
                // The GM's right-click: the door's menu (what it is made of, its own open and close sounds; a secret door found or hidden).
                onContextMenu={gm ? (event) => {
                  event.preventDefault();
                  event.stopPropagation();
                  const rect = cssRect(viewport.current);
                  if (rect) setDoorMenu({ id: door.id, left: cssX(event.clientX) - rect.left, top: cssY(event.clientY) - rect.top });
                } : undefined}
              >
                <title>{`${locked ? (gm ? `Locked ${door.kind === "window" ? "window" : "door"}. Right-click to unlock.` : `Locked ${door.kind === "window" ? "window" : "door"}`) : open ? `Open ${door.kind === "window" ? "window" : "door"}. Click to close.` : `Closed ${door.kind === "window" ? "window" : "door"}. Click to open.`}${gm && door.secret ? (door.found ? " Found: the players see it." : " Secret: the players do not see it.") : ""}${gm ? " Right-click for lock & sounds" + (door.secret ? " or to mark it found." : ".") : ""}`}</title>
                {door.closed ? (
                  <polygon className="door-shape" points={door.points.join(" ")} strokeWidth={open ? 0 : 4 / camera.scale} />
                ) : (
                  <polyline className="door-shape line" points={door.points.join(" ")} strokeWidth={14 / camera.scale} />
                )}
                <g className="door-icon" data-door-icon={door.kind === "window" ? "window" : "door"} transform={`translate(${door.cx} ${door.cy}) scale(${icon})`}>
                  {door.kind === "window" ? (
                    <>
                      <rect x={-12} y={-12} width={24} height={24} rx={2} fill={locked ? "#e07a6a" : open ? "#b7e4ff" : "#dceeff"} stroke="#1b1d22" strokeWidth={1.8} />
                      <line x1={0} y1={-12} x2={0} y2={12} stroke="#1b1d22" strokeWidth={1.6} />
                      <line x1={-12} y1={0} x2={12} y2={0} stroke="#1b1d22" strokeWidth={1.6} />
                      {open ? <path d="M-12 -12 L-4 -8 L-4 8 L-12 12 Z" fill="rgba(255,255,255,0.55)" stroke="#1b1d22" strokeWidth={1.2} /> : null}
                    </>
                  ) : (
                    <>
                      <rect x={-9} y={-15} width={18} height={30} rx={1.5} fill={locked ? "#e07a6a" : "#f2f2f0"} stroke="#1b1d22" strokeWidth={1.6} />
                      {open ? <path d="M-9 -15 L3 -11 L3 13 L-9 15 Z" fill="#cfd2d8" stroke="#1b1d22" strokeWidth={1.4} /> : null}
                      <circle cx={open ? 0 : 5} cy={1} r={1.4} fill="#1b1d22" />
                    </>
                  )}
                </g>
              </g>
            );
          })}
        </svg>
      ) : null}
    </>
  );
}
