import { memo } from "react";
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
  const { gm, map, actions, gmSeat, readAloud, onReadAloudDone, calendar, scene } = model.table;
  const { viewport } = model.gestures;
  const { panning } = model.viewport;
  const { settingsOpen, setSettingsOpen, ctrlHeld } = model.panels;
  const { units } = model.layers;
  const { worldAt, viewCenter } = model.art;
  const { pointerMode } = model.play;
  return (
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
  );
}
