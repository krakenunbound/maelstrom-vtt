const { out, string, number, object } = require("./toolSupport.cjs");

const { saveChoices } = require("../../shared/save-policy.mjs");

const TOOLS = [
  {
    name: "kraken_status",
    description: "What Maelstrom VTT is doing: whether a campaign is hosted, its port, who is connected, the scene on the table, and how many records of each type exist. Call this first.",
    inputSchema: object({}),
    run(_args, ctx) {
      const table = ctx.table();
      const hosting = ctx.hosting();
      if (!table || !hosting) return out({ hosting: false, campaigns: ctx.campaigns.list().length });
      const counts = {};
      for (const record of table.agent.records.list()) counts[record.type] = (counts[record.type] ?? 0) + 1;
      const scene = table.agent.scene();
      return out({
        hosting: true,
        campaignId: hosting.campaignId,
        port: hosting.port,
        players: table.agent.players(),
        scene: scene ? { id: scene.id, name: scene.name, width: scene.width, height: scene.height } : null,
        records: counts,
      });
    },
  },
  {
    name: "kraken_campaigns",
    description:
      "List the GM's campaigns (id, name, ruleset, last played); with action, the start screen's campaign menu: rename (name), duplicate (a copy with its table, records, adventure and Map Studio pictures; name optional), export (one .zip; path, default Documents/Maelstrom VTT/Exports/<name>.zip), delete (to the recycle bin, never gone for good; not the campaign being played), backups (the rolling backups with integrity verification), backup (one now; label: a name for it, as Before the dragon), restore (backup: a verified backup's id; what is there now is backed up first; not while it is played), health (run the pre-session Campaign Health Check for save/backup integrity, broken references, and missing assets), repair (run safe transactional repairs with an automatic before-repair backup; optional fixes array), folder (its folder, opened on the GM's screen), status (the campaign being played: when it was last saved, and whether a change waits, saving intervals, journal bytes and errors), saving (update the hosted campaign's Saving & Recovery settings, in minutes except retention), save (it, now), import (path: a campaign .zip made by export, added as a new campaign; no id). As the table's Save & Backups window.",
    inputSchema: object({
      action: { type: "string", enum: ["list", "status", "saving", "save", "rename", "duplicate", "export", "import", "delete", "backups", "backup", "restore", "health", "repair", "folder"] },
      id: string("Campaign id"),
      name: string("rename: the new name; duplicate: the copy's name"),
      path: string("export: where the .zip goes; import: the .zip to bring in"),
      label: string("backup: a name for it"),
      saving: object(Object.fromEntries(Object.entries(saveChoices).map(([key, values]) => [key, { type: "integer", enum: values, description: key === "retention" ? "Automatic backup count" : key + " interval in minutes" }]))),
      backup: string("restore: the backup's id (from action backups)"),
      fixes: { type: "array", items: { type: "string" }, description: "repair: optional subset of fix ids (clean-temp, prune-corrupted-backups, clean-orphans, create-backup, recover-backup)" },
    }),
    async run(args, ctx) {
      const action = args.action ?? "list";
      if (action === "list") return out(ctx.campaigns.list());
      if (action === "import") {
        if (!args.path) throw new Error("import: give path, the campaign .zip.");
        return out(await ctx.campaigns.manage({ action, bytes: require("node:fs").readFileSync(String(args.path)) }));
      }
      if (!args.id) throw new Error("Which campaign? Give id (kraken_campaigns).");
      return out(await ctx.campaigns.manage({ action, id: args.id, name: args.name, path: args.path, backup: args.backup, label: args.label, saving: args.saving, fixes: args.fixes }));
    },
  },
  {
    name: "kraken_logs",
    description: "Kraken's logs (Settings > Open logs): the last lines of the backend's log (the table server, campaigns, books, this bridge) and the window's (the GM's page), and the folder they are in. open: true opens the folder on the GM's screen.",
    inputSchema: object({ lines: number("How many lines of each, default 80"), open: { type: "boolean" } }),
    async run(args, ctx) {
      if (args.open) await ctx.openLogs();
      return out(ctx.logs(Math.max(1, Math.min(2000, Number(args.lines) || 80))));
    },
  },
  {
    name: "kraken_campaign_create",
    description: "Create a campaign. Returns its id.",
    inputSchema: object({ name: string("Campaign name"), ruleset: string("Ruleset: Castles & Crusades, D&D 5E, D&D 3.5E (each played from the campaign's active books: the GM's rulebooks, or an SRD), AD&D 2E, Traveller (Mongoose 2E), Descending Darkness, Apeira Astra, Basic Fantasy (the Basic Fantasy RPG 4th Edition, CC BY-SA, its books shipped with Kraken), Ironsworn, Starforged or Worldbuilding") }, ["name"]),
    run: (args, ctx) => out(ctx.campaigns.create({ name: args.name, ruleset: args.ruleset })),
  },
  {
    name: "kraken_campaign_ruleset",
    description: "Change a campaign's ruleset (any game kraken_campaign_create takes, or Worldbuilding for no rules), as the campaign screen's Ruleset menu. It decides the campaign's books. Not while that campaign is hosted.",
    inputSchema: object({ campaignId: string("Campaign id from kraken_campaigns"), ruleset: string("A game kraken_campaign_create takes (D&D 5E, D&D 3.5E, AD&D 2E, Castles & Crusades, Traveller...) or Worldbuilding") }, ["campaignId", "ruleset"]),
    run: (args, ctx) => out(ctx.campaigns.setRuleset({ id: args.campaignId, ruleset: args.ruleset })),
  },
  {
    name: "kraken_host",
    description:
      "Host a campaign in the app window, as the GM pressing Play. The window joins as the DM. internet: players anywhere (the start screen's Internet); upnp: also open the port on the router by itself (UPnP or NAT-PMP; closed again when hosting stops); listed: also put it on maelstromvtt.com's Find a game list (taken off when hosting stops). Returns invite: the link a player opens to sit down, the table's password in its #fragment (internet's when on, else the network's), and invites (every link).",
    inputSchema: object(
      {
        campaignId: string("Campaign id from kraken_campaigns"),
        port: number("Port, default 47300"),
        password: string("Table password; empty for a public game"),
        internet: { type: "boolean", description: "Players anywhere (the start screen's Internet toggle)" },
        upnp: { type: "boolean", description: "Open the port on the router by itself (implies internet)" },
        listed: { type: "boolean", description: "List the table on maelstromvtt.com's Find a game list (implies internet); invites.listed says whether the site could reach its port" },
      },
      ["campaignId"],
    ),
    run: async (args, ctx) => out(await ctx.ui({ kind: "host", campaignId: args.campaignId, port: args.port ?? 47300, password: args.password ?? "", internet: Boolean(args.internet), upnp: Boolean(args.upnp), listed: Boolean(args.listed) }, 90000)),
  },
  {
    name: "kraken_leave",
    description: "Stop hosting (saves the campaign first). Connected players are disconnected.",
    inputSchema: object({}),
    run: async (_args, ctx) => out(await ctx.ui({ kind: "leave" })),
  },
];

module.exports = { TOOLS };
