import { useEffect, useId, useMemo, useRef, useState, useSyncExternalStore } from "react";
import type { Session, TableRecord } from "../session/useSession";
import { applyKind, applyPlan, openChoices } from "../../shared/dnd5e/apply.mjs";
import { isD20, profileFor } from "../../shared/dnd5e/rules.mjs";
import { entryText } from "../../shared/dnd5e/kits2014.mjs";
import { levelUpWith } from "./LevelUpDialog";
import { tellUser } from "../ui/Ask";

// A Race, Background or Class dropped on a 5E sheet (FG's sheet drop): the wizard's questions for it in a dialog of
// their own (shared/dnd5e/apply.mjs applyPlan: a subrace, skills, languages, tools, ability increases, feats, a kit or
// a Legacy class's starting wealth), each a drop-down offering only what is allowed (one choice cannot take what
// another took); Apply has the host apply it (kraken_character_apply's path), Cancel changes nothing. A class on a
// character that has one is a level in it: the sheet's level up.
type Row = Record<string, unknown>;
type Decision = { id: string; type: string; label: string; options: string[]; feature?: string; adj?: number };
type KitEntry = { name?: string; count: number; kind?: string; label?: string; options?: string[] };
type Plan = { kind: string | null; name: string; decisions: Decision[]; kits: { letter: string; text: string }[]; legacyKit: { included: KitEntry[]; choices: KitEntry[][][] } | null; wealthRoll: string; replaces: string; multiclass: boolean; refused: string; notes: string[] };
type Ask = { session: Session; id: string; recordId: string };
let asking: Ask | null = null;
const listeners = new Set<() => void>();
const changed = () => listeners.forEach((listener) => listener());
const store = { subscribe: (listener: () => void) => (listeners.add(listener), () => void listeners.delete(listener)), current: () => asking };
const num = (value: unknown) => (Number.isFinite(Number(value)) ? Number(value) : 0);

/**
 * A record dropped on a character sheet: a 5E sheet's race, background or class opens its choices here (a class on a
 * character with one is a level up); anything else goes to the host's sheet drop as before.
 */
export function dropOnSheet(session: Session, record: TableRecord, recordId: string) {
  const source = session.records[recordId];
  if (!source || !isD20(record.data as never) || !applyKind(source.type)) return session.dropOnCharacter(record.id, recordId);
  const data = record.data as Row;
  const classes = Object.values((data.packages ?? {}) as Record<string, Row>).filter((pkg) => String(pkg?.packagetype).toLowerCase() === "class");
  if (source.type === "class" && classes.length) {
    // The sheet's Classes: one level more in it, or a level in a new class (multiclass), when a level is due.
    const ready = session.role === "dm" || (num(data.expnext) > 0 && num(data.exp) >= num(data.expnext));
    const maxLevel = profileFor(data as never).maxLevel;
    if (num(data.level) >= maxLevel) return void tellUser(`${record.name} is already level ${maxLevel}.`);
    if (!ready) return void tellUser(`${record.name} needs more experience before a level in ${source.name}.`);
    return levelUpWith(session, record.id, source.name);
  }
  asking = { session, id: record.id, recordId };
  changed();
}

const KIND_LABEL: Record<string, string> = { race: "Race", background: "Background", class: "Class" };

