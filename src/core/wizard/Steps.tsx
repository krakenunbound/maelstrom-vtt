import { useState, type ReactNode } from "react";
import type { WizardPart, WizardStep } from "../../../shared/rulesets/types";
import { rollWizardScore } from "../../../shared/rulesets/wizardRoll.mjs";
import { at, holds, num, type Row } from "../sheet/context";
import { listOf, rowFor, tablesOf, useWizard, type WizardContext } from "./context";

// The wizard's parts (docs/core-ui-design.md 4.2, as built in 7.8). Each
// writes into the spec at its `into`; a roll button is the host's dice and is
// greyed while a roll is out and once its result is in.

// A game's own logic a part names (a Ref): how a table's result names a record, money a choice brings, the build.
export type WizardFunctions = {
  picks: Record<string, (total: number, names: string[], text: string) => string | undefined>;
  bonuses: Record<string, (spec: Row, wizard: WizardContext) => number>;
  builds: Record<string, (spec: Row, wizard: WizardContext) => Record<string, unknown> | null>;
};
export type Ware = { name: string; price: number; kind: string };

// "{value}", "{label}" and the like, filled in.
const words = (template: string, values: Record<string, unknown>) => template.replace(/\{([a-z]+)\}/g, (whole, key: string) => (key in values ? String(values[key] ?? "") : whole));
// A text with "{path}" values, as separate text nodes (the literal words and each value), as JSX writes them.
function pieces(template: string, read: (path: string) => unknown): string[] {
  const out: string[] = [];
  template.split(/(\{[^{}]+\})/).forEach((piece, index) => {
    if (index % 2 === 0) {
      if (piece) out.push(piece);
      return;
    }
    const value = read(piece.slice(1, -1));
    out.push(typeof value === "string" || typeof value === "number" ? String(value) : listOf(value).join(", "));
  });
  return out;
}
const scopeOf = (wizard: WizardContext) => ({ data: wizard.spec });

// The step: its number and title (and the words its condition adds), then its parts.
// A step with nothing to show (an optional choice the books have nothing for: no sample characters) is left out.
export function stepShows(step: WizardStep, wizard: WizardContext) {
  return step.parts.some(
    (part) =>
      holds(part.when, scopeOf(wizard), { gm: false, editable: true }) &&
      !(part.kind === "choose-record" && part.optional && !wizard.recordsOf(part.fromType).length) &&
      !(part.kind === "choose-records" && part.optional && !wizard.recordsOf(part.fromType).length) &&
      !(part.kind === "shop" && !wizard.recordsOf(part.fromType).length),
  );
}

export function StepView({ step, number, functions }: { step: WizardStep; number: number; functions: WizardFunctions }) {
  const wizard = useWizard();
  return (
    <>
      <h4>
        {`${number}. ${step.title}`}
        {step.more ? (holds(step.more.when, scopeOf(wizard), { gm: false, editable: true }) ? step.more.text : "") : null}
      </h4>
      {step.parts.map((part, index) => (
        <WizardPartView key={index} part={part} functions={functions} />
      ))}
    </>
  );
}

