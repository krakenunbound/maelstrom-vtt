import { memo, useEffect, useState } from "react";
import { Icon } from "../ui/icons";
import { ReadAloudBubble } from "../books/ReadAloudBubble";
import { SceneSettings } from "./SceneSettings";
import { MapSoundsPanel } from "./MapSounds";
import { EncounterPlacer } from "./EncounterPlacer";
import { MapEffects } from "./map/MapEffects";
import type { MapViewProps } from "./map/mapTypes";
import { useMapModel } from "./map/useMapModel";
import { MapWorld } from "./map/MapWorld";
import { MapTray } from "./map/MapTray";
import { MapToolbar } from "./map/MapToolbar";
import { touchHandlers } from "./map/touch";
import { pointerDownHandlers } from "./map/pointerDown";
import { pointerMotionHandlers } from "./map/pointerMotion";
import { mapDropHandlers } from "./map/dropHandlers";
import { MapMenus } from "./map/MapMenus";
import { MapStatus, MapApprovals } from "./map/MapStatus";
import { MapEditorPanel } from "./map/MapEditorPanel";

export type { MapScene, MapActions, DrawShape } from "./map/mapTypes";
export { forgetView, focusView } from "./map/camera";
export { DeathMarkerArt } from "./map/DeathMarkerArt";

// Drawn again only when what it shows changes (its scene, the map, the records,
// pings, targets), not on every chat line or roll: the table's busiest parts
// (walls, lighting, animated tokens) live here.
export const MapView = memo(MapViewInner);