export function ApplyDialog() {
  const ask = useSyncExternalStore(store.subscribe, store.current);
  const dialog = useRef<HTMLDialogElement>(null);
  const own = useId();
  const [choices, setChoices] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");
  const record = ask ? ask.session.records[ask.id] : null;
  const source = ask ? ask.session.records[ask.recordId] : null;
  const lib = useMemo(() => {
    const all = ask ? Object.values(ask.session.records) : [];
    const of = (type: string) => all.filter((item) => item.type === type);
    return { classes: of("class"), species: of("race"), ancestries: of("race_subrace"), backgrounds: of("background"), subclasses: of("class_specialization"), feats: of("feat"), items: of("item"), spells: of("spell") };
  }, [ask]);
  const plan = useMemo(() => (record && source ? (applyPlan(record.data, source, lib, choices) as Plan) : null), [record, source, lib, choices]);
  // The character or the record gone while asking (deleted, a book made inactive): nothing to ask.
  useEffect(() => {
    if (ask && (!record || !source)) close();
  }, [ask, record, source]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    setChoices({});
    setProblem("");
    setBusy(false);
    if (ask && dialog.current && !dialog.current.open) dialog.current.showModal();
    if (!ask && dialog.current?.open) dialog.current.close();
  }, [ask]);
  const close = () => {
    asking = null;
    changed();
  };
  // A choice changed: what it opened before closes (an option's +2 and +1, a subrace's own questions).
  const choose = (item: Decision, value: string) => {
    const next = { ...choices, [item.id]: value };
    const parent = item.id.replace(/:asioption$/, "");
    for (const key of Object.keys(next)) {
      if (key === item.id) continue;
      if (key.startsWith(`${item.id}:`)) delete next[key];
      if (item.type === "asioption" && new RegExp(`^${parent.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}:asi:\\d+$`).test(key)) delete next[key];
      if (item.type === "ancestry" && key.startsWith("species:")) delete next[key];
      if (item.id === "kit" && key.startsWith("kitpick:")) delete next[key];
    }
    setChoices(next);
  };
  // A Legacy kit's pick (kits2014.mjs legacyKitItems keys): another option of a choice drops the old option's picks.
  const pick = (key: string, value: string) =>
    setChoices((now) => {
      const next = Object.fromEntries(Object.entries(now).filter(([other]) => !other.startsWith(`kitpick:${key}:`)));
      return { ...next, [`kitpick:${key}`]: value };
    });
  const open = plan && !plan.refused && !plan.multiclass ? (openChoices(plan, choices) as string[]) : [];
  const ready = Boolean(plan) && !plan?.refused && !plan?.multiclass && open.length === 0 && !busy;
  const go = () => {
    if (!ask || !ready) return;
    setBusy(true);
    setProblem("");
    ask.session
      .content("character-apply", { id: ask.id, recordId: ask.recordId, choices })
      .then(() => close())
      .catch((error: unknown) => setProblem(error instanceof Error ? error.message : String(error)))
      .finally(() => setBusy(false));
  };
  const optionText = (item: Decision, option: string) => {
    if (item.id !== "kit") return option;
    if (option === "wealth") return `Starting wealth (${plan?.wealthRoll} gp, rolled)`;
    if (option === "equipment") return "Starting equipment";
    return `${option}: ${plan?.kits.find((kit) => kit.letter === option)?.text ?? ""}`;
  };
  const legacy = plan?.legacyKit && (plan.kind === "background" || !plan.decisions.some((item) => item.id === "kit") || choices.kit === "equipment") ? plan.legacyKit : null;
  const kindSelect = (entry: KitEntry, key: string) => (
    <select key={key} value={choices[`kitpick:${key}`] ?? ""} aria-label={`Choose ${entry.label}`} data-apply-kitpick={key} onChange={(event) => pick(key, event.target.value)}>
      <option value="">{`Choose ${entry.label}`}</option>
      {(entry.options ?? []).map((option) => (
        <option key={option}>{option}</option>
      ))}
    </select>
  );
  return (
    <dialog ref={dialog} className="level-up-dialog apply-dialog" aria-labelledby={`${own}-title`} onCancel={(event) => (event.preventDefault(), close())} data-apply-dialog>
      {ask && plan && record ? (
        <form method="dialog" onSubmit={(event) => (event.preventDefault(), go())}>
          <h1 id={`${own}-title`}>
            {record.name}: {KIND_LABEL[plan.kind ?? ""] ?? ""} {plan.name}
          </h1>
          {plan.refused ? <p className="apply-problem">{plan.refused}</p> : null}
          {plan.notes.map((note) => (
            <p key={note} className="hint">
              {note}
            </p>
          ))}
          {plan.decisions.map((item, index) => {
            const value = item.options.includes(choices[item.id]) ? choices[item.id] : "";
            return (
              <label key={item.id} className="level-up-row">
                {item.feature ? `${item.feature}: ${item.label}` : item.label}
                <select value={value} onChange={(event) => choose(item, event.target.value)} required autoFocus={index === 0} data-apply-choice={item.id}>
                  <option value="">Choose…</option>
                  {item.options.map((option) => (
                    <option key={option} value={option}>
                      {optionText(item, option)}
                    </option>
                  ))}
                </select>
                {item.options.length === 0 ? <small className="hint">Nothing in the active books.</small> : null}
              </label>
            );
          })}
          {legacy ? (
            <fieldset className="apply-kit" data-apply-legacy-kit>
              <legend>Starting equipment</legend>
              {legacy.included.length ? <p>{legacy.included.map((entry, index) => (entry.kind ? kindSelect(entry, `i${index}`) : <span key={index}>{entryText(entry)} </span>))}</p> : null}
              {legacy.choices.map((choice, index) => {
                const at = choices[`kitpick:c${index}`];
                const option = at !== undefined ? choice[Number(at)] : undefined;
                return (
                  <span key={index} className="level-up-row">
                    <select value={at ?? ""} aria-label={`Choice ${index + 1}`} data-apply-kitpick={`c${index}`} onChange={(event) => pick(`c${index}`, event.target.value)}>
                      <option value="">{`Choice ${index + 1}…`}</option>
                      {choice.map((entries, n) => (
                        <option key={n} value={String(n)}>
                          {entries.map((entry) => entryText(entry)).join(" + ")}
                        </option>
                      ))}
                    </select>
                    {option?.map((entry, n) => (entry.kind ? kindSelect(entry, `c${index}:${n}`) : null))}
                  </span>
                );
              })}
            </fieldset>
          ) : null}
          {plan.kind === "class" && !plan.decisions.some((item) => item.id === "kit") && !legacy && plan.wealthRoll ? <p className="hint">Starting wealth: {plan.wealthRoll} gp, rolled.</p> : null}
          {problem ? (
            <p className="apply-problem" role="alert">
              {problem}
            </p>
          ) : null}
          <div className="level-up-buttons">
            <button type="button" onClick={close}>
              Cancel
            </button>
            <button type="submit" disabled={!ready} title={open.length ? `Still to choose: ${open.join(", ")}` : undefined} data-action="apply-confirm">
              Apply
            </button>
          </div>
        </form>
      ) : null}
    </dialog>
  );
}
