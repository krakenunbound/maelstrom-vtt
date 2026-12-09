// Starships for Kraken's 2d6 games (Apeira Astra and Traveller): one model of
// a ship and its fight, Kraken's own (the designs and numbers are Kraken's;
// Traveller's MGT2 space combat the model). Plain functions (no Node, no DOM)
// used by the host, the tracker and the ship's sheet.
//
// A starship record (type "starship") holds:
//   ruleset "starship", class, tons, tl, hull {max, damage} (hull points:
//   tons / 2.5), armour, thrust, jump, power, fuel, sensors (a DM to attacks
//   and sensor tasks), computer (fire control: a DM to attacks), weapons {id:
//   {name, mount, damage, range, dm, ap, gunner (a character's record id)}},
//   crew {pilot, engineer, sensors, captain: record ids}, criticals {system:
//   severity}, cargo, crewcount, cost, notes.
//
// A fight: initiative 2d6 + the pilot's Pilot (Apeira Astra: Pilot) + Thrust.
// An attack: 2d6 + the gunner's skill (Traveller: Gunner (Turret); Apeira
// Astra: Gunnery) + its characteristic DM + the weapon's DM + the ship's
// computer and sensors + the range's DM, against 8; the Effect adds to the
// damage, the target's armour (less AP) comes off it, and what is left comes
// off the target's hull. An Effect of 6 or more that does damage is a
// critical hit: 2d6 for the system hit, its severity one more. A ship is
// destroyed at 0 hull.

export const RULESET = "starship";
const num = (value, fallback = 0) => (Number.isFinite(Number(value)) ? Number(value) : fallback);
const rows = (value) => (value && typeof value === "object" ? Object.entries(value) : []);
export const signed = (n) => (n >= 0 ? `+${n}` : `${n}`);

// Range bands and the DM to hit at each.
export const RANGES = [
  ["Adjacent", 0],
  ["Close", 0],
  ["Short", 1],
  ["Medium", 0],
  ["Long", -2],
  ["Very Long", -4],
  ["Distant", -6],
];
export const rangeIndex = (band) => Math.max(0, RANGES.findIndex(([name]) => name.toLowerCase() === String(band ?? "").toLowerCase()));
export const rangeDm = (band) => RANGES[rangeIndex(band)][1];
// On a space map, the squares between two ships' tokens as a band (a square
// is a thousand kilometres or so: 0 alongside, then 1, 3, 8, 20, 50, beyond).
export const RANGE_SQUARES = [0, 1, 3, 8, 20, 50];
export const bandForSquares = (squares) => RANGES[Math.min(6, RANGE_SQUARES.filter((limit) => squares > limit).length)][0];

// Ship weapons: name, damage, longest range, DM, AP, traits.
export const WEAPONS = [
  ["Pulse Laser", "2D", "Long", 2, 0, ""],
  ["Beam Laser", "1D", "Medium", 4, 0, ""],
  ["Particle Beam", "3D", "Very Long", 0, 0, "Radiation"],
  ["Missile Rack", "4D", "Distant", 0, 0, "Smart"],
  ["Railgun Barbette", "5D", "Long", 0, 2, ""],
  ["Mass Driver", "4D", "Very Long", -1, 0, ""],
];
export const weaponByName = (name) => WEAPONS.find((row) => row[0].toLowerCase() === String(name ?? "").toLowerCase()) ?? null;
export function makeWeapon(name, mount = "Turret") {
  const row = weaponByName(name);
  if (!row) return null;
  return { name: row[0], mount, damage: row[1], range: row[2], dm: row[3], ap: row[4], traits: row[5] };
}
// Traveller's dice ("2D", "4D+2") as a dice formula.
export function diceOf(text) {
  const match = /(\d*)\s*d\s*(\d+)?\s*([+-]\s*\d+)?/i.exec(String(text ?? ""));
  if (!match) return "";
  const bonus = match[3] ? Number(match[3].replace(/\s+/g, "")) : 0;
  return `${match[1] || 1}d${match[2] || 6}${bonus ? signed(bonus) : ""}`;
}

