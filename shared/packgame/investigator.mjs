// Call of Cthulhu 7e Investigator Handbook, pp. 43–50, 57, and 64–65.
export const characteristics = ["str", "con", "siz", "dex", "app", "int", "pow", "edu"];

export function characteristicFormula(key) {
  // Maelstrom's trailing multiplier applies to the whole sum.
  return ["siz", "int", "edu"].includes(key) ? "2d6+6*5" : "3d6*5";
}

export function thresholds(score) {
  return { regular: score, hard: Math.floor(score / 2), extreme: Math.floor(score / 5) };
}

export function percentileResult(score, rolled) {
  const { regular, hard, extreme } = thresholds(score);
  if (rolled === 1) return "critical";
  if (rolled === 100 || (regular < 50 && rolled >= 96)) return "fumble";
  if (rolled <= extreme) return "extreme";
  if (rolled <= hard) return "hard";
  return rolled <= regular ? "regular" : "failure";
}

// Each tens die pairs with the same units die. 00 is 100, including when choosing the best result.
export function percentileWithDice(units, tens, bonusDice) {
  const candidates = tens.map((digit) => (digit * 10 + units) || 100);
  return bonusDice < 0 ? Math.max(...candidates) : Math.min(...candidates);
}

export function ageProfile(age) {
  if (age >= 15 && age < 20) return { eduLoss: 5, eduChecks: 0, physicalLoss: 5, physical: ["str", "siz"], appLoss: 0, luckRolls: 2, moveLoss: 0 };
  if (age < 20 || age >= 90) return null;
  const decade = Math.max(0, Math.floor(age / 10) - 3);
  return {
    eduLoss: 0,
    eduChecks: Math.min(4, decade + 1),
    physicalLoss: [0, 5, 10, 20, 40, 80][decade],
    physical: ["str", "con", "dex"],
    appLoss: decade * 5,
    luckRolls: 1,
    moveLoss: decade,
  };
}

export function ageDiscount(scores, age, reductions) {
  const profile = ageProfile(age);
  if (!profile) throw new Error("Use Keeper-approved final scores for this age.");
  const deductions = Object.entries(reductions ?? {});
  if (deductions.some(([key, loss]) => !profile.physical.includes(key) || !Number.isInteger(loss) || loss < 0 || scores[key] - loss < 1)) {
    throw new Error("Age reductions must be whole points and leave each affected characteristic above zero.");
  }
  if (deductions.reduce((total, [, loss]) => total + loss, 0) !== profile.physicalLoss) {
    throw new Error(`Allocate ${profile.physicalLoss} age reduction points among ${profile.physical.join(", ").toUpperCase()}.`);
  }
  return {
    ...scores,
    ...Object.fromEntries(deductions.map(([key, loss]) => [key, scores[key] - loss])),
    edu: Math.max(1, scores.edu - profile.eduLoss),
    app: Math.max(1, scores.app - profile.appLoss),
  };
}

export function combatAttributes({ str, con, siz, dex, pow }, age) {
  const combined = str + siz;
  const build = combined <= 64 ? -2 : combined <= 84 ? -1 : combined <= 124 ? 0 : combined <= 164 ? 1 : 2 + Math.max(0, Math.ceil((combined - 204) / 80));
  const damageBonus = build <= 0 ? String(build) : build === 1 ? "1d4" : `${build - 1}d6`;
  const baseMove = str < siz && dex < siz ? 7 : str > siz && dex > siz ? 9 : 8;
  return {
    hp: Math.floor((con + siz) / 10),
    magic: Math.floor(pow / 5),
    move: baseMove - (ageProfile(age)?.moveLoss ?? 0),
    build,
    damageBonus,
  };
}

export function occupationBudget(scores, formulas, option = 0) {
  const formula = formulas?.[option];
  if (!formula || !Object.keys(formula).length || Object.entries(formula).some(([key, multiplier]) => !characteristics.includes(key) || !Number.isInteger(multiplier) || multiplier < 1 || multiplier > 4)) {
    throw new Error("Choose one of the occupation’s printed skill point formulas.");
  }
  return Object.entries(formula).reduce((points, [key, multiplier]) => points + scores[key] * multiplier, 0);
}

