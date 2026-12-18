import { MapLabels, MapTiles } from "./MapArtwork";
import { cssRect, cssX, cssY } from "../../ui/pageZoom";
import { tilesInView, type MapTile as PictureTile } from "../mapTiles";
import { DeathMarkerArt } from "./DeathMarkerArt";
import { Lighting } from "../Lighting";
import { FogOfWar } from "../FogOfWar";
import { SceneGraphics } from "../SceneOverlay";
import { coveredSquares, outline, toPixels } from "../../../shared/actions/areas.mjs";
import { DarknessAreas } from "../DarknessAreas";
import { MoveRequestGhosts, RegionShapes, RevealedTraps, TokenPaths } from "../MovePlay";
import { MapSoundMarkers } from "../MapSounds";
import { MapVideo } from "../MapVideo";
import { EMPTY_INTERIORS, EMPTY_SEEING } from "./MapEffects";
import type { MapModel } from "./useMapModel";
import { capture } from "./mapTools";
import { MapMoveAndDraw } from "./MapMoveAndDraw";
import { MapDoorsAndLights } from "./MapDoorsAndLights";
import { EditorOverlay } from "./EditorOverlay";
import { MapTokenLayer } from "./MapTokenLayer";
import { EncounterPlacementLayer } from "./EncounterPlacementLayer";
import { MapFeedback } from "./MapFeedback";

