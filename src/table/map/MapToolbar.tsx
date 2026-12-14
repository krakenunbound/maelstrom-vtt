import { Icon } from "../../ui/icons";
import { useState } from "react";
import { createPortal } from "react-dom";
import { GM } from "../../ui/gmTitle";
import type { MapModel } from "./useMapModel";
import { keepFlag } from "./mapTools";
import { DRAW_SHAPES, DRAW_COLORS } from "./drawingTools";

// The map's toolbars: in the window's title bar when it has one, else over the map as before.
function HeadTools({ slot, children }: { slot: HTMLElement | null; children: React.ReactNode }) {
  return slot ? createPortal(children, slot) : <>{children}</>;
}

export function MapToolbar({ model }: { model: MapModel }) {
  const { gm, map, actions, gmSeat, imageTools } = model.table;
  // Prep image/map windows use the clean collapsible .image-strip below the titlebar (matching Rust VTT).
  if (imageTools) return null;
  const { tool, setTool } = model.links;
  const { editorOpen, setEditorOpen, setEditTool, setPending, drawColor, setDrawColor, fadeMode, setFadeMode, drawShape,
    setDrawShape } = model.editor;
  const { selected } = model.gestures;
  const { tplShape, setTplShape } = model.templates;
  const { camera } = model.viewport;
  const { settingsOpen, setSettingsOpen, headSlot, stripOpen, setStripOpen, navOpen, setNavOpen, pinsShown, setPinsShown } = model.panels;
  const { zoomAboutCenter, canPull, pullHere, panBy, fit, findMine } = model.navigation;
  const { viewCenter } = model.art;
  const { targeterId } = model.play;
  return (
    <>
      <HeadTools slot={headSlot}>
        <div className="map-corner" role="toolbar" aria-label="Image">
        {gm ? (
          <button type="button" className={editorOpen ? "tool on" : "tool"} data-action="map-editor" aria-pressed={editorOpen} aria-label={editorOpen ? "Unlocked: editing. Lock it" : "Locked. Unlock to edit"} title={editorOpen ? "Unlocked: editing (line of sight, doors, windows, lights, masks, paint, text, grid, weather). Lock it to play." : "Locked: playing. Unlock to edit it: walls, doors, lights, paint and more, the same image wherever it is opened."} onClick={() => setEditorOpen(!editorOpen)}>
            <Icon name={editorOpen ? "unlock" : "lock"} />
          </button>
        ) : null}
        {gmSeat ? (
            <button
            type="button"
            className={map.previewing ? "tool on" : "tool"}
            data-action="vision-preview"
            aria-pressed={Boolean(map.previewing)}
            aria-label="Player vision preview"
            title={map.previewing ? "Player vision preview on: you see what the players see (click any token to see through its eyes alone, or click empty ground for the whole party). Click to return to the GM view." : "Player vision preview: see what the players see (click any token to see through its eyes)"}
            onClick={() => actions.visionPreview?.(!map.previewing, !map.previewing && selected ? selected : "")}
          >
            <Icon name="eye" />
          </button>
        ) : null}
        {!stripOpen ? (
          <button type="button" className="tool" data-action="map-fit" onClick={fit} aria-label="Fit to window" title="Fit image to window">
            <Icon name="fit" />
          </button>
        ) : null}
        <button type="button" className={stripOpen ? "tool on" : "tool"} data-action="map-tools" aria-pressed={stripOpen} aria-label="Tools" title={stripOpen ? "Hide the tools (the picture alone)" : "Show the tools: zoom to fit, navigation, draw, erase, ping" + (gm || gmSeat ? ", player vision preview, pins, lighting, lock movement" : "")} onClick={() => setStripOpen(!stripOpen)}>
          <Icon name="sliders" />
        </button>
      </div>
      </HeadTools>
      {navOpen ? (
        <div className="map-nav" role="group" aria-label="Navigation">
          <button type="button" className="tool" aria-label="Zoom in" onClick={() => zoomAboutCenter(1.25)}>
            <Icon name="zoom-in" size={16} />
          </button>
          <button type="button" className="tool" aria-label="Pan up" data-nav="up" onClick={() => panBy(0, -1)}>
            ▲
          </button>
          <button type="button" className="tool" aria-label="Zoom out" onClick={() => zoomAboutCenter(1 / 1.25)}>
            <Icon name="zoom-out" size={16} />
          </button>
          <button type="button" className="tool" aria-label="Pan left" data-nav="left" onClick={() => panBy(-1, 0)}>
            ◀
          </button>
          <button type="button" className="tool" aria-label="Pan down" data-nav="down" onClick={() => panBy(0, 1)}>
            ▼
          </button>
          <button type="button" className="tool" aria-label="Pan right" data-nav="right" onClick={() => panBy(1, 0)}>
            ▶
          </button>
        </div>
      ) : null}
      <HeadTools slot={headSlot}>
      {stripOpen ? (
      <div className="map-controls map-toolbar" role="toolbar" aria-label="Map tools">
        <div className="tool-group">
          <button type="button" className="tool" onClick={() => zoomAboutCenter(1 / 1.25)} aria-label="Zoom out" title="Zoom out">
            <Icon name="zoom-out" />
          </button>
          <span className="zoom-readout">{Math.round(camera.scale * 100)}%</span>
          <button type="button" className="tool" onClick={() => zoomAboutCenter(1.25)} aria-label="Zoom in" title="Zoom in">
            <Icon name="zoom-in" />
          </button>
          <button type="button" className="tool" onClick={fit} aria-label="Fit" title="See the whole map">
            <Icon name="fit" />
          </button>
          <button type="button" className={navOpen ? "tool on" : "tool"} data-action="map-nav" aria-pressed={navOpen} aria-label="Navigation" title="Navigation: buttons to pan and zoom (without the mouse)" onClick={() => (setNavOpen(!navOpen), keepFlag("kraken-map-nav", !navOpen))}>
            <Icon name="nav" />
          </button>
          <button type="button" className="tool find" data-action="find-token" onClick={findMine} aria-label={gm ? "Find the selected token" : "Find my token"} title={gm ? "Centre and zoom on the selected token" : "Where am I? Centre and zoom on my token"}>
            <Icon name="locate" />
          </button>
          {canPull ? (
            <button type="button" className="tool" data-action="pull-view" onClick={() => pullHere()} aria-label="Pull players to my view" title="Pull players to my view: every player's map glides to what you see now (Shift+click with the ping tool pulls them to that spot)">
              <Icon name="players" />
            </button>
          ) : null}
        </div>
        <div className="tool-group" role="radiogroup" aria-label="What a drag does">
          {(
            [
              ["pan", "hand", "Move the map (drag) [V]"],
              ["measure", "ruler", "Measure distance (drag, Space for waypoints) [M]"],
              ["ping", "ping", "Ping: click to show a spot (Alt: Alert ping, Shift: Pull players) [P]"],
              ["draw", "pen", "Draw on the map, for everyone [D]"],
              ["erase", "eraser", gm ? "Rub out a line (any)" : "Rub out one of your lines"],
              ["target", "target", GM("Target mode: click a creature to target it (or not), drag a box to target every creature in it (Shift adds); with the selected creature, else yours (the GM's: whose turn it is)")],
              ["template", "template", "Area template: pick a shape and drag it out on the map; creatures inside become your targets [T]"],
            ] as const
          ).map(([id, icon, title]) => (
            <button key={id} type="button" className={tool === id ? "tool on" : "tool"} role="radio" aria-checked={tool === id} aria-label={title} title={id === "draw" && !gm && map.settings?.playerDrawing === false ? "Drawing is off on this map (the GM's)" : title} data-tool={id} disabled={id === "draw" && !gm && map.settings?.playerDrawing === false} onClick={() => {
              setTool(id);
              if (id !== "pan") {
                setEditTool(null);
                setPending([]);
              }
            }}>
              <Icon name={icon} />
            </button>
          ))}

          {tool === "template" ? (
            <span className="draw-shapes" role="radiogroup" aria-label="Template shape">
              {(
                [
                  ["circle", "Circle (a sphere, a radius): drag from its centre", "M10 3a7 7 0 1 0 .01 0Z"],
                  ["cone", "Cone: drag from its point the way it goes", "M3 10 17 4v12Z"],
                  ["line", "Line (5 feet wide): drag from where it starts", "M3 9h14v2H3Z"],
                  ["square", "Square (a cube): drag from its centre", "M4 4h12v12H4z"],
                ] as const
              ).map(([id, name, glyph]) => (
                <button key={id} type="button" role="radio" aria-checked={tplShape === id} className={tplShape === id ? "tool on" : "tool"} title={name} aria-label={name.split(":")[0]} data-template-shape={id} onClick={() => setTplShape(id)}>
                  <svg viewBox="0 0 20 20" width="18" height="18" aria-hidden="true">
                    <path d={glyph} fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" />
                  </svg>
                </button>
              ))}
              {(gm || gmSeat) && (map.templates?.length ?? 0) > 0 ? (
                <button type="button" className="tool" data-action="clear-templates" aria-label="Clear every template" title="Clear every template on this map" onClick={() => actions.template?.("clear")}>
                  <Icon name="trash" />
                </button>
              ) : null}
            </span>
          ) : null}
          {tool === "draw" ? (
            <span className="draw-shapes" role="radiogroup" aria-label="What to draw">
              {DRAW_SHAPES.map((item) => (
                <button key={item.id} type="button" role="radio" aria-checked={drawShape === item.id} className={drawShape === item.id ? "tool on" : "tool"} title={item.name} aria-label={item.name} data-draw-shape={item.id} onClick={() => {
                  setDrawShape(item.id);
                  try {
                    window.localStorage.setItem("kraken-draw-shape", item.id);
                  } catch {
                    /* this visit only */
                  }
                }}>
                  <svg viewBox="0 0 20 20" width="18" height="18" aria-hidden="true">
                    <path d={item.glyph} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
                  </svg>
                </button>
              ))}
              <button type="button" className={fadeMode ? "tool on" : "tool"} aria-pressed={fadeMode} data-action="pointer-mode" title={fadeMode ? "Pointer: what you draw now fades after a few seconds (click: drawings that stay)" : "Drawings stay (click: a pointer that fades after a few seconds)"} aria-label="Pointer (fades)" onClick={() => setFadeMode((on) => !on)}>
                <Icon name="target" size={16} />
              </button>
            </span>
          ) : null}
          {tool === "draw" ? (
            <span className="draw-colors" aria-label="Line colour">
              <button type="button" className={drawColor === null ? "swatch mine on" : "swatch mine"} title="Your own colour" aria-label="Your own colour" onClick={() => setDrawColor(null)}>
                ●
              </button>
              {DRAW_COLORS.map((color) => (
                <button key={color} type="button" className={drawColor === color ? "swatch on" : "swatch"} style={{ background: color }} aria-label={`Colour ${color}`} data-color={color} onClick={() => setDrawColor(color)} />
              ))}
            </span>
          ) : null}
          {gm && (map.deathMarkers?.length ?? 0) > 0 ? (
            <button type="button" className="tool" data-action="clear-death-markers" aria-label="Clear the death markers" title="Clear the death markers on this map (right-click one to remove just it)" onClick={() => actions.clearDeathMarkers?.()}>
              <svg viewBox="0 0 20 20" width="18" height="18" aria-hidden="true"><path d="M10 3c-4 0-6 3-6 6 0 2 1 3 2 4v2h8v-2c1-1 2-2 2-4 0-3-2-6-6-6Zm-2.5 6a1.2 1.4 0 1 0 0.1 0Zm5 0a1.2 1.4 0 1 0 0.1 0ZM3 17l14-14" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" /></svg>
            </button>
          ) : null}
          {gm && (map.drawings?.length ?? 0) > 0 ? (
            <button type="button" className="tool" data-action="clear-drawings" aria-label="Clear every drawing" title="Clear every drawing" onClick={actions.clearDrawings}>
              <Icon name="trash" />
            </button>
          ) : null}
        </div>
        <div className="tool-group" role="group" aria-label="Targeting">
          {(
            [
              ["target-friend", "target-faction", { faction: "friend" }, "Target all friendlies: every creature on your side on this map (yourself too)"],
              ["target-foe", "target-faction", { faction: "foe" }, "Target all foes: every creature on the other side on this map"],
              ["target-clear-friend", "clear-targets", { faction: "friend" }, "Clear friendly targets"],
              ["target-clear-foe", "clear-targets", { faction: "foe" }, "Clear enemy targets"],
              ["target-clear", "clear-targets", {}, "Clear all targets"],
            ] as const
          ).map(([icon, action, extra, title]) => (
            <button key={icon} type="button" className="tool" data-action={icon} aria-label={title.split(":")[0]} title={title} onClick={() => actions.ct(action, { id: targeterId(), ...extra })}>
              <Icon name={icon} />
            </button>
          ))}
        </div>
        {gm || gmSeat ? (
          <div className="tool-group">
            <button type="button" className="tool" data-action="map-share" aria-label="Share with players" title="Share with players: the map opens on every player's screen, even where it was closed" onClick={() => actions.shareMap?.()}>
              <Icon name="share" />
            </button>
            <ShareWith players={((actions as unknown as { players?: { name: string; role: string }[] }).players ?? []).filter((seat) => seat.role === "player").map((seat) => seat.name)} onShare={(to) => actions.shareMap?.(to)} />
            <button type="button" className={pinsShown ? "tool on" : "tool"} data-action="map-pins" aria-pressed={pinsShown} aria-label="Pins" title={pinsShown ? "Pins shown (the map's shortcuts to its story and encounters): click to hide them" : "Pins hidden: click to show the map's shortcuts"} onClick={() => (setPinsShown(!pinsShown), keepFlag("kraken-map-pins", !pinsShown))}>
              <Icon name="flag" />
            </button>
            <button type="button" className={settingsOpen ? "tool on" : "tool"} data-action="scene-settings" aria-pressed={settingsOpen} aria-label="Scene" onClick={() => setSettingsOpen(!settingsOpen)} title="Scene: lighting, players, grid and weather">
              <Icon name="settings" />
            </button>
            <button
              type="button"
              className="tool"
              data-action="add-light"
              aria-label="Add light"
              title="Put a torch-bright light in the middle of the view; drag it, right-click to change it"
              onClick={() => {
                const center = viewCenter();
                if (center) actions.placeLight({ x: center.x, y: center.y, preset: "torch", color: "#FFB347" });
              }}
            >
              <Icon name="sun" />
            </button>
            <button type="button" className={map.sight ? "tool on" : "tool"} data-action="sight" aria-pressed={map.sight} aria-label={map.sight ? "Line of sight on (click to reveal whole map)" : "Whole map revealed (click to restore line of sight)"} onClick={() => actions.setSight(!map.sight)} title={map.sight ? "Line of sight on: map stays black until tokens are placed, and players only see what their tokens see. Click to reveal the whole map to players." : "Whole map revealed to players: click to restore line of sight and blackout."}>
              {/* Walls, not an eye: the eye is the player vision preview (the map window's corner), a different thing. */}
              <Icon name="walls" />
            </button>
            <button type="button" className={map.locked ? "tool on" : "tool"} data-action="lock" aria-pressed={map.locked} aria-label={map.locked ? "Movement locked" : "Lock movement"} onClick={() => actions.setLocked(!map.locked)} title={map.locked ? "Movement locked: players cannot move their tokens (click to unlock)" : "Lock movement: click to prevent players from moving their tokens"}>
              <Icon name={map.locked ? "footprints-locked" : "footprints"} />
            </button>
          </div>
        ) : map.locked ? (
          <span className="lock-note" title={GM("The GM has locked token movement")}>
            <Icon name="lock" size={14} /> Movement locked
          </span>
        ) : null}
      </div>
      ) : null}
      </HeadTools>
    </>
  );
}

// FG's share with chosen players: the map opens for those ticked alone (the others see none).
function ShareWith({ players, onShare }: { players: string[]; onShare: (to: string[]) => void }) {
  const [chosen, setChosen] = useState<string[]>([]);
  if (!players.length) return null;
  return (
    <details className="tool-share-with">
      <summary className="tool" aria-label="Share with chosen players" title="Share with chosen players">
        <Icon name="share" size={14} />
        <small>…</small>
      </summary>
      <div className="tool-share-list" role="group" aria-label="Share with">
        {players.map((name) => (
          <label key={name}>
            <input type="checkbox" checked={chosen.includes(name)} onChange={(event) => setChosen((list) => (event.target.checked ? [...list, name] : list.filter((item) => item !== name)))} /> {name}
          </label>
        ))}
        <button type="button" data-action="map-share-to" disabled={!chosen.length} onClick={(event) => {
          onShare(chosen);
          (event.currentTarget.closest("details") as HTMLDetailsElement | null)?.removeAttribute("open");
        }}>
          Share with them
        </button>
      </div>
    </details>
  );
}