export function WizardPartView({ part, functions }: { part: WizardPart; functions: WizardFunctions }) {
  const wizard = useWizard();
  if (!holds(part.when, scopeOf(wizard), { gm: false, editable: true })) return null;
  const { busy, get, set, roll } = wizard;
  switch (part.kind) {
    case "row":
      return (
        <div className="cc-inline">
          {part.parts.map((inner, index) => (
            <WizardPartView key={index} part={inner} functions={functions} />
          ))}
        </div>
      );
    case "choose-record": {
      const options = wizard.recordsOf(part.fromType);
      // An optional choice the books have nothing for (no sample characters) is not shown.
      if (part.optional && !options.length) return null;
      const reset = Object.fromEntries((part.resets ?? []).map((path) => [path, undefined]));
      const pick = part.roll ? functions.picks[part.roll.pick] : undefined;
      return (
        <div className="cc-inline">
          <select value={String(get(part.into) ?? "")} aria-label={part.aria} onChange={(event) => set({ [part.into]: event.target.value, ...reset })}>
            <option value="">{part.placeholder}</option>
            {options.map((item) => (
              <option key={item.id}>{item.name}</option>
            ))}
          </select>
          {part.roll ? (
            <button
              type="button"
              data-action={part.roll.hook}
              disabled={busy}
              title={part.roll.title}
              onClick={() =>
                void roll(part.roll!.formula, part.roll!.label).then((total) => {
                  if (!total || !pick) return;
                  const name = pick(total, options.map((item) => item.name), wizard.lookup(part.roll!.table, total));
                  if (name) set({ [part.into]: name, ...reset });
                })
              }
            >
              {part.roll.button}
            </button>
          ) : null}
        </div>
      );
    }
    case "choose-records": {
      const options = wizard.recordsOf(part.fromType);
      if (part.optional && !options.length) return null;
      const rawSelected = get(part.into);
      const selected = Array.isArray(rawSelected) ? rawSelected.map(String).filter(Boolean) : listOf(rawSelected);
      const min = Math.max(0, part.min ?? 0);
      const max = part.max ?? options.length;
      const toggle = (name: string) => {
        const has = selected.includes(name);
        if (has) set({ [part.into]: selected.filter((item) => item !== name) });
        else if (selected.length < max) set({ [part.into]: [...selected, name] });
      };
      return (
        <div className="wiz-multi" data-wiz-multi={part.into} role="group" aria-label={part.aria ?? part.label ?? part.into}>
          <div className="wiz-multi-head">
            {part.label ? <b>{part.label}</b> : null}
            <small className="hint">
              {selected.length} / {max} selected{min > 0 ? ` (min ${min})` : ""}
            </small>
          </div>
          <div className="wiz-multi-list">
            {options.map((item) => {
              const checked = selected.includes(item.name);
              const blocked = !checked && selected.length >= max;
              return (
                <label key={item.id} className={`wiz-multi-item${checked ? " on" : ""}${blocked ? " disabled" : ""}`}>
                  <input type="checkbox" checked={checked} disabled={busy || blocked} onChange={() => toggle(item.name)} />
                  <span>{item.name}</span>
                </label>
              );
            })}
          </div>
        </div>
      );
    }
    case "allocate-points": {
      const bag = (get(part.into) ?? {}) as Record<string, number>;
      const defaultStart = part.start ?? 0;
      const defaultMin = part.min ?? defaultStart;
      const defaultMax = part.max ?? 10;
      const valOf = (stat: (typeof part.stats)[number]) => {
        const raw = bag[stat.key];
        return Number.isFinite(Number(raw)) ? Number(raw) : (stat.start ?? defaultStart);
      };
      const spent = part.stats.reduce((sum, stat) => sum + (valOf(stat) - (stat.start ?? defaultStart)), 0);
      const left = part.budget - spent;
      const bump = (stat: (typeof part.stats)[number], delta: number) => {
        const min = stat.min ?? defaultMin;
        const max = stat.max ?? defaultMax;
        const cur = valOf(stat);
        const next = cur + delta;
        if (next < min || next > max) return;
        if (delta > 0 && left < delta) return;
        const nextBag: Record<string, number> = {};
        for (const s of part.stats) nextBag[s.key] = s.key === stat.key ? next : valOf(s);
        set({ [part.into]: nextBag });
      };
      return (
        <div className="wiz-alloc" data-wiz-alloc={part.into}>
          <div className="wiz-alloc-head">
            {part.label ? <b>{part.label}</b> : null}
            <span className={left === 0 ? "wiz-alloc-left done" : "wiz-alloc-left"} data-points-left={left}>
              Points left: <b>{left}</b> / {part.budget}
            </span>
          </div>
          <div className="wiz-alloc-grid">
            {part.stats.map((stat) => {
              const cur = valOf(stat);
              const min = stat.min ?? defaultMin;
              const max = stat.max ?? defaultMax;
              return (
                <div key={stat.key} className="wiz-alloc-row" data-alloc-stat={stat.key}>
                  <span>{stat.label}</span>
                  <span className="cc-stepper">
                    <button type="button" className="cc-stepper-btn" disabled={busy || cur <= min} aria-label={`Decrease ${stat.label}`} onClick={() => bump(stat, -1)}>
                      −
                    </button>
                    <span className="cc-stepper-val">{cur}</span>
                    <button type="button" className="cc-stepper-btn" disabled={busy || cur >= max || left <= 0} aria-label={`Increase ${stat.label}`} onClick={() => bump(stat, 1)}>
                      +
                    </button>
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      );
    }
    case "text": {
      const value = String(get(part.into) ?? "");
      // The choices: fixed ones (an alignment), or a list on a chosen record (a background's names).
      const list = part.options ? (part.options.values ?? listOf(at(wizard.chosen(part.options.record ?? "")?.data, part.options.list ?? ""))) : [];
      return (
        <label className="cc-inline">
          {part.label}
          {part.options ? (
            <select value={value} aria-label={part.aria} onChange={(event) => set({ [part.into]: event.target.value })}>
              <option value="">{part.placeholder}</option>
              {list.map((item) => (
                <option key={item}>{item}</option>
              ))}
            </select>
          ) : null}
          {part.free ? <input value={value} aria-label={part.free.aria} placeholder={part.free.placeholder} onChange={(event) => set({ [part.into]: event.target.value })} /> : null}
        </label>
      );
    }
    case "record-tables": {
      const record = wizard.chosen(part.record);
      const results = (get(part.into) ?? {}) as Row;
      return (
        <>
          {tablesOf(record, part.path).map((table, index) => {
            const row = rowFor(table, results[index]);
            return (
              <div key={table.name} className={part.className} {...(part.attr ? { [`data-${part.attr}`]: index } : {})}>
                <b>{table.name}</b>{" "}
                <button
                  type="button"
                  data-action={`${part.hook}${index}`}
                  disabled={busy || Boolean(results[index])}
                  onClick={() => void roll(part.formula, words(part.label, { record: record?.name, table: table.name })).then((total) => total && set((now) => ({ [part.into]: { ...((now[part.into] ?? {}) as Row), [index]: total } })))}
                >
                  {results[index] ? words(part.done, { value: results[index] }) : part.button}
                </button>
                {row ? <p className="hint">{row.text}</p> : null}
              </div>
            );
          })}
        </>
      );
    }
    case "roll": {
      const value = get(part.into);
      return (
        <button type="button" data-action={part.hook} disabled={busy || Boolean(value)} title={part.title} onClick={() => void roll(part.formula, part.label).then((total) => total && set({ [part.into]: part.table ? wizard.lookup(part.table, total) : total }))}>
          {value && part.done ? words(part.done, { value }) : part.button}
        </button>
      );
    }
    case "roll-table": {
      const value = (get(part.into) ?? {}) as Row;
      return (
        <button
          type="button"
          data-action={part.hook}
          disabled={busy || part.rows.every((row) => value[row.key])}
          title={part.title}
          onClick={() =>
            void wizard.many(async (roller) => {
              const out: Record<string, string> = {};
              for (const row of part.rows) out[row.key] = wizard.lookup(words(part.table, { key: row.key }), await roller(part.formula, words(part.label, { label: row.label })));
              set({ [part.into]: out });
            })
          }
        >
          {part.button}
        </button>
      );
    }
    case "roll-stats":
      return <RollStats part={part} />;
    case "check":
      return (
        <label className="cc-inline" title={part.title}>
          <input type="checkbox" checked={Boolean(get(part.into))} onChange={(event) => set({ [part.into]: event.target.checked })} />
          {` ${part.label}`}
        </label>
      );
    case "shop":
      return <Shop part={part} functions={functions} />;
    case "hint": {
      let text: ReactNode;
      if (part.join) {
        const values = (get(part.join.path) ?? {}) as Row;
        text = part.join.rows.map((row) => words(part.join!.text, { label: row.label, value: values[row.key] })).join(part.join.sep);
      } else if (part.record) {
        const record = wizard.chosen(part.record);
        if (!record) return null;
        text = pieces(part.text ?? "", (path) => at(record.data, path));
      } else text = pieces(part.text ?? "", get);
      return (
        <p className="hint" {...(part.attr ? { [`data-${part.attr}`]: true } : {})}>
          {text}
        </p>
      );
    }
  }
}

// Scores rolled in order, then (once) two of them swapped.
function RollStats({ part }: { part: Extract<WizardPart, { kind: "roll-stats" }> }) {
  const { busy, get, set, many } = useWizard();
  const scores = get(part.into) as Record<string, number> | undefined;
  const [swapped, setSwapped] = useState(false);
  const [swapA, setSwapA] = useState(part.swap?.start[0] ?? "");
  const [swapB, setSwapB] = useState(part.swap?.start[1] ?? "");
  if (part.typed) {
    const { min, max } = part.typed;
    return (
      <div className="cc-inline" data-wizard-typed-scores>
        {part.stats.map((stat) => (
          <label key={stat.key} className="cc-box" data-wizard-score={stat.key}>
            {stat.short}{" "}
            <input
              type="number"
              min={min}
              max={max}
              aria-label={stat.label}
              value={scores?.[stat.key] ?? ""}
              onChange={(event) => {
                const n = Math.max(min, Math.min(max, Math.round(Number(event.target.value))));
                set({ [part.into]: { ...(scores ?? {}), [stat.key]: Number.isFinite(n) ? n : min } });
              }}
              style={{ width: "4.5rem" }}
            />
          </label>
        ))}
      </div>
    );
  }
  return (
    <>
      <button
        type="button"
        data-action={part.hook}
        disabled={busy || Boolean(scores)}
        title={part.title}
        onClick={() =>
          void many(async (roller) => {
            const out: Record<string, number> = {};
            for (const stat of part.stats) {
              out[stat.key] = await rollWizardScore(part, stat, roller);
            }
            set({ [part.into]: out });
          })
        }
      >
        {part.button}
      </button>
      {scores
        ? part.stats.map((stat) => (
            <span key={stat.key} className="cc-box" data-wizard-score={stat.key}>
              {stat.short} <b>{scores[stat.key]}</b>
            </span>
          ))
        : null}
      {scores && part.swap && !swapped ? (
        <span className="cc-inline" title={part.swap.title}>
          <select aria-label={part.swap.aria[0]} value={swapA} onChange={(event) => setSwapA(event.target.value)}>
            {part.stats.map((stat) => (
              <option key={stat.key} value={stat.key}>
                {stat.short}
              </option>
            ))}
          </select>
          ↔
          <select aria-label={part.swap.aria[1]} value={swapB} onChange={(event) => setSwapB(event.target.value)}>
            {part.stats.map((stat) => (
              <option key={stat.key} value={stat.key}>
                {stat.short}
              </option>
            ))}
          </select>
          <button type="button" data-action={part.swap.hook} disabled={swapA === swapB} onClick={() => (set({ [part.into]: { ...scores, [swapA]: scores[swapB], [swapB]: scores[swapA] } }), setSwapped(true))}>
            {part.swap.button}
          </button>
        </span>
      ) : null}
    </>
  );
}

// What a shop holds and what its buyer has left: the purse rolled (plus what a choice brings), less the cart.
export function moneyOf(part: Extract<WizardPart, { kind: "shop" }>, wizard: WizardContext, functions: WizardFunctions, wares: Ware[]) {
  const gold = num(wizard.get(part.gold.into));
  const bonus = part.gold.bonus ? (functions.bonuses[part.gold.bonus]?.(wizard.spec, wizard) ?? 0) : 0;
  const cart = (wizard.get(part.into) ?? {}) as Record<string, number>;
  const purse = gold + bonus;
  const spent = Object.entries(cart).reduce((sum, [ware, count]) => sum + (wares.find((item) => item.name === ware)?.price ?? 0) * count, 0);
  return { gold, bonus, cart, purse, spent, left: purse - spent };
}

function Shop({ part, functions }: { part: Extract<WizardPart, { kind: "shop" }>; functions: WizardFunctions }) {
  const wizard = useWizard();
  const { busy, set, roll } = wizard;
  const wares = wizard.wares[part.into] ?? [];
  const { gold, bonus, cart, purse, spent, left } = moneyOf(part, wizard, functions, wares);
  const [search, setSearch] = useState("");
  const unit = part.price.unit;
  return (
    <>
      <div className="cc-inline">
        <button type="button" data-action={part.gold.hook} disabled={busy || Boolean(gold)} title={part.gold.title} onClick={() => void roll(part.gold.formula, part.gold.label).then((total) => total && set({ [part.gold.into]: total }))}>
          {gold && part.gold.done ? words(part.gold.done, { value: gold }) : part.gold.button}
        </button>
        <span>
          Purse {purse}
          {` ${unit}`}
          {bonus && part.gold.bonusText ? words(part.gold.bonusText, { value: bonus }) : ""} · spent {spent} · <b data-coin-left={left}>
            {left}
            {` ${unit} left`}
          </b>
        </span>
      </div>
      <input aria-label={part.search.aria} placeholder={part.search.placeholder} value={search} onChange={(event) => setSearch(event.target.value)} />
      <ul className="life-shop">
        {wares
          .filter((item) => item.name.toLowerCase().includes(search.toLowerCase()))
          .slice(0, part.limit)
          .map((item) => (
            <li key={item.name}>
              <span>
                {item.name} <small className="hint">
                  {item.price}
                  {` ${unit}`}
                  {item.kind ? ` · ${item.kind}` : ""}
                </small>
              </span>
              {cart[item.name] ? <b>x{cart[item.name]}</b> : null}
              <button type="button" aria-label={`Buy ${item.name}`} disabled={!gold || item.price > left} onClick={() => set({ [part.into]: { ...cart, [item.name]: (cart[item.name] ?? 0) + 1 } })}>
                Buy
              </button>
              {cart[item.name] ? (
                <button type="button" aria-label={`Return ${item.name}`} onClick={() => set({ [part.into]: Object.fromEntries(Object.entries({ ...cart, [item.name]: cart[item.name] - 1 }).filter(([, count]) => count > 0)) })}>
                  Return
                </button>
              ) : null}
            </li>
          ))}
      </ul>
    </>
  );
}
