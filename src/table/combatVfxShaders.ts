import * as THREE from "three";

// High-craft Three.js GLSL shaders & procedural CanvasTextures for Combat & Spell Map VFX.
// Designed for crisp contrast on BOTH dark dungeon maps AND bright white/parchment classic maps
// (rich pigmented/dark-rimmed base layers combined with blazing emissive plasma cores).

export type VfxPalette = {
  core: [number, number, number];
  mid: [number, number, number];
  outer: [number, number, number];
  dark: [number, number, number];
};

const hex = (h: string): [number, number, number] => {
  const n = parseInt(h.replace("#", ""), 16);
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
};

export const VFX_PALETTES: Record<string, VfxPalette> = {
  fire:      { core: hex("#fffbe0"), mid: hex("#ff8c1a"), outer: hex("#d9260a"), dark: hex("#2a0b05") },
  cold:      { core: hex("#ffffff"), mid: hex("#66e0ff"), outer: hex("#1a6ed8"), dark: hex("#082247") },
  lightning: { core: hex("#ffffff"), mid: hex("#6be0ff"), outer: hex("#2d6bff"), dark: hex("#0d1b4a") },
  thunder:   { core: hex("#f5f9ff"), mid: hex("#8cb8ff"), outer: hex("#4558d6"), dark: hex("#15193d") },
  acid:      { core: hex("#f6ffb8"), mid: hex("#88ee22"), outer: hex("#2c8f12"), dark: hex("#0f2b08") },
  poison:    { core: hex("#dcffba"), mid: hex("#52cc33"), outer: hex("#1a6b28"), dark: hex("#092411") },
  necrotic:  { core: hex("#edd4ff"), mid: hex("#9938ff"), outer: hex("#4a127a"), dark: hex("#140421") },
  radiant:   { core: hex("#ffffff"), mid: hex("#ffe055"), outer: hex("#e88a0c"), dark: hex("#4a2604") },
  psychic:   { core: hex("#ffd9f6"), mid: hex("#eb4bc4"), outer: hex("#88188c"), dark: hex("#29072e") },
  force:     { core: hex("#eefaff"), mid: hex("#5ec2ff"), outer: hex("#3b50d9"), dark: hex("#101745") },
  arcane:    { core: hex("#f5e3ff"), mid: hex("#b562ff"), outer: hex("#5f28cc"), dark: hex("#1d0c42") },
  heal:      { core: hex("#ffffff"), mid: hex("#63f2a0"), outer: hex("#e8be45"), dark: hex("#12472b") },
  buff:      { core: hex("#fff9d6"), mid: hex("#5ce0ff"), outer: hex("#dfa836"), dark: hex("#18324a") },
  laser:     { core: hex("#ffffff"), mid: hex("#ff385c"), outer: hex("#cc002e"), dark: hex("#3b000d") },
  missile:   { core: hex("#ffffff"), mid: hex("#72d6ff"), outer: hex("#7d42ff"), dark: hex("#1b0c47") },
  slash:     { core: hex("#ffffff"), mid: hex("#cfe4ff"), outer: hex("#5882b8"), dark: hex("#131d2e") },
  pierce:    { core: hex("#ffffff"), mid: hex("#ffe6a8"), outer: hex("#c4812b"), dark: hex("#2e1a08") },
  blunt:     { core: hex("#fff4d9"), mid: hex("#e6a245"), outer: hex("#9c4e18"), dark: hex("#291407") },
  arrow:     { core: hex("#fff9e6"), mid: hex("#e0ad5c"), outer: hex("#8c5220"), dark: hex("#241509") },
  bolt:      { core: hex("#f2f8ff"), mid: hex("#b0c4de"), outer: hex("#526885"), dark: hex("#141d29") },
  thrown:    { core: hex("#fff3d6"), mid: hex("#cf954c"), outer: hex("#7a461c"), dark: hex("#241407") },
  miss:      { core: hex("#ffffff"), mid: hex("#ffd98a"), outer: hex("#7c91ad"), dark: hex("#1a2230") },
  crit:      { core: hex("#ffffff"), mid: hex("#ffd940"), outer: hex("#e63917"), dark: hex("#3d0b05") },
  steel:     { core: hex("#ffffff"), mid: hex("#cfdbe8"), outer: hex("#63758a"), dark: hex("#161d26") },
  steam:     { core: hex("#ffffff"), mid: hex("#d9e8f2"), outer: hex("#8aa2b5"), dark: hex("#263440") },
};

export function paletteFor(style: string): VfxPalette {
  return VFX_PALETTES[style] ?? VFX_PALETTES.arcane;
}

// Common GLSL value-noise + 4-octave fBM helper shared across shaders.
const GLSL_NOISE = /* glsl */ `
float hash21(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}
float vnoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  float a = hash21(i);
  float b = hash21(i + vec2(1.0, 0.0));
  float c = hash21(i + vec2(0.0, 1.0));
  float d = hash21(i + vec2(1.0, 1.0));
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}
float fbm(vec2 p) {
  float v = 0.0;
  float a = 0.52;
  mat2 m = mat2(0.80, -0.60, 0.60, 0.80);
  for (int i = 0; i < 4; i++) {
    v += a * vnoise(p);
    p = m * p * 2.04;
    a *= 0.5;
  }
  return v;
}
`;

export const QUAD_VERT = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

