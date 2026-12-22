// One host path for wizard requests and the GM's agent. The caller chooses
// the owner and seat. A ruleset describes its sheet, never its permissions.
const { forCampaign, forRecord } = require("./rulesetHooks.cjs");
const { character: legacy } = require("./siege.cjs");

function blank(name, table) {
  return (forCampaign(name)?.character?.blank ?? legacy.blank)(name, table);
}

function createBlank(table, name, seat) {
  const game = table.ruleset?.();
  const manifest = require("../shared/rulesets/registry.mjs").rulesetNamed(game);
  if (manifest && !manifest.blank) throw new Error("This game has no blank sheet.");
  const visibility = seat.role === "dm" ? "gm" : "owner";
  const requested = String(name ?? "").trim();
  const label = !requested || requested === "New character" ? table.records.blankCharacterName() : requested;
  return table.records.create({ type: "character", name: label, visibility, data: blank(game, table) }, seat);
}

async function build(table, input, owner, seat) {
  const game = forCampaign(table.ruleset?.());
  const rules = game ? game.character : legacy;
  // Universal native pregen claiming: when a book's pregencharsheet already holds a native
  // Maelstrom sheet (5E, 3.5E, PF1E, C&C, OSE, BECMI, Traveller, etc.), clone it cleanly with
  // its embedded portrait/token and honor owner vs released (unclaimed) table staging.
  // Rulesets with their own FG/book pregen converters (AD&D 2E, Fate) handle spec.pregen in rules.build().
  const campaignRuleset = String(table.ruleset?.() ?? "").toLowerCase();
  const useOwnPregenBuilder =
    campaignRuleset.includes("ad&d") || campaignRuleset.includes("2e") || campaignRuleset.includes("fate");
  if (input?.pregen && !useOwnPregenBuilder) {
    const rawKey = String(input.pregen);
    const wanted = rawKey.toLowerCase();
    const list = table.records.list({ type: "pregencharsheet" });
    const sheet =
      table.records.get(rawKey) ??
      list.find((item) => String(item.data?.fgPath ?? "").toLowerCase() === wanted) ??
      list.find((item) => String(item.name).toLowerCase() === wanted);
    if (sheet && sheet.type === "pregencharsheet" && sheet.data && typeof sheet.data === "object") {
      const d = sheet.data;
      // Older sample pregen records (e.g. BECMI Set 1 / B3-B6 / X3-X13) store flat fields
      // (numeric hp, text/array equipment, flat ability scores) and must go through the
      // ruleset builder (fromPregen) rather than being cloned raw into derive().
      const isFlatSample =
        (typeof d.hp === "number" || d.equipment !== undefined) &&
        !(d.hp && typeof d.hp === "object") &&
        !(d.abilities && typeof d.abilities === "object") &&
        !(d.inventorylist && typeof d.inventorylist === "object") &&
        !d.ruleset;
      if (!isFlatSample) {
        const cloned = structuredClone(d);
        delete cloned.fgPath;
        if (typeof cloned.portrait === "string" && cloned.portrait && !cloned.portrait.includes("@") && !cloned.portrait.startsWith("characters/") && !cloned.portrait.startsWith("kraken-games/") && sheet.source) {
          cloned.portrait = `${cloned.portrait}@${sheet.source}`;
        }
        if (typeof cloned.token === "string" && cloned.token && !cloned.token.includes("@") && !cloned.token.startsWith("characters/") && !cloned.token.startsWith("kraken-games/") && sheet.source) {
          cloned.token = `${cloned.token}@${sheet.source}`;
        } else if (cloned.portrait && !cloned.token) {
          cloned.token = cloned.portrait;
        }
        let data = cloned;
        if (typeof rules?.derive === "function") {
          try {
            data = await rules.derive(cloned, table);
          } catch {
            data = cloned;
          }
        }
        const cleanName = String(input.name ?? "").trim() || sheet.name.replace(/\s*\((?:Level|Term)\s+\d+\)\s*$/i, "");
        const released = Boolean(input.released) && !owner;
        const record = table.records.create(
          { type: "character", name: cleanName, owner: owner ?? "", visibility: owner ? "owner" : released ? "all" : "gm", data },
          seat ?? table.seat,
        );
        return { rules: rules ?? legacy, built: { record, problems: [] }, spec: input };
      }
    }
  }
  if (!rules?.build) throw new Error("This game has no character builder.");
  const spec = rules.gmForceOnly && seat.builtFor != null ? { ...input, force: false } : input;
  const built = await rules.build(table, spec, owner, seat);
  return { rules, built, spec };
}

async function refresh(table, record) {
  const game = forRecord(record);
  const rules = game ? game.character : legacy;
  if (!rules?.derive) {
    return { id: record.id, refreshed: false, note: "This game's sheet keeps its own numbers up to date as it is edited: nothing to refresh." };
  }
  const data = await rules.derive(record.data, table, record);
  if (table.records.get(record.id)?.data !== record.data) throw new Error("The character changed during refresh. Try again.");
  const updated = table.records.update(record.id, { data }, table.seat, { replace: true });
  return { id: updated.id, ...rules.refreshed(data) };
}

function levelDetails(record) {
  const game = forRecord(record);
  const rules = game ? game.character : legacy;
  return rules?.levelDetails?.(record.data) ?? {};
}

module.exports = { blank, createBlank, build, refresh, levelDetails };