// The systems a critical hit can strike (2d6), and what each severity does.
export const CRITICALS = [
  [2, "sensors", "Sensors"],
  [3, "power", "Power Plant"],
  [4, "fuel", "Fuel"],
  [5, "weapon", "Weapon"],
  [6, "armour", "Armour"],
  [7, "hull", "Hull"],
  [8, "mdrive", "M-Drive"],
  [9, "cargo", "Cargo"],
  [10, "jdrive", "J-Drive"],
  [11, "crew", "Crew"],
  [12, "computer", "Computer"],
];
export const criticalFor = (roll) => CRITICALS.find(([value]) => value === roll) ?? CRITICALS[5];
export const CRITICAL_WORDS = {
  sensors: (n) => `${n * -1} to the ship's attacks and sensor tasks`,
  power: (n) => `power plant failing: thrust -${n}`,
  fuel: (n) => `fuel leaking (${n * 10}% lost)`,
  weapon: (n) => `a weapon ${n >= 2 ? "destroyed" : "disabled until repaired"}`,
  armour: (n) => `armour -${n}`,
  hull: (n) => `${n}D more hull damage`,
  mdrive: (n) => `thrust -${n}`,
  cargo: (n) => `${n * 10}% of the cargo lost`,
  jdrive: (n) => (n >= 2 ? "jump drive out" : "jump drive damaged (jump -1)"),
  crew: (n) => `a crew member hurt (${n}D damage)`,
  computer: (n) => `${n * -1} to the ship's attacks`,
};

// Kraken's ship designs (its own numbers and names), for either game.
const design = (klass, tons, tl, armour, thrust, jump, sensors, computer, weapons, crewcount, cost, notes) => ({ class: klass, tons, tl, armour, thrust, jump, sensors, computer, weapons, crewcount, cost, notes });
export const DESIGNS = [
  design("Courier", 100, 12, 2, 2, 2, 0, 1, [["Pulse Laser"]], 3, "MCr 37", "A small fast hull for messages, survey and people who would rather not be found."),
  design("Free Trader", 200, 12, 2, 1, 1, 0, 0, [["Pulse Laser"]], 5, "MCr 52", "A boxy cargo hauler with two bays and a loan. The Reach's workhorse."),
  design("Salvage Tug", 300, 11, 4, 2, 1, -1, 0, [["Beam Laser"], ["Mass Driver"]], 6, "MCr 70", "Grapples, cutting rigs and a hold big enough for a hull section."),
  design("Patrol Cutter", 400, 13, 6, 4, 2, 2, 2, [["Pulse Laser"], ["Missile Rack"], ["Beam Laser"]], 10, "MCr 160", "An armed customs and patrol ship: fast, well armed and nosy."),
  design("Fighter", 10, 13, 6, 6, 0, 1, 1, [["Pulse Laser", "Fixed"]], 1, "MCr 18", "A one-seat attack craft carried by bigger ships."),
  design("Corsair", 400, 12, 5, 3, 2, 1, 1, [["Particle Beam"], ["Pulse Laser"], ["Missile Rack"]], 12, "MCr 140", "A raider: a gutted trader with its holds full of guns."),
];
export const designByName = (name) => DESIGNS.find((item) => item.class.toLowerCase() === String(name ?? "").toLowerCase()) ?? null;
export const hullFor = (tons) => Math.max(1, Math.floor(num(tons, 100) / 2.5));

// ---------------------------------------------------------------------------
// Starship Tactical SSD (BattleTech-style interactive bubble sheet):
// 4 directional arcs (Fore / Port / Starboard / Aft), each with concentric
// Shields (outer), Armour Plating (middle), and Internal Structure (inner)
// bubbles, plus Fuel, Reactor Heat, Oxygen, and Compartment Bulkhead Seals.
// ---------------------------------------------------------------------------
export const SSD_ARCS = [
  { key: "fore", label: "Fore", compartment: "bridge" },
  { key: "port", label: "Port", compartment: "crew" },
  { key: "starboard", label: "Starboard", compartment: "cargo" },
  { key: "aft", label: "Aft", compartment: "engineering" },
];
export const SSD_COMPARTMENTS = [
  { key: "bridge", label: "Bridge", arc: "fore" },
  { key: "crew", label: "Crew Deck", arc: "port" },
  { key: "cargo", label: "Cargo Hold", arc: "starboard" },
  { key: "medbay", label: "Medbay", arc: "port" },
  { key: "airlock", label: "Airlock", arc: "starboard" },
  { key: "engineering", label: "Engineering", arc: "aft" },
];
const ARC_KEYS = new Set(SSD_ARCS.map((a) => a.key));
const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, Math.round(num(n, lo))));

