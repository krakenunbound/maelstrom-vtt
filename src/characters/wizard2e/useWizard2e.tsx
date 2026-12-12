import { useEffect, useMemo, useRef, useState } from "react";
import type { Session } from "../../session/useSession";
import { CLASSES, GROUPS, RACES, raceKey, STATS } from "../../../shared/adnd2e/rules.mjs";
import * as W from "../../../shared/adnd2e/wizard.mjs";
import { GM } from "../../ui/gmTitle";
import { useHostRolls } from "./rolls";
import { type Row, type Kit, type Page, type CartRow, type Spell, num, titled, diceOf, PAGES } from "./shared";

export function useWizard2e({ session, onDone }: { session: Session; onDone: (id: string | null) => void }) {
  const rollOnHost = useHostRolls(session);
  const records = Object.values(session.records);
  const library = useMemo(() => {
    const of = (type: string) => records.filter((record) => record.type === type).map((record) => ({ ...(record.data as Row), name: record.name }) as Row);
    return {
      items: of("item"),
      kits: records.filter((record) => record.type === "background").map((record) => ({ name: record.name, book: W.bookOf(record.data), data: record.data as Row })) as Kit[],
      skills: of("skill"),
      spells: of("spell"),
      pregens: records.filter((record) => record.type === "pregencharsheet" && (record.data as Row)?.classes).sort((a, b) => a.name.localeCompare(b.name)),
    };
    // The books change only on activation.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [records.length]);
  const options = W.wizardOptions(session.options.wizard2e);

  const [page, setPage] = useState<Page>("abilities");
  const [pregen, setPregen] = useState("");
  const [method, setMethod] = useState(5);
  const [abilities, setAbilities] = useState<Record<string, number>>({});
  const [strPercent, setStrPercent] = useState(0);
  const [rolledAll, setRolledAll] = useState(false);
  const [rolledPct, setRolledPct] = useState(false);
  const [viPool, setViPool] = useState<number[]>([]);
  const [picked, setPicked] = useState<string | null>(null);
  const [rolling, setRolling] = useState("");
  const [race, setRace] = useState("");
  const [cls, setCls] = useState("");
  const [mode, setMode] = useState<"single" | "multi" | "dual">("single");
  const [classList, setClassList] = useState<string[]>([]);
  const [dualLevel, setDualLevel] = useState(2);
  const [level, setLevel] = useState(1);
  const [kit, setKit] = useState<Kit | null>(null);
  const [kitChosen, setKitChosen] = useState(false);
  const [kitSource, setKitSource] = useState("(all)");
  const [kitFilter, setKitFilter] = useState("");
  const [reading, setReading] = useState("");
  const [alignment, setAlignment] = useState("");
  const [gold, setGold] = useState<number | null>(null);
  const [cart, setCart] = useState<CartRow[]>([]);
  const [shopType, setShopType] = useState("All");
  const [shopSearch, setShopSearch] = useState("");
  const [weapons, setWeapons] = useState<string[]>([]);
  const [specialize, setSpecialize] = useState("");
  const [languages, setLanguages] = useState<string[]>([]);
  const [nwps, setNwps] = useState<string[]>([]);
  const [spells, setSpells] = useState<Spell[]>([]);
  const [casterIndex, setCasterIndex] = useState(0);
  const [spellLevel, setSpellLevel] = useState("all");
  const [spellSchool, setSpellSchool] = useState("");
  const [spellSearch, setSpellSearch] = useState("");
  const [name, setName] = useState("");
  const [bio, setBio] = useState<Record<string, string>>({});
  const [art, setArt] = useState<{ portrait?: string; token?: string }>({});
  const [note, setNote] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const generation = useRef({ attr: 0, gold: 0 });

  const methodNow = W.methodFor(method, options);
  const methodRow = W.ABILITY_METHODS[methodNow as keyof typeof W.ABILITY_METHODS];
  const build = { abilities, strPercent, race, cls, mode, classList, dualLevel, level, kit, raceBook: "" };
  const words = W.classWords(build);
  const entries = W.classEntries(build) as { name: string; level: number; active: boolean }[];
  const target = W.targetLevel(build);
  const adjust = (RACES[raceKey(race) as keyof typeof RACES]?.adjust ?? {}) as Record<string, number>;
  const final = (stat: string) => (abilities[stat] ? abilities[stat] + num(adjust[stat]) : null);
  const allRolled = W.hasAllAbilities(abilities);
  const say = (text: string) => setNote(text);

  // --- What depends on what (the extension's resets) ---
  const clearEquipment = () => {
    generation.current.gold += 1;
    setGold(null);
    setCart([]);
  };
  const clearProfs = () => {
    setWeapons([]);
    setSpecialize("");
    setLanguages([]);
    setNwps([]);
    setSpells([]);
    setCasterIndex(0);
  };
  function chooseRace(next: string) {
    setRace(next);
    setCls("");
    setMode("single");
    setClassList([]);
    setLevel(1);
    setKit(null);
    setKitChosen(false);
    setAlignment("");
    clearEquipment();
    clearProfs();
    if (next) say(`Character Wizard: race set to '${next}'.`);
  }
  function chooseClass(next: string) {
    setCls(next);
    setMode("single");
    setClassList([]);
    setLevel(1);
    setKit(null);
    setKitChosen(false);
    setAlignment("");
    clearEquipment();
    clearProfs();
    if (next) say(`Character Wizard: class set to '${next}'.`);
  }
  function chooseClassType(label: string) {
    const pick = (W.classTypeOptions(build) as { label: string; mode: "single" | "multi" | "dual"; classes: string[] }[]).find((option) => option.label === label);
    if (!pick) return;
    setMode(pick.mode);
    setClassList(pick.classes);
    if (pick.mode === "dual") setDualLevel((current) => Math.max(2, current));
    clearProfs();
    clearEquipment();
    const nextWords = pick.mode === "single" ? cls.toLowerCase() : [...(pick.mode === "dual" ? [cls] : []), ...pick.classes].join(" ").toLowerCase();
    if (alignment && !W.alignmentAllowed(alignment, nextWords)) setAlignment("");
  }
  function changeLevel(next: number) {
    const clamped = Math.max(1, Math.min(next, W.raceClassMax(build)));
    // With a level-based gold option, a roll made at another level no longer fits (bought gear is kept).
    if (clamped !== level && options.gold !== "phb" && gold !== null) {
      generation.current.gold += 1;
      setGold(null);
    }
    setLevel(clamped);
  }

  // --- Abilities ---
  const setScore = (stat: string, value: number) => setAbilities((current) => ({ ...current, [stat]: value }));
  async function rollAll() {
    if (options.rollLock && rolledAll) return say(GM("Character Wizard: the GM has locked ability rolls - you may only roll once."));
    const run = ++generation.current.attr;
    setRolling("attr");
    setAbilities({});
    setStrPercent(0);
    setViPool([]);
    setRolledAll(true);
    try {
      const all = methodRow.all as { kind: string; formula: string; agg: string; count?: number };
      if (all.kind === "each") {
        const next: Record<string, number> = {};
        for (const stat of STATS) {
          const roll = await rollOnHost(all.formula, `${titled(stat)} (${methodRow.name})`);
          if (generation.current.attr !== run) return;
          next[stat] = all.agg === "bestgroup" ? W.bestGroup(diceOf(roll)) : roll.total;
          setAbilities({ ...next });
        }
      } else if (all.kind === "collect") {
        const totals: number[] = [];
        for (let i = 0; i < (all.count ?? 6); i++) {
          const roll = await rollOnHost(all.formula, `3d6 (${methodRow.name})`);
          if (generation.current.attr !== run) return;
          totals.push(roll.total);
        }
        const scores = W.collectScores(totals, all.agg) as number[];
        setAbilities(Object.fromEntries(STATS.map((stat, index) => [stat, scores[index] ?? 0])));
        say(`${methodRow.name}: rolled ${all.count} sets of 3d6 -> ${[...totals].sort((a, b) => b - a).join(", ")}${all.agg === "keepbest6" ? "  (keeping the best six)" : "  (arrange to taste)"}`);
      } else {
        const roll = await rollOnHost(all.formula, `Abilities (${methodRow.name})`);
        if (generation.current.attr !== run) return;
        setViPool(diceOf(roll));
        setAbilities(Object.fromEntries(STATS.map((stat) => [stat, 8])));
      }
    } finally {
      if (generation.current.attr === run) setRolling("");
    }
  }
  async function rollOne(stat: string) {
    const one = methodRow.one as { kind?: string; formula?: string; agg?: string };
    if (one.kind === "viplace") {
      if (viPool.length === 0) return say("Method VI: no unplaced dice -- click Roll All to roll 7d6 first (or to start over).");
      const placed = W.placeViDie(viPool, abilities[stat] ?? 8);
      if (!placed) return say(`${titled(stat)} can't take another die without passing 18.`);
      setViPool(placed.pool);
      return setScore(stat, placed.score);
    }
    if (options.rollLock && num(abilities[stat]) > 0) return say(GM("Character Wizard: the GM has locked ability rolls - you may only roll once."));
    setRolledAll(true);
    setRolling(stat);
    try {
      const roll = await rollOnHost(String(one.formula), `${titled(stat)} (${methodRow.name})`);
      setScore(stat, one.agg === "bestgroup" ? W.bestGroup(diceOf(roll)) : roll.total);
    } finally {
      setRolling("");
    }
  }
  async function rollPercent() {
    if (options.rollLock && rolledPct) return say(GM("Character Wizard: the GM has locked ability rolls - you may only roll once."));
    setRolledPct(true);
    const roll = await rollOnHost("1d100", "Exceptional Strength (d100)");
    setStrPercent(roll.total <= 0 ? 100 : roll.total);
  }
  function swap(from: string, to: string) {
    if (!methodRow.arrange || from === to || !abilities[from] || !abilities[to]) return;
    setAbilities((current) => ({ ...current, [from]: current[to], [to]: current[from] }));
    if (from === "strength" || to === "strength") setStrPercent(0);
  }

  // --- Equipment ---
  const wealth = cls ? W.wealthInfo(build, options) : null;
  const spent = cart.reduce((sum, row) => sum + row.cp * row.count, 0);
  const left = gold === null ? 0 : gold - spent;
  async function rollWealth() {
    if (!wealth) return;
    const run = ++generation.current.gold;
    setRolling("gold");
    try {
      const roll = await rollOnHost(wealth.dice, `Starting wealth (${wealth.label})`);
      if (generation.current.gold !== run) return;
      setGold((roll.total + wealth.plus) * wealth.mult * 100);
    } finally {
      if (generation.current.gold === run) setRolling("");
    }
  }
  const shop = useMemo(() => (cls ? (W.starterCatalog(library.items, build) as { name: string; cost: string; cp: number; cat: string }[]) : []),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [library.items, words, kit?.name, race, mode, classList.join("/")]);
  const qty = (itemName: string) => cart.find((row) => row.name === itemName)?.count ?? 0;
  const shown = shop.filter((item) => (shopType === "All" || item.cat === shopType) && item.name.toLowerCase().includes(shopSearch.trim().toLowerCase()) && (qty(item.name) > 0 || item.cp <= left));
  function buy(item: { name: string; cp: number }) {
    if (gold === null) return say("Roll your starting wealth first, then buy gear.");
    if (item.cp > left) return say("Not enough gold for that item -- pick a cheaper option.");
    setCart((current) => (current.some((row) => row.name === item.name) ? current.map((row) => (row.name === item.name ? { ...row, count: row.count + 1 } : row)) : [...current, { name: item.name, cp: item.cp, count: 1 }]));
  }
  const giveBack = (itemName: string) => setCart((current) => current.flatMap((row) => (row.name !== itemName ? [row] : row.count > 1 ? [{ ...row, count: row.count - 1 }] : [])));

  // --- Proficiencies ---
  const weaponSlots = W.weaponSlots(build);
  const nwpSlots = W.nonweaponSlots(build);
  const weaponsUsed = weapons.length + (specialize ? 1 : 0);
  const weaponList = cls ? (W.weaponCatalog(shop.filter((item) => item.cat === "Weapons").map((item) => item.name), build) as string[]) : [];
  const nwpList = cls ? (W.nwpCatalog(library.skills, build) as { name: string; data: Row | null }[]) : [];
  const nwpUsed = nwps.reduce((sum, item) => sum + W.nwpCost(item), 0);
  const languageCount = W.languageCount(final("intelligence") ?? abilities.intelligence);
  const known = W.raceLanguages(race) as string[];
  function toggleWeapon(weapon: string) {
    if (weapons.includes(weapon)) {
      setWeapons(weapons.filter((item) => item !== weapon));
      if (specialize === weapon) setSpecialize("");
    } else if (weaponsUsed < weaponSlots) setWeapons([...weapons, weapon]);
    else say(`No weapon slots left (${weaponSlots}).`);
  }
  function toggleSpecialize(weapon: string) {
    if (!W.canSpecialize(build) || !weapons.includes(weapon)) return;
    if (specialize === weapon) setSpecialize("");
    else if (!specialize && weaponsUsed < weaponSlots) setSpecialize(weapon);
  }
  function toggleNwp(item: string) {
    if (nwps.includes(item)) setNwps(nwps.filter((entry) => entry !== item));
    else if (nwpUsed + W.nwpCost(item) <= nwpSlots) setNwps([...nwps, item]);
    else say(`Not enough nonweapon slots for ${item}.`);
  }
  function toggleLanguage(item: string) {
    if (languages.includes(item)) setLanguages(languages.filter((entry) => entry !== item));
    else if (languages.length < languageCount) setLanguages([...languages, item]);
  }

  // --- Spells ---
  const casters = W.casterEntries(build) as { key: string; words: string; level: number; label: string }[];
  const caster = casters[Math.min(casterIndex, Math.max(0, casters.length - 1))] ?? null;
  const topSpell = (c: typeof caster) => W.maxSpellLevel(c);
  const anySpells = casters.some((c) => topSpell(c) > 0);
  const slotsAt = (c: typeof caster, n: number) => W.spellSlots(c, n, final("wisdom") ?? abilities.wisdom);
  const usedAt = (c: typeof caster, n: number) => spells.filter((spell) => spell.level === n && spell.caster === c?.key).length;
  const spellList = caster ? (W.spellCatalog(library.spells, caster) as { name: string; level: number; school: string; data: Row }[]) : [];
  const schools = [...new Set(spellList.flatMap((spell) => spell.school.split(/[,/]/).map((part) => part.trim()).filter(Boolean)))].sort();
  function toggleSpell(spell: { name: string; level: number }) {
    if (!caster) return;
    const mine = spells.find((entry) => entry.name === spell.name && entry.caster === caster.key);
    if (mine) return setSpells(spells.filter((entry) => entry !== mine));
    if (usedAt(caster, spell.level) >= slotsAt(caster, spell.level)) return say(`Character Wizard: your ${W.ordinal(spell.level)}-level spells are full (${slotsAt(caster, spell.level)}). Remove one to choose another.`);
    setSpells([...spells, { name: spell.name, level: spell.level, caster: caster.key }]);
  }

  // --- Commit: details. Size comes from the race; the player rolls the rest (each die, or Roll All Details):
  // nothing is rolled for them.
  useEffect(() => {
    if (page === "commit" && race && !bio.size) setBio((current) => ({ ...current, size: W.sizeOf(race) }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [page, race]);
  async function rollBio(key: string) {
    const dice = W.bioRoll(key, race, bio.gender);
    if (!dice) return;
    const roll = await rollOnHost(dice.formula, key === "agemax" ? "Maximum age" : titled(key));
    setBio((current) => ({ ...current, [key]: W.bioValue(key, roll.total + dice.base) }));
  }
  async function rollAllBio() {
    for (const key of ["gender", "age", "height", "weight", "deity", "personalitytraits", "ideals", "bonds", "flaws", "appearance"]) await rollBio(key);
  }

  // --- Tabs: done or not (the extension's checks) ---
  const kitList = cls ? library.kits.filter((item) => !W.kitBlocked(item, build)).sort((a, b) => a.name.localeCompare(b.name)) : [];
  const spellsDone = Boolean(cls) && casters.every((c) => Array.from({ length: topSpell(c) }, (_, i) => i + 1).every((n) => usedAt(c, n) >= slotsAt(c, n)));
  const done: Record<Page, boolean> = {
    abilities: allRolled,
    race: Boolean(race),
    class: Boolean(cls),
    kit: Boolean(cls) && kitChosen,
    alignment: Boolean(alignment),
    equipment: gold !== null,
    weapons: Boolean(cls) && weaponsUsed >= weaponSlots,
    nonweapon: Boolean(cls) && nwpUsed >= nwpSlots,
    languages: Boolean(race) && (languageCount <= 0 || languages.length >= languageCount),
    spells: spellsDone,
    commit: allRolled && Boolean(race) && Boolean(cls) && Boolean(alignment),
  };
  const pages = PAGES.filter((item) => item !== "spells" || !cls || anySpells);
  useEffect(() => {
    if (page === "spells" && cls && !anySpells) setPage("languages");
  }, [page, cls, anySpells]);
  const warnings = [
    ...(allRolled ? [] : ["Roll all six ability scores."]),
    ...(race ? [] : ["Choose a race."]),
    ...(cls ? [] : ["Choose a class."]),
    ...(alignment ? [] : ["Choose an alignment."]),
    ...(gold !== null ? [] : ["Starting wealth not rolled (optional)."]),
  ];

  async function create() {
    setCreating(true);
    setError(null);
    try {
      if (pregen) {
        const id = await session.buildCharacter({ pregen, ...(name.trim() ? { name: name.trim() } : {}), ...art });
        onDone(id);
        return;
      }
      // Hit points: each class's hit die rolled on the host from 2nd level to where hit dice stop.
      const hpRolls: Record<string, number[]> = {};
      for (const entry of entries) {
        const kind = GROUPS[(CLASSES[entry.name.toLowerCase() as keyof typeof CLASSES]?.group ?? "warrior") as keyof typeof GROUPS];
        const count = Math.min(entry.level, kind.top) - 1;
        if (count <= 0) continue;
        const roll = await rollOnHost(`${count}d${kind.die}`, `Hit points ${entry.name}, levels 2-${count + 1}`);
        hpRolls[entry.name] = diceOf(roll);
      }
      const open = warnings.filter((text) => !text.includes("optional"));
      const className = mode === "multi" ? classList.join("/") : mode === "dual" ? classList[0] : cls;
      const spec = {
        wizard: true,
        name: name.trim() || "New Character",
        race: race || "Human",
        class: className || "Fighter",
        level: mode === "dual" ? entries[1]?.level ?? 1 : target,
        ...(mode === "multi" ? { levels: Object.fromEntries(entries.map((entry) => [entry.name, entry.level])) } : {}),
        ...(mode === "dual" ? { dual: { class: cls, level: W.dualFirstLevel(build) } } : {}),
        scores: { ...Object.fromEntries(STATS.map((stat) => [stat, abilities[stat] || 9])), strengthPercent: strPercent },
        hpRolls,
        alignment,
        ...(kit ? { kit: kit.name } : {}),
        gear: cart.map((row) => [row.name, row.count]),
        money: gold === null ? 0 : left / 100,
        weapons,
        ...(specialize ? { specialize } : {}),
        weaponSlots,
        nonweapon: nwps,
        languages: [...known, ...languages],
        spells: spells.map((spell) => spell.name),
        ...Object.fromEntries(W.BIO_FIELDS.filter((key: string) => key !== "notes").map((key: string) => [key, bio[key] ?? ""])),
        notes: [open.length ? GM(`Unfinished in the character wizard (finish with your GM): ${open.join(" ")}`) : "", bio.notes ?? ""].filter(Boolean).join("\n\n"),
        ...art,
      };
      const id = await session.buildCharacter(spec);
      if (open.length) session.sendChat(`${spec.name} was created unfinished: ${open.join(" ")}`, {});
      onDone(id);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not create the character.");
    } finally {
      setCreating(false);
    }
  }

  const next = pages[Math.min(pages.length - 1, pages.indexOf(page) + 1)];
  const needClass = (what: string) => <p className="ccw-panel">Choose a class first - {what} depend on it.</p>;

  return {
    shell: {
      session, onDone, library, page, setPage, pregen, setPregen, race, cls, name, setName, bio, art, setArt,
      note, setNote, error, creating, done, pages, create, next,
    },
    abilities: {
      options, setMethod, abilities, strPercent, rolledAll, rolledPct, viPool, picked, setPicked, rolling,
      methodNow, methodRow, adjust, final, rollAll, rollOne, rollPercent, swap,
    },
    race: {
      session, abilities, race, chooseRace, known,
    },
    class: {
      session, abilities, race, cls, mode, setDualLevel, build, entries, target, chooseClass,
      chooseClassType, changeLevel,
    },
    kit: {
      cls, kit, setKit, kitChosen, setKitChosen, kitSource, setKitSource, kitFilter, setKitFilter, reading,
      setReading, setWeapons, setSpecialize, say, kitList, needClass,
    },
    alignment: {
      session, cls, alignment, setAlignment, words, say,
    },
    equipment: {
      rolling, alignment, gold, setGold, cart, setCart, shopType, setShopType, shopSearch, setShopSearch,
      entries, wealth, spent, left, rollWealth, qty, shown, buy, giveBack,
    },
    weapons: {
      cls, kit, weapons, specialize, build, weaponSlots, weaponsUsed, weaponList, toggleWeapon,
      toggleSpecialize, needClass,
    },
    nonweapon: {
      cls, reading, setReading, nwps, nwpSlots, nwpList, nwpUsed, toggleNwp, needClass,
    },
    languages: {
      race, languages, languageCount, known, toggleLanguage,
    },
    spells: {
      abilities, cls, reading, setReading, spells, casterIndex, setCasterIndex, spellLevel, setSpellLevel,
      spellSchool, setSpellSchool, spellSearch, setSpellSearch, final, casters, caster, topSpell, slotsAt,
      usedAt, spellList, schools, toggleSpell, needClass,
    },
    commit: {
      session, strPercent, race, cls, kit, alignment, gold, cart, name, setName, bio, setBio, art, setArt,
      error, creating, build, final, left, rollBio, rollAllBio, warnings, create,
    },
  };
}

export type Wizard2eState = ReturnType<typeof useWizard2e>;