// 1. Volumetric turbulent Fireball / Elemental Detonation shader (circle, square, cone).
// uProgress: 0..1 animation phase; uShape: 0=circle, 1=cone, 2=square; uSpread: half-cone radians.
export const BLAST_FRAG = /* glsl */ `
precision highp float;
varying vec2 vUv;
uniform float uProgress;
uniform float uSeed;
uniform float uShape;
uniform float uSpread;
uniform float uIntensity;
uniform vec3 uCore;
uniform vec3 uMid;
uniform vec3 uOuter;
uniform vec3 uDark;
${GLSL_NOISE}

void main() {
  if (vUv.x < 0.0 || vUv.x > 1.0 || vUv.y < 0.0 || vUv.y > 1.0) discard;
  vec2 p = vUv * 2.0 - 1.0;
  float r = length(p);
  float ang = atan(p.y, p.x);

  // Shape mask
  float shapeMask = 1.0;
  float dist = r;
  if (uShape > 0.5 && uShape < 1.5) {
    // Cone originating at left-center (-0.95, 0) pointing +X
    vec2 cp = vec2(vUv.x, vUv.y - 0.5) * vec2(1.05, 2.0);
    float cr = length(cp);
    float ca = abs(atan(cp.y, max(0.0001, cp.x)));
    dist = cr;
    shapeMask = smoothstep(uSpread + 0.09, uSpread - 0.06, ca) * smoothstep(0.0, 0.05, cp.x);
  } else if (uShape >= 1.5) {
    dist = max(abs(p.x), abs(p.y));
  }

  float t = clamp(uProgress, 0.0, 1.0);
  float expand = smoothstep(0.0, 0.24, t);
  float fade = 1.0 - smoothstep(0.42, 1.0, t);

  // Domain-warped radial turbulent fBM
  vec2 flow = p * 3.1 - normalize(p + vec2(0.0001)) * (t * 2.8) + vec2(uSeed * 7.3, uSeed * 3.1);
  float n1 = fbm(flow);
  float n2 = fbm(flow * 1.9 + vec2(n1 * 1.6, -t * 2.2));
  float turb = mix(n1, n2, 0.55);

  float radius = mix(0.18, 0.94, expand);
  float edge = radius - dist + (turb - 0.44) * 0.36;

  // Dark billowy smoke / scorch rim underneath so it pops vividly on white maps!
  float smokeRim = smoothstep(-0.14, 0.16, edge) * (1.0 - smoothstep(0.16, 0.58, edge));
  float fireBody = smoothstep(-0.02, 0.24, edge);
  float hotMid = smoothstep(0.14, 0.46, edge + (turb - 0.5) * 0.22);
  float plasmaCore = smoothstep(0.32, 0.68, edge) * (1.0 - smoothstep(0.12, 0.65, t));

  // Expanding shockwave ring
  float ringPos = mix(0.12, 0.98, smoothstep(0.0, 0.62, t));
  float ring = exp(-pow((dist - ringPos) / 0.055, 2.0)) * (1.0 - smoothstep(0.35, 0.85, t));

  // Color composition: charred smoke -> outer flame -> blazing mid -> white-hot core
  vec3 col = mix(uDark, uOuter, smoothstep(0.0, 0.35, fireBody));
  col = mix(col, uMid, hotMid);
  col = mix(col, uCore, clamp(plasmaCore + ring * 0.65, 0.0, 1.0));

  // Cooling embers as blast dies out
  float emberMask = smoothstep(0.58, 0.82, n2) * smoothstep(0.15, 0.55, t) * (1.0 - smoothstep(0.65, 1.0, t)) * smoothstep(0.95, 0.2, dist);
  col += uMid * emberMask * 0.85;

  float alpha = clamp((smokeRim * 0.68 + fireBody * 0.92 + ring * 0.78) * fade * shapeMask * uIntensity, 0.0, 1.0);
  if (alpha < 0.005) discard;
  gl_FragColor = vec4(col, alpha);
}
`;

// 2. Ground Scorch / Crater Decal shader (fades smoothly after fireball or heavy blunt hit).
export const SCORCH_FRAG = /* glsl */ `
precision highp float;
varying vec2 vUv;
uniform float uProgress;
uniform float uSeed;
uniform float uCracks;
uniform vec3 uGlow;
uniform vec3 uDark;
${GLSL_NOISE}

void main() {
  vec2 p = vUv * 2.0 - 1.0;
  float r = length(p);
  float ang = atan(p.y, p.x);
  float n = fbm(p * 3.8 + vec2(uSeed * 5.1, uSeed * 2.7));
  float appear = smoothstep(0.0, 0.14, uProgress);
  float fade = 1.0 - smoothstep(0.55, 1.0, uProgress);

  float scorch = smoothstep(0.92, 0.15, r + (n - 0.5) * 0.32);
  // Radial crack pattern
  float rays = abs(sin(ang * 7.0 + n * 4.5));
  float crackLine = smoothstep(0.94, 0.995, rays) * smoothstep(0.88, 0.12, r) * uCracks;
  float heatCool = 1.0 - smoothstep(0.12, 0.75, uProgress);

  vec3 col = mix(uDark, uGlow, crackLine * heatCool * 0.95 + smoothstep(0.52, 0.08, r) * heatCool * 0.45);
  float alpha = clamp((scorch * 0.55 + crackLine * 0.8) * appear * fade, 0.0, 0.85);
  if (alpha < 0.005) discard;
  gl_FragColor = vec4(col, alpha);
}
`;

