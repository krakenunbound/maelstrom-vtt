import * as THREE from "three";
import type { DiceEffect } from "./diceStore";

// Themed Three.js particle effects that trail rolling dice, spark off bounces,
// ring on landing, and flare on natural 20s / 1s. Each theme family uses its
// own procedural sprite texture (flames/embers, snowflakes, arcane runes,
// celestial starbursts, ectoplasm/smoke wisps, music notes, ion chevrons).

const CAPACITY = 1600;

type Particle = {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  age: number;
  size: number;
  grow: number;
  r: number;
  g: number;
  b: number;
  fade: number;
  twinkle: number;
  gravity: number;
  sway?: number;
  keep?: boolean;
};

// The Gilded Die's trails (its diceFx) + bespoke class trails: what each leaves behind a moving die.
export const TRAILS = new Set<DiceEffect>(["aura", "wisp", "spark", "embers", "holy", "charge", "notes", "ion", "blood", "leaves", "slash", "shuriken", "arrows", "caltrops", "runes"]);
// Particle sizes for Gilded Die trails in world units.
const UNIT = 0.032;

const vertex = `
attribute float size;
attribute vec4 tint;
uniform float scale;
varying vec4 vTint;
void main() {
  vTint = tint;
  vec4 view = modelViewMatrix * vec4(position, 1.0);
  gl_PointSize = clamp(size * scale / -view.z, 1.0, 96.0);
  gl_Position = projectionMatrix * view;
}`;

const softFragment = `
varying vec4 vTint;
void main() {
  float d = length(gl_PointCoord - 0.5);
  float a = smoothstep(0.5, 0.0, d);
  gl_FragColor = vec4(vTint.rgb, vTint.a * a * a);
}`;

const spriteFragment = `
uniform sampler2D sprite;
varying vec4 vTint;
void main() {
  vec4 shape = texture2D(sprite, vec2(gl_PointCoord.x, 1.0 - gl_PointCoord.y));
  if (shape.a < 0.08) discard;
  gl_FragColor = vec4(vTint.rgb * shape.rgb, vTint.a * shape.a);
}`;

function makeSprite(draw: (ctx: CanvasRenderingContext2D, s: number) => void, size = 128) {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext("2d")!;
  draw(ctx, size);
  const texture = new THREE.CanvasTexture(canvas);
  texture.flipY = false;
  return texture;
}

function noteTexture(eighth: boolean) {
  return makeSprite((ctx) => {
    ctx.translate(46, 104);
    ctx.scale(1.7, 1.7);
    ctx.fillStyle = ctx.strokeStyle = "#ffffff";
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.ellipse(0, 0, 11, 8, -0.55, 0, Math.PI * 2);
    ctx.fill();
    ctx.lineWidth = 3.6;
    ctx.beginPath();
    ctx.moveTo(9, -2);
    ctx.lineTo(9, -46);
    ctx.stroke();
    if (eighth) {
      ctx.beginPath();
      ctx.moveTo(9, -46);
      ctx.bezierCurveTo(26, -38, 28, -16, 11, -12);
      ctx.stroke();
    }
  });
}

// Crisp 4-point celestial starburst (sparkles, holy, gold/metal glints, nat 20s).
function starTexture() {
  return makeSprite((ctx, s) => {
    const c = s / 2;
    const g = ctx.createRadialGradient(c, c, 0, c, c, c * 0.9);
    g.addColorStop(0, "rgba(255,255,255,1)");
    g.addColorStop(0.25, "rgba(255,255,255,0.7)");
    g.addColorStop(1, "rgba(255,255,255,0)");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, s, s);
    ctx.fillStyle = "#ffffff";
    for (let i = 0; i < 4; i++) {
      ctx.save();
      ctx.translate(c, c);
      ctx.rotate((i * Math.PI) / 2);
      ctx.beginPath();
      ctx.moveTo(0, -c * 0.92);
      ctx.quadraticCurveTo(c * 0.1, -c * 0.1, c * 0.24, 0);
      ctx.quadraticCurveTo(c * 0.1, c * 0.1, 0, c * 0.92);
      ctx.quadraticCurveTo(-c * 0.1, c * 0.1, -c * 0.24, 0);
      ctx.quadraticCurveTo(-c * 0.1, -c * 0.1, 0, -c * 0.92);
      ctx.fill();
      ctx.restore();
    }
  });
}

// Delicate 6-pointed crystalline snowflake (frost, frostcrystal).
function frostTexture() {
  return makeSprite((ctx, s) => {
    const c = s / 2;
    ctx.translate(c, c);
    ctx.strokeStyle = "#ffffff";
    ctx.lineCap = "round";
    for (let i = 0; i < 6; i++) {
      ctx.save();
      ctx.rotate((i * Math.PI) / 3);
      ctx.lineWidth = 4.5;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(0, -c * 0.84);
      ctx.stroke();
      ctx.lineWidth = 3;
      for (const frac of [0.42, 0.68]) {
        const y = -c * frac;
        const arm = c * (0.28 - frac * 0.14);
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(arm, y - arm * 0.75);
        ctx.moveTo(0, y);
        ctx.lineTo(-arm, y - arm * 0.75);
        ctx.stroke();
      }
      ctx.restore();
    }
    const core = ctx.createRadialGradient(0, 0, 0, 0, 0, c * 0.45);
    core.addColorStop(0, "rgba(255,255,255,0.95)");
    core.addColorStop(1, "rgba(255,255,255,0)");
    ctx.fillStyle = core;
    ctx.beginPath();
    ctx.arc(0, 0, c * 0.45, 0, Math.PI * 2);
    ctx.fill();
  });
}

