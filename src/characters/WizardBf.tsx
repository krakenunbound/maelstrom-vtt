import { useEffect, useMemo, useState } from "react";
import type { Session } from "../session/useSession";
import { useHostRolls } from "./hostRolls";
import { randomizeBio } from "./bioRandom";
import { priceOf } from "../../shared/shop.mjs";
import * as R from "../../shared/bfrpg/rules.mjs";

type Cls = { key: string; name: string; prime?: string; die: number; parts?: string[] };
type Race = { key: string; name: string; classes: string[]; min: Record<string, number>; max: Record<string, number> };
const CLASSES = R.CLASSES as unknown as Record<string, Cls>;
const RACES = R.RACES as unknown as Record<string, Race>;
const STATS = R.STATS as string[];
const SHORT = R.SHORT as Record<string, string>;
const num = (value: unknown) => (Number.isFinite(Number(value)) ? Number(value) : 0);
const titled = (word: string) => word[0].toUpperCase() + word.slice(1);
const signed = (n: number) => R.signed(n) as string;

// The Basic Fantasy character wizard, the book's own procedure (How to
// Create a Player Character): 3d6 for each ability in order (the host's dice,
// in chat); a race whose limits the scores meet; a class the race may take
// with its Prime Requisite of 9; the class's hit die + Constitution (at
// least 1); 3d6 x 10 gp; the shop (what the class may wear and wield); a
// Magic-User's first spell (with Read Magic); name and alignment.
// A typed score: kept as typed (saved once it is 3-18), then held to 3-18 when the box is left or Enter is pressed.
function ScoreInput({ stat, value, onSave }: { stat: string; value: number | undefined; onSave: (value: number) => void }) {
  const [draft, setDraft] = useState<string | null>(null);
  const type = (typed: string) => {
    setDraft(typed);
    const score = Number(typed);
    if (typed.trim() !== "" && Number.isInteger(score) && score >= 3 && score <= 18) onSave(score);
  };
  const save = () => {
    if (draft === null) return;
    if (draft.trim() !== "") onSave(Math.max(3, Math.min(18, Math.round(Number(draft)) || 3)));
    setDraft(null);
  };
  return <input type="number" min={3} max={18} value={draft ?? value ?? ""} aria-label={`${stat} score`} data-score={stat} onChange={(event) => type(event.target.value)} onBlur={save} onKeyDown={(event) => event.key === "Enter" && !event.nativeEvent.isComposing && save()} />;
}

const BF_METHODS = [
  { id: "3d6order", label: "3d6 in order (no swapping)", formula: "3d6", arrange: false, manual: false },
  { id: "3d6", label: "3d6, allow swapping", formula: "3d6", arrange: true, manual: false },
  { id: "4d6order", label: "4d6 drop lowest, in order", formula: "4d6dl1", arrange: false, manual: false },
  { id: "4d6", label: "4d6 drop lowest, allow swapping", formula: "4d6dl1", arrange: true, manual: false },
  { id: "manual", label: "Manual entry", formula: "", arrange: false, manual: true },
] as const;

