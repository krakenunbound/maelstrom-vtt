import { useMemo, useState } from "react";
import type { Session, TableRecord } from "../session/useSession";
import { useHostRolls } from "./hostRolls";
import { ArtChoice } from "./ArtPicker";
import { BINARY_GENDERS, randomGender, randomizeBio } from "./bioRandom";
import { RailFrame, WizardPlate as Plate } from "../core/wizard/RailFrame";
import {
  classifyPfrpgClass,
  computePfrpgBuild,
  parseClass,
  parseCostGp,
  parseRace,
  PF1_ABILITIES,
  PF1_ALIGNMENTS,
  PF1_SKILLS,
  PF1_STANDARD_ARRAY,
  PF1_WEALTH_BY_LEVEL,
  pointBuySpent,
  spellMatchesClass,
} from "../../shared/pfrpg/rules.mjs";

type Page = "abilities" | "race" | "class" | "skills" | "feats" | "spells" | "equipment" | "commit";
type AbilityMethod = "pb20" | "pb15" | "pb25" | "roll" | "array" | "manual";

const PAGES: Page[] = ["abilities", "race", "class", "skills", "feats", "spells", "equipment", "commit"];
const PAGE_LABEL: Record<Page, string> = {
  abilities: "Abilities & Level",
  race: "Race",
  class: "Class",
  skills: "Skills",
  feats: "Feats",
  spells: "Spells",
  equipment: "Equipment",
  commit: "Details & Finish",
};

const signed = (n: number) => (n >= 0 ? `+${n}` : `${n}`);
const dedupeByName = (list: TableRecord[]) => {
  const seen = new Map<string, TableRecord>();
  for (const r of list) {
    const key = r.name.trim().toLowerCase();
    if (!seen.has(key)) seen.set(key, r);
  }
  return [...seen.values()].sort((a, b) => a.name.localeCompare(b.name));
};

