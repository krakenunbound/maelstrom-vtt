const { changeClass, dropOnCharacter } = require("../siege.cjs");
const dnd5e = require("../dnd5e.cjs");
const { importCharacter, exportCharacter } = require("../siege.cjs");
const worldbuilding = require("../worldbuilding.cjs");
const fs = require("fs");
const { out, needTable, string, number, object } = require("./toolSupport.cjs");

const TOOLS = [
  {
    name: "kraken_traveller_lifepath",
    description:
      "Traveller's character wizard: the GM's own FG extension KrakenCharWizardMGT2 run in Kraken (its term engine and career tables, read from the GM's FG extensions folder), for an owner (a player's name; empty for the GM), every roll the table's dice. action start (name); view (the pages: tab, stats, species, background, task {title, text, options [{label, disabled, roll}]}, log, benefits (items to choose), injuries, connections, packages, warnings, done); call fn with args: rollCharacteristics, swapScores (a, b), selectSpecies (path), toggleBackground (skill, true/false), showTab ('careers' starts the terms), chooseOption (n: the task's option, 1-based), retryRoll, chooseBenefitItem (benefit index, item path), rollMedical (injury index), settleMedical (index, restore true/false), setConnection (slot, key, value), applyConnection (slot, skill), setPackage (name), togglePackageSkill (n, on), applyPackage, startOver; details (build {name, gender, homeworld, appearance, why}); build (when done: build {name..., buy [[item, count]] bought with the final cash from the wizard's items}); cancel.",
    inputSchema: object({ action: { type: "string", enum: ["start", "view", "call", "details", "build", "cancel"] }, owner: string("The player's name; empty for the GM"), name: string("start: the Traveller's name"), fn: string("call: the wizard's step"), args: { type: "array" }, build: { type: "object" } }, ["action"]),
    async run(args, ctx) {
      const agent = needTable(ctx);
      return out(await require("../mgt2.cjs").lifeAction(agent, args.owner ?? "", { action: args.action, name: args.name, fn: args.fn, args: args.args, build: args.build }, agent.seat));
    },
  },
  {
    name: "kraken_starship",
    description:
      "Starships in a Traveller or Apeira Astra campaign (Kraken's own designs and ship combat). action designs (the designs: class, tons, armour, thrust, jump, weapons), list (the campaign's ships), create (name, design: Courier, Free Trader, Salvage Tug, Patrol Cutter, Fighter, Corsair; visibility all or gm), edit (id, changes [{path, value}]: name, class, notes, cargo, tons, hull.max, hull.damage, armour, thrust, jump, sensors, computer, fuel, criticals.<system> (sensors, power, fuel, weapon, armour, hull, mdrive, cargo, jdrive, crew, computer: severity), weapons.add {name: Pulse Laser, Beam Laser, Particle Beam, Missile Rack, Railgun Barbette, Mass Driver; mount}, weapons.<key> null (remove), weapons.<key>.disabled, weapons.<key>.gunner (a character's id), crew.pilot / crew.engineer / crew.sensors / crew.captain (a character's id)). A ship goes on the tracker with kraken_combat add (recordId); it fights with kraken_combat ship-attack (id: the ship's entry, weapon: its weapons key, targetId: the ship it fires at, range: Adjacent ... Distant): 2d6 + the gunner's task DM (Traveller: Gunner (Turret) + DEX; Apeira Astra: Gunnery + Intellect; no gunner -3) + the weapon's DM + fire control (sensors + computer) + the range's DM, against 8; damage the weapon's dice + Effect - armour (less AP) off the hull; an Effect of 6+ that does damage is a critical hit (2d6: the system; severity up). Its initiative is 2d6 + the pilot's Pilot task DM + Thrust. place (id, col, row) puts its token on the open map (Kraken's picture of the design, 1 to 3 squares by tonnage); ship-attack range map reads the range from the two tokens. deck-plan (id) draws the ship's decks as maps (bridge, staterooms, galley, turrets, airlock, holds, engineering, a lift between decks; walls and doors) and opens them in the GM's Kraken.",
    inputSchema: object({ action: { type: "string", enum: ["designs", "list", "create", "edit", "deck-plan", "place"] }, id: string("edit, deck-plan, place: the ship's record id"), name: string("create: the ship's name"), design: string("create: the design"), visibility: { type: "string", enum: ["all", "gm"] }, changes: { type: "array", items: { type: "object" } }, col: number("place: the token's left square"), row: number("place: its top square") }, ["action"]),
    async run(args, ctx) {
      const agent = needTable(ctx);
      const ships = require("../starships.cjs");
      const rules = await ships.rulesShips();
      if (args.action === "designs") return out(rules.DESIGNS.map((design) => ({ ...design, hull: rules.hullFor(design.tons), weapons: design.weapons.map(([name]) => name) })));
      if (args.action === "list") return out(agent.records.list({ type: "starship" }).map((ship) => ({ id: ship.id, name: ship.name, class: ship.data.class, hull: `${ship.data.hull.max - ship.data.hull.damage}/${ship.data.hull.max}`, armour: ship.data.armour, thrust: ship.data.thrust, state: ship.data.state, criticals: ship.data.criticals, weapons: Object.entries(ship.data.weapons ?? {}).map(([key, weapon]) => ({ key, name: weapon.name, gunner: weapon.gunner, disabled: weapon.disabled })), crew: ship.data.crew })));
      if (args.action === "create") {
        const ship = await ships.createShip(agent, { name: args.name ?? "", design: args.design ?? "Free Trader", visibility: args.visibility ?? "all" }, agent.seat);
        return out({ id: ship.id, name: ship.name, hull: ship.data.hull, armour: ship.data.armour, thrust: ship.data.thrust, weapons: Object.keys(ship.data.weapons) });
      }
      const record = agent.records.get(String(args.id ?? ""));
      if (!record || record.type !== "starship") throw new Error("No such ship.");
      // Its deck plans, drawn by the GM's Kraken and opened as a map (one scene a deck).
      if (args.action === "deck-plan") return out(await ctx.ui({ kind: "deck-plan", ship: { id: record.id, name: record.name, data: record.data } }, 60000));
      // Its token on the open map (sized by its tonnage).
      if (args.action === "place") {
        const token = agent.map.place({ recordId: record.id, ...(Number.isFinite(args.col) ? { col: args.col, row: args.row } : {}) }, agent.seat);
        return out({ token: { id: token.id, squares: token.squares, ...agent.map.squareOf(token) } });
      }
      const updated = await ships.editShip(agent, record, args.changes, agent.seat);
      return out({ id: updated.id, name: updated.name, data: updated.data });
    },
  },
  {
    name: "kraken_character_edit",
    description:
      "Change a character as typed on its sheet (FG's C&C sheet), then every number is worked out again by the rules. changes: [{ path, value }], path one of: name; playername, gender, age, height, weight, size, alignment, deity, origin, appearance, notes, specialdefenses, specialmovement, senses, speed (text); attributes.<strength|dexterity|...>.score or .prime (0/1); hp.wounds, hp.temp, hp.nonlethal; exp; initiative.misc; attack.<melee|ranged|grapple|...>.misc; ac.misc, ac.natural, ac.deflection, ac.size; coins.<id>.amount; inventorylist.<id>.count, .location, .carried (0 left behind, 1 carried, 2 worn or in hand); inventorylist.<id> = null drops it; inventory.add (an item by name: a new row, carried); languages.add = a language; languagelist.<id> = null removes one. A Worldbuilding character (data.ruleset worldbuilding, no rules): name; concept, abilities, notes, appearance (text); exp; fields.add = { label, kind: number (default) or text, value, formula (optional, e.g. 2d6+{value}; d20 + the value when none) } (or just a label) adds a custom field; fields.<id> = null removes one; fields.<id>.label, .kind, .value, .formula (empty: back to d20 + value); resources.add = { label, value, max } (a resource labelled HP is the hit points the combat tracker wounds); resources.<id> = null; resources.<id>.label, .value, .max; inventory.add; inventorylist.<id>.count, .carried, .location (the container it is in); coins.<id>.amount, .name. Roll a number field with kraken_siege_check (attribute: its label).",
    inputSchema: object({ id: string("The character's record id"), changes: { type: "array", items: { type: "object" } } }, ["id", "changes"]),
    async run(args, ctx) {
      const table = needTable(ctx);
      const record = table.records.get(args.id);
      if (!record || record.type !== "character") throw new Error(`No character "${args.id}".`);
      const updated = await table.editCharacter(record, args.changes, table.seat);
      if (worldbuilding.isWb(updated)) return out({ id: updated.id, name: updated.name, concept: updated.data.concept, fields: updated.data.fields, resources: updated.data.resources, hp: updated.data.hp });
      return out({ id: updated.id, name: updated.name, level: updated.data.level, hp: updated.data.hp, ac: updated.data.ac?.total, attributes: updated.data.attributes });
    },
  },
  {
    name: "kraken_cards",
    description:
      "Ability cards (the Cards window, a player's option in Settings): a character's spells and weapons as cards. list: the cards, each { id, kind spell|weapon, name, level, school, spent (no slot of its level or higher left), slot (the slot a cast would use), pool (that level's slots), concentration, concentrating }. use: a card as its Cast or Attack button does (targetId: make that tracker entry the character's only target first, as dropping the card on its token). damage: a weapon card's Damage. rest: the GM's long rest for that character (every slot back, concentration ends; the party sheet rests everyone). end-concentration: stop concentrating. Open the window with kraken_windows window cards.",
    inputSchema: object(
      {
        action: { type: "string", enum: ["list", "use", "damage", "rest", "end-concentration"] },
        id: string("The character's record id, or its name"),
        card: string("use / damage: the card's id from list (spell:<name> or weapon:<key>)"),
        targetId: string("use: a combat tracker entry to target first"),
      },
      ["action", "id"],
    ),
    async run(args, ctx) {
      const agent = needTable(ctx);
      const { combat, seat } = agent;
      const wanted = String(args.id ?? "").toLowerCase();
      const record = agent.records.get(args.id) ?? agent.records.list({ type: "character" }).find((item) => item.name.toLowerCase() === wanted);
      if (!record || record.type !== "character") throw new Error(`No character "${args.id}".`);
      const cards = await import(require("url").pathToFileURL(require("path").join(__dirname, "..", "..", "shared", "cards", "cards.mjs")).href);
      const list = () => cards.cardsFor(agent.records.get(record.id).data, agent.records.list({ type: "spell" }));
      const action = args.action;
      if (action === "list") return out({ character: record.name, cards: list().map(({ text, ...card }) => card) });
      if (action === "rest") {
        // The game's long rest where it has one (bookkeeping: HP, Hit Dice, slots, rations); else the slots alone.
        const books = agent.bookkeeping;
        await books?.ready;
        if (books?.declOf(record)?.rest?.long) await books.rest({ id: record.id, kind: "long" }, seat);
        else {
          const changes = cards.restChanges(record.data);
          if (changes.length) await agent.editCharacter(record, changes, seat);
        }
        return out({ rested: record.name, cards: list().map(({ id, spent }) => ({ id, spent })) });
      }
      if (action === "end-concentration") {
        await agent.editCharacter(record, [{ path: "concentration", value: "" }], seat);
        return out({ concentration: "" });
      }
      const card = list().find((item) => item.id === args.card);
      if (!card) throw new Error(`No card "${args.card ?? ""}". Cards: ${list().map((item) => item.id).join(", ")}`);
      if (action === "damage") {
        if (card.kind !== "weapon") throw new Error("Damage is a weapon card's.");
        return out({ damage: await combat.damageRoll({ recordId: record.id }, card.weapon, seat, "Combat") });
      }
      if (card.spent) throw new Error(`${record.name} has no slot of level ${card.level} or higher left for ${card.name}.`);
      if (args.targetId) {
        const entry = combat.entries().find((item) => item.recordId === record.id);
        if (!entry) throw new Error(`${record.name} is not on the combat tracker.`);
        combat.clearTargets(entry.id, seat);
        combat.target(entry.id, args.targetId, true, seat);
      }
      const result = card.kind === "spell" ? await combat.cast({ recordId: record.id }, card.name, "", seat, "Combat") : await combat.attack({ recordId: record.id }, card.weapon, seat, "Combat");
      return out({ used: card.id, result, cards: list().map(({ id, spent, concentrating }) => ({ id, spent, concentrating })) });
    },
  },
  {
    name: "kraken_class_change",
    description:
      "Change a character's classes at a level up (the Adventurer's Backpack, as FG's level-up wizard). mode dual: keep the class and add another at 1st level (the combination table must allow it, and the character must already have one of its primes); from then on experience is split between the classes and only the original class gains hit points (on the Multi-Class Hit Die). mode reclass: abandon the class for another (no table or prime needed; primes swap); the old class loses a level (two when leaving a cleric, druid or paladin for a class serving no deity) and that level's hit points; the new class starts at 1st with fixed hit points (the Reclass Hit Point Modification) until it passes the old one. Only for a character with one class.",
    inputSchema: object({ id: string("The character's record id"), mode: { type: "string", enum: ["dual", "reclass"] }, className: string("The class to add or change to") }, ["id", "mode", "className"]),
    async run(args, ctx) {
      const table = needTable(ctx);
      const record = table.records.get(args.id);
      if (!record || record.type !== "character") throw new Error(`No character "${args.id}".`);
      if (worldbuilding.isWb(record)) throw new Error(`${record.name} is a Worldbuilding character: no classes (change its fields with kraken_character_edit).`);
      const { record: updated, summary } = await changeClass(table, record, args.mode, args.className, "Agent");
      return out({ summary, level: updated.data.level, exp: updated.data.exp, expnext: updated.data.expnext, expnextsource: updated.data.expnextsource, hp: updated.data.hp, packages: Object.values(updated.data.packages ?? {}).map((pkg) => ({ name: pkg.name, level: pkg.level })) });
    },
  },
  {
    name: "kraken_character_drop",
    description:
      "Drop a record on a character sheet, as dragging it from a list (Classes, Races, Spells, Items, Parcels) onto the sheet in FG (a treasure parcel: its items into the gear and its coins into the purse; a 5E sheet takes items, feats and spells here, and a race, background or class through kraken_character_apply): a race or class package goes into the packages at 1st level (its primes set; a class gives 1st level's hit points; a race replaces the old race), a spell or power into the powers (bound to the one class that casts it), an item into the gear (equipped when it is worn or a weapon). Chat says what was added. A second class is refused (that is dual class or reclass at a level up: kraken_class_change). record: the record's id, or its name (with type to tell same-named records apart).",
    inputSchema: object({ id: string("The character's record id"), record: string("The record to drop: its id or name"), type: { type: "string", enum: ["siegepackage", "siegepower", "item", "feat", "spell", "treasureparcel"] } }, ["id", "record"]),
    async run(args, ctx) {
      const table = needTable(ctx);
      const character = table.records.get(args.id);
      if (!character || character.type !== "character") throw new Error(`No character "${args.id}".`);
      const wanted = String(args.record).toLowerCase();
      const source =
        table.records.get(args.record) ??
        table.records.list(args.type ? { type: args.type } : {}).find((item) => item.type !== "character" && item.name.toLowerCase() === wanted);
      if (!source) throw new Error(`No record "${args.record}".`);
      if (dnd5e.is5e(character) && ["race", "race_subrace", "background", "class"].includes(source.type)) throw new Error(`On a 5E sheet a ${source.type === "race_subrace" ? "race" : source.type} is applied with its choices: kraken_character_apply.`);
      // A treasure parcel (FG's drop on a sheet): its items into the gear, its coins into the purse.
      if (source.type === "treasureparcel" || source.type === "treasureparcels") {
        await require("../content.cjs").parcelAction(table, { action: "character", id: source.id, character: character.id }, "Agent");
        const given = table.records.get(character.id);
        return out({ added: "parcel", gear: Object.values(given.data.inventorylist ?? {}).map((item) => `${item.name} x${item.count ?? 1}`), coins: given.data.coins });
      }
      if (worldbuilding.isWb(character)) {
        const { record: updated, added, summary } = await worldbuilding.dropWb(table, character, source, "Agent");
        return out({ added, summary, gear: Object.values(updated.data.inventorylist ?? {}).map((item) => `${item.name} x${item.count ?? 1}`) });
      }
      const { record: updated, added, summary } = await dropOnCharacter(table, character, source, "Agent");
      return out({ added, summary, race: updated.data.race, level: updated.data.level, hp: updated.data.hp, packages: Object.values(updated.data.packages ?? {}).map((pkg) => ({ name: pkg.name, type: pkg.packagetype, level: pkg.level })), powers: Object.values(updated.data.powers ?? {}).map((power) => power.name), gear: Object.values(updated.data.inventorylist ?? {}).map((item) => `${item.name} x${item.count}${Number(item.carried) === 2 ? " (equipped)" : ""}`) });
    },
  },
  {
    name: "kraken_character_apply",
    description:
      "D&D 5E (and Descending Darkness): a Race, Background or Class record dropped on a character sheet, applied with the choices the 5E wizard asks, as dragging it from a book's list onto the sheet does (its dialog). plan true: what it asks, nothing changed: decisions [{ id, type, label, options }] (pick one of options for each; a choice can open more, so ask again with the choices so far), kits, legacyKit, wealthRoll, notes. Then apply with choices { [decision id]: value } (\"ancestry\": a race's subrace; \"kit\": a kit's letter, or equipment / wealth for a Legacy class; \"kitpick:<key>\": a Legacy kit's picks). Race: its ability increases (a Legacy race's fixed +2/+1; none while the background is a 2024 one, which gives them), size, speed, languages, traits, darkvision, skills and tools; a race already there is replaced as the Race but what it gave stays. Background: skills, tools, languages, its feat or an Origin feat, feature, kit and coin; a 2024 one's +2/+1 or three +1s. Class: the first class at level 1 (saves, armor and weapons, skills chosen, features, hit points, kit or a Legacy class's rolled starting wealth); a character with a class is refused: a level in another class is kraken_level_up with className. Chat says what was added.",
    inputSchema: object(
      {
        id: string("The character's record id"),
        record: string("The race, subrace, background or class: its id or name"),
        type: { type: "string", enum: ["race", "race_subrace", "background", "class"] },
        choices: { type: "object", description: "{ decision id: value } from plan" },
        plan: { type: "boolean", description: "Only say what it asks" },
      },
      ["id", "record"],
    ),
    async run(args, ctx) {
      const table = needTable(ctx);
      const character = table.records.get(args.id);
      if (!character || character.type !== "character") throw new Error(`No character "${args.id}".`);
      if (!dnd5e.is5e(character)) throw new Error("kraken_character_apply is for a D&D 5E character; kraken_character_drop for the others.");
      const wanted = String(args.record).toLowerCase();
      const types = args.type ? [args.type] : ["race", "race_subrace", "background", "class"];
      const source = table.records.get(args.record) ?? table.records.list({}).find((item) => types.includes(item.type) && item.name.toLowerCase() === wanted);
      if (!source) throw new Error(`No race, background or class "${args.record}".`);
      const result = await dnd5e.apply5e(table, character, source, { choices: args.choices ?? {}, plan: args.plan === true }, table.seat, "Agent");
      if (result.plan) return out(result.plan);
      const data = result.record.data;
      return out({ summary: result.summary, species: data.species, background: data.background, level: data.level, hp: data.hp, abilities: Object.fromEntries(Object.entries(data.abilities).map(([stat, row]) => [stat, row.score])), skills: Object.entries(data.skills).filter(([, row]) => row.prof).map(([key]) => key), languages: data.languages, feats: data.feats });
    },
  },
  {
    name: "kraken_character_import",
    description:
      "Bring a character in from another table: a Kraken export (.kraken.json), a Fantasy Grounds character XML (FG's /exportchar: in a 5E campaign an FG 5E character comes over whole as a 5E character, as FG's /importchar takes it (class and level, scores, saves, skills, hit points and wounds, AC, weapons as attacks, gear, coins, features and traits linked to the campaign's books, spellcasting); an SC C&C character whole into C&C), a Foundry VTT actor's Export Data JSON or a Roll20 character JSON. Anything else becomes a C&C character with this campaign's books (race, class, level, scores, hit points and spells through the builder; gear and coin as they were); what did not match is listed in its notes. Give path (a file on this computer) or text (its contents). owner: the player it is for (empty for the GM).",
    inputSchema: object({ path: string("A character file on this computer"), text: string("The file's contents, instead of path"), owner: string("The player's name it is for") }),
    async run(args, ctx) {
      const table = needTable(ctx);
      const body = args.text ?? (args.path ? fs.readFileSync(String(args.path), "utf8") : "");
      const { record: imported, format, report } = await importCharacter(table, body, { owner: String(args.owner ?? "").slice(0, 24) });
      // Worldbuilding: moved onto its own sheet (attributes become fields; the import kept under legacyCnc).
      const record = worldbuilding.adoptImported(table, imported);
      if (worldbuilding.isWb(record)) return out({ id: record.id, name: record.name, format, report, concept: record.data.concept, fields: record.data.fields, resources: record.data.resources });
      return out({ id: record.id, name: record.name, format, report, level: record.data.level, race: record.data.race, hp: record.data.hp, ac: record.data.ac?.total });
    },
  },
  {
    name: "kraken_character_export",
    description: "A character as a file to take to another table: format kraken (JSON, the whole sheet; Kraken imports it back as it was) or fg (a Fantasy Grounds character XML: a D&D 5E character as FG 5E's charsheet (classes, scores and saves, skills, hit points and death saves, AC, weapons, gear, coins, spells with their level and slots, resources as powers with uses, features, traits, feats, languages, proficiencies, the description), which kraken_character_import in a 5E campaign reads back as the same character; another game's for FG's SC C&C sheet). Give path to write it there; otherwise the text comes back.",
    inputSchema: object({ id: string("The character's record id"), format: { type: "string", enum: ["kraken", "fg"] }, path: string("Where to write the file") }, ["id"]),
    async run(args, ctx) {
      const table = needTable(ctx);
      const record = table.records.get(args.id);
      if (!record || record.type !== "character") throw new Error(`No character "${args.id}".`);
      // A 5E character's spells go out with their level and words from the campaign's spells.
      const d20 = args.format === "fg" && require("../dnd5e.cjs").is5e(record);
      const file = d20
        ? { text: (await import(require("url").pathToFileURL(require("path").join(__dirname, "..", "..", "shared", "dnd5e", "fgcharacter.mjs")).href)).toFg5eXml(record, { spells: table.records.list({ type: "spell" }) }), file: `${record.name}.xml` }
        : await exportCharacter(record, args.format === "fg" ? "fg" : "kraken");
      if (args.path) {
        fs.writeFileSync(String(args.path), file.text, "utf8");
        return out({ path: String(args.path), bytes: file.text.length, format: args.format ?? "kraken" });
      }
      return out({ file: file.file, format: args.format ?? "kraken", text: file.text });
    },
  },
  {
    name: "kraken_pack_action",
    description: "Run a custom ruleset pack's declarative sheet action (defined in game.json actions.sheetActions): mutates character fields via formula expressions, optionally rolls a check or applies an effect, and posts chat.",
    inputSchema: object({ id: string("The character's record id (optional for table-level actions)"), action: string("The pack action id from game.json actions.sheetActions"), args: { type: "object", description: "Optional arguments passed into action expressions as args" } }, ["action"]),
    async run(args, ctx) {
      const table = needTable(ctx);
      const record = args.id ? table.records.get(String(args.id)) : null;
      if (args.id && !record) throw new Error(`No record "${args.id}".`);
      return out(await require("../packGame.cjs").packActionPg(table, record, String(args.action), args.args ?? {}, table.seat, record?.name || "Agent"));
    },
  },
];

module.exports = { TOOLS };