// Luminous arcane diamond rune sigil (arcane, wizard, charge).
function runeTexture() {
  return makeSprite((ctx, s) => {
    const c = s / 2;
    ctx.translate(c, c);
    const halo = ctx.createRadialGradient(0, 0, 0, 0, 0, c * 0.85);
    halo.addColorStop(0, "rgba(255,255,255,0.85)");
    halo.addColorStop(0.5, "rgba(255,255,255,0.22)");
    halo.addColorStop(1, "rgba(255,255,255,0)");
    ctx.fillStyle = halo;
    ctx.beginPath();
    ctx.arc(0, 0, c * 0.85, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = "#ffffff";
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(0, -c * 0.72);
    ctx.lineTo(c * 0.48, 0);
    ctx.lineTo(0, c * 0.72);
    ctx.lineTo(-c * 0.48, 0);
    ctx.closePath();
    ctx.stroke();
    ctx.lineWidth = 3.2;
    ctx.beginPath();
    ctx.arc(0, 0, c * 0.24, 0, Math.PI * 2);
    ctx.stroke();
  });
}

// Flame / ember wisp (fire, embers, magma, dragonhide).
function emberTexture() {
  return makeSprite((ctx, s) => {
    const c = s / 2;
    const g = ctx.createRadialGradient(c, c * 1.12, 2, c, c, c * 0.85);
    g.addColorStop(0, "rgba(255,255,255,1)");
    g.addColorStop(0.35, "rgba(255,245,215,0.88)");
    g.addColorStop(0.75, "rgba(255,190,120,0.28)");
    g.addColorStop(1, "rgba(255,140,60,0)");
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(c, s * 0.08);
    ctx.bezierCurveTo(s * 0.86, s * 0.46, s * 0.82, s * 0.9, c, s * 0.92);
    ctx.bezierCurveTo(s * 0.18, s * 0.9, s * 0.14, s * 0.46, c, s * 0.08);
    ctx.fill();
  });
}

// Soft layered smoke / ectoplasm cloud (shadow, wisp).
function smokeTexture() {
  return makeSprite((ctx, s) => {
    const puffs = [
      [0.5, 0.5, 0.44, 0.8],
      [0.36, 0.46, 0.3, 0.55],
      [0.64, 0.54, 0.3, 0.55],
      [0.48, 0.36, 0.28, 0.45],
    ];
    for (const [px, py, pr, alpha] of puffs) {
      const g = ctx.createRadialGradient(px * s, py * s, 0, px * s, py * s, pr * s);
      g.addColorStop(0, `rgba(255,255,255,${alpha})`);
      g.addColorStop(0.6, `rgba(255,255,255,${alpha * 0.4})`);
      g.addColorStop(1, "rgba(255,255,255,0)");
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, s, s);
    }
  });
}

// Sleek plasma ion ring/streak (ion, imperial sci-fi).
function ionTexture() {
  return makeSprite((ctx, s) => {
    const c = s / 2;
    const g = ctx.createRadialGradient(c, c, 0, c, c, c * 0.85);
    g.addColorStop(0, "rgba(255,255,255,1)");
    g.addColorStop(0.28, "rgba(235,255,255,0.85)");
    g.addColorStop(0.6, "rgba(180,245,255,0.22)");
    g.addColorStop(1, "rgba(120,230,255,0)");
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.ellipse(c, c, c * 0.86, c * 0.42, 0, 0, Math.PI * 2);
    ctx.fill();
  });
}

// Organic crimson blood splatter burst (Barbarian).
function bloodTexture() {
  return makeSprite((ctx, s) => {
    const c = s / 2;
    ctx.fillStyle = "#ffffff";
    ctx.beginPath();
    ctx.arc(c, c, s * 0.16, 0, Math.PI * 2);
    ctx.fill();
    const drops: [number, number, number][] = [
      [-0.22, -0.14, 0.085], [0.24, -0.18, 0.075], [0.28, 0.12, 0.095], [-0.18, 0.25, 0.07],
      [0.04, -0.32, 0.055], [-0.34, 0.04, 0.05], [0.16, 0.31, 0.048], [-0.08, -0.22, 0.06],
      [0.36, -0.02, 0.038], [-0.28, -0.28, 0.035], [0.02, 0.24, 0.065],
    ];
    for (const [dx, dy, r] of drops) {
      ctx.beginPath();
      ctx.arc(c + dx * s, c + dy * s, r * s, 0, Math.PI * 2);
      ctx.fill();
      ctx.lineWidth = r * s * 0.7;
      ctx.strokeStyle = "#ffffff";
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.moveTo(c, c);
      ctx.lineTo(c + dx * s * 0.82, c + dy * s * 0.82);
      ctx.stroke();
    }
  });
}

// Pointed woodland leaf with central stem & veins (Druid).
function leafTexture() {
  return makeSprite((ctx, s) => {
    const c = s / 2;
    ctx.translate(c, c);
    ctx.rotate(-0.45);
    ctx.fillStyle = "#ffffff";
    ctx.beginPath();
    ctx.moveTo(0, -s * 0.38);
    ctx.bezierCurveTo(s * 0.3, -s * 0.18, s * 0.26, s * 0.22, 0, s * 0.36);
    ctx.bezierCurveTo(-s * 0.26, s * 0.22, -s * 0.3, -s * 0.18, 0, -s * 0.38);
    ctx.fill();
    ctx.strokeStyle = "rgba(0,0,0,0.35)";
    ctx.lineWidth = 3.5;
    ctx.beginPath();
    ctx.moveTo(0, -s * 0.32);
    ctx.lineTo(0, s * 0.42);
    ctx.moveTo(0, -s * 0.08);
    ctx.lineTo(s * 0.13, -s * 0.16);
    ctx.moveTo(0, 0.06 * s);
    ctx.lineTo(-s * 0.13, -s * 0.02);
    ctx.stroke();
  });
}

