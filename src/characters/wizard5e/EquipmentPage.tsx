import { WizardPlate as Plate } from "../../core/wizard/RailFrame";
import { kitText } from "../../../shared/dnd5e/wizard.mjs";
import { Icon } from "../../ui/icons";
import { type Wizard5eState } from "./useWizard5e";
import { type Kit, LegacyKitView, type LegacyKit } from "./shared";

export function EquipmentPage({
  coins, main, setTab, rolling, kits, setKits, kitPicks, setKitPicks, rolled, setRolled, custom, setCustom,
  extra, setExtra, itemFilter, setItemFilter, bg, klass, classKits, backgroundKits, kitClass, kitBackground,
  showRolled, legacyClassKit, legacyBackgroundKit, processKits, wealthDice, classGold, backgroundGold,
  totals, inventory, gearSpent, left, affords, addable, rollWealth,
}: Wizard5eState["equipment"]) {
  return (
    <>
      <Plate>STARTING EQUIPMENT AND CURRENCY</Plate>
      <div className="ccw-panel w5-wealth">
        <Plate>Currency</Plate>
        {!klass ? (
          <div className="ccw-row">
            <b>Rolled Starting Gold</b>
            <button type="button" className="ccw-button" disabled title="Choose a class first">
              <Icon name="d20" size={16} />
              Roll Starting Gold
            </button>
            <span className="hint">Choose a class first — each class has its own starting wealth roll.</span>
            <button type="button" className="w5-conflict-go" onClick={() => setTab("class")}>
              Go to Class
            </button>
          </div>
        ) : showRolled ? (
          <div className="ccw-row" title="Rolling Starting Gold replaces Starting Kits until you click Clear.">
            <b>Rolled Starting Gold</b>
            <button type="button" className="ccw-button" data-action="roll-wealth" disabled={!wealthDice || rolling} onClick={() => void rollWealth()}>
              <Icon name="d20" size={16} />
              {rolling ? "Rolling…" : `Roll ${klass?.wealthRoll || "Wealth"}`}
            </button>
            <span className="w5-rolled-val" data-wealth="rolled">{rolled}</span> {main}
            {rolled > 0 ? (
              <>
                <button type="button" data-action="clear-wealth" onClick={() => setRolled(0)}>
                  Clear
                </button>
                <span className="hint">Using rolled gold (replaces starting kits — buy gear below, or click Clear to use kits).</span>
              </>
            ) : (
              <span className="hint">Roll instead of taking Starting Kits below.</span>
            )}
          </div>
        ) : null}
        {rolled === 0 || !showRolled ? (
          <>
            {bg ? (
              <div className="ccw-row">
                <b>Background</b> <span data-wealth="background">{backgroundGold}</span> {main}
              </div>
            ) : null}
            {klass ? (
              <div className="ccw-row">
                <b>Class</b> <span data-wealth="class">{classGold}</span> {main}
              </div>
            ) : null}
          </>
        ) : null}
        <div className="ccw-row w5-purse-row">
          <b>{gearSpent > 0 ? "Remaining Purse" : "Available Purse"}</b>
          {coins.map((coin) => {
            const amount = (gearSpent > 0 ? left[coin] : totals[coin]) ?? 0;
            return (
              <span key={coin} className={amount > 0 ? "w5-purse-box has" : "w5-purse-box"} data-total-coin={coin} data-left-coin={gearSpent > 0 ? coin : undefined}>
                <b>{amount}</b> <small>{coin}</small>
              </span>
            );
          })}
          {gearSpent > 0 ? (
            <span className="hint" data-wealth="spent">
              (Spent {gearSpent >= 100 ? `${gearSpent / 100} ${main}` : gearSpent >= 10 ? `${gearSpent / 10} SP` : `${gearSpent} CP`} of {totals[main] ?? 0} {main})
            </span>
          ) : null}
        </div>
        <div className="ccw-row">
          <b>Bonus Coin</b>
          {coins.map((coin) => (
            <label key={coin} className="w5-coin">
              <input type="number" value={custom[coin] ?? 0} aria-label={`custom ${coin}`} onChange={(event) => setCustom({ ...custom, [coin]: Number(event.target.value) || 0 })} /> {coin}
            </label>
          ))}
          <span className="hint">(optional extra funds added on top)</span>
        </div>
      </div>
      {processKits ? (
        <div className="ccw-panel w5-kits">
          {(
            [
              ["background", "Background Kit", backgroundKits, kitBackground, bg],
              ["class", "Class Kit", classKits, kitClass, klass],
            ] as [keyof typeof kits, string, Kit[], Kit | null, unknown][]
          ).map(([kind, title, options, picked, owner]) => (
            <div key={kind} className="w5-kit" data-kit-kind={kind}>
              <Plate>{title}</Plate>
              {!owner ? <p className="hint">Choose a {kind} first.</p> : null}
              {owner && options.length === 0 && (kind === "class" ? legacyClassKit : legacyBackgroundKit) ? (
                <LegacyKitView kit={(kind === "class" ? legacyClassKit : legacyBackgroundKit) as LegacyKit} picks={kitPicks[kind]} what={kind} onPicks={(next) => setKitPicks({ ...kitPicks, [kind]: next })} />
              ) : owner && options.length === 0 ? (
                <p className="hint">{kind === "background" && bg && !bg.kits.length ? `${bg.gold} ${main} from its equipment.` : "No starting kit."}</p>
              ) : null}
              {picked ? (
                <div className="ccw-row" data-kit-chosen={`${kind}:${picked.letter}`}>
                  <button type="button" className="ccw-add" aria-label={`Change the ${kind} kit`} data-kit-reset={kind} onClick={() => setKits({ ...kits, [kind]: undefined })}>
                    ×
                  </button>
                  <b>
                    {picked.letter}: {kitText(picked, main)}
                  </b>
                </div>
              ) : (
                options.map((option) => (
                  <div key={option.letter} className="ccw-pick">
                    <button type="button" className="ccw-add" aria-label={`Choose ${kind} kit ${option.letter}`} data-kit={`${kind}:${option.letter}`} onClick={() => setKits({ ...kits, [kind]: option.letter })}>
                      +
                    </button>
                    <span>
                      <b>{option.letter}:</b> {kitText(option, main)}
                    </span>
                    <span />
                  </div>
                ))
              )}
            </div>
          ))}
        </div>
      ) : null}
      <Plate>Inventory</Plate>
      <div className="ccw-panel w5-inventory">
        {inventory.length === 0 ? <p className="hint">No items currently added to inventory.</p> : null}
        {inventory.map(([itemName, count]) => {
          const added = extra.find(([existing]) => existing === itemName);
          return (
            <div key={itemName} className="ccw-pick" data-inventory={itemName}>
              {added ? (
                <button type="button" className="ccw-add" aria-label={`Remove ${itemName}`} onClick={() => setExtra(extra.filter(([existing]) => existing !== itemName))}>
                  −
                </button>
              ) : (
                <span />
              )}
              <span>{itemName}</span>
              <span>{count > 1 ? count : ""}</span>
            </div>
          );
        })}
      </div>
      <Plate>Add Items</Plate>
      <div className="ccw-panel w5-additems">
        <div className="ccw-filter">
          {[["", "All"], ["armor", "Armor"], ["weapon", "Weapons"], ["gear", "Gear"]].map(([kind, label]) => (
            <button key={kind || "all"} type="button" aria-pressed={itemFilter.kind === kind} data-item-filter={kind || "all"} onClick={() => setItemFilter({ ...itemFilter, kind })}>
              {label}
            </button>
          ))}
          <label>
            Name <input value={itemFilter.name} aria-label="Item name filter" onChange={(event) => setItemFilter({ ...itemFilter, name: event.target.value })} />
          </label>
        </div>
        <div className="w5-item-list">
          {addable.map((item) => (
            <div key={item.id} className="ccw-pick">
              <button type="button" className="ccw-add" aria-label={`Add ${item.name}`} data-add-item={item.name} disabled={!affords(item)} title={affords(item) ? `Buy for ${String(item.data.cost ?? "nothing")}` : "Not enough coin left"} onClick={() => setExtra(extra.some(([existing]) => existing === item.name) ? extra.map(([existing, count]) => [existing, existing === item.name ? count + 1 : count] as [string, number]) : [...extra, [item.name, 1]])}>
                +
              </button>
              <span>{item.name}</span>
              <span className="ccw-pick-source">{String(item.data.cost ?? "")}</span>
            </div>
          ))}
        </div>
      </div>
    </>
  );
}
