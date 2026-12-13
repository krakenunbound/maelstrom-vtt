// The expectations in docs/damage-scales.md are independent of this book.
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { strToU8, zipSync } from "fflate";
import packs from "../../electron/packs.cjs";

export const game = {
  format: "maelstrom-game", version: 2, profile: "custom", id: "echosteps", name: "Echo Steps",
  defaults: {
    band: "dot", hp: { total: 200, wounds: 0 },
    attacks: {
      dot: { name: "Dot", damage: "1d20", unit: "dot", bonus: 0 },
      ring: { name: "Ring", damage: "1d20", unit: "ring", bonus: 0 },
      bridge: { name: "Bridge", damage: "1d20", unit: "dot", bridge: true, bonus: 0 },
    },
  },
  combat: {
    health: { max: "hp.total", woundsPath: "hp.wounds", armor: "0" },
    attack: { die: "1d20", modifier: "0", target: "5" },
    damage: {
      minDamage: 1, armorSubtracts: false, bonus: "0",
      targetScale: "band || 'dot'",
      resolve: "weapon.bridge || weapon.unit == targetScale ? amount : weapon.unit == 'ring' ? amount * 10 : floor(amount / 10)",
    },
    npc: { hp: "hits", armor: "0", ac: "0" },
  },
  sheet: {
    level: "arrange", className: "sheet-5e",
    header: { identity: [{ path: "band", label: "Band", hook: "band", field: { kind: "text", label: "Band" } }] },
    tabs: [{ id: "main", label: "Echoes", parts: [
      { part: "derived", className: "five-vitals", boxes: [
        { label: "Wounds", path: "hp.wounds", className: "five-box", hook: "wounds" },
      ] },
      { part: "list", path: "attacks", hook: "echo", name: { path: "name", bold: true, flat: true },
        rowActions: [
          { hook: "attack", label: "Test", action: { ct: "attack", key: "weapon" } },
          { hook: "damage", label: "{damage}", action: { ct: "damage-roll", key: "weapon" } },
        ],
      },
    ] }],
  },
};

export function preparePacks(folder, definition = game) {
  mkdirSync(folder, { recursive: true });
  const json = value => strToU8(JSON.stringify(value));
  const name = definition.name + " Core";
  const file = join(folder, name + ".kpack");
  writeFileSync(file, zipSync({
    "kraken-pack.json": json({ format: packs.FORMAT, version: packs.VERSION, name, title: name, kind: "rules", ruleset: definition.name }),
    "game.json": json(definition),
    "records.json": json([]),
  }));
  return file;
}

export async function makeTable(tool) {
  const combat = args => tool("kraken_combat", args);
  const add = async (name, band, owner, type = "character") => {
    const record = type === "npc"
      ? await tool("kraken_record_create", { name, type, data: { band, hits: 200, attacks: game.defaults.attacks } })
      : await tool("kraken_build_character", { spec: { name }, owner });
    if (type === "character" && band !== game.defaults.band) {
      await tool("kraken_character_edit", { id: record.id, changes: [{ path: "band", value: band }] });
    }
    const state = await combat({ action: "add", recordId: record.id, hidden: false });
    return state.entries.find(e => e.recordId === record.id);
  };
  const source = await add("Echo", "dot", "Scout");
  const dot = await add("Ripple", "dot", "Scout");
  const ring = await add("Chorus", "ring", "Scout");
  const aim = async (from, ...targets) => {
    await combat({ action: "clear-targets", id: from.id });
    for (const target of targets) await combat({ action: "target", id: from.id, targetId: target.id, on: true });
  };
  return { source, dot, ring, aim, combat, add };
}