export function finances(era, credit) {
  const modern = era === "modern";
  if (credit <= 0) return { cash: modern ? 10 : 0.5, assets: 0, spending: modern ? 10 : 0.5 };
  if (credit >= 99) return { cash: modern ? 1000000 : 50000, assets: modern ? 100000000 : 5000000, spending: modern ? 100000 : 5000, openEndedAssets: true };
  const [cash, assets, spending] = (modern ? [
    [9, 20, 200, 40], [49, 40, 1000, 200], [89, 100, 10000, 1000], [98, 400, 40000, 5000],
  ] : [
    [9, 1, 10, 2], [49, 2, 50, 10], [89, 5, 500, 50], [98, 20, 2000, 250],
  ]).find(([upper]) => credit <= upper).slice(1);
  return { cash: credit * cash, assets: credit * assets, spending };
}

const whole = (value, fallback = 0) => Number.isFinite(Number(value)) ? Math.round(Number(value)) : fallback;
const within = (value, min, max) => Math.min(max, Math.max(min, whole(value)));
const firearmKeys = {
  firearmshg: "firearmshandgun",
  firearmsrifle: "firearmsrifleshotgun",
  firearmsshotgun: "firearmsrifleshotgun",
  firearmsrs: "firearmsrifleshotgun",
  firearmssmg: "firearmssubmachinegun",
  firearmsmg: "firearmsmachinegun",
  firearmsheavy: "firearmsheavyweapons",
};

function skillKey(name) {
  const key = String(name ?? "").toLowerCase().replace(/[^a-z0-9]/g, "");
  return firearmKeys[key] ?? key;
}

export function deriveInvestigator(input, game) {
  const abilities = Object.fromEntries(characteristics.map((key) => {
    const score = within(input.abilities?.[key]?.score ?? 50, 0, 999);
    return [key, { score, ...thresholds(score) }];
  }));
  const scores = Object.fromEntries(characteristics.map((key) => [key, abilities[key].score]));
  const combat = combatAttributes(scores, whole(input.age));
  const hasVal = (v) => v !== "" && v !== null && v !== undefined;
  const hp = within(hasVal(input.hp?.override) ? input.hp.override : combat.hp, 0, 999);
  const skills = Object.fromEntries(Object.entries(input.skills ?? {}).map(([key, row]) => {
    const base = row.base === "half:dex" ? Math.floor(scores.dex / 2) : row.base === "edu" ? scores.edu : whole(row.base);
    const score = within(base + whole(row.points), 0, 999);
    return [key, { ...row, score, ...thresholds(score) }];
  }));
  const credit = skills.creditrating?.score ?? 0;
  const money = finances(input.era, credit);
  const attacks = Object.fromEntries(Object.entries(input.inventorylist ?? {}).filter(([, item]) => item.skill && whole(item.carried) === 2).map(([id, item]) => {
    const key = item.skillKey ?? skillKey(item.skill);
    return [id, { item: id, name: item.name, skill: key, chance: skills[key]?.score ?? 0, damage: item.damage,
      range: item.range, malfunction: item.malfunction, impales: item.impales }];
  }));
  attacks.brawl = { name: "Unarmed Brawl", skill: "fightingbrawl", chance: skills.fightingbrawl?.score ?? 25, damage: "1d3+DB" };
  return {
    ...input, ruleset: game.id, abilities, skills, attacks, dodge: skills.dodge?.score ?? Math.floor(scores.dex / 2),
    hp: { ...input.hp, total: hp, wounds: within(input.hp?.wounds, 0, hp) },
    sanity: within(hasVal(input.sanity) ? input.sanity : scores.pow, 0, Math.max(0, 99 - (skills.cthulhumythos?.score ?? 0))),
    luck: within(input.luck, 0, 99),
    magic: { total: combat.magic, used: within(input.magic?.used, 0, combat.magic) },
    initiative: { total: scores.dex }, move: hasVal(input.moveOverride) ? input.moveOverride : combat.move,
    build: hasVal(input.buildOverride) ? input.buildOverride : combat.build, damageBonus: hasVal(input.damageBonusOverride) ? input.damageBonusOverride : combat.damageBonus,
    credit, cash: input.cashOverride ?? money.cash, assets: input.assetsOverride ?? money.assets,
    spending: money.spending, unspentSkillPoints: Math.max(0, whole(input.occupationPoints) + whole(input.interests)
      - Object.values(skills).reduce((spent, skill) => spent + whole(skill.points), 0)),
  };
}

