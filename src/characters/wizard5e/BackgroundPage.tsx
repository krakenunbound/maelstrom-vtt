import { WizardPlate as Plate } from "../../core/wizard/RailFrame";
import { SKILLS } from "../../../shared/dnd5e/rules.mjs";
import { plain } from "../../../shared/dnd5e/wizard.mjs";
import { type Wizard5eState } from "./useWizard5e";
import { Choose, Feature } from "./shared";

export function BackgroundPage({
  backgrounds, backgroundRecord, kin, bg, decisions, decisionsUnder, open, pickBackground,
}: Wizard5eState["background"]) {
  return (
    <>
      <Plate action={bg ? <button type="button" className="ccw-change" data-action="change-background" onClick={() => pickBackground(null)}>Change Background</button> : null}>{bg ? bg.name.toUpperCase() : "BACKGROUND"}</Plate>
      {!bg ? (
        <Choose records={backgrounds} kind="background" onPick={(record) => pickBackground(record)} />
      ) : (
        <div className="ccw-panel w5-features">
          {bg.is2024 && backgroundRecord?.data.abilities ? (
            <Feature title="Abilities" text={String(backgroundRecord.data.abilities)} alert={open("background", "background:asi")}>
              {decisionsUnder("background", "background:asi")}
            </Feature>
          ) : null}
          {backgroundRecord?.data.skill ? (
            <Feature title="Skill" text={String(backgroundRecord.data.skill)} alert={open("background", "background:skill")}>
              {bg.skills.base.length ? (
                <p className="w5-choice-hint">
                  Granted by {bg.name}: <b>{bg.skills.base.map((key) => SKILLS[key as keyof typeof SKILLS]?.[0] ?? key).join(", ")}</b>
                </p>
              ) : null}
              {decisionsUnder("background", "background:skill")}
            </Feature>
          ) : null}
          {backgroundRecord?.data.tool ? (
            <Feature title="Proficiency" text={String(backgroundRecord.data.tool)} alert={open("background", "background:toolprof")}>
              {decisionsUnder("background", "background:toolprof")}
            </Feature>
          ) : null}
          {!bg.is2024 && backgroundRecord?.data.languages ? (
            <Feature title="Languages" text={String(backgroundRecord.data.languages)} alert={open("background", "background:language")}>
              {decisions.background.some((item) => item.id.startsWith("background:language")) ? (
                <p className="w5-choice-hint">
                  {kin?.languages.base.length ? (
                    <>
                      Known by default ({kin.name}): <b>{kin.languages.base.join(", ")}</b>.{" "}
                    </>
                  ) : null}
                  Choose <b>{decisions.background.filter((item) => item.id.startsWith("background:language")).length}</b> additional language{decisions.background.filter((item) => item.id.startsWith("background:language")).length === 1 ? "" : "s"} below (in 5E, Intelligence does not grant extra languages).
                </p>
              ) : null}
              {decisionsUnder("background", "background:language")}
            </Feature>
          ) : null}
          {bg.feat || bg.is2024 ? (
            <Feature title="Feat" text={bg.feat || undefined} alert={open("background", "background:feat")}>
              {decisionsUnder("background", "background:feat")}
            </Feature>
          ) : null}
          {bg.features.map((feature) => (
            <Feature key={feature} title={feature} />
          ))}
          <Feature title="Equipment" text={plain(backgroundRecord?.data.equipment)} />
        </div>
      )}
    </>
  );
}
