import { useState } from "react";
import type { useHostRolls } from "./hostRolls";
import type { TableRecord } from "../session/useSession";
import { SKILLS, SPREAD, STAT_NAMES, STATS, dm, signed, skillKey, skillList } from "../../shared/astra/rules.mjs";
import { CAREERS, LIFE_EVENTS, MISHAPS } from "../../shared/astra/lifepath.mjs";

type Row = Record<string, unknown>;
const rows = (node: unknown): [string, Row][] =>
  node && typeof node === "object" ? Object.entries(node as Record<string, unknown>).filter((entry): entry is [string, Row] => Boolean(entry[1]) && typeof entry[1] === "object") : [];
export const num = (value: unknown) => (Number.isFinite(Number(value)) ? Number(value) : 0);

type LifepathStage = "setup" | "choose-career" | "term-train" | "term-survive" | "term-event" | "term-advance" | "term-continue" | "muster" | "shop";

export type CareerSpec = (typeof CAREERS)[keyof typeof CAREERS];

export const kitFor = (pathRec?: TableRecord): [string, number][] => {
  const option = rows(pathRec?.data.startingequipmentlist)[0]?.[1];
  return rows(option?.items).map(([, item]) => [String(item.name), num(item.count) || 1]);
};

type LifepathInput = {
  people: string;
  origin: string;
  peopleRecord?: TableRecord;
  originRecord?: TableRecord;
  paths: TableRecord[];
  effectiveScore: (stat: string) => number;
  hostRoll: ReturnType<typeof useHostRolls>;
  setRolling: (rolling: boolean) => void;
  setCart: (items: Record<string, number>) => void;
};

// Keep the career history and pending term alive when switching build modes.
export function useAstraLifepath({
  people, origin, peopleRecord, originRecord, paths, effectiveScore, hostRoll, setRolling, setCart,
}: LifepathInput) {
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

  return {
    stage, setStage, age, lpScores, lpSkills, lpCredits, lpShipShares, lpGear, lpContacts, lpLog,
    termCount, currentCareer, careerHistory, rank, benefitRolls, cashRollsUsed, lastOutcome,
    startLifepath, enlistCareer, rollTraining, rollSurvival, rollLifeEvent, rollAdvancement, continueSameCareer, rollBenefit,
  };
}
