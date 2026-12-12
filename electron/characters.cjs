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