// 3. Sweeping Curved Melee Blade / Crescent Slash shader.
// vUv.x = 0..1 along arc length (tail to tip); vUv.y = 0..1 across blade width (inner to outer edge).
export const SLASH_FRAG = /* glsl */ `
precision highp float;
varying vec2 vUv;
uniform float uProgress;
uniform float uSeed;
uniform vec3 uCore;
uniform vec3 uMid;
uniform vec3 uOuter;
uniform vec3 uDark;
${GLSL_NOISE}

void main() {
  float t = clamp(uProgress, 0.0, 1.0);
  // Sweeping head races from 0 -> 1.15; tail follows smoothly behind!
  float head = smoothstep(0.0, 0.42, t) * 1.12;
  float tail = smoothstep(0.16, 0.95, t) * 1.15 - 0.12;

  float along = smoothstep(tail, tail + 0.32, vUv.x) * (1.0 - smoothstep(head - 0.08, head + 0.02, vUv.x));
  // Taper width cleanly at both arc tips
  float tipTaper = sin(clamp(vUv.x, 0.0, 1.0) * 3.14159265);
  // Brushed steel speed-lines + kinetic energy wisps
  float streak = fbm(vec2(vUv.x * 7.0 - t * 6.0, vUv.y * 10.0 + uSeed * 4.0));

  // Cross-section: dark contrast shadow at inner edge -> glowing outer steel -> razor white leading edge
  float outerEdge = smoothstep(0.0, 0.18, vUv.y) * (1.0 - smoothstep(0.88, 1.0, vUv.y));
  float razorEdge = smoothstep(0.68, 0.94, vUv.y) * smoothstep(0.99, 0.92, vUv.y);
  float darkBack = smoothstep(0.04, 0.38, vUv.y) * (1.0 - smoothstep(0.55, 0.95, vUv.y));

  vec3 col = mix(uDark, uOuter, smoothstep(0.18, 0.55, vUv.y));
  col = mix(col, uMid, smoothstep(0.45, 0.80, vUv.y + (streak - 0.45) * 0.25));
  col = mix(col, uCore, clamp(razorEdge * 1.15 + smoothstep(0.75, 0.95, streak) * 0.4, 0.0, 1.0));

  float fade = 1.0 - smoothstep(0.58, 1.0, t);
  float alpha = clamp(along * (tipTaper * 0.85 + 0.15) * (outerEdge * 0.92 + darkBack * 0.55) * fade, 0.0, 1.0);
  if (alpha < 0.005) discard;
  gl_FragColor = vec4(col, alpha);
}
`;

// 4. Volumetric Electric Lightning / Plasma Beam Ribbon shader.
// vUv.x = 0..1 along bolt; vUv.y = 0..1 across ribbon thickness.
export const BOLT_FRAG = /* glsl */ `
precision highp float;
varying vec2 vUv;
uniform float uProgress;
uniform float uTime;
uniform float uSeed;
uniform float uBranch;
uniform vec3 uCore;
uniform vec3 uMid;
uniform vec3 uOuter;
uniform vec3 uDark;
${GLSL_NOISE}

void main() {
  float t = clamp(uProgress, 0.0, 1.0);
  float d = abs(vUv.y - 0.5) * 2.0; // 0 at center, 1 at ribbon edge
  float n = fbm(vec2(vUv.x * 12.0 - uTime * 22.0, vUv.y * 4.0 + uSeed * 9.0));
  float pulse = 0.78 + 0.22 * sin(uTime * 55.0 + uSeed * 12.0);
  float fade = smoothstep(0.0, 0.08, t) * (1.0 - smoothstep(0.48, 1.0, t));
  float endCap = smoothstep(0.0, 0.06, vUv.x) * (1.0 - smoothstep(0.94, 1.0, vUv.x));

  float w = d + (n - 0.5) * 0.18;
  float darkHalo = smoothstep(1.0, 0.42, w) * 0.65;
  float glow = exp(-w * w * 5.2);
  float core = exp(-w * w * 26.0);

  vec3 col = mix(uDark, uOuter, smoothstep(0.85, 0.35, w));
  col = mix(col, uMid, clamp(glow * 1.15, 0.0, 1.0));
  col = mix(col, uCore, clamp(core * 1.3, 0.0, 1.0));

  float alpha = clamp((darkHalo + glow * 0.95 + core) * fade * endCap * pulse * mix(1.0, 0.75, uBranch), 0.0, 1.0);
  if (alpha < 0.005) discard;
  gl_FragColor = vec4(col, alpha);
}
`;

// 5. Sacred Healing / Buff Aura & Rising Light Rays shader.
export const HEAL_FRAG = /* glsl */ `
precision highp float;
varying vec2 vUv;
uniform float uProgress;
uniform float uTime;
uniform vec3 uCore;
uniform vec3 uMid;
uniform vec3 uOuter;
uniform vec3 uDark;
${GLSL_NOISE}

void main() {
  if (vUv.x < 0.0 || vUv.x > 1.0 || vUv.y < 0.0 || vUv.y > 1.0) discard;
  vec2 p = vUv * 2.0 - 1.0;
  float r = length(p);
  float ang = atan(p.y, p.x);
  float t = clamp(uProgress, 0.0, 1.0);
  float fade = smoothstep(0.0, 0.16, t) * (1.0 - smoothstep(0.62, 1.0, t));

  // Shimmering radial sunbeams rotating gently
  float beams = 0.5 + 0.5 * sin(ang * 10.0 - uTime * 2.4) * sin(ang * 6.0 + uTime * 1.6);
  float wave = exp(-pow((r - (0.22 + t * 0.68)) / 0.08, 2.0));
  float innerGlow = smoothstep(0.92, 0.08, r);
  float ringEdge = exp(-pow((r - 0.62) / 0.04, 2.0));

  vec3 col = mix(uDark, uOuter, smoothstep(0.88, 0.38, r));
  col = mix(col, uMid, clamp(innerGlow * 0.75 + beams * 0.45, 0.0, 1.0));
  col = mix(col, uCore, clamp(wave * 0.9 + ringEdge * 0.75 + smoothstep(0.32, 0.0, r) * 0.65, 0.0, 1.0));

  float alpha = clamp((innerGlow * 0.36 + beams * innerGlow * 0.34 + wave * 0.85 + ringEdge * 0.55) * fade, 0.0, 0.92);
  if (alpha < 0.005) discard;
  gl_FragColor = vec4(col, alpha);
}
`;

