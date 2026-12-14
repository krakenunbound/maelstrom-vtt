// Combat rules for the Fate family.
function create(services, fate) {
  const {
    changed, find, mustGM, num, owner, record, state, table, targetsOf,
  } = services;

  const fc = require("../fateCombat.cjs").createFateCombat({ table, state, record, find, mustGM, targetsOf, changed, owner, fate });

  return {
    initialBonus: (source) => num(source?.data?.initiative?.misc, 0),
    setup: fc.setup, health: fc.health, skipTurn: fc.skips, initiative: fc.initiative,
    view: (entry, rec, { seat }) => ({ fate: fc.view(entry, seat) }),
    npcView: (entry) => ({ attacks: fc.attacksFor(entry) }),
    applyWounds: (entry, delta) => delta > 0 ? fc.hit(entry, delta, fc.kindNow(), "") : fc.clearStress(entry),
    clearStress: fc.clearStress, endConflict: fc.endConflict, absorb: fc.absorb, concede: fc.concede,
    weapon: fc.weapon, attack: fc.attack,
    damageError: "In Fate an attack's shifts are its harm: Attack rolls both sides.",
    save: (entry, stat, cl, from) => fc.rollEntry(entry, String(stat ?? ""), cl, from),
  };
}

module.exports = { create };
