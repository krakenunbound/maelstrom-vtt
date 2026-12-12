import { useMemo, useState } from "react";
import { useHostRolls } from "./wizard2e/rolls";
import { priceOf } from "../../shared/shop.mjs";
import type { Session, TableRecord } from "../session/useSession";
import { SKILLS, SPREAD, STAT_NAMES, STATS, dm, pathTricks, signed, skillKey, skillList } from "../../shared/astra/rules.mjs";
import { CAREERS, CAREER_NAMES, LIFE_EVENTS, MISHAPS } from "../../shared/astra/lifepath.mjs";
import { GM } from "../ui/gmTitle";
import wizardBackdrop from "../assets/astra-wizard-backdrop.webp";
import lifepathBanner from "../assets/astra-lifepath-banner.webp";

// Apeira Astra Character Creation Wizard:
// - Cinematic sci-fi header with live ComfyUI Race portrait (Male / Female) + Homeworld vista.
// - Two modes:
//   1. Starfarer Lifepath (Traveller-inspired term-by-term career generator with 2d6 live rolls,
//      qualification, training tables, survival, Reach life events, mishaps, promotions, & mustering out).
//   2. Quick Build (classic Apeira Astra Origin + Major/Minor Path fast builder).

type Row = Record<string, unknown>;
const rows = (node: unknown): [string, Row][] =>
  node && typeof node === "object" ? Object.entries(node as Record<string, unknown>).filter((entry): entry is [string, Row] => Boolean(entry[1]) && typeof entry[1] === "object") : [];
const num = (value: unknown) => (Number.isFinite(Number(value)) ? Number(value) : 0);

function bookImgUrl(session: Session, ref: unknown): string {
  const s = String(ref ?? "");
  const at = s.indexOf("@");
  if (at <= 0 || s.startsWith("@")) return "";
  return session.bookUrl("picture", s.slice(at + 1), s.slice(0, at));
}

type LifepathStage = "setup" | "choose-career" | "term-train" | "term-survive" | "term-event" | "term-advance" | "term-continue" | "muster" | "shop";

type CareerSpec = (typeof CAREERS)[keyof typeof CAREERS];

