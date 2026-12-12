// A score can earn one more roll based on the initial total. Both rolls
// use the same host dice and chat path, including typed physical dice.
/**
 * @param {Extract<import("./types").WizardPart, {kind: "roll-stats"}>} part
 * @param {{label:string, formula?:string}} stat
 * @param {(formula:string, label:string) => Promise<number>} roll
 */
export async function rollWizardScore(part, stat, roll) {
  const formula = stat.formula ?? part.formula;
  const label = (template, dice) => template.replaceAll("{label}", stat.label).replaceAll("{formula}", dice);
  const base = await roll(formula, label(part.label, formula));
  const bonus = part.bonusRoll;
  if (!bonus || base < bonus.min || (bonus.max !== undefined && base > bonus.max)) return base;
  return base + await roll(bonus.formula, label(bonus.label ?? "{label} bonus ({formula})", bonus.formula));
}
