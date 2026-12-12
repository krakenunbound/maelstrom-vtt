import { useEffect, useMemo, useRef, useState } from "react";
import type { Session } from "../../session/useSession";
import { STATS, abilityBonus, exactRow, levelGain, parseCost, progressionRow, spellChoices, spellPicksAllowed, CORE_BOOK } from "../siege";
import { ALIGNMENTS as COMBO_ALIGNMENTS, COMBO, alignmentAllowed, alignmentText, classKey, dieOf, enhancedDie, multiDie, supportPrime } from "../../../shared/siege/combine.mjs";
import { usableBy } from "../../../shared/siege/usable.mjs";
import { useHostRolls } from "./rolls";
import { type Row, METHODS, type Page, type Method, type Stat, STANDARD_ARRAY, num, type SupportRow, RACE_CLASS, PEOPLE, alignmentsFor, STAT_NAME, POINT_BUY_COST, POINT_BUY_MAX, signed, CATEGORY_ORDER, categoryOf, PAGES, PAGE_LABEL, SHORT } from "./shared";

export function useWizard({ session, onDone }: { session: Session; onDone: (id: string | null) => void }) {
  const rollOnHost = useHostRolls(session);
  const library = useMemo(() => {
    const all = Object.values(session.records);
    const data = (type: string) => all.filter((record) => record.type === type).map((record) => record.data as Row);
    return { packages: data("siegepackage"), items: data("item"), powers: data("siegepower"), game: data("siegegame")[0] };
  }, [session.records]);
  const byName = (type: string) => {
    const seen = new Map<string, Row>();
    for (const pkg of library.packages) if (String(pkg.packagetype).toLowerCase() === type && !seen.has(String(pkg.name))) seen.set(String(pkg.name), pkg);
    return [...seen.values()].sort((a, b) => String(a.name).localeCompare(String(b.name)));
  };
  const races = byName("race");
  const classes = byName("class");

  const wizardOpts = session.options.wizardCc ?? { methods: METHODS.map((m) => m.id), rollLock: false, maxHpFirstLevel: false };
  const allowedMethods = useMemo(() => {
    const picked = METHODS.filter((m) => wizardOpts.methods.includes(m.id));
    return picked.length ? picked : [METHODS[1]];
  }, [wizardOpts.methods]);
  const [page, setPage] = useState<Page>("abilities");
  const [method, setMethod] = useState<Method>(() => (allowedMethods.some((m) => m.id === "3d6") ? "3d6" : allowedMethods[0].id));
  const [rolledOnce, setRolledOnce] = useState(false);
  const [base, setBase] = useState<Partial<Record<Stat, number>>>(() => {
    const initial = allowedMethods.some((m) => m.id === "3d6") ? "3d6" : allowedMethods[0].id;
    if (initial === "array") return Object.fromEntries((STATS as readonly Stat[]).map((stat, i) => [stat, STANDARD_ARRAY[i]])) as Partial<Record<Stat, number>>;
    if (initial === "pointbuy") return Object.fromEntries((STATS as readonly Stat[]).map((stat) => [stat, 8])) as Partial<Record<Stat, number>>;
    return {};
  });
  const selectMethod = (next: Method) => {
    if (wizardOpts.rollLock && rolledOnce) return say("Ability rolls are locked by the Castle Keeper.");
    setMethod(next);
    setPicked(null);
    if (next === "array") setBase(Object.fromEntries((STATS as readonly Stat[]).map((stat, i) => [stat, STANDARD_ARRAY[i]])) as Partial<Record<Stat, number>>);
    else if (next === "pointbuy") setBase(Object.fromEntries((STATS as readonly Stat[]).map((stat) => [stat, 8])) as Partial<Record<Stat, number>>);
    else setBase({});
  };
  useEffect(() => {
    if (!allowedMethods.some((m) => m.id === method)) selectMethod(allowedMethods[0].id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [allowedMethods]);
  const [rolling, setRolling] = useState("");
  const [dragging, setDragging] = useState<Stat | null>(null);
  const [picked, setPicked] = useState<Stat | null>(null);
  const [raceName, setRaceName] = useState("");
  const [className, setClassName] = useState("");
  const [level, setLevel] = useState(1);
  const [chosenPrimes, setChosenPrimes] = useState<Stat[]>([]);
  const [hp, setHp] = useState<number[]>([]);
  const [hpCleared, setHpCleared] = useState(false);
  const [gold, setGold] = useState<number | null>(null);
  const [cart, setCart] = useState<{ name: string; cost: number; count: number }[]>([]);
  const [shopCategory, setShopCategory] = useState("all");
  const [shopSearch, setShopSearch] = useState("");
  const [showAllItems, setShowAllItems] = useState(false);
  const [spells, setSpells] = useState<string[]>([]);
  const [spellSearch, setSpellSearch] = useState("");
  const [spellLevel, setSpellLevel] = useState("all");
  const [readSpell, setReadSpell] = useState("");
  const [details, setDetails] = useState<Record<string, string>>({ name: "" });
  // The portrait and token chosen on the Finish page ({}: the race and class's own).
  const [art, setArt] = useState<{ portrait?: string; token?: string }>({});
  const [note, setNote] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  // Combining classes (the Adventurer's Backpack): a multi-class, a supporting option, plussed classes.
  const [multiName, setMultiName] = useState("");
  const [supportKey, setSupportKey] = useState("");
  const [plusNames, setPlusNames] = useState<string[]>([]);
  const [comboPick, setComboPick] = useState<"" | "multi" | "support" | "plus">("");
  const [spells2, setSpells2] = useState<string[]>([]);
  const [spellList, setSpellList] = useState<"main" | "second">("main");
  const generation = useRef({ attr: 0, hp: 0, gold: 0 });

  const race = races.find((row) => row.name === raceName) ?? null;
  const cls = classes.find((row) => row.name === className) ?? null;
  const methodRow = METHODS.find((item) => item.id === method) ?? METHODS[0];
  const raceMod = (stat: Stat) => num((race?.attrmods as Row | undefined)?.[stat]);
  const final = (stat: Stat) => (base[stat] === undefined ? null : (base[stat] as number) + raceMod(stat));
  const finalOr10 = (stat: string) => final(stat as Stat) ?? 10;
  const allRolled = STATS.every((stat) => base[stat as Stat] !== undefined);
  const multi = classes.find((row) => row.name === multiName) ?? null;
  const supportOption = supportKey ? (COMBO.SUPPORT as unknown as Record<string, SupportRow>)[supportKey] ?? null : null;
  const supportRecord = supportOption ? classes.find((row) => classKey(row.name) === supportOption.class) ?? null : null;
  const multiPrimes = STATS.filter((stat) => num((multi?.primes as Row | undefined)?.[stat]) === 1) as Stat[];
  const supportStat = supportRecord ? (supportPrime(supportKey, supportRecord) as Stat) : "";
  const forcedPrimes = [...new Set([...STATS.filter((stat) => num((cls?.primes as Row | undefined)?.[stat]) === 1), ...multiPrimes, ...(supportStat ? [supportStat] : [])])] as Stat[];
  const primeFrom = (stat: Stat) => (num((cls?.primes as Row | undefined)?.[stat]) === 1 ? "from your class" : multiPrimes.includes(stat) ? "multi-class" : stat === supportStat ? "supporting class" : "");
  const primesAllowed = STATS.filter((stat) => num((cls?.primes as Row | undefined)?.[stat]) === 1).length + num(cls?.primechoice) + num(race?.primechoice) + multiPrimes.length;
  const comboDie = cls && multi ? multiDie([dieOf(cls), dieOf(multi)]) : cls && supportRecord ? enhancedDie(dieOf(supportRecord), dieOf(cls)) : "";
  const combined = Boolean(multi || supportRecord || plusNames.length);
  const primes = new Set<Stat>([...forcedPrimes, ...chosenPrimes.filter((stat) => !forcedPrimes.includes(stat))]);
  const con = abilityBonus(finalOr10("constitution"), library.game);
  const hpTotal = hp.reduce((a, b) => a + b, 0);
  const spent = cart.reduce((sum, entry) => sum + entry.cost * entry.count, 0);
  const left = gold === null ? 0 : gold * 100 - spent;
  const published = cls ? Array.from({ length: level }, (_, index) => exactRow(cls, index + 1)).every(Boolean) : false;
  const unsupported = cls && !published ? `The selected class has incomplete progression for starting level ${level}. Choose a supported level or ask the Castle Keeper to extend its class package.` : "";
  const day = cls ? (spellPicksAllowed(cls, level, finalOr10) as Record<string, number>) : {};
  const castsSpells = Boolean(cls?.spellclass) && Object.values(day).some((count) => count > 0);
  const choices = castsSpells && cls ? (spellChoices(library.powers, cls, day) as { power: Row; level: number }[]) : [];
  // A second spell list: the multi-class's own table, or the supporting option's at this level.
  const secondCaster = multi?.spellclass ? multi : supportOption?.spells && supportRecord?.spellclass ? supportRecord : null;
  const day2: Record<string, number> = !secondCaster ? {} : multi ? (spellPicksAllowed(multi, level, finalOr10) as Record<string, number>) : Object.fromEntries(Object.entries((supportOption?.spells as Record<string, Record<string, number>> | undefined)?.[String(level)] ?? {}).map(([n, count]) => [n, Number(count) || 0]));
  const castsSecond = Boolean(secondCaster) && Object.values(day2).some((count) => count > 0);
  const choices2 = castsSecond && secondCaster ? (spellChoices(library.powers, secondCaster, day2) as { power: Row; level: number }[]) : [];
  const onSecond = spellList === "second" && castsSecond;
  const listDay = onSecond ? day2 : day;
  const listChoices = onSecond ? choices2 : choices;
  const listSpells = onSecond ? spells2 : spells;
  const picksAt = (n: number) => listChoices.filter((choice) => choice.level === n && listSpells.includes(String(choice.power.name))).length;
  const usableMain = useMemo(() => usableBy(cls, library.items), [cls, library.items]);
  const usableMulti = useMemo(() => (multi ? usableBy(multi, library.items) : null), [multi, library.items]);
  // The shop offers what the class or the multi-class may use (FG).
  const usable = (item: Row) => usableMain(item) || Boolean(usableMulti?.(item));
  const levelRow = cls ? progressionRow(cls, level) : null;
  const say = (text: string) => setNote(text);

  // Hit points rest on the class, race, level and Constitution: when one changes, they are rolled again.
  const hpSignature = `${className}|${raceName}|${level}|${con}|${multiName}|${supportKey}`;
  const lastSignature = useRef(hpSignature);
  useEffect(() => {
    if (lastSignature.current !== hpSignature) {
      lastSignature.current = hpSignature;
      generation.current.hp += 1;
      if (hp.length > 0) setHpCleared(true);
      setHp([]);
    }
  }, [hpSignature]);
  // A new starting level keeps the spells that still fit, and says so.
  useEffect(() => {
    setSpells((current) => {
      const kept: string[] = [];
      const counts = new Map<number, number>();
      for (const name of current) {
        const choice = choices.find((item) => String(item.power.name) === name);
        if (!choice) continue;
        const used = counts.get(choice.level) ?? 0;
        if (used < (day[choice.level] ?? 0)) {
          kept.push(name);
          counts.set(choice.level, used + 1);
        }
      }
      if (kept.length < current.length) say("Starting level changed. Spell choices exceeding the new level limits were removed; review the Spells page.");
      return kept.length === current.length ? current : kept;
    });
  }, [level]);

  function classBlocked(row: Row): string | null {
    const only = RACE_CLASS.exec(String(row.name))?.[1]?.toLowerCase();
    if (only && String(row.name).includes(",") && !String(race?.name ?? "").toLowerCase().startsWith(only)) return `only for ${PEOPLE[only]} (a race class)`;
    return null;
  }

  function chooseRace(row: Row | null) {
    setRaceName(row ? String(row.name) : "");
    // A new race: the extra primes go, and a race class it cannot take.
    setChosenPrimes([]);
    const only = RACE_CLASS.exec(className)?.[1]?.toLowerCase();
    if (cls && only && className.includes(",") && !String(row?.name ?? "").toLowerCase().startsWith(only)) chooseClass(null);
  }
  function chooseClass(row: Row | null) {
    const why = row ? classBlocked(row) : null;
    if (why) return say(`${String(row?.name)}: ${why}.`);
    setClassName(row ? String(row.name) : "");
    // A new class: primes, hit points, coin, purchases and spells start again.
    setChosenPrimes([]);
    generation.current.gold += 1;
    setGold(null);
    setCart([]);
    setSpells([]);
    // ...and the combined classes.
    setMultiName("");
    setSupportKey("");
    setPlusNames([]);
    setComboPick("");
    setSpells2([]);
    if (details.alignment && row && !alignmentsFor(String(row.name)).allowed.includes(details.alignment)) setDetails({ ...details, alignment: "" });
  }
  function setCombo(kind: "multi" | "support" | "plus", value: string, on = true) {
    // Choosing or removing clears the second spell list and the hit point rolls.
    setSpells2([]);
    setComboPick("");
    setChosenPrimes([]);
    if (kind === "multi") {
      setMultiName(on ? value : "");
      if (on) setSupportKey("");
    } else if (kind === "support") {
      setSupportKey(on ? value : "");
      if (on) setMultiName("");
    } else setPlusNames((current) => (on ? [...current.filter((name) => name !== value), value] : current.filter((name) => name !== value)));
  }

  async function rollAbilities() {
    if (methodRow.kind !== "roll") return;
    if (wizardOpts.rollLock && rolledOnce) return say("Ability rolls are locked by the Castle Keeper (one roll only).");
    const run = ++generation.current.attr;
    setRolling("attr");
    setBase({});
    try {
      // Throw all 6 ability rolls and keep every field blank until ALL 3D dice naturally stop.
      const rolls = await Promise.all((STATS as readonly Stat[]).map((stat) => rollOnHost(methodRow.formula, `${STAT_NAME[stat]} (${methodRow.note})`)));
      if (generation.current.attr !== run) return;
      const next: Partial<Record<Stat, number>> = {};
      (STATS as readonly Stat[]).forEach((stat, index) => {
        next[stat] = rolls[index].total;
      });
      setBase(next);
      setRolledOnce(true);
    } finally {
      if (generation.current.attr === run) setRolling("");
    }
  }
  const pbSpent = methodRow.kind === "pointbuy" ? (STATS as readonly Stat[]).reduce((sum, stat) => sum + (POINT_BUY_COST[base[stat] ?? 8] ?? 0), 0) : 0;
  const adjustPointBuy = (stat: Stat, delta: number) => {
    if (methodRow.kind !== "pointbuy") return;
    const cur = base[stat] ?? 8;
    const next = cur + delta;
    if (next < 8 || next > 15) return;
    const nextSpent = pbSpent - (POINT_BUY_COST[cur] ?? 0) + (POINT_BUY_COST[next] ?? 0);
    if (nextSpent > POINT_BUY_MAX) return;
    setBase((current) => ({ ...current, [stat]: next }));
  };

  function swap(from: Stat, to: Stat) {
    if (!methodRow.arrange || from === to || base[from] === undefined || base[to] === undefined) return;
    setBase((current) => ({ ...current, [from]: current[to], [to]: current[from] }));
  }

  const hpPlan = cls
    ? Array.from({ length: level }, (_, index) => {
        const n = index + 1;
        const { dice: own, flat } = levelGain(cls, n) as { dice: string[]; flat: number };
        // A combined character rolls the combined die (Multi-Class or Enhanced Class Hit Die table).
        const dice = comboDie ? own.map(() => comboDie) : own;
        const counts = new Map<string, number>();
        for (const die of dice) counts.set(die, (counts.get(die) ?? 0) + 1);
        return { n, dice: [...counts].map(([die, count]) => `${count > 1 ? `${die} x${count}` : `1${die}`}`).join(" + "), formula: [...counts].map(([die, count]) => `${count}${die}`).join("+"), flat };
      })
    : [];
  const maxDieTotal = (formula: string) => {
    let total = 0;
    for (const match of formula.matchAll(/(\d*)d(\d+)/gi)) total += (Number(match[1]) || 1) * (Number(match[2]) || 0);
    return total;
  };
  const maxFirstHp = Boolean(wizardOpts.maxHpFirstLevel);
  useEffect(() => {
    if (!maxFirstHp || !cls || unsupported || hpPlan.length === 0) return;
    const first = hpPlan[0];
    const maxL1 = first.formula ? Math.max(1, maxDieTotal(first.formula) + first.flat + con) : first.flat;
    if (level === 1) {
      setHp([maxL1]);
      setHpCleared(false);
    } else if (hp.length > 0 && hp[0] !== maxL1) {
      setHp((current) => (current.length ? [maxL1, ...current.slice(1)] : [maxL1]));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [maxFirstHp, className, raceName, level, con, comboDie, unsupported]);

  async function rollHitPoints() {
    if (!cls) return say("Choose a class first.");
    if (unsupported) return say(unsupported);
    const run = ++generation.current.hp;
    setRolling("hp");
    setHpCleared(false);
    try {
      const tasks = hpPlan.map(async (step, index) => {
        if (!step.formula) return step.flat;
        if (maxFirstHp && index === 0) return Math.max(1, maxDieTotal(step.formula) + step.flat + con);
        const roll = await rollOnHost(`${step.formula}${step.flat + con !== 0 ? signed(step.flat + con) : ""}`, `Hit Points ${className} ${step.n}`);
        return Math.max(1, roll.total);
      });
      const gains = await Promise.all(tasks);
      if (generation.current.hp !== run) return;
      setHp(gains);
    } finally {
      if (generation.current.hp === run) setRolling("");
    }
  }

  async function rollGold() {
    if (!cls) return say("Choose a class first.");
    const match = /^(\d*d\d+)x?(\d*)$/i.exec(String(cls.startgold ?? "").replace(/\s+/g, ""));
    if (!match) {
      setGold(0);
      return say("This class has no starting coin set; the Castle Keeper will tell you your purse.");
    }
    const run = ++generation.current.gold;
    setRolling("gold");
    try {
      const roll = await rollOnHost(match[1], `Starting coin ${String(cls.startgold)}`);
      if (generation.current.gold !== run) return;
      if (cart.length > 0) say("Starting coin re-rolled: your purchases were returned to the shop.");
      setCart([]);
      setGold(roll.total * (Number(match[2]) || 1));
    } finally {
      if (generation.current.gold === run) setRolling("");
    }
  }

  // The shop: priced, mundane items the class can use, one per name (the Player's Handbook's first).
  const shop = useMemo(() => {
    const kept = new Map<string, Row>();
    for (const item of library.items) {
      const name = String(item.name ?? "");
      const type = String(item.type ?? "").toLowerCase();
      if (!name || type === "treasure" || type === "magic" || parseCost(item.cost) === null || /[+-]\s*\d/.test(name) || /\(Template\)/i.test(name)) continue;
      const held = kept.get(name);
      if (held && (String(held.fgPath ?? "").endsWith(`@${CORE_BOOK}`) || !String(item.fgPath ?? "").endsWith(`@${CORE_BOOK}`))) continue;
      kept.set(name, item);
    }
    return [...kept.values()].sort((a, b) => CATEGORY_ORDER.indexOf(categoryOf(a)) - CATEGORY_ORDER.indexOf(categoryOf(b)) || String(a.name).localeCompare(String(b.name)));
  }, [library.items]);
  const affordableInFilter = gold === null || !cls ? [] : shop.filter((item) => (shopCategory === "all" || categoryOf(item) === shopCategory) && String(item.name).toLowerCase().includes(shopSearch.toLowerCase()) && (parseCost(item.cost) ?? Infinity) <= left);
  const shown = showAllItems ? affordableInFilter : affordableInFilter.filter(usable);
  function buy(item: Row) {
    const cost = parseCost(item.cost) ?? 0;
    if (gold === null) return say("Roll your starting coin first.");
    if (cost > left) return say(`Not enough coin for ${String(item.name)}.`);
    setCart((current) => {
      const held = current.find((entry) => entry.name === item.name);
      if (held) return current.map((entry) => (entry === held ? { ...entry, count: entry.count + 1 } : entry));
      return [...current, { name: String(item.name), cost, count: 1 }];
    });
  }
  const giveBack = (name: string) => setCart((current) => current.flatMap((entry) => (entry.name !== name ? [entry] : entry.count > 1 ? [{ ...entry, count: entry.count - 1 }] : [])));

  function toggleSpell(name: string, at: number) {
    const set = onSecond ? setSpells2 : setSpells;
    if (listSpells.includes(name)) return set(listSpells.filter((item) => item !== name));
    if (picksAt(at) >= (listDay[at] ?? 0)) return say(`You already have ${at === 0 ? "0-level" : `Level ${at}`} spells: ${listDay[at] ?? 0} allowed. Untick one to choose another.`);
    set([...listSpells, name]);
  }
  function togglePrime(stat: Stat, on: boolean) {
    if (forcedPrimes.includes(stat)) return;
    if (on && primes.size >= primesAllowed) return say(`You can have ${primesAllowed} primes in total, including your class prime. Untick another extra prime first.`);
    setChosenPrimes((current) => (on ? [...current, stat] : current.filter((item) => item !== stat)));
  }

  // The main class and the multi-class both decide the alignment (FG's wizard).
  const alignment = multi
    ? { allowed: COMBO_ALIGNMENTS.filter((item) => alignmentAllowed(className, item) && alignmentAllowed(multiName, item)), rule: `${className}: ${alignmentText(className)}; ${multiName}: ${alignmentText(multiName)}` }
    : alignmentsFor(className);
  const alerts: Record<Page, string[]> = {
    abilities: allRolled ? [] : ["Roll the attribute scores"],
    race: race ? [] : ["Choose a race"],
    class: !cls ? ["Choose a class"] : unsupported ? [unsupported] : [],
    primes: !race || !cls ? ["Choose primes (after race and class)"] : primes.size !== primesAllowed ? [`Choose primes (${primes.size} of ${primesAllowed} chosen)`] : [],
    hp: hp.length === level && cls ? [] : ["Roll hit points"],
    equipment: gold === null ? ["Roll starting coin"] : [],
    spells: (castsSpells && spells.length === 0) || (castsSecond && spells2.length === 0) ? ["Choose spells"] : [],
    finish: [...(details.name?.trim() ? [] : ["Enter name"]), ...(details.alignment ? [] : ["Enter alignment"])],
  };
  const pages = PAGES.filter((name) => name !== "spells" || castsSpells || castsSecond);
  const warnings = pages.flatMap((name) => alerts[name]);

  async function create() {
    setCreating(true);
    setError(null);
    try {
      const unfinished = pages.filter((name) => name !== "finish" && alerts[name].length > 0).map((name) => PAGE_LABEL[name]);
      if (!details.name?.trim()) unfinished.push("Name");
      if (!details.alignment) unfinished.push("Alignment");
      const spec = {
        name: details.name?.trim() || "Unnamed character",
        race: raceName,
        class: className,
        level,
        scores: Object.fromEntries(STATS.map((stat) => [stat, finalOr10(stat)])),
        primes: [...primes],
        hp,
        gold: gold ?? 0,
        gear: cart.map((entry) => [entry.name, entry.count]),
        spells,
        ...art,
        ...(multi ? { multiclass: multiName } : {}),
        ...(supportRecord ? { support: supportKey } : {}),
        ...(plusNames.length ? { plus: plusNames } : {}),
        ...(spells2.length ? { spells2 } : {}),
        ...Object.fromEntries(["alignment", "deity", "gender", "age", "height", "weight", "appearance"].map((key) => [key, details[key] ?? ""])),
        notes: [unfinished.length > 0 ? `Unfinished in the character wizard (finish with your Castle Keeper): ${unfinished.join(", ")}.` : "", details.notes ?? ""].filter(Boolean).join("\n\n"),
      };
      const id = await session.buildCharacter(spec);
      const classText = [className || "?", multiName, supportOption ? `with ${supportOption.name}` : "", ...plusNames.map((name) => `${name} plus`)].filter(Boolean).join(multi ? "/" : " ");
      session.sendChat(`${spec.name} joins the adventure (level ${level} ${raceName || "?"} ${classText}).${unfinished.length ? ` Saved unfinished: still to choose ${unfinished.join(", ")}; the list is in the sheet's notes.` : ""}`, {});
      onDone(id);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not create the character.");
    } finally {
      setCreating(false);
    }
  }



  const badge = (stat: Stat, prime = false) => (
    <div key={stat} className="ccw-badge" data-badge={stat}>
      <span className="ccw-badge-label">{SHORT[stat]}</span>
      <b className="ccw-badge-total" data-final={stat}>
        {final(stat) ?? ""}
        {prime && primes.has(stat) ? <i className="ccw-prime-mark" title="Prime">✓</i> : null}
      </b>
      <span className="ccw-badge-mod">{final(stat) === null ? "" : signed(abilityBonus(final(stat), library.game))}</span>
    </div>
  );
  const next = pages[Math.min(pages.length - 1, pages.indexOf(page) + 1)];

  return {
    shell: {
      onDone, library, page, setPage, note, setNote, alerts, pages, next,
    },
    abilities: {
      wizardOpts, allowedMethods, method, rolledOnce, base, selectMethod, rolling, dragging, setDragging,
      picked, setPicked, methodRow, raceMod, rollAbilities, pbSpent, adjustPointBuy, swap, badge,
    },
    race: {
      races, raceName, race, chooseRace,
    },
    class: {
      classes, raceName, className, level, setLevel, multiName, supportKey, plusNames, comboPick,
      setComboPick, race, cls, multi, supportOption, supportRecord, comboDie, combined, unsupported,
      levelRow, classBlocked, chooseClass, setCombo,
    },
    primes: {
      cls, final, forcedPrimes, primeFrom, primesAllowed, primes, togglePrime,
    },
    hp: {
      rolling, level, hp, hpCleared, cls, con, hpTotal, unsupported, hpPlan, maxFirstHp, rollHitPoints,
    },
    equipment: {
      rolling, gold, cart, shopCategory, setShopCategory, shopSearch, setShopSearch, showAllItems,
      setShowAllItems, cls, spent, left, rollGold, shop, affordableInFilter, shown, buy, giveBack,
    },
    spells: {
      className, level, spellSearch, setSpellSearch, spellLevel, setSpellLevel, readSpell, setReadSpell,
      setSpellList, cls, castsSpells, secondCaster, castsSecond, onSecond, listDay, listChoices, listSpells,
      picksAt, toggleSpell,
    },
    finish: {
      session, raceName, className, level, gold, cart, spells, details, setDetails, art, setArt, error,
      creating, cls, hpTotal, left, alignment, warnings, create, badge,
    },
  };
}

export type WizardState = ReturnType<typeof useWizard>;
