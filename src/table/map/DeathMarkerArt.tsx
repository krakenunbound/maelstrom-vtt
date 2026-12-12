import { MARKER_SETS, markerShapes } from "../../../shared/map/deathMarkers.mjs";

// A death marker's picture, in a 100 x 100 box (shared/map/deathMarkers.mjs draws every set).
export function DeathMarkerArt({ set, variant }: { set: string; variant: number }) {
  const found = MARKER_SETS.find((item) => item.id === set) ?? MARKER_SETS[0];
  const tint = found.tint;
  const dark = "#000000";
  const light = "#ffffff";
  const paint = (value: string | undefined) => (value === "tint" ? tint : value === "dark" ? dark : value === "light" ? light : value);
  return (
    <g className={found.kind === "blood" && found.id === "ichor" ? "marker-glow" : undefined}>
      {markerShapes(set, variant).map((shape, index) => (
        <path key={index} d={shape.d} fill={shape.fill === "none" ? "none" : paint(shape.fill)} fillOpacity={shape.opacity} stroke={shape.stroke ? paint(shape.stroke) : "none"} strokeWidth={shape.width ?? 0} strokeLinecap="round" fillRule="evenodd" />
      ))}
    </g>
  );
}
