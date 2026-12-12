// Combat rules for Ironsworn and Starforged.
function create(services) {
  const {
    changed, cleanEntry, find, num, record, table,
  } = services;

  // Ironsworn: a foe's health is its progress track (each point of damage a mark of progress by its rank,
  // enough to fill it defeats it); a character's is health 0-5 (past 0, momentum).
  function healthIron(entry) {
    const linked = record(entry);
    if (linked?.type === "character") {
      const health = Math.max(0, Math.min(5, num(linked.data?.meters?.health, 5)));
      const percent = Math.round(((5 - health) / 5) * 100);
      return health === 0 ? { status: "Down", percent: 100, color: "#6C2DC7" } : health === 5 ? { status: "Healthy", percent: 0, color: "#00C000" } : { status: "Wounded", percent, color: health <= 2 ? "#E06000" : "#C0C000" };
    }
    const iron = entry.iron ?? { ticks: 0 };
    if (iron.defeated) return { status: "Defeated", percent: 100, color: "#404040" };
    const boxes = Math.min(10, Math.floor(num(iron.ticks, 0) / 4));
    return { status: boxes ? `Progress ${boxes}/10` : "Fresh", percent: boxes * 10, color: boxes >= 6 ? "#E06000" : boxes ? "#C0C000" : "#00C000" };
  }
  async function applyIron(entry, delta, why) {
    const linked = record(entry);
    if (linked?.type === "character") {
      const rules = require("../../shared/ironsworn/rules.mjs");
      const next = delta > 0 ? rules.suffer(linked.data, "health", delta).data : rules.adjust(linked.data, "health", -delta);
      table().records.update(linked.id, { data: rules.derive(next) }, table().seat, { replace: true });
      table().say(`${why} -> ${entry.name}: ${delta > 0 ? `${delta} harm` : `+${-delta} health`} (health ${rules.derive(next).meters.health}/5)`, "Combat", entry.hidden);
    } else {
      const iron = entry.iron ?? { rank: "dangerous", ticks: 0 };
      const per = { troublesome: 12, dangerous: 8, formidable: 4, extreme: 2, epic: 1 }[iron.rank] ?? 8;
      const ticks = Math.max(0, Math.min(40, iron.ticks + delta * per));
      entry.iron = { ...iron, ticks, defeated: delta > 0 && ticks >= 40 ? true : delta < 0 ? false : iron.defeated };
      table().say(`${why} -> ${entry.name}: ${Math.abs(delta)} ${delta > 0 ? "harm (progress marked)" : "progress cleared"}, ${Math.floor(ticks / 4)}/10${entry.iron.defeated ? ": out of the fight" : ""}`, "Combat", entry.hidden);
    }
    changed();
  }

  async function initiative(pick, seat, extra) {
    // Ironsworn: no initiative dice: those with the initiative (in control) first, then the rest.
    for (const entry of pick) entry.initresult = record(entry)?.type === "character" ? (record(entry).data?.control ? 3 : 2) : 1;
    changed();
  }

  return {
    ironState(id, patch) {
      const entry = find(id);
      entry.iron = cleanEntry({ iron: { ...(entry.iron ?? {}), ...(patch ?? {}) } }).iron;
      changed();
      return entry.iron;
    },
    initialBonus: (source) => num(source?.data?.initiative?.misc, 0),
    initialize(entry, source, input) {
      if (source?.type !== "character") entry.iron = cleanEntry({ iron: { rank: input.rank ?? source?.data?.rank ?? "dangerous", ticks: 0 } }).iron;
    },
    view: (entry, rec, { isChar }) => ({ iron: isChar ? { control: Boolean(rec.data?.control), momentum: num(rec.data?.momentum, 0), health: num(rec.data?.meters?.health, 0), spirit: num(rec.data?.meters?.spirit, 0) } : { ...(entry.iron ?? { rank: "dangerous", ticks: 0 }), harm: ["troublesome", "dangerous", "formidable", "extreme", "epic"].indexOf(entry.iron?.rank ?? "dangerous") + 1 } }),
    health: healthIron, applyWounds: applyIron, initiative,
    weapon() { throw new Error("Ironsworn has no attack rolls: make a move (Strike, Clash) from the sheet against a foe, or mark its progress."); },
  };
}

module.exports = { create };
