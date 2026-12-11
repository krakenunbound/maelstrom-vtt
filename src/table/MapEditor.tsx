import { askConfirm } from "../ui/Ask";
import { useEffect, useState, type ReactNode } from "react";
import type { CalendarView, DecalItem, EditWall, MapLabel, MapTile, MapVfxProp, MapVfxPropKind, SceneLightRecord, TableMap, WallKind } from "../session/useSession";
import type { SceneSettingsPatch } from "./SceneSettings";
import { LIGHT_PRESETS } from "../../shared/map/geometry.mjs";
import { clockLighting } from "../../shared/map/lighting.mjs";
import { DOOR_KINDS, WINDOW_KINDS } from "../../shared/map/doors.mjs";
import { GM } from "../ui/gmTitle";

// The GM's map editor, as FG's image layer panel: tabs across the top (FG's
// Line Of Sight, Lighting and Grid so far), a tool row for the tab and a
// rounded properties box. Every control is a table message the GM's agent
// has as a tool too (kraken_wall, kraken_light, kraken_scene_settings,
// kraken_map_undo).

export type EditTab = "walls" | "lights" | "mask" | "text" | "grid" | "paint" | "fx" | "images" | "regions";
export type EditTool = "select" | "pick" | "marquee" | "line" | "rect" | "poly" | "light" | "cell" | "text" | "number" | "free" | "ellipse" | "grid" | null;
export type RegionDraft = { kind: "trap" | "pit" | "difficult" | "teleport"; name: string; note: string; damage: string; damageType: string; saveAttr: string; saveDc: string; cost: number; to: string };

// What the Paint tab draws next.
export type PaintStyle = { color: string; width: number; alpha: number; fill: string | null; fillAlpha: number; group: string };
export const LABEL_FONTS = ["Bebas Neue", "Cinzel", "Georgia", "Signika", "Arial", "Courier New"];
// What the Text tab places next (FG's text properties).
export type LabelStyle = { text: string; font: string; size: number; color: string; outline: { width: number; color: string }; shadow: { offset: number; blur: number; color: string }; group: string; icon: string };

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

type Props = {
  map: TableMap;
  calendar?: CalendarView | null;
  tab: EditTab;
  setTab: (tab: EditTab) => void;
  tool: EditTool;
  setTool: (tool: EditTool) => void;
  kind: WallKind;
  setKind: (kind: WallKind) => void;
  snap: boolean;
  setSnap: (on: boolean) => void;
  pointSnap: boolean;
  setPointSnap: (on: boolean) => void;
  selected: string[];
  setSelected: (ids: string[]) => void;
  selectedLight: string | null;
  setSelectedLight?: (id: string | null) => void;
  focusLight?: (light: SceneLightRecord) => void;
  lightPreset: string;
  setLightPreset: (preset: string) => void;
  lightStartOff?: boolean;
  setLightStartOff?: (off: boolean) => void;
  gridScene: { size: number; sizeY?: number; type: number; color: string; alpha: number; distance: number; units: string; offsetX?: number; offsetY?: number };
  // The Grid tab's Width x Height link (square cells), which the draw tool follows too.
  gridLinked: boolean;
  setGridLinked: (linked: boolean) => void;
  paintStyle: PaintStyle;
  setPaintStyle: (style: PaintStyle) => void;
  selectedFx: string | null;
  setSelectedFx: (id: string | null) => void;
  selectedVfxProp?: string | null;
  setSelectedVfxProp?: (id: string | null) => void;
  // The FX tab's brush width (map pixels).
  fxBrush: number;
  setFxBrush: (width: number) => void;
  labelStyle: LabelStyle;
  setLabelStyle: (style: LabelStyle) => void;
  selectedLabel: string | null;
  maskMode: "reveal" | "hide";
  setMaskMode: (mode: "reveal" | "hide") => void;
  maskBrush: number;
  setMaskBrush: (width: number) => void;
  selectedTile: string | null;
  setSelectedTile: (id: string | null) => void;
  viewCenter: () => { x: number; y: number } | null;
  // The tile library: its pictures and their addresses.
  tilePictures: (refresh?: boolean) => Promise<DecalItem[]>;
  tileUrl: (id: string) => string;
  regionDraft: RegionDraft;
  setRegionDraft: (draft: RegionDraft) => void;
  actions: {
    tile: (action: string, payload?: Record<string, unknown>) => void;
    fx: (action: string, payload?: Record<string, unknown>) => void;
    clearDrawings: () => void;
    label: (action: string, payload?: Record<string, unknown>) => void;
    mapGroup: (action: string, payload?: Record<string, unknown>) => void;
    mask: (action: string, payload?: Record<string, unknown>) => void;
    wall: (action: string, payload?: Record<string, unknown>) => void;
    setDoor?: (id: string, state?: number) => void;
    setDoorKind: (id: string, kind: string) => void;
    region?: (action: string, payload?: Record<string, unknown>) => void;
    mapUndo: () => void;
    updateSettings: (patch: SceneSettingsPatch) => void;
    updateLight: (id: string, patch: Partial<SceneLightRecord>) => void;
    removeLight: (id: string) => void;
  };
  onClose: () => void;
  // The Select and Box tools (any tab): how many things are picked, letting go of them, and moving them.
  picked?: number;
  clearPicks?: () => void;
  nudgePicks?: (dx: number, dy: number) => void;
  // The scene's count of walls, doors, windows, lights, creatures and traps (shown under Walls).
  summary?: ReactNode;
};

