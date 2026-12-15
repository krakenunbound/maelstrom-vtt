import { askConfirm } from "../../ui/Ask";
import { useState } from "react";
import type { EditWall, WallKind } from "../../session/useSession";
import { DOOR_KINDS, WINDOW_KINDS } from "../../../shared/map/doors.mjs";
import { GM } from "../../ui/gmTitle";
import type { MapEditorProps } from "./editorTypes";
import { editorToolButton } from "./toolButton";

// FG's line-of-sight types, with FG's tooltips.
export const WALL_KIND_INFO: { kind: WallKind; label: string; icon: string; tip: string; color: string }[] = [
  { kind: "wall", label: "Wall", icon: "▮", tip: "Wall: blocks vision and movement.", color: "#FFFFBB" },
  { kind: "terrain", label: "Terrain", icon: "♣", tip: "Terrain: tokens can see into, but not out of or through, terrain.", color: "#81B90C" },
  { kind: "door", label: "Door", icon: "🚪", tip: "Door: blocks vision and movement until opened. Players open and close the doors they can see.", color: "#6666EE" },
  { kind: "secret", label: "Secret door", icon: "⊘", get tip() { return GM("Secret door: a door players never see until the GM opens it."); }, color: "#A612D4" },
  { kind: "toggle", label: "Toggleable wall", icon: "⇄", get tip() { return GM("Toggleable wall: blocks vision and movement; the GM switches it on and off."); }, color: "#E7C07A" },
  { kind: "window", label: "Window", icon: "▦", get tip() { return GM("Window: blocks movement, lets sight through. The GM or players can open it, and the GM can lock it (windows, portcullis)."); }, color: "#C7D8FF" },
  { kind: "illusion", label: "Illusionary wall", icon: "◌", tip: "Illusionary wall: blocks vision only (curtains, magical illusions).", color: "#CA81FF" },
  { kind: "invisible", label: "Invisible wall", icon: "┆", tip: "Invisible wall: blocks movement only.", color: "#77E7E8" },
  { kind: "ethereal", label: "Ethereal wall", icon: "≈", tip: "Ethereal wall: blocks vision, not movement.", color: "#CA81FF" },
  { kind: "shadow", label: "Shadow caster", icon: "◐", tip: "Shadow caster: blocks light only; ignored by tokens.", color: "#888888" },
];
export const kindColor = (kind: string) => WALL_KIND_INFO.find((item) => item.kind === kind)?.color ?? "#FFFFBB";

const SENSES = [
  [0, "None"],
  [10, "Limited"],
  [20, "Normal"],
  [30, "Proximity"],
  [40, "Distance"],
] as const;

// Keep the wall preferences when the user switches editor tabs.
export function useWallOptions() {
  const [advanced, setAdvanced] = useState(false);
  const [nudgeStep, setNudgeStep] = useState<1 | 5 | 10>(5);
  const [shiftExtras, setShiftExtras] = useState(true);
  return { advanced, setAdvanced, nudgeStep, setNudgeStep, shiftExtras, setShiftExtras };
}

