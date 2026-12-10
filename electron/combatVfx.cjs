// Combat Map VFX classifier & options cleaner.
// Default table mode is OFF (classic tabletop first). When the GM enables
// Combat Map VFX ("all" or "custom"), attacks, ranged shots, spells, healing,
// misses and crits emit lightweight coordinate-based VFX events to clients.
// Every player can still independently disable or tune them locally on their
// own machine (with smart hardware auto-detection).

const VFX_CATEGORIES = ["melee", "ranged", "spells", "healing", "misses", "crits"];

function defaultCombatVfxOptions() {
  return {
    mode: "off", // "off" | "all" | "custom"
    intensity: "standard", // "subtle" | "standard" | "cinematic"
    categories: {
      melee: true,
      ranged: true,
      spells: true,
      healing: true,
      misses: true,
      crits: true,
    },
  };
}

function cleanCombatVfxOptions(raw) {
  const def = defaultCombatVfxOptions();
  if (!raw || typeof raw !== "object") return def;
  const mode = ["off", "all", "custom"].includes(raw.mode) ? raw.mode : def.mode;
  const intensity = ["subtle", "standard", "cinematic"].includes(raw.intensity) ? raw.intensity : def.intensity;
  const srcCats = raw.categories && typeof raw.categories === "object" ? raw.categories : {};
  const categories = {};
  for (const key of VFX_CATEGORIES) categories[key] = typeof srcCats[key] === "boolean" ? srcCats[key] : true;
  return { mode, intensity, categories };
}

function categoryEnabled(opts, category) {
  const clean = cleanCombatVfxOptions(opts);
  if (clean.mode === "off") return false;
  if (clean.mode === "all") return true;
  return clean.categories[category] !== false;
}

// Element / damage-type classifier shared by spells, elemental weapons, and AoEs.
const ELEMENT_PATTERNS = [
  ["fire", /\b(fire|flame|flam|burn|scorch|inferno|immolat|meteor|hellish|pyro|magma|lava|ember|heat|thermal|plasma|incinerat|dragon.?s breath)/i],
  ["cold", /\b(cold|frost|ice|icy|freez|chill|blizzard|sleet|cone of cold|snow|glacier|cryo)/i],
  ["lightning", /\b(lightning|shock|electric|spark|volt|arc|storm|chain lightning|call lightning|witch bolt)/i],
  ["thunder", /\b(thunder|sonic|shatter|boom|shockwave|concuss)/i],
  ["acid", /\b(acid|corros|caustic|vitriol|melt|ooze)/i],
  ["poison", /\b(poison|venom|toxic|cloudkill|stinking cloud|blight|plague)/i],
  ["necrotic", /\b(necrot|necro|wither|inflict|vampir|death|drain|chill touch|finger of death|toll the dead|shadow|negative|entrop)/i],
  ["radiant", /\b(radiant|holy|sacred|sunbeam|sunburst|guiding bolt|smite|searing|divine|light\b|turn undead|flame strike|dawn)/i],
  ["psychic", /\b(psychic|mind|mental|telepath|vicious mockery|dissonant|phantasm|synaptic|psionic)/i],
  ["force", /\b(force|magic missile|eldritch|disintegrat|spiritual weapon|wall of force)/i],
];

const RANGED_LASER = /\b(laser|blaster|plasma|pulse|phaser|gauss|railgun|beam|ion|disruptor|rifle|pistol|carbine|shotgun|autocannon|turret|torpedo|gun)\b/i;
const RANGED_BOLT = /\b(crossbow|arbalest|quarrel|ballista)\b/i;
const RANGED_ARROW = /\b(bow|longbow|shortbow|composite bow|arrow|recurv|elven bow)\b/i;
const RANGED_THROWN = /\b(javelin|sling|dart|shuriken|throwing|thrown|handaxe|hand axe|spear \(r\)|dagger \(r\)|boulder|rock|stone|net|flask|alchemist|oil|grenade)\b/i;
const MELEE_BLUNT = /\b(mace|hammer|warhammer|maul|club|greatclub|flail|morningstar|staff|quarterstaff|quarter staff|fist|unarmed|slam|stomp|tail|crush|bash|bludgeon|cudgel|sap|truncheon)\b/i;
const MELEE_PIERCE = /\b(dagger|rapier|spear|pike|lance|trident|pick|stiletto|dirk|bite|sting|gore|horn|tusk|fang|beak|pierc|thrust|estoc|short ?sword)\b/i;
const HEAL_WORDS = /\b(heal|cure|mend|restore|lay on hands|second wind|regenerat|reviv|healing word|prayer of healing|mass cure|aid)\b/i;
const BUFF_WORDS = /\b(bless|haste|shield|heroism|guidance|barkskin|stoneskin|mage armor|protection|sanctuary|valor|inspir|ward|aura|invisib|fly)\b/i;