// 6. Anamorphic Starburst Flash / Parry Glint / Crit Flare shader.
export const FLARE_FRAG = /* glsl */ `
precision highp float;
varying vec2 vUv;
uniform float uProgress;
uniform float uRays;
uniform vec3 uCore;
uniform vec3 uMid;
uniform vec3 uOuter;
uniform vec3 uDark;

void main() {
  if (vUv.x < 0.0 || vUv.x > 1.0 || vUv.y < 0.0 || vUv.y > 1.0) discard;
  vec2 p = vUv * 2.0 - 1.0;
  float r = length(p);
  float ang = atan(p.y, p.x);
  float t = clamp(uProgress, 0.0, 1.0);
  float fade = smoothstep(0.0, 0.1, t) * (1.0 - smoothstep(0.28, 1.0, t));

  // Crisp anamorphic cross-rays
  float crossRay = pow(max(0.0, cos(ang * uRays)), 18.0) * smoothstep(1.0, 0.0, r);
  float diagRay = pow(max(0.0, cos((ang + 0.7854) * uRays)), 24.0) * smoothstep(0.75, 0.0, r) * 0.65;
  float halo = exp(-r * r * 12.0);
  float ring = exp(-pow((r - (0.18 + t * 0.76)) / 0.045, 2.0));

  float energy = crossRay + diagRay + halo * 1.15 + ring * 0.85;
  vec3 col = mix(uDark, uOuter, smoothstep(0.05, 0.32, energy));
  col = mix(col, uMid, smoothstep(0.28, 0.72, energy));
  col = mix(col, uCore, smoothstep(0.68, 1.2, energy));

  float alpha = clamp(energy * fade, 0.0, 1.0);
  if (alpha < 0.005) discard;
  gl_FragColor = vec4(col, alpha);
}
`;

// 7. Continuous Animated Map Hazard Shaders (Fire Wheel, Wall Flame Jet, Spike Trap, Saw Blade, Portal)

// Rotating Hub with Spokes of Fire (or Frost / Acid / Arcane beams!)
export const FIRE_WHEEL_FRAG = /* glsl */ `
precision highp float;
varying vec2 vUv;
uniform float uTime;
uniform float uAngle;
uniform float uSpokes;
uniform float uActive;
uniform vec3 uCore;
uniform vec3 uMid;
uniform vec3 uOuter;
uniform vec3 uDark;
${GLSL_NOISE}

void main() {
  vec2 p = vUv * 2.0 - 1.0;
  float r = length(p);
  if (r > 1.0) discard;
  float ang = atan(p.y, p.x) - uAngle;

  // Forged iron & glowing molten central hub
  float hubRim = smoothstep(0.22, 0.16, r);
  float hubCore = smoothstep(0.14, 0.05, r);
  float hubRing = exp(-pow((r - 0.18) / 0.025, 2.0));

  // Repeating angular spokes
  float sector = 6.2831853 / max(2.0, uSpokes);
  float relA = mod(ang + sector * 0.5, sector) - sector * 0.5;
  float distFromSpoke = abs(sin(relA)) * r;

  // Turbulent radial flame flow rushing outward along each spoke!
  float n = fbm(vec2(r * 7.5 - uTime * 4.8, relA * 10.0 + uTime * 1.4));
  float n2 = fbm(vec2(r * 13.0 - uTime * 7.5, relA * 18.0));
  float flameReach = mix(0.20, 0.96, uActive);
  float spokeWidth = mix(0.095, 0.028, r) * (0.72 + n * 0.65);

  float inSpoke = smoothstep(spokeWidth + 0.045, spokeWidth * 0.35, distFromSpoke)
    * smoothstep(0.12, 0.22, r)
    * smoothstep(flameReach + 0.05, flameReach - 0.18 + (n - 0.5) * 0.14, r)
    * smoothstep(0.0, 0.12, uActive);

  float coreBeam = smoothstep(spokeWidth * 0.52, 0.0, distFromSpoke) * inSpoke * (0.65 + n2 * 0.5);
  float smokeHalo = smoothstep(spokeWidth * 1.85, spokeWidth * 0.4, distFromSpoke)
    * smoothstep(0.14, 0.24, r) * smoothstep(flameReach + 0.08, flameReach - 0.22, r) * smoothstep(0.0, 0.12, uActive) * 0.52;

  vec3 col = mix(uDark, uOuter, smoothstep(0.1, 0.6, inSpoke));
  col = mix(col, uMid, smoothstep(0.35, 0.85, inSpoke * (0.65 + n * 0.6)));
  col = mix(col, uCore, clamp(coreBeam + hubRing * 0.75 * uActive, 0.0, 1.0));
  // Iron hub shading
  vec3 hubCol = mix(vec3(0.14, 0.15, 0.18), uMid, hubCore * (0.45 + 0.55 * uActive) + hubRing * 0.5);
  col = mix(col, hubCol, hubRim);

  float alpha = clamp(max(hubRim * 0.95, max(smokeHalo, inSpoke * 0.94)), 0.0, 1.0);
  if (alpha < 0.006) discard;
  gl_FragColor = vec4(col, alpha);
}
`;

