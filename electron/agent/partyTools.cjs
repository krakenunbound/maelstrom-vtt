const party = require("../party.cjs");
const { out, needTable, string, number, object } = require("./toolSupport.cjs");

const TOOLS = [
  {
    name: "kraken_party",
    description:
      "The party sheet: members (in party order: hp, wounds, AC, level, XP), the party inventory (every member's items with who carries them), the parcel (coins and items waiting to be handed out), quests and encounters with their XP, marching order and watches.",
    inputSchema: object({}),
    async run(_args, ctx) {
      return out(await party.partyView(needTable(ctx)));
    },
  },
  {
    name: "kraken_party_stash",
    description:
      "The party's stash, where players trade (the party sheet's Inventory tab): list (what is in it: id, name, count, who put it in); put (character: a character id, key: the inventorylist row's key: that item leaves the character's gear and waits in the stash); take (id: a stash item, character: who gets it: it joins their gear). Chat says who put and took what.",
    inputSchema: object(
      {
        action: { type: "string", enum: ["list", "put", "take"] },
        character: string("A character id (put, take)"),
        key: string("put: the item's row key in the character's inventorylist"),
        id: string("take: the stash item's id"),
      },
      ["action"],
    ),
    async run(args, ctx) {
      const agent = needTable(ctx);
      if (args.action === "list") return out({ stash: (await party.partyView(agent)).stash ?? [] });
      const character = agent.records.get(args.character ?? "");
      if (!character || character.type !== "character") throw new Error(`No character ${args.character ?? ""}.`);
      if (args.action === "put") {
        if (!args.key) throw new Error("put needs key: the item's row in the character's inventorylist.");
        await party.stashPut(agent, character, String(args.key), (changes) => agent.editCharacter(character, changes), "GM");
      } else if (args.action === "take") {
        if (!args.id) throw new Error("take needs id: the stash item's id.");
        await party.stashTake(agent, character, String(args.id), "GM");
      } else throw new Error("action is list, put or take.");
      return out({ stash: (await party.partyView(agent)).stash ?? [] });
    },
  },
  {
    name: "kraken_party_edit",
    description:
      "Change the party sheet. members: the character ids in party order (or allPlayers: every character a player owns; or fromHere: as the sheet's Party from who's here button, every character of a player at the table now joins, and the GM's own (characters no player holds), and one whose player is not here leaves). parcel coins: { GP: 30, SP: 12 } (amounts to hand out). parcelItem: add an item to the parcel {name, count, assign: \"Name, Name\", itemId: an item record to copy}. quest / encounter: add {name, xp}. marching: character ids front to back. name: the party's name (its token's on the map). token: the party token's art id (kraken_art lists them; the Party folder has banners, flags and groups), \"\" for none; the GM drags it from the party sheet onto a big map (or kraken_token_place record \"party\"), one a map.",
    inputSchema: object({
      members: { type: "array", items: { type: "string" } },
      allPlayers: { type: "boolean" },
      fromHere: { type: "boolean" },
      coins: { type: "object", additionalProperties: { type: "number" } },
      parcelItem: { type: "object", properties: { name: { type: "string" }, count: { type: "number" }, assign: { type: "string" }, itemId: { type: "string" } }, additionalProperties: false },
      quest: { type: "object", properties: { name: { type: "string" }, xp: { type: "number" } }, additionalProperties: false },
      encounter: { type: "object", properties: { name: { type: "string" }, xp: { type: "number" } }, additionalProperties: false },
      marching: { type: "array", items: { type: "string" } },
      name: { type: "string" },
      token: { type: "string" },
    }),
    async run(args, ctx) {
      const agent = needTable(ctx);
      const record = party.partyRecord(agent);
      if (typeof args.name === "string" && args.name.trim()) agent.records.update(record.id, { name: args.name.trim().slice(0, 80) }, agent.seat);
      const patch = {};
      const key = () => `id-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
      if (args.allPlayers) {
        patch.members = agent.records
          .list({ type: "character" })
          .filter((item) => item.owner)
          .sort((a, b) => a.name.localeCompare(b.name))
          .map((item) => item.id);
      }
      if (args.fromHere) {
        const here = new Set(agent.players().filter((seat) => seat.role === "player" && !seat.lost).map((seat) => seat.name));
        const kept = (record.data?.members ?? []).filter((id) => {
          const owner = agent.records.get(id)?.owner;
          return agent.records.get(id) && (!owner || here.has(owner));
        });
        // The GM's own characters (no player holds them) join too: a GM may run one in the party.
        const joining = agent.records.list({ type: "character" }).filter((item) => (!item.owner || here.has(item.owner)) && !kept.includes(item.id));
        patch.members = [...kept, ...joining.map((item) => item.id)];
      }
      if (args.members) patch.members = args.members.filter((id) => agent.records.get(id)?.type === "character");
      if (args.coins) patch.parcel = { ...(patch.parcel ?? {}), coins: args.coins };
      if (args.parcelItem) {
        const source = args.parcelItem.itemId ? agent.records.get(args.parcelItem.itemId) : null;
        patch.parcel = {
          ...(patch.parcel ?? {}),
          items: { [key()]: { name: args.parcelItem.name || source?.name || "Item", count: Math.max(1, Number(args.parcelItem.count) || 1), assign: args.parcelItem.assign ?? "", ...(source ? { item: source.data } : {}) } },
        };
      }
      if (args.quest) patch.quests = { [key()]: { name: args.quest.name ?? "Quest", xp: Number(args.quest.xp) || 0, awarded: 0 } };
      if (args.encounter) patch.encounters = { [key()]: { name: args.encounter.name ?? "Encounter", xp: Number(args.encounter.xp) || 0, awarded: 0 } };
      if (args.marching) patch.order = { marching: args.marching };
      if (typeof args.token === "string") patch.token = args.token.slice(0, 300);
      if (patch.members) agent.records.update(record.id, { data: { members: null } }, agent.seat);
      agent.records.update(record.id, { data: patch }, agent.seat);
      return out(await party.partyView(agent));
    },
  },
  {
    name: "kraken_party_award",
    description: "Award XP to the party, split as FG does (the last member gets what is left), or record a custom XP award row on the party sheet. xp: an amount; reason: optional note; add: true to add a custom award row (with awardNow: true to award immediately); or kind quests / encounters with an optional id, to award what is not awarded yet.",
    inputSchema: object({ xp: number("XP to split"), member: string("xp: one member's record id alone (FG's XP dropped on a character)"), reason: string("Optional reason or award title"), add: { type: "boolean", description: "Record a custom award row on the party sheet" }, awardNow: { type: "boolean", description: "With add: award immediately instead of queueing" }, kind: { type: "string", enum: ["quests", "encounters"] }, id: string("One quest or encounter") }),
    async run(args, ctx) {
      const agent = needTable(ctx);
      const reason = String(args.reason ?? "").slice(0, 300);
      const xp = args.kind
        ? await party.awardEntries(agent, args.kind, args.id, "Party")
        : args.add
          ? await party.addCustomAward(agent, { reason, xp: args.xp, memberId: String(args.member ?? ""), awardNow: Boolean(args.awardNow) }, "Party")
          : await party.awardXP(agent, args.xp, "Party", String(args.member ?? ""), reason);
      return out({ awarded: xp, party: (await party.partyView(agent)).members.map(({ name, exp }) => ({ name, exp })) });
    },
  },
  {
    name: "kraken_party_distribute",
    description: "Hand out the parcel: assigned items to the people named, then each coin split evenly across the party with the remainder left in the parcel (FG's Distribute). sell: instead, FG's Sell (unassigned items at percent of their cost, default 50, into the parcel's coins). identify: instead, FG's Identified (id: one item; none: Identify All; on false: unidentify).",
    inputSchema: object({ sell: { type: "boolean" }, percent: number("sell: percent of the cost (50)"), identify: { type: "boolean" }, id: string("identify: the parcel item's id (none: all)"), on: { type: "boolean" } }),
    async run(args, ctx) {
      const agent = needTable(ctx);
      if (args?.sell) party.sellParcel(agent, args.percent ?? 50);
      else if (args?.identify) party.identifyParcel(agent, String(args.id ?? ""), args.on !== false);
      else await party.distribute(agent, "Party");
      return out(await party.partyView(agent));
    },
  },
  {
    name: "kraken_party_group_check",
    description:
      "The party sheet's group roll (FG's party sheet rolls, SiegeCore's group check), for every game: kind check (an ability), save (5E: an ability; 3.5E: fortitude, reflex, will; 2E: paralyzation, rod, petrification, breath, spell; Basic Fantasy: death, wands, paralysis, breath, spells; Cairn: str, dex, wil) or skill (5E's, 3.5E's, a thief skill, Traveller's...), against dc (C&C: the CL; Fate: the opposition), each member through their own sheet roll. mode roll (default: the host rolls for them all now, chat sums it up) or ask (ask the players: a card in chat each owner clicks to roll it from their sheet, with their own modifier box; the GM may roll for anyone offline; the summary when all have rolled). members: some of them (ids or names). action prompt-roll (prompt, member): roll one row of an asked card for its character, as the GM.",
    inputSchema: object(
      {
        action: { type: "string", enum: ["roll", "prompt-roll", "prompts"] },
        kind: { type: "string", enum: ["check", "save", "skill", "attack"] },
        bonus: number("kind attack (FG's Party Attack): the d20's bonus, rolled at each member's AC"),
        secret: { type: "boolean", description: "kind attack: the GM's alone" },
        attribute: string("The ability, save or stat (C&C: strength...; 5E: an ability for a check or save; 3.5E: fortitude/reflex/will for a save)"),
        skill: string("The skill (kind skill)"),
        dc: number("The DC (C&C: the CL; Fate: the opposition)"),
        cl: number("Challenge level (C&C; the same as dc)"),
        mode: { type: "string", enum: ["roll", "ask"] },
        members: { type: "array", items: { type: "string" }, description: "Only these members (ids or names)" },
        prompt: string("An asked card's id (prompt-roll)"),
        member: string("The member's id on that card (prompt-roll)"),
      },
      [],
    ),
    async run(args, ctx) {
      // FG's Party Attack: d20 + bonus at each member's AC.
      if (args?.kind === "attack") return out({ attack: party.partyAttack(needTable(ctx), args.bonus ?? 0, "GM", Boolean(args.secret)) });
      const table = needTable(ctx);
      if (args.action === "prompt-roll") return out(await table.promptRoll(args.prompt, args.member));
      if (args.action === "prompts") return out(table.prompts());
      // The old form (an attribute check or save, C&C's): as before, in C&C alone and for the whole party (other games, and
      // some members, roll through partyRoll, which knows each game's checks).
      if (!args.members?.length && ["", "Castles & Crusades"].includes(String(table.ruleset?.() ?? "")) && !args.mode && !args.skill && args.kind !== "skill" && args.dc === undefined && ["strength", "dexterity", "constitution", "intelligence", "wisdom", "charisma"].includes(args.attribute)) return out(await party.groupCheck(table, args.kind ?? "check", args.attribute, args.cl ?? 0));
      return out(await party.partyRoll(table, { kind: args.kind ?? "check", attribute: args.attribute ?? "", skill: args.skill ?? "", dc: args.dc ?? args.cl ?? 0, mode: args.mode === "ask" ? "ask" : "roll", members: args.members }, "GM"));
    },
  },
];

module.exports = { TOOLS };
