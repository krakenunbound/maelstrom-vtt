// C&C's load (SiegeCore's encumbrance: values against the rating, its bands): the GM's bookkeeping switch reaches it.
// With encumbrance on, an overloaded character is slowed and takes the band's Dexterity penalty; with it off
// (data.encumbranceoff, as Basic Fantasy and Cairn read it), the load is still counted but costs nothing.
import { refreshLoad } from "../shared/siege/engine.mjs";
import CNC_BOOKKEEPING from "../shared/cnc/bookkeeping.mjs";
import WORLDBUILDING_BOOKKEEPING from "../shared/worldbuilding/bookkeeping.mjs";

function assert(condition, message) {
  if (!condition) throw new Error(message);
}
const game = {
  loadprofile: {
    enabled: 1,
    base: 10,
    strengthmodifier: 1,
    maxmultiplier: 3,
    overcapacityname: "overcapacity",
    bands: {
      a: { name: "unburdened", min: 0, max: 1, moveratio: 1 },
      b: { name: "burdened", min: 1.0001, max: 2, moveratio: 0.5, dexpenalty: -2 },
      c: { name: "heavily burdened", min: 2.0001, max: 3, moveratio: 0.25, dexpenalty: -4 },
    },
  },
};
const hero = (off) => ({ speed: "30 ft.", attributes: { strength: { score: 10 } }, inventorylist: { a: { name: "Anvil", count: 1, encumbrancevalue: 25, carried: 1 } }, ...(off ? { encumbranceoff: 1 } : {}) });
const on = refreshLoad(hero(false), game);
assert(on.ev === 25 && on.category === "heavily burdened" && on.dexpenalty === -4 && on.effectivemove === "8 ft.", `counted and slowed: ${JSON.stringify(on)}`);
const off = refreshLoad(hero(true), game);
assert(off.ev === 25 && off.category === "" && off.dexpenalty === 0 && off.effectivemove === "", `switched off: counted, no penalty: ${JSON.stringify(off)}`);
assert(CNC_BOOKKEEPING?.encumbrance?.offFlag === true, "C&C's bookkeeping takes the switch");
// Worldbuilding's blank characters are on the C&C sheet and derive through SiegeCore: the switch reaches them too.
assert(WORLDBUILDING_BOOKKEEPING?.encumbrance && WORLDBUILDING_BOOKKEEPING.encumbrance.offFlag === true, "Worldbuilding's bookkeeping takes the switch");
console.log("ok cnc load switch: SiegeCore's load slows and penalizes; the GM's encumbrance switch off: counted, no penalty");
