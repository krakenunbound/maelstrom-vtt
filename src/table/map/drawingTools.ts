import type { DrawShape } from "./mapTypes";

export const DRAW_SHAPES: { id: DrawShape; name: string; glyph: string }[] = [
  { id: "free", name: "Free line", glyph: "M3 15c3-8 6 4 9-3s5 2 6-2" },
  { id: "line", name: "Straight line", glyph: "M4 16L16 4" },
  { id: "arrow", name: "Arrow: direction and aim", glyph: "M4 16L15 5M9 5h6v6" },
  { id: "rect", name: "Square", glyph: "M4 4h12v12H4z" },
  { id: "circle", name: "Circle (from its centre)", glyph: "M10 3a7 7 0 1 0 0.01 0z" },
  { id: "cone", name: "Cone (from its point)", glyph: "M3 10L17 4v12z" },
];

export const DRAW_COLORS = ["#ffcc33", "#ff5a5a", "#5ad1ff", "#7dff7a", "#d38cff", "#ffffff", "#111111"];
