import { useState } from "react";
import type { MapEditorProps } from "./editor/editorTypes";
import { PromoteFixesModal } from "../books/PromoteFixesModal";
import { TextTab } from "./editor/TextTab";
import { useWallOptions, WallTab } from "./editor/WallTab";
import { editorToolButton } from "./editor/toolButton";
import { LightTab } from "./editor/LightTab";
import { GridTab } from "./editor/GridTab";
import { PaintTab } from "./editor/PaintTab";
import { FxTab } from "./editor/FxTab";
import { ImagesTab } from "./editor/ImagesTab";
import { RegionsTab } from "./editor/RegionsTab";

export type { EditTab, EditTool, RegionDraft, PaintStyle, LabelStyle } from "./editor/editorTypes";
export { LABEL_FONTS } from "./editor/TextTab";
export { WALL_KIND_INFO, kindColor } from "./editor/WallTab";
export { placePicture } from "./editor/ImagesTab";

export function MapEditor(props: MapEditorProps) {
  const { map, tab, setTab, tool, setTool, actions, modulePlaytest, bookFixFlags, setBookFixFlag, inspectBookFixes, applyBookFixes } = props;
  const [promoteOpen, setPromoteOpen] = useState(false);
  const wallOptions = useWallOptions();
  const toolButton = editorToolButton(props);
  const bookModule = map.frame?.module || "";
  const activeFixLayer: "walls" | "lights" | "settings" | "regions" | null =
    tab === "walls" ? "walls" : tab === "lights" ? "lights" : tab === "grid" ? "settings" : tab === "regions" ? "regions" : null;
  const flaggedLayers = (() => {
    if (!bookFixFlags || !map.sceneId || !bookModule) return [];
    for (const [bKey, entry] of Object.entries(bookFixFlags)) {
      if (bKey === bookModule || bKey.toLowerCase() === bookModule.toLowerCase()) return entry.maps?.[map.sceneId] ?? [];
    }
    return [];
  })();
  const layerFlagged = Boolean(activeFixLayer && flaggedLayers.includes(activeFixLayer));
  return (
    <aside className="map-editor" aria-label="Map editor" onPointerDown={(event) => event.stopPropagation()} onWheel={(event) => event.stopPropagation()}>
      <header className="me-head">
        <b>Map editor</b>
        <button type="button" className="me-close" aria-label="Close the map editor" onClick={props.onClose}>
          ×
        </button>
      </header>
      {modulePlaytest && bookModule && map.sceneId && inspectBookFixes && applyBookFixes ? (
        <div
          className="me-playtest-bar"
          data-map-playtest-bar
          style={{ display: "flex", alignItems: "center", gap: 6, padding: "5px 8px", borderBottom: "1px solid var(--edge, #4a3b2a)", background: "rgba(212,168,87,0.08)", fontSize: 11 }}
        >
          <span style={{ color: "var(--accent, #e5bf73)", fontWeight: 600 }}>Playtest</span>
          {activeFixLayer && setBookFixFlag ? (
            <button
              type="button"
              className={layerFlagged ? "ghost on" : "ghost"}
              data-action="map-flag-fix"
              aria-pressed={layerFlagged}
              title={`Flag this map's ${activeFixLayer} changes as a fix for ${bookModule}`}
              style={{ fontSize: 11, padding: "2px 7px" }}
              onClick={() => void setBookFixFlag({ book: bookModule, kind: "map", key: map.sceneId!, layer: activeFixLayer, on: !layerFlagged })}
            >
              {layerFlagged ? `★ ${activeFixLayer} flagged` : `☆ Flag ${activeFixLayer}`}
            </button>
          ) : null}
          <button
            type="button"
            className="ghost"
            data-action="map-promote-fixes"
            title={`Review & promote structural fixes back into ${bookModule}`}
            style={{ fontSize: 11, padding: "2px 7px", marginLeft: "auto" }}
            onClick={() => setPromoteOpen(true)}
          >
            Promote fixes…
          </button>
        </div>
      ) : null}
      {promoteOpen && bookModule && inspectBookFixes && applyBookFixes ? (
        <PromoteFixesModal
          session={{ inspectBookFixes, applyBookFixes }}
          bookId={bookModule}
          bookTitle={bookModule}
          focusSceneId={map.sceneId ?? undefined}
          onClose={() => setPromoteOpen(false)}
        />
      ) : null}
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

      {tab === "walls" ? <WallTab {...props} options={wallOptions} /> : null}
      {tab === "lights" ? <LightTab {...props} /> : null}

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

      {tab === "grid" ? <GridTab {...props} /> : null}
      {tab === "regions" ? <RegionsTab {...props} /> : null}
    </aside>
  );
}

// Select (click one thing) and Box (drag a box round many), on every tab: walls, doors, windows,
// lights, traps and other regions, pins and text, and effects' painted areas. Drag anything picked to
// move all of it; arrow keys or these arrows nudge it. The map picture stays where it is.
function PickBar(props: MapEditorProps) {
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
