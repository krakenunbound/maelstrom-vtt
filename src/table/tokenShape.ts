// The tokens' frame (Settings > Tokens & Map > Token frame, the table option tokenShape), for every seat:
// circle (a rounded rectangle when the token is not square), square, hex, or none (the picture as it is).
export type TokenShape = "circle" | "square" | "hex" | "none";
export const TOKEN_SHAPES: readonly TokenShape[] = ["circle", "square", "hex", "none"];

export function tokenShapeOf(value: unknown): TokenShape {
  return TOKEN_SHAPES.includes(value as TokenShape) ? (value as TokenShape) : "circle";
}

// The token's class for its frame ("" for the circle, drawn as before). A token with no picture keeps its disc under
// "none": with nothing to show it would vanish.
export function tokenShapeClass(shape: TokenShape, hasArt: boolean): string {
  if (shape === "circle" || (shape === "none" && !hasArt)) return "";
  return `token-shape-${shape}`;
}