function MapViewInner(props: MapViewProps) {
  const model = useMapModel(props);
  const { gm, map, actions, gmSeat, imageTools, readAloud, onReadAloudDone, calendar, scene } = model.table;
  const { tool, setTool } = model.links;
  const { editorOpen, setEditorOpen, editTool, setEditTool, setPending, setHover } = model.editor;
  const { viewport, selected } = model.gestures;
  const { panning } = model.viewport;
  const { settingsOpen, setSettingsOpen, ctrlHeld, pinsShown, setPinsShown } = model.panels;
  const { fit } = model.navigation;
  const { units } = model.layers;
  const { worldAt, viewCenter } = model.art;
  const { pointerMode } = model.play;
  const [extras, setExtras] = useState(false);
  const [expanded, setExpanded] = useState(false);
  useEffect(() => {
    setExtras(false);
    setExpanded(false);
  }, [scene.id]);
  useEffect(() => {
    if (!expanded) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setExpanded(false);
    };
    const view = viewport.current?.ownerDocument.defaultView ?? window;
    view.addEventListener("keydown", onKey);
    return () => view.removeEventListener("keydown", onKey);
  }, [expanded, viewport]);
  function lockImage() {
    setEditorOpen(false);
    setEditTool(null);
    setPending([]);
    setHover(null);
    setTool("pan");
  }
  return (
    <>
      {imageTools ? (
        <div className="image-strip" data-image-window={scene.name} data-expanded={expanded || undefined}>
          <div role="toolbar" aria-label="Picture">
            {imageTools.main}
            <button
              type="button"
              data-action="image-full"
              aria-pressed={expanded}
              aria-label={expanded ? "Restore window" : "Full screen"}
              title={expanded ? "Restore window (Esc)" : "Full screen"}
              onClick={() => {
                const view = viewport.current?.ownerDocument.defaultView;
                if (view && view !== window && window.kraken?.popOutMaximize) {
                  void window.kraken.popOutMaximize(view.name).then((maximized) => setExpanded(Boolean(maximized)));
                  return;
                }
                setExpanded(!expanded);
              }}
            >
              <Icon name="fit" size={17} />
            </button>
            <button
              type="button"
              data-action="map-tools"
              title={extras ? "Hide image tools" : "Show image tools"}
              aria-label="Image tools"
              aria-expanded={extras}
              disabled={Boolean(map.testing)}
              onClick={() => {
                if (extras) {
                  lockImage();
                  if (map.previewing) actions.visionPreview?.(false);
                }
                setExtras(!extras);
              }}
            >
              <Icon name="chevron-down" size={16} />
            </button>
          </div>
          {extras ? (
            <div role="toolbar" aria-label="Picture tools">
              <button type="button" title="Fit picture" aria-label="Fit picture" onClick={fit}>
                <Icon name="locate" size={16} />
              </button>
              {(
                [
                  ["pan", "hand", "Pan"],
                  ["ping", "ping", "Ping"],
                  ["draw", "pen", "Draw"],
                  ["erase", "eraser", "Erase"],
                ] as const
              ).map(([id, icon, label]) => (
                <button
                  key={id}
                  type="button"
                  data-tool={id}
                  aria-label={label}
                  title={label}
                  aria-pressed={tool === id && !editTool}
                  onClick={() => {
                    setTool(id);
                    setEditTool(null);
                    setPending([]);
                  }}
                >
                  <Icon name={icon} size={16} />
                </button>
              ))}
              <button type="button" data-action="map-pins" aria-label="Pins" title="Show or hide pins" aria-pressed={pinsShown} onClick={() => setPinsShown(!pinsShown)}>
                <Icon name="flag" size={16} />
              </button>
              <button
                type="button"
                data-action="vision-preview"
                aria-label="Player vision preview"
                title="Preview player vision"
                aria-pressed={Boolean(map.previewing)}
                disabled={Boolean(map.testing)}
                onClick={() => actions.visionPreview?.(!map.previewing, !map.previewing && selected ? selected : "")}
              >
                <Icon name="eye" size={16} />
              </button>
              <button
                type="button"
                data-action="map-editor"
                title={editorOpen ? "Lock image" : "Unlock to edit"}
                aria-label={editorOpen ? "Lock image" : "Unlock to edit"}
                aria-pressed={editorOpen}
                disabled={!gm}
                onClick={() => (editorOpen ? lockImage() : setEditorOpen(true))}
              >
                <Icon name={editorOpen ? "unlock" : "lock"} size={16} />
              </button>
            </div>
          ) : null}
          {gm && editorOpen ? (
            <div role="toolbar" aria-label="Map actions">
              {imageTools.editor}
            </div>
          ) : null}
        </div>
      ) : null}
      <div
        className={panning ? "viewport dragging" : "viewport"}
        data-ctrl={ctrlHeld ? "1" : undefined}
        ref={viewport}
        tabIndex={-1}
        data-pointer={pointerMode}
        data-scene={scene.name}
        data-gm={gm ? "true" : "false"}
        data-sight={map.sight ? "on" : "off"}
        onContextMenu={(event) => event.preventDefault()}
        {...touchHandlers(model)}
        {...pointerDownHandlers(model)}
        {...pointerMotionHandlers(model)}
        {...mapDropHandlers(model)}
      >
        <MapWorld model={model} />

        <MapEffects model={model} />

        <MapMenus model={model} />

        {settingsOpen && (gm || gmSeat) ? (
          <SceneSettings
            map={map}
            calendar={calendar}
            gridDefaults={{ alpha: scene.grid.alpha, color: scene.grid.color }}
            onSettings={actions.updateSettings}
            onSight={actions.setSight}
            onLocked={actions.setLocked}
            onResetExplored={actions.resetExplored}
            onClose={() => setSettingsOpen(false)}
          >
            <MapSoundsPanel sounds={map.mapSounds ?? []} units={units} list={actions.soundList} act={actions.mapSound} viewCenter={viewCenter} />
          </SceneSettings>
        ) : null}

        <MapTray model={model} />

        <ReadAloudBubble now={readAloud} onDone={onReadAloudDone} />
        <MapToolbar model={model} />
        <EncounterPlacer worldAt={worldAt} gm={gmSeat} />
        <MapStatus model={model} />
        <MapEditorPanel model={model} />
        <MapApprovals model={model} />
      </div>
    </>
  );
}