export function weaponHeat(name) {
  const s = String(name ?? "").toLowerCase();
  if (/particle|plasma|fusion|ion|spinal/.test(s)) return 3;
  if (/laser|railgun|beam|lance/.test(s)) return 2;
  return 1;
}

export function defaultSsd({ tons = 100, tl = 12, armourBase = 2, jump = 1, hullMax = 40 } = {}) {
  const t = Math.max(1, num(tons, 100));
  const shieldMax = clamp(Math.round(3 + Math.sqrt(t / 14) + Math.max(0, num(tl, 12) - 11)), 3, 14);
  const armourMax = clamp(Math.max(3, Math.round(num(armourBase, 2) * 2)), 3, 14);
  const structMax = clamp(Math.round(Math.max(2, num(hullMax, 40) / 14)), 2, 12);
  const fuelMax = clamp(10 + Math.max(0, num(jump, 0)) * 4 + (t >= 300 ? 4 : 0), 8, 24);
  return {
    facing: "fore",
    arcs: Object.fromEntries(
      SSD_ARCS.map(({ key }) => [
        key,
        {
          shields: { max: shieldMax, filled: 0 },
          armour: { max: armourMax, filled: 0 },
          structure: { max: structMax, filled: 0 },
        },
      ]),
    ),
    fuel: { max: fuelMax, used: 0 },
    heat: { max: 12, used: 0, threshold: 9 },
    oxygen: { max: 12, used: 0 },
    compartments: Object.fromEntries(SSD_COMPARTMENTS.map(({ key }) => [key, { breached: false, sealed: false }])),
  };
}

function normalizeTrack(raw, fallbackMax, usedKey = "filled") {
  const max = clamp(raw?.max ?? fallbackMax, 1, 30);
  const val = clamp(raw?.[usedKey] ?? 0, 0, max);
  return { max, [usedKey]: val };
}

export function normalizeSsd(raw, ship) {
  const base = defaultSsd(ship);
  const src = raw && typeof raw === "object" ? raw : {};
  const facing = ARC_KEYS.has(String(src.facing ?? "").toLowerCase()) ? String(src.facing).toLowerCase() : base.facing;
  const arcs = Object.fromEntries(
    SSD_ARCS.map(({ key }) => {
      const a = src.arcs?.[key] ?? {};
      const b = base.arcs[key];
      return [
        key,
        {
          shields: normalizeTrack(a.shields, b.shields.max, "filled"),
          armour: normalizeTrack(a.armour, b.armour.max, "filled"),
          structure: normalizeTrack(a.structure, b.structure.max, "filled"),
        },
      ];
    }),
  );
  const fuel = normalizeTrack(src.fuel, base.fuel.max, "used");
  const heatRaw = normalizeTrack(src.heat, base.heat.max, "used");
  const heat = { ...heatRaw, threshold: clamp(src.heat?.threshold ?? Math.max(1, Math.round(heatRaw.max * 0.75)), 1, heatRaw.max) };
  const oxygen = normalizeTrack(src.oxygen, base.oxygen.max, "used");
  const compartments = Object.fromEntries(
    SSD_COMPARTMENTS.map(({ key }) => {
      const c = src.compartments?.[key] ?? {};
      return [key, { breached: Boolean(c.breached), sealed: Boolean(c.sealed) }];
    }),
  );
  return { facing, arcs, fuel, heat, oxygen, compartments };
}