// Directional Wall Flame / Acid / Steam Corridor Jet (origin at left x=0, shooting to +x)
export const FLAME_JET_FRAG = /* glsl */ `
precision highp float;
varying vec2 vUv;
uniform float uTime;
uniform float uActive;
uniform float uTelegraph;
uniform vec3 uCore;
uniform vec3 uMid;
uniform vec3 uOuter;
uniform vec3 uDark;
${GLSL_NOISE}

void main() {
  if (vUv.x < 0.0 || vUv.x > 1.0 || vUv.y < 0.0 || vUv.y > 1.0) discard;
  float x = vUv.x;
  float y = (vUv.y - 0.5) * 2.0;

  // Stone/iron wall nozzle bracket at x=0..0.11
  float nozDist = length(vec2((x - 0.05) * 2.2, y * 1.1));
  float nozzle = smoothstep(0.28, 0.18, nozDist);
  float emberGlow = smoothstep(0.20, 0.04, nozDist) * max(uActive, uTelegraph);

  // Turbulent expanding jet cone
  float reach = mix(0.06, 0.96, uActive);
  float n1 = fbm(vec2(x * 6.5 - uTime * 5.8, y * 4.5 + uTime * 0.7));
  float n2 = fbm(vec2(x * 12.0 - uTime * 9.5, y * 8.5));
  float halfW = mix(0.16, 0.76, pow(x, 0.72)) * (0.78 + n1 * 0.48);

  float ay = abs(y);
  float jetBody = smoothstep(halfW + 0.1, halfW * 0.35, ay)
    * smoothstep(0.04, 0.12, x)
    * smoothstep(reach + 0.06, reach - 0.22 + (n1 - 0.45) * 0.18, x)
    * smoothstep(0.0, 0.08, uActive);

  float jetCore = smoothstep(halfW * 0.55, 0.0, ay) * jetBody * (0.7 + n2 * 0.45) * (1.0 - x * 0.55);
  float smokeEdge = smoothstep(halfW * 1.4, halfW * 0.35, ay) * smoothstep(0.05, 0.14, x) * smoothstep(reach + 0.08, reach - 0.25, x) * smoothstep(0.0, 0.08, uActive) * 0.45;

  vec3 col = mix(uDark, uOuter, smoothstep(0.08, 0.55, jetBody));
  col = mix(col, uMid, smoothstep(0.32, 0.82, jetBody * (0.65 + n1 * 0.55)));
  col = mix(col, uCore, clamp(jetCore + emberGlow * 0.85, 0.0, 1.0));
  vec3 nozCol = mix(vec3(0.16, 0.17, 0.2), uMid, emberGlow * 0.9);
  col = mix(col, nozCol, nozzle);

  float alpha = clamp(max(nozzle * 0.95, max(smokeEdge, jetBody * 0.94)), 0.0, 1.0);
  if (alpha < 0.006) discard;
  gl_FragColor = vec4(col, alpha);
}
`;

// Floor / Wall Spike Trap Array (iron grate holes + snapping 3D-shaded gleaming steel spikes)
export const SPIKE_TRAP_FRAG = /* glsl */ `
precision highp float;
varying vec2 vUv;
uniform float uExtend;
uniform vec3 uCore;
uniform vec3 uMid;
uniform vec3 uOuter;
uniform vec3 uDark;

void main() {
  vec2 p = vUv * 2.0 - 1.0;
  float box = max(abs(p.x), abs(p.y));
  if (box > 0.96) discard;

  // Recessed dark iron grate border
  float plate = smoothstep(0.96, 0.90, box);
  float border = smoothstep(0.84, 0.92, box) * plate;

  // 3x3 array of spike sockets
  vec2 grid = vUv * 3.0;
  vec2 cell = fract(grid) - 0.5;
  float holeDist = length(cell);
  float hole = smoothstep(0.24, 0.16, holeDist);

  // Spike extends sharply upward/outward with 3D metallic cone shading & razor tip glint
  float ext = clamp(uExtend, 0.0, 1.0);
  float spikeR = mix(0.05, 0.34, ext);
  // 4-faceted diamond spike cross-section
  float facet = max(abs(cell.x) + abs(cell.y) * 0.65, abs(cell.y) + abs(cell.x) * 0.65);
  float inSpike = smoothstep(spikeR, spikeR * 0.72, facet) * step(0.04, ext);
  // Directional metallic shading (bright top-left bevel, dark bottom-right)
  float shade = clamp(0.55 - (cell.x + cell.y) * 2.2, 0.0, 1.0);
  float tipGlint = smoothstep(0.10, 0.0, length(cell)) * ext;

  vec3 col = mix(vec3(0.14, 0.15, 0.18), vec3(0.24, 0.25, 0.29), border);
  col = mix(col, vec3(0.03, 0.03, 0.05), hole * 0.92);
  vec3 steelCol = mix(uDark, uOuter, shade * 0.85);
  steelCol = mix(steelCol, uMid, smoothstep(0.45, 0.85, shade));
  steelCol = mix(steelCol, uCore, clamp(tipGlint * 1.2 + smoothstep(0.78, 0.98, shade) * 0.6, 0.0, 1.0));
  col = mix(col, steelCol, inSpike);

  float alpha = clamp(max(plate * 0.52, max(hole * 0.85, inSpike * 0.98)), 0.0, 1.0);
  if (alpha < 0.008) discard;
  gl_FragColor = vec4(col, alpha);
}
`;