export function MapEditor(props: Props) {
  const { map, tab, setTab, tool, setTool, kind, setKind, selected, setSelected, actions } = props;
  const [advanced, setAdvanced] = useState(false);
  const [nudgeStep, setNudgeStep] = useState<1 | 5 | 10>(5);
  const [shiftExtras, setShiftExtras] = useState(true);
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
  const light = props.selectedLight ? map.sceneLights.find((item) => item.id === props.selectedLight) ?? null : null;
  const grid = map.settings.grid;
  const setGrid = (patch: NonNullable<SceneSettingsPatch["grid"]>) => actions.updateSettings({ grid: patch });
  const toolButton = (id: EditTool, icon: string, title: string) => (
    <button key={String(id)} type="button" className={tool === id ? "me-tool on" : "me-tool"} aria-pressed={tool === id} title={title} aria-label={title} data-edit-tool={id ?? "none"} onClick={() => setTool(tool === id ? null : id)}>
      {icon}
    </button>
  );
  return (
    <aside className="map-editor" aria-label="Map editor" onPointerDown={(event) => event.stopPropagation()} onWheel={(event) => event.stopPropagation()}>
      <header className="me-head">
        <b>Map editor</b>
        <button type="button" className="me-close" aria-label="Close the map editor" onClick={props.onClose}>
          ×
        </button>
      </header>
      <nav className="me-tabs" role="tablist">
        {(
          [
            ["walls", "▦", "Line Of Sight: walls, doors, windows"],
            ["lights", "💡", "Lighting"],
            ["mask", "◑", "Mask"],
            ["grid", "#", "Grid"],
            ["text", "Tt", "Text"],
            ["paint", "🖌", "Paint"],
            ["fx", "ƒx", "FX"],
            ["images", "🖼", "Image layers: pictures placed on the map, in order"],
            ["regions", "⚠", "Regions: traps, pits, difficult terrain and teleports"],
          ] as const
        ).map(([id, icon, title]) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={tab === id}
            title={title}
            data-edit-tab={id}
            onClick={() => {
              // The Select and Box tools stay on from tab to tab; a tab's own tools do not.
              if (tab !== id && tool !== "pick" && tool !== "marquee") setTool(null);
              setTab(id);
            }}
          >
            <span aria-hidden>{icon}</span>
            <small>{{ walls: "Walls", lights: "Lights", mask: "Mask", grid: "Grid", text: "Text", paint: "Paint", fx: "FX", images: "Images", regions: "Regions" }[id]}</small>
          </button>
        ))}
      </nav>
      <PickBar {...props} />

      {tab === "walls" ? (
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
            {toolButton("line", "╱", "Draw walls: click point to point; double-click or Enter ends, Esc cancels")}
            {toolButton("rect", "▭", "Draw a rectangle of walls: click two corners")}
            {toolButton("poly", "⬠", "Draw a closed shape: click its corners, double-click to close")}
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
      ) : null}

      {tab === "lights" ? (
        <>
          <div className="me-tools">
            {toolButton("light", "✚", "Place a light: click the map (with the preset below)")}
            {toolButton("select", "⬚", "Select a light: click its handle; drag to move")}
            <span className="me-sep" />
            {toolButton("rect", "▭", "Draw an Interior / Roof shadow zone (rectangle): keeps indoors dark while sunlight pours through exterior windows & open doors")}
            {toolButton("poly", "⬠", "Draw an Interior / Roof shadow zone (polygon): click building corners, double-click or Enter to finish")}
          </div>
          {(() => {
            const clockLight = Boolean(map.settings?.clockLight);
            const clockInfo = props.calendar ? clockLighting(props.calendar.hour, props.calendar.minute) : null;
            const clockText = props.calendar && clockInfo
              ? `${String(props.calendar.hour).padStart(2, "0")}:${String(props.calendar.minute).padStart(2, "0")} · ${clockInfo.phase}`
              : null;
            return (
              <div className="me-box me-ambient" data-ambient-light>
                <div className="me-layer head me-box-head">
                  <b>AMBIENT LIGHT</b>
                  {clockLight && clockText ? <small className="hint">{clockText}</small> : <small className="hint">{Math.round(map.darkness * 100)}% dark</small>}
                </div>
                <label className="me-ambient-clock">
                  <input
                    type="checkbox"
                    checked={clockLight}
                    onChange={(event) => actions.updateSettings({ clockLight: event.target.checked })}
                  />
                  <span>
                    Sync to game clock{clockText ? ` (${clockText})` : ""}
                  </span>
                </label>
                <div className="me-ambient-presets" role="group" aria-label="Ambient light presets">
                  {(
                    [
                      ["Day", 0],
                      ["Dusk", 0.45],
                      ["Night", 0.85],
                      ["Pitch black", 1],
                    ] as const
                  ).map(([label, value]) => (
                    <button
                      key={label}
                      type="button"
                      className={!clockLight && Math.abs(map.darkness - value) < 0.05 ? "on" : ""}
                      onClick={() => actions.updateSettings({ clockLight: false, darkness: value })}
                    >
                      {label}
                    </button>
                  ))}
                </div>
                <label className="me-slider">
                  Darkness
                  <input
                    type="range"
                    min={0}
                    max={1}
                    step={0.05}
                    value={map.darkness}
                    onChange={(event) => actions.updateSettings({ clockLight: false, darkness: Number(event.target.value) })}
                    aria-label="Outdoor ambient darkness"
                  />
                  <span>{Math.round(map.darkness * 100)}%</span>
                </label>
              </div>
            );
          })()}
          <div className="me-box">
            <div className="me-layer head me-box-head">
              <b>PLACED LIGHTS</b> <small className="hint">{map.sceneLights.length}</small>
            </div>
            <div className="me-row">
              <label className="me-grow">
                Preset
                <select value={props.lightPreset} onChange={(event) => props.setLightPreset(event.target.value)} aria-label="Light preset">
                  {Object.entries(LIGHT_PRESETS).map(([key, preset]) => (
                    <option key={key} value={key}>
                      {(preset as { name: string }).name}
                    </option>
                  ))}
                </select>
              </label>
              {props.setLightStartOff ? (
                <label title="Place new lights turned off (e.g. unlit mine wall sconces you can click to light during play)">
                  <input type="checkbox" checked={Boolean(props.lightStartOff)} onChange={(event) => props.setLightStartOff?.(event.target.checked)} /> Start off
                </label>
              ) : null}
            </div>
            {map.sceneLights.length > 0 ? (
              <div className="me-light-list" aria-label="Placed lights">
                {map.sceneLights.map((item, idx) => {
                  const presetName = item.preset && LIGHT_PRESETS[item.preset as keyof typeof LIGHT_PRESETS]?.name;
                  const title = item.name || presetName || (item.animation === "sweep" ? "Lighthouse beam" : item.darkness ? "Darkness" : "Light");
                  const selectedNow = item.id === props.selectedLight;
                  const animTag = item.animation && item.animation !== "none" ? ` · ${item.animation === "sweep" ? "Sweep" : item.animation}` : "";
                  return (
                    <div key={item.id} className={selectedNow ? "me-light-row selected" : "me-light-row"} data-light-row={item.id}>
                      <button
                        type="button"
                        className={item.on ? "me-bulb on" : "me-bulb off"}
                        data-action="light-toggle"
                        aria-pressed={item.on}
                        title={item.on ? `Turn off ${title}` : `Turn on ${title}`}
                        aria-label={item.on ? `Turn off ${title}` : `Turn on ${title}`}
                        onClick={() => actions.updateLight(item.id, { on: !item.on })}
                      >
                        <svg viewBox="0 0 20 20" width="14" height="14" aria-hidden="true">
                          <path d="M10 2.5a5 5 0 0 0-3 9c.6.5 1 1.2 1 2h4c0-.8.4-1.5 1-2a5 5 0 0 0-3-9Z" fill={item.on ? "currentColor" : "none"} stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" />
                          <path d="M8.2 15.8h3.6M8.8 18h2.4" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
                        </svg>
                      </button>
                      <button
                        type="button"
                        className="me-light-pick"
                        title={`Select and center on ${idx + 1}. ${title}`}
                        onClick={() => {
                          props.setSelectedLight?.(item.id);
                          props.focusLight?.(item);
                        }}
                      >
                        <span className="me-light-swatch" style={{ background: item.on ? item.color : "#4c5360" }} />
                        <span className="me-light-info">
                          <strong>
                            {idx + 1}. {title}
                          </strong>
                          <small>
                            {item.bright}/{item.dim} ft{animTag}
                            {item.on ? "" : " · Off"}
                            {item.hidden ? " · Hidden" : ""}
                          </small>
                        </span>
                      </button>
                      <button
                        type="button"
                        className="me-light-btn"
                        data-action="light-edit"
                        title={`Edit ${title}`}
                        aria-label={`Edit ${title}`}
                        onClick={() => {
                          props.setSelectedLight?.(item.id);
                          props.focusLight?.(item);
                        }}
                      >
                        ✎
                      </button>
                      <button
                        type="button"
                        className="me-light-btn danger"
                        data-action="light-delete"
                        title={`Delete ${title}`}
                        aria-label={`Delete ${title}`}
                        onClick={() => {
                          actions.removeLight(item.id);
                          if (selectedNow) props.setSelectedLight?.(null);
                        }}
                      >
                        🗑
                      </button>
                    </div>
                  );
                })}
              </div>
            ) : (
              <p className="me-caption">Pick a preset above and click the map with ✚ to place a light, or trace an Interior / Roof shadow zone with ▭ / ⬠.</p>
            )}
            {light ? (
              <div className="me-light-editor" data-selected-light={light.id}>
                <div className="me-layer head me-box-head">
                  <b>EDIT LIGHT</b>
                  <button type="button" className={light.on ? "me-bulb-pill on" : "me-bulb-pill off"} onClick={() => actions.updateLight(light.id, { on: !light.on })}>
                    💡 {light.on ? "Lit" : "Off"}
                  </button>
                </div>
                <div className="me-grid2">
                  <label>
                    Name
                    <input value={light.name ?? ""} placeholder={light.preset ? LIGHT_PRESETS[light.preset as keyof typeof LIGHT_PRESETS]?.name ?? "Light" : "Light"} onChange={(event) => actions.updateLight(light.id, { name: event.target.value })} aria-label="Light name" />
                  </label>
                  <label>
                    Apply preset
                    <select
                      value={light.preset ?? ""}
                      onChange={(event) => {
                        const key = event.target.value as keyof typeof LIGHT_PRESETS;
                        const p = LIGHT_PRESETS[key] as { name: string; bright: number; dim: number; color: string; intensity?: number; falloff?: number; dimFalloff?: number; angle?: number; animation?: string; speed?: number } | undefined;
                        if (!p) return;
                        actions.updateLight(light.id, {
                          preset: key,
                          name: p.name,
                          bright: p.bright * 5,
                          dim: p.dim * 5,
                          color: p.color,
                          intensity: p.intensity ?? 62,
                          falloff: p.falloff ?? 60,
                          dimFalloff: p.dimFalloff ?? 65,
                          angle: p.angle ?? 360,
                          animation: p.animation ?? "none",
                          speed: p.speed ?? 0.5,
                        });
                      }}
                      aria-label="Apply light preset"
                    >
                      <option value="">Custom</option>
                      {Object.entries(LIGHT_PRESETS).map(([key, preset]) => (
                        <option key={key} value={key}>
                          {(preset as { name: string }).name}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label>
                    Bright (ft)
                    <input type="number" min={0} step={5} value={light.bright} onChange={(event) => actions.updateLight(light.id, { bright: Math.max(0, Number(event.target.value) || 0) })} aria-label="Bright radius" />
                  </label>
                  <label>
                    Dim (ft)
                    <input type="number" min={0} step={5} value={light.dim} onChange={(event) => actions.updateLight(light.id, { dim: Math.max(0, Number(event.target.value) || 0) })} aria-label="Dim radius" />
                  </label>
                  <label>
                    Colour
                    <input type="color" value={light.color.slice(0, 7)} onChange={(event) => actions.updateLight(light.id, { color: event.target.value })} aria-label="Light colour" />
                  </label>
                  <label>
                    Animation
                    <select
                      value={light.animation ?? "none"}
                      onChange={(event) => {
                        const next = event.target.value;
                        actions.updateLight(light.id, {
                          animation: next,
                          ...(next === "sweep" && (light.angle ?? 360) >= 360 ? { angle: 35 } : {}),
                        });
                      }}
                      aria-label="Light animation"
                    >
                      <option value="none">None</option>
                      <option value="flicker">Flicker (flame)</option>
                      <option value="torch">Torch</option>
                      <option value="pulse">Pulse</option>
                      <option value="flash">Flash</option>
                      <option value="strobe">Strobe</option>
                      <option value="sweep">Lighthouse sweep (rotating)</option>
                      <option value="wave">Wave</option>
                      <option value="ghost">Ghost</option>
                      <option value="twinkle">Twinkle</option>
                      <option value="chroma">Chroma</option>
                    </select>
                  </label>
                  <label>
                    Beam angle (°)
                    <input type="number" min={1} max={360} value={light.angle ?? 360} onChange={(event) => actions.updateLight(light.id, { angle: Math.min(360, Math.max(1, Number(event.target.value) || 360)) })} aria-label="Light angle" />
                  </label>
                  <label>
                    Rotation (°)
                    <input type="number" min={0} max={359} value={light.rotation ?? 0} onChange={(event) => actions.updateLight(light.id, { rotation: ((Number(event.target.value) || 0) % 360 + 360) % 360 })} aria-label="Light rotation" />
                  </label>
                </div>
                <label className="me-slider">
                  Brightness
                  <input type="range" min={0} max={100} step={5} value={light.intensity ?? 62} onChange={(event) => actions.updateLight(light.id, { intensity: Number(event.target.value) })} aria-label="Light brightness" />
                  <span>{light.intensity ?? 62}%</span>
                </label>
                <label className="me-slider">
                  Bright falloff
                  <input type="range" min={0} max={100} step={5} value={light.falloff ?? 60} onChange={(event) => actions.updateLight(light.id, { falloff: Number(event.target.value) })} aria-label="Bright falloff" />
                  <span>{light.falloff ?? 60}%</span>
                </label>
                <label className="me-slider">
                  Dim falloff
                  <input type="range" min={0} max={100} step={5} value={light.dimFalloff ?? 65} onChange={(event) => actions.updateLight(light.id, { dimFalloff: Number(event.target.value) })} aria-label="Dim falloff" />
                  <span>{light.dimFalloff ?? 65}%</span>
                </label>
                {light.animation && light.animation !== "none" ? (
                  <label className="me-slider">
                    {light.animation === "sweep" ? "Spin speed" : "Speed"}
                    <input type="range" min={0} max={1} step={0.05} value={light.speed ?? 0.5} onChange={(event) => actions.updateLight(light.id, { speed: Number(event.target.value) })} aria-label="Light speed" />
                    <span>{light.animation === "sweep" ? `${Math.round(26 - 24 * (light.speed ?? 0.35))}s` : `${Math.round((light.speed ?? 0.5) * 100)}%`}</span>
                  </label>
                ) : null}
                <div className="me-row">
                  <label>
                    <input type="checkbox" checked={light.on} onChange={(event) => actions.updateLight(light.id, { on: event.target.checked })} /> On
                  </label>
                  <label>
                    <input type="checkbox" checked={light.hidden} onChange={(event) => actions.updateLight(light.id, { hidden: event.target.checked })} /> Hidden
                  </label>
                  <label title="Inverse light: creates magical darkness">
                    <input type="checkbox" checked={Boolean(light.darkness)} onChange={(event) => actions.updateLight(light.id, { darkness: event.target.checked })} /> Darkness
                  </label>
                  <button
                    type="button"
                    className="me-spacer-btn"
                    onClick={() => {
                      actions.removeLight(light.id);
                      props.setSelectedLight?.(null);
                    }}
                  >
                    Delete
                  </button>
                </div>
              </div>
            ) : null}
          </div>
          {(() => {
            const interiors = (map.regions ?? []).filter((r) => r.kind === "interior");
            return (
              <div className="me-box me-interiors" data-interior-zones={interiors.length}>
                <div className="me-layer head me-box-head">
                  <b>INTERIOR / ROOF ZONES</b> <small className="hint">{interiors.length}</small>
                </div>
                {interiors.length === 0 ? (
                  <p className="me-caption">Trace a building's outline with ▭ or ⬠: outdoors keeps full daylight (or game-clock lighting), indoors stays dark, and exterior windows & open doors automatically cast sunbeams inside.</p>
                ) : (
                  interiors.map((zone) => (
                    <div key={zone.id} className="me-interior-item" data-interior-zone={zone.id}>
                      <div className="me-region-row">
                        <span className="me-layer-name">🏠 {zone.name}</span>
                        <button type="button" onClick={() => actions.region?.("update", { id: zone.id, patch: { on: !zone.on } })}>
                          {zone.on ? "On" : "Off"}
                        </button>
                        <button type="button" data-action="region-remove" onClick={() => actions.region?.("remove", { id: zone.id })} aria-label={`Remove ${zone.name}`}>
                          ×
                        </button>
                      </div>
                      <label className="me-slider">
                        Interior dark
                        <input type="range" min={0} max={1} step={0.05} value={zone.darkness ?? 0.92} onChange={(event) => actions.region?.("update", { id: zone.id, patch: { darkness: Number(event.target.value) } })} aria-label={`${zone.name} interior darkness`} />
                        <span>{Math.round((zone.darkness ?? 0.92) * 100)}%</span>
                      </label>
                      <div className="me-grid2">
                        <label>
                          <input type="checkbox" checked={zone.windowLight !== false} onChange={(event) => actions.region?.("update", { id: zone.id, patch: { windowLight: event.target.checked } })} /> Window sunlight
                        </label>
                        <label>
                          Reach (ft)
                          <input type="number" min={5} max={100} step={5} value={zone.windowReach ?? 20} onChange={(event) => actions.region?.("update", { id: zone.id, patch: { windowReach: Math.max(5, Math.min(100, Number(event.target.value) || 20)) } })} aria-label="Window sunlight reach" />
                        </label>
                      </div>
                    </div>
                  ))
                )}
              </div>
            );
          })()}
          <div className="me-foot">
            <span className="hint">{map.sceneLights.length} lights</span>
          </div>
        </>
      ) : null}

      {tab === "mask" ? (
        <>
          <div className="me-tools">
            {toolButton("rect", "▭", "Mask a rectangle: click two corners")}
            {toolButton("poly", "⬠", "Mask a shape: click its corners, double-click to close")}
            {toolButton("cell", "▦", "Mask whole squares: click a square")}
            {toolButton("free", "✎", "Mask with a brush: drag to paint")}
            <span className="me-spacer" />
            <button type="button" className="me-tool" title="Undo" aria-label="Undo" onClick={actions.mapUndo}>
              ↶
            </button>
          </div>
          <div className="me-box">
            <div className="me-row" role="radiogroup" aria-label="Mask mode">
              <label>
                <input type="radio" checked={props.maskMode === "reveal"} onChange={() => props.setMaskMode("reveal")} data-mask-mode="reveal" /> Reveal
              </label>
              <label>
                <input type="radio" checked={props.maskMode === "hide"} onChange={() => props.setMaskMode("hide")} data-mask-mode="hide" /> Hide again
              </label>
            </div>
            <label className="me-slider">
              Brush
              <input type="range" min={10} max={600} step={10} value={props.maskBrush} onChange={(event) => props.setMaskBrush(Number(event.target.value))} aria-label="Mask brush width" />
              <span>{props.maskBrush}px</span>
            </label>
            <p className="me-caption">With the global mask on, players see black but where you reveal; what lies under the mask (tokens, doors) is not sent to them. Later shapes win over earlier ones.</p>
            <div className="me-row">
              <button type="button" data-action="mask-on" onClick={() => actions.mask("on")} disabled={Boolean(map.mask?.on)}>
                Add Global Mask
              </button>
              <button type="button" data-action="mask-off" onClick={() => actions.mask("off")} disabled={!map.mask?.on}>
                Remove Global Mask
              </button>
            </div>
          </div>
          <div className="me-foot">
            <span className="hint">
              {map.mask?.on ? "Mask on" : "Mask off"} · {map.mask?.shapes.length ?? 0} shapes
            </span>
            <button type="button" data-action="mask-clear" onClick={() => actions.mask("clear")}>
              Clear shapes
            </button>
          </div>
        </>
      ) : null}

      {tab === "text" ? (
        <TextTab {...props} />
      ) : null}
      {tab === "paint" ? <PaintTab {...props} /> : null}
      {tab === "fx" ? <FxTab {...props} /> : null}
      {tab === "images" ? <ImagesTab {...props} /> : null}

      {tab === "grid" ? (
        <>
          <div className="me-tools">
            {toolButton("grid", "⌖", "Draw the grid: drag from one corner of a square in the picture to the opposite corner")}
            <button
              type="button"
              className={grid.show ? "me-tool on" : "me-tool"}
              aria-pressed={grid.show}
              aria-label={grid.show ? "Hide the grid" : "Show the grid"}
              title={grid.show ? "Shown: click to hide the grid (it still snaps and measures)" : "Hidden: click to show the grid"}
              data-grid-show
              onClick={() => setGrid({ show: !grid.show })}
            >
              {grid.show ? "👁" : "◌"}
            </button>
            <span className="me-spacer" />
            <button type="button" className="me-tool" onClick={() => setGrid({ size: null, sizeY: null, offsetX: null, offsetY: null, type: null, distance: null, units: null, color: null, alpha: null })} title="Back to the map's own grid" aria-label="Back to the map's own grid" data-grid-reset>
              ↺
            </button>
          </div>
          <div className="me-box me-grid-tab">
            <p className="me-caption">{tool === "grid" ? "Drag from one corner of a square in the picture to the opposite corner. Zoom in first for an exact fit." : "⌖ draws the grid over the squares in the picture."}</p>
            <label className="me-row">
              Grid type
              <select value={grid.type ?? (props.gridScene.type === 0 ? "none" : props.gridScene.type >= 4 ? "hexcol" : props.gridScene.type >= 2 ? "hexrow" : "square")} onChange={(event) => setGrid({ type: event.target.value as "square" })} aria-label="Grid type">
                <option value="square">▦ Square</option>
                <option value="hexrow">⬡ Hex rows</option>
                <option value="hexcol">⬢ Hex columns</option>
                <option value="none">None (gridless)</option>
              </select>
            </label>
            <div className="me-row me-cell-size" role="group" aria-label="Width x Height">
              <label>
                Width
                <input type="number" min={10} max={1000} step={0.1} value={grid.size ?? props.gridScene.size} onChange={(event) => setGrid(props.gridLinked ? { size: Number(event.target.value) || null, sizeY: null } : { size: Number(event.target.value) || null })} aria-label="Grid size" data-grid-size />
              </label>
              <button
                type="button"
                className={props.gridLinked ? "me-tool on" : "me-tool"}
                aria-pressed={props.gridLinked}
                aria-label={props.gridLinked ? "Width and height linked: click to unlink" : "Width and height unlinked: click to link"}
                title={props.gridLinked ? "Linked: square cells. Click to set width and height apart." : "Unlinked: each cell its own width and height. Click to make them square again."}
                data-grid-link
                onClick={() => {
                  if (!props.gridLinked) setGrid({ sizeY: null });
                  props.setGridLinked(!props.gridLinked);
                }}
              >
                {props.gridLinked ? "🔗" : "⛓️‍💥"}
              </button>
              <label>
                Height
                <input
                  type="number"
                  min={10}
                  max={1000}
                  step={0.1}
                  value={grid.sizeY ?? grid.size ?? props.gridScene.size}
                  onChange={(event) => setGrid(props.gridLinked ? { size: Number(event.target.value) || null, sizeY: null } : { sizeY: Number(event.target.value) || null })}
                  aria-label="Grid height"
                  data-grid-size-y
                />
              </label>
              <span className="hint">px</span>
            </div>
            <div className="me-grid2">
              <label>
                Tint
                <input type="color" value={(grid.color ?? props.gridScene.color).slice(0, 7)} onChange={(event) => setGrid({ color: event.target.value })} aria-label="Grid colour" />
              </label>
              <label title="The grid's alpha: 0 hides its lines, and it still snaps tokens and measures">
                Alpha {Math.round((grid.alpha ?? props.gridScene.alpha) * 255)}
                <input type="range" min={0} max={255} step={1} value={Math.round((grid.alpha ?? props.gridScene.alpha) * 255)} onChange={(event) => setGrid({ alpha: Number(event.target.value) / 255 })} aria-label="Grid opacity" data-grid-alpha />
              </label>
              <label>
                Line
                <select value={grid.style ?? "solid"} onChange={(event) => setGrid({ style: event.target.value })} aria-label="Grid line style">
                  <option value="solid">Solid</option>
                  <option value="dashed">Dashed</option>
                  <option value="dotted">Dotted</option>
                </select>
              </label>
              <label>
                Distance a square
                <input type="number" min={0.1} step={0.5} value={grid.distance ?? props.gridScene.distance} onChange={(event) => setGrid({ distance: Number(event.target.value) || null })} aria-label="Grid distance" />
              </label>
              <label>
                Suffix
                <input value={grid.units ?? props.gridScene.units} onChange={(event) => setGrid({ units: event.target.value })} aria-label="Grid units" />
              </label>
              <label title="How a diagonal measures on this map: Straight line is the raw distance">
                Diagonals
                <select aria-label="Diagonals on this map" data-grid-diagonal value={map.settings.diagonal ?? ""} onChange={(event) => actions.updateSettings({ diagonal: (event.target.value || null) as "1" | null })}>
                  <option value="">The campaign's</option>
                  <option value="1">Every square one</option>
                  <option value="1.5">5-10-5</option>
                  <option value="raw">Straight line (raw)</option>
                </select>
              </label>
            </div>
            <div className="me-row me-nudge-pad">
              <span>Adjust position</span>
              <div className="me-nudge-cross" role="group" aria-label="Adjust position">
                {(
                  [
                    ["↑", 0, -1, "up"],
                    ["←", -1, 0, "left"],
                    ["→", 1, 0, "right"],
                    ["↓", 0, 1, "down"],
                  ] as const
                ).map(([label, dx, dy, where]) => (
                  <button
                    key={label}
                    type="button"
                    className={`me-nudge-${where}`}
                    aria-label={`Move the grid ${label}`}
                    title="1 px; Shift: 10 px"
                    data-grid-nudge={label}
                    onClick={(event) => {
                      const step = event.shiftKey ? 10 : 1;
                      setGrid({ offsetX: (grid.offsetX ?? props.gridScene.offsetX ?? 0) + dx * step, offsetY: (grid.offsetY ?? props.gridScene.offsetY ?? 0) + dy * step });
                    }}
                  >
                    {label}
                  </button>
                ))}
              </div>
              <span className="hint">
                {grid.offsetX ?? props.gridScene.offsetX ?? 0}, {grid.offsetY ?? props.gridScene.offsetY ?? 0}
              </span>
            </div>
          </div>
        </>
      ) : null}
      {tab === "regions" ? <RegionsTab {...props} /> : null}
    </aside>
  );
}

// FG's Text tab: place text or the next number; FG's text properties; the
// layer groups (FG's folders) with Shown, Players and Lock, and renumbering.
function TextTab(props: Props) {
  const { map, tool, setTool, actions, labelStyle: style, setLabelStyle: setStyle } = props;
  const [newGroup, setNewGroup] = useState("");
  const chosen: MapLabel | null = props.selectedLabel ? (map.labels ?? []).find((label) => label.id === props.selectedLabel) ?? null : null;
  // Changes go to the selected text, and to what is placed next.
  const change = (patch: Partial<LabelStyle>) => {
    setStyle({ ...style, ...patch });
    if (chosen) actions.label("update", { id: chosen.id, patch });
  };
  const groups = map.groups ?? [];
  const toolButton = (id: EditTool, icon: string, title: string) => (
    <button type="button" className={tool === id ? "me-tool on" : "me-tool"} aria-pressed={tool === id} title={title} aria-label={title} data-edit-tool={id ?? "none"} onClick={() => setTool(tool === id ? null : id)}>
      {icon}
    </button>
  );
  const shown = chosen ?? style;
  return (
    <>
      <div className="me-tools">
        {toolButton("text", "T", "Place text: click the map")}
        {toolButton("number", "#", "Number: each click drops the group's next number (1, 2, 3...)")}
        {toolButton("select", "⬚", "Select text: click it; Delete removes it")}
        <span className="me-spacer" />
        <button type="button" className="me-tool" title="Undo" aria-label="Undo" onClick={actions.mapUndo}>
          ↶
        </button>
      </div>
      <div className="me-box">
        <label className="me-row">
          <input className="me-text" value={chosen ? chosen.text : style.text} placeholder="Enter text…" onChange={(event) => change({ text: event.target.value })} aria-label="Text" />
        </label>
        <div className="me-grid2">
          <label>
            Font
            <select value={shown.font} onChange={(event) => change({ font: event.target.value })} aria-label="Font">
              {LABEL_FONTS.map((font) => (
                <option key={font}>{font}</option>
              ))}
            </select>
          </label>
          <label>
            Tint
            <input type="color" value={shown.color} onChange={(event) => change({ color: event.target.value })} aria-label="Text colour" />
          </label>
          <label>
            Size (squares)
            <input type="number" min={0.05} max={20} step={0.1} value={shown.size} onChange={(event) => change({ size: Number(event.target.value) || 1 })} aria-label="Text size" />
          </label>
          <label>
            Outline width
            <input type="number" min={0} max={10} value={shown.outline.width} onChange={(event) => change({ outline: { ...shown.outline, width: Number(event.target.value) || 0 } })} aria-label="Outline width" />
          </label>
          <label>
            Outline colour
            <input type="color" value={shown.outline.color} onChange={(event) => change({ outline: { ...shown.outline, color: event.target.value } })} aria-label="Outline colour" />
          </label>
          <label>
            Shadow offset
            <input type="number" min={0} max={10} value={shown.shadow.offset} onChange={(event) => change({ shadow: { ...shown.shadow, offset: Number(event.target.value) || 0 } })} aria-label="Shadow offset" />
          </label>
          <label>
            Shadow blur
            <input type="number" min={0} max={10} value={shown.shadow.blur} onChange={(event) => change({ shadow: { ...shown.shadow, blur: Number(event.target.value) || 0 } })} aria-label="Shadow blur" />
          </label>
          <label>
            Pin
            <select value={chosen ? chosen.icon : style.icon} onChange={(event) => change({ icon: event.target.value })} aria-label="Pin icon">
              <option value="">None</option>
              <option value="pin">📍 Pin</option>
              <option value="trap">⚠ Trap</option>
              <option value="door">🚪 Door</option>
              <option value="chest">🧰 Chest</option>
            </select>
          </label>
        </div>
        <label className="me-row">
          Group
          <select value={chosen ? chosen.group : style.group} onChange={(event) => change({ group: event.target.value })} aria-label="Text group">
            <option value="">(none)</option>
            {groups.map((group) => (
              <option key={group.name}>{group.name}</option>
            ))}
          </select>
        </label>
        {chosen ? (
          <div className="me-row">
            <button type="button" onClick={() => actions.label("update", { id: chosen.id, patch: { hidden: !chosen.hidden } })}>{chosen.hidden ? "Show to players" : "Hide from players"}</button>
            {chosen.link || chosen.icon === "pin" ? (
              // A pin is the GM's alone; made public, the players see it too (and open what it links to, if they may).
              <button type="button" data-action="label-public" aria-pressed={Boolean(chosen.public)} title="Pins are yours alone unless you share one" onClick={() => actions.label("update", { id: chosen.id, patch: { public: !chosen.public } })}>
                {chosen.public ? "Pin: players see it" : "Pin: GM only"}
              </button>
            ) : null}
            <button type="button" data-action="label-delete" onClick={() => actions.label("remove", { id: chosen.id })}>
              Delete
            </button>
          </div>
        ) : null}
      </div>
      <div className="me-layers" aria-label="Layer groups">
        <div className="me-layer head">
          <b>LAYER GROUPS</b>
          <span title="Shown">👁</span>
          <span title="Players see it">👥</span>
          <span title="Locked">🔒</span>
        </div>
        {groups.map((group) => (
          <div key={group.name} className="me-layer" data-group={group.name}>
            <span>📁 {group.name}</span>
            <input type="checkbox" checked={group.shown !== false} onChange={(event) => actions.mapGroup("update", { name: group.name, patch: { shown: event.target.checked } })} aria-label={`${group.name} shown`} />
            <input type="checkbox" checked={group.players !== false} onChange={(event) => actions.mapGroup("update", { name: group.name, patch: { players: event.target.checked } })} aria-label={`${group.name} players`} />
            <input type="checkbox" checked={Boolean(group.locked)} onChange={(event) => actions.mapGroup("update", { name: group.name, patch: { locked: event.target.checked } })} aria-label={`${group.name} locked`} />
            <button type="button" title={`Renumber ${group.name} from 1`} onClick={() => actions.label("renumber", { group: group.name, start: 1 })}>
              1…
            </button>
          </div>
        ))}
        <div className="me-row">
          <input value={newGroup} placeholder="New group" onChange={(event) => setNewGroup(event.target.value)} aria-label="New group name" />
          <button
            type="button"
            data-action="group-add"
            onClick={() => {
              if (!newGroup.trim()) return;
              actions.mapGroup("update", { name: newGroup.trim(), patch: {} });
              setStyle({ ...style, group: newGroup.trim() });
              setNewGroup("");
            }}
          >
            + Group
          </button>
        </div>
      </div>
    </>
  );
}

// FG's Paint tab: freehand, line, rectangle, ellipse and closed shapes, with
// a stroke (colour, width, opacity) and Foundry's fill, in a layer group.
function PaintTab(props: Props) {
  const { tool, setTool, paintStyle: style, setPaintStyle: setStyle, map, actions } = props;
  const toolButton = (id: EditTool, icon: string, title: string) => (
    <button type="button" className={tool === id ? "me-tool on" : "me-tool"} aria-pressed={tool === id} title={title} aria-label={title} data-edit-tool={id ?? "none"} onClick={() => setTool(tool === id ? null : id)}>
      {icon}
    </button>
  );
  return (
    <>
      <div className="me-tools">
        {toolButton("free", "✎", "Paint freehand: drag")}
        {toolButton("line", "╱", "A straight line: click two points")}
        {toolButton("rect", "▭", "A rectangle: click two corners")}
        {toolButton("ellipse", "◯", "An ellipse: click two corners")}
        {toolButton("poly", "⬠", "A closed shape: click its corners, double-click to close")}
      </div>
      <div className="me-box">
        <div className="me-grid2">
          <label>
            Tint
            <input type="color" value={style.color} onChange={(event) => setStyle({ ...style, color: event.target.value })} aria-label="Paint colour" />
          </label>
          <label>
            Width (px)
            <input type="number" min={1} max={80} value={style.width} onChange={(event) => setStyle({ ...style, width: Number(event.target.value) || 6 })} aria-label="Paint width" />
          </label>
          <label>
            Opacity
            <input type="range" min={0.05} max={1} step={0.05} value={style.alpha} onChange={(event) => setStyle({ ...style, alpha: Number(event.target.value) })} aria-label="Paint opacity" />
          </label>
          <label>
            <span>
              <input type="checkbox" checked={style.fill !== null} onChange={(event) => setStyle({ ...style, fill: event.target.checked ? style.color : null })} aria-label="Fill" /> Fill
            </span>
            <input type="color" value={style.fill ?? style.color} disabled={style.fill === null} onChange={(event) => setStyle({ ...style, fill: event.target.value })} aria-label="Fill colour" />
          </label>
          <label>
            Fill opacity
            <input type="range" min={0} max={1} step={0.05} value={style.fillAlpha} disabled={style.fill === null} onChange={(event) => setStyle({ ...style, fillAlpha: Number(event.target.value) })} aria-label="Fill opacity" />
          </label>
          <label>
            Group
            <select value={style.group} onChange={(event) => setStyle({ ...style, group: event.target.value })} aria-label="Paint group">
              <option value="">(none)</option>
              {(map.groups ?? []).map((group) => (
                <option key={group.name}>{group.name}</option>
              ))}
            </select>
          </label>
        </div>
        <p className="me-caption">{GM("Players draw with the play bar's pen; the GM's paint can be put in a group players do not see (make groups in the Text tab).")}</p>
      </div>
      <div className="me-foot">
        <span className="hint">{map.drawings?.length ?? 0} drawings</span>
        <button type="button" onClick={actions.clearDrawings}>
          Clear all
        </button>
      </div>
    </>
  );
}

const FX_LIST = ["rain", "storm", "snow", "blizzard", "fog", "clouds", "sandstorm", "embers", "ash", "leaves", "water"] as const;

const HAZARD_PRESETS: { kind: MapVfxPropKind; label: string; glyph: string; palette: string; cycle: boolean; radiusMul: number; spokes?: number; tip: string }[] = [
  { kind: "fire-wheel", label: "Fire Wheel", glyph: "☀", palette: "fire", cycle: false, radiusMul: 2.1, spokes: 4, tip: "Rotating hub with 2–8 blazing spokes of fire" },
  { kind: "flame-jet", label: "Wall Flame Jet", glyph: "🔥", palette: "fire", cycle: true, radiusMul: 1.9, tip: "Hallway flamethrower shooting out from a wall nozzle (continuous or pulsing)" },
  { kind: "spike-trap", label: "Spike Trap", glyph: "▲", palette: "steel", cycle: true, radiusMul: 1.15, tip: "Metallic floor or wall spikes snapping up from an iron grate" },
  { kind: "tesla-arc", label: "Electric Posts", glyph: "⚡", palette: "lightning", cycle: false, radiusMul: 1.4, tip: "Twin metal pylons with crackling forked electric arcs between them" },
  { kind: "saw-blade", label: "Saw Blade", glyph: "⚙", palette: "steel", cycle: false, radiusMul: 1.25, tip: "Spinning serrated steel trap blade with sparks" },
  { kind: "portal", label: "Arcane Portal", glyph: "◎", palette: "arcane", cycle: false, radiusMul: 1.45, tip: "Swirling dimensional rift with rotating rune circle" },
  { kind: "brazier", label: "Brazier Fire", glyph: "🕯", palette: "fire", cycle: false, radiusMul: 0.72, tip: "Crackling campfire or dungeon brazier with rising embers" },
  { kind: "steam-vent", label: "Steam / Poison", glyph: "💨", palette: "steam", cycle: true, radiusMul: 1.6, tip: "Pressurized steam or toxic poison gas jet" },
  { kind: "geyser", label: "Lava / Acid Pool", glyph: "🌋", palette: "fire", cycle: false, radiusMul: 1.2, tip: "Bubbling magma or caustic acid vent" },
  { kind: "rune-circle", label: "Rune Circle", glyph: "✦", palette: "radiant", cycle: false, radiusMul: 1.4, tip: "Slowly rotating magical summoning or ward sigil" },
];

const HAZARD_PALETTES = [
  ["fire", "Fire / Magma"],
  ["lightning", "Electric Cyan"],
  ["cold", "Frost Blue"],
  ["acid", "Acid Green"],
  ["poison", "Toxic Poison"],
  ["arcane", "Arcane Violet"],
  ["necrotic", "Necrotic Shadow"],
  ["radiant", "Radiant Gold"],
  ["steel", "Forged Steel"],
  ["steam", "Pressurized Steam"],
] as const;

// FG's FX tab: Weather FX layers + Placeable Animated Map Hazards & VFX Props.
function FxTab(props: Props) {
  const { map, actions, selectedFx, setSelectedFx, selectedVfxProp = null, setSelectedVfxProp, tool, setTool, fxBrush, setFxBrush, viewCenter, gridScene } = props;
  const [sub, setSub] = useState<"weather" | "props">(() => ((map.vfxProps?.length ?? 0) > 0 && (map.fx?.length ?? 0) === 0 ? "props" : "weather"));
  const layers = map.fx ?? [];
  const vfxProps = map.vfxProps ?? [];
  const layer = layers.find((item) => item.id === selectedFx) ?? null;
  const activeProp: MapVfxProp | null = vfxProps.find((item) => item.id === selectedVfxProp) ?? vfxProps[0] ?? null;
  const interiorZones = (map.regions ?? []).filter((r) => r.kind === "interior" && r.on !== false && r.points.length >= 6);
  const [prevCount, setPrevCount] = useState(layers.length);
  const [prevPropCount, setPrevPropCount] = useState(vfxProps.length);
  // Auto-select the newly created FX layer whenever + adds one (so changing FX Type edits the new layer, not FX 1!).
  useEffect(() => {
    if (layers.length > prevCount && layers.length > 0) {
      setSelectedFx(layers[layers.length - 1].id);
    } else if (!selectedFx && layers.length > 0) {
      setSelectedFx(layers[layers.length - 1].id);
    }
    if (layers.length !== prevCount) setPrevCount(layers.length);
  }, [layers, prevCount, selectedFx, setSelectedFx]);
  useEffect(() => {
    if (vfxProps.length > prevPropCount && vfxProps.length > 0) {
      setSelectedVfxProp?.(vfxProps[vfxProps.length - 1].id);
    } else if (!selectedVfxProp && vfxProps.length > 0) {
      setSelectedVfxProp?.(vfxProps[0].id);
    }
    if (vfxProps.length !== prevPropCount) setPrevPropCount(vfxProps.length);
  }, [vfxProps, prevPropCount, selectedVfxProp, setSelectedVfxProp]);
  const set = (patch: Record<string, unknown>) => layer && actions.fx("update", { id: layer.id, patch });
  const setProp = (patch: Partial<MapVfxProp>) => activeProp && actions.fx("prop-update", { id: activeProp.id, patch });
  const placeHazard = (preset: (typeof HAZARD_PRESETS)[number]) => {
    const c = viewCenter() ?? { x: 400, y: 400 };
    const gs = Math.max(40, gridScene.size || 70);
    const radius = Math.round(gs * preset.radiusMul);
    // Spawn slightly left of center so the newly placed hazard and its gold drag handle
    // are immediately visible beside the floating Map Editor drawer (never hidden under it).
    const idx = vfxProps.length;
    const ox = Math.round(c.x - gs * 2.2 + ((idx % 3) - 1) * gs * 0.55);
    const oy = Math.round(c.y + ((Math.floor(idx / 3) % 3) - 1) * gs * 0.55);
    actions.fx("prop-add", {
      prop: {
        name: `${preset.label} ${idx + 1}`,
        kind: preset.kind,
        x: ox,
        y: oy,
        ...(preset.kind === "tesla-arc" ? { x2: Math.round(ox + gs * 2.4), y2: oy } : {}),
        radius,
        angle: 0,
        speed: 1,
        spokes: preset.spokes ?? 4,
        cycle: preset.cycle,
        cycleSeconds: 4,
        phase: 0,
        palette: preset.palette,
        active: true,
        players: true,
      },
    });
    setSub("props");
  };
  const slider = (key: "amount" | "intensity" | "speed", label: string) =>
    layer ? (
      <label className="me-slider">
        {label}
        <input type="range" min={0} max={100} value={Math.round(layer[key] * 100)} onChange={(event) => set({ [key]: Number(event.target.value) / 100 })} aria-label={`FX ${label}`} />
        <span>{Math.round(layer[key] * 100)}</span>
      </label>
    ) : null;
  return (
    <>
      <div className="me-row" style={{ gap: 6, marginBottom: 6 }}>
        <button type="button" className={sub === "weather" ? "me-tool on" : "me-tool"} style={{ flex: 1, width: "auto", padding: "4px 8px", fontSize: 11.5 }} data-fx-sub="weather" onClick={() => setSub("weather")}>
          Weather FX ({layers.length})
        </button>
        <button type="button" className={sub === "props" ? "me-tool on" : "me-tool"} style={{ flex: 1, width: "auto", padding: "4px 8px", fontSize: 11.5 }} data-fx-sub="props" onClick={() => setSub("props")}>
          Hazards &amp; Props ({vfxProps.length})
        </button>
      </div>
      {sub === "props" ? (
        <>
          <div className="me-box">
            <p className="me-caption" style={{ marginTop: 0 }}>Click a hazard to place it at the center of your map view, then drag its gold handle directly on the map (Electric Posts have two draggable post handles!).</p>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(2, minmax(0, 1fr))", gap: 5, marginBottom: 8 }}>
              {HAZARD_PRESETS.map((preset) => (
                <button
                  key={preset.kind}
                  type="button"
                  className="ghost"
                  style={{ fontSize: 11.5, padding: "5px 6px", textAlign: "left", justifyContent: "flex-start" }}
                  title={preset.tip}
                  data-place-hazard={preset.kind}
                  onClick={() => placeHazard(preset)}
                >
                  {preset.glyph} {preset.label}
                </button>
              ))}
            </div>
            {activeProp ? (
              <>
                <label className="me-row">
                  Name
                  <input value={activeProp.name} onChange={(e) => setProp({ name: e.target.value })} aria-label="Hazard name" />
                </label>
                <label className="me-row">
                  Element / Look
                  <select value={activeProp.palette} onChange={(e) => setProp({ palette: e.target.value })} aria-label="Hazard palette">
                    {HAZARD_PALETTES.map(([id, label]) => (
                      <option key={id} value={id}>{label}</option>
                    ))}
                  </select>
                </label>
                <label className="me-slider">
                  Size
                  <input type="range" min={30} max={700} step={5} value={activeProp.radius} onChange={(e) => setProp({ radius: Number(e.target.value) })} aria-label="Hazard size" />
                  <span>{activeProp.radius}px</span>
                </label>
                {activeProp.kind !== "tesla-arc" && activeProp.kind !== "brazier" && activeProp.kind !== "geyser" ? (
                  <label className="me-slider">
                    Angle
                    <input type="range" min={0} max={359} value={activeProp.angle} onChange={(e) => setProp({ angle: Number(e.target.value) })} aria-label="Hazard angle" />
                    <span>{activeProp.angle}°</span>
                  </label>
                ) : null}
                <label className="me-slider">
                  Speed
                  <input type="range" min={10} max={300} step={10} value={Math.round(activeProp.speed * 100)} onChange={(e) => setProp({ speed: Number(e.target.value) / 100 })} aria-label="Hazard speed" />
                  <span>{activeProp.speed.toFixed(1)}×</span>
                </label>
                {activeProp.kind === "fire-wheel" ? (
                  <label className="me-row">
                    Spokes
                    <select value={activeProp.spokes} onChange={(e) => setProp({ spokes: Number(e.target.value) })} aria-label="Fire wheel spokes">
                      {[2, 3, 4, 6, 8].map((n) => (
                        <option key={n} value={n}>{n} spokes</option>
                      ))}
                    </select>
                  </label>
                ) : null}
                <div className="me-row">
                  <label title="Toggle between running continuously or firing in periodic on/off bursts">
                    <input type="checkbox" checked={activeProp.cycle} onChange={(e) => setProp({ cycle: e.target.checked })} /> Cycle on/off
                  </label>
                  <label title="Arm or disarm this hazard live during play">
                    <input type="checkbox" checked={activeProp.active} onChange={(e) => setProp({ active: e.target.checked })} /> Active
                  </label>
                  <label title="Uncheck to hide a secret trap until you reveal it">
                    <input type="checkbox" checked={activeProp.players} onChange={(e) => setProp({ players: e.target.checked })} /> Players see
                  </label>
                </div>
                {activeProp.cycle ? (
                  <>
                    <label className="me-slider">
                      Cycle
                      <input type="range" min={15} max={150} step={5} value={Math.round(activeProp.cycleSeconds * 10)} onChange={(e) => setProp({ cycleSeconds: Number(e.target.value) / 10 })} aria-label="Cycle seconds" />
                      <span>{activeProp.cycleSeconds.toFixed(1)}s</span>
                    </label>
                    <label className="me-slider" title="Offset timing so corridor flame jets or spike traps fire in staggered alternating waves">
                      Phase
                      <input type="range" min={0} max={100} step={5} value={Math.round(activeProp.phase * 100)} onChange={(e) => setProp({ phase: Number(e.target.value) / 100 })} aria-label="Cycle phase" />
                      <span>{Math.round(activeProp.phase * 100)}%</span>
                    </label>
                  </>
                ) : null}
                <div className="me-row">
                  <button
                    type="button"
                    onClick={() =>
                      actions.fx("prop-add", {
                        prop: { ...activeProp, id: undefined, name: `${activeProp.name} (Copy)`, x: activeProp.x + 50, y: activeProp.y + 50, ...(activeProp.x2 !== undefined ? { x2: activeProp.x2 + 50, y2: (activeProp.y2 ?? activeProp.y) + 50 } : {}) },
                      })
                    }
                  >
                    Duplicate
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      actions.fx("prop-remove", { id: activeProp.id });
                      setSelectedVfxProp?.(null);
                    }}
                  >
                    Delete
                  </button>
                </div>
              </>
            ) : null}
          </div>
          <div className="me-layers" aria-label="Animated hazards">
            <div className="me-layer head">
              <b>PLACED HAZARDS &amp; PROPS</b>
            </div>
            {vfxProps.map((item) => (
              <button
                key={item.id}
                type="button"
                className={item.id === activeProp?.id ? "me-layer-row on" : "me-layer-row"}
                data-vfx-prop-row={item.id}
                onClick={() => setSelectedVfxProp?.(item.id)}
              >
                {HAZARD_PRESETS.find((p) => p.kind === item.kind)?.glyph ?? "✦"} {item.name || item.kind}{" "}
                <small className="hint">{item.active ? (item.cycle ? `${item.cycleSeconds}s cycle` : "on") : "paused"}{item.players ? "" : GM(" · GM only")}</small>
              </button>
            ))}
          </div>
        </>
      ) : (
        <>
          <div className="me-tools">
        <button type="button" className="me-tool" title="New FX layer (rain)" aria-label="New FX layer" data-action="fx-add" onClick={() => actions.fx("add", { fx: { type: "rain", name: `FX ${layers.length + 1}` } })}>
          ✚
        </button>
        {layer
          ? ([
              ["rect", "▭", "Paint an area: a rectangle, click two corners"],
              ["poly", "⬠", "Paint an area: a shape, click its corners, double-click to close"],
              ["free", "🖌", "Paint an area with the brush: drag along a river, round a pond"],
            ] as const).map(([id, glyph, title]) => (
              <button key={id} type="button" className={tool === id ? "me-tool on" : "me-tool"} aria-pressed={tool === id} title={title} aria-label={title} data-edit-tool={`fx-${id}`} onClick={() => setTool(tool === id ? null : id)}>
                {glyph}
              </button>
            ))
          : null}
      </div>
      <div className="me-box">
        {layer ? (
          <>
            <label className="me-row">
              FX Type
              <select value={layer.type} onChange={(event) => set({ type: event.target.value })} aria-label="FX type">
                {FX_LIST.map((type) => (
                  <option key={type} value={type}>
                    {type[0].toUpperCase() + type.slice(1)}
                  </option>
                ))}
              </select>
            </label>
            {slider("amount", "Amount")}
            {slider("intensity", "Intensity")}
            {slider("speed", "Speed")}
            <label className="me-slider">
              Direction
              <input type="range" min={0} max={359} value={layer.direction} onChange={(event) => set({ direction: Number(event.target.value) })} aria-label="FX direction" />
              <span>{layer.direction}°</span>
            </label>
            <div className="me-row">
              <label>
                <input
                  type="checkbox"
                  checked={layer.mask.use}
                  onChange={(event) => {
                    const on = event.target.checked;
                    set({ mask: { use: on } });
                    if (on && !layer.mask.polygons.length && !layer.mask.strokes?.length && !tool) setTool("free");
                  }}
                />{" "}
                Use mask
              </label>
              <select value={layer.mask.mode} onChange={(event) => set({ mask: { mode: event.target.value } })} aria-label="FX mask mode">
                <option value="inside">Only inside</option>
                <option value="outside">Everywhere but inside</option>
              </select>
              <button type="button" data-action="fx-clear-mask" onClick={() => set({ mask: { use: false, polygons: [], strokes: [] } })} disabled={!layer.mask.polygons.length && !layer.mask.strokes?.length}>
                Clear mask
              </button>
            </div>
            {interiorZones.length > 0 ? (
              <div className="me-row">
                <button
                  type="button"
                  data-action="fx-copy-interiors"
                  title="Copy your Interior / Roof Zones from the Lights tab into this weather mask (keeps weather outside buildings)"
                  onClick={() =>
                    set({
                      mask: {
                        use: true,
                        mode: "outside",
                        polygons: interiorZones.map((z) => z.points),
                        strokes: [],
                      },
                    })
                  }
                >
                  Use Interior zones ({interiorZones.length})
                </button>
              </div>
            ) : null}
            <label className="me-slider">
              Brush
              <input type="range" min={10} max={400} step={5} value={fxBrush} onChange={(event) => setFxBrush(Number(event.target.value))} aria-label="FX brush width" />
              <span>{fxBrush}px</span>
            </label>
            <label className="me-slider">
              Soft edge
              <input type="range" min={0} max={120} step={2} value={layer.mask.soft ?? 12} onChange={(event) => set({ mask: { soft: Number(event.target.value) } })} aria-label="FX mask soft edge" />
              <span>{layer.mask.soft ?? 12}px</span>
            </label>
            {(() => {
              const areas = [...layer.mask.polygons.map((points) => (points.length === 8 && points[1] === points[3] && points[2] === points[4] && points[5] === points[7] && points[6] === points[0] ? "Rectangle" : `Shape (${points.length / 2} corners)`)), ...(layer.mask.strokes ?? []).map((item) => `Brush (${item.width}px)`)];
              return (
                <div className="me-areas" aria-label="Painted areas">
                  {areas.length === 0 ? <p className="me-caption">No areas yet: paint where the effect shows (or, with Everywhere but inside, where it does not) with the tools above.</p> : null}
                  {areas.map((label, index) => (
                    <div key={index} className="me-area-row" data-fx-area={index}>
                      <span>
                        {index + 1}. {label}
                      </span>
                      <button
                        type="button"
                        title="Remove this area"
                        aria-label={`Remove area ${index + 1}`}
                        onClick={() => {
                          const polygons = [...layer.mask.polygons];
                          const strokes = [...(layer.mask.strokes ?? [])];
                          if (index < polygons.length) polygons.splice(index, 1);
                          else strokes.splice(index - polygons.length, 1);
                          set({ mask: { use: polygons.length + strokes.length > 0 && layer.mask.use, polygons, strokes } });
                        }}
                      >
                        ✕
                      </button>
                    </div>
                  ))}
                </div>
              );
            })()}
            <div className="me-row">
              <label>
                <input type="checkbox" checked={layer.players} onChange={(event) => set({ players: event.target.checked })} /> Players see it
              </label>
              <label>
                <input type="checkbox" checked={layer.shown} onChange={(event) => set({ shown: event.target.checked })} /> Shown
              </label>
              <button type="button" onClick={() => {
                actions.fx("remove", { id: layer.id });
                setSelectedFx(null);
              }}>
                Delete
              </button>
            </div>
          </>
        ) : (
          <p className="me-caption">Add an FX layer, or pick one below. Several can run at once: water in a river, rain everywhere but under a roof.</p>
        )}
      </div>
      <div className="me-layers" aria-label="FX layers">
        <div className="me-layer head">
          <b>FX LAYERS</b>
        </div>
        {layers.map((item) => (
          <button key={item.id} type="button" className={item.id === selectedFx ? "me-layer-row on" : "me-layer-row"} data-fx={item.id} onClick={() => setSelectedFx(item.id)}>
            ƒx {item.name || item.type} <small className="hint">{item.type}{item.mask.use ? ` · ${item.mask.polygons.length + (item.mask.strokes?.length ?? 0)} areas, ${item.mask.mode}` : ""}{item.players ? "" : GM(" · GM only")}</small>
          </button>
        ))}
      </div>
        </>
      )}
    </>
  );
}