function detectElement(text) {
  for (const [el, re] of ELEMENT_PATTERNS) if (re.test(text)) return el;
  return "";
}

function firstD20(roll) {
  const term = roll?.terms?.find((item) => item.kind === "dice" && item.sides === 20);
  if (!term || !Array.isArray(term.rolls)) return null;
  const idx = term.rolls.findIndex((_, i) => term.kept?.[i] !== false);
  return idx >= 0 ? term.rolls[idx] : null;
}

// Extract target names from combat chat labels/text:
// e.g. "[ATTACK] Longsword -> [at Orc 1] [HIT]" or "-> Goblin 2: 7 (Wounded)"
function extractTargetNames(label, text) {
  const names = [];
  const combined = `${label}\n${text}`;
  for (const m of combined.matchAll(/->\s*\[(?:at|on|to)\s+([^\]]+)\]/gi)) {
    const n = String(m[1] ?? "").trim();
    if (n && !names.includes(n)) names.push(n);
  }
  if (!names.length) {
    for (const m of combined.matchAll(/->\s*([^:\[\]\n]+?)(?:\s*[:\[]|\s*$)/g)) {
      const n = String(m[1] ?? "").trim();
      if (n && n.length <= 60 && !/^(EXPIRED|HIT|MISS|CRIT)/i.test(n) && !names.includes(n)) names.push(n);
    }
  }
  return names;
}

function findTokenByName(tokens, name, recordId) {
  if (recordId) {
    const byRec = tokens.find((t) => t.recordId === recordId);
    if (byRec) return byRec;
  }
  const low = String(name ?? "").trim().toLowerCase();
  if (!low) return null;
  return tokens.find((t) => String(t.name ?? "").trim().toLowerCase() === low)
    ?? tokens.find((t) => String(t.unidentified ?? "").trim().toLowerCase() === low)
    ?? null;
}

