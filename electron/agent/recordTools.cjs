const fgModule = require("../importers/fgModule.cjs");
const characters = require("../characters.cjs");
const { out, needTable, summary, string, number, object } = require("./toolSupport.cjs");

const TOOLS = [
  {
    name: "kraken_records_list",
    description: "List records (characters, NPCs, items, notes...). Filter by type, owner (player name, \"\" for the GM) or part of the name.",
    inputSchema: object({
      type: string("Record type, e.g. character"),
      source: string("Module the records came from; \"\" for the campaign's own"),
      owner: string("Owner's player name; \"\" for GM-owned"),
      name: string("Part of the name, any case"),
      limit: number("Most to return, default 200"),
    }),
    run(args, ctx) {
      const { records } = needTable(ctx);
      const rows = records.list({ type: args.type, owner: args.owner, name: args.name, source: args.source });
      const limit = Math.max(1, Math.min(5000, Number(args.limit) || 200));
      return out({ total: rows.length, records: rows.slice(0, limit).map(summary) });
    },
  },
  {
    name: "kraken_record_get",
    description: "Read one record with all its data.",
    inputSchema: object({ id: string("Record id") }, ["id"]),
    run(args, ctx) {
      const record = needTable(ctx).records.get(args.id);
      if (!record) throw new Error(`No record ${args.id}.`);
      return out(record);
    },
  },
  {
    name: "kraken_record_create",
    description: "Create a record. visibility: gm (GM only, the default), owner (GM and the owning player), all (everyone).",
    inputSchema: object(
      {
        type: string("Record type, e.g. character, npc, item, note"),
        name: string("Name"),
        owner: string("Owning player's name; empty for the GM"),
        visibility: { description: "gm (the GM alone), owner, all (every player), or a list of players' names (shared with them alone)", anyOf: [{ type: "string", enum: ["gm", "owner", "all"] }, { type: "array", items: { type: "string" } }] },
        data: { type: "object", description: "The record's fields (any JSON)" },
        id: string("Optional id; generated if empty"),
      },
      ["type"],
    ),
    run: (args, ctx) => out(needTable(ctx).records.create(args, needTable(ctx).seat)),
  },
  {
    name: "kraken_characters",
    description:
      "FG's character list and Character Selection. blank: create a GM-only sheet for manual editing when the game supports it, optionally named. roster: every character at the table (name, portrait, species, class, level, owner, whether the owner is seated); what the portrait bar shows. give: hand a character to a player (owner = their name; they see it and it is theirs, as when they pick it in Character Selection; its tokens become theirs: a player plays another's character tonight). release: no one holds it, and players may look it over and take it (the pregens for a player whose character died). keep: no one holds it and it is the GM's own (hidden from players, not to be taken).",
    inputSchema: object(
      {
        action: { type: "string", enum: ["roster", "blank", "give", "release", "keep"] },
        name: string("Optional name for a blank character"),
        id: string("Character record id (give, release, keep)"),
        owner: string("The player's name (give)"),
      },
      ["action"],
    ),
    run(args, ctx) {
      const agent = needTable(ctx);
      if (args.action === "roster") return out({ roster: agent.roster() });
      if (args.action === "blank") {
        const record = characters.createBlank(agent, args.name, agent.seat);
        return out({ id: record.id, name: record.name });
      }
      const record = agent.records.get(args.id ?? "");
      if (!record || record.type !== "character") throw new Error(`No character ${args.id ?? ""}.`);
      if (!["give", "release", "keep"].includes(args.action)) throw new Error("action is roster, blank, give, release or keep.");
      if (args.action === "give" && !args.owner) throw new Error("give needs owner: the player's name.");
      agent.characterOwner(record.id, args.action, args.owner ?? "");
      return out({ roster: agent.roster() });
    },
  },
  {
    name: "kraken_accounts",
    description:
      "Players' accounts (kept by the GM's app for all its campaigns, as Foundry's users): a player's name with an account needs its password to sit at the table, and their characters belong to it. list: every account (name, when made, last seen, signed-in browsers, seated now). create: make one for a player ahead of time (name, password, at least 6 characters). password: set a new password for a player who forgot theirs (every browser of theirs is signed out, and their seat leaves the table until they sign in again). remove: delete an account (its characters keep their owner's name; its seat leaves the table). Passwords are never shown.",
    inputSchema: object(
      {
        action: { type: "string", enum: ["list", "create", "password", "remove"] },
        name: string("The player's name"),
        password: string("create and password: the password to set"),
      },
      ["action"],
    ),
    run: (args, ctx) => out(needTable(ctx).accounts(args)),
  },
  {
    name: "kraken_record_update",
    description: "Change a record. data deep-merges into the existing data (a null value deletes a key) unless replace is true.",
    inputSchema: object(
      {
        id: string("Record id"),
        name: string("New name"),
        owner: string("New owner"),
        visibility: { description: "gm (the GM alone), owner, all (every player), or a list of players' names (shared with them alone, as the eye's menu or a row dropped on a player's portrait)", anyOf: [{ type: "string", enum: ["gm", "owner", "all"] }, { type: "array", items: { type: "string" } }] },
        data: { type: "object", description: "Fields to change" },
        replace: { type: "boolean", description: "Replace data entirely" },
      },
      ["id"],
    ),
    run(args, ctx) {
      const agent = needTable(ctx);
      const { id, replace, ...patch } = args;
      return out(agent.records.update(id, patch, agent.seat, { replace: replace === true }));
    },
  },
  {
    name: "kraken_record_delete",
    description: "Delete a record.",
    inputSchema: object({ id: string("Record id") }, ["id"]),
    run(args, ctx) {
      const agent = needTable(ctx);
      return out(summary(agent.records.remove(args.id, agent.seat)));
    },
  },
  {
    name: "kraken_fg_modules",
    description: "List the Fantasy Grounds modules installed on this computer (names usable with kraken_import_fg_module).",
    inputSchema: object({ filter: string("Part of the name, any case") }),
    run(args) {
      const want = String(args.filter ?? "").toLowerCase();
      return out(fgModule.listModules().filter((name) => name.toLowerCase().includes(want)));
    },
  },
  {
    name: "kraken_import_fg_module",
    description: "Import a Fantasy Grounds module the GM owns (by name from kraken_fg_modules, or a .mod path) into the hosted campaign as records. Re-importing replaces the earlier import. Records keep FG's field names; record.data.fgPath is the FG database path.",
    inputSchema: object({ module: string("Module name or path") }, ["module"]),
    run(args, ctx) {
      const agent = needTable(ctx);
      return out(fgModule.importModule(agent.records, agent.seat, args.module));
    },
  },
];

module.exports = { TOOLS };
