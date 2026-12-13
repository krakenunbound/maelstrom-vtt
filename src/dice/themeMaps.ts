import * as THREE from "three";
import type { DiceTheme } from "./diceStore";
import { gildedMaps, isGilded, KRAKEN_PAINTED } from "./gilded";

export function themeMaps(theme: DiceTheme, color: string, accentColor = "#d8b46a"): { map?: THREE.Texture; bumpMap?: THREE.Texture; emissiveMap?: THREE.Texture } {
  if (theme === "classic") return {};
  // The Gilded Die's newer themes, as it paints them.
  if (isGilded(theme) && !KRAKEN_PAINTED.has(theme)) return gildedMaps(theme, color);
  const size = 384;
  const albedo = document.createElement("canvas");
  const bump = document.createElement("canvas");
  albedo.width = albedo.height = bump.width = bump.height = size;
  const ctx = albedo.getContext("2d")!;
  const btx = bump.getContext("2d")!;
  const base = new THREE.Color(color);
  const dark = base.clone().offsetHSL(0, 0.03, -0.2);
  const light = base.clone().offsetHSL(0, -0.03, 0.2);
  const accent = new THREE.Color(accentColor);
  let seed = ({ dragonhide: 9217, starfall: 4109, bone: 7741, magma: 6389, leviathan: 2851, marble: 3307, swirl: 5519, speckle: 8093, wood: 1201, runes: 6661, stripes: 4421 } as Record<string, number>)[theme] ?? 1;
  const random = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  ctx.fillStyle = base.getStyle();
  ctx.fillRect(0, 0, size, size);
  btx.fillStyle = "#777";
  btx.fillRect(0, 0, size, size);

  if (theme === "dragonhide") {
    const scale = 42;
    for (let row = -1; row < 11; row++)
      for (let column = -1; column < 11; column++) {
        const x = column * scale + (row % 2 ? scale / 2 : 0);
        const y = row * 34;
        ctx.beginPath();
        ctx.arc(x, y, scale * 0.58, 0.08 * Math.PI, 0.92 * Math.PI);
        ctx.strokeStyle = dark.getStyle();
        ctx.lineWidth = 7;
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(x, y - 2, scale * 0.47, 0.1 * Math.PI, 0.9 * Math.PI);
        ctx.strokeStyle = light.getStyle();
        ctx.globalAlpha = 0.38;
        ctx.lineWidth = 3;
        ctx.stroke();
        ctx.globalAlpha = 1;
        btx.beginPath();
        btx.arc(x, y, scale * 0.56, 0.08 * Math.PI, 0.92 * Math.PI);
        btx.strokeStyle = "#292929";
        btx.lineWidth = 8;
        btx.stroke();
      }
  } else if (theme === "starfall") {
    const nebula = ctx.createRadialGradient(110, 130, 8, 150, 150, 180);
    nebula.addColorStop(0, "rgba(64,150,205,.78)");
    nebula.addColorStop(0.42, "rgba(126,64,155,.48)");
    nebula.addColorStop(1, "rgba(4,9,31,0)");
    ctx.fillStyle = nebula;
    ctx.fillRect(0, 0, size, size);
    for (let i = 0; i < 230; i++) {
      const x = random() * size;
      const y = random() * size;
      const r = random() > 0.95 ? 1.8 : 0.55;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fillStyle = random() > 0.86 ? "#ffe6a8" : "#eaf4ff";
      ctx.globalAlpha = 0.45 + random() * 0.55;
      ctx.fill();
    }
    ctx.globalAlpha = 1;
    for (let i = 0; i < 90; i++) {
      const x = random() * size;
      const y = random() * size;
      btx.fillStyle = random() > 0.75 ? "#999" : "#6c6c6c";
      btx.fillRect(x, y, 1.5, 1.5);
    }
  } else if (theme === "bone") {
    for (let i = 0; i < 420; i++) {
      const shade = 120 + Math.floor(random() * 90);
      ctx.fillStyle = `rgba(${shade},${Math.floor(shade * 0.87)},${Math.floor(shade * 0.63)},${0.015 + random() * 0.045})`;
      ctx.beginPath();
      ctx.arc(random() * size, random() * size, 2 + random() * 15, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.strokeStyle = "rgba(60,42,28,.48)";
    ctx.lineWidth = 1.5;
    btx.strokeStyle = "#3b3b3b";
    btx.lineWidth = 2;
    for (let crack = 0; crack < 18; crack++) {
      let x = random() * size;
      let y = random() * size;
      ctx.beginPath();
      btx.beginPath();
      ctx.moveTo(x, y);
      btx.moveTo(x, y);
      for (let step = 0; step < 5; step++) {
        x += (random() - 0.5) * 28;
        y += 9 + random() * 19;
        ctx.lineTo(x, y);
        btx.lineTo(x, y);
      }
      ctx.stroke();
      btx.stroke();
    }
  } else if (theme === "magma") {
    ctx.fillStyle = "#140e12";
    ctx.fillRect(0, 0, size, size);
    btx.fillStyle = "#8a8a8a";
    btx.fillRect(0, 0, size, size);
    for (let vein = 0; vein < 18; vein++) {
      let x = random() * size;
      let y = -20;
      ctx.beginPath();
      btx.beginPath();
      ctx.moveTo(x, y);
      btx.moveTo(x, y);
      while (y < size + 20) {
        x += (random() - 0.5) * 34;
        y += 18 + random() * 25;
        ctx.lineTo(x, y);
        btx.lineTo(x, y);
      }
      ctx.shadowColor = "#ff4d0a";
      ctx.shadowBlur = 13;
      ctx.strokeStyle = random() > 0.65 ? "#ffd35a" : "#f04a16";
      ctx.lineWidth = 1.5 + random() * 3;
      ctx.stroke();
      ctx.shadowBlur = 0;
      btx.strokeStyle = "#202020";
      btx.lineWidth = 4;
      btx.stroke();
    }
  } else if (theme === "marble") {
    // Veins of the accent colour wandering through the stone, soft and sharp.
    for (let vein = 0; vein < 22; vein++) {
      let x = random() * size;
      let y = random() * size;
      let angle = random() * Math.PI * 2;
      ctx.beginPath();
      btx.beginPath();
      ctx.moveTo(x, y);
      btx.moveTo(x, y);
      for (let step = 0; step < 40; step++) {
        angle += (random() - 0.5) * 0.7;
        x += Math.cos(angle) * 9;
        y += Math.sin(angle) * 9;
        ctx.lineTo(x, y);
        btx.lineTo(x, y);
      }
      ctx.strokeStyle = accent.getStyle();
      ctx.globalAlpha = vein % 4 === 0 ? 0.85 : 0.34;
      ctx.lineWidth = vein % 4 === 0 ? 2.2 : 5 + random() * 7;
      ctx.filter = vein % 4 === 0 ? "none" : "blur(3px)";
      ctx.stroke();
      ctx.filter = "none";
      btx.strokeStyle = "#6a6a6a";
      btx.lineWidth = 1.5;
      btx.stroke();
    }
    ctx.globalAlpha = 1;
  } else if (theme === "swirl") {
    // Two colours stirred together, like swirled resin.
    for (let band = 0; band < 26; band++) {
      ctx.beginPath();
      const offset = band * 0.42;
      for (let t = 0; t <= 1; t += 0.01) {
        const r = t * size * 0.75;
        const a = offset + t * 9;
        const x = size / 2 + Math.cos(a) * r;
        const y = size / 2 + Math.sin(a) * r;
        if (t === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.strokeStyle = (band % 2 ? accent : light).getStyle();
      ctx.globalAlpha = band % 2 ? 0.5 : 0.18;
      ctx.lineWidth = 9 + random() * 10;
      ctx.filter = "blur(4px)";
      ctx.stroke();
    }
    ctx.filter = "none";
    ctx.globalAlpha = 1;
  } else if (theme === "speckle") {
    // Flecks of the accent colour and a little gold, as glitter in resin.
    for (let i = 0; i < 900; i++) {
      const x = random() * size;
      const y = random() * size;
      const big = random() > 0.93;
      ctx.fillStyle = random() > 0.82 ? "#f6dc9a" : accent.getStyle();
      ctx.globalAlpha = 0.35 + random() * 0.65;
      ctx.beginPath();
      ctx.arc(x, y, big ? 2.2 : 0.5 + random() * 1.1, 0, Math.PI * 2);
      ctx.fill();
      if (big) {
        btx.fillStyle = "#a0a0a0";
        btx.fillRect(x - 1, y - 1, 2, 2);
      }
    }
    ctx.globalAlpha = 1;
  } else if (theme === "wood") {
    // Growth rings and grain, darker in the accent colour.
    for (let ring = 0; ring < 46; ring++) {
      ctx.beginPath();
      btx.beginPath();
      const y0 = ring * (size / 40) - 20;
      for (let x = -10; x <= size + 10; x += 6) {
        const y = y0 + Math.sin(x * 0.018 + ring * 0.31) * 10 + Math.sin(x * 0.07 + ring) * 2.5;
        if (x < 0) {
          ctx.moveTo(x, y);
          btx.moveTo(x, y);
        } else {
          ctx.lineTo(x, y);
          btx.lineTo(x, y);
        }
      }
      ctx.strokeStyle = accent.getStyle();
      ctx.globalAlpha = 0.18 + random() * 0.32;
      ctx.lineWidth = 1 + random() * 3.5;
      ctx.stroke();
      btx.strokeStyle = "#5c5c5c";
      btx.lineWidth = 1.5;
      btx.stroke();
    }
    ctx.globalAlpha = 1;
  } else if (theme === "runes") {
    // Runes carved all over, filled with the accent colour.
    const glyphs = "ᚠᚢᚦᚨᚱᚲᚷᚹᚺᚾᛁᛃᛇᛈᛉᛊᛏᛒᛖᛗᛚᛜᛞᛟ";
    ctx.textAlign = btx.textAlign = "center";
    ctx.textBaseline = btx.textBaseline = "middle";
    for (let row = 0; row < 7; row++)
      for (let column = 0; column < 7; column++) {
        const glyph = glyphs[Math.floor(random() * glyphs.length)];
        const x = column * (size / 6.5) + (row % 2) * 18 + 10;
        const y = row * (size / 6.5) + 14;
        ctx.font = btx.font = `700 ${26 + Math.floor(random() * 10)}px "Segoe UI Historic", "Noto Sans Runic", serif`;
        ctx.fillStyle = accent.getStyle();
        ctx.globalAlpha = 0.5;
        ctx.shadowColor = accent.getStyle();
        ctx.shadowBlur = 8;
        ctx.fillText(glyph, x, y);
        ctx.shadowBlur = 0;
        btx.fillStyle = "#3a3a3a";
        btx.fillText(glyph, x, y);
      }
    ctx.globalAlpha = 1;
  } else if (theme === "stripes") {
    // Bold diagonal bands in the accent colour.
    ctx.save();
    ctx.translate(size / 2, size / 2);
    ctx.rotate(-Math.PI / 4);
    for (let band = -10; band < 10; band++) {
      if (band % 2) continue;
      ctx.fillStyle = accent.getStyle();
      ctx.globalAlpha = 0.85;
      ctx.fillRect(-size, band * 30, size * 2, 30);
      btx.save();
      btx.translate(size / 2, size / 2);
      btx.rotate(-Math.PI / 4);
      btx.fillStyle = "#8a8a8a";
      btx.fillRect(-size, band * 30, size * 2, 2);
      btx.restore();
    }
    ctx.restore();
    ctx.globalAlpha = 1;
  } else {
    for (let wave = -2; wave < 14; wave++) {
      ctx.beginPath();
      btx.beginPath();
      for (let x = -10; x <= size + 10; x += 8) {
        const y = wave * 32 + Math.sin(x * 0.045 + wave * 0.8) * 11;
        if (x < 0) {
          ctx.moveTo(x, y);
          btx.moveTo(x, y);
        } else {
          ctx.lineTo(x, y);
          btx.lineTo(x, y);
        }
      }
      ctx.strokeStyle = wave % 2 ? dark.getStyle() : light.getStyle();
      ctx.globalAlpha = 0.42;
      ctx.lineWidth = 4;
      ctx.stroke();
      btx.strokeStyle = wave % 2 ? "#555" : "#9a9a9a";
      btx.lineWidth = 5;
      btx.stroke();
    }
    ctx.globalAlpha = 1;
    for (let i = 0; i < 75; i++) {
      ctx.fillStyle = "rgba(205,255,235,.55)";
      ctx.beginPath();
      ctx.arc(random() * size, random() * size, 0.5 + random() * 1.4, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  const map = new THREE.CanvasTexture(albedo);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  const bumpMap = new THREE.CanvasTexture(bump);
  bumpMap.wrapS = bumpMap.wrapT = THREE.RepeatWrapping;
  return { map, bumpMap };
}
