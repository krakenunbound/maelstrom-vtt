// Shared D&D 5E core constants used by both rules.mjs and wizard.mjs
// without introducing a circular module dependency.

export const STATS = ["strength", "dexterity", "constitution", "intelligence", "wisdom", "charisma"];
export const SHORT = { strength: "STR", dexterity: "DEX", constitution: "CON", intelligence: "INT", wisdom: "WIS", charisma: "CHA" };

// The eighteen skills and their abilities (SRD 5.2.1, Playing the Game).
export const SKILLS = {
  acrobatics: ["Acrobatics", "dexterity"],
  animalhandling: ["Animal Handling", "wisdom"],
  arcana: ["Arcana", "intelligence"],
  athletics: ["Athletics", "strength"],
  deception: ["Deception", "charisma"],
  history: ["History", "intelligence"],
  insight: ["Insight", "wisdom"],
  intimidation: ["Intimidation", "charisma"],
  investigation: ["Investigation", "intelligence"],
  medicine: ["Medicine", "wisdom"],
  nature: ["Nature", "intelligence"],
  perception: ["Perception", "wisdom"],
  performance: ["Performance", "charisma"],
  persuasion: ["Persuasion", "charisma"],
  religion: ["Religion", "intelligence"],
  sleightofhand: ["Sleight of Hand", "dexterity"],
  stealth: ["Stealth", "dexterity"],
  survival: ["Survival", "wisdom"],
};

export const skillKey = (name) => String(name ?? "").toLowerCase().replace(/[^a-z]/g, "");
