import * as THREE from "three";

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
