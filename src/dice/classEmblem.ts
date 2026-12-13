// Draw one of the 12 sculpted collector class emblems on a 256x256 canvas (centred at 128,128).
export function drawClassEmblem(ctx: CanvasRenderingContext2D, emblem: string) {
  ctx.save();
  ctx.translate(128, 128);
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  if (emblem === "axe") {
    // Fierce twin-bladed hooked Barbarian greataxe
    // Central haft + spear-tip finial + diamond pommel
    ctx.beginPath();
    ctx.moveTo(0, -100);
    ctx.lineTo(10, -76);
    ctx.lineTo(9, 74);
    ctx.lineTo(15, 86);
    ctx.lineTo(0, 98);
    ctx.lineTo(-15, 86);
    ctx.lineTo(-9, 74);
    ctx.lineTo(-10, -76);
    ctx.closePath();
    ctx.fill();
    // Flared double crescent axe blades with sharp upper & lower horns
    for (const side of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(side * 12, -38);
      ctx.quadraticCurveTo(side * 44, -44, side * 78, -74);
      ctx.quadraticCurveTo(side * 96, -16, side * 74, 38);
      ctx.quadraticCurveTo(side * 42, 12, side * 12, 16);
      ctx.closePath();
      ctx.fill();
    }
    // Small notched collar ring below axe head
    ctx.fillRect(-16, 22, 32, 9);
  } else if (emblem === "lute") {
    // Ornate Bardic lyre
    ctx.lineWidth = 14;
    ctx.beginPath();
    ctx.moveTo(-54, -64);
    ctx.bezierCurveTo(-82, -20, -76, 48, -32, 70);
    ctx.lineTo(32, 70);
    ctx.bezierCurveTo(76, 48, 82, -20, 54, -64);
    ctx.stroke();
    // Top scroll horns & crossbar
    ctx.lineWidth = 12;
    ctx.beginPath();
    ctx.moveTo(-64, -58);
    ctx.lineTo(64, -58);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(-56, -66, 11, 0, Math.PI * 2);
    ctx.arc(56, -66, 11, 0, Math.PI * 2);
    ctx.fill();
    // Soundbox base
    ctx.beginPath();
    ctx.roundRect(-42, 48, 84, 34, 14);
    ctx.fill();
    // Strings
    ctx.lineWidth = 6;
    for (const sx of [-24, -8, 8, 24]) {
      ctx.beginPath();
      ctx.moveTo(sx, -56);
      ctx.lineTo(sx, 50);
      ctx.stroke();
    }
  } else if (emblem === "sunburst") {
    // Sanctified Cleric 8-point radiant sunburst
    for (let i = 0; i < 8; i++) {
      ctx.save();
      ctx.rotate((i * Math.PI) / 4);
      const long = i % 2 === 0;
      const tip = long ? 94 : 74;
      const base = long ? 16 : 12;
      ctx.beginPath();
      ctx.moveTo(0, -tip);
      ctx.lineTo(base, -34);
      ctx.lineTo(-base, -34);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }
    ctx.beginPath();
    ctx.arc(0, 0, 32, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalCompositeOperation = "destination-out";
    ctx.beginPath();
    ctx.arc(0, 0, 15, 0, Math.PI * 2);
    ctx.fill();
  } else if (emblem === "paw") {
    // Wild Druid bear paw print
    ctx.beginPath();
    ctx.ellipse(0, 26, 44, 36, 0, 0, Math.PI * 2);
    ctx.fill();
    const toes: [number, number, number, number, number][] = [
      [-58, -12, 16, 23, -0.4],
      [-22, -46, 17, 25, -0.14],
      [22, -46, 17, 25, 0.14],
      [58, -12, 16, 23, 0.4],
    ];
    for (const [tx, ty, rx, ry, rot] of toes) {
      ctx.beginPath();
      ctx.ellipse(tx, ty, rx, ry, rot, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalCompositeOperation = "destination-out";
    ctx.beginPath();
    ctx.moveTo(0, 14);
    ctx.quadraticCurveTo(14, 32, 0, 48);
    ctx.quadraticCurveTo(-14, 32, 0, 14);
    ctx.fill();
  } else if (emblem === "swords") {
    // Fighter crossed broadswords
    for (const dir of [-1, 1]) {
      ctx.save();
      ctx.rotate(dir * 0.72);
      // Blade
      ctx.beginPath();
      ctx.moveTo(0, -92);
      ctx.lineTo(13, -64);
      ctx.lineTo(11, 34);
      ctx.lineTo(-11, 34);
      ctx.lineTo(-13, -64);
      ctx.closePath();
      ctx.fill();
      // Crossguard
      ctx.beginPath();
      ctx.roundRect(-34, 30, 68, 14, 5);
      ctx.fill();
      // Grip & pommel
      ctx.fillRect(-7, 44, 14, 34);
      ctx.beginPath();
      ctx.arc(0, 82, 12, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  } else if (emblem === "palm") {
    // Monk open ki palm over flowing wind waves
    ctx.beginPath();
    ctx.roundRect(-30, -16, 60, 56, 22);
    ctx.fill();
    const fingers: [number, number, number, number, number][] = [
      [-34, -46, 13, 44, -0.12],
      [-14, -68, 14, 58, -0.04],
      [7, -72, 14, 62, 0.04],
      [27, -56, 13, 48, 0.14],
      [-48, -2, 13, 36, -0.68],
    ];
    for (const [fx, fy, fw, fh, rot] of fingers) {
      ctx.save();
      ctx.translate(fx, fy);
      ctx.rotate(rot);
      ctx.beginPath();
      ctx.roundRect(-fw / 2, -fh / 2, fw, fh, fw / 2);
      ctx.fill();
      ctx.restore();
    }
    // Ki wave ribbon underneath
    ctx.lineWidth = 12;
    ctx.beginPath();
    ctx.moveTo(-74, 64);
    ctx.bezierCurveTo(-36, 44, 24, 86, 74, 56);
    ctx.stroke();
  } else if (emblem === "shield") {
    // Paladin winged kite shield
    ctx.beginPath();
    ctx.moveTo(0, -76);
    ctx.lineTo(44, -58);
    ctx.lineTo(38, 16);
    ctx.quadraticCurveTo(26, 62, 0, 84);
    ctx.quadraticCurveTo(-26, 62, -38, 16);
    ctx.lineTo(-44, -58);
    ctx.closePath();
    ctx.fill();
    // Angelic side wings
    for (const side of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(side * 46, -40);
      ctx.bezierCurveTo(side * 96, -64, side * 98, -10, side * 78, 16);
      ctx.bezierCurveTo(side * 66, 28, side * 52, 26, side * 44, 10);
      ctx.closePath();
      ctx.fill();
    }
    // Inner sacred cross/star cutout
    ctx.globalCompositeOperation = "destination-out";
    ctx.beginPath();
    ctx.moveTo(0, -40);
    ctx.lineTo(10, -10);
    ctx.lineTo(28, -2);
    ctx.lineTo(10, 8);
    ctx.lineTo(0, 44);
    ctx.lineTo(-10, 8);
    ctx.lineTo(-28, -2);
    ctx.lineTo(-10, -10);
    ctx.closePath();
    ctx.fill();
  } else if (emblem === "arrows") {
    // Ranger crossed fletched arrows + compass star
    for (const dir of [-1, 1]) {
      ctx.save();
      ctx.rotate(dir * 0.78);
      ctx.lineWidth = 11;
      ctx.beginPath();
      ctx.moveTo(0, -74);
      ctx.lineTo(0, 74);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(0, -94);
      ctx.lineTo(20, -56);
      ctx.lineTo(0, -66);
      ctx.lineTo(-20, -56);
      ctx.closePath();
      ctx.fill();
      for (const fy of [48, 66]) {
        ctx.beginPath();
        ctx.moveTo(0, fy);
        ctx.lineTo(22, fy + 16);
        ctx.moveTo(0, fy);
        ctx.lineTo(-22, fy + 16);
        ctx.stroke();
      }
      ctx.restore();
    }
    ctx.beginPath();
    ctx.arc(0, 0, 14, 0, Math.PI * 2);
    ctx.fill();
  } else if (emblem === "dagger") {
    // Rogue domino mask pierced by a sleek stiletto dagger
    ctx.beginPath();
    ctx.moveTo(0, -90);
    ctx.lineTo(11, -24);
    ctx.lineTo(0, 88);
    ctx.lineTo(-11, -24);
    ctx.closePath();
    ctx.fill();
    ctx.beginPath();
    ctx.roundRect(-30, -40, 60, 12, 5);
    ctx.fill();
    // Domino mask across center
    ctx.beginPath();
    ctx.moveTo(-78, 4);
    ctx.bezierCurveTo(-72, -28, -24, -26, 0, -10);
    ctx.bezierCurveTo(24, -26, 72, -28, 78, 4);
    ctx.bezierCurveTo(72, 40, 26, 42, 0, 22);
    ctx.bezierCurveTo(-26, 42, -72, 40, -78, 4);
    ctx.closePath();
    ctx.fill();
    ctx.globalCompositeOperation = "destination-out";
    ctx.beginPath();
    ctx.ellipse(-36, 8, 20, 10, 0.14, 0, Math.PI * 2);
    ctx.ellipse(36, 8, 20, 10, -0.14, 0, Math.PI * 2);
    ctx.fill();
  } else if (emblem === "flame") {
    // Sorcerer roaring arcane dragon-flame
    ctx.beginPath();
    ctx.moveTo(4, -92);
    ctx.bezierCurveTo(46, -54, 78, -6, 62, 46);
    ctx.bezierCurveTo(50, 82, 16, 92, -8, 86);
    ctx.bezierCurveTo(-56, 76, -78, 28, -56, -24);
    ctx.bezierCurveTo(-44, -50, -24, -64, -22, -40);
    ctx.bezierCurveTo(-18, -66, -12, -82, 4, -92);
    ctx.closePath();
    ctx.fill();
    ctx.globalCompositeOperation = "destination-out";
    ctx.beginPath();
    ctx.moveTo(2, -26);
    ctx.bezierCurveTo(28, 4, 30, 44, 0, 56);
    ctx.bezierCurveTo(-28, 44, -24, 6, 2, -26);
    ctx.closePath();
    ctx.fill();
  } else if (emblem === "eye") {
    // Warlock all-seeing eldritch eye
    ctx.beginPath();
    ctx.moveTo(-88, 0);
    ctx.quadraticCurveTo(0, -68, 88, 0);
    ctx.quadraticCurveTo(0, 68, -88, 0);
    ctx.closePath();
    ctx.fill();
    // Eldritch radial spikes above & below
    for (const [ang, len] of [[-Math.PI / 2, 86], [-Math.PI / 2 - 0.35, 76], [-Math.PI / 2 + 0.35, 76], [Math.PI / 2, 84], [Math.PI / 2 - 0.35, 72], [Math.PI / 2 + 0.35, 72]]) {
      ctx.lineWidth = 9;
      ctx.beginPath();
      ctx.moveTo(Math.cos(ang) * 44, Math.sin(ang) * 44);
      ctx.lineTo(Math.cos(ang) * len, Math.sin(ang) * len);
      ctx.stroke();
    }
    ctx.globalCompositeOperation = "destination-out";
    ctx.beginPath();
    ctx.arc(0, 0, 28, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalCompositeOperation = "source-over";
    // Slit pupil
    ctx.beginPath();
    ctx.ellipse(0, 0, 9, 24, 0, 0, Math.PI * 2);
    ctx.fill();
  } else {
    // "spellbook": Wizard open grimoire + floating arcane star
    ctx.lineWidth = 11;
    // Left & right open pages
    ctx.beginPath();
    ctx.moveTo(0, 66);
    ctx.quadraticCurveTo(-38, 44, -80, 58);
    ctx.lineTo(-80, -18);
    ctx.quadraticCurveTo(-38, -32, 0, -6);
    ctx.quadraticCurveTo(38, -32, 80, -18);
    ctx.lineTo(80, 58);
    ctx.quadraticCurveTo(38, 44, 0, 66);
    ctx.closePath();
    ctx.fill();
    ctx.globalCompositeOperation = "destination-out";
    ctx.lineWidth = 8;
    ctx.beginPath();
    ctx.moveTo(0, -12);
    ctx.lineTo(0, 72);
    ctx.moveTo(-62, 6);
    ctx.lineTo(-18, 12);
    ctx.moveTo(-62, 26);
    ctx.lineTo(-18, 32);
    ctx.moveTo(18, 12);
    ctx.lineTo(62, 6);
    ctx.moveTo(18, 32);
    ctx.lineTo(62, 26);
    ctx.stroke();
    // Floating arcane star above the spine
    ctx.globalCompositeOperation = "source-over";
    ctx.beginPath();
    ctx.moveTo(0, -92);
    ctx.lineTo(12, -58);
    ctx.lineTo(42, -48);
    ctx.lineTo(12, -38);
    ctx.lineTo(0, -12);
    ctx.lineTo(-12, -38);
    ctx.lineTo(-42, -48);
    ctx.lineTo(-12, -58);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();
}
