import { kindColor } from "../editor/WallTab";
import type { MapModel } from "./useMapModel";

export function EditorOverlay({ model }: { model: MapModel }) {
  const { gm, map } = model.table;
  const { editorOpen, editTab, editTool, wallKind, wallDrag, wallBox, selectedWalls, pending, maskMode, maskBrush,
    selectedFx, fxBrush, wallTracePreview, hover, stroke } = model.editor;
  const { gridLinked } = model.templates;
  const { camera } = model.viewport;
  const { frame, gridPreview } = model.grid;
  const { mapWalls } = model.layers;
  const { movedWalls, picking, pickOverlay } = model.selection;
  return (
    <>
      {gm && editorOpen ? (
        <svg className="overlay edit-overlay" width={frame.worldWidth} height={frame.worldHeight} viewBox={`0 0 ${frame.worldWidth} ${frame.worldHeight}`} data-editing={editTool ?? ""}>
          {picking ? pickOverlay() : null}
          {editTab === "walls"
            ? (mapWalls ?? [])
                .filter((wall) => selectedWalls.includes(wall.id))
                .map((wall) => (
                  <line key={`sel-${wall.id}`} x1={wall.x1} y1={wall.y1} x2={wall.x2} y2={wall.y2} stroke="#ff9f1a" strokeWidth={6 / camera.scale} strokeLinecap="round" opacity={0.85} data-selected-wall={wall.id} />
                ))
            : null}
          {editTab === "walls"
            ? (mapWalls ?? []).map((wall) => (
                <g key={`end-${wall.id}`}>
                  <circle cx={wall.x1} cy={wall.y1} r={3 / camera.scale} fill={kindColor(wall.kind)} />
                  <circle cx={wall.x2} cy={wall.y2} r={3 / camera.scale} fill={kindColor(wall.kind)} />
                  {wall.hidden ? <line x1={wall.x1} y1={wall.y1} x2={wall.x2} y2={wall.y2} stroke="#ff4444" strokeWidth={2 / camera.scale} strokeDasharray={`${4 / camera.scale} ${4 / camera.scale}`} /> : null}
                </g>
              ))
            : null}
          {editTab === "mask" && stroke ? <polyline points={(stroke.points.length === 2 ? [...stroke.points, ...stroke.points] : stroke.points).join(" ")} fill="none" stroke={maskMode === "reveal" ? "rgba(255, 255, 255, 0.35)" : "rgba(120, 20, 160, 0.45)"} strokeWidth={maskBrush} strokeLinecap="round" strokeLinejoin="round" data-mask-brush /> : null}
          {editTab === "fx"
            ? (() => {
                // The chosen effect's painted areas, outlined while the FX tab is open; the brush as it paints.
                const layer = (map.fx ?? []).find((item) => item.id === selectedFx);
                const line = { fill: "rgba(90, 200, 255, 0.12)", stroke: "#5ac8ff", strokeWidth: 2 / camera.scale, strokeDasharray: `${8 / camera.scale} ${5 / camera.scale}` };
                return (
                  <g className="fx-areas" data-fx-areas={layer ? layer.mask.polygons.length + (layer.mask.strokes?.length ?? 0) : 0}>
                    {(layer?.mask.polygons ?? []).map((points, index) => (
                      <polygon key={`p${index}`} points={points.join(" ")} {...line} />
                    ))}
                    {(layer?.mask.strokes ?? []).map((item, index) => (
                      <polyline key={`s${index}`} points={(item.points.length === 2 ? [...item.points, ...item.points] : item.points).join(" ")} fill="none" stroke="rgba(90, 200, 255, 0.32)" strokeWidth={item.width} strokeLinecap="round" strokeLinejoin="round" />
                    ))}
                    {stroke ? <polyline points={(stroke.points.length === 2 ? [...stroke.points, ...stroke.points] : stroke.points).join(" ")} fill="none" stroke="rgba(90, 200, 255, 0.55)" strokeWidth={fxBrush} strokeLinecap="round" strokeLinejoin="round" /> : null}
                    {editTool === "free" && hover ? <circle cx={hover.x} cy={hover.y} r={fxBrush / 2} fill="rgba(90, 200, 255, 0.14)" stroke="#5ac8ff" strokeWidth={2 / camera.scale} strokeDasharray={`${6 / camera.scale} ${4 / camera.scale}`} /> : null}
                  </g>
                );
              })()
            : null}
          {editTab === "lights"
            ? (map.regions ?? [])
                .filter((region) => region.kind === "interior" && region.points.length >= 6)
                .map((region) => {
                  let sx = 0;
                  let sy = 0;
                  const n = region.points.length / 2;
                  for (let i = 0; i < region.points.length; i += 2) {
                    sx += region.points[i];
                    sy += region.points[i + 1];
                  }
                  return (
                    <g key={`int-${region.id}`} className="interior-edit-zone" opacity={region.on ? 0.95 : 0.35}>
                      <polygon points={region.points.join(" ")} fill="rgba(90, 128, 224, 0.14)" stroke="#8ab4ff" strokeWidth={2.5 / camera.scale} strokeDasharray={`${8 / camera.scale} ${5 / camera.scale}`} />
                      <text x={sx / n} y={sy / n} textAnchor="middle" dominantBaseline="central" fontSize={13 / camera.scale} fill="#cfe0ff" stroke="#0b0d14" strokeWidth={3 / camera.scale} paintOrder="stroke">
                        {region.name || "Interior"}
                      </text>
                    </g>
                  );
                })
            : null}
          {wallBox ? (
            <rect
              className="wall-marquee"
              data-wall-marquee
              x={Math.min(wallBox.start.x, wallBox.at.x)}
              y={Math.min(wallBox.start.y, wallBox.at.y)}
              width={Math.abs(wallBox.at.x - wallBox.start.x)}
              height={Math.abs(wallBox.at.y - wallBox.start.y)}
              fill="rgba(255, 159, 26, 0.14)"
              stroke="#ff9f1a"
              strokeWidth={2 / camera.scale}
              strokeDasharray={`${6 / camera.scale} ${4 / camera.scale}`}
            />
          ) : null}
          {wallDrag && wallDrag.moved
            ? (() => {
                // The walls as they will land.
                const { dx, dy, to } = movedWalls(wallDrag);
                const near = (a: number, b: number) => Math.abs(a - b) < 0.6;
                return (map.walls ?? [])
                  .filter((wall) => (wallDrag.mode === "walls" ? wallDrag.ids.includes(wall.id) : (near(wall.x1, wallDrag.start.x) && near(wall.y1, wallDrag.start.y)) || (near(wall.x2, wallDrag.start.x) && near(wall.y2, wallDrag.start.y))))
                  .map((wall) => {
                    const end = (x: number, y: number) => (wallDrag.mode === "walls" ? { x: x + dx, y: y + dy } : near(x, wallDrag.start.x) && near(y, wallDrag.start.y) ? to : { x, y });
                    const a = end(wall.x1, wall.y1);
                    const b = end(wall.x2, wall.y2);
                    return <line key={`drag-${wall.id}`} className="wall-dragging" x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke={kindColor(wall.kind)} strokeWidth={4 / camera.scale} strokeDasharray={`${6 / camera.scale} ${4 / camera.scale}`} strokeLinecap="round" />;
                  });
              })()
            : null}
          {gridPreview ? (
            // The proportional cell being drawn (1:1 square when linked) over the live full-map grid preview.
            <g className="grid-draw" data-grid-draw>
              <rect x={gridPreview.x} y={gridPreview.y} width={gridPreview.w} height={gridPreview.h} fill="rgba(255, 210, 120, 0.18)" stroke="#ffb02e" strokeWidth={2.5 / camera.scale} strokeDasharray={`${6 / camera.scale} ${4 / camera.scale}`} />
              <text x={gridPreview.x + gridPreview.w + 6 / camera.scale} y={gridPreview.y + 14 / camera.scale} fontSize={14 / camera.scale} fill="#ffb02e" stroke="#000" strokeWidth={3 / camera.scale} paintOrder="stroke">
                {gridLinked ? `${Math.round(gridPreview.w)} × ${Math.round(gridPreview.w)} px` : `${Math.round(gridPreview.w)} × ${Math.round(gridPreview.h)} px`}
              </text>
            </g>
          ) : null}
          {(editTab === "walls" && (editTool === "line" || editTool === "rect" || editTool === "poly")) || ((editTab === "lights" || editTab === "regions") && (editTool === "rect" || editTool === "poly"))
            ? hover ? (
                // Where the next point goes, before it is placed.
                <g className="wall-aim" data-aim={`${hover.x},${hover.y}`}>
                  <circle cx={hover.x} cy={hover.y} r={6 / camera.scale} fill="none" stroke="#ffffff" strokeWidth={2 / camera.scale} />
                  <circle cx={hover.x} cy={hover.y} r={2 / camera.scale} fill={editTab === "lights" ? "#8ab4ff" : kindColor(wallKind)} />
                </g>
              ) : null
            : null}
          {wallTracePreview && wallTracePreview.points.length >= 2
            ? (() => {
                const pts = wallTracePreview.points;
                const strokeColor = wallTracePreview.tab === "lights" ? "#8ab4ff" : wallTracePreview.tab === "mask" ? "#c084fc" : wallTracePreview.tab === "regions" ? "#ffb02e" : kindColor(wallKind);
                const nearStart = pts.length >= 6 && Math.hypot(pts[0] - pts[pts.length - 2], pts[1] - pts[pts.length - 1]) <= Math.max(14, 18 / camera.scale);
                return (
                  <g className="wall-freehand-trace" data-wall-freehand>
                    <polyline points={pts.join(" ")} fill="none" stroke="rgba(0, 0, 0, 0.7)" strokeWidth={6 / camera.scale} strokeLinecap="round" strokeLinejoin="round" />
                    <polyline points={pts.join(" ")} fill="none" stroke={strokeColor} strokeWidth={3.5 / camera.scale} strokeDasharray={`${8 / camera.scale} ${4 / camera.scale}`} strokeLinecap="round" strokeLinejoin="round" />
                    <circle cx={pts[0]} cy={pts[1]} r={Math.max(8, 11 / camera.scale)} fill={nearStart ? "rgba(121, 230, 207, 0.28)" : "rgba(255, 210, 120, 0.16)"} stroke={nearStart ? "#79e6cf" : "#ffb02e"} strokeWidth={2 / camera.scale} />
                  </g>
                );
              })()
            : null}
          {pending.length >= 2 ? (
            <>
              <polyline points={[...pending, ...(hover ? [hover.x, hover.y] : [])].join(" ")} fill="none" stroke={editTab === "lights" ? "#8ab4ff" : kindColor(wallKind)} strokeWidth={3 / camera.scale} strokeDasharray={`${8 / camera.scale} ${4 / camera.scale}`} />
              {editTool === "rect" && hover ? <rect x={Math.min(pending[0], hover.x)} y={Math.min(pending[1], hover.y)} width={Math.abs(hover.x - pending[0])} height={Math.abs(hover.y - pending[1])} fill={editTab === "lights" ? "rgba(90, 128, 224, 0.14)" : "none"} stroke={editTab === "lights" ? "#8ab4ff" : kindColor(wallKind)} strokeWidth={3 / camera.scale} /> : null}
            </>
          ) : null}
        </svg>
      ) : null}
    </>
  );
}