// Spinning Serrated Trap Saw Blade
export const SAW_BLADE_FRAG = /* glsl */ `
precision highp float;
varying vec2 vUv;
uniform float uTime;
uniform float uAngle;
uniform vec3 uCore;
uniform vec3 uMid;
uniform vec3 uOuter;
uniform vec3 uDark;

void main() {
  vec2 p = vUv * 2.0 - 1.0;
  float r = length(p);
  if (r > 0.98) discard;
  float ang = atan(p.y, p.x) - uAngle;

  // 14 sharp asymmetrical saw teeth around perimeter
  float teeth = fract((ang / 6.2831853) * 14.0);
  float toothR = 0.78 + 0.17 * smoothstep(0.0, 0.22, teeth) * (1.0 - smoothstep(0.22, 0.95, teeth));
  float inBlade = smoothstep(toothR + 0.02, toothR - 0.015, r);
  float hub = smoothstep(0.24, 0.18, r);
  float axle = smoothstep(0.09, 0.05, r);

  // Spinning brushed metallic sheen
  float radial = 0.5 + 0.5 * sin(ang * 3.0 + r * 6.0);
  float rimSheen = smoothstep(0.66, 0.92, r);
  vec3 col = mix(uDark, uOuter, 0.45 + radial * 0.4);
  col = mix(col, uMid, rimSheen * 0.75 + radial * 0.25);
  col = mix(col, uCore, smoothstep(0.76, 0.94, r) * 0.85);
  col = mix(col, vec3(0.18, 0.19, 0.22), hub);
  col = mix(col, uMid, axle * 0.65);

  float alpha = clamp(inBlade * 0.96, 0.0, 1.0);
  if (alpha < 0.008) discard;
  gl_FragColor = vec4(col, alpha);
}
`;

// Swirling Arcane Portal / Dimensional Vortex
export const PORTAL_FRAG = /* glsl */ `
precision highp float;
varying vec2 vUv;
uniform float uTime;
uniform vec3 uCore;
uniform vec3 uMid;
uniform vec3 uOuter;
uniform vec3 uDark;
${GLSL_NOISE}

void main() {
  vec2 p = vUv * 2.0 - 1.0;
  float r = length(p);
  if (r > 1.0) discard;
  float ang = atan(p.y, p.x);

  // Logarithmic spiral arms swirling inward
  float swirl = ang + r * 5.2 - uTime * 2.6;
  float arms = 0.5 + 0.5 * sin(swirl * 3.0);
  float n = fbm(vec2(cos(swirl) * 2.4 + uTime * 0.4, sin(swirl) * 2.4 - uTime * 0.4));
  float vortex = smoothstep(0.98, 0.25, r);
  float rim = exp(-pow((r - 0.78) / 0.08, 2.0));
  float abyss = smoothstep(0.32, 0.04, r);

  vec3 col = mix(uDark, uOuter, vortex * (0.45 + arms * 0.55));
  col = mix(col, uMid, clamp(arms * n * 1.25 * vortex + rim * 0.85, 0.0, 1.0));
  col = mix(col, uCore, clamp(rim * (0.6 + 0.4 * n) + smoothstep(0.72, 0.95, arms * n) * 0.6, 0.0, 1.0));
  col = mix(col, uDark * 0.35, abyss * 0.85);

  float alpha = clamp((vortex * 0.88 + rim * 0.95) * smoothstep(1.0, 0.86, r), 0.0, 1.0);
  if (alpha < 0.006) discard;
  gl_FragColor = vec4(col, alpha);
}
`;

// Rotating textured rune ring clipped inside a stationary wall-visibility polygon.
export const RUNE_TEX_FRAG = /* glsl */ `
precision highp float;
varying vec2 vUv;
uniform sampler2D uMap;
uniform vec3 uColor;
uniform float uOpacity;
uniform float uAngle;

void main() {
  vec2 d = vUv - 0.5;
  float c = cos(-uAngle);
  float s = sin(-uAngle);
  vec2 ruv = vec2(d.x * c - d.y * s, d.x * s + d.y * c) + 0.5;
  if (ruv.x < 0.0 || ruv.x > 1.0 || ruv.y < 0.0 || ruv.y > 1.0) discard;
  vec4 tex = texture2D(uMap, ruv);
  float a = tex.a * uOpacity;
  if (a < 0.006) discard;
  gl_FragColor = vec4(tex.rgb * uColor, a);
}
`;

// 8. Procedural GPU Sprite Textures (cached once per WebGL context).
export type VfxTextures = {
  spark: THREE.CanvasTexture;
  smoke: THREE.CanvasTexture;
  star: THREE.CanvasTexture;
  shard: THREE.CanvasTexture;
  rune: THREE.CanvasTexture;
  arrow: THREE.CanvasTexture;
  dispose: () => void;
};

function makeTex(size: number, draw: (ctx: CanvasRenderingContext2D, s: number) => void): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = c.height = size;
  const ctx = c.getContext("2d")!;
  draw(ctx, size);
  const tex = new THREE.CanvasTexture(c);
  tex.needsUpdate = true;
  return tex;
}

