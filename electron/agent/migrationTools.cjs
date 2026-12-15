"use strict";
// Agent Migration MCP Toolkit: gives AI agents structured, machine-verified
// tools to scan, import, verify, and scaffold migrations from Fantasy Grounds,
// Foundry VTT, Dungeondraft/UVTT, PDFs, and custom v2 rulesets.

const { out, string, object } = require("./toolSupport.cjs");

const TOOLS = [
  {
    name: "kraken_migrate_scan",
    description:
      "Scan any file or folder (or omit path to scan the GM's installed Fantasy Grounds & Foundry VTT data folders) and auto-detect migratable VTT assets: FG .mod files, unpacked FG module folders, FG live campaigns (campaigns/<name>), Foundry modules (folders or .zip), Foundry live worlds (worlds/<id>), Adventure Bundler map zips, UVTT/DD2VTT maps, Dungeondraft packs, PDFs, .kpack files, D&D Beyond character JSON, or Roll20 exports. Read-only: never modifies source files.",
    inputSchema: object({
      path: string("Optional absolute path to a file or folder to classify/inspect; omit to scan detected FG & Foundry data folders"),
    }),
    async run(args, ctx) {
      if (ctx.migrate?.scan) return out(await ctx.migrate.scan({ path: args.path ?? "" }));
      return out(require("../importers/migrateService.cjs").scanEnvironment({ targetPath: args.path ?? "" }));
    },
  },
  {
    name: "kraken_migrate_campaign",
    description:
      "Import a live Fantasy Grounds campaign folder (campaigns/<name> with campaign.xml / db.xml) or Foundry VTT world folder (worlds/<id> with world.json + data/ LevelDB or NeDB) directly into a ready-to-play Maelstrom VTT campaign. Transfers PCs into the Party Sheet, homebrew NPCs, Story/Journals, Notes, Items, Spells, Encounters, Parcels, Quests, Tables, Maps (walls/lights/pins), campaign images/tokens/portraits, and matches active FG modules to installed .kpack books. Pass dryRun: true to preview counts and diagnostics without creating a campaign.",
    inputSchema: object(
      {
        path: string("Absolute path to an FG campaign folder or Foundry world folder"),
        name: string("Optional target Maelstrom campaign name (defaults to source campaign/world name, auto-uniqued)"),
        dryRun: { type: "boolean", description: "Preview what would be imported without creating a campaign" },
      },
      ["path"],
    ),
    async run(args, ctx) {
      if (!ctx.migrate?.campaign) throw new Error("Campaign migration requires the Maelstrom desktop backend.");
      return out(await ctx.migrate.campaign({ path: String(args.path ?? ""), name: args.name ? String(args.name) : "", dryRun: Boolean(args.dryRun) }));
    },
  },
  {
    name: "kraken_pack_import",
    description:
      "Unified auto-detecting pack importer: give any Fantasy Grounds .mod file, unpacked FG module folder (containing definition.xml), Foundry VTT module folder or .zip (containing module.json), or existing .kpack file. Auto-detects the format and queues conversion into Documents/Maelstrom VTT/Packs/<Game>/ (check progress with kraken_packs list).",
    inputSchema: object(
      {
        path: string("Absolute path to a .mod file, unpacked FG folder, Foundry module folder/.zip, or .kpack"),
      },
      ["path"],
    ),
    async run(args, ctx) {
      if (!ctx.migrate?.packImport) throw new Error("Pack import requires the Maelstrom desktop backend.");
      return out(await ctx.migrate.packImport({ path: String(args.path ?? "") }));
    },
  },
  {
    name: "kraken_pack_verify",
    description:
      "Audit any .kpack file and return a structured JSON health report: manifest integrity, duplicate/missing record IDs, record counts by type, missing media files referenced by records, empty roll tables, broken internal links, game.json ruleset consistency, and any embedded FG/Foundry converter self-healing diagnostics.",
    inputSchema: object(
      {
        path: string("Absolute path to a .kpack file to verify"),
      },
      ["path"],
    ),
    async run(args, ctx) {
      if (ctx.migrate?.packVerify) return out(await ctx.migrate.packVerify({ path: String(args.path ?? "") }));
      return out(require("../importers/migrateService.cjs").verifyPack(String(args.path ?? "")));
    },
  },
  {
    name: "kraken_ruleset_tools",
    description:
      "Accelerate building drop-in declarative v2 ruleset packs (game.json with profile: 'custom', zero MVTT engine code changes). action 'scaffold': generate a valid starter ruleset definition (and write kraken-pack.json + game.json + records.json when outDir is given); 'validate': parse and validate a game.json / pack folder / .kpack against Maelstrom's real packgame definition & manifest loader; 'smoke': validate and run deriveCustom() on a starter character to prove formulas and defaults execute cleanly.",
    inputSchema: object(
      {
        action: { type: "string", enum: ["scaffold", "validate", "smoke"] },
        path: string("validate/smoke: path to game.json, pack source folder, or .kpack"),
        name: string("scaffold: game display name (e.g. 'Calvin & Hobbes RPG')"),
        id: string("scaffold: optional alphanumeric id"),
        blurb: string("scaffold: short description"),
        outDir: string("scaffold: optional folder path to write starter kraken-pack.json, game.json, records.json"),
        coreDie: string("scaffold: core check die formula (default '1d20')"),
        initDie: string("scaffold: initiative die formula (default '1d20')"),
        diceTray: { type: "array", items: { type: "string" }, description: "scaffold: dice tray slots (e.g. ['d6', 'd6'])" },
        attributes: { type: "array", items: { type: "object" }, description: "scaffold: [{ key, label, default }]" },
        game: { type: "object", description: "validate/smoke: optional inline game.json object instead of path" },
      },
      ["action"],
    ),
    async run(args, ctx) {
      if (ctx.migrate?.ruleset) return out(await ctx.migrate.ruleset(args));
      return out(await require("../importers/migrateService.cjs").rulesetTools(args.action, args));
    },
  },
];

module.exports = { TOOLS };
