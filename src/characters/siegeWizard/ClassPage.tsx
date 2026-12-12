import { STATS } from "../siege";
import { canPlus, classKey, dieOf, enhancedRule, isRaceClass, multiRule, plusText, startXP, supportLevel, supportOptions, supportPrime } from "../../../shared/siege/combine.mjs";
import { type WizardState } from "./useWizard";
import { Plate, CLASS_ART, artKey, ART_BASE, num, type Row, STAT_NAME, signed, sourceOf, Card, plain, PickList } from "./shared";

export function ClassPage({
  classes, raceName, className, level, setLevel, multiName, supportKey, plusNames, comboPick, setComboPick,
  race, cls, multi, supportOption, supportRecord, comboDie, combined, unsupported, levelRow, classBlocked,
  chooseClass, setCombo,
}: WizardState["class"]) {
  return (
    cls ? (
      <>
        <Plate
          action={
            <button type="button" className="ccw-change" data-action="change-class" onClick={() => chooseClass(null)}>
              Change Class
            </button>
          }
        >
          {String(cls.name).toUpperCase()}
        </Plate>
        <div className="ccw-chosen">
          {CLASS_ART.has(artKey(String(cls.name))) ? <img className="ccw-portrait class" src={`${ART_BASE}/classes/${artKey(String(cls.name))}.webp`} alt="" /> : null}
          <div className="ccw-chosen-info">
            <div className="ccw-level">
              <h3>{String(cls.name)}</h3>
              <span>
                Level <b data-start-level>{level}</b>
                <button type="button" aria-label="Higher starting level" title="Higher starting level" disabled={level >= 20} onClick={() => setLevel(Math.min(20, level + 1))}>
                  ▲
                </button>
                <button type="button" aria-label="Lower starting level" title="Lower starting level" disabled={level <= 1} onClick={() => setLevel(Math.max(1, level - 1))}>
                  ▼
                </button>
              </span>
            </div>
            {unsupported ? <p className="ccw-warn">{unsupported}</p> : null}
            <p>Prime attribute: {STATS.filter((stat) => num((cls.primes as Row | undefined)?.[stat]) === 1).map((stat) => STAT_NAME[stat]).join(", ") || "-"}</p>
            <p>Hit die: {String(cls.hitdie ?? "")}</p>
            {levelRow ? (
              <p>
                Base to hit: {signed(num(levelRow.bth))} · Hit dice at this level: {String(levelRow.hd ?? "")}
              </p>
            ) : null}
            <p>Starting coin: {String(cls.startgold ?? "-").replace(/x/i, " x ")} gp</p>
            {combined ? <p data-start-xp>Starting experience: {startXP({ main: cls, multi, supportKey: supportRecord ? supportKey : "", plusCount: plusNames.length }, level)} XP (combined classes)</p> : null}
            <p>Source: {sourceOf(cls)}</p>
          </div>
        </div>
        <Plate>Class Abilities</Plate>
        {Object.values((cls.abilities as Record<string, Row>) ?? {})
          .filter((row) => row && typeof row === "object" && num(row.level || 1) <= level)
          .sort((a, b) => num(a.level) - num(b.level) || String(a.name).localeCompare(String(b.name)))
          .map((row) => (
            <Card key={String(row.name)} title={`(Level ${String(num(row.level || 1)).padStart(2, "0")})  ${String(row.name)}`} text={plain(row.text)} />
          ))}
        <Plate>Combine Classes (Adventurer's Backpack)</Plate>
        {multi ? (
          <div className="ccw-card open ccw-combo-card" data-combo="multi">
            <div className="ccw-card-title">
              <b>Multi-class: {multiName}</b>
              <button type="button" onClick={() => setCombo("multi", "", false)} data-action="remove-multi">
                Remove
              </button>
            </div>
            <p className="ccw-card-text">
              {(() => {
                const rule = multiRule(className, multiName, raceName);
                return `${rule.code ? `[${rule.code}] ` : ""}${rule.words} Both classes advance together; experience needed is the two classes' added together; hit points use the Multi-Class Hit Die table (${dieOf(cls)} with ${dieOf(multi)}: ${comboDie || "?"}).`;
              })()}
            </p>
          </div>
        ) : null}
        {supportRecord && supportOption ? (
          <div className="ccw-card open ccw-combo-card" data-combo="support">
            <div className="ccw-card-title">
              <b>Enhanced class, supporting: {supportOption.sub ? `${supportOption.name} (${String(supportRecord.name)})` : supportOption.name}</b>
              <button type="button" onClick={() => setCombo("support", "", false)} data-action="remove-support">
                Remove
              </button>
            </div>
            <p className="ccw-card-text">
              {(() => {
                const rule = enhancedRule(className, supportKey, raceName);
                const adv = supportOption.adv?.[String(level)];
                return `${rule.code ? `[${rule.code}] ` : ""}${rule.words} Gives: ${supportOption.abilities}. It counts as level ${supportLevel(supportKey, level)} (half the principal level); at level ${level} it adds ${adv?.xp ?? 0} XP to each level's experience${adv?.gained ? ` and gives: ${adv.gained}` : ""}. Hit points use the Enhanced Class Hit Die table (${dieOf(supportRecord)} supporting ${dieOf(cls)}: ${comboDie || "?"}).`;
              })()}
            </p>
          </div>
        ) : null}
        {plusNames.map((name) => (
          <div key={name} className="ccw-card open ccw-combo-card" data-combo="plus">
            <div className="ccw-card-title">
              <b>Class plus: {name}</b>
              <button type="button" onClick={() => setCombo("plus", name, false)} data-action="remove-plus">
                Remove
              </button>
            </div>
            <p className="ccw-card-text">{plusText(name)}. Zero level only; costs 5% of all experience earned.</p>
          </div>
        ))}
        <div className="ccw-panel">
          {isRaceClass(className) ? (
            <p className="hint">A race class combines with no other class (Adventurer's Backpack).</p>
          ) : (
            <>
              <p className="hint">Optional: begin with more than one class. The Castle Keeper has the last word on any combination.</p>
              <div className="ccw-row">
                {!multi && !supportRecord ? (
                  <>
                    <button type="button" className="ccw-button" title="Two classes from 1st level, advancing together (Adventurer's Backpack)" data-action="combo-multi" onClick={() => setComboPick(comboPick === "multi" ? "" : "multi")}>
                      {comboPick === "multi" ? "Cancel" : "Add Class (multi-class)"}
                    </button>
                    <button type="button" className="ccw-button" title="Some abilities of another class, at half the rate (Adventurer's Backpack)" data-action="combo-support" onClick={() => setComboPick(comboPick === "support" ? "" : "support")}>
                      {comboPick === "support" ? "Cancel" : "Add Supporting Class (enhanced)"}
                    </button>
                  </>
                ) : null}
                <button type="button" className="ccw-button" title="Zero-level abilities of another class, 5% of experience each (Adventurer's Backpack)" data-action="combo-plus" onClick={() => setComboPick(comboPick === "plus" ? "" : "plus")}>
                  {comboPick === "plus" ? "Cancel" : "Add Class Plus"}
                </button>
              </div>
              {comboPick ? (
                <div className="ccw-picklist ccw-combo-list">
                  {(comboPick === "multi"
                    ? classes.filter((row) => row.name !== className).map((row) => ({ id: String(row.name), label: String(row.name), rule: multiRule(className, String(row.name), raceName), extra: "", source: sourceOf(row) }))
                    : comboPick === "support"
                      ? supportOptions()
                          .map((option) => ({ option, record: classes.find((row) => classKey(row.name) === option.class) }))
                          .filter(({ record }) => record && record.name !== className)
                          .map(({ option, record }) => {
                            const prime = supportPrime(option.key, record);
                            return { id: option.key, label: option.sub ? `${option.name} (${String(record?.name)})` : option.name, rule: enhancedRule(className, option.key, raceName), extra: prime ? `  Needs ${prime[0].toUpperCase()}${prime.slice(1)} as a prime.` : "", source: sourceOf(record as Row) };
                          })
                      : classes.filter((row) => row.name !== className && canPlus(String(row.name)) && !plusNames.includes(String(row.name))).map((row) => ({ id: String(row.name), label: String(row.name), rule: { code: "", words: String(plusText(String(row.name))), allowed: true }, extra: "", source: sourceOf(row) }))
                  )
                    .sort((a, b) => Number(b.rule.allowed) - Number(a.rule.allowed) || a.label.localeCompare(b.label))
                    .map((item) => (
                      <div key={item.id} className={item.rule.allowed ? "ccw-pick" : "ccw-pick blocked"} data-combo-row={item.id}>
                        {item.rule.allowed ? (
                          <button type="button" className="ccw-add" title="Add" aria-label={`Add ${item.label}`} data-combo-add={item.id} onClick={() => setCombo(comboPick, item.id)}>
                            +
                          </button>
                        ) : (
                          <span />
                        )}
                        <span className="ccw-pick-name">
                          {item.label} {item.rule.code ? <small>[{item.rule.code}]</small> : null}
                          <small className="ccw-combo-rule"> {item.rule.words}{item.extra}</small>
                        </span>
                        <span className="ccw-pick-source">{item.source}</span>
                      </div>
                    ))}
                </div>
              ) : null}
            </>
          )}
        </div>
      </>
    ) : (
      <>
        <Plate>Classes</Plate>
        {!race ? (
          <p className="ccw-panel">Choose your race first (Race tab): the race decides which classes you can take. The four race classes of the Adventurer's Backpack are only for their own race.</p>
        ) : (
          <PickList rows={classes} chosen={className} kind="class" onPick={chooseClass} blockedWhy={classBlocked} />
        )}
      </>
    )
  );
}