// Route an incoming hit into an arc's concentric bubbles:
// Outer Shields -> Middle Armour Plating -> Inner Structure (+ Hull Breach).
export function applySsdHit(input, arcKey, rawDamage, ap = 0) {
  const data = derive(input);
  const arc = ARC_KEYS.has(String(arcKey ?? "").toLowerCase()) ? String(arcKey).toLowerCase() : data.ssd.facing;
  const ssd = structuredClone(data.ssd);
  const sec = ssd.arcs[arc];
  let rem = Math.max(0, Math.round(num(rawDamage, 0)));
  const shieldLeft = Math.max(0, sec.shields.max - sec.shields.filled);
  const shieldHit = Math.min(shieldLeft, rem);
  sec.shields.filled += shieldHit;
  rem -= shieldHit;

  const armourLeft = Math.max(0, sec.armour.max - sec.armour.filled);
  // AP cuts through remaining armour plating directly into structure.
  const apPierce = rem > 0 ? Math.min(rem, Math.max(0, Math.round(num(ap, 0)))) : 0;
  const armourCap = Math.max(0, armourLeft - apPierce);
  const armourHit = Math.min(armourLeft, rem);
  sec.armour.filled += armourHit;
  // Damage past armour plating (or pierced by AP) strikes internal structure + hull.
  const overflow = Math.max(0, rem - armourCap);
  const structLeft = Math.max(0, sec.structure.max - sec.structure.filled);
  const structureHit = Math.min(structLeft, overflow);
  sec.structure.filled += structureHit;

  let breachedCompartment = "";
  if (overflow > 0) {
    const meta = SSD_ARCS.find((a) => a.key === arc);
    if (meta && ssd.compartments[meta.compartment] && !ssd.compartments[meta.compartment].breached) {
      ssd.compartments[meta.compartment].breached = true;
      breachedCompartment = meta.compartment;
    }
  }
  const hullDamage = overflow;
  const next = derive({ ...data, hull: { ...data.hull, damage: data.hull.damage + hullDamage }, ssd });
  return {
    data: next,
    arc,
    shieldHit,
    armourHit,
    structureHit,
    hullDamage,
    breachedCompartment,
    shieldDown: sec.shields.filled >= sec.shields.max && shieldLeft > 0,
  };
}

export function divertSsdShields(input, fromArc, toArc, amount = 2) {
  const data = derive(input);
  const from = String(fromArc ?? "").toLowerCase();
  const to = String(toArc ?? "").toLowerCase();
  if (!ARC_KEYS.has(from) || !ARC_KEYS.has(to) || from === to) throw new Error("Choose two different shield arcs.");
  const ssd = structuredClone(data.ssd);
  const available = ssd.arcs[from].shields.max - ssd.arcs[from].shields.filled;
  const needed = ssd.arcs[to].shields.filled;
  const moved = Math.min(Math.max(1, Math.round(num(amount, 2))), available, needed);
  if (moved <= 0) throw new Error(available <= 0 ? `No shield power left on ${from}.` : `${to} shields are already full.`);
  ssd.arcs[from].shields.filled += moved;
  ssd.arcs[to].shields.filled -= moved;
  ssd.heat.used = Math.min(ssd.heat.max, ssd.heat.used + 1);
  return { data: derive({ ...data, ssd }), moved, from, to };
}

export function rollSsdFacing(input, newFacing, fuelCost = 1) {
  const data = derive(input);
  const facing = String(newFacing ?? "").toLowerCase();
  if (!ARC_KEYS.has(facing)) throw new Error("Facing must be fore, port, starboard, or aft.");
  const ssd = structuredClone(data.ssd);
  const cost = Math.max(0, Math.round(num(fuelCost, 1)));
  const fuelLeft = ssd.fuel.max - ssd.fuel.used;
  if (cost > 0 && fuelLeft < cost) throw new Error("Not enough fuel for an attitude roll — refuel first!");
  ssd.facing = facing;
  ssd.fuel.used = Math.min(ssd.fuel.max, ssd.fuel.used + cost);
  return { data: derive({ ...data, ssd }), facing, fuelUsed: cost, fuelLeft: ssd.fuel.max - ssd.fuel.used };
}

export function tickSsdRound(input) {
  const data = derive(input);
  const ssd = structuredClone(data.ssd);
  const openBreaches = Object.values(ssd.compartments).filter((c) => c.breached && !c.sealed).length;
  if (openBreaches > 0) ssd.oxygen.used = Math.min(ssd.oxygen.max, ssd.oxygen.used + openBreaches);
  const cooled = Math.min(2, ssd.heat.used);
  ssd.heat.used = Math.max(0, ssd.heat.used - cooled);
  return {
    data: derive({ ...data, ssd }),
    openBreaches,
    cooled,
    oxygenLeft: ssd.oxygen.max - ssd.oxygen.used,
    heatUsed: ssd.heat.used,
  };
}