export function WizardAstra({ session, onDone }: { session: Session; onDone: (id: string | null) => void }) {
  const records = Object.values(session.records);
  const of = (type: string) => records.filter((item) => item.type === type).sort((a, b) => a.name.localeCompare(b.name));
  const allRaces = of("race");
  const origins = allRaces.filter((item) => !item.data?.isPeople);
  const peoples = allRaces.filter((item) => Boolean(item.data?.isPeople));
  const paths = of("class");

  const [mode, setMode] = useState<"lifepath" | "quick">("lifepath");
  const [name, setName] = useState("");
  const [people, setPeople] = useState(peoples.find((p) => p.name === "Human")?.name ?? peoples[0]?.name ?? "");
  const [gender, setGender] = useState<"female" | "male">("female");
  const [origin, setOrigin] = useState(origins[0]?.name ?? "");
  const [major, setMajor] = useState(paths[0]?.name ?? "");
  const [minor, setMinor] = useState(paths[1]?.name ?? "");
  const [scores, setScores] = useState<Record<string, number>>(() => Object.fromEntries(STATS.map((stat: string, index: number) => [stat, SPREAD[index]])));
  const [majorSkills, setMajorSkills] = useState<string[]>([]);
  const [minorSkills, setMinorSkills] = useState<string[]>([]);
  const [problem, setProblem] = useState("");
  const [busy, setBusy] = useState(false);

  const majorRecord = paths.find((item) => item.name === major);
  const minorRecord = paths.find((item) => item.name === minor);
  const originRecord = origins.find((item) => item.name === origin);
  const peopleRecord = peoples.find((item) => item.name === people);

  const portraitRef = String(gender === "male" ? peopleRecord?.data?.portraitMale ?? peopleRecord?.data?.portrait ?? "" : peopleRecord?.data?.portraitFemale ?? peopleRecord?.data?.portrait ?? "");
  const tokenRef = String(gender === "male" ? peopleRecord?.data?.tokenMale ?? "" : peopleRecord?.data?.tokenFemale ?? "");
  const worldRef = String(peopleRecord?.data?.worldImage ?? "");
  const portraitUrl = bookImgUrl(session, portraitRef);
  const worldUrl = bookImgUrl(session, worldRef) || wizardBackdrop;

  const raceMods = (peopleRecord?.data?.mods && typeof peopleRecord.data.mods === "object" ? peopleRecord.data.mods : {}) as Record<string, number>;
  const effectiveScore = (stat: string) => Math.min(15, Math.max(1, num(scores[stat]) + num(raceMods[stat])));

  const listOf = (record?: TableRecord) => Object.keys(skillList(record?.data.skills)) as string[];
  const kitFor = (pathRec?: TableRecord): [string, number][] => {
    const option = rows(pathRec?.data.startingequipmentlist)[0]?.[1];
    return rows(option?.items).map(([, item]) => [String(item.name), num(item.count) || 1]);
  };

  // Host 3D dice rolls (posted cleanly to table chat!)
  const hostRoll = useHostRolls(session);
  const [rolling, setRolling] = useState(false);
  const rollStats = async () => {
    setRolling(true);
    try {
      const next: Record<string, number> = {};
      for (const stat of STATS as string[]) next[stat] = (await hostRoll("2d6", `${STAT_NAMES[stat as keyof typeof STAT_NAMES]} (characteristic)`)).total;
      setScores(next);
    } finally {
      setRolling(false);
    }
  };

  // Shop catalogue
  const wares = useMemo(
    () =>
      records
        .filter((item) => item.type === "item")
        .map((item) => ({ name: item.name, price: priceOf(item.data.cost, true), kind: String(item.data.type ?? item.data.__category ?? "") }))
        .filter((item): item is { name: string; price: number; kind: string } => item.price !== null)
        .sort((a, b) => a.name.localeCompare(b.name)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [session.records],
  );
  const [cart, setCart] = useState<Record<string, number>>({});
  const [search, setSearch] = useState("");

  // ============================================================================
  // STARFARER LIFEPATH STATE (Traveller-inspired term-by-term career generator)
  // ============================================================================
  const [stage, setStage] = useState<LifepathStage>("setup");
  const [age, setAge] = useState(18);
  const [lpScores, setLpScores] = useState<Record<string, number>>(() => Object.fromEntries(STATS.map((stat: string, index: number) => [stat, SPREAD[index]])));
  const [lpSkills, setLpSkills] = useState<Record<string, number>>({});
  const [lpCredits, setLpCredits] = useState(0);
  const [lpShipShares, setLpShipShares] = useState(0);
  const [lpGear, setLpGear] = useState<[string, number][]>([]);
  const [lpContacts, setLpContacts] = useState<string[]>([]);
  const [lpLog, setLpLog] = useState<string[]>([]);
  const [termCount, setTermCount] = useState(0);
  const [currentCareer, setCurrentCareer] = useState<string>("Fleet");
  const [careerHistory, setCareerHistory] = useState<string[]>([]);
  const [rank, setRank] = useState(0);
  const [benefitRolls, setBenefitRolls] = useState(0);
  const [cashRollsUsed, setCashRollsUsed] = useState(0);
  const [lastOutcome, setLastOutcome] = useState("");

  const addLog = (line: string) => setLpLog((prev) => [...prev, line]);
  const bumpSkill = (map: Record<string, number>, raw: string, toMin?: number): Record<string, number> => {
    const key = skillKey(raw);
    if (!SKILLS[key as keyof typeof SKILLS]) return map;
    const prev = map[key];
    const next = toMin !== undefined ? Math.max(prev ?? -1, toMin) : prev === undefined ? 1 : Math.min(4, prev + 1);
    return { ...map, [key]: next };
  };
  const bumpStat = (map: Record<string, number>, stat: string, delta: number): Record<string, number> => ({
    ...map,
    [stat]: Math.min(15, Math.max(1, num(map[stat]) + delta)),
  });

  const startLifepath = () => {
    const initialScores = Object.fromEntries((STATS as string[]).map((s) => [s, effectiveScore(s)]));
    let initialSkills: Record<string, number> = {};
    for (const [k, lvl] of Object.entries(skillList(originRecord?.data?.skills))) initialSkills = bumpSkill(initialSkills, k, lvl);
    for (const [k, lvl] of Object.entries(skillList(peopleRecord?.data?.skills))) initialSkills = bumpSkill(initialSkills, k, lvl);
    setLpScores(initialScores);
    setLpSkills(initialSkills);
    setAge(18);
    setTermCount(0);
    setRank(0);
    setBenefitRolls(0);
    setCashRollsUsed(0);
    setLpCredits(people === "Human" ? 500 : 0);
    setLpShipShares(0);
    setLpGear([]);
    setLpContacts([]);
    setCareerHistory([]);
    setCart({});
    setLastOutcome("");
    setLpLog([
      `Born ${people || "Spacer"} (${origin || "Reach"}) at age 18.${people === "Human" ? " Starting bonus: +500 cr (Everywhere in the Reach)." : ""}`,
    ]);
    setStage("choose-career");
  };

  const applyTableEntry = (entry: string, curScores: Record<string, number>, curSkills: Record<string, number>) => {
    const statMatch = /^\+(\d+)\s+(Brawn|Reflex|Grit|Intellect|Training|Presence)$/i.exec(entry);
    if (statMatch) {
      const st = statMatch[2].toLowerCase();
      const delta = Number(statMatch[1]);
      return { scores: bumpStat(curScores, st, delta), skills: curSkills, note: `+${delta} ${STAT_NAMES[st as keyof typeof STAT_NAMES]}` };
    }
    const nextSkills = bumpSkill(curSkills, entry);
    const key = skillKey(entry);
    const lbl = SKILLS[key as keyof typeof SKILLS]?.[0] ?? entry;
    return { scores: curScores, skills: nextSkills, note: `${lbl} ${nextSkills[key] ?? 1}` };
  };

  const enlistCareer = async (careerName: string) => {
    const spec: CareerSpec = CAREERS[careerName as keyof typeof CAREERS];
    if (!spec) return;
    setRolling(true);
    try {
      const statDm = dm(lpScores[spec.qualify.stat]);
      const rolled = await hostRoll(`2d6${signed(statDm)}`, `${careerName} Qualification (${STAT_NAMES[spec.qualify.stat as keyof typeof STAT_NAMES]} ${spec.qualify.target}+)`);
      const passed = rolled.total >= spec.qualify.target;
      const chosen = passed ? careerName : "Drifter";
      const activeSpec: CareerSpec = CAREERS[chosen as keyof typeof CAREERS];
      const nextTerm = termCount + 1;
      setCurrentCareer(chosen);
      setTermCount(nextTerm);
      setRank(0);
      setAge((a) => a + 4);
      setBenefitRolls((b) => b + 1);
      setCareerHistory((h) => (h.includes(chosen) ? h : [...h, chosen]));

      // Basic training on first entry into a career
      let nextSkills = bumpSkill(lpSkills, activeSpec.signature, 1);
      if (nextTerm === 1) {
        const pathRec = paths.find((p) => p.name === chosen);
        setLpGear(kitFor(pathRec));
      }
      setLpSkills(nextSkills);
      const msg = passed
        ? `Term ${nextTerm} (Age ${age + 4}): Qualified for ${chosen} (rolled ${rolled.total} vs ${spec.qualify.target}+). Gained ${SKILLS[activeSpec.signature as keyof typeof SKILLS][0]} 1.`
        : `Term ${nextTerm} (Age ${age + 4}): Rejected from ${careerName} (rolled ${rolled.total} vs ${spec.qualify.target}+) — entered Drifter instead. Gained Streetwise 1.`;
      addLog(msg);
      setLastOutcome(msg);
      setStage("term-train");
    } finally {
      setRolling(false);
    }
  };

  const rollTraining = async (tableKey: "personal" | "service" | "specialist") => {
    const spec: CareerSpec = CAREERS[currentCareer as keyof typeof CAREERS];
    setRolling(true);
    try {
      const rolled = await hostRoll("1d6", `${currentCareer} ${tableKey} training`);
      const idx = Math.max(0, Math.min(5, rolled.total - 1));
      const pick = spec.tables[tableKey][idx];
      const applied = applyTableEntry(pick, lpScores, lpSkills);
      setLpScores(applied.scores);
      setLpSkills(applied.skills);
      const msg = `Training (${tableKey}, d6=${rolled.total}): gained ${applied.note}.`;
      addLog(msg);
      setLastOutcome(msg);
      setStage("term-survive");
    } finally {
      setRolling(false);
    }
  };

  const rollSurvival = async () => {
    const spec: CareerSpec = CAREERS[currentCareer as keyof typeof CAREERS];
    setRolling(true);
    try {
      const statDm = dm(lpScores[spec.survival.stat]);
      const rolled = await hostRoll(`2d6${signed(statDm)}`, `${currentCareer} Survival (${STAT_NAMES[spec.survival.stat as keyof typeof STAT_NAMES]} ${spec.survival.target}+)`);
      if (rolled.total >= spec.survival.target) {
        const msg = `Survived Term ${termCount} in ${currentCareer} (rolled ${rolled.total} vs ${spec.survival.target}+)! Roll a Life Event.`;
        addLog(msg);
        setLastOutcome(msg);
        setStage("term-event");
      } else {
        // Dramatic Mishap!
        const mRoll = await hostRoll("1d6", `${currentCareer} Career Mishap`);
        const mishap = MISHAPS[Math.max(1, Math.min(6, mRoll.total)) as keyof typeof MISHAPS];
        let nextScores = lpScores;
        let nextSkills = lpSkills;
        const eff = mishap.effect as { stat?: string; amount?: number; skill?: string; contact?: string; credits?: number };
        if (eff.stat && eff.amount) nextScores = bumpStat(nextScores, eff.stat, eff.amount);
        if (eff.skill) nextSkills = bumpSkill(nextSkills, eff.skill);
        if (eff.contact) setLpContacts((c) => [...c, eff.contact!]);
        if (eff.credits) setLpCredits((cr) => cr + eff.credits!);
        setLpScores(nextScores);
        setLpSkills(nextSkills);
        const msg = `MISHAP (Survival ${rolled.total} < ${spec.survival.target}, d6=${mRoll.total}): ${mishap.title} — ${mishap.text}`;
        addLog(msg);
        setLastOutcome(msg);
        setStage(termCount >= 4 ? "muster" : "choose-career");
      }
    } finally {
      setRolling(false);
    }
  };

  const rollLifeEvent = async () => {
    setRolling(true);
    try {
      const rolled = await hostRoll("2d6", `${currentCareer} Life Event`);
      const ev = LIFE_EVENTS[Math.max(2, Math.min(12, rolled.total)) as keyof typeof LIFE_EVENTS];
      const rew = ev.reward as { skill?: string; stat?: string; amount?: number; credits?: number; shipShares?: number; contact?: string; bonusBenefit?: number };
      let nextScores = lpScores;
      let nextSkills = lpSkills;
      if (rew.skill) nextSkills = bumpSkill(nextSkills, rew.skill);
      if (rew.stat && rew.amount) nextScores = bumpStat(nextScores, rew.stat, rew.amount);
      if (rew.credits) setLpCredits((cr) => cr + rew.credits!);
      if (rew.shipShares) setLpShipShares((s) => s + rew.shipShares!);
      if (rew.contact) setLpContacts((c) => [...c, rew.contact!]);
      if (rew.bonusBenefit) setBenefitRolls((b) => b + rew.bonusBenefit!);
      setLpScores(nextScores);
      setLpSkills(nextSkills);
      const msg = `Event (2d6=${rolled.total}) — ${ev.title}: ${ev.text}`;
      addLog(msg);
      setLastOutcome(msg);
      setStage("term-advance");
    } finally {
      setRolling(false);
    }
  };

  const rollAdvancement = async () => {
    const spec: CareerSpec = CAREERS[currentCareer as keyof typeof CAREERS];
    setRolling(true);
    try {
      const advStat = spec.advance.stat;
      const bonus = SKILLS[advStat as keyof typeof SKILLS] ? num(lpSkills[advStat]) : dm(lpScores[advStat]);
      const rolled = await hostRoll(`2d6${signed(bonus)}`, `${currentCareer} Advancement (${spec.advance.target}+)`);
      if (rolled.total >= spec.advance.target && rank < spec.ranks.length - 1) {
        const nextRank = rank + 1;
        const rInfo = spec.ranks[nextRank];
        setRank(nextRank);
        setBenefitRolls((b) => b + 1);
        const nextSkills = bumpSkill(lpSkills, rInfo.bonus);
        setLpSkills(nextSkills);
        const msg = `PROMOTED to ${rInfo.title} (Rank ${nextRank}, rolled ${rolled.total})! Gained ${SKILLS[rInfo.bonus as keyof typeof SKILLS][0]} and +1 Mustering Benefit roll!`;
        addLog(msg);
        setLastOutcome(msg);
      } else {
        const msg = `Held rank ${spec.ranks[rank]?.title ?? "Spacer"} (Advancement ${rolled.total} vs ${spec.advance.target}+).`;
        addLog(msg);
        setLastOutcome(msg);
      }
      setStage(termCount >= 4 ? "muster" : "term-continue");
    } finally {
      setRolling(false);
    }
  };

  const continueSameCareer = () => {
    const nextTerm = termCount + 1;
    setTermCount(nextTerm);
    setAge((a) => a + 4);
    setBenefitRolls((b) => b + 1);
    const msg = `Re-enlisted for Term ${nextTerm} in ${currentCareer} (Age ${age + 4}).`;
    addLog(msg);
    setLastOutcome(msg);
    setStage("term-train");
  };

  const rollBenefit = async (kind: "cash" | "material") => {
    if (benefitRolls <= 0) return;
    const spec: CareerSpec = CAREERS[currentCareer as keyof typeof CAREERS];
    setRolling(true);
    try {
      const bonus = rank >= 3 ? 1 : 0;
      const rolled = await hostRoll(`1d6${bonus ? "+1" : ""}`, `${currentCareer} Mustering Out (${kind})`);
      const idx = Math.max(0, Math.min(5, rolled.total - 1));
      setBenefitRolls((b) => b - 1);
      if (kind === "cash") {
        const payout = spec.cash[idx];
        setCashRollsUsed((c) => c + 1);
        setLpCredits((cr) => cr + payout);
        const msg = `Mustering Cash (d6=${rolled.total}): +${payout.toLocaleString()} credits!`;
        addLog(msg);
        setLastOutcome(msg);
      } else {
        const item = spec.benefits[idx];
        const shareMatch = /^Ship Share \((\d+)\)$/i.exec(item);
        const statMatch = /^\+(\d+)\s+(Brawn|Reflex|Grit|Intellect|Training|Presence)$/i.exec(item);
        if (shareMatch) {
          setLpShipShares((s) => s + Number(shareMatch[1]));
          const msg = `Mustering Benefit (d6=${rolled.total}): +${shareMatch[1]} Ship Share(s)!`;
          addLog(msg);
          setLastOutcome(msg);
        } else if (statMatch) {
          setLpScores((sc) => bumpStat(sc, statMatch[2].toLowerCase(), Number(statMatch[1])));
          const msg = `Mustering Benefit (d6=${rolled.total}): ${item}!`;
          addLog(msg);
          setLastOutcome(msg);
        } else {
          setLpGear((g) => [...g, [item, 1]]);
          const msg = `Mustering Benefit (d6=${rolled.total}): received ${item}!`;
          addLog(msg);
          setLastOutcome(msg);
        }
      }
    } finally {
      setRolling(false);
    }
  };

  // Shop accounting (shared across Quick Build & Lifepath Shop!)
  const quickPurse = Math.round(num(majorRecord?.data.credits) + (minor && minor !== major ? num(minorRecord?.data.credits) / 2 : 0) + (people === "Human" ? 500 : 0));
  const purse = mode === "lifepath" ? lpCredits : quickPurse;
  const spent = Object.entries(cart).reduce((sum, [ware, count]) => sum + (wares.find((item) => item.name === ware)?.price ?? 0) * count, 0);
  const left = purse - spent;

  const finishQuick = async () => {
    setBusy(true);
    setProblem("");
    try {
      const id = await session.buildCharacter({
        name: name || "Spacer",
        ...(people ? { race: people } : {}),
        ...(portraitRef ? { portrait: portraitRef } : {}),
        ...(tokenRef ? { token: tokenRef } : {}),
        origin,
        major,
        minor: minor === major ? "" : minor,
        characteristics: scores,
        majorSkills: majorSkills.map((key) => SKILLS[key as keyof typeof SKILLS][0]),
        minorSkills: minorSkills.map((key) => SKILLS[key as keyof typeof SKILLS][0]),
        gear: kitFor(majorRecord),
        credits: quickPurse,
        buy: Object.entries(cart),
      });
      onDone(id);
    } catch (error) {
      setProblem(error instanceof Error ? error.message : String(error));
    } finally {
      setBusy(false);
    }
  };

  const finishLifepath = async () => {
    setBusy(true);
    setProblem("");
    try {
      const primaryPath = careerHistory[careerHistory.length - 1] || currentCareer || paths[0]?.name || "Scout";
      const secondaryPath = careerHistory.length > 1 ? careerHistory[0] : "";
      const spec: CareerSpec = CAREERS[primaryPath as keyof typeof CAREERS];
      const rankTitle = spec?.ranks[rank]?.title ?? "";
      const id = await session.buildCharacter({
        name: name || "Starfarer",
        ...(people ? { race: people } : {}),
        ...(portraitRef ? { portrait: portraitRef } : {}),
        ...(tokenRef ? { token: tokenRef } : {}),
        origin,
        major: primaryPath,
        minor: secondaryPath && secondaryPath !== primaryPath ? secondaryPath : "",
        paths: careerHistory.length ? careerHistory : [primaryPath],
        characteristics: lpScores,
        modsApplied: true,
        lifepathSkills: lpSkills,
        gear: lpGear.length ? lpGear : kitFor(paths.find((p) => p.name === primaryPath)),
        credits: lpCredits,
        buy: Object.entries(cart),
        age,
        rank: rankTitle ? `${primaryPath} ${rankTitle}` : primaryPath,
        shipShares: lpShipShares,
        contacts: lpContacts.join("; "),
        notes: `=== SERVICE RECORD ===\nAge: ${age} (${termCount} term${termCount === 1 ? "" : "s"})\n${lpShipShares ? `Ship Shares: ${lpShipShares}\n` : ""}\n${lpLog.map((l) => `• ${l}`).join("\n")}`,
      });
      onDone(id);
    } catch (error) {
      setProblem(error instanceof Error ? error.message : String(error));
    } finally {
      setBusy(false);
    }
  };

  if (paths.length === 0) return <p className="hint">No Paths yet: the GM makes the Apeira Astra Crew Handbook active (Modules).</p>;

  const picker = (record: TableRecord | undefined, chosen: string[], set: (list: string[]) => void, count: number, tag: string) => (
    <div className="wizard-5e-skills" data-path-skills={tag}>
      {listOf(record).map((key) => (
        <label key={key}>
          <input type="checkbox" checked={chosen.includes(key)} data-astra-skill={`${tag}:${key}`} disabled={!chosen.includes(key) && chosen.length >= count} onChange={(event) => set(event.target.checked ? [...chosen, key] : chosen.filter((item) => item !== key))} />
          {SKILLS[key as keyof typeof SKILLS]?.[0]}
        </label>
      ))}
    </div>
  );

  const activeCareerSpec: CareerSpec = CAREERS[currentCareer as keyof typeof CAREERS] ?? CAREERS.Fleet;

  return (
    <section className="wizard-5e wizard-astra-sci cc-panel" aria-label="Apeira Astra crew wizard" data-wizard="astra">
      {/* Cinematic Sci-Fi Hero Header with Live Homeworld Backdrop & ComfyUI Race Portrait */}
      <div className="astra-wiz-hero" style={{ backgroundImage: `linear-gradient(95deg, rgba(6,11,19,0.92) 0%, rgba(8,16,28,0.74) 55%, rgba(6,11,19,0.88) 100%), url("${worldUrl}")` }}>
        <div className="astra-wiz-portrait-col">
          {portraitUrl ? (
            <img src={portraitUrl} alt={people || "Starfarer"} className="astra-wiz-portrait" />
          ) : (
            <div className="astra-wiz-portrait placeholder">{(name || people || "A").slice(0, 1)}</div>
          )}
          {peoples.length > 0 ? (
            <div className="astra-wiz-gender">
              <button type="button" className={gender === "female" ? "active" : "ghost"} onClick={() => setGender("female")}>
                Female
              </button>
              <button type="button" className={gender === "male" ? "active" : "ghost"} onClick={() => setGender("male")}>
                Male
              </button>
            </div>
          ) : null}
        </div>
        <div className="astra-wiz-hero-body">
          <div className="astra-wiz-hero-top">
            <div>
              <span className="astra-wiz-kicker">APEIRA ASTRA · CREW ENLISTMENT TERMINAL</span>
              <h3>{name || "New Starfarer"}</h3>
              <p className="astra-wiz-sub">
                {peopleRecord ? `${peopleRecord.name} · ${String(peopleRecord.data.homeworld ?? "The Reach")}` : origin || "The Reach"}
                {mode === "lifepath" && termCount > 0 ? ` · Age ${age} · ${currentCareer} ${activeCareerSpec.ranks[rank]?.title ?? ""}` : ""}
              </p>
            </div>
            <div className="astra-wiz-mode-tabs">
              <button type="button" data-action="wizard-mode-lifepath" className={mode === "lifepath" ? "active" : "ghost"} onClick={() => setMode("lifepath")}>
                Starfarer Lifepath
              </button>
              <button type="button" data-action="wizard-mode-quick" className={mode === "quick" ? "active" : "ghost"} onClick={() => setMode("quick")}>
                Quick Build
              </button>
              <button type="button" className="ghost" onClick={() => onDone(null)}>
                Cancel
              </button>
            </div>
          </div>
          {peopleRecord ? (
            <p className="astra-wiz-traits">
              <b>{peopleRecord.name} Traits:</b> {String(peopleRecord.data.traitSummary ?? "")}
              {num(peopleRecord.data.naturalArmour) > 0 ? ` · Natural Armour ${num(peopleRecord.data.naturalArmour)} (${String(peopleRecord.data.naturalArmourName ?? "")})` : ""}
            </p>
          ) : null}
        </div>
      </div>

      {/* ==================================================================== */}
      {/* MODE 1: STARFARER LIFEPATH (TRAVELLER-STYLE TERM-BY-TERM GENERATOR)  */}
      {/* ==================================================================== */}
      {mode === "lifepath" ? (
        <div className="astra-lp-shell" data-astra-lifepath={stage}>
          {stage === "setup" ? (
            <div className="astra-lp-setup">
              <div className="wizard-5e-grid">
                <label>
                  Name <input value={name} placeholder="e.g. Lyraen Vael" onChange={(event) => setName(event.target.value)} aria-label="Character name" />
                </label>
                {peoples.length > 0 ? (
                  <label>
                    Race
                    <select value={people} onChange={(event) => setPeople(event.target.value)} aria-label="Race">
                      {peoples.map((item) => (
                        <option key={item.id}>{item.name}</option>
                      ))}
                    </select>
                  </label>
                ) : null}
                <label>
                  Origin
                  <select value={origin} onChange={(event) => setOrigin(event.target.value)} aria-label="Origin">
                    {origins.map((item) => (
                      <option key={item.id}>{item.name}</option>
                    ))}
                  </select>
                </label>
              </div>
              <p className="hint">
                {originRecord ? `${origin} skills: ${String(originRecord.data.skills ?? "")}. ` : ""}
                {peopleRecord ? `${peopleRecord.name} skills: ${String(peopleRecord.data.skills ?? "")}.` : ""}
              </p>

              <h4>
                Base Characteristics <small className="hint">assign 10, 9, 8, 7, 6, 5 or roll 2d6 live — racial modifiers apply automatically</small>{" "}
                <button type="button" className="ghost" data-action="astra-roll" disabled={rolling} onClick={() => void rollStats()}>
                  Roll 2d6 each
                </button>
              </h4>
              <div className="wizard-5e-scores astra-stat-pods">
                {(STATS as string[]).map((stat) => {
                  const mod = num(raceMods[stat]);
                  const eff = effectiveScore(stat);
                  return (
                    <label key={stat} className="astra-stat-pod">
                      <span>{STAT_NAMES[stat as keyof typeof STAT_NAMES]}</span>
                      <input type="number" min={2} max={12} value={scores[stat]} aria-label={`${stat} score`} onChange={(event) => setScores({ ...scores, [stat]: Number(event.target.value) || 7 })} />
                      <small>
                        {mod !== 0 ? `${signed(mod)} race -> ${eff} (` : ""}
                        <b>{signed(dm(eff))}</b>
                        {mod !== 0 ? ")" : ""}
                      </small>
                    </label>
                  );
                })}
              </div>

              <div className="astra-lp-start-bar">
                <button type="button" className="play-button" data-action="lp-begin" onClick={startLifepath}>
                  Begin Starfarer Lifepath (Age 18) →
                </button>
                <small className="hint">Serve 1–4 four-year terms across the Reach, roll live 2d6 events, promotions, and mustering-out benefits.</small>
              </div>
            </div>
          ) : (
            <div className="astra-lp-grid">
              {/* LEFT: Active Career Console */}
              <div className="astra-lp-console">
                <div className="astra-lp-banner" style={{ backgroundImage: `linear-gradient(180deg, rgba(8,14,24,0.35), rgba(8,14,24,0.94)), url("${lifepathBanner}")` }}>
                  <span className="astra-lp-badge">TERM {Math.max(1, termCount)} · AGE {age}</span>
                  <h4>
                    {stage === "choose-career"
                      ? "Choose a Career Path"
                      : stage === "term-train"
                        ? `${currentCareer}: Skill Training`
                        : stage === "term-survive"
                          ? `${currentCareer}: Survival Check`
                          : stage === "term-event"
                            ? `${currentCareer}: Reach Life Event`
                            : stage === "term-advance"
                              ? `${currentCareer}: Advancement & Promotion`
                              : stage === "term-continue"
                                ? `${currentCareer}: End of Term ${termCount}`
                                : stage === "muster"
                                  ? `Mustering Out (${benefitRolls} roll${benefitRolls === 1 ? "" : "s"} left)`
                                  : "Outfitting & Supply Shop"}
                  </h4>
                  {lastOutcome ? <p className="astra-lp-outcome">{lastOutcome}</p> : null}
                </div>

                {stage === "choose-career" ? (
                  <div className="astra-career-grid">
                    {CAREER_NAMES.map((cName) => {
                      const c: CareerSpec = CAREERS[cName as keyof typeof CAREERS];
                      return (
                        <button key={cName} type="button" className="astra-career-card" data-action={`lp-career-${cName.toLowerCase()}`} disabled={rolling} onClick={() => void enlistCareer(cName)}>
                          <b>{c.name}</b>
                          <small>{c.tagline}</small>
                          <span className="astra-career-req">
                            Qualify {STAT_NAMES[c.qualify.stat as keyof typeof STAT_NAMES].slice(0, 3)} {c.qualify.target}+ · Survive {c.survival.target}+
                          </span>
                        </button>
                      );
                    })}
                    {termCount > 0 ? (
                      <button type="button" className="ghost" data-action="lp-go-muster" onClick={() => setStage("muster")}>
                        Muster Out Now ({benefitRolls} Benefit Rolls) →
                      </button>
                    ) : null}
                  </div>
                ) : null}

                {stage === "term-train" ? (
                  <div className="astra-lp-actions">
                    <p>Choose a training focus for Term {termCount} in <b>{currentCareer}</b> (rolls 1d6 live):</p>
                    <div className="astra-lp-btn-row">
                      <button type="button" data-action="lp-train-personal" disabled={rolling} onClick={() => void rollTraining("personal")}>
                        Personal Dev ({activeCareerSpec.tables.personal.slice(0, 3).join(", ")}…)
                      </button>
                      <button type="button" data-action="lp-train-service" disabled={rolling} onClick={() => void rollTraining("service")}>
                        Service Skills ({activeCareerSpec.tables.service.slice(0, 3).join(", ")}…)
                      </button>
                      <button type="button" data-action="lp-train-specialist" disabled={rolling} onClick={() => void rollTraining("specialist")}>
                        Specialist ({activeCareerSpec.tables.specialist.slice(0, 3).join(", ")}…)
                      </button>
                    </div>
                  </div>
                ) : null}

                {stage === "term-survive" ? (
                  <div className="astra-lp-actions">
                    <p>
                      Roll <b>Survival</b> in <b>{currentCareer}</b>: 2d6 + {STAT_NAMES[activeCareerSpec.survival.stat as keyof typeof STAT_NAMES]} DM ({signed(dm(lpScores[activeCareerSpec.survival.stat]))}) vs <b>{activeCareerSpec.survival.target}+</b>.
                    </p>
                    <button type="button" className="play-button" data-action="lp-survive" disabled={rolling} onClick={() => void rollSurvival()}>
                      Roll Survival (2d6)
                    </button>
                  </div>
                ) : null}

                {stage === "term-event" ? (
                  <div className="astra-lp-actions">
                    <p>You made it through the term! Roll <b>2d6</b> on the Reach Life Events table to see what shaped your crewmate:</p>
                    <button type="button" className="play-button" data-action="lp-event" disabled={rolling} onClick={() => void rollLifeEvent()}>
                      Roll Life Event (2d6)
                    </button>
                  </div>
                ) : null}

                {stage === "term-advance" ? (
                  <div className="astra-lp-actions">
                    <p>
                      Roll <b>Advancement</b> in <b>{currentCareer}</b> (target <b>{activeCareerSpec.advance.target}+</b>) for a promotion, bonus skill, and extra Mustering Benefit roll:
                    </p>
                    <button type="button" className="play-button" data-action="lp-advance" disabled={rolling} onClick={() => void rollAdvancement()}>
                      Roll Advancement (2d6)
                    </button>
                  </div>
                ) : null}

                {stage === "term-continue" ? (
                  <div className="astra-lp-actions">
                    <p>Term {termCount} complete! Continue serving in the Reach (up to 4 terms) or muster out with your earned benefits:</p>
                    <div className="astra-lp-btn-row">
                      <button type="button" data-action="lp-next-term" onClick={continueSameCareer}>
                        Serve Term {termCount + 1} in {currentCareer} (+4 yrs)
                      </button>
                      <button type="button" className="ghost" data-action="lp-switch-career" onClick={() => setStage("choose-career")}>
                        Switch Career Path
                      </button>
                      <button type="button" className="play-button" data-action="lp-go-muster" onClick={() => setStage("muster")}>
                        Muster Out ({benefitRolls} Benefit Rolls) →
                      </button>
                    </div>
                  </div>
                ) : null}

                {stage === "muster" ? (
                  <div className="astra-lp-actions">
                    <p>
                      You have <b>{benefitRolls}</b> mustering-out roll{benefitRolls === 1 ? "" : "s"} remaining (up to 3 Cash rolls; unlimited Material / Ship Share rolls).
                    </p>
                    <div className="astra-lp-btn-row">
                      <button type="button" data-action="lp-benefit-cash" disabled={rolling || benefitRolls <= 0 || cashRollsUsed >= 3} onClick={() => void rollBenefit("cash")}>
                        Roll Cash ({3 - cashRollsUsed} left)
                      </button>
                      <button type="button" data-action="lp-benefit-material" disabled={rolling || benefitRolls <= 0} onClick={() => void rollBenefit("material")}>
                        Roll Gear / Ship Shares
                      </button>
                      <button type="button" className="play-button" data-action="lp-to-shop" disabled={rolling} onClick={() => setStage("shop")}>
                        Proceed to Outfitting &amp; Finish →
                      </button>
                    </div>
                  </div>
                ) : null}

                {stage === "shop" ? (
                  <div className="astra-lp-actions">
                    <p className="cc-inline">
                      Credits <b>{purse.toLocaleString()} cr</b> · spent {spent.toLocaleString()} cr · <b data-coin-left={left}>{left.toLocaleString()} cr left</b>
                    </p>
                    <input aria-label="Shop search" placeholder="Search gear, weapons, vac suits..." value={search} onChange={(event) => setSearch(event.target.value)} />
                    <ul className="life-shop">
                      {wares
                        .filter((item) => item.name.toLowerCase().includes(search.toLowerCase()))
                        .slice(0, 40)
                        .map((item) => (
                          <li key={item.name}>
                            <span>
                              {item.name} <small className="hint">{item.price} cr{item.kind ? ` · ${item.kind}` : ""}</small>
                            </span>
                            {cart[item.name] ? <b>x{cart[item.name]}</b> : null}
                            <button type="button" disabled={item.price > left} onClick={() => setCart({ ...cart, [item.name]: (cart[item.name] ?? 0) + 1 })}>
                              Buy
                            </button>
                            {cart[item.name] ? (
                              <button type="button" onClick={() => setCart(Object.fromEntries(Object.entries({ ...cart, [item.name]: cart[item.name] - 1 }).filter(([, count]) => count > 0)))}>
                                Return
                              </button>
                            ) : null}
                          </li>
                        ))}
                    </ul>
                    <div className="astra-lp-btn-row">
                      <button type="button" className="play-button" data-action="lp-finish" disabled={busy} onClick={() => void finishLifepath()}>
                        {busy ? "Creating…" : "Launch Starfarer Character"}
                      </button>
                    </div>
                  </div>
                ) : null}
              </div>

              {/* RIGHT: Live Starfarer Dossier & Service Log */}
              <aside className="astra-lp-dossier">
                <div className="astra-lp-telemetry">
                  {(STATS as string[]).map((st) => (
                    <div key={st} className="astra-lp-stat">
                      <small>{STAT_NAMES[st as keyof typeof STAT_NAMES].slice(0, 3).toUpperCase()}</small>
                      <b>{lpScores[st]}</b>
                      <span>{signed(dm(lpScores[st]))}</span>
                    </div>
                  ))}
                </div>
                <div className="astra-lp-meta-row">
                  <span>Credits: <b>{lpCredits.toLocaleString()} cr</b></span>
                  <span>Ship Shares: <b>{lpShipShares}</b></span>
                  <span>Stamina: <b>{lpScores.brawn + lpScores.reflex + lpScores.grit}</b></span>
                </div>
                <div className="astra-lp-block">
                  <b>Skills</b>
                  <div className="astra-lp-skill-pills">
                    {Object.entries(lpSkills)
                      .sort(([a], [b]) => a.localeCompare(b))
                      .map(([k, lvl]) => (
                        <span key={k} className="astra-skill-pill">
                          {SKILLS[k as keyof typeof SKILLS]?.[0] ?? k} <b>{lvl}</b>
                        </span>
                      ))}
                  </div>
                </div>
                {lpContacts.length > 0 ? (
                  <div className="astra-lp-block">
                    <b>Contacts &amp; Rivals</b>
                    <small className="hint">{lpContacts.join(" · ")}</small>
                  </div>
                ) : null}
                <div className="astra-lp-block">
                  <b>Service History</b>
                  <ul className="astra-lp-log">
                    {lpLog.map((line, i) => (
                      <li key={i}>{line}</li>
                    ))}
                  </ul>
                </div>
              </aside>
            </div>
          )}
        </div>
      ) : (
        /* ================================================================== */
        /* MODE 2: QUICK BUILD (CLASSIC FAST CREW GENERATOR)                  */
        /* ================================================================== */
        <div className="astra-quick-shell">
          <div className="cc-row">
            <span className="hint">Fast build: pick Race, Origin, Major Path (4 skills), Minor Path (2 skills), and gear.</span>
            <span className="me-spacer" />
            <button type="button" data-action="wizard-finish" disabled={busy || left < 0 || majorSkills.length !== 4 || (minor !== major && minorSkills.length !== 2)} title="Four skills from the major Path, two from the minor" onClick={() => void finishQuick()}>
              Finish
            </button>
          </div>
          <div className="wizard-5e-grid">
            <label>
              Name <input value={name} onChange={(event) => setName(event.target.value)} aria-label="Character name" />
            </label>
            {peoples.length > 0 ? (
              <label>
                Race
                <select value={people} onChange={(event) => setPeople(event.target.value)} aria-label="Race">
                  {peoples.map((item) => (
                    <option key={item.id}>{item.name}</option>
                  ))}
                </select>
              </label>
            ) : null}
            <label>
              Origin
              <select value={origin} onChange={(event) => setOrigin(event.target.value)} aria-label="Origin">
                {origins.map((item) => (
                  <option key={item.id}>{item.name}</option>
                ))}
              </select>
            </label>
            <label>
              Major Path
              <select value={major} aria-label="Major Path" onChange={(event) => (setMajor(event.target.value), setMajorSkills([]), setCart({}))}>
                {paths.map((item) => (
                  <option key={item.id}>{item.name}</option>
                ))}
              </select>
            </label>
            <label>
              Minor Path
              <select value={minor} aria-label="Minor Path" onChange={(event) => (setMinor(event.target.value), setMinorSkills([]))}>
                {paths.map((item) => (
                  <option key={item.id}>{item.name}</option>
                ))}
              </select>
            </label>
          </div>
          <p className="hint">
            {peopleRecord ? `${peopleRecord.name}: ${String(peopleRecord.data.traitSummary ?? "")}. ` : ""}
            {originRecord ? `${origin}: ${String(originRecord.data.skills ?? "")}. ` : ""}
            {majorRecord ? `${major} gives ${String(majorRecord.data.signature ?? "")} 1, its kit and ${num(majorRecord.data.credits)} credits.` : ""}
          </p>
          <h4>
            Characteristics <small className="hint">place 10, 9, 8, 7, 6, 5, or roll 2d6 each</small>{" "}
            <button type="button" className="ghost" data-action="astra-roll" disabled={rolling} onClick={() => void rollStats()}>
              Roll 2d6 each
            </button>
          </h4>
          <div className="wizard-5e-scores astra-stat-pods">
            {(STATS as string[]).map((stat) => (
              <label key={stat} className="astra-stat-pod">
                {STAT_NAMES[stat as keyof typeof STAT_NAMES]}
                <input type="number" min={2} max={12} value={scores[stat]} aria-label={`${stat} score`} onChange={(event) => setScores({ ...scores, [stat]: Number(event.target.value) || 7 })} />
                <small>{signed(dm(effectiveScore(stat)))}</small>
              </label>
            ))}
          </div>
          <h4>
            {major} skills <small className="hint">choose 4 ({majorSkills.length} chosen)</small>
          </h4>
          {picker(majorRecord, majorSkills, setMajorSkills, 4, "major")}
          {minor !== major ? (
            <>
              <h4>
                {minor} skills <small className="hint">choose 2 ({minorSkills.length} chosen)</small>
              </h4>
              {picker(minorRecord, minorSkills, setMinorSkills, 2, "minor")}
            </>
          ) : null}
          <p className="hint" data-wizard-tricks title={GM("A new crew member has no Marks: the GM awards them in play, and each teaches one of these")}>
            Tricks to learn with Marks later:{" "}
            {[majorRecord, minor !== major ? minorRecord : undefined]
              .filter((item): item is TableRecord => Boolean(item))
              .map((item) => `${item.name}: ${(pathTricks(item.data) as { name: string }[]).map((trick) => trick.name).join(", ") || "none"}`)
              .join(" · ")}
          </p>
          <h4>
            Starting gear <small className="hint">the {major} kit, and what you buy with its credits</small>
          </h4>
          <p className="hint">Kit: {kitFor(majorRecord).map(([item, count]) => `${count > 1 ? `${count} x ` : ""}${item}`).join(", ") || "none"}</p>
          <p className="cc-inline">
            Credits {purse} · spent {spent} · <b data-coin-left={left}>{left} cr left</b>
          </p>
          <input aria-label="Shop search" placeholder="Search the shop" value={search} onChange={(event) => setSearch(event.target.value)} />
          <ul className="life-shop">
            {wares
              .filter((item) => item.name.toLowerCase().includes(search.toLowerCase()))
              .slice(0, 60)
              .map((item) => (
                <li key={item.name}>
                  <span>
                    {item.name} <small className="hint">{item.price} cr{item.kind ? ` · ${item.kind}` : ""}</small>
                  </span>
                  {cart[item.name] ? <b>x{cart[item.name]}</b> : null}
                  <button type="button" aria-label={`Buy ${item.name}`} disabled={item.price > left} onClick={() => setCart({ ...cart, [item.name]: (cart[item.name] ?? 0) + 1 })}>
                    Buy
                  </button>
                  {cart[item.name] ? (
                    <button type="button" aria-label={`Return ${item.name}`} onClick={() => setCart(Object.fromEntries(Object.entries({ ...cart, [item.name]: cart[item.name] - 1 }).filter(([, count]) => count > 0)))}>
                      Return
                    </button>
                  ) : null}
                </li>
              ))}
          </ul>
        </div>
      )}
      {problem ? <p className="error">{problem}</p> : null}
    </section>
  );
}