export function MapWorld({ model }: { model: MapModel }) {
  const { gm, map, actions, templateAsk, me, gmSeat, scene } = model.table;
  const { tool } = model.links;
  const { editorOpen, editTab, editTool, tplMove, setTplMove } = model.editor;
  const { viewport } = model.gestures;
  const { camera, vpSize, natural, setNatural, imageFailed, setImageFailed, linesShown } = model.viewport;
  const { settingsOpen } = model.panels;
  const { frame, size, sizeY, gridSettings, gridStroke, gridPreview, drawSquare, vertical, horizontal, gridDash, hexPath } = model.grid;
  const { wallsShown, backdrop, strokeWidth, units, tokens, doorStates, vision, exploredPolygons, tileSet, videoMap,
    setVideoStill, lightingImage } = model.layers;
  const { worldAt, diagonal } = model.art;
  const { picking } = model.selection;
  const { gridInfo, askedShape, draggedShape } = model.play;
  return (
    <div
      className="world"
      data-scale={camera.scale}
      style={{
        width: frame.worldWidth,
        height: frame.worldHeight,
        background: scene.backgroundColor,
        transform: `translate(${camera.x}px, ${camera.y}px) scale(${camera.scale})`,
      }}
    >
      {scene.imageUrl && !imageFailed && tileSet && tileSet.levels.length > 0 && natural ? (
        (() => {
          // The tiles in view, at the zoom's detail, over the whole map at its coarsest (no gaps while they decode).
          const bx = backdrop.width / tileSet.width;
          const by = backdrop.height / tileSet.height;
          const rect = vpSize.w > 0 && vpSize.h > 0 ? { width: vpSize.w, height: vpSize.h } : cssRect(viewport.current);
          const toPicture = (sx: number, sy: number) => ({ x: ((sx - camera.x) / camera.scale - backdrop.left) / bx, y: ((sy - camera.y) / camera.scale - backdrop.top) / by });
          const a = toPicture(0, 0);
          const b = toPicture(rect?.width ?? 4000, rect?.height ?? 4000);
          const coarsest = tileSet.levels[0].tiles;
          const shown = tilesInView(tileSet, camera.scale * bx, { left: a.x, top: a.y, right: b.x, bottom: b.y });
          const place = (tile: PictureTile) => ({ left: backdrop.left + tile.x * bx, top: backdrop.top + tile.y * by, width: tile.width * bx, height: tile.height * by });
          return (
            <div className="map-picture" data-width={tileSet.width} data-height={tileSet.height} data-ready={tileSet.done ? "true" : "false"} data-tiles={shown.length} aria-label={scene.name}>
              {coarsest.map((tile) => (
                <img key={`c${tile.x},${tile.y}`} className="map-tile-under" src={tile.url} alt="" draggable={false} decoding="async" style={place(tile)} />
              ))}
              {shown.filter((tile) => tile.level > 0).map((tile) => (
                <img key={`${tile.level}:${tile.x},${tile.y}`} src={tile.url} alt="" draggable={false} decoding="async" style={place(tile)} />
              ))}
            </div>
          );
        })()
      ) : null}
      {scene.imageUrl && !imageFailed && tileSet?.done && tileSet.levels.length === 0 ? (
        <img
          src={scene.imageUrl}
          decoding="async"
          alt={scene.name}
          draggable={false}
          style={{ left: backdrop.left, top: backdrop.top, width: backdrop.width, height: backdrop.height }}
          onLoad={(event) => setNatural({ width: event.currentTarget.naturalWidth, height: event.currentTarget.naturalHeight })}
          onError={() => setImageFailed(true)}
        />
      ) : null}
      {videoMap && scene.imageUrl && !imageFailed ? <MapVideo url={scene.imageUrl} name={scene.name} rect={backdrop} onNatural={setNatural} onStill={setVideoStill} onFailed={() => setImageFailed(true)} /> : null}
      <MapTiles model={model} level="below" />
      {drawSquare && size > 0 && sizeY > 0 ? (
        <svg
          className="grid"
          width={scene.width}
          height={scene.height}
          viewBox={`0 0 ${scene.width} ${scene.height}`}
          style={{ left: frame.padX, top: frame.padY }}
        >
          <defs>
            <pattern
              id={`sq-grid-${scene.id.replace(/[^a-zA-Z0-9_-]/g, "_")}`}
              x={vertical[0] ?? 0}
              y={horizontal[0] ?? 0}
              width={size}
              height={sizeY}
              patternUnits="userSpaceOnUse"
            >
              <path
                d={`M ${size} 0 L 0 0 0 ${sizeY}`}
                fill="none"
                stroke={gridPreview?.drawn ? "rgba(255, 200, 96, 0.72)" : gridStroke}
                strokeWidth={strokeWidth * (gridSettings.thickness ?? 1)}
                strokeDasharray={gridDash}
              />
            </pattern>
          </defs>
          <rect width={scene.width} height={scene.height} fill={`url(#sq-grid-${scene.id.replace(/[^a-zA-Z0-9_-]/g, "_")})`} />
        </svg>
      ) : null}
      {hexPath ? (
        <svg className="grid hex" width={frame.worldWidth} height={frame.worldHeight} viewBox={`0 0 ${frame.worldWidth} ${frame.worldHeight}`} style={{ left: 0, top: 0 }} data-grid="hex">
          <defs>
            <clipPath id="hex-clip">
              <rect x={frame.padX} y={frame.padY} width={scene.width} height={scene.height} />
            </clipPath>
          </defs>
          <path d={hexPath} fill="none" stroke={gridPreview?.drawn ? "rgba(255, 200, 96, 0.72)" : gridStroke} strokeWidth={strokeWidth * (gridSettings.thickness ?? 1)} strokeDasharray={gridDash} clipPath="url(#hex-clip)" />
        </svg>
      ) : null}
      <SceneGraphics
        worldWidth={frame.worldWidth}
        worldHeight={frame.worldHeight}
        walls={gm ? wallsShown : []}
        lights={[]}
        tokens={[]}
        markers={gm ? scene.markers : []}
        // The map file's own regions, only until the table has its copy of them (seeded from these on
        // first open): after that the table's regions are drawn (RegionShapes), moved and removed, and
        // drawing the file's too left a stale box where a moved region had been.
        regions={gm && !(map.sceneId === scene.id && Array.isArray(map.regions)) ? scene.regions : []}
        scale={camera.scale}
        showWalls={linesShown}
        showLights={false}
        showCreatures={false}
        doorStates={doorStates}
        onToggleDoor={(wallId) => actions.setDoor(wallId)}
        doorsInert={Boolean((gm && editorOpen && editTab === "walls" && editTool) || picking)}
      />
      <MapLabels model={model} level="lit" />
      {map.sceneId === scene.id ? (
        <Lighting
          width={frame.worldWidth}
          height={frame.worldHeight}
          darkness={map.darkness}
          ambient={map.ambient ?? null}
          interiors={map.interiors ?? EMPTY_INTERIORS}
          lights={map.lights}
          seeing={gm ? EMPTY_SEEING : map.seeing}
          gm={gm}
          twilight={!gm && Boolean(map.twilight)}
          image={lightingImage}
        />
      ) : null}
      <MapTiles model={model} level="unlit" />
      {map.sceneId === scene.id ? <DarknessAreas areas={map.darkAreas} through={map.trueSeeing} gm={gm} width={frame.worldWidth} height={frame.worldHeight} /> : null}
      <MapLabels model={model} level="above" />
      {map.mask?.on ? (
        // FG's mask: black for players but where revealed; a tint for the GM.
        <svg className={gm ? "overlay mask-overlay gm" : "overlay mask-overlay"} width={frame.worldWidth} height={frame.worldHeight} viewBox={`0 0 ${frame.worldWidth} ${frame.worldHeight}`} data-mask={map.mask.shapes.length}>
          <defs>
            <mask id="kraken-map-mask">
              <rect x={0} y={0} width={frame.worldWidth} height={frame.worldHeight} fill="white" />
              {map.mask.shapes.map((shape) =>
                shape.width ? (
                  <polyline key={shape.id} points={(shape.points.length === 2 ? [...shape.points, ...shape.points] : shape.points).join(" ")} fill="none" stroke={shape.mode === "reveal" ? "black" : "white"} strokeWidth={shape.width} strokeLinecap="round" strokeLinejoin="round" />
                ) : (
                  <polygon key={shape.id} points={shape.points.join(" ")} fill={shape.mode === "reveal" ? "black" : "white"} />
                ),
              )}
            </mask>
          </defs>
          <rect x={0} y={0} width={frame.worldWidth} height={frame.worldHeight} fill={gm ? "rgba(120, 20, 160, 0.35)" : "#000"} mask="url(#kraken-map-mask)" />
        </svg>
      ) : null}
      <EditorOverlay model={model} />
      <MapDoorsAndLights model={model} />
      {(map.templates?.length ?? 0) > 0 || askedShape || draggedShape ? (
        <svg className="overlay templates" width={frame.worldWidth} height={frame.worldHeight} viewBox={`0 0 ${frame.worldWidth} ${frame.worldHeight}`} aria-label="Area templates">
          {[...(map.templates ?? []).map((template) => {
            const moving = tplMove && tplMove.id === template.id;
            return { ...template, ...(moving ? { x: tplMove.x, y: tplMove.y, angle: tplMove.angle } : {}), key: template.id, live: true };
          }), ...(askedShape ? [{ ...askedShape, width: askedShape.width ?? 5, key: "aim", live: false }] : []), ...(draggedShape ? [{ ...draggedShape, key: "drag", live: false }] : [])].map((template) => {
            const shape = toPixels(template, size, gridInfo.feetPerSquare);
            const mine = gm || gmSeat || template.key === "aim" || template.key === "drag" || ("by" in template && template.by === me);
            return (
              <g key={template.key} className={template.live ? "area-template" : "area-template aiming"} data-template={template.live ? template.key : undefined} data-shape={template.shape} style={{ color: template.color }}>
                {gridInfo.gridless
                  ? null
                  : coveredSquares(shape, gridInfo, 900).map((cell, index) => <rect key={index} className="area-square" x={cell.x - size / 2} y={cell.y - sizeY / 2} width={size} height={sizeY} />)}
                <path
                  className="area-outline"
                  d={outline(shape)}
                  style={{ pointerEvents: template.live && mine ? "all" : "none", cursor: template.live && mine ? "grab" : undefined, strokeWidth: Math.max(2, 2.5 / camera.scale) }}
                  onPointerDown={
                    template.live && mine
                      ? (event) => {
                          if (event.button !== 0 || templateAsk || tool === "template" || (gm && editorOpen && editTool)) return;
                          const point = worldAt(cssX(event.clientX), cssY(event.clientY));
                          if (!point) return;
                          event.stopPropagation();
                          capture(viewport.current!, event.pointerId);
                          setTplMove({
                            pointerId: event.pointerId,
                            id: template.key,
                            start: point,
                            origX: template.x,
                            origY: template.y,
                            origAngle: template.angle ?? 0,
                            rotate: event.shiftKey && (template.shape === "cone" || template.shape === "line"),
                            x: template.x,
                            y: template.y,
                            angle: template.angle ?? 0,
                          });
                        }
                      : undefined
                  }
                >
                  {template.live ? <title>{`${template.label || "Template"}${mine ? " (drag to move, Shift+drag to rotate, right-click to remove)" : ""}`}</title> : null}
                </path>
                {template.label ? (
                  // A circle's or square's name goes under it: effects on tokens inside (Sleep's Zzz) drift upwards.
                  <text
                    className="area-label"
                    x={shape.x}
                    y={template.shape === "circle" || template.shape === "square" ? shape.y + shape.size * (template.shape === "square" ? 0.5 : 1) + 6 / camera.scale : shape.y - 8 / camera.scale}
                    dominantBaseline={template.shape === "circle" || template.shape === "square" ? "hanging" : undefined}
                    style={{ fontSize: Math.max(12, 13 / camera.scale) }}
                  >
                    {template.label}
                  </text>
                ) : null}
              </g>
            );
          })}
        </svg>
      ) : null}
      {(map.deathMarkers?.length ?? 0) > 0 ? (
        <svg className="overlay death-markers" width={frame.worldWidth} height={frame.worldHeight} viewBox={`0 0 ${frame.worldWidth} ${frame.worldHeight}`}>
          {(map.deathMarkers ?? []).map((marker) => {
            const span = size * marker.size * 1.15;
            return (
              <g key={marker.id} onContextMenu={(event) => {
                  if (!gm) return;
                  event.preventDefault();
                  event.stopPropagation();
                  actions.removeDeathMarker?.(marker.id);
                }} data-death-marker={marker.id} data-marker-set={marker.set} transform={`translate(${marker.x - span / 2} ${marker.y - span / 2}) scale(${span / 100}) rotate(${marker.rotation} 50 50)`}>
                {gm ? <title>{`${marker.name || "A creature"} died here. Right-click to remove`}</title> : marker.name ? <title>{marker.name}</title> : null}
                <DeathMarkerArt set={marker.set} variant={marker.variant} />
              </g>
            );
          })}
        </svg>
      ) : null}
      {gm ? (
        <RegionShapes
          regions={map.regions}
          width={frame.worldWidth}
          height={frame.worldHeight}
          scale={camera.scale}
          reveal={(id, on) => actions.trap?.("reveal", { region: id, on })}
          triggerTeleport={(id) =>
            actions.region?.("trigger", {
              id,
              ...(model.gestures.picked.length > 1 ? { tokenIds: model.gestures.picked } : {}),
              ...(model.gestures.selected ? { fallbackTokenIds: [model.gestures.selected] } : {}),
            })
          }
        />
      ) : (
        <RevealedTraps traps={map.traps} width={frame.worldWidth} height={frame.worldHeight} scale={camera.scale} />
      )}
      {gm && (settingsOpen || (editorOpen && editTab === "lights")) ? <MapSoundMarkers sounds={map.mapSounds} perFoot={size / (scene.grid.distance > 0 ? scene.grid.distance : 5)} width={frame.worldWidth} height={frame.worldHeight} scale={camera.scale} /> : null}
      <TokenPaths tokens={tokens} scene={scene} diagonal={diagonal} units={units} terrain={map.terrain} width={frame.worldWidth} height={frame.worldHeight} scale={camera.scale} />
      <MoveRequestGhosts requests={map.moveRequests} tokens={tokens} width={frame.worldWidth} height={frame.worldHeight} scale={camera.scale} />
      <MapTokenLayer model={model} />
      <EncounterPlacementLayer model={model} />
      <MapTiles model={model} level="above" />
      <MapMoveAndDraw model={model} />
      <MapFeedback model={model} />
      {vision ? (
        <FogOfWar width={frame.worldWidth} height={frame.worldHeight} softness={Math.max(4, size * 0.22)} explored={exploredPolygons} vision={vision} />
      ) : null}
    </div>
  );
}
