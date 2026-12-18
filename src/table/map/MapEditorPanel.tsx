import { cssRect } from "../../ui/pageZoom";
import { deferredPanel } from "../../ui/onDemand";
import { SceneLegend, type OverlayToken } from "../SceneOverlay";
import { PLAYER_SQUARE_PX } from "./camera";
import type { MapModel } from "./useMapModel";
import { NO_PICKS, pickCount } from "./selection";

const MapEditor = deferredPanel(() => import("../MapEditor").then(m => m.MapEditor));

export function MapEditorPanel({ model }: { model: MapModel }) {
  const { sceneIn, gm, map, actions, calendar, scene, modulePlaytest } = model.table;
  const { setTool } = model.links;
  const { editorOpen, setEditorOpen, editTab, setEditTab, editTool, setEditTool, wallKind, setWallKind, regionDraft,
    setRegionDraft, gridSnap, setGridSnap, picks, setPicks, pointSnap, setPointSnap, selectedWalls,
    setSelectedWalls, selectedLight, setSelectedLight, lightPreset, setLightPreset, lightStartOff,
    setLightStartOff, setPending, maskMode, setMaskMode, maskBrush, setMaskBrush, labelStyle, setLabelStyle,
    selectedLabel, paintStyle, setPaintStyle, selectedFx, setSelectedFx, selectedVfxProp, setSelectedVfxProp,
    fxBrush, setFxBrush, selectedTile, setSelectedTile, setHover } = model.editor;
  const { viewport } = model.gestures;
  const { gridLinked, setGridLinked } = model.templates;
  const { setCamera } = model.viewport;
  const { size } = model.grid;
  const { wallsShown } = model.layers;
  const { centeredOn } = model.navigation;
  const { viewCenter } = model.art;
  return (
    <>
      {gm && editorOpen && actions.wall && actions.mapUndo ? (
        <MapEditor
          map={map}
          calendar={calendar}
          tab={editTab}
          setTab={(next) => {
            setEditTab(next);
            setPending([]);
            setHover(null);
          }}
          tool={editTool}
          setTool={(next) => {
            setEditTool(next);
            setPending([]);
            if (next) setTool("pan");
            // A drawing tool lets go of the picked walls (else the next wall type picked would change them).
            if (next && next !== "select") setSelectedWalls([]);
            // Leaving Select and Box lets go of what they picked.
            if (next !== "pick" && next !== "marquee") setPicks(NO_PICKS);
          }}
          kind={wallKind}
          setKind={setWallKind}
          snap={gridSnap}
          setSnap={setGridSnap}
          gridLinked={gridLinked}
          setGridLinked={setGridLinked}
          pointSnap={pointSnap}
          setPointSnap={setPointSnap}
          selected={selectedWalls}
          setSelected={setSelectedWalls}
          picked={pickCount(picks)}
          clearPicks={() => setPicks(NO_PICKS)}
          nudgePicks={(dx, dy) => actions.wall?.("move-items", { ...picks, dx, dy })}
          selectedLight={selectedLight}
          setSelectedLight={setSelectedLight}
          focusLight={(target) => {
            const element = viewport.current;
            if (!element) return;
            setCamera((current) => centeredOn(cssRect(element), target, Math.max(current.scale, PLAYER_SQUARE_PX / size)));
          }}
          lightPreset={lightPreset}
          setLightPreset={setLightPreset}
          lightStartOff={lightStartOff}
          setLightStartOff={setLightStartOff}
          gridScene={scene.baseGrid ?? sceneIn.grid}
          maskMode={maskMode}
          setMaskMode={setMaskMode}
          maskBrush={maskBrush}
          setMaskBrush={setMaskBrush}
          labelStyle={labelStyle}
          setLabelStyle={setLabelStyle}
          paintStyle={paintStyle}
          setPaintStyle={setPaintStyle}
          selectedFx={selectedFx}
          setSelectedFx={setSelectedFx}
          selectedVfxProp={selectedVfxProp}
          setSelectedVfxProp={setSelectedVfxProp}
          fxBrush={fxBrush}
          setFxBrush={setFxBrush}
          selectedTile={selectedTile}
          setSelectedTile={setSelectedTile}
          viewCenter={() => viewCenter()}
          tilePictures={(refresh) => (actions.decalList ? actions.decalList("tile", refresh) : Promise.resolve([]))}
          tileUrl={(id) => (actions.decalUrl ? actions.decalUrl(id, "tile") : "")}
          regionDraft={regionDraft}
          setRegionDraft={setRegionDraft}
          pickedTokens={model.gestures.picked}
          selectedToken={model.gestures.selected}
          selectedLabel={selectedLabel}
          modulePlaytest={Boolean(modulePlaytest)}
          bookFixFlags={actions.bookFixFlags}
          setBookFixFlag={actions.setBookFixFlag}
          inspectBookFixes={actions.inspectBookFixes}
          applyBookFixes={actions.applyBookFixes}
          actions={{ tile: actions.tile ?? (() => undefined), fx: actions.fx ?? (() => undefined), clearDrawings: actions.clearDrawings, label: actions.label ?? (() => undefined), mapGroup: actions.mapGroup ?? (() => undefined), mask: actions.mask ?? (() => undefined), wall: actions.wall, setDoor: actions.setDoor, setDoorKind: actions.setDoorKind ?? (() => undefined), region: actions.region, mapUndo: actions.mapUndo, updateSettings: actions.updateSettings, updateLight: actions.updateLight, removeLight: actions.removeLight }}
          onClose={() => setEditorOpen(false)}
          summary={<SceneLegend walls={wallsShown} lights={map.lights} tokens={(map.tokens.length ? map.tokens : scene.tokens) as OverlayToken[]} markers={scene.markers} regions={scene.regions} />}
        />
      ) : null}
    </>
  );
}
