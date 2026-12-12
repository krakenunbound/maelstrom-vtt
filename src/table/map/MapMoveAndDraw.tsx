import { diagonalRule, pathDistance, snapCenter } from "../../../shared/map/geometry.mjs";
import { RulerPath, SharedRulers, speedBand, terrainCostAt } from "../Ruler";
import type { MapModel } from "./useMapModel";
import { tokenBox } from "./mapTools";

const SHAPED = new Set(["line", "arrow", "rect", "ellipse", "circle", "cone"]);

// A drawing as SVG: free lines, the GM's paint, and the shapes.
function drawingElement(line: { id?: string; color: string; width: number; points: number[]; shape?: string; fill?: string; fillAlpha?: number; alpha?: number }, extra: Record<string, unknown> = {}) {
  const common = { stroke: line.color, strokeWidth: line.width, strokeOpacity: line.alpha ?? 1, fill: line.fill ?? "none", fillOpacity: line.fill ? (line.fillAlpha ?? 0.5) : 0, strokeLinecap: "round" as const, strokeLinejoin: "round" as const, ...extra };
  const [x1, y1, x2 = x1, y2 = y1] = line.points;
  const length = Math.hypot(x2 - x1, y2 - y1);
  if (line.shape === "rect") return <rect {...common} x={Math.min(x1, x2)} y={Math.min(y1, y2)} width={Math.abs(x2 - x1)} height={Math.abs(y2 - y1)} />;
  if (line.shape === "ellipse") return <ellipse {...common} cx={(x1 + x2) / 2} cy={(y1 + y2) / 2} rx={Math.abs(x2 - x1) / 2} ry={Math.abs(y2 - y1) / 2} />;
  if (line.shape === "circle") return <circle {...common} cx={x1} cy={y1} r={length} />;
  if (line.shape === "cone") {
    // A cone as wide at its end as it is long (the d20 games' cone).
    const nx = length ? -(y2 - y1) / length : 0;
    const ny = length ? (x2 - x1) / length : 0;
    return <polygon {...common} points={[x1, y1, x2 + (nx * length) / 2, y2 + (ny * length) / 2, x2 - (nx * length) / 2, y2 - (ny * length) / 2].join(" ")} />;
  }
  if (line.shape === "arrow") {
    const angle = Math.atan2(y2 - y1, x2 - x1);
    const head = Math.max(line.width * 4, Math.min(length * 0.35, line.width * 9));
    const wing = (side: number) => [x2 - head * Math.cos(angle + side * 0.45), y2 - head * Math.sin(angle + side * 0.45)];
    return (
      <g {...extra}>
        <line {...common} {...{ "data-drawing": undefined }} x1={x1} y1={y1} x2={x2 - Math.cos(angle) * head * 0.6} y2={y2 - Math.sin(angle) * head * 0.6} />
        <polygon {...common} {...{ "data-drawing": undefined }} fill={line.color} fillOpacity={line.alpha ?? 1} points={[x2, y2, ...wing(1), ...wing(-1)].join(" ")} />
      </g>
    );
  }
  if (line.shape === "line") return <line {...common} x1={x1} y1={y1} x2={x2} y2={y2} />;
  if (line.shape === "poly") return <polygon {...common} points={line.points.join(" ")} />;
  return <polyline {...common} fill="none" points={line.points.join(" ")} />;
}

