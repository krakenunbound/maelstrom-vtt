import { WizardPlate as Plate } from "../../core/wizard/RailFrame";
import * as W from "../../../shared/adnd2e/wizard.mjs";
import { type Wizard2eState } from "./useWizard2e";

export function EquipmentPage({
  rolling, alignment, gold, setGold, cart, setCart, shopType, setShopType, shopSearch, setShopSearch,
  entries, wealth, spent, left, rollWealth, qty, shown, buy, giveBack,
}: Wizard2eState["equipment"]) {
  return (
    !alignment ? (
      <p className="ccw-panel">Choose and confirm an alignment before rolling starting funds.</p>
    ) : (
      <>
        <Plate>Starting Equipment</Plate>
        <div className="ccw-panel">
          <p>
            Starting funds (PHB): <b data-wealth-formula>{wealth?.label}</b>
          </p>
          <div className="ccw-row">
            <button type="button" className="ccw-button" data-action="roll-money" disabled={rolling === "gold"} onClick={() => void rollWealth()}>
              {rolling === "gold" ? "Rolling…" : "Roll Starting Wealth"}
            </button>
            <button type="button" data-action="clear-money" disabled={gold === null} onClick={() => setGold(null)}>
              Clear Roll
            </button>
            <span>
              Rolled <b className="ccw-box" data-gold={gold ?? ""}>{gold === null ? "(not rolled yet)" : `${gold / 100} gp`}</b>
            </span>
            <span>
              Spent <b className="ccw-box">{W.copperText(spent)}</b>
            </span>
            <span>
              Left <b className="ccw-box" data-coin-left={left}>{gold === null ? "-" : W.copperText(Math.max(0, left))}</b>
            </span>
          </div>
          {wealth && W.allPriests(entries.map((entry) => entry.name)) ? <p className="hint">A priest keeps only 3 gp of what is left after shopping; the rest goes to his order.</p> : null}
        </div>
        <Plate
          action={
            cart.length ? (
              <button type="button" className="ccw-change" data-action="clear-items" onClick={() => setCart([])}>
                Clear
              </button>
            ) : undefined
          }
        >
          Purchased
        </Plate>
        <div className="ccw-panel">
          {cart.length === 0 ? <p className="hint">Nothing bought yet.</p> : null}
          {cart.map((row) => (
            <div key={row.name} className="ccw-cart-row" data-bought={row.name}>
              <button type="button" onClick={() => giveBack(row.name)} aria-label={`Return ${row.name}`}>
                Return
              </button>
              <span>
                {row.name}
                {row.count > 1 ? ` x${row.count}` : ""}
              </span>
              <span>{W.copperText(row.cp * row.count)}</span>
            </div>
          ))}
        </div>
        <Plate>Shop</Plate>
        <div className="ccw-panel">
          <div className="ccw-row">
            <label>
              Type{" "}
              <select value={shopType} onChange={(event) => setShopType(event.target.value)} aria-label="Shop type">
                {["All", ...W.SHOP_TYPES].map((item) => (
                  <option key={item}>{item}</option>
                ))}
              </select>
            </label>
            <label>
              Search <input value={shopSearch} onChange={(event) => setShopSearch(event.target.value)} aria-label="Shop search" />
            </label>
          </div>
          {gold === null ? <p className="hint">Roll your starting wealth first, then buy gear.</p> : shown.length === 0 ? <p className="hint">Nothing here that you can afford.</p> : null}
          <div className="ccw-shop">
            {gold === null
              ? null
              : shown.map((item) => (
                  <div key={item.name} className="ccw-shop-row" data-shop-item={item.name} data-category={item.cat}>
                    <button type="button" className="ccw-add" onClick={() => buy(item)} aria-label={`Buy ${item.name}`}>
                      +
                    </button>
                    <span>
                      {item.name}
                      {qty(item.name) ? <b> x{qty(item.name)}</b> : null}
                    </span>
                    <span className="hint">
                      {item.cost} · {item.cat}
                    </span>
                  </div>
                ))}
          </div>
        </div>
      </>
    )
  );
}