// Build a VFX descriptor for a chat entry, or null if none applies.
// ctx: { options, tokens, combatEntries, templates, sceneId, gridSize }
function vfxForChat(entry, ctx) {
  if (!entry || entry.local || !ctx?.sceneId) return null;
  const opts = cleanCombatVfxOptions(ctx.options?.combatVfx);
  if (opts.mode === "off") return null;

  const label = String(entry.roll?.label ?? "");
  const text = String(entry.text ?? "");
  const tag = /^\[([A-Z ]+)\]/.exec(label)?.[1] ?? /^\[([A-Z ]+)\]/.exec(text)?.[1] ?? "";
  if (!tag) return null;

  const isAttack = tag === "ATTACK" || tag === "SHIP ATTACK";
  const isDamage = tag === "DAMAGE" || tag === "SHIP DAMAGE";
  const isHeal = tag === "HEAL";
  const isCast = tag === "CAST";
  if (!isAttack && !isDamage && !isHeal && !isCast) return null;

  // Skip bleeding/dying tick lines — not a combat strike.
  if (isDamage && /^\[DAMAGE\]\s*(Dying|Bleeding out)\b/i.test(label || text)) return null;

  const tokens = Array.isArray(ctx.tokens) ? ctx.tokens : [];
  if (!tokens.length) return null;

  const fromToken = findTokenByName(tokens, entry.from, entry.recordId);
  const targetNames = extractTargetNames(label, text);
  let toTokens = targetNames.map((name) => findTokenByName(tokens, name, null)).filter(Boolean);

  // Fallback to active combatant's targets if label omitted "-> [at ...]"
  if (!toTokens.length && fromToken && Array.isArray(ctx.combatEntries)) {
    const ctEntry = ctx.combatEntries.find((c) => c.tokenId === fromToken.id || (fromToken.recordId && c.recordId === fromToken.recordId));
    if (ctEntry && Array.isArray(ctEntry.targets) && ctEntry.targets.length) {
      for (const tid of ctEntry.targets) {
        const tEntry = ctx.combatEntries.find((c) => c.id === tid);
        const tok = tEntry ? tokens.find((t) => t.id === tEntry.tokenId || (tEntry.recordId && t.recordId === tEntry.recordId)) : null;
        if (tok && !toTokens.some((x) => x.id === tok.id)) toTokens.push(tok);
      }
    }
  }

  const cleanActionName = label
    .replace(/^\[[A-Z ]+\]\s*/, "")
    .replace(/->.*$/, "")
    .replace(/\[(AC|HIT|MISS|NO TARGET|TYPE|SUCCESS|FAILURE|CB|HALF|EFFECT|CRITICAL|CRIT|FUMBLE|MANUAL)[^\]]*\]/gi, "")
    .trim();

  const words = `${cleanActionName} ${label} ${text}`;
  const isMiss = isAttack && /\[MISS\]|\[AUTOMATIC MISS\]|\[FUMBLE\]/i.test(label);
  const isCrit = (isAttack || isDamage) && (/\[CRIT(?:ICAL)?\]/i.test(label) || (isAttack && firstD20(entry.roll) === 20));
  const typeTag = /\[TYPE:\s*([^\]]+)\]/i.exec(label)?.[1] ?? "";
  const element = detectElement(`${typeTag} ${cleanActionName}`);
  const rangedHint = /\(R\)|ranged|missile|thrown/i.test(cleanActionName) || RANGED_ARROW.test(cleanActionName) || RANGED_BOLT.test(cleanActionName) || RANGED_LASER.test(cleanActionName) || RANGED_THROWN.test(cleanActionName) || tag === "SHIP ATTACK" || tag === "SHIP DAMAGE";

  // Check if there is a matching recent spell template for AoE casts.
  const templates = Array.isArray(ctx.templates) ? ctx.templates : [];
  const matchingTemplate = isCast || (isDamage && element)
    ? [...templates].reverse().find((tpl) => cleanActionName && String(tpl.label ?? "").toLowerCase().includes(cleanActionName.toLowerCase().slice(0, 12)))
    : null;

  let category = "melee";
  let style = "slash";

  if (isHeal || (isCast && HEAL_WORDS.test(cleanActionName))) {
    category = "healing";
    style = "heal";
    if (!toTokens.length && fromToken) toTokens = [fromToken];
  } else if (isCast) {
    if (BUFF_WORDS.test(cleanActionName)) {
      category = "healing";
      style = "buff";
      if (!toTokens.length && fromToken) toTokens = [fromToken];
    } else {
      category = "spells";
      if (/magic missile/i.test(cleanActionName)) style = "missile";
      else style = element || "arcane";
    }
  } else if (isMiss) {
    category = "misses";
    style = rangedHint ? (RANGED_LASER.test(cleanActionName) ? "laser" : RANGED_BOLT.test(cleanActionName) ? "bolt" : RANGED_THROWN.test(cleanActionName) ? "thrown" : "arrow") : "miss";
  } else if (isAttack) {
    if (element && /bolt|ray|blast|orb|beam|flame|frost|shock|touch|spell/i.test(words)) {
      category = "spells";
      style = element;
    } else if (rangedHint) {
      category = "ranged";
      style = RANGED_LASER.test(cleanActionName) ? "laser" : RANGED_BOLT.test(cleanActionName) ? "bolt" : RANGED_THROWN.test(cleanActionName) ? "thrown" : "arrow";
    } else {
      category = "melee";
      style = MELEE_BLUNT.test(cleanActionName) ? "blunt" : MELEE_PIERCE.test(cleanActionName) ? "pierce" : "slash";
    }
  } else if (isDamage) {
    // Only trigger VFX on damage rolls for elemental/spell bursts or when no attack roll preceded (e.g., save spells / AoE damage / Cairn auto-hit).
    if (element) {
      category = "spells";
      style = element;
    } else if (rangedHint) {
      category = "ranged";
      style = RANGED_LASER.test(cleanActionName) ? "laser" : RANGED_BOLT.test(cleanActionName) ? "bolt" : RANGED_THROWN.test(cleanActionName) ? "thrown" : "arrow";
    } else {
      category = "melee";
      style = MELEE_BLUNT.test(cleanActionName) ? "blunt" : MELEE_PIERCE.test(cleanActionName) ? "pierce" : "slash";
    }
  }

  // Respect GM category switches.
  if (!categoryEnabled(opts, category)) return null;
  const critAllowed = isCrit && categoryEnabled(opts, "crits");

  // Need either a template or at least one target (or caster for self-buff/heal).
  if (!matchingTemplate && !toTokens.length) return null;

  const gridSize = Math.max(16, Number(ctx.gridSize) || 70);
  const from = fromToken ? { x: fromToken.x, y: fromToken.y, tokenId: fromToken.id, hidden: Boolean(fromToken.hidden), size: Math.max(1, Number(fromToken.squares) || 1) * gridSize } : null;
  const to = toTokens.slice(0, 12).map((tok) => ({
    x: tok.x,
    y: tok.y,
    tokenId: tok.id,
    hidden: Boolean(tok.hidden),
    size: Math.max(1, Number(tok.squares) || 1) * gridSize,
  }));

  const area = matchingTemplate
    ? {
        shape: matchingTemplate.shape,
        x: matchingTemplate.x,
        y: matchingTemplate.y,
        size: matchingTemplate.size,
        width: matchingTemplate.width,
        angle: matchingTemplate.angle,
        spread: matchingTemplate.spread,
      }
    : null;

  return {
    id: `vfx-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
    sceneId: ctx.sceneId,
    category,
    style,
    intensity: opts.intensity,
    crit: critAllowed,
    miss: isMiss,
    label: cleanActionName.slice(0, 60),
    from,
    to,
    area,
    secret: Boolean(entry.secret || entry.self || entry.tower),
    waitDice: Boolean(entry.roll),
    at: Date.now(),
  };
}

// Build a spell-template VFX burst when an AoE template is placed on the map.
function vfxForTemplate(template, ctx) {
  if (!template || !ctx?.sceneId) return null;
  const opts = cleanCombatVfxOptions(ctx.options?.combatVfx);
  if (!categoryEnabled(opts, "spells")) return null;
  const name = String(template.label ?? "");
  const element = detectElement(name) || "arcane";
  const caster = ctx.casterTokenId ? (ctx.tokens ?? []).find((t) => t.id === ctx.casterTokenId) : null;
  const gridSize = Math.max(16, Number(ctx.gridSize) || 70);
  return {
    id: `vfx-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
    sceneId: ctx.sceneId,
    category: "spells",
    style: element,
    intensity: opts.intensity,
    crit: false,
    miss: false,
    label: name.slice(0, 60),
    from: caster ? { x: caster.x, y: caster.y, tokenId: caster.id, hidden: Boolean(caster.hidden), size: Math.max(1, Number(caster.squares) || 1) * gridSize } : null,
    to: [{ x: template.x, y: template.y, tokenId: "", hidden: false, size: gridSize }],
    area: {
      shape: template.shape,
      x: template.x,
      y: template.y,
      size: template.size,
      width: template.width,
      angle: template.angle,
      spread: template.spread,
    },
    secret: false,
    waitDice: false,
    at: Date.now(),
  };
}

// Strip hidden tokens / secret events when sending to a player seat.
function vfxForSeat(vfx, seat) {
  if (!vfx) return null;
  if (seat?.role === "dm") return vfx;
  if (vfx.secret) return null;
  const visibleTo = (vfx.to ?? []).filter((t) => !t.hidden);
  if (!vfx.area && !visibleTo.length) return null;
  const visibleFrom = vfx.from && !vfx.from.hidden ? vfx.from : null;
  return { ...vfx, from: visibleFrom, to: visibleTo };
}

module.exports = {
  VFX_CATEGORIES,
  defaultCombatVfxOptions,
  cleanCombatVfxOptions,
  categoryEnabled,
  vfxForChat,
  vfxForTemplate,
  vfxForSeat,
  detectElement,
};
