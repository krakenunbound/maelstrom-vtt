import type { CSSProperties } from "react";
import type { MapFx } from "../session/useSession";

export function isGrade(type: MapFx["type"]): type is "adjust_colors" | "grayscale" | "time_of_day" {
  return type === "adjust_colors" || type === "grayscale" || type === "time_of_day";
}

// Native sRGB color grading. The clock uses a continuous dawn/noon/dusk/night
// palette and wraps at midnight. Keep the original time and fade editable.
function gains(layer: MapFx) {
  if (layer.type === "time_of_day") {
    const palette = [
      [0.35, 0.43, 0.65],
      [1, 0.74, 0.58],
      [1, 1, 1],
      [1, 0.64, 0.46],
      [0.35, 0.43, 0.65],
    ];
    const hour = ((((layer.time ?? 0.5) % 1) + 1) % 1) * 4;
    const i = Math.floor(hour);
    const f = hour - i;
    return palette[i].map((v, j) => v * (1 - f) + palette[i + 1][j] * f);
  }
  const level = 2 * (layer.brightness ?? 0.5);
  return [layer.red, layer.green, layer.blue].map((x) => 2 * (x ?? 0.5) * level);
}

export function MapGrade({
  layer,
  id,
  rect,
  maskStyle,
}: {
  layer: MapFx;
  id: string;
  rect: { left: number; top: number; width: number; height: number };
  maskStyle?: CSSProperties;
}) {
  if (!layer.amount || (layer.mask.use && !maskStyle)) return null;
  const [r, g, b] = gains(layer).map((channel) => 1 + (channel - 1) * layer.amount);
  const filter = layer.type === "grayscale" ? `grayscale(${layer.amount})` : `url(#${id})`;
  return (
    <>
      {layer.type !== "grayscale" ? (
        <svg width="0" height="0" style={{ position: "absolute", pointerEvents: "none" }} aria-hidden="true">
          <defs>
            <filter id={id} colorInterpolationFilters="sRGB">
              <feColorMatrix type="matrix" values={`${r} 0 0 0 0  0 ${g} 0 0 0  0 0 ${b} 0 0  0 0 0 1 0`} />
            </filter>
          </defs>
        </svg>
      ) : null}
      <div
        aria-hidden="true"
        data-map-grade={layer.type}
        style={{
          position: "absolute",
          left: rect.left,
          top: rect.top,
          width: rect.width,
          height: rect.height,
          pointerEvents: "none",
          backdropFilter: filter,
          WebkitBackdropFilter: filter,
          ...maskStyle,
        }}
      />
    </>
  );
}