// Sharp glowing crescent blade-slash arc (Fighter / Warrior).
function slashTexture() {
  return makeSprite((ctx, s) => {
    const c = s / 2;
    ctx.translate(c, c);
    ctx.rotate(-0.55);
    ctx.fillStyle = "#ffffff";
    ctx.beginPath();
    ctx.moveTo(-s * 0.44, s * 0.14);
    ctx.quadraticCurveTo(0, -s * 0.34, s * 0.44, s * 0.14);
    ctx.quadraticCurveTo(0, -s * 0.12, -s * 0.44, s * 0.14);
    ctx.closePath();
    ctx.fill();
  });
}

// Four-pointed spinning ki throwing star (Monk).
function shurikenTexture() {
  return makeSprite((ctx, s) => {
    const c = s / 2;
    ctx.translate(c, c);
    ctx.fillStyle = "#ffffff";
    ctx.beginPath();
    for (let i = 0; i < 4; i++) {
      const a = (i * Math.PI) / 2;
      const tipX = Math.cos(a) * s * 0.44;
      const tipY = Math.sin(a) * s * 0.44;
      const midA = a + Math.PI / 4;
      const midX = Math.cos(midA) * s * 0.14;
      const midY = Math.sin(midA) * s * 0.14;
      if (i === 0) ctx.moveTo(tipX, tipY);
      else ctx.lineTo(tipX, tipY);
      ctx.lineTo(midX, midY);
    }
    ctx.closePath();
    ctx.fill();
    ctx.globalCompositeOperation = "destination-out";
    ctx.beginPath();
    ctx.arc(0, 0, s * 0.08, 0, Math.PI * 2);
    ctx.fill();
  });
}

// Diagonal fletched hunter arrow (Ranger).
function arrowTexture() {
  return makeSprite((ctx, s) => {
    const c = s / 2;
    ctx.translate(c, c);
    ctx.rotate(-Math.PI / 4);
    ctx.strokeStyle = ctx.fillStyle = "#ffffff";
    ctx.lineWidth = 5;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(-s * 0.38, 0);
    ctx.lineTo(s * 0.3, 0);
    ctx.stroke();
    // Arrowhead
    ctx.beginPath();
    ctx.moveTo(s * 0.44, 0);
    ctx.lineTo(s * 0.2, -s * 0.12);
    ctx.lineTo(s * 0.25, 0);
    ctx.lineTo(s * 0.2, s * 0.12);
    ctx.closePath();
    ctx.fill();
    // Fletching feathers
    for (const dx of [-0.36, -0.26]) {
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(dx * s, 0);
      ctx.lineTo((dx - 0.09) * s, -s * 0.11);
      ctx.moveTo(dx * s, 0);
      ctx.lineTo((dx - 0.09) * s, s * 0.11);
      ctx.stroke();
    }
  });
}

// Three-pronged metallic caltrop spike (Rogue).
function caltropTexture() {
  return makeSprite((ctx, s) => {
    const c = s / 2;
    ctx.translate(c, c);
    ctx.fillStyle = "#ffffff";
    for (let i = 0; i < 3; i++) {
      ctx.save();
      ctx.rotate((i * Math.PI * 2) / 3 - Math.PI / 2);
      ctx.beginPath();
      ctx.moveTo(0, -s * 0.42);
      ctx.lineTo(s * 0.09, 0);
      ctx.lineTo(-s * 0.09, 0);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }
    ctx.beginPath();
    ctx.arc(0, 0, s * 0.1, 0, Math.PI * 2);
    ctx.fill();
  });
}