export function createVfxTextures(): VfxTextures {
  // Soft glowing spark / ember with dark contrast outline
  const spark = makeTex(128, (ctx, s) => {
    const h = s / 2;
    const g = ctx.createRadialGradient(h, h, 0, h, h, h);
    g.addColorStop(0, "rgba(255,255,255,1)");
    g.addColorStop(0.28, "rgba(255,255,255,0.92)");
    g.addColorStop(0.62, "rgba(255,255,255,0.35)");
    g.addColorStop(1, "rgba(255,255,255,0)");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, s, s);
  });

  // Billowy multi-lobe volumetric smoke puff
  const smoke = makeTex(128, (ctx, s) => {
    const puffs = [
      [0.5, 0.5, 0.38, 0.45],
      [0.38, 0.44, 0.28, 0.35],
      [0.62, 0.48, 0.26, 0.35],
      [0.48, 0.62, 0.27, 0.32],
      [0.52, 0.35, 0.24, 0.32],
    ];
    for (const [px, py, pr, a] of puffs) {
      const g = ctx.createRadialGradient(px * s, py * s, 0, px * s, py * s, pr * s);
      g.addColorStop(0, `rgba(255,255,255,${a})`);
      g.addColorStop(0.55, `rgba(255,255,255,${a * 0.5})`);
      g.addColorStop(1, "rgba(255,255,255,0)");
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, s, s);
    }
  });

  // Crisp 4-point celestial starburst
  const star = makeTex(128, (ctx, s) => {
    const h = s / 2;
    const g = ctx.createRadialGradient(h, h, 0, h, h, h * 0.72);
    g.addColorStop(0, "rgba(255,255,255,1)");
    g.addColorStop(0.3, "rgba(255,255,255,0.55)");
    g.addColorStop(1, "rgba(255,255,255,0)");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, s, s);
    ctx.fillStyle = "#ffffff";
    for (let i = 0; i < 4; i++) {
      ctx.save();
      ctx.translate(h, h);
      ctx.rotate((i * Math.PI) / 2);
      ctx.beginPath();
      ctx.moveTo(0, -h * 0.94);
      ctx.quadraticCurveTo(h * 0.08, -h * 0.1, h * 0.2, 0);
      ctx.quadraticCurveTo(h * 0.08, h * 0.1, 0, h * 0.94);
      ctx.quadraticCurveTo(-h * 0.08, h * 0.1, -h * 0.2, 0);
      ctx.quadraticCurveTo(-h * 0.08, -h * 0.1, 0, -h * 0.94);
      ctx.fill();
      ctx.restore();
    }
  });

  // Faceted ice / crystal shard
  const shard = makeTex(128, (ctx, s) => {
    const h = s / 2;
    ctx.beginPath();
    ctx.moveTo(h, 6);
    ctx.lineTo(s - 32, h);
    ctx.lineTo(h, s - 6);
    ctx.lineTo(32, h);
    ctx.closePath();
    ctx.fillStyle = "rgba(255,255,255,0.92)";
    ctx.fill();
    ctx.strokeStyle = "rgba(18,45,84,0.65)";
    ctx.lineWidth = 4;
    ctx.stroke();
  });

  // Ornate concentric Arcane / Sacred Rune Sigil Ring (256x256)
  const rune = makeTex(256, (ctx, s) => {
    const h = s / 2;
    ctx.translate(h, h);
    ctx.strokeStyle = "rgba(255,255,255,0.92)";
    ctx.shadowColor = "rgba(255,255,255,0.85)";
    ctx.shadowBlur = 8;
    // Outer & inner concentric rings
    ctx.lineWidth = 3.5;
    ctx.beginPath();
    ctx.arc(0, 0, h * 0.88, 0, Math.PI * 2);
    ctx.stroke();
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(0, 0, h * 0.72, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(0, 0, h * 0.42, 0, Math.PI * 2);
    ctx.stroke();
    // Inscribed hexagram
    for (let k = 0; k < 2; k++) {
      ctx.beginPath();
      for (let i = 0; i < 3; i++) {
        const a = (i * 2 * Math.PI) / 3 + (k * Math.PI) / 3;
        const x = Math.cos(a) * h * 0.72;
        const y = Math.sin(a) * h * 0.72;
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.closePath();
      ctx.stroke();
    }
    // 12 radial rune ticks between rings
    ctx.lineWidth = 2.4;
    for (let i = 0; i < 12; i++) {
      const a = (i * Math.PI * 2) / 12;
      ctx.save();
      ctx.rotate(a);
      ctx.beginPath();
      ctx.moveTo(h * 0.75, 0);
      ctx.lineTo(h * 0.85, 0);
      ctx.moveTo(h * 0.8, -5);
      ctx.lineTo(h * 0.8, 5);
      ctx.stroke();
      ctx.restore();
    }
  });

  // High-detail Fantasy Arrow sprite (pointing +X, dark silhouette outline + wood shaft + silver broadhead + crimson/gold fletching)
  const arrow = makeTex(256, (ctx, s) => {
    const cy = s / 2;
    // Soft shadow outline so arrow is razor-clear on both white & dark maps
    ctx.save();
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    // Fletching feathers (tail)
    ctx.fillStyle = "#b8291e";
    ctx.strokeStyle = "#1c120d";
    ctx.lineWidth = 3.5;
    ctx.beginPath();
    ctx.moveTo(22, cy - 3);
    ctx.lineTo(74, cy - 22);
    ctx.lineTo(62, cy - 4);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(22, cy + 3);
    ctx.lineTo(74, cy + 22);
    ctx.lineTo(62, cy + 4);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Wooden shaft
    ctx.strokeStyle = "#1a1008";
    ctx.lineWidth = 11;
    ctx.beginPath();
    ctx.moveTo(22, cy);
    ctx.lineTo(208, cy);
    ctx.stroke();
    ctx.strokeStyle = "#d9a45b";
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.moveTo(24, cy);
    ctx.lineTo(206, cy);
    ctx.stroke();

    // Gleaming steel broadhead
    ctx.fillStyle = "#f2f7ff";
    ctx.strokeStyle = "#1a2433";
    ctx.lineWidth = 3.5;
    ctx.beginPath();
    ctx.moveTo(246, cy);
    ctx.lineTo(192, cy - 19);
    ctx.lineTo(204, cy);
    ctx.lineTo(192, cy + 19);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Metallic highlight ridge on arrowhead
    ctx.strokeStyle = "#ffffff";
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.moveTo(204, cy);
    ctx.lineTo(240, cy);
    ctx.stroke();
    ctx.restore();
  });

  return {
    spark,
    smoke,
    star,
    shard,
    rune,
    arrow,
    dispose() {
      spark.dispose();
      smoke.dispose();
      star.dispose();
      shard.dispose();
      rune.dispose();
      arrow.dispose();
    },
  };
}

// Build a curved tapered crescent ribbon BufferGeometry (angle 0..sweep) for melee blade slashes.
export function buildSlashGeometry(radius: number, innerRatio: number, sweepRad: number, segments = 36): THREE.BufferGeometry {
  const positions = new Float32Array((segments + 1) * 2 * 3);
  const uvs = new Float32Array((segments + 1) * 2 * 2);
  const indices: number[] = [];
  for (let i = 0; i <= segments; i++) {
    const u = i / segments;
    const a = (u - 0.5) * sweepRad;
    const taper = Math.sin(u * Math.PI);
    const rOut = radius * (0.9 + 0.16 * taper);
    const rIn = radius * (innerRatio + (1 - innerRatio) * (1 - taper) * 0.72);
    const cos = Math.cos(a);
    const sin = Math.sin(a);
    const v = i * 2;
    positions[v * 3] = cos * rIn;
    positions[v * 3 + 1] = sin * rIn;
    positions[v * 3 + 2] = 0;
    positions[(v + 1) * 3] = cos * rOut;
    positions[(v + 1) * 3 + 1] = sin * rOut;
    positions[(v + 1) * 3 + 2] = 0;
    uvs[v * 2] = u;
    uvs[v * 2 + 1] = 0;
    uvs[(v + 1) * 2] = u;
    uvs[(v + 1) * 2 + 1] = 1;
    if (i < segments) {
      indices.push(v, v + 1, v + 2, v + 1, v + 3, v + 2);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  geo.setAttribute("uv", new THREE.BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  return geo;
}

// Build a variable-width ribbon BufferGeometry along a polyline (for lightning bolts, laser beams & projectile trails).
export function buildRibbonGeometry(points: { x: number; y: number }[], width: number, taperEnd = true): THREE.BufferGeometry {
  const n = points.length;
  const positions = new Float32Array(n * 2 * 3);
  const uvs = new Float32Array(n * 2 * 2);
  const indices: number[] = [];
  for (let i = 0; i < n; i++) {
    const prev = points[Math.max(0, i - 1)];
    const next = points[Math.min(n - 1, i + 1)];
    const dx = next.x - prev.x;
    const dy = next.y - prev.y;
    const len = Math.hypot(dx, dy) || 1;
    const nx = -dy / len;
    const ny = dx / len;
    const u = i / Math.max(1, n - 1);
    const w = width * (taperEnd ? 0.35 + 0.65 * Math.sin(u * Math.PI) : 1) * 0.5;
    const v = i * 2;
    positions[v * 3] = points[i].x - nx * w;
    positions[v * 3 + 1] = points[i].y - ny * w;
    positions[v * 3 + 2] = 0;
    positions[(v + 1) * 3] = points[i].x + nx * w;
    positions[(v + 1) * 3 + 1] = points[i].y + ny * w;
    positions[(v + 1) * 3 + 2] = 0;
    uvs[v * 2] = u;
    uvs[v * 2 + 1] = 0;
    uvs[(v + 1) * 2] = u;
    uvs[(v + 1) * 2 + 1] = 1;
    if (i < n - 1) {
      indices.push(v, v + 1, v + 2, v + 1, v + 3, v + 2);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  geo.setAttribute("uv", new THREE.BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  return geo;
}

// Generate a fractal jagged lightning polyline between two world points.
export function makeLightningPath(x1: number, y1: number, x2: number, y2: number, jitter: number, segments = 14): { x: number; y: number }[] {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const dist = Math.hypot(dx, dy) || 1;
  const nx = -dy / dist;
  const ny = dx / dist;
  const pts: { x: number; y: number }[] = [{ x: x1, y: y1 }];
  for (let i = 1; i < segments; i++) {
    const t = i / segments;
    const env = Math.sin(t * Math.PI);
    const off = (Math.random() - 0.5) * 2 * jitter * env;
    pts.push({ x: x1 + dx * t + nx * off, y: y1 + dy * t + ny * off });
  }
  pts.push({ x: x2, y: y2 });
  return pts;
}