// FG's image layers (Foundry's tiles): pictures from the tile library placed
// on the map, listed top first (the last drawn); each below or above the
// tokens, hidden from players, locked, in a group; ordered up and down.
// A picture is added from the library, by Browse (copied into it), or by
// dropping a picture file on the map while this tab is open.
export async function placePicture(id: string, url: string, center: { x: number; y: number } | null, add: (tile: Partial<MapTile>) => void, name = "") {
  const size = await new Promise<{ width: number; height: number }>((resolve) => {
    const picture = new Image();
    picture.onload = () => resolve({ width: picture.naturalWidth || 200, height: picture.naturalHeight || 200 });
    picture.onerror = () => resolve({ width: 200, height: 200 });
    picture.src = url;
  });
  const at = center ?? { x: size.width / 2, y: size.height / 2 };
  add({ src: id, name, x: Math.round(at.x - size.width / 2), y: Math.round(at.y - size.height / 2), width: size.width, height: size.height });
}

function ImagesTab(props: Props) {
  const { map, actions, selectedTile, setSelectedTile } = props;
  const tiles = map.tiles ?? [];
  const tile = tiles.find((item) => item.id === selectedTile) ?? null;
  const [pictures, setPictures] = useState<DecalItem[] | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [problem, setProblem] = useState("");
  const [choosing, setChoosing] = useState(false);
  const loadPictures = async (refresh = false) => {
    setRefreshing(true);
    try {
      setPictures(await props.tilePictures(refresh));
    } catch {
      setPictures([]);
    } finally {
      setRefreshing(false);
    }
  };
  useEffect(() => {
    if (!choosing || pictures) return;
    void loadPictures(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [choosing, pictures]);
  const set = (patch: Partial<MapTile>) => tile && actions.tile("update", { id: tile.id, patch });
  const add = (id: string, name = "") => {
    setChoosing(false);
    void placePicture(id, props.tileUrl(id), props.viewCenter(), (made) => actions.tile("add", { tile: made }), name);
  };
  const browse = async () => {
    try {
      const picked = await window.kraken?.pickDecal("tile");
      if (picked) {
        setPictures(null);
        add(picked.id, picked.name);
      }
    } catch (error) {
      setProblem(error instanceof Error ? error.message : String(error));
    }
  };
  const field = (key: "x" | "y" | "width" | "height" | "rotation", label: string) =>
    tile ? (
      <label>
        {label}
        <input type="number" value={tile[key]} disabled={Boolean(tile.locked)} onChange={(event) => set({ [key]: Number(event.target.value) })} aria-label={`Image layer ${label}`} data-tile-field={key} />
      </label>
    ) : null;
  return (
    <>
      <div className="me-tools">
        <button type="button" className={choosing ? "me-tool on" : "me-tool"} title="Add a picture from the tile library" aria-label="Add an image layer" data-action="tile-add" onClick={() => setChoosing(!choosing)}>
          ✚
        </button>
        {window.kraken ? (
          <button type="button" className="me-tool" title="Browse for a picture on this computer (copied into the tile library)" aria-label="Browse for a picture" data-action="tile-browse" onClick={() => void browse()}>
            📂
          </button>
        ) : null}
        <span className="me-spacer" />
        {tile ? (
          <>
            {(
              [
                ["top", "⤒", "To the top"],
                ["up", "↑", "Up one"],
                ["down", "↓", "Down one"],
                ["bottom", "⤓", "To the bottom"],
              ] as const
            ).map(([where, icon, title]) => (
              <button key={where} type="button" className="me-tool" title={title} aria-label={`Move the image layer ${where}`} data-tile-order={where} onClick={() => actions.tile("order", { id: tile.id, where })}>
                {icon}
              </button>
            ))}
          </>
        ) : null}
        <button type="button" className="me-tool" title="Undo the last map edit" aria-label="Undo" onClick={actions.mapUndo}>
          ↶
        </button>
      </div>
      {choosing ? (
        <div className="me-box me-tile-pictures" aria-label="Tile pictures">
          <div className="me-row">
            <button type="button" className="ghost" data-action="tile-refresh" disabled={refreshing} title="Re-read the tile library folder for newly added pictures" onClick={() => void loadPictures(true)}>
              {refreshing ? "Refreshing…" : "Refresh"}
            </button>
            {window.kraken?.openDecalFolder ? (
              <button type="button" className="ghost" data-action="tile-folder" title="Open the folder Maelstrom keeps tile pictures in" onClick={() => void window.kraken?.openDecalFolder?.("tile")}>
                Tiles folder
              </button>
            ) : null}
          </div>
          {pictures === null ? <p className="me-caption">Reading the tile library...</p> : null}
          {pictures && pictures.length === 0 ? <p className="me-caption">No pictures yet: Browse for one, open the Tiles folder, or drop a picture file on the map.</p> : null}
          <div className="me-tile-grid">
            {(pictures ?? []).map((item) => (
              <button key={item.id} type="button" title={item.name} data-tile-picture={item.id} onClick={() => add(item.id, item.name)}>
                <img src={props.tileUrl(item.id)} alt={item.name} loading="lazy" />
              </button>
            ))}
          </div>
        </div>
      ) : null}
      <div className="me-box">
        {tile ? (
          <>
            <label className="me-row">
              Name
              <input value={tile.name} onChange={(event) => set({ name: event.target.value })} aria-label="Image layer name" />
            </label>
            <div className="me-grid2">
              {field("x", "X")}
              {field("y", "Y")}
              {field("width", "Width")}
              {field("height", "Height")}
              {field("rotation", "Rotation")}
              <label>
                Opacity
                <input type="range" min={0} max={1} step={0.05} value={tile.alpha} onChange={(event) => set({ alpha: Number(event.target.value) })} aria-label="Image layer opacity" />
              </label>
            </div>
            <label className="me-row">
              Level
              <select value={tile.level} onChange={(event) => set({ level: event.target.value as "below" })} aria-label="Image layer level" data-tile-level-select>
                <option value="below">Below tokens (floor, rugs, rubble)</option>
                <option value="above">Above tokens (roofs, tree tops: fade when a token is under)</option>
              </select>
            </label>
            <div className="me-row">
              <label>
                <input type="checkbox" checked={tile.flipX} disabled={tile.locked} onChange={(event) => set({ flipX: event.target.checked })} /> Flip ⇆
              </label>
              <label>
                <input type="checkbox" checked={tile.flipY} disabled={tile.locked} onChange={(event) => set({ flipY: event.target.checked })} /> Flip ⇅
              </label>
              <label>
                <input type="checkbox" checked={!tile.hidden} onChange={(event) => set({ hidden: !event.target.checked })} data-tile-players /> Players see it
              </label>
              <label>
                <input type="checkbox" checked={Boolean(tile.locked)} onChange={(event) => set({ locked: event.target.checked })} data-tile-locked /> Locked
              </label>
            </div>
            <label className="me-row">
              Group
              <input list="me-tile-groups" value={tile.group} onChange={(event) => set({ group: event.target.value })} aria-label="Image layer group" />
              <datalist id="me-tile-groups">
                {(map.groups ?? []).map((group) => (
                  <option key={group.name} value={group.name} />
                ))}
              </datalist>
            </label>
            <div className="me-row">
              <button type="button" onClick={() => set({ width: Math.round(tile.width * 0.5), height: Math.round(tile.height * 0.5) })} disabled={tile.locked}>
                Half size
              </button>
              <button type="button" onClick={() => set({ width: Math.round(tile.width * 2), height: Math.round(tile.height * 2) })} disabled={tile.locked}>
                Double
              </button>
              <button
                type="button"
                disabled={tile.locked}
                data-action="tile-remove"
                onClick={() => {
                  actions.tile("remove", { id: tile.id });
                  setSelectedTile(null);
                }}
              >
                Delete
              </button>
            </div>
          </>
        ) : (
          <p className="me-caption">Add a picture (a tree, a cart, a roof, a second map piece) or pick a layer below; drag it on the map to move it (Shift: no snapping), its corner to resize it.</p>
        )}
        {problem ? <p className="me-caption error">{problem}</p> : null}
      </div>
      <div className="me-layers" aria-label="Image layers">
        <div className="me-layer head">
          <b>IMAGE LAYERS</b> <small className="hint">top first</small>
        </div>
        {[...tiles].reverse().map((item) => (
          <button key={item.id} type="button" className={item.id === selectedTile ? "me-layer-row on" : "me-layer-row"} data-tile-row={item.id} onClick={() => setSelectedTile(item.id)}>
            🖼 {item.name || item.src.replace(/^lib\/[0-9a-f]{12}-/, "")}{" "}
            <small className="hint">
              {item.level === "above" ? "above tokens" : "below"}
              {item.hidden ? GM(" · GM only") : ""}
              {item.locked ? " · locked" : ""}
              {item.group ? ` · ${item.group}` : ""}
            </small>
          </button>
        ))}
      </div>
    </>
  );
}

// Select (click one thing) and Box (drag a box round many), on every tab: walls, doors, windows,
// lights, traps and other regions, pins and text, and effects' painted areas. Drag anything picked to
// move all of it; arrow keys or these arrows nudge it. The map picture stays where it is.
function PickBar(props: Props) {
  const { tool, setTool } = props;
  const picked = props.picked ?? 0;
  const pick = (id: "pick" | "marquee", icon: string, label: string, title: string) => (
    <button type="button" className={tool === id ? "me-tool on" : "me-tool"} aria-pressed={tool === id} aria-label={label} title={title} data-edit-tool={id} onClick={() => setTool(tool === id ? null : id)}>
      <span aria-hidden="true">{icon}</span>
    </button>
  );
  return (
    <div className="me-tools me-pick-bar" role="toolbar" aria-label="Select and move" {...({ focusgroup: "toolbar" } as Record<string, string>)}>
      <div role="group" aria-label="Select tools" className="me-pick-tools">
        {pick("pick", "➚", "Select", "Select: click a wall, door, light, trap, region, pin or effect area to pick it, and drag it to move it. Shift+click adds or takes away. The map picture stays put.")}
        {pick("marquee", "⬚", "Box select", "Box select: drag a box round everything to pick it all; then drag anything picked to move it all. Shift adds to what is picked.")}
      </div>
      {picked > 0 && (tool === "pick" || tool === "marquee") ? (
        <>
          <span className="hint" data-picked-count={picked}>
            {picked} picked
          </span>
          <div role="group" aria-label="Nudge what is picked" className="me-pick-nudge">
            {(
              [
                ["◀", -1, 0, "Nudge left"],
                ["▲", 0, -1, "Nudge up"],
                ["▼", 0, 1, "Nudge down"],
                ["▶", 1, 0, "Nudge right"],
              ] as const
            ).map(([glyph, ux, uy, label]) => (
              <button key={label} type="button" className="me-tool" aria-label={label} title={`${label} 1 px (Shift: 10 px). Arrow keys too.`} data-pick-nudge={label} onClick={(event) => props.nudgePicks?.(ux * (event.shiftKey ? 10 : 1), uy * (event.shiftKey ? 10 : 1))}>
                <span aria-hidden="true">{glyph}</span>
              </button>
            ))}
          </div>
          <button type="button" className="me-tool" aria-label="Let go of what is picked" title="Let go of what is picked (Esc)" data-action="pick-none" onClick={() => props.clearPicks?.()}>
            <span aria-hidden="true">✕</span>
          </button>
        </>
      ) : null}
      {tool === "pick" || tool === "marquee" ? (
        <button type="button" className="me-tool" aria-label="Undo" title="Undo the last move (Ctrl+Z)" data-action="pick-undo" onClick={props.actions.mapUndo}>
          <span aria-hidden="true">↶</span>
        </button>
      ) : null}
    </div>
  );
}

function RegionsTab(props: Props) {
  const { map, tool, setTool, regionDraft: draft, setRegionDraft: setDraft, actions } = props;
  const regions = map.regions ?? [];
  const toolButton = (id: EditTool, icon: string, title: string) => (
    <button key={String(id)} type="button" className={tool === id ? "me-tool on" : "me-tool"} aria-pressed={tool === id} title={title} aria-label={title} data-edit-tool={id ?? "none"} onClick={() => setTool(tool === id ? null : id)}>
      {icon}
    </button>
  );
  return (
    <>
      <div className="me-tools">
        {toolButton("rect", "▭", "Draw a rectangular region: click two corners")}
        {toolButton("poly", "⬠", "Draw a polygon region: click corners, double-click or Enter to finish")}
        <span className="me-spacer" />
        <span className="hint">{regions.length} regions</span>
      </div>
      <div className="me-box">
        <p className="me-caption">Pick a region type below, choose ▭ or ⬠, and draw on the map. Traps and pits spring when a player token enters them.</p>
        <div className="me-grid2">
          <label>
            Kind
            <select value={draft.kind} onChange={(event) => setDraft({ ...draft, kind: event.target.value as RegionDraft["kind"] })} aria-label="Region kind" data-region-kind>
              <option value="trap">⚠ Trap</option>
              <option value="pit">🕳 Pit</option>
              <option value="difficult">🪨 Difficult terrain</option>
              <option value="teleport">✦ Teleport</option>
            </select>
          </label>
          <label>
            Name
            <input value={draft.name} placeholder="Spiked pit" onChange={(event) => setDraft({ ...draft, name: event.target.value })} aria-label="Region name" data-region-name />
          </label>
          {draft.kind === "trap" || draft.kind === "pit" ? (
            <>
              <label>
                Damage
                <input value={draft.damage} placeholder="2d6" onChange={(event) => setDraft({ ...draft, damage: event.target.value })} aria-label="Trap damage" />
              </label>
              <label>
                Damage type
                <input value={draft.damageType} placeholder="piercing" onChange={(event) => setDraft({ ...draft, damageType: event.target.value })} aria-label="Trap damage type" />
              </label>
              <label>
                Save ability
                <input value={draft.saveAttr} placeholder="dex" onChange={(event) => setDraft({ ...draft, saveAttr: event.target.value })} aria-label="Trap save ability" />
              </label>
              <label>
                Save DC
                <input type="number" min={1} max={40} value={draft.saveDc} placeholder="14" onChange={(event) => setDraft({ ...draft, saveDc: event.target.value })} aria-label="Trap save DC" />
              </label>
            </>
          ) : null}
          {draft.kind === "difficult" ? (
            <label>
              Movement cost
              <input type="number" min={1} max={5} value={draft.cost} onChange={(event) => setDraft({ ...draft, cost: Math.max(1, Math.min(5, Number(event.target.value) || 2)) })} aria-label="Difficult terrain cost" />
            </label>
          ) : null}
          {draft.kind === "teleport" ? (
            <label>
              Destination region name
              <input value={draft.to} placeholder="Exit pad" onChange={(event) => setDraft({ ...draft, to: event.target.value })} aria-label="Teleport destination" />
            </label>
          ) : null}
        </div>
        <label className="me-row">
          GM note
          <input value={draft.note} placeholder="Optional note for you when triggered" onChange={(event) => setDraft({ ...draft, note: event.target.value })} aria-label="Region note" />
        </label>
      </div>
      <div className="me-layers" aria-label="Map regions">
        <div className="me-layer head">
          <b>REGIONS</b> <small className="hint">{GM("GM only")}</small>
        </div>
        {regions.length === 0 ? <p className="me-caption">No regions on this map yet.</p> : null}
        {regions.map((region) => (
          <div key={region.id} className="me-region-row" data-region-row={region.id}>
            <span className="me-layer-name">
              {region.kind === "trap" ? "⚠" : region.kind === "pit" ? "🕳" : region.kind === "difficult" ? "🪨" : region.kind === "interior" ? "🏠" : "✦"} {region.name}
            </span>
            <button type="button" onClick={() => actions.region?.("update", { id: region.id, patch: { on: !region.on } })} title={region.on ? "Active: click to disarm/disable" : "Disabled: click to arm"}>
              {region.on ? "Armed" : "Off"}
            </button>
            {region.kind === "trap" || region.kind === "pit" ? (
              <button type="button" onClick={() => actions.region?.("update", { id: region.id, patch: { revealed: !region.revealed } })} title="Toggle visibility to players">
                {region.revealed ? "Shown" : "Hidden"}
              </button>
            ) : null}
            <button type="button" data-action="region-remove" onClick={() => actions.region?.("remove", { id: region.id })} aria-label={`Remove ${region.name}`}>
              ×
            </button>
          </div>
        ))}
      </div>
    </>
  );
}
