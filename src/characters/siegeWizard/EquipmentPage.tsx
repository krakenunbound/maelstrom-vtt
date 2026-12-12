import { type WizardState } from "./useWizard";
import { Plate, copper, CATEGORIES, plain } from "./shared";

export function EquipmentPage({
  rolling, gold, cart, shopCategory, setShopCategory, shopSearch, setShopSearch, showAllItems,
  setShowAllItems, cls, spent, left, rollGold, shop, affordableInFilter, shown, buy, giveBack,
}: WizardState["equipment"]) {
  return (
    <>
      <Plate>Starting Coin</Plate>
      <div className="ccw-panel ccw-row">
        <button type="button" className="ccw-button" onClick={() => void rollGold()} disabled={rolling === "gold"} data-action="roll-gold">
          {rolling === "gold" ? "Rolling…" : "Roll Starting Coin"}
        </button>
        <span>
          Purse <b className="ccw-box">{gold === null ? "-" : `${gold} gp`}</b>
        </span>
        <span>
          Spent <b className="ccw-box">{copper(spent)}</b>
        </span>
        <span>
          Left <b className="ccw-box" data-coin-left={left}>{gold === null ? "-" : copper(left)}</b>
        </span>
      </div>
      <Plate>Purchased</Plate>
      <div className="ccw-panel">
        {cart.length === 0 ? <p className="hint">Nothing bought yet.</p> : null}
        {cart.map((entry) => (
          <div key={entry.name} className="ccw-cart-row">
            <button type="button" onClick={() => giveBack(entry.name)} aria-label={`Return ${entry.name}`}>
              Return
            </button>
            <span>
              {entry.name}
              {entry.count > 1 ? ` x${entry.count}` : ""}
            </span>
            <span>{copper(entry.cost * entry.count)}</span>
          </div>
        ))}
      </div>
      <Plate>Shop</Plate>
      <div className="ccw-panel">
        <div className="ccw-row">
          <label>
            Shop{" "}
            <select value={shopCategory} onChange={(event) => setShopCategory(event.target.value)} aria-label="Shop category">
              {CATEGORIES.map(([id, label]) => (
                <option key={id} value={id}>
                  {label}
                </option>
              ))}
            </select>
          </label>
          <label>
            Search <input value={shopSearch} onChange={(event) => setShopSearch(event.target.value)} aria-label="Shop search" />
          </label>
          <label>
            <input type="checkbox" checked={showAllItems} onChange={(event) => setShowAllItems(event.target.checked)} aria-label="Show all items" /> Show all items
          </label>
        </div>
        {!cls ? (
          <p className="hint">Choose a class first: your class sets your starting coin.</p>
        ) : gold === null ? (
          <p className="hint">Roll your starting coin first. The shop opens once you know what you can spend.</p>
        ) : shown.length === 0 ? (
          <p className="hint">
            {affordableInFilter.length > 0
              ? "No items here match your class restrictions. Tick 'Show all items' to browse everything you can afford."
              : shop.length === 0
                ? "No equipment is loaded from the active books yet."
                : shopSearch.trim() || shopCategory !== "all"
                  ? "No affordable items match this filter."
                  : "Nothing here that you can afford."}
          </p>
        ) : null}
        <div className="ccw-shop">
          {shown.map((item) => (
            <div key={String(item.fgPath ?? item.name)} className="ccw-shop-row">
              <button type="button" className="ccw-add" onClick={() => buy(item)} aria-label={`Buy ${String(item.name)}`}>
                +
              </button>
              <span title={plain(item.description).slice(0, 300)}>{String(item.name)}</span>
              <span className="hint">{String(item.cost)}</span>
            </div>
          ))}
        </div>
      </div>
    </>
  );
}