export function investigatorTest(data, kind, key) {
  const stat = kind === "skill" ? data.skills[key] : data.abilities[key];
  if (key === "sanity" || key === "luck") return { score: data[key], label: key === "sanity" ? "Sanity" : "Luck" };
  if (!stat) throw new Error(`Unknown investigator ${kind === "skill" ? "skill" : "characteristic"}: ${key}.`);
  return { score: stat.score, label: stat.name ?? key.toUpperCase() };
}

export function investigatorDamage(printed, bonus, extreme = false, impales = false, rollHalf) {
  const raw = String(printed ?? "").toLowerCase().replace(/\s/g, "");
  const weapon = /^(?:\d*d\d+|\d+)(?:[+-](?:\d*d\d+|\d+))*(?=\+?(?:half|1\/2)?db|$)/.exec(raw)?.[0];
  if (!weapon) return "";
  const maxOf = (formula) => formula.replace(/(\d*)d(\d+)/g, (_, count, sides) => String((Number(count) || 1) * Number(sides)));
  const full = /db$/.test(raw) ? bonus : "0";
  const half = /(?:half|1\/2)db$/.test(raw);
  const db = half ? String(Math.floor((/d/.test(full) ? (extreme ? Number(maxOf(full)) : rollHalf(full)) : Number(full)) / 2)) : extreme ? maxOf(full) : full;
  const plus = db === "0" ? "" : db.startsWith("-") ? db : `+${db}`;
  return `${extreme ? maxOf(weapon) : weapon}${plus}${extreme && impales ? `+${weapon}` : ""}`;
}

export function buildInvestigator(spec, lib, roll) {
  const name = String(spec.name ?? "").trim();
  if (!name) throw new Error("Name the investigator.");
  const occupation = lib.classes.find((record) => record.name === spec.occupation);
  if (!occupation) throw new Error("Choose an occupation from the active handbook.");
  const age = Number(spec.age);
  if (!Number.isInteger(age) || age < 15) throw new Error("Enter a whole age of 15 or older with Keeper approval beyond the printed age bands.");
  if (!["1920s", "modern"].includes(spec.era)) throw new Error("Choose 1920s or modern day.");
  const scores = Object.fromEntries(characteristics.map((key) => [key, Number(spec.abilities?.[key])]));
  if (Object.values(scores).some((value) => !Number.isInteger(value) || value < 1 || value > 999)) throw new Error("Enter all eight final characteristic scores as whole numbers.");
  const profile = ageProfile(age);
  let luck = spec.luck === "" || spec.luck == null ? undefined : Number(spec.luck);
  let final = scores;
  if (!spec.finalScores) {
    final = ageDiscount(scores, age, spec.ageReductions);
    for (let check = 0; check < profile.eduChecks; check++) {
      if (roll("1d100", "EDU improvement check") > final.edu) final.edu = Math.min(99, final.edu + roll("1d10", "EDU increase"));
    }
  }
  if (luck === undefined) luck = Math.max(...Array.from({ length: profile?.luckRolls ?? 1 }, () => roll("3d6*5", "Starting Luck")));
  if (!Number.isInteger(luck) || luck < 0 || luck > 99) throw new Error("Luck must be a whole number from 0 to 99.");

  const skills = Object.fromEntries(lib.skills
    .filter(({ data }) => !data.specializationsOnly && (!data.era || data.era === spec.era))
    .map(({ name, data }) => [data.key || skillKey(name), { name, base: data.base }]));
  for (const [key, points] of Object.entries(spec.skills ?? {})) {
    if (!Object.hasOwn(skills, key) || !Number.isInteger(points) || points < 0) throw new Error(`Invalid skill allocation for ${key}.`);
    skills[key].points = points;
  }
  const occupationPoints = occupationBudget(final, occupation.data.formulas, Number(spec.formula ?? 0));
  const interests = final.int * 2;
  const data = deriveInvestigator({ age, era: spec.era, luck, name, occupation: occupation.name, occupationPoints, interests,
    occupationSkills: occupation.data.occupationSkills, creditRange: occupation.data.creditRange,
    abilities: Object.fromEntries(characteristics.map((key) => [key, { score: final[key] }])), skills, inventorylist: {} }, lib.game);
  if (Object.values(data.skills).reduce((sum, skill) => sum + whole(skill.points), 0) > occupationPoints + interests) throw new Error("Skill assignments exceed available points.");
  return { name, data };
}