export function WizardPfrpg({ session, onDone }: { session: Session; onDone: (id: string | null) => void }) {
  const roller = useHostRolls(session, (label) => `[PFRPG CHARGEN] ${label}`);

  // Pull all PF1e options dynamically from active books!
  const lib = useMemo(() => {
    const all = Object.values(session.records);
    return {
      races: dedupeByName(all.filter((r) => r.type === "race")),
      classes: dedupeByName(all.filter((r) => r.type === "class")),
      feats: dedupeByName(all.filter((r) => r.type === "feat")),
      spells: dedupeByName(all.filter((r) => r.type === "spell" || r.type === "spelldesc")),
      items: dedupeByName(all.filter((r) => r.type === "item" && parseCostGp(r.data?.cost) !== null)),
    };
  }, [session.records]);

  const [page, setPage] = useState<Page>("abilities");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");
  const [level, setLevel] = useState(1);
  const [method, setMethod] = useState<AbilityMethod>("pb20");
  const [abilities, setAbilities] = useState<Record<string, number>>({ str: 14, dex: 12, con: 14, int: 10, wis: 12, cha: 10 });
  const [levelIncreases, setLevelIncreases] = useState<Record<string, number>>({ str: 0, dex: 0, con: 0, int: 0, wis: 0, cha: 0 });
  const [favoredBonus, setFavoredBonus] = useState<"hp" | "skill">("hp");

  const defaultRace = useMemo(() => lib.races.find((r) => /^human$/i.test(r.name))?.name ?? lib.races[0]?.name ?? "Human", [lib.races]);
  const defaultClass = useMemo(() => lib.classes.find((c) => /^fighter$/i.test(c.name))?.name ?? lib.classes[0]?.name ?? "Fighter", [lib.classes]);

  const [raceName, setRaceName] = useState(defaultRace);
  const [racialBonusAbility, setRacialBonusAbility] = useState("str");
  const [raceSearch, setRaceSearch] = useState("");

  const [className, setClassName] = useState(defaultClass);
  const [classFilter, setClassFilter] = useState<"playable" | "archetype" | "prestige" | "all">("playable");
  const [classSearch, setClassSearch] = useState("");

  const [skills, setSkills] = useState<Record<string, number>>({});
  const [selectedFeats, setSelectedFeats] = useState<string[]>([]);
  const [featSearch, setFeatSearch] = useState("");

  const [selectedSpells, setSelectedSpells] = useState<string[]>([]);
  const [spellSearch, setSpellSearch] = useState("");
  const [spellLvlFilter, setSpellLvlFilter] = useState<number | "all">("all");

  const [goldOverride, setGoldOverride] = useState<number | null>(null);
  const [cart, setCart] = useState<Record<string, number>>({});
  const [itemSearch, setItemSearch] = useState("");
  const [itemTypeFilter, setItemTypeFilter] = useState<"all" | "Weapon" | "Armor" | "Gear">("all");

  const [charName, setCharName] = useState("");
  const [alignment, setAlignment] = useState("Neutral Good");
  const [gender, setGender] = useState("Female");
  const [notes, setNotes] = useState("");
  const [art, setArt] = useState<{ portrait?: string; token?: string }>({});

  const raceRec = useMemo(() => lib.races.find((r) => r.name.toLowerCase() === raceName.toLowerCase()) ?? null, [lib.races, raceName]);
  const classRec = useMemo(() => lib.classes.find((c) => c.name.toLowerCase() === className.toLowerCase()) ?? null, [lib.classes, className]);

  const calc = useMemo(
    () =>
      computePfrpgBuild(
        { level, race: raceName, className, abilities, levelIncreases, racialBonusAbility, favoredBonus },
        raceRec,
        classRec,
      ),
    [level, raceName, className, abilities, levelIncreases, racialBonusAbility, favoredBonus, raceRec, classRec],
  );

  const pbBudget = method === "pb15" ? 15 : method === "pb25" ? 25 : 20;
  const pbUsed = pointBuySpent(abilities);
  const incBudget = Math.floor(level / 4);
  const incUsed = Object.values(levelIncreases).reduce((a, b) => a + b, 0);

  const ranksSpent = Object.values(skills).reduce((a, b) => a + Math.min(level, Math.max(0, b)), 0);
  const startGold = goldOverride ?? calc.defaultGold;
  const cartEntries = Object.entries(cart).filter(([, n]) => n > 0);
  const goldSpent = useMemo(() => {
    let total = 0;
    for (const [name, qty] of cartEntries) {
      const it = lib.items.find((i) => i.name === name);
      total += (parseCostGp(it?.data?.cost) ?? 0) * qty;
    }
    return Math.round(total * 100) / 100;
  }, [cartEntries, lib.items]);
  const goldLeft = Math.round((startGold - goldSpent) * 100) / 100;

  // Filtered lists
  const visibleRaces = useMemo(() => {
    const q = raceSearch.trim().toLowerCase();
    return q ? lib.races.filter((r) => r.name.toLowerCase().includes(q)) : lib.races;
  }, [lib.races, raceSearch]);

  const visibleClasses = useMemo(() => {
    const q = classSearch.trim().toLowerCase();
    return lib.classes.filter((c) => {
      const t = classifyPfrpgClass(c);
      if (classFilter !== "all" && t !== classFilter) return false;
      if (q && !c.name.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [lib.classes, classFilter, classSearch]);

  const visibleFeats = useMemo(() => {
    const q = featSearch.trim().toLowerCase();
    return (q ? lib.feats.filter((f) => f.name.toLowerCase().includes(q) || String(f.data?.type ?? "").toLowerCase().includes(q)) : lib.feats).slice(0, 120);
  }, [lib.feats, featSearch]);

  const classSpells = useMemo(() => {
    if (calc.maxSpellLevel <= 0) return [];
    const out: { rec: TableRecord; spellLevel: number }[] = [];
    for (const s of lib.spells) {
      const lvl = spellMatchesClass(s, calc.cls.name, calc.maxSpellLevel);
      if (lvl !== null) out.push({ rec: s, spellLevel: lvl });
    }
    return out.sort((a, b) => a.spellLevel - b.spellLevel || a.rec.name.localeCompare(b.rec.name));
  }, [lib.spells, calc.cls.name, calc.maxSpellLevel]);

  const visibleSpells = useMemo(() => {
    const q = spellSearch.trim().toLowerCase();
    return classSpells
      .filter((s) => (spellLvlFilter === "all" || s.spellLevel === spellLvlFilter) && (!q || s.rec.name.toLowerCase().includes(q)))
      .slice(0, 140);
  }, [classSpells, spellLvlFilter, spellSearch]);

  const visibleItems = useMemo(() => {
    const q = itemSearch.trim().toLowerCase();
    return lib.items
      .filter((it) => {
        const tp = String(it.data?.type ?? "");
        if (itemTypeFilter === "Weapon" && !/weapon/i.test(tp)) return false;
        if (itemTypeFilter === "Armor" && !/armor/i.test(tp)) return false;
        if (itemTypeFilter === "Gear" && /weapon|armor/i.test(tp)) return false;
        if (q && !it.name.toLowerCase().includes(q)) return false;
        return true;
      })
      .slice(0, 140);
  }, [lib.items, itemTypeFilter, itemSearch]);

  const rollAbilities = async () => {
    setBusy(true);
    setProblem("");
    try {
      const rolled: Record<string, number> = {};
      for (const { key, label } of PF1_ABILITIES) {
        const res = await roller("4d6kh3", `${label} (4d6 drop lowest)`);
        rolled[key] = res.total;
      }
      setMethod("roll");
      setAbilities(rolled);
    } catch (e) {
      setProblem(e instanceof Error ? e.message : "Could not roll ability scores.");
    } finally {
      setBusy(false);
    }
  };

  const applyStandardArray = () => {
    setMethod("array");
    setAbilities({
      str: PF1_STANDARD_ARRAY[0],
      dex: PF1_STANDARD_ARRAY[1],
      con: PF1_STANDARD_ARRAY[2],
      int: PF1_STANDARD_ARRAY[3],
      wis: PF1_STANDARD_ARRAY[4],
      cha: PF1_STANDARD_ARRAY[5],
    });
  };

  const autoFillSkills = () => {
    const next: Record<string, number> = {};
    let rem = calc.totalSkillBudget;
    const priority = PF1_SKILLS.filter((s) => calc.cls.classSkills.has(s.key));
    for (const sk of priority) {
      if (rem <= 0) break;
      const take = Math.min(level, rem);
      next[sk.key] = take;
      rem -= take;
    }
    if (rem > 0 && !next.perception) {
      next.perception = Math.min(level, rem);
    }
    setSkills(next);
  };

  const rollStartingGold = async () => {
    const raw = calc.cls.startingWealth;
    const m = /(\d+)d(\d+)\s*[x*]\s*(\d+)/i.exec(raw);
    if (!m) {
      setGoldOverride(calc.defaultGold);
      return;
    }
    setBusy(true);
    try {
      const res = await roller(`${m[1]}d${m[2]}`, `${calc.cls.name} starting wealth (${raw})`);
      setGoldOverride(res.total * Number(m[3]));
    } catch (e) {
      setProblem(e instanceof Error ? e.message : "Could not roll starting wealth.");
    } finally {
      setBusy(false);
    }
  };

  const randomizeIdentity = () => {
    const g = randomGender();
    const bio = randomizeBio({ gender: g, race: raceName });
    setGender(g);
    if (!charName.trim()) setCharName(bio.name);
    if (bio.alignment) setAlignment(bio.alignment);
    const bioBits = [bio.appearance, bio.deity ? `Deity: ${bio.deity}` : ""].filter(Boolean).join(" · ");
    setNotes(bioBits || `Level ${level} ${raceName} ${className}`);
  };

  const finish = async () => {
    setBusy(true);
    setProblem("");
    try {
      const trimmedName = charName.trim() || `${raceName} ${className}`;
      const id = await session.buildCharacter({
        name: trimmedName,
        race: raceName,
        className,
        level,
        alignment,
        gender,
        abilities,
        levelIncreases,
        racialBonusAbility,
        favoredBonus,
        skills,
        feats: selectedFeats,
        spells: selectedSpells,
        buy: cartEntries,
        gold: startGold,
        notes,
        ...(art.portrait ? { portrait: art.portrait } : {}),
        ...(art.token ? { token: art.token } : {}),
      });
      onDone(id);
    } catch (e) {
      setProblem(e instanceof Error ? e.message : "Could not create Pathfinder character.");
    } finally {
      setBusy(false);
    }
  };

  const idx = PAGES.indexOf(page);
  const canCommit = !busy && Boolean(raceName) && Boolean(className) && goldLeft >= 0;

  return (
    <RailFrame
      className="ccw wizard-pfrpg"
      attrs={{ "data-wizard": "pfrpg", "data-page": page }}
      aria="Pathfinder 1E Character Creation Wizard"
      heading={`Pathfinder 1E Character Wizard · Lv ${level} ${raceName} ${className}`}
      onCancel={() => onDone(null)}
      next={
        idx < PAGES.length - 1
          ? { label: `Next: ${PAGE_LABEL[PAGES[idx + 1]]}`, title: `Continue to ${PAGE_LABEL[PAGES[idx + 1]]}`, disabled: false, onClick: () => setPage(PAGES[idx + 1]) }
          : { label: busy ? "Creating…" : "Create Character", onClick: () => void finish(), disabled: !canCommit, title: canCommit ? "Create character" : "Check gold budget and selections" }
      }
      tabs={PAGES.map((p) => ({
        id: p,
        label: PAGE_LABEL[p],
        badge:
          p === "abilities"
            ? { done: method.startsWith("pb") ? pbUsed <= pbBudget : true, todo: "!" }
            : p === "race"
              ? { done: Boolean(raceName), todo: "!" }
              : p === "class"
                ? { done: Boolean(className), todo: "!" }
                : p === "feats"
                  ? { done: selectedFeats.length >= calc.totalFeats, todo: `${selectedFeats.length}/${calc.totalFeats}` }
                  : p === "spells" && calc.maxSpellLevel > 0
                    ? { done: selectedSpells.length > 0, todo: `${selectedSpells.length}` }
                    : undefined,
      }))}
      page={page}
      onPage={(id) => setPage(id as Page)}
      note={problem || undefined}
      onNote={problem ? () => setProblem("") : undefined}
    >
      <div className="ccw-page pfrpg-wiz-body">
        {page === "abilities" ? (
          <section className="pfrpg-wiz-section">
            <Plate>Starting Level &amp; Ability Scores</Plate>
            <div className="cc-inline pfrpg-wiz-row">
              <label>
                Starting Level{" "}
                <select
                  aria-label="Starting Level"
                  data-pfrpg-level=""
                  value={level}
                  onChange={(e) => {
                    const nextLvl = Number(e.target.value);
                    setLevel(nextLvl);
                    setGoldOverride(null);
                    setLevelIncreases({ str: 0, dex: 0, con: 0, int: 0, wis: 0, cha: 0 });
                  }}
                >
                  {Array.from({ length: 20 }, (_, i) => i + 1).map((n) => (
                    <option key={n} value={n}>
                      Level {n} (WBL {PF1_WEALTH_BY_LEVEL[n as keyof typeof PF1_WEALTH_BY_LEVEL].toLocaleString()} gp)
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Method{" "}
                <select aria-label="Ability Method" value={method} onChange={(e) => setMethod(e.target.value as AbilityMethod)}>
                  <option value="pb20">High Fantasy Point Buy (20 pts)</option>
                  <option value="pb15">Standard Fantasy Point Buy (15 pts)</option>
                  <option value="pb25">Epic Fantasy Point Buy (25 pts)</option>
                  <option value="array">Standard Array (15/14/13/12/10/8)</option>
                  <option value="roll">Rolled (4d6 drop lowest)</option>
                  <option value="manual">Manual Entry</option>
                </select>
              </label>
              <button type="button" data-action="pfrpg-roll-stats" disabled={busy} onClick={() => void rollAbilities()}>
                Roll 4d6kh3
              </button>
              <button type="button" className="ghost" onClick={applyStandardArray}>
                Standard Array
              </button>
            </div>

            <div className="cc-inline pfrpg-wiz-row">
              <span>
                Favored Class Bonus:{" "}
                <label>
                  <input type="radio" checked={favoredBonus === "hp"} onChange={() => setFavoredBonus("hp")} /> +{level} HP
                </label>{" "}
                <label>
                  <input type="radio" checked={favoredBonus === "skill"} onChange={() => setFavoredBonus("skill")} /> +{level} Skill Ranks
                </label>
              </span>
              {method.startsWith("pb") ? (
                <strong className={pbUsed > pbBudget ? "pfrpg-warn" : "pfrpg-ok"}>
                  Point Buy: {pbUsed} / {pbBudget} pts
                </strong>
              ) : null}
              {incBudget > 0 ? (
                <strong className={incUsed > incBudget ? "pfrpg-warn" : "pfrpg-ok"}>
                  Level Ability Increases (Lv 4/8/12/16/20): {incUsed} / {incBudget}
                </strong>
              ) : null}
            </div>

            <div className="pfrpg-ability-grid">
              {PF1_ABILITIES.map(({ key, label, short }) => {
                const base = abilities[key] ?? 10;
                const final = calc.finalAbilities[key];
                const racialDiff = final.score - base - (levelIncreases[key] ?? 0);
                return (
                  <div key={key} className="pfrpg-ability-card" data-ability={key}>
                    <strong>
                      {short} <small>{label}</small>
                    </strong>
                    <div className="pfrpg-stepper">
                      <button
                        type="button"
                        onClick={() => setAbilities((a) => ({ ...a, [key]: Math.max(method.startsWith("pb") ? 7 : 3, (a[key] ?? 10) - 1) }))}
                      >
                        −
                      </button>
                      <input
                        type="number"
                        aria-label={`${label} base score`}
                        value={base}
                        min={3}
                        max={20}
                        onChange={(e) => setAbilities((a) => ({ ...a, [key]: Math.max(3, Math.min(20, Number(e.target.value) || 10)) }))}
                      />
                      <button
                        type="button"
                        onClick={() => setAbilities((a) => ({ ...a, [key]: Math.min(method.startsWith("pb") ? 18 : 20, (a[key] ?? 10) + 1) }))}
                      >
                        +
                      </button>
                    </div>
                    <div className="pfrpg-ability-meta">
                      {racialDiff !== 0 ? <span>Race {signed(racialDiff)}</span> : null}
                      {incBudget > 0 ? (
                        <span className="pfrpg-inc-ctrl">
                          Lv+{levelIncreases[key] ?? 0}{" "}
                          <button
                            type="button"
                            className="ghost"
                            disabled={(levelIncreases[key] ?? 0) <= 0}
                            onClick={() => setLevelIncreases((inc) => ({ ...inc, [key]: Math.max(0, (inc[key] ?? 0) - 1) }))}
                          >
                            −
                          </button>
                          <button
                            type="button"
                            className="ghost"
                            disabled={incUsed >= incBudget}
                            onClick={() => setLevelIncreases((inc) => ({ ...inc, [key]: (inc[key] ?? 0) + 1 }))}
                          >
                            +
                          </button>
                        </span>
                      ) : null}
                    </div>
                    <div className="pfrpg-ability-final">
                      Final <b>{final.score}</b> ({signed(final.bonus)})
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        ) : null}

        {page === "race" ? (
          <section className="pfrpg-wiz-section">
            <Plate>Choose Race ({lib.races.length} available from active books)</Plate>
            <div className="cc-inline pfrpg-wiz-row">
              <input placeholder="Filter races (Dwarf, Elf, Tiefling, Aasimar…)" value={raceSearch} onChange={(e) => setRaceSearch(e.target.value)} />
              {calc.race.flexibleBonus > 0 ? (
                <label>
                  Racial +{calc.race.flexibleBonus} Bonus:{" "}
                  <select aria-label="Racial ability bonus" value={racialBonusAbility} onChange={(e) => setRacialBonusAbility(e.target.value)}>
                    {PF1_ABILITIES.map((a) => (
                      <option key={a.key} value={a.key}>
                        {a.label} ({a.short})
                      </option>
                    ))}
                  </select>
                </label>
              ) : null}
            </div>
            <div className="pfrpg-split">
              <div className="pfrpg-pick-list" role="listbox" aria-label="Races">
                {visibleRaces.map((r) => {
                  const info = parseRace(r);
                  const modStr = info.flexibleBonus
                    ? `+${info.flexibleBonus} Any`
                    : Object.entries(info.mods)
                        .filter(([, v]) => v !== 0)
                        .map(([k, v]) => `${signed(v)} ${k.toUpperCase()}`)
                        .join(", ") || "Balanced";
                  return (
                    <button
                      key={r.id}
                      type="button"
                      className={r.name.toLowerCase() === raceName.toLowerCase() ? "pfrpg-pick on" : "pfrpg-pick"}
                      data-race-option={r.name}
                      onClick={() => setRaceName(r.name)}
                    >
                      <b>{r.name}</b>
                      <small>
                        {modStr} · {info.size} · {info.speed}
                      </small>
                    </button>
                  );
                })}
              </div>
              <div className="pfrpg-detail-card">
                <h3>{calc.race.name}</h3>
                <p>
                  <b>Size:</b> {calc.race.size} ({signed(calc.race.sizeMod)} AC/Atk) · <b>Speed:</b> {calc.race.speed}
                  {calc.race.bonusFeat ? " · +1 Bonus Feat" : ""}
                  {calc.race.bonusSkillPerLevel ? " · +1 Skill Rank/Level" : ""}
                </p>
                {calc.race.summary ? <p>{calc.race.summary}</p> : null}
                <ul>
                  {calc.race.traits.slice(0, 8).map((t, i) => (
                    <li key={i}>
                      <b>{t.name}:</b> {t.text.slice(0, 180)}
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          </section>
        ) : null}

        {page === "class" ? (
          <section className="pfrpg-wiz-section">
            <Plate>
              Choose Class ({visibleClasses.length} shown · {lib.classes.length} total from active books)
            </Plate>
            <div className="cc-inline pfrpg-wiz-row">
              <input placeholder="Filter classes (Fighter, Wizard, Cleric, Alchemist, Slayer…)" value={classSearch} onChange={(e) => setClassSearch(e.target.value)} />
              <select aria-label="Class filter" value={classFilter} onChange={(e) => setClassFilter(e.target.value as "playable" | "archetype" | "prestige" | "all")}>
                <option value="playable">Core, Base, Hybrid &amp; Unchained Classes</option>
                <option value="archetype">Archetypes</option>
                <option value="prestige">Prestige Classes</option>
                <option value="all">All (incl. Companions &amp; NPC)</option>
              </select>
            </div>
            <div className="pfrpg-split">
              <div className="pfrpg-pick-list" role="listbox" aria-label="Classes">
                {visibleClasses.map((c) => {
                  const info = parseClass(c);
                  return (
                    <button
                      key={c.id}
                      type="button"
                      className={c.name.toLowerCase() === className.toLowerCase() ? "pfrpg-pick on" : "pfrpg-pick"}
                      data-class-option={c.name}
                      onClick={() => {
                        setClassName(c.name);
                        setSelectedSpells([]);
                        setGoldOverride(null);
                      }}
                    >
                      <b>{c.name}</b>
                      <small>
                        d{info.hitDie} · BAB {info.babRate} · {info.skillRanks}+Int skills
                      </small>
                    </button>
                  );
                })}
              </div>
              <div className="pfrpg-detail-card">
                <h3>
                  {calc.cls.name} (Level {level})
                </h3>
                <div className="pfrpg-stat-strip">
                  <span>
                    <b>HP:</b> {calc.hpTotal} (d{calc.cls.hitDie})
                  </span>
                  <span>
                    <b>BAB:</b> {signed(calc.bab)}
                  </span>
                  <span>
                    <b>Fort:</b> {signed(calc.saves.fort.total)}
                  </span>
                  <span>
                    <b>Ref:</b> {signed(calc.saves.ref.total)}
                  </span>
                  <span>
                    <b>Will:</b> {signed(calc.saves.will.total)}
                  </span>
                  <span>
                    <b>CMB / CMD:</b> {signed(calc.cmb)} / {calc.cmd}
                  </span>
                </div>
                {calc.cls.summary ? <p>{calc.cls.summary}</p> : null}
                <h4>Unlocked Features (Lv 1–{level})</h4>
                <ul>
                  {calc.cls
                    .featuresUpTo(level)
                    .slice(0, 12)
                    .map((f, i) => (
                      <li key={i}>
                        <b>
                          {f.name} (Lv {f.level}):
                        </b>{" "}
                        {f.text}
                      </li>
                    ))}
                </ul>
              </div>
            </div>
          </section>
        ) : null}

        {page === "skills" ? (
          <section className="pfrpg-wiz-section">
            <Plate
              action={
                <button type="button" onClick={autoFillSkills}>
                  Auto-Fill Class Skills
                </button>
              }
            >
              Skills · {ranksSpent} / {calc.totalSkillBudget} Ranks Spent (Max {level} per skill)
            </Plate>
            <div className="pfrpg-skill-grid">
              {PF1_SKILLS.map((sk) => {
                const isClass = calc.cls.classSkills.has(sk.key);
                const ranks = Math.min(level, Math.max(0, skills[sk.key] ?? 0));
                const mod = calc.finalAbilities[sk.stat].bonus;
                const total = ranks + mod + (ranks > 0 && isClass ? 3 : 0);
                return (
                  <div key={sk.key} className={isClass ? "pfrpg-skill-row class-skill" : "pfrpg-skill-row"}>
                    <span className="pfrpg-skill-name">
                      {isClass ? <b title="Class skill (+3 bonus once trained)">★ </b> : null}
                      {sk.name} <small>({sk.stat.toUpperCase()})</small>
                    </span>
                    <div className="pfrpg-stepper">
                      <button type="button" disabled={ranks <= 0} onClick={() => setSkills((s) => ({ ...s, [sk.key]: Math.max(0, ranks - 1) }))}>
                        −
                      </button>
                      <span>{ranks}</span>
                      <button
                        type="button"
                        disabled={ranks >= level || ranksSpent >= calc.totalSkillBudget}
                        onClick={() => setSkills((s) => ({ ...s, [sk.key]: Math.min(level, ranks + 1) }))}
                      >
                        +
                      </button>
                    </div>
                    <strong className="pfrpg-skill-total">{signed(total)}</strong>
                  </div>
                );
              })}
            </div>
          </section>
        ) : null}

        {page === "feats" ? (
          <section className="pfrpg-wiz-section">
            <Plate>
              Feats · Selected {selectedFeats.length} / {calc.totalFeats} ({lib.feats.length} feats in active books)
            </Plate>
            <div className="cc-inline pfrpg-wiz-row">
              <input placeholder="Search feats (Power Attack, Weapon Finesse, Improved Initiative…)" value={featSearch} onChange={(e) => setFeatSearch(e.target.value)} />
            </div>
            {selectedFeats.length ? (
              <div className="pfrpg-chip-bar">
                {selectedFeats.map((fn) => (
                  <button key={fn} type="button" className="pfrpg-chip" onClick={() => setSelectedFeats((list) => list.filter((x) => x !== fn))}>
                    {fn} ×
                  </button>
                ))}
              </div>
            ) : null}
            <div className="pfrpg-pick-list tall">
              {visibleFeats.map((f) => {
                const on = selectedFeats.includes(f.name);
                return (
                  <button
                    key={f.id}
                    type="button"
                    className={on ? "pfrpg-pick on" : "pfrpg-pick"}
                    data-feat-option={f.name}
                    onClick={() => setSelectedFeats((list) => (on ? list.filter((x) => x !== f.name) : [...list, f.name]))}
                  >
                    <b>
                      {on ? "✓ " : ""}
                      {f.name}
                    </b>
                    <small>
                      {String(f.data?.type ?? "General")} · {String(f.data?.benefit ?? "").replace(/<[^>]+>/g, " ").slice(0, 120)}
                    </small>
                  </button>
                );
              })}
            </div>
          </section>
        ) : null}

        {page === "spells" ? (
          <section className="pfrpg-wiz-section">
            <Plate>
              Spells · {calc.cls.name} (Max Spell Level {calc.maxSpellLevel}) · {selectedSpells.length} selected
            </Plate>
            {calc.maxSpellLevel <= 0 ? (
              <p className="hint">
                {calc.cls.name} at Level {level} does not cast spells yet. You can skip ahead to Equipment!
              </p>
            ) : (
              <>
                <div className="cc-inline pfrpg-wiz-row">
                  <input placeholder="Search spells (Magic Missile, Fireball, Cure Light Wounds…)" value={spellSearch} onChange={(e) => setSpellSearch(e.target.value)} />
                  <select aria-label="Spell level filter" value={String(spellLvlFilter)} onChange={(e) => setSpellLvlFilter(e.target.value === "all" ? "all" : Number(e.target.value))}>
                    <option value="all">All Levels (0–{calc.maxSpellLevel})</option>
                    {Array.from({ length: calc.maxSpellLevel + 1 }, (_, i) => i).map((n) => (
                      <option key={n} value={n}>
                        Level {n}
                      </option>
                    ))}
                  </select>
                </div>
                {selectedSpells.length ? (
                  <div className="pfrpg-chip-bar">
                    {selectedSpells.map((sn) => (
                      <button key={sn} type="button" className="pfrpg-chip" onClick={() => setSelectedSpells((list) => list.filter((x) => x !== sn))}>
                        {sn} ×
                      </button>
                    ))}
                  </div>
                ) : null}
                <div className="pfrpg-pick-list tall">
                  {visibleSpells.map(({ rec, spellLevel }) => {
                    const on = selectedSpells.includes(rec.name);
                    return (
                      <button
                        key={rec.id}
                        type="button"
                        className={on ? "pfrpg-pick on" : "pfrpg-pick"}
                        data-spell-option={rec.name}
                        onClick={() => setSelectedSpells((list) => (on ? list.filter((x) => x !== rec.name) : [...list, rec.name]))}
                      >
                        <b>
                          {on ? "✓ " : ""}
                          {rec.name} <small>(Lv {spellLevel})</small>
                        </b>
                        <small>
                          {String(rec.data?.school ?? "")} · {String(rec.data?.shortdescription ?? "").replace(/<[^>]+>/g, " ").slice(0, 120)}
                        </small>
                      </button>
                    );
                  })}
                </div>
              </>
            )}
          </section>
        ) : null}

        {page === "equipment" ? (
          <section className="pfrpg-wiz-section">
            <Plate
              action={
                level === 1 && calc.cls.startingWealth ? (
                  <button type="button" disabled={busy} onClick={() => void rollStartingGold()}>
                    Roll Wealth ({calc.cls.startingWealth})
                  </button>
                ) : undefined
              }
            >
              Equipment &amp; Wealth · {goldLeft.toLocaleString()} gp remaining (Budget {startGold.toLocaleString()} gp)
            </Plate>
            <div className="cc-inline pfrpg-wiz-row">
              <input placeholder="Search weapons, armor, shields & gear…" value={itemSearch} onChange={(e) => setItemSearch(e.target.value)} />
              <select aria-label="Item category" value={itemTypeFilter} onChange={(e) => setItemTypeFilter(e.target.value as "all" | "Weapon" | "Armor" | "Gear")}>
                <option value="all">All Gear ({lib.items.length})</option>
                <option value="Weapon">Weapons</option>
                <option value="Armor">Armor &amp; Shields</option>
                <option value="Gear">Adventuring Gear</option>
              </select>
            </div>
            {cartEntries.length ? (
              <div className="pfrpg-chip-bar">
                {cartEntries.map(([itemName, qty]) => (
                  <button
                    key={itemName}
                    type="button"
                    className="pfrpg-chip"
                    onClick={() =>
                      setCart((c) => {
                        const next = { ...c };
                        if ((next[itemName] ?? 0) <= 1) delete next[itemName];
                        else next[itemName] -= 1;
                        return next;
                      })
                    }
                  >
                    {itemName} ×{qty} −
                  </button>
                ))}
              </div>
            ) : null}
            <div className="pfrpg-pick-list tall">
              {visibleItems.map((it) => {
                const gp = parseCostGp(it.data?.cost) ?? 0;
                const qty = cart[it.name] ?? 0;
                return (
                  <button
                    key={it.id}
                    type="button"
                    className={qty > 0 ? "pfrpg-pick on" : "pfrpg-pick"}
                    data-item-option={it.name}
                    onClick={() => setCart((c) => ({ ...c, [it.name]: (c[it.name] ?? 0) + 1 }))}
                  >
                    <b>
                      {it.name} {qty > 0 ? `(×${qty})` : ""}
                    </b>
                    <small>
                      {String(it.data?.cost ?? `${gp} gp`)}
                      {it.data?.damage ? ` · ${String(it.data.damage)}` : ""}
                      {it.data?.ac ? ` · AC +${String(it.data.ac)}` : ""}
                    </small>
                  </button>
                );
              })}
            </div>
          </section>
        ) : null}

        {page === "commit" ? (
          <section className="pfrpg-wiz-section">
            <Plate
              action={
                <button type="button" className="ghost" onClick={randomizeIdentity}>
                  Randomize Bio
                </button>
              }
            >
              Identity, Portrait &amp; Review
            </Plate>
            <div className="cc-inline pfrpg-wiz-row">
              <label>
                Name <input aria-label="Character Name" data-pfrpg-name="" placeholder="Valeros" value={charName} onChange={(e) => setCharName(e.target.value)} />
              </label>
              <label>
                Alignment{" "}
                <select aria-label="Alignment" value={alignment} onChange={(e) => setAlignment(e.target.value)}>
                  {PF1_ALIGNMENTS.map((al) => (
                    <option key={al} value={al}>
                      {al}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Gender{" "}
                <select aria-label="Gender" value={gender} onChange={(e) => setGender(e.target.value)}>
                  {BINARY_GENDERS.map((g) => (
                    <option key={g} value={g}>
                      {g}
                    </option>
                  ))}
                </select>
              </label>
            </div>

            <ArtChoice session={session} race={raceName} cls={className} gender={gender} value={art} onChange={(next) => setArt(next)} />

            <div className="pfrpg-summary-box">
              <h4>
                {charName.trim() || `${raceName} ${className}`} — Level {level} {raceName} {className} ({alignment})
              </h4>
              <div className="pfrpg-stat-strip">
                {PF1_ABILITIES.map((a) => (
                  <span key={a.key}>
                    <b>{a.short}</b> {calc.finalAbilities[a.key].score} ({signed(calc.finalAbilities[a.key].bonus)})
                  </span>
                ))}
              </div>
              <div className="pfrpg-stat-strip">
                <span>
                  <b>HP:</b> {calc.hpTotal}
                </span>
                <span>
                  <b>BAB:</b> {signed(calc.bab)}
                </span>
                <span>
                  <b>Fort / Ref / Will:</b> {signed(calc.saves.fort.total)} / {signed(calc.saves.ref.total)} / {signed(calc.saves.will.total)}
                </span>
                <span>
                  <b>CMB / CMD:</b> {signed(calc.cmb)} / {calc.cmd}
                </span>
                <span>
                  <b>Gold Left:</b> {goldLeft.toLocaleString()} gp
                </span>
              </div>
              <p>
                <b>Feats ({selectedFeats.length}):</b> {selectedFeats.join(", ") || "None selected"} · <b>Spells ({selectedSpells.length}):</b> {selectedSpells.slice(0, 8).join(", ") || "None"} ·{" "}
                <b>Gear ({cartEntries.length}):</b> {cartEntries.map(([n, q]) => (q > 1 ? `${n} ×${q}` : n)).join(", ") || "None"}
              </p>
            </div>

            <textarea aria-label="Notes" rows={3} placeholder="Character background, deity, homeland, notes…" value={notes} onChange={(e) => setNotes(e.target.value)} />
          </section>
        ) : null}
      </div>
    </RailFrame>
  );
}