// A ship's numbers worked out from its base fields (criticals included).
export function derive(input) {
  const data = { ...input, ruleset: RULESET };
  data.tons = Math.max(1, Math.round(num(input.tons, 100)));
  const max = Math.max(1, Math.round(num(input.hull?.max, hullFor(data.tons))));
  data.hull = { max, damage: Math.min(max, Math.max(0, Math.round(num(input.hull?.damage, 0)))) };
  const crit = Object.fromEntries(rows(input.criticals).map(([key, value]) => [key, Math.max(0, Math.min(6, Math.round(num(value, 0))))]).filter(([, value]) => value > 0));
  data.criticals = crit;
  data.armourBase = Math.max(0, Math.round(num(input.armourBase ?? input.armour, 0)));
  data.armour = Math.max(0, data.armourBase - num(crit.armour, 0));
  data.thrustBase = Math.max(0, Math.round(num(input.thrustBase ?? input.thrust, 1)));
  data.thrust = Math.max(0, data.thrustBase - num(crit.mdrive, 0) - num(crit.power, 0));
  data.jump = Math.max(0, Math.round(num(input.jump, 0)));
  data.sensors = Math.round(num(input.sensors, 0));
  data.computer = Math.round(num(input.computer, 0));
  data.fireControl = data.sensors + data.computer - num(crit.sensors, 0) - num(crit.computer, 0);
  data.weapons = Object.fromEntries(
    rows(input.weapons).map(([key, weapon]) => {
      const known = weaponByName(weapon.name);
      return [key, { name: String(weapon.name ?? "Weapon"), mount: String(weapon.mount ?? "Turret"), damage: String(weapon.damage ?? known?.[1] ?? "1D"), range: String(weapon.range ?? known?.[2] ?? "Medium"), dm: Math.round(num(weapon.dm, known?.[3] ?? 0)), ap: Math.round(num(weapon.ap, known?.[4] ?? 0)), traits: String(weapon.traits ?? known?.[5] ?? ""), gunner: String(weapon.gunner ?? ""), disabled: Boolean(weapon.disabled) }];
    }),
  );
  data.crew = Object.fromEntries(["pilot", "engineer", "sensors", "captain"].map((station) => [station, String(input.crew?.[station] ?? "")]));
  data.ssd = normalizeSsd(input.ssd, { tons: data.tons, tl: num(input.tl, 12), armourBase: data.armourBase, jump: data.jump, hullMax: max });
  data.state = data.hull.damage >= data.hull.max ? "Destroyed" : data.hull.damage > 0 ? "Damaged" : "Intact";
  return data;
}

// A ship from a design (and a name).
export function fromDesign(name, klass) {
  const plan = designByName(klass) ?? DESIGNS[0];
  const weapons = Object.fromEntries(plan.weapons.map(([weapon, mount], index) => [`w${index + 1}`, makeWeapon(weapon, mount ?? "Turret")]));
  return { name: String(name ?? "").trim() || `The ${plan.class}`, data: derive({ class: plan.class, tons: plan.tons, tl: plan.tl, armour: plan.armour, thrust: plan.thrust, jump: plan.jump, sensors: plan.sensors, computer: plan.computer, weapons, crewcount: plan.crewcount, cost: plan.cost, notes: plan.notes, hull: { max: hullFor(plan.tons), damage: 0 } }) };
}

// The skill a station rolls in each game, and its characteristic.
export const STATION_SKILLS = {
  Traveller: { gunner: ["Gunner (Turret)", "dex"], pilot: ["Pilot (Spacecraft)", "dex"], sensors: ["Electronics (Sensors)", "int"], engineer: ["Engineer (M-Drive)", "edu"] },
  "Apeira Astra": { gunner: ["Gunnery", "intellect"], pilot: ["Pilot", "reflex"], sensors: ["Electronics", "training"], engineer: ["Engineering", "training"] },
};