export function MapMoveAndDraw({ model }: { model: MapModel }) {
  const { gm, map, records, me, scene } = model.table;
  const { tool } = model.links;
  const { editorOpen, editTab, drawColor, stroke } = model.editor;
  const { myColor, resizing, drag, measure, box } = model.gestures;
  const { camera } = model.viewport;
  const { frame, size, sizeY, tokenUnit, kindOfGrid } = model.grid;
  const { units } = model.layers;
  const { diagonal, distanceLabel } = model.art;
  const { measurePoints, dragging, ghost, dragPath, riseOf } = model.play;
  return (
    <>
      {drag && ghost && dragging && drag.group?.length
        ? drag.group.map((item) => (
            <div key={`ghost-${item.id}`} className="token-ghost" data-group-ghost={item.id} style={{ left: item.x + ghost.x - drag.start.x - tokenBox(item, tokenUnit).w / 2, top: item.y + ghost.y - drag.start.y - tokenBox(item, tokenUnit).h / 2, width: tokenBox(item, tokenUnit).w, height: tokenBox(item, tokenUnit).h }} />
          ))
        : null}
      {box ? (
        <div className={box.target ? "pick-box target-box" : "pick-box"} style={{ left: Math.min(box.start.x, box.at.x), top: Math.min(box.start.y, box.at.y), width: Math.abs(box.at.x - box.start.x), height: Math.abs(box.at.y - box.start.y), borderWidth: 2 / camera.scale }} />
      ) : null}
      {drag && ghost && dragging ? (
        <>
          <div
            className="token-ghost"
            style={{ left: ghost.x - tokenBox(dragging, tokenUnit).w / 2, top: ghost.y - tokenBox(dragging, tokenUnit).h / 2, width: tokenBox(dragging, tokenUnit).w, height: tokenBox(dragging, tokenUnit).h }}
          />
          <svg className="overlay measure" width={frame.worldWidth} height={frame.worldHeight} viewBox={`0 0 ${frame.worldWidth} ${frame.worldHeight}`}>
            {/* Each square walked, lit by how far it is against the creature's speed: within it, within a dash, past both. */}
            {(() => {
              const speed = (records.find((record) => record.id === dragging.recordId)?.data as { speed?: unknown } | undefined)?.speed;
              if (!/\d/.test(String(speed ?? "")) || kindOfGrid !== "square") return null;
              const squaresWalked: { x: number; y: number; band: string | undefined }[] = [];
              for (let index = 2; index < dragPath.length; index += 2) {
                const prior = { x: dragPath[index - 2], y: dragPath[index - 1] };
                const point = { x: dragPath[index], y: dragPath[index + 1] };
                // A straight leg: every square along it.
                const steps = Math.max(Math.round(Math.abs(point.x - prior.x) / size), Math.round(Math.abs(point.y - prior.y) / sizeY), 1);
                for (let step = 1; step <= steps; step += 1) {
                  const at = snapCenter(scene, prior.x + ((point.x - prior.x) * step) / steps, prior.y + ((point.y - prior.y) * step) / steps, 1);
                  const walked = pathDistance(scene, [...dragPath.slice(0, index), at.x, at.y], diagonalRule(diagonal), terrainCostAt(map.terrain)).total;
                  squaresWalked.push({ ...at, band: speedBand(walked, speed) });
                }
              }
              return squaresWalked.map((square, index) => (
                <rect key={index} x={square.x - size / 2} y={square.y - sizeY / 2} width={size} height={sizeY} fill={square.band === "walk" ? "#3fbf5a" : square.band === "dash" ? "#e0c040" : "#d0493a"} fillOpacity={0.28} data-walk-square={square.band} />
              ));
            })()}
            <polyline points={dragPath.join(" ")} fill="none" stroke="#ffd36b" strokeWidth={Math.max(3 / camera.scale, size * 0.05)} strokeLinecap="round" strokeLinejoin="round" />
            {(drag.waypoints ?? []).map((point, index) => (
              <circle key={index} cx={point.x} cy={point.y} r={Math.max(4 / camera.scale, size * 0.08)} fill="#ffd36b" data-drag-waypoint={index} />
            ))}
          </svg>
          <span className="measure-label" data-speed={speedBand(pathDistance(scene, dragPath, diagonalRule(diagonal), terrainCostAt(map.terrain)).total, (records.find((record) => record.id === dragging.recordId)?.data as { speed?: unknown } | undefined)?.speed)} style={{ left: ghost.x, top: ghost.y - (drag.squares * tokenUnit) / 2, fontSize: 15 / camera.scale }}>
            {pathDistance(scene, dragPath, diagonalRule(diagonal), terrainCostAt(map.terrain)).total} {units}
          </span>
        </>
      ) : null}
      {measure && measurePoints ? <RulerPath scene={scene} points={measurePoints} color={myColor} diagonal={diagonal} scale={camera.scale} units={units} width={frame.worldWidth} height={frame.worldHeight} terrain={map.terrain} riseOf={riseOf} /> : null}
      <SharedRulers sceneId={scene.id} scene={scene} diagonal={diagonal} scale={camera.scale} units={units} width={frame.worldWidth} height={frame.worldHeight} terrain={map.terrain} riseOf={riseOf} />
      {(map.drawings?.length ?? 0) > 0 || stroke || resizing ? (
        <svg className="overlay drawings" width={frame.worldWidth} height={frame.worldHeight} viewBox={`0 0 ${frame.worldWidth} ${frame.worldHeight}`}>
          {(map.drawings ?? [])
            .filter((line) => !line.group || (map.groups ?? []).find((group) => group.name === line.group)?.shown !== false)
            .map((line) => {
              const shown = resizing?.id === line.id ? { ...line, points: resizing.points } : line;
              return <g key={line.id}>{drawingElement(shown, { "data-drawing": line.id, "data-shape": line.shape ?? "free", "data-by": line.by })}</g>;
            })}
          {stroke && !(editorOpen && editTab === "fx")
            ? drawingElement({ color: drawColor ?? myColor, width: Math.max(2, Math.round(4 / camera.scale)), points: stroke.points, shape: stroke.shape && stroke.shape !== "free" ? stroke.shape : undefined, ...(stroke.shape === "rect" || stroke.shape === "circle" || stroke.shape === "cone" ? { fill: drawColor ?? myColor, fillAlpha: 0.15 } : {}) }, { opacity: 0.85, "data-drawing-now": stroke.shape ?? "free" })
            : null}
          {tool === "draw"
            ? (map.drawings ?? [])
                .filter((line) => (gm || line.by === me) && SHAPED.has(line.shape ?? "") && line.points.length >= 4)
                .flatMap((line) => {
                  const points = resizing?.id === line.id ? resizing.points : line.points;
                  return [0, 1].map((index) => <circle key={`${line.id}-${index}`} className="draw-handle" data-handle={index} data-handle-of={line.id} cx={points[index * 2]} cy={points[index * 2 + 1]} r={Math.max(5, 7 / camera.scale)} fill="#fff" stroke={line.color} strokeWidth={Math.max(1.5, 2.5 / camera.scale)} />);
                })
            : null}
        </svg>
      ) : null}
      {stroke && stroke.shape && stroke.shape !== "free" && stroke.points.length >= 4 ? (
        <span className="measure-label draw-measure" style={{ left: stroke.points[2], top: stroke.points[3], fontSize: 15 / camera.scale }}>
          {stroke.shape === "circle" ? "radius " : ""}
          {distanceLabel({ x: stroke.points[0], y: stroke.points[1] }, { x: stroke.points[2], y: stroke.points[3] })}
        </span>
      ) : null}
    </>
  );
}