export function WizardBf({ session, onDone }: { session: Session; onDone: (id: string | null) => void }) {
  const records = Object.values(session.records);
  const hostRoll = useHostRolls(session, (label) => `[CHARGEN] ${label}`);
  const wizardBfOpts = session.options.wizardBf ?? { methods: BF_METHODS.map((m) => m.id), rollLock: false, maxHpFirstLevel: false };
  const allowedMethods = useMemo(() => {
    const picked = BF_METHODS.filter((m) => wizardBfOpts.methods.includes(m.id));
    return picked.length ? picked : [BF_METHODS[0]];
  }, [wizardBfOpts.methods]);
  const [method, setMethod] = useState<string>(() => allowedMethods[0].id);
  const [rolledOnce, setRolledOnce] = useState(false);
  const [pickedStat, setPickedStat] = useState<string | null>(null);
  const [scores, setScores] = useState<Record<string, number>>({});
  const methodRow = allowedMethods.find((m) => m.id === method) ?? allowedMethods[0];
  useEffect(() => {
    if (!allowedMethods.some((m) => m.id === method)) setMethod(allowedMethods[0].id);
  }, [allowedMethods, method]);
  const [rolling, setRolling] = useState("");
  const [race, setRace] = useState("human");
  const [cls, setCls] = useState("fighter");
  const [hpRoll, setHpRoll] = useState(0);
  const [gold, setGold] = useState(0);
  const [cart, setCart] = useState<Record<string, number>>({});
  const [search, setSearch] = useState("");
  const [spell, setSpell] = useState("");
  const [name, setName] = useState("");
  const [alignment, setAlignment] = useState("Neutral");
  const [problem, setProblem] = useState("");
  const [busy, setBusy] = useState(false);
  const rolled = STATS.every((stat) => num(scores[stat]) >= 3);
  const raceProblems = rolled ? (R.raceProblems(race, scores) as string[]) : [];
  const classProblems = rolled ? (R.classProblems(cls, race, scores) as string[]) : [];
  const die = R.hitDie(cls, race) as number;
  const con = R.abilityBonus(num(scores.constitution) || 10) as number;
  const hp = hpRoll ? Math.max(1, hpRoll + con) : 0;
  const caster = R.casterOf(cls) as { kind: string } | null;
  const wares = useMemo(
    () =>
      records
        .filter((item) => item.type === "item" && !/magic/i.test(String(item.data.subtype ?? "") + String(item.data.type ?? "")))
        .map((item) => ({ name: item.name, price: priceOf(item.data.cost), kind: String(item.data.type ?? ""), data: item.data }))
        .filter((item): item is { name: string; price: number; kind: string; data: Record<string, unknown> } => item.price !== null && item.price > 0)
        .sort((a, b) => a.kind.localeCompare(b.kind) || a.name.localeCompare(b.name)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [session.records],
  );
  const firstSpells = useMemo(
    () =>
      records
        .filter((item) => item.type === "spell" && num(item.data.magicuser) === 1 && item.name !== "Read Magic")
        .map((item) => item.name)
        .sort(),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [session.records],
  );
  const purse = gold * 100;
  const spent = Object.entries(cart).reduce((sum, [ware, count]) => sum + (wares.find((item) => item.name === ware)?.price ?? 0) * count, 0);
  const left = purse - spent;
  const money = (copper: number) => `${Math.floor(copper / 100)} gp${copper % 100 ? ` ${Math.floor((copper % 100) / 10)} sp${copper % 10 ? ` ${copper % 10} cp` : ""}` : ""}`;
  const maxFirstHp = Boolean(wizardBfOpts.maxHpFirstLevel);
  useEffect(() => {
    if (maxFirstHp) setHpRoll(die);
  }, [maxFirstHp, die, cls]);
  const rollAbilities = async () => {
    if (methodRow.manual) return;
    if (wizardBfOpts.rollLock && rolledOnce) return;
    setRolling("abilities");
    setPickedStat(null);
    setScores({});
    try {
      const rolls = await Promise.all(STATS.map((stat) => hostRoll(methodRow.formula, `${titled(stat)} (${methodRow.label})`)));
      const next: Record<string, number> = {};
      STATS.forEach((stat, index) => {
        next[stat] = rolls[index].total;
      });
      setScores(next);
      setRolledOnce(true);
    } finally {
      setRolling("");
    }
  };
  const swapStat = (stat: string) => {
    if (!methodRow.arrange || !scores[stat]) return;
    if (pickedStat && pickedStat !== stat) {
      setScores((current) => ({ ...current, [pickedStat]: current[stat], [stat]: current[pickedStat] }));
      setPickedStat(null);
    } else setPickedStat(pickedStat === stat ? null : stat);
  };
  const rollHp = async () => {
    setRolling("hp");
    try {
      setHpRoll((await hostRoll(`1d${die}`, `${CLASSES[cls].name} hit die`)).total);
    } finally {
      setRolling("");
    }
  };
  const rollGold = async () => {
    setRolling("gold");
    try {
      setGold((await hostRoll("3d6", "Starting gold (3d6 x 10 gp)")).total * 10);
      setCart({});
    } finally {
      setRolling("");
    }
  };
  const ready = rolled && !raceProblems.length && !classProblems.length && hpRoll > 0 && gold > 0 && (!caster || caster.kind !== "arcane" || Boolean(spell));
  const finish = async () => {
    setBusy(true);
    setProblem("");
    try {
      const id = await session.buildCharacter({ name: name || "Adventurer", race, class: cls, abilities: scores, hpRoll, gold, buy: Object.entries(cart), spells: spell ? [spell] : [], alignment });
      onDone(id);
    } catch (error) {
      setProblem(error instanceof Error ? error.message : String(error));
    } finally {
      setBusy(false);
    }
  };
  const allowedClasses = RACES[race].classes;
  return (
    <section className="wizard-5e cc-panel wizard-bf" aria-label="Basic Fantasy character wizard" data-wizard="bfrpg">
      <header className="cc-row">
        <b>New Basic Fantasy character</b>
        <span className="me-spacer" />
        <button type="button" className="ghost" onClick={() => onDone(null)}>
          Cancel
        </button>
        <button type="button" data-action="wizard-finish" disabled={busy || !ready} title={ready ? "Make the character" : "Roll the abilities, the hit die and the gold; a race and class the scores allow; a Magic-User's first spell"} onClick={() => void finish()}>
          Finish
        </button>
      </header>

      <h4>
        1. Abilities{" "}
        <select value={method} disabled={wizardBfOpts.rollLock && rolledOnce} aria-label="Ability method" onChange={(event) => (setMethod(event.target.value), setScores({}), setPickedStat(null))}>
          {allowedMethods.map((item) => (
            <option key={item.id} value={item.id}>
              {item.label}
            </option>
          ))}
        </select>{" "}
        {!methodRow.manual ? (
          <button type="button" className="ghost" data-action="roll-abilities" disabled={Boolean(rolling) || (wizardBfOpts.rollLock && rolledOnce)} onClick={() => void rollAbilities()}>
            {wizardBfOpts.rollLock && rolledOnce ? "Rolled (locked)" : rolled ? "Roll again" : `Roll ${methodRow.formula}`}
          </button>
        ) : null}
        <small className="hint">{methodRow.manual ? "Type scores (3–18)." : methodRow.arrange ? "Click two scores to swap them." : "In order: scores stay where they fall."}</small>
      </h4>
      <div className="wizard-5e-scores">
        {STATS.map((stat) => (
          <label key={stat}>
            {SHORT[stat]}
            {methodRow.manual ? (
              <ScoreInput stat={stat} value={scores[stat]} onSave={(value) => setScores((current) => ({ ...current, [stat]: value }))} />
            ) : (
              <button type="button" className={pickedStat === stat ? "ghost on" : "ghost"} data-score={stat} disabled={!methodRow.arrange || !scores[stat]} onClick={() => swapStat(stat)} title={methodRow.arrange ? "Click two scores to swap" : "In order"}>
                {scores[stat] ?? "—"}
              </button>
            )}
            <small>{scores[stat] ? signed(R.abilityBonus(scores[stat]) as number) : ""}</small>
          </label>
        ))}
      </div>

      <div className="wizard-5e-grid">
        <label>
          2. Race
          <select value={race} aria-label="Race" onChange={(event) => setRace(event.target.value)}>
            {(R.RACE_ORDER as string[]).map((key) => {
              const why = rolled ? (R.raceProblems(key, scores) as string[]) : [];
              return (
                <option key={key} value={key} disabled={why.length > 0}>
                  {RACES[key].name}
                  {why.length ? ` (${why[0]})` : ""}
                </option>
              );
            })}
          </select>
        </label>
        <label>
          3. Class
          <select value={cls} aria-label="Class" onChange={(event) => {
            const nextCls = event.target.value;
            setCls(nextCls);
            setHpRoll(maxFirstHp ? (R.hitDie(nextCls, race) as number) : 0);
            setCart({});
          }}>
            {(R.CLASS_ORDER as string[]).map((key) => {
              const why = R.classProblems(key, race, rolled ? scores : Object.fromEntries(STATS.map((stat) => [stat, 18]))) as string[];
              return (
                <option key={key} value={key} disabled={why.length > 0 || !allowedClasses.includes(key)}>
                  {CLASSES[key].name}
                  {why.length ? ` (${why[0]})` : ""}
                </option>
              );
            })}
          </select>
        </label>
        <label>
          Alignment
          <select value={alignment} aria-label="Alignment" onChange={(event) => setAlignment(event.target.value)}>
            {(R.ALIGNMENTS as string[]).map((item) => (
              <option key={item}>{item}</option>
            ))}
          </select>
        </label>
        <label>
          Name{" "}
          <span className="ccw-inline-roll">
            <input value={name} onChange={(event) => setName(event.target.value)} aria-label="Character name" />
            <button
              type="button"
              className="ccw-step"
              title="Randomize name & alignment"
              onClick={() => {
                const bio = randomizeBio({ race: RACES[race]?.name ?? "Human", allowedAlignments: R.ALIGNMENTS as string[] });
                setName(bio.name);
                setAlignment(bio.alignment);
              }}
            >
              🎲
            </button>
          </span>
        </label>
      </div>
      {[...raceProblems, ...classProblems].map((text) => (
        <p key={text} className="error" data-problem>
          {text}
        </p>
      ))}

      <h4>
        4. Hit points <small className="hint">the {CLASSES[cls].name}'s d{die} + Constitution ({signed(con)}), at least 1</small>{" "}
        {maxFirstHp ? (
          <small className="hint">(Full hit die at 1st level: {die})</small>
        ) : (
          <button type="button" className="ghost" data-action="roll-hp" disabled={Boolean(rolling) || !rolled} onClick={() => void rollHp()}>
            {rolling === "hp" ? "Rolling…" : `Roll d${die}`}
          </button>
        )}{" "}
        {hpRoll ? <b data-hp={hp}>{hp} hit points</b> : null}
      </h4>

      {caster?.kind === "arcane" ? (
        <label className="cc-inline">
          5. First spell <small className="hint">a Magic-User knows Read Magic and one more 1st-level spell (the GM may choose it)</small>
          <select value={spell} aria-label="First spell" onChange={(event) => setSpell(event.target.value)}>
            <option value="">Choose…</option>
            {firstSpells.map((item) => (
              <option key={item}>{item}</option>
            ))}
          </select>
        </label>
      ) : null}

      <h4>
        6. Money and equipment <small className="hint">3d6 x 10 gp; buy what the class and race may use</small>{" "}
        <button type="button" className="ghost" data-action="roll-gold" disabled={Boolean(rolling)} onClick={() => void rollGold()}>
          {gold ? "Roll again" : "Roll 3d6 x 10 gp"}
        </button>
      </h4>
      <p className="cc-inline">
        Gold {gold} gp · spent {money(spent)} · <b data-coin-left={left}>{money(Math.max(0, left))} left</b>
      </p>
      {Object.keys(cart).length ? (
        <p className="hint" data-cart>
          Bought: {Object.entries(cart).map(([item, count]) => `${count > 1 ? `${count} x ` : ""}${item}`).join(", ")}
        </p>
      ) : null}
      <input aria-label="Shop search" placeholder="Search the equipment" value={search} onChange={(event) => setSearch(event.target.value)} />
      <ul className="life-shop">
        {wares
          .filter((item) => item.name.toLowerCase().includes(search.toLowerCase()))
          .slice(0, 80)
          .map((item) => {
            const why = R.itemProblem(item.data, cls, race) as string;
            return (
              <li key={item.name} title={why || undefined}>
                <span>
                  {item.name} <small className="hint">{money(item.price)} · {item.kind}{why ? ` · ${why}` : ""}</small>
                </span>
                {cart[item.name] ? <b>x{cart[item.name]}</b> : null}
                <button type="button" aria-label={`Buy ${item.name}`} disabled={!gold || item.price > left || Boolean(why)} onClick={() => setCart({ ...cart, [item.name]: (cart[item.name] ?? 0) + 1 })}>
                  Buy
                </button>
                {cart[item.name] ? (
                  <button type="button" aria-label={`Return ${item.name}`} onClick={() => setCart(Object.fromEntries(Object.entries({ ...cart, [item.name]: cart[item.name] - 1 }).filter(([, count]) => count > 0)))}>
                    Return
                  </button>
                ) : null}
              </li>
            );
          })}
      </ul>
      {wares.length === 0 ? <p className="hint">No equipment yet: the GM makes the Basic Fantasy Player's Handbook active (Modules).</p> : null}
      {problem ? <p className="error">{problem}</p> : null}
    </section>
  );
}
