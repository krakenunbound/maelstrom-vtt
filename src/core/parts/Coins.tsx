import { coinWorth } from "../../../shared/party/worth.mjs";
import type { Part } from "../../../shared/rulesets/types";
import { Field } from "../fields/Field";
import { at, num, rows, textOf, useSheet, type Row } from "../sheet/context";
import { rulesetFor } from "../../../shared/rulesets/registry.mjs";

// FG's currency values: what the coins are worth in the first coin, when the GM gave values.
function CoinWorth({ coins }: { coins: { name: string; amount: number }[] }) {
  const sheet = useSheet();
  const options = sheet.session.options;
  const worth = coinWorth(coins, options.currencyInfo);
  const first = (options.currencies?.length ? options.currencies : rulesetFor(sheet.session.ruleset ?? "").party?.currency)?.[0] ?? "";
  return worth === null ? null : (
    <span className="hint coin-worth" data-coin-worth={worth}>
      Worth {worth} {first}
    </span>
  );
}

// The coins (FG's coin list): an amount to type per coin.
export function Coins({ spec }: { spec: Extract<Part, { part: "coins" }> }) {
  const sheet = useSheet();
  const coins = rows(at(sheet.data, spec.path));
  const none = spec.none && !coins.some(([, coin]) => new RegExp(spec.none?.unless ?? "", "i").test(String(coin.name ?? spec.none?.unless)));
  // FG's own currency rows (gems, trade bars, a country's coin): named, counted, taken out again.
  const add = () => {
    const next = coins.reduce((most, [key]) => Math.max(most, Number(key.replace(/\D/g, "")) || 0), 0) + 1;
    const key = `id-${String(next).padStart(5, "0")}`;
    sheet.change(`${spec.path}.${key}.name`, "New coin");
    sheet.change(`${spec.path}.${key}.custom`, 1);
  };
  return (
    <div className={spec.className ?? "five-coins"}>
      {coins.map(([key, coin]) =>
        spec.add && num(coin.custom) ? (
          <span key={key} className="cc-inline coin-own" data-coin-own={String(coin.name ?? "")}>
            <Field value={num(coin.amount)} number editable={sheet.editable} label={`${String(coin.name ?? "Coin")} amount`} onSave={(value) => sheet.change(`${spec.path}.${key}.amount`, Number(value) || 0)} />
            <Field value={String(coin.name ?? "")} editable={sheet.editable} label="Its name" onSave={(value) => sheet.change(`${spec.path}.${key}.name`, String(value).slice(0, 30))} />
            {sheet.editable ? (
              <button type="button" className="ghost icon-button" title={`Take ${String(coin.name ?? "it")} out`} aria-label={`Take ${String(coin.name ?? "it")} out`} onClick={() => sheet.change(`${spec.path}.${key}`, null)}>
                ×
              </button>
            ) : null}
          </span>
        ) : (
          <CoinLine key={key} spec={spec} coin={coin} at={`${spec.path}.${key}.amount`} />
        ),
      )}
      {none ? <span className="hint">{spec.none?.text}</span> : null}
      <CoinWorth coins={coins.map(([, coin]) => ({ name: String(coin.name ?? ""), amount: num(coin.amount) }))} />
      {spec.add && sheet.editable ? (
        <button type="button" className="ghost" data-action="coin-add" title="Another currency (gems, trade bars, a country's coin)" onClick={add}>
          + Coin
        </button>
      ) : null}
    </div>
  );
}

// One coin: its amount and its word (the coin's name, or the game's fixed word), the word after the field or before it.
function CoinLine({ spec, coin, at: path }: { spec: Extract<Part, { part: "coins" }>; coin: Row; at: string }) {
  const sheet = useSheet();
  const field = <Field value={num(coin.amount)} number editable={sheet.editable} label={spec.aria ? textOf(spec.aria, { row: coin, data: sheet.data }, sheet.modifiers) : `${String(coin.name ?? "GP")} coins`} onSave={(value) => sheet.change(path, Number(value) || 0)} />;
  const word = spec.word ?? (spec.upper ? String(coin.name).toUpperCase() : String(coin.name ?? "gp").toLowerCase());
  return spec.before ? (
    <label className="cc-inline">
      {`${word} `}
      {field}
    </label>
  ) : spec.word ? (
    // A fixed word is one text node with its space (as "<Field /> credits" wrote it).
    <label className="cc-inline">
      {field}
      {` ${word}`}
    </label>
  ) : (
    <label className="cc-inline">
      {field} {word}
    </label>
  );
}
