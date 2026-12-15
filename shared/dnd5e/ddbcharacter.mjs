// D&D Beyond 5E Character JSON -> Maelstrom VTT 5E character record converter.
// Supports official D&D Beyond character-service JSON exports ({ data: { name, stats, classes, ... } }
// or bare character object { name, stats, classes, ... }). Pure JS, zero network calls.

const STAT_NAMES = ["strength", "dexterity", "constitution", "intelligence", "wisdom", "charisma"];
const ALIGNMENTS = {
  1: "Lawful Good",
  2: "Neutral Good",
  3: "Chaotic Good",
  4: "Lawful Neutral",
  5: "True Neutral",
  6: "Chaotic Neutral",
  7: "Lawful Evil",
  8: "Neutral Evil",
  9: "Chaotic Evil",
};
const num = (v, d = 0) => (v === "" || v === null || v === undefined ? d : Number.isFinite(Number(v)) ? Number(v) : d);
const rows = (arr) => Object.fromEntries(arr.map((row, i) => [`id-${String(i + 1).padStart(5, "0")}`, row]));

export function isDdbCharacterJson(raw) {
  const doc = raw?.data && typeof raw.data === "object" && Array.isArray(raw.data.classes) ? raw.data : raw;
  return Boolean(doc && typeof doc === "object" && typeof doc.name === "string" && Array.isArray(doc.stats) && Array.isArray(doc.classes));
}

export function fromDdbCharacter(raw) {
  const d = raw?.data && typeof raw.data === "object" && Array.isArray(raw.data.classes) ? raw.data : raw;
  if (!isDdbCharacterJson(d)) throw new Error("That JSON does not look like a D&D Beyond 5E character export.");

  // Compute effective 6 ability scores (base + bonus + override)
  const abilities = {};
  for (let i = 0; i < STAT_NAMES.length; i++) {
    const id = i + 1;
    const base = num(d.stats?.find((s) => s.id === id)?.value, 10);
    const bonus = num(d.bonusStats?.find((s) => s.id === id)?.value, 0);
    const over = d.overrideStats?.find((s) => s.id === id)?.value;
    const hasOverride = over !== null && over !== undefined && over !== "" && Number.isFinite(Number(over));
    let score = hasOverride ? Number(over) : base + bonus;
    // Add racial/feat stat bonuses declared in modifiers (skipped when an explicit override score is set)
    if (!hasOverride) {
      for (const group of Object.values(d.modifiers ?? {})) {
        if (!Array.isArray(group)) continue;
        for (const m of group) {
          if (m?.type === "bonus" && m?.subType === `${STAT_NAMES[i]}-score` && m.value !== "" && m.value != null && Number.isFinite(Number(m.value))) {
            score += Number(m.value);
          }
        }
      }
    }
    const saveProf = Object.values(d.modifiers ?? {}).some(
      (group) => Array.isArray(group) && group.some((m) => m?.type === "proficiency" && m?.subType === `${STAT_NAMES[i]}-saving-throws`),
    );
    abilities[STAT_NAMES[i]] = { score, saveprof: saveProf ? 1 : 0 };
  }

  const classes = (d.classes ?? []).map((cls) => ({
    name: String(cls.definition?.name ?? cls.name ?? "Adventurer"),
    level: Math.max(1, num(cls.level, 1)),
    hddie: `d${num(cls.definition?.hitDice, 8)}`,
    ...(cls.subclassDefinition?.name ? { specialization: String(cls.subclassDefinition.name) } : {}),
  }));
  const totalLevel = classes.reduce((sum, c) => sum + c.level, 0) || 1;
  const conMod = Math.floor((abilities.constitution.score - 10) / 2);
  const hpTotal = d.overrideHitPoints != null
    ? num(d.overrideHitPoints, 10)
    : Math.max(1, num(d.baseHitPoints, 8) + num(d.bonusHitPoints, 0) + conMod * totalLevel);

  const inventory = (d.inventory ?? []).map((item) => ({
    name: String(item.definition?.name ?? item.name ?? "Item"),
    count: Math.max(1, num(item.quantity, 1)),
    weight: num(item.definition?.weight, 0),
    carried: item.equipped ? 2 : 1,
    ...(item.definition?.cost ? { cost: `${item.definition.cost} gp` } : {}),
  }));

  const spells = [];
  for (const list of Object.values(d.spells ?? {})) {
    if (!Array.isArray(list)) continue;
    for (const sp of list) {
      if (!sp?.definition?.name) continue;
      spells.push({
        name: String(sp.definition.name),
        group: "Spells",
        level: num(sp.definition.level, 0),
        prepared: sp.prepared || sp.alwaysPrepared ? 1 : 0,
      });
    }
  }
  for (const cs of d.classSpells ?? []) {
    for (const sp of cs?.spells ?? []) {
      if (!sp?.definition?.name) continue;
      if (spells.some((x) => x.name === sp.definition.name)) continue;
      spells.push({
        name: String(sp.definition.name),
        group: "Spells",
        level: num(sp.definition.level, 0),
        prepared: sp.prepared || sp.alwaysPrepared ? 1 : 0,
      });
    }
  }

  const feats = (d.feats ?? [])
    .map((f) => String(f.definition?.name ?? f.name ?? "").trim())
    .filter(Boolean)
    .map((name) => ({ name }));

  const coins = Object.entries(d.currencies ?? {})
    .filter(([, amt]) => num(amt, 0) > 0)
    .map(([name, amount]) => ({ name: name.toUpperCase(), amount: num(amount, 0) }));

  const speed = num(d.race?.weightSpeeds?.normal?.walk, 30);

  const raceStr = String(d.race?.fullName ?? d.race?.baseName ?? "");
  const alignmentStr = String(d.alignment ?? ALIGNMENTS[Number(d.alignmentId)] ?? "");
  const wounds = Math.max(0, num(d.removedHitPoints, 0));

  return {
    name: String(d.name).trim(),
    race: raceStr,
    racename: raceStr,
    background: String(d.background?.definition?.name ?? d.background?.customBackground?.name ?? ""),
    alignment: alignmentStr,
    exp: num(d.currentXp, 0),
    abilities,
    classes: rows(classes),
    hp: { total: hpTotal, wounds, current: Math.max(0, hpTotal - wounds), temp: num(d.temporaryHitPoints, 0) },
    speed: { base: speed },
    featlist: rows(feats),
    inventorylist: rows(inventory),
    powers: rows(spells),
    coins: rows(coins),
    notes: [d.notes?.backstory, d.notes?.allies, d.notes?.otherNotes].filter(Boolean).join("\n\n"),
    sourceFormat: "dndbeyond-json",
  };
}