export function WallTab(props: MapEditorProps & { options: ReturnType<typeof useWallOptions> }) {
  const { map, tool, setTool, kind, setKind, selected, setSelected, actions } = props;
  const toolButton = editorToolButton(props);
  const { advanced, setAdvanced, nudgeStep, setNudgeStep, shiftExtras, setShiftExtras } = props.options;
  const walls = map.walls ?? [];
  const chosen = walls.filter((wall) => selected.includes(wall.id));
  const one = chosen[0] ?? null;
  const changeWalls = (patch: Partial<EditWall> & { kind?: WallKind }) => chosen.length && actions.wall("update", { ids: chosen.map((wall) => wall.id), patch });
  const nudgeWallsOrOverlay = (dx: number, dy: number) => {
    if (chosen.length > 0) {
      actions.wall("move", { ids: chosen.map((wall) => wall.id), dx, dy });
    } else {
      actions.wall("shift-overlay", { dx, dy, walls: true, lights: shiftExtras, regions: shiftExtras, labels: shiftExtras });
    }
  };
  return (
    <>
      <div className="me-tools">
        <button
          type="button"
          className={tool === "select" ? "me-tool me-tool-label on" : "me-tool me-tool-label"}
          aria-pressed={tool === "select"}
          title="Select & move walls: click a wall, drag a box to select many, or click Select all; drag or press Arrow keys to move"
          aria-label="Select walls (click, drag box, Shift adds); Delete removes them"
          data-edit-tool="select"
          onClick={() => setTool(tool === "select" ? null : "select")}
        >
          ⬚ Select
        </button>
        <button
          type="button"
          className="me-tool me-tool-label"
          data-action="wall-select-all"
          disabled={walls.length === 0}
          title="Select every wall and door on this map so you can drag or nudge them together (Ctrl+A)"
          onClick={() => {
            setTool("select");
            setSelected(walls.map((wall) => wall.id));
          }}
        >
          All
        </button>
        {chosen.length > 0 ? (
          <button
            type="button"
            className="me-tool me-tool-label"
            data-action="wall-select-none"
            title="Clear wall selection (Esc)"
            onClick={() => setSelected([])}
          >
            None
          </button>
        ) : null}
        {toolButton("line", "╱", "Draw walls: click point to point (double-click or Enter ends, Esc cancels), or hold Alt + drag to freehand-trace rough shapes")}
        {toolButton("rect", "▭", "Draw a rectangle of walls: click or drag two corners")}
        {toolButton("poly", "⬠", "Draw a closed shape: click its corners (double-click to close), or hold Alt + drag to freehand-trace")}
        <span className="me-spacer" />
        <button type="button" className="me-tool" title="Undo the last wall or overlay edit" aria-label="Undo" data-action="map-undo" onClick={actions.mapUndo}>
          ↶
        </button>
      </div>
      <div className="me-box">
        <div className="me-kinds" role="radiogroup" aria-label="Wall type">
          {WALL_KIND_INFO.map((item) => (
            <button
              key={item.kind}
              type="button"
              role="radio"
              aria-checked={kind === item.kind}
              className={kind === item.kind ? "me-kind on" : "me-kind"}
              title={item.tip}
              aria-label={item.label}
              data-wall-kind={item.kind}
              style={{ borderColor: item.color }}
              onClick={() => {
                setKind(item.kind);
                if (chosen.length) changeWalls({ kind: item.kind });
              }}
            >
              {item.icon}
            </button>
          ))}
        </div>
        <p className="me-caption">{WALL_KIND_INFO.find((item) => item.kind === kind)?.tip}</p>
        <div className="me-row">
          <label>
            <input type="checkbox" checked={props.snap} onChange={(event) => props.setSnap(event.target.checked)} /> Grid snap
          </label>
          <label>
            <input type="checkbox" checked={props.pointSnap} onChange={(event) => props.setPointSnap(event.target.checked)} /> Point snap
          </label>
        </div>
        <p className="me-caption">Hold <strong>Alt + drag</strong> anywhere on the map to freehand-trace rough walls (release near start to close).</p>
        {walls.length > 0 || (map.sceneLights?.length ?? 0) > 0 || (map.regions?.length ?? 0) > 0 || (map.labels?.length ?? 0) > 0 ? (
          <div className="me-align-box" data-wall-align>
            <div className="me-align-head">
              <b>{chosen.length ? `Nudge ${chosen.length === 1 ? "1 wall" : `${chosen.length} selected walls`}` : "Align / Shift LOS"}</b>
              <span className="me-step-group" role="group" aria-label="Nudge step in pixels">
                {([1, 5, 10] as const).map((px) => (
                  <button key={px} type="button" className={nudgeStep === px ? "me-step on" : "me-step"} data-align-step={px} onClick={() => setNudgeStep(px)}>
                    {px}px
                  </button>
                ))}
              </span>
            </div>
            <div className="me-row me-nudge-pad">
              <div className="me-nudge-cross" role="group" aria-label={chosen.length ? "Nudge selected walls" : "Shift map LOS and overlays"}>
                {(
                  [
                    ["up", "▲", 0, -1, "Move up"],
                    ["left", "◀", -1, 0, "Move left"],
                    ["right", "▶", 1, 0, "Move right"],
                    ["down", "▼", 0, 1, "Move down"],
                  ] as const
                ).map(([where, glyph, ux, uy, label]) => (
                  <button
                    key={where}
                    type="button"
                    className={`me-nudge-${where}`}
                    title={`${label} by ${nudgeStep} px (Shift: ${nudgeStep === 1 ? 10 : nudgeStep * 4} px)`}
                    aria-label={label}
                    data-wall-nudge={where}
                    onClick={(event) => {
                      const mult = event.shiftKey ? (nudgeStep === 1 ? 10 : nudgeStep * 4) : nudgeStep;
                      nudgeWallsOrOverlay(ux * mult, uy * mult);
                    }}
                  >
                    {glyph}
                  </button>
                ))}
              </div>
              <div className="me-align-opts">
                {chosen.length === 0 ? (
                  <label title="Also move lights, trap/terrain regions, and map pins together with walls and doors">
                    <input type="checkbox" checked={shiftExtras} data-shift-extras onChange={(event) => setShiftExtras(event.target.checked)} /> Lights, regions &amp; pins
                  </label>
                ) : (
                  <span className="hint">Drag any selected wall on the map, or press Arrow keys.</span>
                )}
                <span className="hint">{chosen.length === 0 ? "Shifts all walls & doors together. Undo reverts." : "Shift+Arrow moves 10 px."}</span>
              </div>
            </div>
          </div>
        ) : null}
        {chosen.length ? (
          <div className="me-selection" data-selected-walls={chosen.length}>
            <p>
              <b>{chosen.length === 1 ? "1 wall" : `${chosen.length} walls`} selected</b>
            </p>
            <div className="me-row">
              <button type="button" data-action="wall-delete" onClick={() => {
                actions.wall("remove", { ids: chosen.map((wall) => wall.id) });
                setSelected([]);
              }}>
                Delete
              </button>
              <button type="button" data-action="wall-toggle" onClick={() => changeWalls({ hidden: !one?.hidden })} title="A toggled-off wall blocks nothing">
                {one?.hidden ? "Turn on" : "Turn off"}
              </button>
              <button type="button" onClick={() => changeWalls({ dir: ((Number(one?.dir) || 0) + 1) % 3 })} title="One way: both sides, left only, right only">
                Direction: {["both", "left", "right"][Number(one?.dir) || 0]}
              </button>
              {chosen.length === 1 && one ? (
                <button
                  type="button"
                  data-action="wall-split"
                  title="Split this wall in half at its midpoint (razor)"
                  onClick={() => {
                    actions.wall("split", { id: one.id, x: Math.round((one.x1 + one.x2) / 2), y: Math.round((one.y1 + one.y2) / 2) });
                    setSelected([]);
                  }}
                >
                  Split
                </button>
              ) : null}
              {chosen.every((wall) => wall.door > 0 || wall.kind === "window") && actions.setDoor ? (
                (() => {
                  const locked = chosen.every((wall) => (map.doors.find((item) => item.id === wall.id)?.state ?? 0) === 2);
                  return (
                    <button
                      type="button"
                      data-action="wall-lock"
                      title={locked ? "Unlock the selected door or window" : "Lock the selected door or window so players cannot open it"}
                      onClick={() => {
                        const doors = new Map(chosen.map((wall) => [wall.group ?? /^(fg-.+)-\d+$/.exec(wall.id)?.[1] ?? wall.id, wall.id]));
                        for (const id of doors.values()) actions.setDoor?.(id, locked ? 0 : 2);
                      }}
                    >
                      {locked ? "Unlock" : "Lock"}
                    </button>
                  );
                })()
              ) : null}
            </div>
            {chosen.every((wall) => wall.door > 0) || chosen.every((wall) => wall.kind === "window") ? (
              // What the door/window is made of: the sound it makes opening and closing, and its words in chat.
              (() => {
                const isWindow = chosen.every((wall) => wall.kind === "window");
                const list = isWindow ? WINDOW_KINDS : DOOR_KINDS;
                return (
                  <label className="me-row" title={isWindow ? "Window style: the sound it makes for everyone when opened or closed, and what chat calls it" : "What the door is made of: the sound it makes for everyone when opened or closed, and what chat calls it"}>
                    {isWindow ? "Window style" : "Door kind"}
                    <select
                      value={chosen.every((wall) => (wall.doorKind ?? "") === (one?.doorKind ?? "")) ? one?.doorKind ?? "" : "mixed"}
                      onChange={(event) => {
                        // Every chosen door/window, once each (the host sets all its sides; FG's sides are "fg-<door>-<n>").
                        const doors = new Map(chosen.map((wall) => [wall.group ?? /^(fg-.+)-\d+$/.exec(wall.id)?.[1] ?? wall.id, wall.id]));
                        for (const id of doors.values()) actions.setDoorKind(id, event.target.value);
                      }}
                      aria-label={isWindow ? "Window style" : "Door kind"}
                      data-door-kind={one?.doorKind ?? ""}
                    >
                      {chosen.some((wall) => (wall.doorKind ?? "") !== (one?.doorKind ?? "")) ? <option value="mixed" disabled>Mixed</option> : null}
                      <option value="">{isWindow ? "Plain window" : "Plain door"}</option>
                      {list.map((item) => (
                        <option key={item.kind} value={item.kind}>
                          {item.label}
                        </option>
                      ))}
                    </select>
                  </label>
                );
              })()
            ) : null}
            <button type="button" className="me-advanced" aria-expanded={advanced} onClick={() => setAdvanced(!advanced)}>
              {advanced ? "▾" : "›"} Advanced
            </button>
            {advanced && one ? (
              <div className="me-grid2">
                {(["sight", "light", "sound"] as const).map((sense) => (
                  <label key={sense}>
                    {sense[0].toUpperCase() + sense.slice(1)}
                    <select value={one[sense]} onChange={(event) => changeWalls({ [sense]: Number(event.target.value) })} aria-label={`Wall ${sense}`}>
                      {SENSES.map(([value, label]) => (
                        <option key={value} value={value}>
                          {label}
                        </option>
                      ))}
                    </select>
                  </label>
                ))}
                <label>
                  Move
                  <select value={one.move} onChange={(event) => changeWalls({ move: Number(event.target.value) })} aria-label="Wall movement">
                    <option value={0}>None</option>
                    <option value={20}>Normal</option>
                  </select>
                </label>
                <label>
                  Threshold (ft)
                  <input type="number" min={0} value={one.threshold ?? ""} onChange={(event) => changeWalls({ threshold: Number(event.target.value) || null })} aria-label="Wall threshold" />
                </label>
              </div>
            ) : null}
          </div>
        ) : null}
      </div>
      <div className="me-foot">
        <span className="hint">{walls.length} walls</span>
        <button type="button" data-action="close-doors" onClick={() => actions.wall("close-doors")} title="Close every door and window (locks stay)">
          Close all doors
        </button>
        <button
          type="button"
          data-action="clear-walls"
          onClick={() => {
            void askConfirm("Clear every wall on this scene? (Undo brings them back.)", { ok: "Clear walls", danger: true }).then((ok) => { if (ok) void actions.wall("clear"); });
          }}
        >
          Clear walls
        </button>
      </div>
      {props.summary}
    </>
  );
}