// Glowing concentric arcane rune circle (Wizard).
function runeCircleTexture() {
  return makeSprite((ctx, s) => {
    const c = s / 2;
    ctx.translate(c, c);
    const halo = ctx.createRadialGradient(0, 0, s * 0.18, 0, 0, s * 0.48);
    halo.addColorStop(0, "rgba(255,255,255,0.16)");
    halo.addColorStop(0.7, "rgba(255,255,255,0.28)");
    halo.addColorStop(1, "rgba(255,255,255,0)");
    ctx.fillStyle = halo;
    ctx.beginPath();
    ctx.arc(0, 0, s * 0.48, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = "#ffffff";
    ctx.lineWidth = 3.2;
    ctx.beginPath();
    ctx.arc(0, 0, s * 0.43, 0, Math.PI * 2);
    ctx.stroke();
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.arc(0, 0, s * 0.32, 0, Math.PI * 2);
    ctx.stroke();
    // Inscribed hexagram
    for (let rot = 0; rot < 2; rot++) {
      ctx.beginPath();
      for (let i = 0; i <= 3; i++) {
        const a = (i * Math.PI * 2) / 3 + (rot * Math.PI) / 3 - Math.PI / 2;
        const x = Math.cos(a) * s * 0.31;
        const y = Math.sin(a) * s * 0.31;
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();
    }
    // Radial rune ticks between the outer rings
    ctx.lineWidth = 2.2;
    for (let i = 0; i < 12; i++) {
      const a = (i * Math.PI * 2) / 12;
      ctx.beginPath();
      ctx.moveTo(Math.cos(a) * s * 0.34, Math.sin(a) * s * 0.34);
      ctx.lineTo(Math.cos(a) * s * 0.41, Math.sin(a) * s * 0.41);
      ctx.stroke();
    }
  }, 256);
}

function pool(blending: THREE.Blending, sprite?: THREE.Texture) {
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.BufferAttribute(new Float32Array(CAPACITY * 3), 3).setUsage(THREE.DynamicDrawUsage));
  geometry.setAttribute("size", new THREE.BufferAttribute(new Float32Array(CAPACITY), 1).setUsage(THREE.DynamicDrawUsage));
  geometry.setAttribute("tint", new THREE.BufferAttribute(new Float32Array(CAPACITY * 4), 4).setUsage(THREE.DynamicDrawUsage));
  const material = new THREE.ShaderMaterial({
    vertexShader: vertex,
    fragmentShader: sprite ? spriteFragment : softFragment,
    uniforms: { scale: { value: 600 }, ...(sprite ? { sprite: { value: sprite } } : {}) },
    transparent: true,
    depthWrite: false,
    blending,
  });
  const points = new THREE.Points(geometry, material);
  points.frustumCulled = false;
  points.renderOrder = 5;
  return { points, geometry, material, particles: [] as Particle[] };
}

const rand = (low: number, high: number) => low + Math.random() * (high - low);

export function createEffects(scene: THREE.Scene) {
  const glow = pool(THREE.AdditiveBlending);
  const star = pool(THREE.AdditiveBlending, starTexture());
  const frost = pool(THREE.AdditiveBlending, frostTexture());
  const rune = pool(THREE.AdditiveBlending, runeTexture());
  const ember = pool(THREE.AdditiveBlending, emberTexture());
  const ion = pool(THREE.AdditiveBlending, ionTexture());
  const smoke = pool(THREE.NormalBlending, smokeTexture());
  const quarter = pool(THREE.AdditiveBlending, noteTexture(false));
  const eighth = pool(THREE.AdditiveBlending, noteTexture(true));
  const blood = pool(THREE.NormalBlending, bloodTexture());
  const leaf = pool(THREE.NormalBlending, leafTexture());
  const slash = pool(THREE.AdditiveBlending, slashTexture());
  const shuriken = pool(THREE.AdditiveBlending, shurikenTexture());
  const arrow = pool(THREE.NormalBlending, arrowTexture());
  const caltrop = pool(THREE.NormalBlending, caltropTexture());
  const runecircle = pool(THREE.AdditiveBlending, runeCircleTexture());
  const pools = [smoke, blood, leaf, caltrop, arrow, glow, ember, frost, rune, runecircle, slash, shuriken, ion, star, quarter, eighth];
  scene.add(...pools.map((item) => item.points));
  const tint = new THREE.Color();

  function add(into: typeof glow, particle: Particle) {
    if (into.particles.length >= CAPACITY) into.particles.shift();
    into.particles.push(particle);
  }
  const base = (x: number, y: number, z: number): Particle => ({
    x,
    y,
    z,
    vx: 0,
    vy: 0,
    vz: 0,
    life: 1,
    age: 0,
    size: 0.2,
    grow: 0,
    r: 1,
    g: 1,
    b: 1,
    fade: 1,
    twinkle: 0,
    gravity: 0,
  });
  const rand2 = (spread: number) => (Math.random() - 0.5) * spread;
  const spawn = (
    into: typeof glow,
    x: number,
    y: number,
    z: number,
    vx: number,
    vy: number,
    vz: number,
    hex: string,
    life: number,
    size: number,
    gravity: number,
    extra: Partial<Particle> = {},
  ) => {
    tint.set(hex);
    add(into, { ...base(x, y, z), vx, vy, vz, life, size: size * UNIT, r: tint.r, g: tint.g, b: tint.b, gravity: -gravity, keep: true, ...extra });
  };

  const emitGildedTrail = (style: DiceEffect, x: number, y: number, z: number, back: { x: number; y: number; z: number }, colors: string[]) => {
    const hex = colors[Math.floor(Math.random() * colors.length)] ?? "#ffffff";
    const alt = colors[1] ?? hex;
    if (style === "ion") {
      for (let step = 0; step < 3; step++) {
        const along = step * 0.16;
        spawn(ion, x + back.x * along, y + back.y * along, z + back.z * along, back.x * 0.35 + rand2(0.06), back.y * 0.08, back.z * 0.35 + rand2(0.06), hex, 0.38 + step * 0.04, 6.2 - step * 0.8, 0, { fade: 0.92 });
      }
      if (Math.random() < 0.35) spawn(star, x + rand2(0.18), y + rand2(0.12), z + rand2(0.18), rand2(0.35), 0.15, rand2(0.35), alt, 0.32, 4.5, 0, { twinkle: 0.7 });
    } else if (style === "embers") {
      spawn(ember, x + rand2(0.14), y + 0.04, z + rand2(0.14), rand2(0.24), 0.65 + Math.random() * 0.55, rand2(0.24), hex, 0.52, 10.5, -0.35, { grow: -0.22, twinkle: 0.45 });
      spawn(star, x + rand2(0.2), y, z + rand2(0.2), rand2(0.55), 0.3 + Math.random() * 0.45, rand2(0.55), alt, 0.68, 5.2, 1.4, { twinkle: 0.8 });
      if (Math.random() < 0.3) spawn(smoke, x, y + 0.08, z, rand2(0.14), 0.45, rand2(0.14), "#1f1816", 0.75, 11, -0.15, { fade: 0.32, grow: 0.35 });
    } else if (style === "wisp") {
      spawn(smoke, x + rand2(0.16), y + 0.04, z + rand2(0.16), rand2(0.22), 0.28 + Math.random() * 0.32, rand2(0.22), hex, 1.15, 15, -0.16, { fade: 0.48, grow: 0.25, sway: 0.6 });
      if (Math.random() < 0.55) spawn(glow, x + rand2(0.18), y + 0.06, z + rand2(0.18), rand2(0.18), 0.4 + Math.random() * 0.25, rand2(0.18), alt, 0.9, 8.5, -0.12, { twinkle: 0.5, sway: 0.8 });
    } else if (style === "aura") {
      spawn(glow, x + back.x * 0.08, y + 0.03, z + back.z * 0.08, back.x * 0.14, 0.14, back.z * 0.14, hex, 0.85, 16, 0.02, { fade: 0.65 });
      if (Math.random() < 0.45) spawn(star, x + rand2(0.24), y + rand2(0.15), z + rand2(0.24), rand2(0.18), 0.28, rand2(0.18), alt, 0.75, 6.2, -0.08, { twinkle: 0.85 });
    } else if (style === "notes") {
      spawn(Math.random() > 0.45 ? eighth : quarter, x + rand2(0.12), y + 0.08, z + rand2(0.12), rand2(0.2), 0.52 + Math.random() * 0.38, rand2(0.2), hex, 1.35, 15.5, -0.05, { sway: 1.1 });
      if (Math.random() < 0.4) spawn(star, x + rand2(0.2), y + 0.05, z + rand2(0.2), rand2(0.2), 0.35, rand2(0.2), alt, 0.6, 5.5, 0, { twinkle: 0.9 });
    } else if (style === "holy") {
      spawn(star, x + rand2(0.16), y + 0.06, z + rand2(0.16), rand2(0.12), 0.52 + Math.random() * 0.28, rand2(0.12), hex, 0.95, 11.5, -0.14, { twinkle: 0.75 });
      spawn(glow, x, y + 0.03, z, back.x * 0.08, 0.32, back.z * 0.08, alt, 0.75, 13, -0.08, { fade: 0.5 });
    } else if (style === "charge") {
      spawn(rune, x + rand2(0.2), y + 0.06, z + rand2(0.2), rand2(0.35), 0.38, rand2(0.35), hex, 0.75, 10.5, -0.1, { twinkle: 0.6 });
      spawn(star, x + back.x * 0.07, y, z + back.z * 0.07, rand2(0.65), rand2(0.55), rand2(0.65), alt, 0.35, 6.8, 0.25, { twinkle: 0.9 });
    } else if (style === "blood") {
      spawn(blood, x + rand2(0.18), y + 0.04, z + rand2(0.18), rand2(0.65), 0.25 + Math.random() * 0.4, rand2(0.65), Math.random() > 0.35 ? "#c81018" : "#8a0810", 0.95, 14 + Math.random() * 6, 1.4, { fade: 0.88, grow: 0.22 });
      if (Math.random() < 0.4) spawn(blood, x + back.x * 0.1, y + 0.02, z + back.z * 0.1, back.x * 0.35 + rand2(0.3), 0.12, back.z * 0.35 + rand2(0.3), "#e01a22", 0.75, 9.5, 1.1, { fade: 0.82 });
    } else if (style === "leaves") {
      spawn(leaf, x + rand2(0.2), y + 0.1, z + rand2(0.2), rand2(0.3), 0.35 + Math.random() * 0.3, rand2(0.3), Math.random() > 0.3 ? "#52c444" : "#9be052", 1.35, 12.5 + Math.random() * 4, 0.16, { fade: 0.92, sway: 1.2 });
      if (Math.random() < 0.45) spawn(star, x + rand2(0.2), y + 0.06, z + rand2(0.2), rand2(0.25), 0.32, rand2(0.25), "#c8ff88", 0.7, 5.5, -0.08, { twinkle: 0.8 });
    } else if (style === "slash") {
      spawn(slash, x + rand2(0.14), y + 0.08, z + rand2(0.14), back.x * 0.45 + rand2(0.35), 0.22 + Math.random() * 0.3, back.z * 0.45 + rand2(0.35), Math.random() > 0.35 ? "#ff2634" : "#f0f4ff", 0.48, 16 + Math.random() * 5, 0, { fade: 0.95, grow: 0.45 });
      spawn(star, x + rand2(0.18), y + 0.05, z + rand2(0.18), rand2(0.7), 0.45 + Math.random() * 0.4, rand2(0.7), "#ffe4c4", 0.45, 5.8, 1.4, { twinkle: 0.95 });
    } else if (style === "shuriken") {
      spawn(shuriken, x + rand2(0.16), y + 0.08, z + rand2(0.16), back.x * 0.5 + rand2(0.55), 0.35 + Math.random() * 0.35, back.z * 0.5 + rand2(0.55), Math.random() > 0.4 ? "#68f2ff" : "#e8fcff", 0.8, 11.5, 0.2, { twinkle: 0.55 });
      spawn(glow, x, y + 0.04, z, back.x * 0.1, 0.18, back.z * 0.1, "#32d8f0", 0.72, 14, -0.05, { fade: 0.45 });
    } else if (style === "arrows") {
      spawn(arrow, x + rand2(0.18), y + 0.1, z + rand2(0.18), back.x * 0.75 + rand2(0.3), 0.28 + Math.random() * 0.25, back.z * 0.75 + rand2(0.3), Math.random() > 0.35 ? "#d8b464" : "#96e8b4", 0.85, 15.5, 0.22, { fade: 0.95 });
      if (Math.random() < 0.45) spawn(star, x + rand2(0.2), y + 0.05, z + rand2(0.2), rand2(0.3), 0.25, rand2(0.3), "#d4f5dc", 0.55, 4.8, 0, { twinkle: 0.75 });
    } else if (style === "caltrops") {
      spawn(caltrop, x + rand2(0.18), y + 0.06, z + rand2(0.18), rand2(0.65), 0.45 + Math.random() * 0.35, rand2(0.65), "#b4c0d0", 0.95, 11, 2.2, { fade: 0.92 });
      spawn(smoke, x + rand2(0.16), y + 0.04, z + rand2(0.16), rand2(0.2), 0.25, rand2(0.2), "#161a22", 0.9, 13, -0.1, { fade: 0.45, grow: 0.35 });
    } else if (style === "runes") {
      spawn(runecircle, x, y + 0.05, z, back.x * 0.08, 0.14, back.z * 0.08, "#28d8ff", 0.92, 22, -0.04, { fade: 0.85, grow: 0.75 });
      if (Math.random() < 0.65) spawn(rune, x + rand2(0.22), y + 0.08, z + rand2(0.22), rand2(0.32), 0.42, rand2(0.32), "#88eeff", 0.75, 9.5, -0.1, { twinkle: 0.7 });
    } else {
      // "spark" — metallic / relic glint sparks
      spawn(star, x + rand2(0.14), y + 0.04, z + rand2(0.14), rand2(0.32), 0.22 + Math.random() * 0.42, rand2(0.32), hex, 0.68 + Math.random() * 0.35, 6.5 + Math.random() * 4.5, 0.4, { twinkle: 0.9 });
    }
  };

  return {
    // The camera's size on screen, so a point keeps its size in the world.
    setScale(pixelsHigh: number, fov: number) {
      const scale = pixelsHigh / (2 * Math.tan(THREE.MathUtils.degToRad(fov) / 2));
      for (const item of pools) item.material.uniforms.scale.value = scale;
    },
    // A die moving through x, y, z at speed (world units a frame) gives off its themed trail.
    emit(effect: DiceEffect, x: number, y: number, z: number, speed: number, colors: string[] = ["#ffffff"], v = { x: 0, y: 0, z: 0 }) {
      if (effect === "none" || effect === "glow" || speed < 0.014) return;
      if (TRAILS.has(effect)) {
        const spacing = effect === "notes" || effect === "runes" ? 0.52 : effect === "holy" || effect === "wisp" || effect === "aura" || effect === "leaves" || effect === "arrows" ? 0.34 : 0.22;
        const count = Math.random() < Math.min(1, speed / spacing) ? 1 : 0;
        const length = Math.hypot(v.x, v.y, v.z) || 1;
        const back = { x: -v.x / length, y: -v.y / length, z: -v.z / length };
        for (let n = 0; n < count; n++) emitGildedTrail(effect, x, y, z, back, colors);
        return;
      }
      const count = Math.min(3, Math.ceil(speed * 14));
      for (let n = 0; n < count; n++) {
        const p = base(x + rand(-0.24, 0.24), y + rand(-0.15, 0.22), z + rand(-0.24, 0.24));
        if (effect === "sparkles") {
          Object.assign(p, { vx: rand(-0.55, 0.55), vy: rand(0.1, 0.95), vz: rand(-0.55, 0.55), life: rand(0.55, 1.05), size: rand(0.16, 0.34), twinkle: 0.9, gravity: -0.75 });
          [p.r, p.g, p.b] = Math.random() > 0.35 ? [1, 0.88, 0.52] : [0.95, 0.98, 1];
          add(star, p);
        } else if (effect === "fire") {
          Object.assign(p, { vx: rand(-0.28, 0.28), vy: rand(1.1, 2.2), vz: rand(-0.28, 0.28), life: rand(0.35, 0.68), size: rand(0.32, 0.54), grow: -0.35, r: 1, g: rand(0.58, 0.84), b: 0.2, twinkle: 0.45 });
          add(ember, p);
          if (Math.random() < 0.25) {
            const cinder = base(x + rand(-0.2, 0.2), y + 0.05, z + rand(-0.2, 0.2));
            Object.assign(cinder, { vx: rand(-0.5, 0.5), vy: rand(0.7, 1.5), vz: rand(-0.5, 0.5), life: rand(0.4, 0.7), size: rand(0.1, 0.18), r: 1, g: 0.85, b: 0.4, twinkle: 0.8, gravity: -1.4 });
            add(star, cinder);
          }
        } else if (effect === "frost") {
          Object.assign(p, { vx: rand(-0.24, 0.24), vy: rand(0.05, 0.4), vz: rand(-0.24, 0.24), life: rand(0.85, 1.35), size: rand(0.24, 0.42), grow: 0.06, r: 0.78, g: 0.93, b: 1, twinkle: 0.55, gravity: -0.18, sway: 0.7 });
          add(frost, p);
          if (Math.random() < 0.3) {
            const mist = base(x + rand(-0.2, 0.2), y, z + rand(-0.2, 0.2));
            Object.assign(mist, { vx: rand(-0.18, 0.18), vy: 0.12, vz: rand(-0.18, 0.18), life: rand(0.7, 1.1), size: rand(0.36, 0.55), grow: 0.28, r: 0.72, g: 0.9, b: 1, fade: 0.28 });
            add(smoke, mist);
          }
        } else if (effect === "arcane") {
          const angle = Math.random() * Math.PI * 2;
          Object.assign(p, { vx: Math.cos(angle) * 0.65, vy: rand(0.3, 0.95), vz: Math.sin(angle) * 0.65, life: rand(0.6, 1.0), size: rand(0.22, 0.38), twinkle: 0.65, sway: 0.5 });
          [p.r, p.g, p.b] = Math.random() > 0.5 ? [0.76, 0.46, 1] : [0.35, 0.94, 0.98];
          add(Math.random() > 0.45 ? rune : star, p);
        } else if (effect === "shadow") {
          Object.assign(p, { vx: rand(-0.22, 0.22), vy: rand(0.28, 0.78), vz: rand(-0.22, 0.22), life: rand(0.95, 1.5), size: rand(0.45, 0.75), grow: 0.55, r: 0.12, g: 0.05, b: 0.2, fade: 0.52, sway: 0.4 });
          add(smoke, p);
          if (Math.random() < 0.22) {
            const glint = base(x + rand(-0.2, 0.2), y + 0.08, z + rand(-0.2, 0.2));
            Object.assign(glint, { vx: rand(-0.3, 0.3), vy: rand(0.3, 0.7), vz: rand(-0.3, 0.3), life: 0.55, size: 0.18, r: 0.72, g: 0.48, b: 1, twinkle: 0.8 });
            add(star, glint);
          }
        }
      }
    },
    // Physics-coupled bounce puff: when a themed die knocks the felt or another die.
    impact(effect: DiceEffect, x: number, y: number, z: number, strength: number, colors: string[] = ["#ffffff"]) {
      if (effect === "none" || effect === "glow" || strength < 4.5) return;
      const intensity = Math.min(1, (strength - 4) / 18);
      const count = Math.max(3, Math.round(4 + intensity * 7));
      const targetPool =
        effect === "frost"
          ? frost
          : effect === "fire" || effect === "embers"
            ? ember
            : effect === "arcane" || effect === "charge"
              ? rune
              : effect === "runes"
                ? runecircle
                : effect === "blood"
                  ? blood
                  : effect === "leaves"
                    ? leaf
                    : effect === "slash"
                      ? slash
                      : effect === "shuriken"
                        ? shuriken
                        : effect === "arrows"
                          ? arrow
                          : effect === "caltrops"
                            ? caltrop
                            : effect === "shadow" || effect === "wisp"
                              ? smoke
                              : effect === "ion"
                                ? ion
                                : effect === "notes"
                                  ? eighth
                                  : star;
      for (let i = 0; i < count; i++) {
        const angle = (i / count) * Math.PI * 2 + rand(-0.25, 0.25);
        const spd = (0.7 + intensity * 1.4) * rand(0.65, 1.25);
        const hex = colors[i % colors.length] ?? "#ffffff";
        tint.set(hex);
        const isSmoke = targetPool === smoke;
        add(targetPool, {
          ...base(x, Math.max(0.06, y - 0.25), z),
          vx: Math.cos(angle) * spd,
          vy: (0.45 + intensity * 0.9) * rand(0.5, 1.2),
          vz: Math.sin(angle) * spd,
          life: isSmoke ? 0.65 : 0.42 + Math.random() * 0.25,
          size: isSmoke ? 0.42 : 0.22 + intensity * 0.14,
          grow: isSmoke ? 0.38 : -0.1,
          r: effect === "shadow" ? 0.14 : tint.r,
          g: effect === "shadow" ? 0.06 : tint.g,
          b: effect === "shadow" ? 0.22 : tint.b,
          fade: isSmoke ? 0.45 : 0.9,
          twinkle: isSmoke ? 0 : 0.65,
          gravity: isSmoke ? 0.2 : -2.6,
          keep: true,
        });
      }
    },
    // A die at rest: a ring of its themed particles on the table round it.
    ring(effect: DiceEffect, x: number, y: number, z: number, colors: string[]) {
      if (effect === "runes") {
        // Dramatic expanding glowing arcane rune circle right beneath the landed Wizard die.
        spawn(runecircle, x, y + 0.05, z, 0, 0.04, 0, "#24d8ff", 1.25, 42, 0, { fade: 0.92, grow: 1.4 });
        spawn(runecircle, x, y + 0.07, z, 0, 0.06, 0, "#a8f4ff", 0.95, 28, 0, { fade: 0.8, grow: 0.9 });
      }
      const radius = effect === "ion" ? 0.65 : effect === "holy" || effect === "charge" || effect === "runes" ? 1.15 : 0.92;
      const targetPool =
        effect === "frost"
          ? frost
          : effect === "fire" || effect === "embers"
            ? ember
            : effect === "arcane" || effect === "charge" || effect === "runes"
              ? rune
              : effect === "blood"
                ? blood
                : effect === "leaves"
                  ? leaf
                  : effect === "slash"
                    ? slash
                    : effect === "shuriken"
                      ? shuriken
                      : effect === "arrows"
                        ? arrow
                        : effect === "caltrops"
                          ? caltrop
                          : effect === "ion"
                            ? ion
                            : effect === "shadow"
                              ? smoke
                              : star;
      const rings: [string, number, number][] = [[colors[0] ?? "#ffffff", radius, 16]];
      if (effect === "holy" || effect === "charge" || effect === "aura") rings.push([colors[colors.length - 1] ?? colors[0] ?? "#ffffff", 0.52, 10]);
      for (const [hex, reach, count] of rings) {
        tint.set(hex);
        for (let n = 0; n < count; n++) {
          const angle = (n / count) * Math.PI * 2;
          add(targetPool, {
            ...base(x, y + 0.04, z),
            vx: Math.cos(angle) * reach,
            vy: 0.22,
            vz: Math.sin(angle) * reach,
            life: 0.58,
            size: 7.5 * UNIT,
            r: tint.r,
            g: tint.g,
            b: tint.b,
            fade: targetPool === smoke ? 0.45 : 0.95,
            twinkle: 0.4,
            gravity: -0.4,
            keep: true,
          });
        }
      }
    },
    // The highest face up: a burst of the set's sparks.
    burst(x: number, y: number, z: number, colors: string[], count = 26, speed = 2.1) {
      for (let n = 0; n < count; n++) {
        tint.set(colors[n % colors.length] ?? "#ffffff");
        const angle = Math.random() * Math.PI * 2;
        const lift = 0.4 + Math.random() * 1.6;
        add(star, {
          ...base(x, y, z),
          vx: Math.cos(angle) * speed * Math.random(),
          vy: lift * speed,
          vz: Math.sin(angle) * speed * Math.random(),
          life: 0.4 + Math.random() * 0.42,
          size: (7 + Math.random() * 8) * UNIT,
          r: tint.r,
          g: tint.g,
          b: tint.b,
          twinkle: 0.75,
          gravity: -3.2,
          keep: true,
        });
      }
    },
    // A natural 20 (gold) or a 1 (red): a burst where the die lies.
    flare(kind: "high" | "low", x: number, y: number, z: number) {
      const [r, g, b] = kind === "high" ? [1, 0.84, 0.36] : [1, 0.22, 0.16];
      for (let n = 0; n < 130; n++) {
        const angle = Math.random() * Math.PI * 2;
        const lift = Math.random();
        const speed = rand(1.6, 4.2);
        add(kind === "high" ? star : ember, {
          ...base(x, y + 0.3, z),
          vx: Math.cos(angle) * speed * (1 - lift * 0.5),
          vy: lift * speed * 0.9,
          vz: Math.sin(angle) * speed * (1 - lift * 0.5),
          life: rand(0.65, 1.35),
          size: rand(0.16, 0.36),
          r,
          g,
          b,
          twinkle: 0.65,
          gravity: -2.2,
        });
      }
      for (let n = 0; n < 3; n++) add(glow, { ...base(x, y + 0.4, z), life: 0.55 + n * 0.12, size: 2.4 + n * 1.2, grow: 3, r, g, b, fade: 0.55 });
    },
    // Moves everything on by dt seconds; says whether anything is still alive.
    update(dt: number) {
      let anyAlive = false;
      for (const into of pools) {
        const list = into.particles;
        if (list.length === 0) {
          if (into.geometry.drawRange.count !== 0) into.geometry.setDrawRange(0, 0);
          continue;
        }
        const position = into.geometry.getAttribute("position") as THREE.BufferAttribute;
        const size = into.geometry.getAttribute("size") as THREE.BufferAttribute;
        const tintAttr = into.geometry.getAttribute("tint") as THREE.BufferAttribute;
        // Compact live particles in-place without allocating a new array per pool per frame.
        let write = 0;
        for (let read = 0; read < list.length; read++) {
          const p = list[read];
          p.age += dt;
          if (p.age >= p.life) continue;
          if (write !== read) list[write] = p;
          p.vy += p.gravity * dt;
          if (p.sway) {
            p.x += Math.sin(p.age * 5.5 + write) * p.sway * dt;
            p.z += Math.cos(p.age * 4.8 + write) * p.sway * dt;
          }
          p.x += p.vx * dt;
          p.y += p.vy * dt;
          p.z += p.vz * dt;
          p.vx *= 0.96;
          p.vz *= 0.96;
          const left = 1 - p.age / p.life;
          const flicker = p.twinkle ? 1 - p.twinkle * 0.45 + p.twinkle * 0.45 * Math.sin(p.age * 36 + write) : 1;
          const fire = p.grow < 0 && !p.keep ? Math.max(0, left) : 1;
          position.setXYZ(write, p.x, p.y, p.z);
          size.setX(write, Math.max(0.02, p.size + p.grow * p.age));
          tintAttr.setXYZW(write, p.r, p.g * (0.55 + 0.45 * fire), p.b * fire, Math.min(1, left * 1.65) * p.fade * flicker);
          write++;
        }
        list.length = write;
        into.geometry.setDrawRange(0, write);
        if (write > 0) {
          position.clearUpdateRanges();
          position.addUpdateRange(0, write * 3);
          size.clearUpdateRanges();
          size.addUpdateRange(0, write);
          tintAttr.clearUpdateRanges();
          tintAttr.addUpdateRange(0, write * 4);
          position.needsUpdate = size.needsUpdate = tintAttr.needsUpdate = true;
          anyAlive = true;
        }
      }
      return anyAlive;
    },
    dispose() {
      scene.remove(...pools.map((item) => item.points));
      for (const into of pools) {
        into.geometry.dispose();
        into.material.uniforms.sprite?.value?.dispose();
        into.material.dispose();
      }
    },
  };
}
