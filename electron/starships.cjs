const path = require("path");
const { pathToFileURL } = require("url");

// Host side of starships (shared/starships/rules.mjs), for Kraken's 2d6
// games: ships made from Kraken's designs (or from nothing), their sheet's
// edits (the GM's: hull, armour, weapons, criticals; a player may take a
// station with their own character), and a station's skill for a crew
// member (Traveller's Gunner (Turret), Apeira Astra's Gunnery...).

let loaded = null;
let loadedMgt2 = null;
let loadedAstra = null;
const rulesShips = () => (loaded ??= import(pathToFileURL(path.join(__dirname, "..", "shared", "starships", "rules.mjs")).href));
const rulesMgt2 = () => (loadedMgt2 ??= import(pathToFileURL(path.join(__dirname, "..", "shared", "mgt2", "rules.mjs")).href));
const rulesAstra = () => (loadedAstra ??= import(pathToFileURL(path.join(__dirname, "..", "shared", "astra", "rules.mjs")).href));
const isShip = (record) => record?.type === "starship";
const shipsRuleset = (name) => ["Traveller", "Apeira Astra"].includes(String(name ?? ""));

async function createShip(table, { name, design = "Free Trader", visibility = "all" } = {}, seat) {
  if (!shipsRuleset(table.ruleset?.())) throw new Error("Starships are for Traveller and Apeira Astra campaigns.");
  if (seat.role !== "dm") throw new Error("The GM makes the ships.");
  const rules = await rulesShips();
  let built = null;
  if (rules.designByName(design)) {
    built = rules.fromDesign(name, design);
  } else {
    // Also allow spawning any starship/spacecraft vehicle record from active Traveller books (Core Rulebook, High Guard).
    const wanted = String(design ?? "").trim().toLowerCase();
    const bookShip = table.records
      .list({ type: "vehicle" })
      .find((record) => record.id === design || String(record.name ?? "").trim().toLowerCase() === wanted);
    if (!bookShip) throw new Error(`No design ${design}: ${rules.DESIGNS.map((item) => item.class).join(", ")}.`);
    const d = bookShip.data ?? {};
    const tons = Math.max(1, Math.round(Number(d.tons) || 100));
    const hullMax = Math.max(1, Math.round(Number(d.hull?.max ?? d.hull ?? d.hp) || rules.hullFor(tons)));
    const weaponsIn = Array.isArray(d.weapons)
      ? Object.fromEntries(
          d.weapons.map((w, idx) => [
            `w${idx + 1}`,
            typeof w === "string"
              ? rules.makeWeapon(w) ?? { name: w, mount: "Turret", damage: "2D", range: "Medium", dm: 0, ap: 0, traits: "" }
              : { name: String(w.name ?? "Weapon"), mount: String(w.mount ?? "Turret"), damage: String(w.damage ?? "2D"), range: String(w.range ?? "Medium"), dm: Number(w.dm) || 0, ap: Number(w.ap) || 0, traits: String(w.traits ?? "") },
          ]),
        )
      : d.weapons && typeof d.weapons === "object"
        ? d.weapons
        : {};
    built = {
      name: String(name ?? "").trim() || bookShip.name,
      data: rules.derive({
        class: String(d.class ?? bookShip.name),
        tons,
        tl: Math.round(Number(d.tl) || 12),
        armour: Math.round(Number(d.armour ?? d.ac) || 0),
        thrust: Math.round(Number(d.thrust) || 1),
        jump: Math.round(Number(d.jump) || 0),
        sensors: Math.round(Number(d.sensors) || 0),
        computer: Math.round(Number(d.computer) || 0),
        fuel: Math.round(Number(d.fuel) || 0),
        weapons: weaponsIn,
        crewcount: Math.round(Number(d.crewcount ?? d.crew) || 1),
        cargo: String(d.cargo ?? ""),
        cost: String(d.cost ?? ""),
        notes: String(d.notes ?? d.text ?? "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim().slice(0, 4000),
        hull: { max: hullMax, damage: 0 },
        ...(typeof d.portrait === "string" && d.portrait ? { portrait: d.portrait } : {}),
        ...(typeof d.token === "string" && d.token ? { token: d.token } : {}),
      }),
    };
  }
  // Its token: the book record's own art, else Kraken's picture of the design (games/tokens/Ships).
  const art = !built.data.token && typeof table.art === "function" ? (table.art("token") ?? []).find((item) => item.name.toLowerCase() === `ships ${String(design).toLowerCase()}`) : null;
  const data = art ? { ...built.data, token: art.id } : built.data;
  return table.records.create({ type: "starship", name: built.name, visibility: ["gm", "all"].includes(visibility) ? visibility : "all", data }, table.seat);
}

// What the ship's sheet may change. The GM: everything here; a player: a
// station or a weapon's gunner, for their own character (or leaving it), plus
// interactive SSD bridge actions for stations their character holds.
const TEXT = new Set(["class", "notes", "cargo", "cost"]);
const NUMBERS = [/^tons$/, /^tl$/, /^hull\.(max|damage)$/, /^armour$/, /^thrust$/, /^jump$/, /^sensors$/, /^computer$/, /^fuel$/, /^crewcount$/, /^criticals\.(sensors|power|fuel|weapon|armour|hull|mdrive|cargo|jdrive|crew|computer)$/, /^weapons\.[a-z0-9-]+\.(dm|ap)$/, /^ssd\.arcs\.(fore|port|starboard|aft)\.(shields|armour|structure)\.(max|filled)$/, /^ssd\.(fuel|heat|oxygen)\.(max|used)$/];
const COMP_NAMES = { bridge: "Bridge", crew: "Crew Deck", cargo: "Cargo Hold", medbay: "Medbay", airlock: "Airlock", engineering: "Engineering" };
const ARC_NAMES = { fore: "Fore", port: "Port", starboard: "Starboard", aft: "Aft" };
async function editShip(table, record, changes, seat) {
  if (!isShip(record)) throw new Error("That is not a starship.");
  if (!Array.isArray(changes) || changes.length === 0) throw new Error("What changes?");
  const rules = await rulesShips();
  let data = rules.derive(structuredClone(record.data));
  let name = record.name;
  const gm = seat.role === "dm";
  // A station taken by a player must be their own character (or left empty, if it was theirs).
  const mine = (id) => {
    if (!id) return true;
    const who = table.records.get(String(id));
    return who?.type === "character" && (gm || who.owner === seat.name);
  };
  const holdsStation = (...stations) =>
    gm ||
    stations.some((st) => {
      const id = data.crew?.[st];
      if (!id) return false;
      const who = table.records.get(String(id));
      return who?.type === "character" && who.owner === seat.name;
    });
  const say = (text) => {
    if (typeof table.say === "function") table.say(text, "Starship", record.visibility === "gm");
  };
  for (const change of changes.slice(0, 50)) {
    const key = String(change?.path ?? "");
    const value = change?.value;
    const station = /^crew\.(pilot|engineer|sensors|captain)$/.exec(key);
    const gunner = /^weapons\.([a-z0-9-]+)\.gunner$/.exec(key);
    if (station || gunner) {
      const before = station ? data.crew?.[station[1]] : data.weapons?.[gunner[1]]?.gunner;
      if (gunner && !data.weapons?.[gunner[1]]) throw new Error("No such weapon.");
      if (!mine(value) || (!gm && before && !mine(before))) throw new Error("Take a station with your own character.");
      if (station) data.crew = { ...(data.crew ?? {}), [station[1]]: String(value ?? "") };
      else data.weapons[gunner[1]].gunner = String(value ?? "");
      continue;
    }
    // Interactive Tactical SSD bridge actions (crew-station aware!)
    if (key === "ssd.roll") {
      if (!holdsStation("pilot", "captain")) throw new Error("Only the Pilot, Captain, or GM may roll the ship's facing.");
      const facing = typeof value === "string" ? value : value?.facing;
      const fuelCost = typeof value === "object" && value?.fuelCost !== undefined ? value.fuelCost : 1;
      const res = rules.rollSsdFacing(data, facing, fuelCost);
      data = res.data;
      const sec = data.ssd.arcs[res.facing];
      const shLeft = sec.shields.max - sec.shields.filled;
      say(`[HELM] ${name} rolls to present its ${ARC_NAMES[res.facing]} arc (Shields ${shLeft}/${sec.shields.max}${res.fuelUsed ? `, -${res.fuelUsed} Fuel -> ${res.fuelLeft}/${data.ssd.fuel.max}` : ""}).`);
      continue;
    }
    if (key === "ssd.divert") {
      if (!holdsStation("engineer", "captain")) throw new Error("Only the Engineer, Captain, or GM may divert shield power.");
      const res = rules.divertSsdShields(data, value?.from, value?.to, value?.amount ?? 2);
      data = res.data;
      say(`[ENGINEERING] ${name} diverts ${res.moved} shield bubbles from ${ARC_NAMES[res.from]} to ${ARC_NAMES[res.to]} (+1 Heat -> ${data.ssd.heat.used}/${data.ssd.heat.max}).`);
      continue;
    }
    if (key === "ssd.burnFuel") {
      if (!holdsStation("pilot", "engineer", "captain")) throw new Error("Only the Pilot, Engineer, Captain, or GM may burn fuel.");
      const amount = Math.max(1, Math.round(Number(value?.amount ?? value) || 1));
      const reason = String(value?.reason ?? "Burn").slice(0, 60);
      const before = data.ssd.fuel.max - data.ssd.fuel.used;
      if (before < amount && !gm) throw new Error(`Not enough fuel (${before} left, need ${amount}) — refuel first!`);
      data.ssd.fuel.used = Math.min(data.ssd.fuel.max, data.ssd.fuel.used + amount);
      const left = data.ssd.fuel.max - data.ssd.fuel.used;
      const warn = left === 0 ? " BINGO FUEL — DRIFTING!" : left <= Math.ceil(data.ssd.fuel.max * 0.25) ? " LOW FUEL WARNING!" : "";
      say(`[FUEL] ${name}: ${reason} (-${amount} fuel -> ${left}/${data.ssd.fuel.max} remaining).${warn}`);
      continue;
    }
    if (key === "ssd.refuel") {
      if (!holdsStation("pilot", "engineer", "captain")) throw new Error("Only the Pilot, Engineer, Captain, or GM may refuel.");
      const amount = value === "full" || value === undefined ? data.ssd.fuel.used : Math.max(1, Math.round(Number(value) || 0));
      data.ssd.fuel.used = Math.max(0, data.ssd.fuel.used - amount);
      say(`[FUEL] ${name} refuels (+${amount} -> ${data.ssd.fuel.max - data.ssd.fuel.used}/${data.ssd.fuel.max}).`);
      continue;
    }
    if (key === "ssd.ventHeat") {
      if (!holdsStation("engineer", "captain")) throw new Error("Only the Engineer, Captain, or GM may vent reactor heat.");
      const amount = Math.max(1, Math.round(Number(value) || 3));
      const cooled = Math.min(amount, data.ssd.heat.used);
      data.ssd.heat.used = Math.max(0, data.ssd.heat.used - cooled);
      say(`[HEAT] ${name} vents reactor heat (-${cooled} -> ${data.ssd.heat.used}/${data.ssd.heat.max}).`);
      continue;
    }
    if (key === "ssd.sealBulkhead") {
      if (!holdsStation("engineer", "captain", "pilot")) throw new Error("Only the Engineer, Pilot, Captain, or GM may cycle bulkheads.");
      const comp = String(value?.compartment ?? value ?? "");
      if (!data.ssd.compartments?.[comp]) throw new Error(`Unknown compartment ${comp}.`);
      const nextSealed = typeof value === "object" && value?.sealed !== undefined ? Boolean(value.sealed) : !data.ssd.compartments[comp].sealed;
      data.ssd.compartments[comp].sealed = nextSealed;
      const label = COMP_NAMES[comp] ?? comp;
      say(nextSealed
        ? `[BULKHEAD] ${name}: ${label} bulkheads SEALED! O2 leak halted; section isolated (Vac Suit required inside).`
        : `[BULKHEAD] ${name}: ${label} bulkheads UNSEALED${data.ssd.compartments[comp].breached ? " — WARNING: HULL BREACH STILL OPEN!" : " (repressurized)."}`);
      continue;
    }
    if (key === "ssd.patchBreach") {
      if (!holdsStation("engineer", "captain")) throw new Error("Only the Engineer, Captain, or GM may patch a hull breach.");
      const comp = String(value ?? "");
      if (!data.ssd.compartments?.[comp]) throw new Error(`Unknown compartment ${comp}.`);
      data.ssd.compartments[comp].breached = false;
      data.ssd.compartments[comp].sealed = false;
      say(`[REPAIR] ${name}: ${COMP_NAMES[comp] ?? comp} hull breach patched and repressurized.`);
      continue;
    }
    if (key === "ssd.hit") {
      if (!gm) throw new Error("Only the GM applies direct SSD hits.");
      const res = rules.applySsdHit(data, value?.arc ?? data.ssd.facing, Number(value?.damage) || 0, Number(value?.ap) || 0);
      data = res.data;
      const parts = [];
      if (res.shieldHit) parts.push(`${res.shieldHit} Shields`);
      if (res.armourHit) parts.push(`${res.armourHit} Armour`);
      if (res.hullDamage) parts.push(`${res.hullDamage} Hull/Structure`);
      say(`[SSD HIT] ${name} (${ARC_NAMES[res.arc]} arc): ${parts.join(", ") || "0 damage"}${res.shieldDown ? " — SHIELDS DOWN!" : ""}${res.breachedCompartment ? ` — HULL BREACH IN ${COMP_NAMES[res.breachedCompartment].toUpperCase()}!` : ""}`);
      continue;
    }
    if (key === "ssd.tick") {
      if (!gm) throw new Error("Only the GM advances SSD life-support/heat ticks manually.");
      const res = rules.tickSsdRound(data);
      data = res.data;
      if (res.openBreaches > 0 || res.cooled > 0) {
        const msg = [];
        if (res.openBreaches > 0) msg.push(`${res.openBreaches} open breach${res.openBreaches > 1 ? "es" : ""} -> O2 ${res.oxygenLeft}/${data.ssd.oxygen.max}`);
        if (res.cooled > 0) msg.push(`Heat cooled -${res.cooled} -> ${res.heatUsed}/${data.ssd.heat.max}`);
        say(`[LIFE SUPPORT] ${name}: ${msg.join("; ")}${res.oxygenLeft <= 0 ? " — OXYGEN DEPLETED!" : ""}.`);
      }
      continue;
    }
    if (!gm) throw new Error("Only the GM changes the ship itself.");
    if (key === "name") name = String(value ?? "").trim().slice(0, 120) || record.name;
    else if (TEXT.has(key)) data[key] = String(value ?? "").slice(0, 8000);
    else if (key === "ssd.facing" && ARC_NAMES[String(value ?? "").toLowerCase()]) {
      data.ssd.facing = String(value).toLowerCase();
    } else if (/^ssd\.compartments\.(bridge|crew|cargo|medbay|airlock|engineering)\.(breached|sealed)$/.test(key)) {
      const [, , comp, field] = key.split(".");
      data.ssd.compartments[comp][field] = Boolean(value);
    } else if (key === "ssd.repairAll") {
      data.ssd = rules.defaultSsd({ tons: data.tons, tl: data.tl, armourBase: data.armourBase, jump: data.jump, hullMax: data.hull.max });
      data.hull.damage = 0;
      say(`[DRYDOCK] ${name}: shields, armour, structure, fuel, oxygen, and compartments restored to 100%.`);
    } else if (key === "weapons.add") {
      const weapon = rules.makeWeapon(value?.name ?? value, value?.mount ?? "Turret");
      if (!weapon) throw new Error(`No ship weapon ${value?.name ?? value}: ${rules.WEAPONS.map((row) => row[0]).join(", ")}.`);
      const next = Object.keys(data.weapons ?? {}).length + 1;
      data.weapons = { ...(data.weapons ?? {}), [`w${next}-${Date.now().toString(36).slice(-3)}`]: weapon };
    } else if (/^weapons\.[a-z0-9-]+$/.test(key) && value === null) delete data.weapons?.[key.split(".")[1]];
    else if (/^weapons\.[a-z0-9-]+\.disabled$/.test(key)) {
      if (!data.weapons?.[key.split(".")[1]]) throw new Error("No such weapon.");
      data.weapons[key.split(".")[1]].disabled = Boolean(value);
    } else if (NUMBERS.some((pattern) => pattern.test(key))) {
      const n = Math.round(Number(value));
      if (!Number.isFinite(n) || Math.abs(n) > 1e6) throw new Error(`${key} needs a number.`);
      const parts = key.split(".");
      if (parts[0] === "weapons" && !data.weapons?.[parts[1]]) throw new Error("No such weapon.");
      let node = data;
      for (const part of parts.slice(0, -1)) node = node[part] = node[part] && typeof node[part] === "object" ? node[part] : {};
      // The base numbers (criticals come off them).
      const last = parts.at(-1);
      if (parts.length === 1 && last === "armour") data.armourBase = n;
      else if (parts.length === 1 && last === "thrust") data.thrustBase = n;
      node[last] = n;
    } else throw new Error(`The ship's sheet cannot change ${key}.`);
  }
  return table.records.update(record.id, { name, data: rules.derive(data) }, table.seat, { replace: true });
}

// A crew member's DM for a station's task: their skill and characteristic,
// by the campaign's game (untrained as the game says). No one there: -3.
async function stationDm(table, station, characterId) {
  const ruleset = table.ruleset?.();
  const rules = await rulesShips();
  const plan = rules.STATION_SKILLS[ruleset]?.[station];
  const who = characterId ? table.records.get(String(characterId)) : null;
  if (!plan || !who || who.type !== "character") return { dm: -3, label: "no one there", who: null };
  if (ruleset === "Traveller") {
    const mgt = await rulesMgt2();
    const { modifier } = mgt.taskModifier(mgt.derive(who.data), plan[0], plan[1]);
    return { dm: modifier, label: `${who.name}'s ${plan[0]}`, who };
  }
  const astra = await rulesAstra();
  const { modifier } = astra.taskModifier(who.data, plan[0], plan[1]);
  return { dm: modifier, label: `${who.name}'s ${plan[0]}`, who };
}

// A ship's token size: a fighter or a courier 1 square, a trader 2, 300 tons and up 3.
const shipSquares = (tons) => (Number(tons) >= 300 ? 3 : Number(tons) >= 150 ? 2 : 1);

module.exports = { rulesShips, createShip, editShip, stationDm, isShip, shipsRuleset, shipSquares };
