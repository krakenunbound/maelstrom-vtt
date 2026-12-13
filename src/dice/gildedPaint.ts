import * as THREE from "three";
import { ResourceCache } from "./resources";
import type { GildedTheme } from "./gilded";

const textureCache = new ResourceCache<{ map?: THREE.CanvasTexture; bumpMap?: THREE.CanvasTexture; emissiveMap?: THREE.CanvasTexture }>(
  16, maps => Object.values(maps).filter((map): map is THREE.CanvasTexture => Boolean(map)),
);
export const clearGildedMaps = () => textureCache.clear();
let scratchBump: THREE.CanvasTexture | null = null;
export const textureAnisotropy = 4;

function makeTexture(canvas: HTMLCanvasElement, color = false) {
  const texture = new THREE.CanvasTexture(canvas);
  if (color) texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.anisotropy = textureAnisotropy;
  texture.userData.shared = true;
  return texture;
}

function rng(seed: number) {
  let state = seed >>> 0;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

export function scratchTexture() {
  if (scratchBump) return scratchBump;
  const size = 256;
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = "#808080";
  ctx.fillRect(0, 0, size, size);
  const random = rng(99);
  for (let i = 0; i < 40; i++) {
    ctx.strokeStyle = random() > 0.5 ? "#9a9a9a" : "#6a6a6a";
    ctx.lineWidth = random() > 0.8 ? 1.5 : 0.6;
    ctx.beginPath();
    const x = random() * size;
    const y = random() * size;
    ctx.moveTo(x, y);
    ctx.lineTo(x + (random() - 0.5) * 80, y + (random() - 0.5) * 12);
    ctx.stroke();
  }
  scratchBump = makeTexture(canvas);
  return scratchBump;
}

function drawMusicNote(ctx: CanvasRenderingContext2D, x: number, y: number, scale: number, ink: string, kind: "quarter" | "eighth") {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(scale, scale);
  ctx.fillStyle = ink;
  ctx.strokeStyle = ink;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.beginPath();
  ctx.ellipse(0, 0, 11, 8, -0.55, 0, Math.PI * 2);
  ctx.fill();
  ctx.lineWidth = 3.4;
  ctx.beginPath();
  ctx.moveTo(9, -2);
  ctx.lineTo(9, -48);
  ctx.stroke();
  if (kind === "eighth") {
    ctx.lineWidth = 3.2;
    ctx.beginPath();
    ctx.moveTo(9, -48);
    ctx.bezierCurveTo(28, -40, 30, -18, 12, -14);
    ctx.stroke();
  }
  ctx.restore();
}

function drawTrebleClef(ctx: CanvasRenderingContext2D, x: number, y: number, scale: number, ink: string) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(scale, scale);
  ctx.strokeStyle = ink;
  ctx.fillStyle = ink;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.lineWidth = 4.5;
  ctx.beginPath();
  ctx.moveTo(2, 34);
  ctx.bezierCurveTo(-6, 22, -4, 8, 2, 6);
  ctx.bezierCurveTo(14, 2, 16, 22, 2, 26);
  ctx.bezierCurveTo(-16, 32, -22, 4, -4, -16);
  ctx.bezierCurveTo(12, -34, 26, -22, 16, -6);
  ctx.bezierCurveTo(8, 6, -2, 8, 0, 0);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(1, 2, 3.2, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

const BUMP_THEMES = new Set<GildedTheme>(["gilded", "dragonhide", "bone", "magma", "leviathan", "monster", "goblin", "traveller"]);

function paintBody(theme: GildedTheme, color: string) {
  const size = 512;
  const albedo = document.createElement("canvas");
  const bump = document.createElement("canvas");
  const glow = document.createElement("canvas");
  albedo.width = albedo.height = bump.width = bump.height = glow.width = glow.height = size;
  const ctx = albedo.getContext("2d")!;
  const btx = bump.getContext("2d")!;
  const gtx = glow.getContext("2d")!;
  const base = new THREE.Color(color);
  const dark = base.clone().offsetHSL(0, 0.04, -0.22);
  const light = base.clone().offsetHSL(0, -0.05, 0.22);
  const seeds: Record<GildedTheme, number> = { aether: 1, reliquary: 2, rosewindow: 3, classic: 11, gilded: 17, emerald: 19, frost: 23, obsidian: 29, dragonhide: 31, bloodstone: 37, bone: 41, leviathan: 43, magma: 47, starfall: 53, arcane: 59, void: 61, hero: 67, monster: 71, wizard: 73, bard: 79, necromancer: 83, goblin: 89, wyrm: 97, ghost: 101, undead: 103, traveller: 107, mythos: 109 };
  const random = rng(seeds[theme]);
  let paintedGlow = false;
  ctx.fillStyle = `#${base.getHexString()}`;
  ctx.fillRect(0, 0, size, size);
  btx.fillStyle = "#808080";
  btx.fillRect(0, 0, size, size);
  gtx.fillStyle = "#000";
  gtx.fillRect(0, 0, size, size);

  const speck = (count: number, alpha: number, radius: number) => {
    for (let i = 0; i < count; i++) {
      ctx.globalAlpha = alpha * (0.35 + random());
      ctx.fillStyle = random() > 0.5 ? "#ffffff" : "#000000";
      ctx.beginPath();
      ctx.arc(random() * size, random() * size, random() * radius, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  };

  if (theme === "classic" || theme === "emerald") {
    for (let i = 0; i < 28; i++) {
      const x = random() * size;
      const y = random() * size;
      const r = 30 + random() * 90;
      const wash = ctx.createRadialGradient(x, y, 0, x, y, r);
      wash.addColorStop(0, light.getStyle());
      wash.addColorStop(1, "rgba(0,0,0,0)");
      ctx.globalAlpha = 0.18;
      ctx.fillStyle = wash;
      ctx.fillRect(0, 0, size, size);
    }
    ctx.globalAlpha = 1;
    speck(50, 0.15, 2.2);
    for (let i = 0; i < 16; i++) {
      ctx.strokeStyle = "rgba(255,255,255,.28)";
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.arc(random() * size, random() * size, 4 + random() * 10, random() * 3, random() * 5);
      ctx.stroke();
    }
  } else if (theme === "gilded") {
    const gradient = ctx.createLinearGradient(0, 0, size, size);
    gradient.addColorStop(0, "#fff6d4");
    gradient.addColorStop(0.42, "#f0c45c");
    gradient.addColorStop(0.75, "#d9a441");
    gradient.addColorStop(1, "#ffe9ad");
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, size, size);
    ctx.globalAlpha = 0.18;
    for (let y = 0; y < size; y += 2) {
      ctx.fillStyle = y % 4 === 0 ? "#fff" : "#5a3a10";
      ctx.fillRect(0, y, size, 1);
    }
    ctx.globalAlpha = 1;
    btx.strokeStyle = "#9a9a9a";
    btx.lineWidth = 1;
    for (let y = 0; y < size; y += 3) {
      btx.beginPath();
      btx.moveTo(0, y);
      btx.lineTo(size, y + Math.sin(y) * 2);
      btx.stroke();
    }
  } else if (theme === "dragonhide") {
    const scale = 54;
    for (let row = -1; row < 14; row++) {
      for (let column = -1; column < 14; column++) {
        const x = column * scale + (row % 2 ? scale / 2 : 0);
        const y = row * 40;
        ctx.beginPath();
        ctx.ellipse(x, y + 8, scale * 0.46, scale * 0.34, 0, 0, Math.PI * 2);
        ctx.fillStyle = row % 3 === 0 ? dark.getStyle() : base.getStyle();
        ctx.fill();
        ctx.strokeStyle = "rgba(0,0,0,.45)";
        ctx.lineWidth = 3;
        ctx.stroke();
        ctx.beginPath();
        ctx.ellipse(x - 6, y + 2, scale * 0.18, scale * 0.1, -0.4, 0, Math.PI * 2);
        ctx.fillStyle = "rgba(255,255,255,.16)";
        ctx.fill();
        btx.beginPath();
        btx.ellipse(x, y + 8, scale * 0.46, scale * 0.34, 0, 0, Math.PI * 2);
        btx.strokeStyle = "#2a2a2a";
        btx.lineWidth = 6;
        btx.stroke();
      }
    }
  } else if (theme === "starfall" || theme === "void") {
    ctx.fillStyle = theme === "void" ? "#07040e" : "#070b22";
    ctx.fillRect(0, 0, size, size);
    const clouds = theme === "void"
      ? [["#6a2ad4", 80, 120], ["#d45ad4", 300, 220], ["#24104a", 180, 360]]
      : [["#3d78e0", 120, 140], ["#7a3ea8", 340, 200], ["#14205a", 200, 380]];
    clouds.forEach(([cloud, x, y]) => {
      const nebula = ctx.createRadialGradient(Number(x), Number(y), 10, Number(x), Number(y), 180);
      nebula.addColorStop(0, cloud as string);
      nebula.addColorStop(1, "rgba(0,0,0,0)");
      ctx.globalAlpha = 0.85;
      ctx.fillStyle = nebula;
      ctx.fillRect(0, 0, size, size);
    });
    ctx.globalAlpha = 1;
    gtx.globalAlpha = 1;
    paintedGlow = true;
    for (let i = 0; i < 260; i++) {
      const x = random() * size;
      const y = random() * size;
      const bright = random() > 0.94;
      const r = bright ? 2.4 : 0.7;
      ctx.fillStyle = random() > 0.8 ? "#fff4d2" : "#eef5ff";
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
      if (bright) {
        ctx.strokeStyle = "rgba(255,255,255,.8)";
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(x - 7, y);
        ctx.lineTo(x + 7, y);
        ctx.moveTo(x, y - 7);
        ctx.lineTo(x, y + 7);
        ctx.stroke();
        gtx.fillStyle = "#fff";
        gtx.beginPath();
        gtx.arc(x, y, 3.5, 0, Math.PI * 2);
        gtx.fill();
      } else if (random() > 0.55) {
        gtx.fillStyle = "#bbb";
        gtx.fillRect(x, y, 1.4, 1.4);
      }
    }
  } else if (theme === "bone") {
    ctx.fillStyle = "#e7d7b4";
    ctx.fillRect(0, 0, size, size);
    for (let i = 0; i < 500; i++) {
      const shade = 150 + Math.floor(random() * 80);
      ctx.fillStyle = `rgba(${shade},${Math.floor(shade * 0.9)},${Math.floor(shade * 0.7)},${0.03 + random() * 0.05})`;
      ctx.beginPath();
      ctx.arc(random() * size, random() * size, 2 + random() * 16, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.strokeStyle = "rgba(90,62,40,.55)";
    ctx.lineWidth = 1.4;
    btx.strokeStyle = "#3a3a3a";
    btx.lineWidth = 2;
    for (let crack = 0; crack < 20; crack++) {
      let x = random() * size;
      let y = random() * size;
      ctx.beginPath();
      btx.beginPath();
      ctx.moveTo(x, y);
      btx.moveTo(x, y);
      for (let step = 0; step < 6; step++) {
        x += (random() - 0.5) * 36;
        y += 8 + random() * 18;
        ctx.lineTo(x, y);
        btx.lineTo(x, y);
      }
      ctx.stroke();
      btx.stroke();
    }
  } else if (theme === "magma") {
    ctx.fillStyle = "#140c10";
    ctx.fillRect(0, 0, size, size);
    for (let i = 0; i < 80; i++) {
      ctx.fillStyle = `rgba(${20 + random() * 30},${10 + random() * 10},${8},${0.35})`;
      ctx.beginPath();
      ctx.ellipse(random() * size, random() * size, 10 + random() * 40, 6 + random() * 18, random() * 3, 0, Math.PI * 2);
      ctx.fill();
    }
    gtx.fillStyle = "#000";
    gtx.fillRect(0, 0, size, size);
    paintedGlow = true;
    for (let vein = 0; vein < 22; vein++) {
      let x = random() * size;
      let y = -10;
      ctx.beginPath();
      gtx.beginPath();
      btx.beginPath();
      ctx.moveTo(x, y);
      gtx.moveTo(x, y);
      btx.moveTo(x, y);
      while (y < size + 20) {
        x += (random() - 0.5) * 40;
        y += 16 + random() * 22;
        ctx.lineTo(x, y);
        gtx.lineTo(x, y);
        btx.lineTo(x, y);
      }
      ctx.strokeStyle = random() > 0.7 ? "#ffd35a" : "#ff4d16";
      ctx.lineWidth = 1.4 + random() * 3.2;
      ctx.shadowColor = "#ff5a1a";
      ctx.shadowBlur = 12;
      ctx.stroke();
      ctx.shadowBlur = 0;
      gtx.strokeStyle = "#fff";
      gtx.lineWidth = 2 + random() * 2;
      gtx.stroke();
      btx.strokeStyle = "#1a1a1a";
      btx.lineWidth = 5;
      btx.stroke();
    }
  } else if (theme === "leviathan") {
    for (let wave = -2; wave < 18; wave++) {
      ctx.beginPath();
      btx.beginPath();
      for (let x = -10; x <= size + 10; x += 6) {
        const y = wave * 30 + Math.sin(x * 0.035 + wave * 0.7) * 12 + Math.sin(x * 0.01) * 8;
        if (x < 0) {
          ctx.moveTo(x, y);
          btx.moveTo(x, y);
        } else {
          ctx.lineTo(x, y);
          btx.lineTo(x, y);
        }
      }
      ctx.strokeStyle = wave % 2 ? dark.getStyle() : light.getStyle();
      ctx.globalAlpha = 0.55;
      ctx.lineWidth = 5;
      ctx.stroke();
      btx.strokeStyle = wave % 2 ? "#555" : "#b0b0b0";
      btx.lineWidth = 6;
      btx.stroke();
    }
    ctx.globalAlpha = 1;
    for (let i = 0; i < 90; i++) {
      ctx.fillStyle = random() > 0.7 ? "rgba(255,210,230,.7)" : "rgba(210,255,240,.75)";
      ctx.beginPath();
      ctx.arc(random() * size, random() * size, 0.6 + random() * 1.8, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (theme === "arcane") {
    ctx.fillStyle = "#12091f";
    ctx.fillRect(0, 0, size, size);
    gtx.fillStyle = "#000";
    gtx.fillRect(0, 0, size, size);
    paintedGlow = true;
    const rings = [70, 130, 190, 250];
    rings.forEach((radius) => {
      ctx.beginPath();
      gtx.beginPath();
      ctx.arc(size / 2, size / 2, radius, 0, Math.PI * 2);
      gtx.arc(size / 2, size / 2, radius, 0, Math.PI * 2);
      ctx.strokeStyle = radius % 2 === 0 ? "#f0d78c" : "#7ec8ff";
      ctx.lineWidth = 3;
      ctx.stroke();
      gtx.strokeStyle = "#fff";
      gtx.lineWidth = 2;
      gtx.stroke();
    });
    for (let i = 0; i < 16; i++) {
      const angle = (i / 16) * Math.PI * 2;
      ctx.beginPath();
      gtx.beginPath();
      ctx.moveTo(size / 2 + Math.cos(angle) * 60, size / 2 + Math.sin(angle) * 60);
      gtx.moveTo(size / 2 + Math.cos(angle) * 60, size / 2 + Math.sin(angle) * 60);
      ctx.lineTo(size / 2 + Math.cos(angle) * 250, size / 2 + Math.sin(angle) * 250);
      gtx.lineTo(size / 2 + Math.cos(angle) * 250, size / 2 + Math.sin(angle) * 250);
      ctx.strokeStyle = "rgba(240,215,140,.8)";
      ctx.stroke();
      gtx.stroke();
    }
    for (let index = 0; index < 6; index++) {
      const angle = (index / 6) * Math.PI * 2;
      const x = size / 2 + Math.cos(angle) * 160;
      const y = size / 2 + Math.sin(angle) * 160;
      [ctx, gtx].forEach((pen) => {
        pen.save();
        pen.translate(x, y);
        pen.rotate(angle);
        pen.strokeStyle = pen === ctx ? "#f0d78c" : "#ffffff";
        pen.lineWidth = 4;
        pen.beginPath();
        pen.moveTo(0, -16);
        pen.lineTo(0, 16);
        pen.moveTo(-12, -4 + (index % 3) * 4);
        pen.lineTo(12, -4 + (index % 3) * 4);
        if (index % 2 === 0) { pen.moveTo(-8, 10); pen.lineTo(8, 10); }
        pen.stroke();
        pen.restore();
      });
    }
  } else if (theme === "bloodstone") {
    ctx.fillStyle = "#3a0e18";
    ctx.fillRect(0, 0, size, size);
    for (let i = 0; i < 40; i++) {
      ctx.fillStyle = `rgba(${40 + random() * 30},8,16,0.45)`;
      ctx.beginPath();
      ctx.ellipse(random() * size, random() * size, 20 + random() * 50, 12 + random() * 24, random() * 3, 0, Math.PI * 2);
      ctx.fill();
    }
    for (let i = 0; i < 70; i++) {
      ctx.fillStyle = random() > 0.8 ? "#fff1c2" : "#e1b45a";
      ctx.beginPath();
      ctx.ellipse(random() * size, random() * size, 1 + random() * 2.4, 0.6 + random(), random() * 3, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (theme === "frost" || theme === "obsidian") {
    ctx.fillStyle = theme === "frost" ? "#e7f6ff" : "#0c0e14";
    ctx.fillRect(0, 0, size, size);
    for (let i = 0; i < 36; i++) {
      ctx.beginPath();
      const x = random() * size;
      const y = random() * size;
      ctx.moveTo(x, y);
      ctx.lineTo(x + random() * 80, y + random() * 40);
      ctx.lineTo(x + random() * 40, y + random() * 90);
      ctx.closePath();
      ctx.fillStyle = theme === "frost" ? `rgba(255,255,255,${0.15 + random() * 0.35})` : `rgba(90,100,140,${0.05 + random() * 0.12})`;
      ctx.fill();
    }
    if (theme === "obsidian") {
      paintedGlow = true;
      gtx.fillStyle = "rgba(80,60,140,.9)";
      for (let i = 0; i < 8; i++) {
        gtx.beginPath();
        gtx.arc(random() * size, random() * size, 20 + random() * 40, 0, Math.PI * 2);
        gtx.fill();
      }
    }
  } else if (theme === "hero") {
    const gradient = ctx.createRadialGradient(size * 0.5, size * 0.4, 16, size * 0.5, size * 0.5, size * 0.72);
    gradient.addColorStop(0, "#fffaf0");
    gradient.addColorStop(0.4, "#eef2f6");
    gradient.addColorStop(1, "#b7c0cc");
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, size, size);
    ctx.strokeStyle = "rgba(196,148,62,.9)";
    ctx.lineWidth = 3;
    for (let ray = 0; ray < 18; ray++) {
      const angle = (ray / 18) * Math.PI * 2;
      ctx.beginPath();
      ctx.moveTo(size / 2 + Math.cos(angle) * 48, size / 2 + Math.sin(angle) * 48);
      ctx.lineTo(size / 2 + Math.cos(angle) * 240, size / 2 + Math.sin(angle) * 240);
      ctx.stroke();
    }
    ctx.lineWidth = 10;
    ctx.beginPath();
    ctx.arc(size / 2, size / 2, 86, 0, Math.PI * 2);
    ctx.stroke();
  } else if (theme === "monster") {
    ctx.fillStyle = "#2a0c18";
    ctx.fillRect(0, 0, size, size);
    for (let blot = 0; blot < 70; blot++) {
      ctx.fillStyle = random() > 0.5 ? "#4a1830" : "#14060c";
      ctx.beginPath();
      ctx.ellipse(random() * size, random() * size, 18 + random() * 50, 10 + random() * 24, random() * 3, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.strokeStyle = "rgba(255,120,90,.55)";
    btx.strokeStyle = "#2a2a2a";
    ctx.lineWidth = 2;
    btx.lineWidth = 4;
    for (let claw = 0; claw < 14; claw++) {
      const x = random() * size;
      const y = random() * size;
      ctx.beginPath();
      btx.beginPath();
      ctx.moveTo(x, y);
      btx.moveTo(x, y);
      ctx.lineTo(x + 40 + random() * 70, y + (random() - 0.5) * 18);
      btx.lineTo(x + 40 + random() * 70, y + (random() - 0.5) * 18);
      ctx.stroke();
      btx.stroke();
    }
  } else if (theme === "wizard") {
    ctx.fillStyle = "#10182e";
    ctx.fillRect(0, 0, size, size);
    gtx.fillStyle = "#000";
    gtx.fillRect(0, 0, size, size);
    paintedGlow = true;
    const stars: [number, number][] = [];
    for (let i = 0; i < 48; i++) stars.push([random() * size, random() * size]);
    ctx.strokeStyle = "rgba(240,215,140,.55)";
    ctx.lineWidth = 1.4;
    for (let i = 0; i < stars.length; i += 3) {
      const [x, y] = stars[i];
      const next = stars[(i + 7) % stars.length];
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(next[0], next[1]);
      ctx.stroke();
    }
    stars.forEach(([x, y], index) => {
      const bright = index % 5 === 0;
      ctx.fillStyle = bright ? "#f0d78c" : "#d7ecff";
      ctx.beginPath();
      ctx.arc(x, y, bright ? 3.2 : 1.3, 0, Math.PI * 2);
      ctx.fill();
      if (bright) {
        gtx.fillStyle = "#fff";
        gtx.beginPath();
        gtx.arc(x, y, 5, 0, Math.PI * 2);
        gtx.fill();
      }
    });
  } else if (theme === "bard") {
    ctx.fillStyle = "#5c1c34";
    ctx.fillRect(0, 0, size, size);
    for (let i = 0; i < 280; i++) {
      const shade = random() > 0.5 ? 255 : 30;
      ctx.fillStyle = `rgba(${shade},${Math.floor(shade * 0.72)},${Math.floor(shade * 0.8)},${0.025 + random() * 0.04})`;
      ctx.fillRect(random() * size, random() * size, 2 + random() * 5, 10 + random() * 16);
    }
    paintedGlow = true;
    const ink = "#f6de9a";
    const staffs = [78, 230, 382];
    staffs.forEach((top, staffIndex) => {
      ctx.strokeStyle = "rgba(246,222,154,.9)";
      ctx.lineWidth = 2.4;
      ctx.lineCap = "butt";
      for (let line = 0; line < 5; line++) {
        const y = top + line * 16;
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(size, y);
        ctx.stroke();
      }
      drawTrebleClef(ctx, 46, top + 32, 1.15, ink);
      drawTrebleClef(gtx, 46, top + 32, 1.15, "#ffffff");
      for (let step = 0; step < 6; step++) {
        const x = 110 + step * 64;
        const pitch = [0, 16, 8, 24, 8, 16][(step + staffIndex) % 6];
        const kind = step % 3 === 0 ? "quarter" : "eighth";
        drawMusicNote(ctx, x, top + 56 - pitch, 1.05, ink, kind);
        drawMusicNote(gtx, x, top + 56 - pitch, 0.72, "#ffffff", kind);
      }
    });
  } else if (theme === "necromancer") {
    ctx.fillStyle = "#10140e";
    ctx.fillRect(0, 0, size, size);
    gtx.fillStyle = "#000";
    gtx.fillRect(0, 0, size, size);
    paintedGlow = true;
    for (let vein = 0; vein < 16; vein++) {
      let x = random() * size;
      let y = random() * size;
      ctx.beginPath();
      gtx.beginPath();
      ctx.moveTo(x, y);
      gtx.moveTo(x, y);
      for (let step = 0; step < 8; step++) {
        x += (random() - 0.5) * 70;
        y += (random() - 0.5) * 70;
        ctx.lineTo(x, y);
        gtx.lineTo(x, y);
      }
      ctx.strokeStyle = "#7dff6a";
      ctx.lineWidth = 1.6;
      ctx.stroke();
      gtx.strokeStyle = "#fff";
      gtx.lineWidth = 2;
      gtx.stroke();
    }
    ctx.fillStyle = "#d9d0b8";
    for (let chip = 0; chip < 18; chip++) {
      ctx.beginPath();
      ctx.ellipse(random() * size, random() * size, 4 + random() * 8, 2 + random() * 3, random() * 2, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (theme === "goblin") {
    const gradient = ctx.createLinearGradient(0, 0, size, 0);
    gradient.addColorStop(0, "#8a9358");
    gradient.addColorStop(0.5, "#5c6534");
    gradient.addColorStop(1, "#a3ad68");
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, size, size);
    ctx.strokeStyle = "rgba(30,34,16,.65)";
    btx.strokeStyle = "#3a3a3a";
    for (let seam = 40; seam < size; seam += 84) {
      ctx.lineWidth = 4;
      btx.lineWidth = 6;
      ctx.beginPath();
      btx.beginPath();
      ctx.moveTo(seam, 0);
      btx.moveTo(seam, 0);
      ctx.lineTo(seam + 12, size);
      btx.lineTo(seam + 12, size);
      ctx.stroke();
      btx.stroke();
    }
    for (let rivet = 0; rivet < 28; rivet++) {
      const x = random() * size;
      const y = random() * size;
      ctx.fillStyle = "#dfe7a4";
      ctx.beginPath();
      ctx.arc(x, y, 7, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#2c3118";
      ctx.beginPath();
      ctx.arc(x, y, 2.4, 0, Math.PI * 2);
      ctx.fill();
      btx.fillStyle = "#c8c8c8";
      btx.beginPath();
      btx.arc(x, y, 7, 0, Math.PI * 2);
      btx.fill();
    }
  } else if (theme === "wyrm") {
    ctx.fillStyle = "#120e0c";
    ctx.fillRect(0, 0, size, size);
    gtx.fillStyle = "#000";
    gtx.fillRect(0, 0, size, size);
    paintedGlow = true;
    const scale = 46;
    for (let row = -1; row < 16; row++) {
      for (let column = -1; column < 16; column++) {
        const x = column * scale + (row % 2 ? scale / 2 : 0);
        const y = row * 34;
        ctx.beginPath();
        ctx.ellipse(x, y, scale * 0.46, scale * 0.32, 0, 0, Math.PI * 2);
        ctx.fillStyle = row % 4 === 0 ? "#3a2a16" : "#1a120e";
        ctx.fill();
        ctx.strokeStyle = "rgba(212,164,74,.8)";
        ctx.lineWidth = 2;
        ctx.stroke();
        gtx.strokeStyle = "rgba(255,255,255,.9)";
        gtx.lineWidth = 1.4;
        gtx.beginPath();
        gtx.ellipse(x, y, scale * 0.46, scale * 0.32, 0, 0, Math.PI * 2);
        gtx.stroke();
      }
    }
  } else if (theme === "undead") {
    ctx.fillStyle = "#9aa08a";
    ctx.fillRect(0, 0, size, size);
    for (let y = 0; y < size; y += 7) {
      ctx.fillStyle = y % 14 === 0 ? "rgba(255,255,240,.18)" : "rgba(40,48,32,.12)";
      ctx.fillRect(0, y, size, 3);
    }
    for (let mold = 0; mold < 40; mold++) {
      ctx.fillStyle = `rgba(70,110,60,${0.15 + random() * 0.25})`;
      ctx.beginPath();
      ctx.ellipse(random() * size, random() * size, 8 + random() * 24, 5 + random() * 12, random(), 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.strokeStyle = "rgba(40,36,28,.7)";
    ctx.lineWidth = 1.5;
    for (let crack = 0; crack < 12; crack++) {
      let x = random() * size;
      let y = random() * size;
      ctx.beginPath();
      ctx.moveTo(x, y);
      for (let step = 0; step < 5; step++) {
        x += (random() - 0.5) * 40;
        y += 10 + random() * 16;
        ctx.lineTo(x, y);
      }
      ctx.stroke();
    }
  } else if (theme === "traveller") {
    const gradient = ctx.createLinearGradient(0, 0, 0, size);
    gradient.addColorStop(0, "#d5dee3");
    gradient.addColorStop(0.45, "#8ea0a8");
    gradient.addColorStop(1, "#5c6c74");
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, size, size);
    gtx.fillStyle = "#000";
    gtx.fillRect(0, 0, size, size);
    paintedGlow = true;
    ctx.strokeStyle = "rgba(20,28,32,.55)";
    ctx.lineWidth = 3;
    for (let row = 0; row < 4; row++) {
      for (let column = 0; column < 4; column++) {
        const x = 28 + column * 124;
        const y = 28 + row * 124;
        ctx.strokeRect(x, y, 96, 78);
        btx.strokeStyle = "#6a6a6a";
        btx.lineWidth = 4;
        btx.strokeRect(x, y, 96, 78);
        if ((row + column) % 2 === 0) {
          ctx.fillStyle = "#39e7ff";
          ctx.fillRect(x + 78, y + 12, 8, 8);
          gtx.fillStyle = "#fff";
          gtx.fillRect(x + 74, y + 8, 16, 16);
        }
      }
    }
  } else if (theme === "mythos") {
    ctx.fillStyle = "#07140f";
    ctx.fillRect(0, 0, size, size);
    gtx.fillStyle = "#000";
    gtx.fillRect(0, 0, size, size);
    paintedGlow = true;
    for (let swirl = 0; swirl < 8; swirl++) {
      ctx.beginPath();
      const cx = random() * size;
      const cy = random() * size;
      for (let step = 0; step < 40; step++) {
        const angle = step * 0.45 + swirl;
        const radius = step * 3.2;
        const x = cx + Math.cos(angle) * radius;
        const y = cy + Math.sin(angle) * radius * 0.6;
        if (step === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.strokeStyle = `rgba(40,90,60,${0.25 + random() * 0.35})`;
      ctx.lineWidth = 8;
      ctx.stroke();
    }
    for (let eye = 0; eye < 7; eye++) {
      const x = 60 + random() * (size - 120);
      const y = 60 + random() * (size - 120);
      ctx.fillStyle = "#d6ff62";
      ctx.beginPath();
      ctx.ellipse(x, y, 7, 18, random() * 0.6, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#06110c";
      ctx.beginPath();
      ctx.ellipse(x, y, 2.2, 10, 0, 0, Math.PI * 2);
      ctx.fill();
      gtx.fillStyle = "#fff";
      gtx.beginPath();
      gtx.ellipse(x, y, 5, 14, 0, 0, Math.PI * 2);
      gtx.fill();
    }
  }

  const maps: { map?: THREE.CanvasTexture; bumpMap?: THREE.CanvasTexture; emissiveMap?: THREE.CanvasTexture } = {
    map: makeTexture(albedo, true),
  };
  if (BUMP_THEMES.has(theme)) maps.bumpMap = makeTexture(bump);
  if (paintedGlow) maps.emissiveMap = makeTexture(glow, true);
  return maps;
}

// The theme"s own body: its albedo, bump and glow, made once per colour (bounded LRU).
export function gildedMaps(theme: GildedTheme, color: string) {
  const key = `${theme}|${color}`;
  const cached = textureCache.get(key);
  if (cached) return cached;
  const maps = paintBody(theme, color);
  textureCache.set(key, maps);
  return maps;
}
