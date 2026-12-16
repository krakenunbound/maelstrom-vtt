import { cssRect } from "../../ui/pageZoom";
import { lazy, Suspense, useRef } from "react";
import type { MapSeeing, TableMap } from "../../session/useSession";
import { fxMaskStyle } from "../fxMask";
import { MapGrade, isGrade } from "../MapGrade";
import type { WeatherType } from "../Weather";
import type { MapModel } from "./useMapModel";

const CombatVfxLayer = lazy(() => import("../CombatVfxLayer"));

// three.js only loads when a scene has weather or active combat VFX/hazards.
export const EMPTY_INTERIORS: NonNullable<TableMap["interiors"]> = [];
export const EMPTY_SEEING: MapSeeing[] = [];
const Weather = lazy(() => import("../Weather").then((module) => ({ default: module.Weather })));

export function MapEffects({ model }: { model: MapModel }) {
  const { gm, map, actions, combatVfx, combatVfxOptions, scene } = model.table;
  const { editorOpen, editTab, selectedVfxProp, setSelectedVfxProp, vfxPropDrag } = model.editor;
  const { viewport } = model.gestures;
  const { camera, vpSize } = model.viewport;
  const { frame, fxMasks, size } = model.grid;
  const { backdrop, tokens, vision } = model.layers;
  const sceneProps = map.sceneId === scene.id ? (map.vfxProps ?? []) : [];
  const vfxMounted = useRef(false);
  if (combatVfx.length > 0 || sceneProps.length > 0) vfxMounted.current = true;
  return (
    <>
      {vfxMounted.current ? (
        <Suspense fallback={null}>
          <CombatVfxLayer
            camera={camera}
            sceneId={scene.id}
            gridSize={size}
            gridDistance={scene.grid.distance || 5}
            events={combatVfx}
            mapVfxProps={sceneProps}
            vision={vision}
            tableOptions={combatVfxOptions}
            sampleOrigin={tokens[0] ? { x: tokens[0].x, y: tokens[0].y } : { x: frame.worldWidth * 0.38, y: frame.worldHeight * 0.5 }}
            sampleTarget={tokens[1] ? { x: tokens[1].x, y: tokens[1].y } : tokens[0] ? { x: tokens[0].x + size * 3, y: tokens[0].y } : { x: frame.worldWidth * 0.62, y: frame.worldHeight * 0.5 }}
          />
        </Suspense>
      ) : null}
      {gm && editorOpen && editTab === "fx" && (map.vfxProps?.length ?? 0) > 0 ? (
        <svg
          className="overlay vfx-prop-handles"
          style={{ position: "absolute", inset: 0, width: "100%", height: "100%", pointerEvents: "none", zIndex: 14 }}
          aria-label="Animated hazard handles"
        >
          {(map.vfxProps ?? []).map((prop) => {
            const x1 = camera.x + prop.x * camera.scale;
            const y1 = camera.y + prop.y * camera.scale;
            const x2 = prop.x2 !== undefined ? camera.x + prop.x2 * camera.scale : null;
            const y2 = prop.y2 !== undefined ? camera.y + prop.y2 * camera.scale : null;
            const sel = prop.id === selectedVfxProp;
            const startDrag = (end: 1 | 2) => (ev: React.PointerEvent) => {
              ev.preventDefault();
              ev.stopPropagation();
              setSelectedVfxProp(prop.id);
              const origX = end === 1 ? prop.x : (prop.x2 ?? prop.x);
              const origY = end === 1 ? prop.y : (prop.y2 ?? prop.y);
              vfxPropDrag.current = { id: prop.id, end, startX: ev.clientX, startY: ev.clientY, origX, origY };
              const onMove = (me: PointerEvent) => {
                const d = vfxPropDrag.current;
                if (!d) return;
                const nx = Math.round(d.origX + (me.clientX - d.startX) / Math.max(0.05, camera.scale));
                const ny = Math.round(d.origY + (me.clientY - d.startY) / Math.max(0.05, camera.scale));
                actions.fx?.("prop-update", { id: d.id, patch: d.end === 1 ? { x: nx, y: ny } : { x2: nx, y2: ny } });
              };
              const onUp = () => {
                vfxPropDrag.current = null;
                window.removeEventListener("pointermove", onMove);
                window.removeEventListener("pointerup", onUp);
              };
              window.addEventListener("pointermove", onMove);
              window.addEventListener("pointerup", onUp);
            };
            return (
              <g key={prop.id}>
                {x2 !== null && y2 !== null ? (
                  <line x1={x1} y1={y1} x2={x2} y2={y2} stroke={sel ? "#f0c96e" : "#6be0ff"} strokeWidth={1.8} strokeDasharray="5 4" opacity={0.85} />
                ) : null}
                <circle
                  cx={x1}
                  cy={y1}
                  r={sel ? 11 : 9}
                  fill={sel ? "#f0c96e" : "rgba(20,24,34,0.88)"}
                  stroke="#f0c96e"
                  strokeWidth={2.2}
                  style={{ pointerEvents: "auto", cursor: "grab" }}
                  data-vfx-handle={prop.id}
                  onPointerDown={startDrag(1)}
                >
                  <title>{`${prop.name || prop.kind} (drag to move)`}</title>
                </circle>
                {sel ? (
                  <text
                    x={x1 + 15}
                    y={y1 + 4}
                    fill="#f8e8b8"
                    stroke="rgba(10,12,18,0.92)"
                    strokeWidth={3.5}
                    paintOrder="stroke"
                    fontSize={12}
                    fontWeight={600}
                    style={{ pointerEvents: "none", userSelect: "none" }}
                  >
                    {prop.name || prop.kind}
                  </text>
                ) : null}
                {x2 !== null && y2 !== null ? (
                  <circle
                    cx={x2}
                    cy={y2}
                    r={sel ? 10 : 8}
                    fill={sel ? "#6be0ff" : "rgba(20,24,34,0.88)"}
                    stroke="#6be0ff"
                    strokeWidth={2.2}
                    style={{ pointerEvents: "auto", cursor: "grab" }}
                    data-vfx-handle-end={prop.id}
                    onPointerDown={startDrag(2)}
                  >
                    <title>{`${prop.name || prop.kind} — Post 2 (drag to move)`}</title>
                  </circle>
                ) : null}
              </g>
            );
          })}
        </svg>
      ) : null}

      {(() => {
        if (map.sceneId !== scene.id || (vision !== null && vision.length === 0)) return null;
        const visibleFx = (map.fx ?? []).filter((layer) => layer.shown && (!layer.group || (map.groups ?? []).find((group) => group.name === layer.group)?.shown !== false));
        const gradeFx = visibleFx.filter((layer) => isGrade(layer.type));
        const activeFx = visibleFx.filter((layer) => !isGrade(layer.type));
        const hasSceneWeather = map.settings.weather.type !== "none";
        if (gradeFx.length === 0 && activeFx.length === 0 && !hasSceneWeather) return null;
        // Restrict every weather WebGL canvas strictly to the visible map bounds (clamped to the viewport)
        // so zero rain/clouds/snow spill into the void and zero GPU memory is wasted off-map.
        const box = vpSize.w > 0 && vpSize.h > 0 ? vpSize : (() => { const r = cssRect(viewport.current); return { w: r?.width ?? 0, h: r?.height ?? 0 }; })();
        const mapL = camera.x + backdrop.left * camera.scale;
        const mapT = camera.y + backdrop.top * camera.scale;
        const mapR = mapL + backdrop.width * camera.scale;
        const mapB = mapT + backdrop.height * camera.scale;
        const clipL = Math.max(0, Math.floor(mapL));
        const clipT = Math.max(0, Math.floor(mapT));
        const clipR = box.w > 0 ? Math.min(Math.ceil(box.w), Math.ceil(mapR)) : Math.ceil(mapR);
        const clipB = box.h > 0 ? Math.min(Math.ceil(box.h), Math.ceil(mapB)) : Math.ceil(mapB);
        const clipW = Math.max(0, clipR - clipL);
        const clipH = Math.max(0, clipB - clipT);
        if (clipW <= 0 || clipH <= 0) return null;
        // When LOS vision is active (player view or Play Test / Vision Preview), clip weather
        // strictly to the player's live vision polygons so rain/snow/lightning never renders over Fog of War.
        let visionClip: string | undefined;
        if (vision !== null) {
          const parts: string[] = [];
          for (const poly of vision) {
            if (!poly || poly.length < 6) continue;
            let d = `M${(camera.x + poly[0] * camera.scale).toFixed(1)} ${(camera.y + poly[1] * camera.scale).toFixed(1)}`;
            for (let i = 2; i + 1 < poly.length; i += 2) {
              d += ` L${(camera.x + poly[i] * camera.scale).toFixed(1)} ${(camera.y + poly[i + 1] * camera.scale).toFixed(1)}`;
            }
            parts.push(d + " Z");
          }
          if (!parts.length) return null;
          visionClip = `path("${parts.join(" ")}")`;
        }
        const weatherRect = { left: clipL, top: clipT, width: clipW, height: clipH };
        const localCam = { x: camera.x - clipL, y: camera.y - clipT, scale: camera.scale };
        return (
          <div className="weather-vision-clip" style={{ position: "absolute", inset: 0, zIndex: 7, pointerEvents: "none", ...(visionClip ? { clipPath: visionClip } : {}) }}>
            {gradeFx.map((layer, index) => {
              const image = fxMasks.get(layer.id);
              const masked = image ? fxMaskStyle(image, frame.worldWidth, frame.worldHeight, localCam) : undefined;
              return <MapGrade key={layer.id} layer={layer} id={`map-grade-${scene.id}-${index}`} rect={weatherRect} maskStyle={masked} />;
            })}
            {activeFx.map((layer) => {
              const image = fxMasks.get(layer.id);
              const masked = image ? fxMaskStyle(image, frame.worldWidth, frame.worldHeight, localCam) : undefined;
              return (
                <Suspense key={layer.id} fallback={null}>
                  <Weather type={layer.type as WeatherType} intensity={layer.intensity} direction={layer.direction} amount={layer.amount} speed={layer.speed} camera={localCam} rect={weatherRect} mask={masked} />
                </Suspense>
              );
            })}
            {hasSceneWeather ? (
              <Suspense fallback={null}>
                <Weather type={map.settings.weather.type} intensity={map.settings.weather.intensity} direction={map.settings.weather.direction} camera={localCam} rect={weatherRect} />
              </Suspense>
            ) : null}
          </div>
        );
      })()}
    </>
  );
}
