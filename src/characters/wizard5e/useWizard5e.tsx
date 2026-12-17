import { useEffect, useMemo, useState } from "react";
import type { Session, TableRecord } from "../../session/useSession";
import { useHostRolls } from "../hostRolls";
import { abilityAdjustments, CASTERS, mod, profileFor, SKILLS, skillKey, slotsFor, STATS } from "../../../shared/dnd5e/rules.mjs";
import { addableItem, ancestriesOf, subclassesOf, decisionOptions, expandDecisions, backgroundFixedIncreases, backgroundInfo, classInfo, classSpells, currenciesOf, gearCost, GEN_ROLL, itemKind, mainCurrency, METHODS, payFrom, POINT_BUY_MAX, pointsSpent, speciesInfo, spellCounts, TABS, totalWealth, wealthRoll } from "../../../shared/dnd5e/wizard.mjs";
import { backgroundKit2014, legacyKit, legacyKitItems } from "../../../shared/dnd5e/kits2014.mjs";
import { type Tab, type Stat, zero, type KitPicks, type Species, type Background, type ClassInfo, type Decision, type LegacyKit, type KitEntry, titled, ART_BASE } from "./shared";

export function useWizard5e({ session, onDone }: { session: Session; onDone: (id: string | null) => void }) {
  const rollOnHost = useHostRolls(session, label => `Wizard: ${label}`);
  const profile = profileFor(session.ruleset);
  const words = profile.labels;
  const records = useMemo(() => Object.values(session.records), [session.records]);
  const of = (type: string) => records.filter((item) => item.type === type).sort((a, b) => a.name.localeCompare(b.name));
  const classes = of("class");
  const speciesList = of("race");
  const ancestryList = of("race_subrace");
  const backgrounds = of("background");
  const subclasses = of("class_specialization");
  const feats = of("feat");
  const items = of("item");
  const spellsAll = of("spell");
  const coins = currenciesOf(profile.id) as string[];
  const main = mainCurrency(profile.id) as string;

  // Open on the first tab (Race / Species) so the wizard flows left-to-right.
  const [tab, setTab] = useState<Tab>("species");
  const [skillConflict, setSkillConflict] = useState<{ source: string; skills: string[]; targetTab: Tab } | null>(null);
  const [speciesName, setSpeciesName] = useState("");
  const [ancestryName, setAncestryName] = useState("");
  const [className, setClassName] = useState("");
  const [level, setLevel] = useState(1);
  const [backgroundName, setBackgroundName] = useState("");
  const [method, setMethod] = useState("");
  const [base, setBase] = useState<Record<Stat, number>>(() => Object.fromEntries(STATS.map((stat) => [stat, 10])) as Record<Stat, number>);
  const [dragging, setDragging] = useState<Stat | null>(null);
  const [picked, setPicked] = useState<Stat | null>(null);
  const [misc, setMisc] = useState<Record<Stat, number>>(zero);
  const [rolling, setRolling] = useState(false);
  const [choices, setChoices] = useState<Record<string, string>>({});
  const [spells, setSpells] = useState<string[]>([]);
  const [spellFilter, setSpellFilter] = useState({ name: "", level: "" });
  const [kits, setKits] = useState<{ class?: string; background?: string }>({});
  const [kitPicks, setKitPicks] = useState<{ class: KitPicks; background: KitPicks }>({ class: {}, background: {} });
  const [rolled, setRolled] = useState(0);
  const [custom, setCustom] = useState<Record<string, number>>({});
  const [extra, setExtra] = useState<[string, number][]>([]);
  const [itemFilter, setItemFilter] = useState({ kind: "", name: "" });
  const [name, setName] = useState("");
  const [art, setArt] = useState<{ portrait?: string; token?: string }>({});
  // A book's pregenerated characters (FG 5E character sheets, type pregencharsheet): one taken whole, no steps.
  const pregens = useMemo(() => records.filter((record) => record.type === "pregencharsheet" && (record.data as { abilities?: unknown })?.abilities && !/:$/.test(record.name)).sort((a, b) => a.name.localeCompare(b.name)), [records]);
  const [pregen, setPregen] = useState("");
  const chosenPregen = pregens.find((record) => record.id === pregen);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");
  const [instructions, setInstructions] = useState(true);
  // The character's details, and the background's tables (a 2014 book's "Acolyte Personality Trait" and the rest) to roll them on.
  const [details, setDetails] = useState<Record<string, string>>({});
  const [rollingDetail, setRollingDetail] = useState("");

  const speciesRecord = speciesList.find((item) => item.name === speciesName) ?? null;
  const ancestries = ancestriesOf(speciesRecord, ancestryList) as TableRecord[];
  const ancestryRecord = ancestries.find((item) => item.name === ancestryName) ?? null;
  const classRecord = classes.find((item) => item.name === className) ?? null;
  const backgroundRecord = backgrounds.find((item) => item.name === backgroundName) ?? null;
  const kin = speciesInfo(speciesRecord, ancestryRecord) as Species | null;
  const bg = backgroundInfo(backgroundRecord, items) as Background | null;
  const subclassName = Object.entries(choices).find(([id]) => id.endsWith(":subclass") && id.startsWith("class:"))?.[1] ?? "";
  const subclassRecord = (subclassesOf(classRecord, subclasses) as TableRecord[]).find((item) => item.name === subclassName) ?? null;
  const klass = classInfo(classRecord, level, subclassRecord) as ClassInfo | null;
  const kinAdjust = abilityAdjustments(speciesRecord) as Record<string, number>;
  // A kin may limit the classes (Descending Darkness: a dwarf is a fighter, cleric or thief).
  const allowedClasses = speciesRecord?.data.classes ? String(speciesRecord.data.classes).split(/,\s*/).map((item) => item.trim().toLowerCase()) : null;

  // Every decision now open, the follow-on ones (an option's +2 and +1, an Ability Score Improvement's choice) after their parent.
  const expand = (list: Decision[], page: Tab): Decision[] => expandDecisions(list, choices, { page, backgroundAbilities: bg?.abilities ?? [] }) as Decision[];
  const decisions: Record<"species" | "class" | "background", Decision[]> = {
    species: kin ? expand(kin.decisions, "species") : [],
    class: klass ? expand(klass.decisions, "class") : [],
    background: bg ? expand(bg.decisions, "background") : [],
  };
  const allDecisions = [...decisions.species, ...decisions.class, ...decisions.background];
  const chosen = (type: string, page?: string) => allDecisions.filter((item) => item.type === type && (!page || item.id.startsWith(`${page}:`))).map((item) => choices[item.id]).filter(Boolean);

  // Ability scores (updateAbilities): base, background (2024), species (Legacy), ASI, misc.
  const increasesFrom = (prefix: string) => {
    const out: Record<string, number> = {};
    for (const item of allDecisions) if (item.type === "asi" && item.id.startsWith(prefix) && choices[item.id]) out[choices[item.id].toLowerCase()] = (out[choices[item.id].toLowerCase()] ?? 0) + (item.adj ?? 1);
    return out;
  };
  const backgroundAsi = bg?.is2024 ? { ...increasesFrom("background:"), ...backgroundFixedIncreases(choices["background:asioption"] ?? "", bg.abilities) } : {};
  const speciesDecisionAsi = !bg?.is2024 ? increasesFrom("species:") : {};
  const speciesAsi: Record<string, number> = Object.fromEntries(STATS.map((stat) => [stat, (kinAdjust[stat] ?? 0) + (!bg?.is2024 ? kin?.increases[stat] ?? 0 : 0) + (speciesDecisionAsi[stat] ?? 0)]));
  const classAsi = increasesFrom("class:");
  const total = (stat: Stat) => base[stat] + (backgroundAsi[stat] ?? 0) + (speciesAsi[stat] ?? 0) + (classAsi[stat] ?? 0) + misc[stat];
  const spent = pointsSpent(base);

  // A class skill the background or race now gives anyway (Insight chosen, then the Acolyte): the choice opens again.
  const fixedSkills = [...(bg?.skills.base ?? []), ...(kin?.skills.base ?? [])].join(",");
  useEffect(() => {
    const fixed = fixedSkills.split(",").filter(Boolean);
    const clash = Object.entries(choices).filter(([id, value]) => id.startsWith("class:") && /:skill:\d+$/.test(id) && fixed.includes(skillKey(value)));
    if (clash.length) setChoices((now) => Object.fromEntries(Object.entries(now).filter(([id]) => !clash.some(([taken]) => taken === id))));
  }, [fixedSkills]); // eslint-disable-line react-hooks/exhaustive-deps

  // The background's tables of traits, ideals, bonds and flaws (its supporting tables, named in the book).
  const detailTables = useMemo(() => {
    // Rolled by name on the host: a campaign table, or the book's own (a handbook shared with the players).
    const names = String(backgroundRecord?.data.supportingtables ?? "").split(",").map((item) => item.trim()).filter(Boolean);
    const find = (word: RegExp) => names.find((item) => word.test(item)) ?? null;
    return { personalitytraits: find(/personality/i), ideals: find(/ideal/i), bonds: find(/bond/i), flaws: find(/flaw/i) };
  }, [backgroundRecord]);
  const rollDetail = (key: keyof typeof detailTables) => {
    const tableRecord = detailTables[key];
    if (!tableRecord) return;
    setRollingDetail(key);
    session
      .content<{ result: string }>("table-roll", { action: "roll", name: tableRecord })
      .then((result) => setDetails((now) => ({ ...now, [key]: now[key] && key === "personalitytraits" ? `${now[key]}\n${result.result}` : result.result })))
      .catch((error) => setProblem(error instanceof Error ? error.message : "Could not roll that."))
      .finally(() => setRollingDetail(""));
  };

  // Skills, for the expertise choices and the summary: every proficiency the character will have.
  const skillsHave = [...new Set([...(bg?.skills.base ?? []), ...(kin?.skills.base ?? []), ...chosen("skill").map(skillKey)])];
  // A choice's options: what another choice of its kind took is gone (refreshOverallDecision); a feat by category.
  // (shared/dnd5e/wizard.mjs decisionOptions: a race's cantrip from a class's list, a language the race or background
  // already gives not offered again.)
  const optionsFor = (item: Decision): string[] =>
    decisionOptions(item, {
      decisions: allDecisions,
      choices,
      feats,
      subclasses,
      classRecord,
      spells: spellsAll,
      knownSpells: spells,
      fixedSkills: [...(bg?.skills.base ?? []), ...(kin?.skills.base ?? [])],
      haveSkills: skillsHave,
      knownLanguages: [...(kin?.languages.base ?? []), ...(bg?.languages.base ?? [])],
      takenFeats: bg?.feat ? [bg.feat] : [],
    }) as string[];
  const choose = (item: Decision, value: string) => {
    const next = { ...choices, [item.id]: value };
    // A parent's change closes its follow-on choices (handleASIOrFeatDecision, the ASI options).
    const parent = item.id.replace(/:asioption$/, "");
    for (const key of Object.keys(next)) {
      if (item.type === "asiorfeat" && key.startsWith(`${item.id}:`)) delete next[key];
      if (item.type === "asioption" && new RegExp(`^${parent.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}:asi:\\d+$`).test(key)) delete next[key];
    }
    setChoices(next);
  };
  const clearChoices = (prefix: string) => setChoices(Object.fromEntries(Object.entries(choices).filter(([key]) => !key.startsWith(prefix))));
  const decisionRow = (item: Decision) => {
    const options = optionsFor(item);
    const value = choices[item.id] ?? "";
    return (
      <label key={item.id} className={value ? "w5-decision" : "w5-decision open"}>
        {!value ? <span className="w5-alert">!</span> : null}
        <span>{item.label}</span>
        <select value={value} data-decision={item.id} aria-label={`${item.feature ?? ""} ${item.label}`.trim()} onChange={(event) => choose(item, event.target.value)}>
          <option value="" />
          {(value && !options.includes(value) ? [value, ...options] : options).map((option) => (
            <option key={option}>{option}</option>
          ))}
        </select>
      </label>
    );
  };
  const decisionsUnder = (page: "species" | "class" | "background", prefix: string) => decisions[page].filter((item) => item.id.startsWith(prefix)).map(decisionRow);
  const open = (page: "species" | "class" | "background", prefix: string) => decisions[page].some((item) => item.id.startsWith(prefix) && !choices[item.id]);

  // Spells (classspells_sub_spells.lua): the class's list up to its highest slot, learned and unlearned.
  const caster = CASTERS[skillKey(className) as keyof typeof CASTERS];
  const legacyClass = Boolean(klass && !klass.is2024);
  const casterMod = caster ? mod(total(caster.stat as Stat)) : null;
  const slots = caster ? (slotsFor(className, level, { legacy: legacyClass }) as Record<string, { max: number }>) : {};
  const maxSpellLevel = Math.max(0, ...Object.keys(slots).map((key) => Number(key.slice(1))));
  const counts = spellCounts(className, level, { legacy: legacyClass, abilityMod: casterMod }) as { cantrips: number; prepared: number; dailyPrepared?: number | null; kind?: string };
  const hasSpellcasting = Boolean(caster && (maxSpellLevel > 0 || counts.cantrips > 0));
  const available = hasSpellcasting ? (classSpells(spellsAll, className, maxSpellLevel, subclassName) as TableRecord[]) : [];

  // Equipment (manager_charwizard_equipment.lua): kits, or a Legacy class's rolled wealth.
  const classKits = klass?.kits ?? [];
  const backgroundKits = bg?.kits ?? [];
  const kitClass = classKits.find((kit) => kit.letter === kits.class) ?? null;
  const kitBackground = backgroundKits.find((kit) => kit.letter === kits.background) ?? null;
  const showRolled = Boolean(klass) && classKits.length === 0;
  // A Legacy class's kit (the ruleset's table) and a Legacy background's (read from its equipment sentence).
  const legacyClassKit = klass && classKits.length === 0 ? (legacyKit(classRecord, items) as LegacyKit | null) : null;
  const legacyBackgroundKit = bg && !bg.is2024 && backgroundKits.length === 0 ? (backgroundKit2014(backgroundRecord?.data.equipment, items) as LegacyKit | null) : null;
  const legacyClassItems = legacyClassKit ? (legacyKitItems(legacyClassKit, kitPicks.class, items) as { items: KitEntry[]; open: string[] }) : null;
  const legacyBackgroundItems = legacyBackgroundKit ? (legacyKitItems(legacyBackgroundKit, kitPicks.background, items) as { items: KitEntry[]; open: string[] }) : null;
  const processKits = classKits.length > 0 || rolled === 0;
  const wealthDice = wealthRoll(klass?.wealthRoll) as { dice: string; times: number } | null;
  const classGold = processKits ? kitClass?.wealth ?? 0 : 0;
  const backgroundGold = processKits ? (kitBackground?.wealth ?? 0) + (bg && !bg.kits.length ? bg.gold : 0) : 0;
  const totals = totalWealth({ custom, rolled: showRolled ? rolled : 0, classGold, backgroundGold, profileId: profile.id }) as Record<string, number>;
  const inventory: [string, number][] = [];
  const addTo = (itemName: string, count: number) => {
    const found = inventory.find(([existing]) => existing.toLowerCase() === itemName.toLowerCase());
    if (found) found[1] += count;
    else inventory.push([itemName, count]);
  };
  if (processKits) for (const item of [...(kitClass?.items ?? []), ...(kitBackground?.items ?? []), ...(legacyClassItems?.items ?? []), ...(legacyBackgroundItems?.items ?? [])]) addTo(String(item.name), item.count);
  for (const [itemName, count] of extra) addTo(itemName, count);
  // The items bought are paid for (FG gives them free): spent, what is left, and whether one more fits the purse.
  const gearSpent = gearCost(extra, items) as number;
  const left = (payFrom(totals, gearSpent, profile.id) as Record<string, number> | null) ?? totals;
  const affords = (item: TableRecord) => payFrom(totals, gearSpent + (gearCost([[item.name, 1]], [item]) as number), profile.id) !== null;
  const addable = useMemo(() => {
    const seen = new Map<string, TableRecord>();
    for (const item of items) {
      if (!addableItem(item)) continue;
      if (itemFilter.kind && itemKind(item) !== itemFilter.kind) continue;
      if (itemFilter.name && !item.name.toLowerCase().includes(itemFilter.name.toLowerCase())) continue;
      const key = item.name.trim().toLowerCase();
      const prev = seen.get(key);
      if (!prev || (!String(prev.data.cost ?? "").trim() && String(item.data.cost ?? "").trim())) seen.set(key, item);
    }
    return [...seen.values()];
  }, [items, itemFilter]);

  // The badges (updateAlerts) and the warnings Commit lists (and the sheet's notes keep).
  const pickedCantrips = spells.filter((spell) => !(Number(spellsAll.find((item) => item.name === spell)?.data.level) || 0)).length;
  const pickedLeveled = spells.filter((spell) => (Number(spellsAll.find((item) => item.name === spell)?.data.level) || 0) > 0).length;
  const spellWarnings: string[] = [];
  if (hasSpellcasting && available.length > 0) {
    if (counts.cantrips > 0 && pickedCantrips < counts.cantrips) {
      spellWarnings.push(`Select ${counts.cantrips - pickedCantrips} more Cantrip${counts.cantrips - pickedCantrips === 1 ? "" : "s"}`);
    }
    if (counts.prepared > 0 && pickedLeveled < counts.prepared) {
      spellWarnings.push(`Select ${counts.prepared - pickedLeveled} more Spell${counts.prepared - pickedLeveled === 1 ? "" : "s"}`);
    }
  }
  const alerts: Record<Tab, string[]> = {
    species: !kin ? ["Select Race"] : [...(ancestries.length && !ancestryRecord ? ["Select Ancestry"] : []), ...decisions.species.filter((item) => !choices[item.id]).map((item) => item.label)],
    class: !klass ? ["Select Class"] : [...decisions.class.filter((item) => !choices[item.id]).map((item) => `Select ${item.feature ?? "Proficiencies"} Choice`), ...spellWarnings],
    abilities: !method ? ["Select Ability Scores"] : method === "Point Buy" && spent !== POINT_BUY_MAX ? ["Select Ability Scores - Not all points used"] : method === "Dice Roll" && STATS.every((stat) => !base[stat]) ? ["Select Ability Scores"] : [],
    background: !bg
      ? ["Select Background"]
      : [
          ...decisions.background.filter((item) => !choices[item.id]).map((item) => item.label),
          ...(kin && kin.is2024 && !bg.is2024 ? ["You chose a 2024 Race and a Legacy Background: adjust the MISC ability scores by increasing one score by 2 and a different one by 1, or three scores by 1; and if the background doesn't include a feat, choose an Origin feat."] : []),
          ...(kin && !kin.is2024 && bg.is2024 && !speciesRecord?.data.classes ? ["You chose a Legacy Race and a 2024 Background: the ASI for the Race will be ignored."] : []),
        ],
    // FG's equipment badge shows without a warning line.
    equipment: [],
    commit: [],
  };
  const equipmentAlert = processKits && ((classKits.length > 0 && !kitClass) || (backgroundKits.length > 0 && !kitBackground) || Boolean(legacyClassItems?.open.length) || Boolean(legacyBackgroundItems?.open.length));
  const warnings = [...alerts.species, ...alerts.class, ...alerts.abilities, ...alerts.background];
  const badge = (page: Tab) => (page === "commit" ? false : page === "equipment" ? equipmentAlert : alerts[page].length > 0);

  const pickSpecies = (record: TableRecord | null) => {
    setSpeciesName(record?.name ?? "");
    setAncestryName("");
    const nextKin = speciesInfo(record, null) as Species | null;
    const granted = new Set((nextKin?.skills.base ?? []).map(skillKey));
    const cleared: string[] = [];
    let targetTab: Tab = "class";
    const nextChoices: Record<string, string> = {};
    for (const [key, val] of Object.entries(choices)) {
      if (key.startsWith("species:")) continue;
      const dec = allDecisions.find((item) => item.id === key);
      if (dec?.type === "skill" && val && granted.has(skillKey(val))) {
        cleared.push(SKILLS[skillKey(val) as keyof typeof SKILLS]?.[0] ?? val);
        if (key.startsWith("background:")) targetTab = "background";
        else if (key.startsWith("class:")) targetTab = "class";
        continue;
      }
      nextChoices[key] = val;
    }
    setChoices(nextChoices);
    if (cleared.length && record) setSkillConflict({ source: record.name, skills: [...new Set(cleared)], targetTab });
    else if (skillConflict?.source === speciesName) setSkillConflict(null);
  };
  const pickClass = (record: TableRecord | null) => {
    setClassName(record?.name ?? "");
    setLevel(1);
    clearChoices("class:");
    setSpells([]);
    setKits({ ...kits, class: undefined });
    setRolled(0);
    if (skillConflict?.targetTab === "class") setSkillConflict(null);
  };
  const pickBackground = (record: TableRecord | null) => {
    setBackgroundName(record?.name ?? "");
    const nextBg = backgroundInfo(record, items) as Background | null;
    const granted = new Set((nextBg?.skills.base ?? []).map(skillKey));
    const cleared: string[] = [];
    let targetTab: Tab = "class";
    const nextChoices: Record<string, string> = {};
    for (const [key, val] of Object.entries(choices)) {
      if (key.startsWith("background:")) continue;
      const dec = allDecisions.find((item) => item.id === key);
      if (dec?.type === "skill" && val && granted.has(skillKey(val))) {
        cleared.push(SKILLS[skillKey(val) as keyof typeof SKILLS]?.[0] ?? val);
        if (key.startsWith("species:")) targetTab = "species";
        else if (key.startsWith("class:")) targetTab = "class";
        continue;
      }
      nextChoices[key] = val;
    }
    setChoices(nextChoices);
    setKits({ ...kits, background: undefined });
    if (cleared.length && record) setSkillConflict({ source: record.name, skills: [...new Set(cleared)], targetTab });
    else if (skillConflict?.source === backgroundName) setSkillConflict(null);
  };
  useEffect(() => {
    if (!skillConflict) return;
    const stillOpen = decisions[skillConflict.targetTab as "species" | "class" | "background"]?.some((item) => item.type === "skill" && !choices[item.id]);
    if (!stillOpen) setSkillConflict(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [choices, decisions]);
  const wizard5eOpts = session.options.wizard5e ?? { methods: [...METHODS], rollLock: false };
  const allowedMethods = useMemo(() => {
    const picked = METHODS.filter((m: string) => wizard5eOpts.methods.includes(m));
    return picked.length ? picked : [METHODS[0]];
  }, [wizard5eOpts.methods]);
  const [rolledAbilities, setRolledAbilities] = useState(false);
  const changeMethod = (value: string) => {
    if (wizard5eOpts.rollLock && rolledAbilities) return;
    setMethod(value);
    setDragging(null);
    setPicked(null);
    // setGenMethod: the array in order, 8s for point buy, 0s to roll, 10s for manual.
    setBase(Object.fromEntries(STATS.map((stat, index) => [stat, value === "Standard Array" ? profile.standardArray[index] : value === "Point Buy" ? 8 : value === "Dice Roll" ? 0 : 10])) as Record<Stat, number>);
  };
  useEffect(() => {
    if (method && !allowedMethods.includes(method)) changeMethod("");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [allowedMethods]);
  // performGenRoll: 4d6 drop the lowest for each ability, rolled by the host into chat.
  // Keep every score empty until ALL 3D dice have naturally come to a full stop.
  const rollAbilities = async () => {
    if (wizard5eOpts.rollLock && rolledAbilities) return;
    setRolling(true);
    setBase(Object.fromEntries(STATS.map((stat) => [stat, 0])) as Record<Stat, number>);
    try {
      const rolls = await Promise.all(STATS.map((stat) => rollOnHost(GEN_ROLL, `[ABILITY SCORE GENERATION] ${titled(stat)}`)));
      const next = Object.fromEntries(STATS.map((stat, index) => [stat, rolls[index].total])) as Record<Stat, number>;
      setBase(next);
      setRolledAbilities(true);
    } finally {
      setRolling(false);
    }
  };
  // handleWealthRoll: the class's starting wealth (a Legacy class), rolled by the host.
  const rollWealth = async () => {
    if (!wealthDice) return;
    setRolling(true);
    try {
      const roll = await rollOnHost(wealthDice.dice, `[STARTING WEALTH GENERATION] ${klass?.wealthRoll}`);
      setRolled(roll.total * wealthDice.times);
    } finally {
      setRolling(false);
    }
  };

  const finish = async () => {
    setBusy(true);
    setProblem("");
    try {
      const increases = Object.fromEntries(STATS.map((stat) => [stat, (backgroundAsi[stat] ?? 0) + (speciesDecisionAsi[stat] ?? 0) + (classAsi[stat] ?? 0) + misc[stat]]));
      const pick = (type: string, page: string) => chosen(type, page);
      const spec = {
        name: name.trim() || "Adventurer",
        species: speciesName,
        ...(ancestryName ? { ancestry: ancestryName } : {}),
        ...(choices["species:size"] ? { size: choices["species:size"] } : {}),
        class: className,
        ...(subclassName ? { subclass: subclassName } : {}),
        background: backgroundName,
        level,
        scores: Object.fromEntries(STATS.map((stat) => [stat, method ? base[stat] : 10])),
        increases,
        skills: pick("skill", "class"),
        speciesSkills: pick("skill", "species"),
        backgroundSkills: pick("skill", "background"),
        expertise: pick("expertise", "class"),
        languages: [...pick("language", "species"), ...pick("language", "background")],
        tools: [...pick("toolprof", "species"), ...pick("toolprof", "background")],
        feats: chosen("feat"),
        kits: processKits ? { ...(kits.class ? { class: kits.class } : {}), ...(kits.background ? { background: kits.background } : {}) } : {},
        ...(processKits && (legacyClassKit || legacyBackgroundKit) ? { kitPicks } : {}),
        gear: extra,
        payGear: true,
        coins: custom,
        ...(showRolled && rolled > 0 ? { wealth: rolled } : {}),
        spells: [...spells, ...chosen("cantrip").filter((spell) => !spells.includes(spell))],
        warnings,
        details,
        ...art,
      };
      const id = await session.buildCharacter(spec);
      onDone(id);
    } catch (error) {
      setProblem(error instanceof Error ? error.message : String(error));
    } finally {
      setBusy(false);
    }
  };


  const next = TABS[Math.min(TABS.length - 1, TABS.indexOf(tab) + 1)];
  const pageArt = (artName: string) => ({ ["--ccw-art" as string]: `url(${new URL(`${ART_BASE}/${artName}.webp`, document.baseURI).href})` });

  return {
    shell: {
      session, onDone, profile, words, classes, tab, setTab, skillConflict, setSkillConflict, name, setName,
      art, setArt, pregens, pregen, setPregen, chosenPregen, busy, setBusy, problem, setProblem,
      instructions, setInstructions, alerts, badge, next, pageArt,
    },
    species: {
      words, speciesList, setAncestryName, choices, speciesRecord, ancestries, ancestryRecord, kin,
      kinAdjust, decisions, speciesAsi, decisionsUnder, open, pickSpecies,
    },
    class: {
      profile, classes, spellsAll, skillConflict, speciesName, className, level, setLevel, spells, setSpells,
      spellFilter, setSpellFilter, classRecord, subclassName, klass, allowedClasses, decisions,
      decisionsUnder, open, caster, legacyClass, casterMod, slots, maxSpellLevel, counts, hasSpellcasting,
      available, pickClass,
    },
    abilities: {
      words, method, base, setBase, dragging, setDragging, picked, setPicked, misc, setMisc, rolling, bg,
      backgroundAsi, speciesAsi, classAsi, total, spent, wizard5eOpts, allowedMethods, rolledAbilities,
      changeMethod, rollAbilities,
    },
    background: {
      backgrounds, backgroundRecord, kin, bg, decisions, decisionsUnder, open, pickBackground,
    },
    equipment: {
      coins, main, setTab, rolling, kits, setKits, kitPicks, setKitPicks, rolled, setRolled, custom,
      setCustom, extra, setExtra, itemFilter, setItemFilter, bg, klass, classKits, backgroundKits, kitClass,
      kitBackground, showRolled, legacyClassKit, legacyBackgroundKit, processKits, wealthDice, classGold,
      backgroundGold, totals, inventory, gearSpent, left, affords, addable, rollWealth,
    },
    commit: {
      session, words, coins, main, speciesName, className, level, choices, name, setName, art, setArt, busy,
      problem, details, setDetails, rollingDetail, ancestryRecord, kin, bg, subclassName, klass, chosen,
      total, detailTables, rollDetail, skillsHave, totals, inventory, gearSpent, left, equipmentAlert,
      warnings, finish,
    },
  };
}

export type Wizard5eState = ReturnType<typeof useWizard5e>;
