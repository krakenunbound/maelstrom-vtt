import type { CustomPart, Format } from "../core/parts/Parts";
import type { WizardFunctions } from "../core/wizard/Steps";
import { BfTurnUndead } from "./bfrpg";
import { CairnRest, cairnBackgroundGold, cairnBackgroundOfRoll, cairnBuild, cairnItemSlots } from "./cairn";
import { Dnd5eAttunement, Dnd5eClasses, Dnd5eDeathSaves, Dnd5eDread, Dnd5eDying, Dnd5eHitDice, Dnd5eInspiration, Dnd5eLuck, Dnd5eSpells, dnd5eClassName } from "./dnd5e";
import { adnd2eClassKey } from "./adnd2e";
import { Mgt2SkillPickers, mgt2Careers, mgt2SkillTotal } from "./mgt2";
import { CncAbilities, CncPlayer, CncClassButton, CncClassPanel, CncInventory, CncLanguages, CncLoad, CncSpells, CncWeapons, cncClasses, cncRace } from "./cnc";
import { AstraMarks, AstraSkillPickers, AstraTrickNotes, astraSkillTotal } from "./astra";
import { SpellCasts } from "../core/parts/SpellCasts";
import { FateCompels, FateHarm, FateLastRoll, FateMilestones, FateProblem, FateRollBar, FateSkills, FateStunts } from "./fate";
import { ForgedAttributes, ForgedCondition, ForgedDowntime, ForgedLoad, ForgedPlaybook, ForgedRollBar } from "./forged";
import { IronAssets, IronCarryLine, IronControl, IronDebilities, IronLastRoll, IronMoves, IronProblem, IronProgress } from "./ironsworn";

// The level-3 parts a manifest places inside the core frame ({ part: "custom",
// component: "<ruleset>.<name>" }) and the formatters a list's details name
// ({ format: "<ruleset>.<name>" }). scripts/check-manifests.mjs checks every
// Ref a manifest names is one of these (or a component in index.tsx).
export const CUSTOM_PARTS: Record<string, CustomPart> = {
  "cairn.restStrip": CairnRest,
  "cnc.player": CncPlayer,
  "cnc.classButton": CncClassButton,
  "cnc.classPanel": CncClassPanel,
  "cnc.weapons": CncWeapons,
  "cnc.abilities": CncAbilities,
  "cnc.inventory": CncInventory,
  "cnc.load": CncLoad,
  "cnc.spells": CncSpells,
  "cnc.languages": CncLanguages,
  "bfrpg.turnUndead": BfTurnUndead,
  "dnd5e.spells": Dnd5eSpells,
  // The core's: each known spell with Cast (the games whose spells the host reads from their words).
  "core.spellCasts": SpellCasts,
  "dnd5e.dread": Dnd5eDread,
  "dnd5e.dying": Dnd5eDying,
  "dnd5e.deathSaves": Dnd5eDeathSaves,
  "dnd5e.hitDice": Dnd5eHitDice,
  "dnd5e.inspiration": Dnd5eInspiration,
  "dnd5e.luck": Dnd5eLuck,
  "dnd5e.attunement": Dnd5eAttunement,
  "dnd5e.classes": Dnd5eClasses,
  "mgt2.skillPickers": Mgt2SkillPickers,
  "astra.marks": AstraMarks,
  "astra.trickNotes": AstraTrickNotes,
  "astra.skillPickers": AstraSkillPickers,
  "ironsworn.control": IronControl,
  "ironsworn.lastRoll": IronLastRoll,
  "ironsworn.problem": IronProblem,
  "ironsworn.debilities": IronDebilities,
  "ironsworn.moves": IronMoves,
  "ironsworn.progress": IronProgress,
  "ironsworn.assets": IronAssets,
  "ironsworn.carryLine": IronCarryLine,
  "fate.rollBar": FateRollBar,
  "fate.skills": FateSkills,
  "fate.harm": FateHarm,
  "fate.lastRoll": FateLastRoll,
  "fate.compels": FateCompels,
  "fate.problem": FateProblem,
  "fate.stunts": FateStunts,
  "fate.milestones": FateMilestones,
  "forged.rollBar": ForgedRollBar,
  "forged.attributes": ForgedAttributes,
  "forged.condition": ForgedCondition,
  "forged.load": ForgedLoad,
  "forged.playbook": ForgedPlaybook,
  "forged.downtime": ForgedDowntime,
};
export const FORMATS: Record<string, Format> = {
  "cairn.itemSlots": cairnItemSlots,
  "cnc.classes": cncClasses,
  "cnc.race": cncRace,
  "dnd5e.className": dnd5eClassName,
  "adnd2e.classKey": adnd2eClassKey,
  "mgt2.careers": mgt2Careers,
  "mgt2.skillTotal": mgt2SkillTotal,
  "astra.skillTotal": astraSkillTotal,
};
// A manifest wizard's own rules, by Ref: how a table's roll picks a record, the money a choice brings, the spec build-character takes.
export const WIZARD_FUNCTIONS: WizardFunctions = {
  picks: {
    "cairn.backgroundOfRoll": cairnBackgroundOfRoll,
  },
  bonuses: {
    "cairn.backgroundGold": cairnBackgroundGold,
  },
  builds: {
    "cairn.build": cairnBuild,
    "packgame.investigator": (spec: Record<string, unknown>) => {
      const name = String(spec.name ?? "");
      if (spec.pregen) return { pregen: String(spec.pregen), name };
      if (!name.trim() || !spec.age || !spec.era || !spec.occupation || !spec.abilities) return null;
      const deductions = String(spec.deductions ?? "").trim();
      const pairs = deductions ? deductions.split(",").map((item) => /^\s*([a-z]{3})\s*=\s*(\d+)\s*$/i.exec(item)) : [];
      if (pairs.some((pair) => !pair)) throw new Error("Enter age deductions as STR=5, CON=0.");
      return { name, age: Number(spec.age), era: spec.era, occupation: spec.occupation, abilities: spec.abilities,
        ageReductions: Object.fromEntries(pairs.flatMap((pair) => pair ? [[pair[1].toLowerCase(), Number(pair[2])]] : [])), formula: Number(spec.formula || 1) - 1 };
    },
    // A game defined by its books (shared/packgame): the scores, the class chosen, the money and the cart, who they are.
    "packgame.build": (spec: Record<string, unknown>) =>
      // A book's sample character, as the book made it (its name may be changed).
      spec.pregen
        ? { pregen: String(spec.pregen), name: String(spec.name ?? "") }
        : spec.abilities && spec.class
        ? { name: String(spec.name ?? ""), class: String(spec.class), abilities: spec.abilities, gold: spec.gold ?? 0, buy: Object.entries((spec.buy ?? {}) as Record<string, number>), alignment: String(spec.alignment ?? "") }
        : null,
    // Universal declarative ruleset wizard builder (shared/packgame/custom.mjs): passes all wizard spec fields through.
    "packgame.customBuild": (spec: Record<string, unknown>) => {
      if (spec.pregen) return { pregen: String(spec.pregen), name: String(spec.name ?? "") };
      if (!String(spec.name ?? "").trim()) return null;
      return {
        ...spec,
        ...(spec.buy && !Array.isArray(spec.buy) && typeof spec.buy === "object" ? { buy: Object.entries(spec.buy as Record<string, number>) } : {}),
      };
    },
  },
};
