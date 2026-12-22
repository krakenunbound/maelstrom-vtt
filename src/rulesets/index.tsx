import type { ComponentType } from "react";
import type { Session, TableRecord } from "../session/useSession";
import type { RulesetManifest } from "../../shared/rulesets/types";
import { rulesetFor, rulesetOfRecord } from "../../shared/rulesets/registry.mjs";
import { deferredPanel } from "../ui/onDemand";
import { ScorePanel } from "../combat/ScorePanel";
import { FateStrip } from "../ui/FateStrip";
import { FateConflict } from "./fate";
import { Wizard2eSetting, Wizard35Setting, Wizard5eSetting, WizardBfSetting, WizardCcSetting } from "./WizardSettings";
import { SheetRenderer } from "../core/sheet/SheetRenderer";
import { WizardRenderer } from "../core/wizard/WizardRenderer";
import { CUSTOM_PARTS, FORMATS, WIZARD_FUNCTIONS } from "./parts";
import type { CustomPart } from "../core/parts/Parts";
import { WbAddItem, WbFields, WbResources } from "./worldbuilding";

// The React side of the manifests: every Ref a manifest names ("cairn.sheet")
// and the component that is it (FG's windowclass by name; Foundry's
// registerSheet). scripts/check-manifests.mjs checks every Ref resolves here.

type SheetProps = { record: TableRecord; session: Session };
type WizardProps = { session: Session; onDone: (id: string | null) => void };
type SessionProps = { session: Session };

// Every game's sheet is now its manifest's (C&C's moved onto the core parts, docs/core-ui-design.md 8); a Ref here
// would be a game's own whole sheet.
export const SHEETS: Record<string, ComponentType<SheetProps>> = {};
export const WIZARDS: Record<string, ComponentType<WizardProps>> = {
  "cnc.wizard": deferredPanel<WizardProps>(() => import("../characters/Wizard").then(m => m.Wizard)),
  "dnd5e.wizard": deferredPanel<WizardProps>(() => import("../characters/Wizard5e").then(m => m.Wizard5e)),
  "dnd35.wizard": deferredPanel<WizardProps>(() => import("../characters/Wizard35").then(m => m.Wizard35)),
  "adnd2e.wizard": deferredPanel<WizardProps>(() => import("../characters/Wizard2e").then(m => m.Wizard2e)),
  "bfrpg.wizard": deferredPanel<WizardProps>(() => import("../characters/WizardBf").then(m => m.WizardBf)),
  "mgt2.wizard": deferredPanel<WizardProps>(() => import("../characters/WizardMgt2").then(m => m.WizardMgt2)),
  "astra.wizard": deferredPanel<WizardProps>(() => import("../characters/WizardAstra").then(m => m.WizardAstra)),
  "fate.wizard": deferredPanel<WizardProps>(() => import("../characters/WizardFate").then(m => m.WizardFate)),
  "ironsworn.wizard": deferredPanel<WizardProps>(() => import("../characters/WizardIronsworn").then(m => m.WizardIronsworn)),
  "forged.wizard": deferredPanel<WizardProps>(() => import("../characters/WizardForged").then(m => m.WizardForged)),
  "pfrpg.wizard": deferredPanel<WizardProps>(() => import("../characters/WizardPfrpg").then(m => m.WizardPfrpg)),
  "swade.wizard": deferredPanel<WizardProps>(() => import("../characters/WizardSwade").then(m => m.WizardSwade)),
};
// Whole windows a game replaces (the tracker), desktop strips, the tracker's header controls and Settings rows.
export const PANELS: Record<string, ComponentType<SessionProps>> = {
  "forged.scorePanel": ScorePanel,
  "fate.sceneAspects": FateStrip,
  "fate.conflict": FateConflict,
  "dnd35.wizardSetting": Wizard35Setting,
  "adnd2e.wizardSetting": Wizard2eSetting,
  "cnc.wizardSetting": WizardCcSetting,
  "dnd5e.wizardSetting": Wizard5eSetting,
  "bfrpg.wizardSetting": WizardBfSetting,
};

// Worldbuilding's own parts (its fields, resources and Add an item), beside the other games' (parts.tsx).
const WORLDBUILDING_PARTS: Record<string, CustomPart> = {
  "worldbuilding.fields": WbFields,
  "worldbuilding.resources": WbResources,
  "worldbuilding.addItem": WbAddItem,
};
const PARTS: Record<string, CustomPart> = { ...CUSTOM_PARTS, ...WORLDBUILDING_PARTS };

const refOf = (spec: RulesetManifest["sheet"] | RulesetManifest["wizard"]) => (typeof spec === "string" ? spec : "");

// A sheet the manifest lays out (its sheet is a SheetSpec, not a Ref): the core's parts in the core's frame.
function ManifestSheet({ record, session }: SheetProps) {
  const manifest = rulesetOfRecord(record.data.ruleset);
  if (typeof manifest.sheet === "string") return null;
  return <SheetRenderer spec={manifest.sheet} record={record} session={session} ruleset={manifest.id} custom={PARTS} formats={FORMATS} words={manifest.labels} features={manifest.features} theme={manifest.theme} />;
}

// The sheet for a character: its own game's (data.ruleset), C&C's when it has none.
export function sheetFor(record: TableRecord): ComponentType<SheetProps> {
  const spec = rulesetOfRecord(record.data.ruleset).sheet;
  if (typeof spec !== "string") return ManifestSheet;
  return SHEETS[spec] ?? ManifestSheet;
}
// The character wizard of the campaign's game.
export function wizardFor(ruleset: string): ComponentType<WizardProps> {
  const manifest = rulesetFor(ruleset);
  if (manifest.id === "packsavageworlds" || /savage\s*worlds|swade|rifts/i.test(ruleset)) return WIZARDS["swade.wizard"];
  const spec = manifest.wizard;
  if (spec && typeof spec !== "string") return ManifestWizard;
  return WIZARDS[refOf(spec)] ?? WIZARDS["cnc.wizard"];
}
// A wizard the manifest lays out (its wizard is a WizardSpec): the core's frame and parts.
function ManifestWizard({ session, onDone }: WizardProps) {
  const spec = rulesetFor(session.ruleset).wizard;
  if (!spec || typeof spec === "string") return null;
  return <WizardRenderer spec={spec} session={session} onDone={onDone} functions={WIZARD_FUNCTIONS} />;
}
// The campaign's game (C&C's manifest for a name with none).
export const manifestOf = (ruleset: string) => rulesetFor(ruleset);
