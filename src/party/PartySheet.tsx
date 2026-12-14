import { coinWorth } from "../../shared/party/worth.mjs";
import { Field } from "../core/fields/Field";
import { useState } from "react";
import { Picture } from "../characters/ArtPicker";
import { Icon } from "../ui/icons";
import { hasLink, linkFrom, TOKEN_DRAG } from "../ui/linkDrag";
import type { Session } from "../session/useSession";
import { CrewSheet } from "./CrewSheet";
import { BastionTab, bastionsOn } from "./Bastion";
import { carriesCreatureDrop, dropOnCreature } from "../effects/drops";
import { has, rulesetFor } from "../../shared/rulesets/registry.mjs";
import { RestParty } from "../bookkeeping/RestParty";
import { GM } from "../ui/gmTitle";
import { OrderTab } from "./OrderTab";
import { PartyStash } from "./PartyStash";
import { PartyToken } from "./PartyToken";

// A coin as a coin (the GM asked for better than FG's lists): platinum, gold, electrum, silver,
// copper, a credit chip, a gem; another game's money a bronze coin with its name.
const METAL: [RegExp, string][] = [
  [/^pp$|plat/i, "platinum"],
  [/^(gp|gc)$|gold|crown/i, "gold"],
  [/^ep$|electrum/i, "electrum"],
  [/^sp$|silver|shield/i, "silver"],
  [/^cp$|copper|penn/i, "copper"],
  [/^(cr|mcr|kcr)$|credit/i, "credit"],
  [/gem|jewel/i, "gem"],
];
export function Coin({ name, amount }: { name: string; amount?: number }) {
  const metal = METAL.find(([test]) => test.test(name.trim()))?.[1] ?? "bronze";
  return (
    <span className={`coin coin-${metal}`} title={amount === undefined ? name : `${amount} ${name}`}>
      <i aria-hidden="true">{metal === "gem" ? "" : name.slice(0, 2).toUpperCase()}</i>
      {amount === undefined ? null : <b>{amount.toLocaleString()}</b>}
    </span>
  );
}

// A bar with its numbers on it (FG's HP and HD bars): green to red as it empties.
function Meter({ label, value, max, kind }: { label: string; value: number; max: number; kind: "hp" | "hd" }) {
  const share = max > 0 ? Math.max(0, Math.min(1, value / max)) : 0;
  return (
    <span className={`party-meter meter-${kind}${kind === "hp" && share <= 0.25 ? " low" : kind === "hp" && share <= 0.5 ? " mid" : ""}`} role="meter" aria-label={label} aria-valuemin={0} aria-valuemax={max} aria-valuenow={value} title={`${label}: ${value} of ${max}`}>
      <i style={{ inlineSize: `${share * 100}%` }} />
      <b>
        {label} {value}/{max}
      </b>
    </span>
  );
}

const ATTRIBUTES = ["strength", "dexterity", "constitution", "intelligence", "wisdom", "charisma"];
// A parcel's coins are the game's money (its manifest's party.currency, FG's coin list): credits for
// Traveller (MCr and Cr, as FG's MGT2) and Apeira Astra, gold crowns for Descending Darkness, gold
// pieces for Cairn; none for Fate (a parcel is things found, each written into a character's extras);
// Supply for Ironsworn and Starforged (it goes to the shared supply meter).
const TABS = [
  { id: "main", label: "Main" },
  { id: "inventory", label: "Inventory" },
  { id: "order", label: "Order" },
  { id: "xp", label: "XP" },
] as const;

function newKey() {
  return `id-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
}

// FG's party sheet. The GM edits it (the party record); players see it.
// A parcel item's Identified box: ticked by the GM, else its record's own (a magic item unidentified until then).
const isIdentified = (item: { identified?: number; item?: { isidentified?: unknown } | null }) => (item.identified !== undefined ? Number(item.identified) === 1 : !(item.item && String(item.item.isidentified ?? "1") === "0"));

export function PartySheet({ session, compact = false }: { session: Session; compact?: boolean }) {
  const party = session.party;
  const gm = session.role === "dm";
  const [tab, setTab] = useState<(typeof TABS)[number]["id"] | "crew" | "bastion">("main");
  const [checkStat, setCheckStat] = useState("strength");
  const [checkCl, setCheckCl] = useState(0);
  const [groupKind, setGroupKind] = useState<"check" | "save" | "skill">("check");
  const [groupMode, setGroupMode] = useState<"roll" | "ask">("roll");
  const [xp, setXp] = useState(0);
  const [itemName, setItemName] = useState("");
  const [itemCount, setItemCount] = useState(1);
  // FG's Sell %: what unassigned parcel items fetch, of their cost (50 by default).
  const [sellPercent, setSellPercent] = useState(50);
  // FG's Party Attack bonus.
  const [attackBonus, setAttackBonus] = useState(0);
  const [entryName, setEntryName] = useState("");
  const [entryXp, setEntryXp] = useState(0);
  const [awardReason, setAwardReason] = useState("");
  const [awardXp, setAwardXp] = useState(0);
  const [awardTarget, setAwardTarget] = useState("");
  const [dragZone, setDragZone] = useState<string | null>(null);
  const patch = (data: Record<string, unknown>) => void session.op({ op: "update", id: "party", patch: { data } }).catch(() => undefined);
  if (!party) return <p className="hint">The party sheet is on its way.</p>;

  const characters = Object.values(session.records).filter((record) => record.type === "character");
  const nonMembers = characters.filter((record) => !party.members.some((member) => member.id === record.id));
  // The campaign's game: its money, its kind of experience, its own tabs (docs/core-ui-design.md, 4.2).
  const game = rulesetFor(session.ruleset);
  const packParty = game.party as typeof game.party & { attack?: boolean; xpLabel?: string; xpHelp?: string };
  const isCustomPack = (game as { packGame?: { profile?: string } }).packGame?.profile === "custom";
  // Growth instead of experience (Cairn: Scars and what has changed), or milestones (Fate): the tab says so.
  const growth = game.party.xp === "growth";
  const milestones = game.party.xp === "milestone";
  // A game's own tabs first (Forged in the Dark: the crew sheet).
  const ownTabs = (game.party.tabs ?? []).filter((item) => item.first && (!item.feature || has(game, item.feature)) && (!item.gm || gm));
  const crew = ownTabs.some((item) => item.id === "crew");
  const showXpTab = gm && !(isCustomPack && game.party.xp === "none" && !packParty.xpHelp);
  const xpTabLabel = packParty.xpLabel || (growth ? "Growth" : milestones ? "Milestones" : "XP");
  const visibleTabs: { id: (typeof TABS)[number]["id"] | "crew" | "bastion"; label: string }[] = [
    ...ownTabs.map((item) => ({ id: item.id as "crew", label: item.label })),
    ...(showXpTab ? TABS : TABS.filter((item) => item.id !== "xp")).map((item) => (item.id === "xp" ? { ...item, label: xpTabLabel } : item)),
    // 5E 2024's bastions, when the game has them and the GM turned them on.
    ...(bastionsOn(session) ? [{ id: "bastion" as const, label: "Bastion" }] : []),
  ];
  const attributes = game.party.groupCheck ? game.party.groupCheck.stats : ATTRIBUTES;
  // The opposition on Fate's ladder instead of a challenge level.
  const ladder = has(game, "fatePoints");
  // The game's group rolls (its manifest), or its attributes as a check and a save (C&C; Fate: its skills).
  const declared = game.party.groupCheck ? game.party.groupCheck.rolls : undefined;
  const asOptions = attributes.map((value) => ({ value, label: value[0].toUpperCase() + value.slice(1) }));
  const groupRolls = declared?.length ? declared : ladder ? [{ kind: "check" as const, label: "Check", options: asOptions }] : [{ kind: "check" as const, label: "Check", options: asOptions }, { kind: "save" as const, label: "Save", options: asOptions }];
  const groupRoll = groupRolls.find((item) => item.kind === groupKind) ?? groupRolls[0];
  // The kind shown and rolled: the game's own when it has no such kind (Cairn: only saves).
  const rollKind = groupRoll?.kind ?? groupKind;
  const groupChoice = groupRoll?.options.some((option) => option.value === checkStat) ? checkStat : groupRoll?.options[0]?.value ?? "";
  // C&C's challenge level; every other game's DC.
  const cl = !declared && !ladder;
  const me = session.players.find((seat) => seat.id === session.selfId)?.name ?? "";

  return (
    <section
      className={[compact ? "party-sheet compact" : "party-sheet", dragZone === "sheet" ? "dropping" : ""].filter(Boolean).join(" ")}
      data-party-members={party.members.length}
      // FG's party sheet: a character dragged in (from Character Selection, the Characters list, a portrait) joins the party.
      onDragOver={(event) => {
        if (gm && event.dataTransfer.types.includes("application/x-kraken-record")) {
          event.preventDefault();
          if (dragZone !== "sheet") setDragZone("sheet");
        }
      }}
      onDragLeave={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null) && dragZone === "sheet") setDragZone(null);
      }}
      onDrop={(event) => {
        setDragZone(null);
        const id = event.dataTransfer.getData("application/x-kraken-record");
        if (!gm || !id || session.records[id]?.type !== "character" || party.members.some((member) => member.id === id)) return;
        event.preventDefault();
        patch({ members: [...party.members.map((item) => item.id), id] });
      }}
    >
      <nav className="party-tabs" role="tablist">
        {visibleTabs.map((item) => (
          <button key={item.id} type="button" role="tab" aria-selected={tab === item.id} onClick={() => setTab(item.id)}>
            {item.label}
          </button>
        ))}
      </nav>

      {tab === "crew" && crew ? <CrewSheet session={session} /> : null}

      {tab === "main" ? (
        <div className="party-main">
          <PartyToken session={session} name={party.name ?? "Party"} token={party.token ?? ""} gm={gm} />
          {party.members.length === 0 ? (
            <p className="hint empty-state">
              <b>No one is in the party yet</b>
              {gm
                ? characters.length
                  ? "Drag a character here from Character Selection (Characters in the sidebar), or choose one below: their hit points, armour and coins gather here."
                  : "There are no characters yet: make them in Character Selection (Characters in the sidebar), then drag them here."
                : GM("The GM adds characters to the party.")}
            </p>
          ) : null}
          <ul className="party-members">
            {party.members.map((member) => {
              const current = member.hp - member.wounds;
              const canDragMember = gm || (me !== "" && member.owner === me);
              return (
                <li
                  key={member.id}
                  data-member={member.id}
                  className={dragZone === member.id ? "dropping" : undefined}
                  // Dragged onto a map (the table's, or Map Studio's Play test), the character's token is placed/moved there.
                  draggable={canDragMember}
                  title={canDragMember ? "Drag onto a map to place or move token" : undefined}
                  onDragStart={(event) => {
                    if (!canDragMember || (event.target as HTMLElement).closest("input, button, select")) return;
                    event.dataTransfer.setData("application/x-kraken-record", member.id);
                    event.dataTransfer.setData(TOKEN_DRAG, JSON.stringify({ name: member.name, record: member.id, art: session.recordArtUrl(member.id, "token") }));
                    event.dataTransfer.effectAllowed = "copyMove";
                  }}
                  // An effect or a roll dropped on a member lands on that character (its token or tracker entry).
                  onDragOver={(event) => {
                    if (carriesCreatureDrop([...event.dataTransfer.types])) {
                      event.preventDefault();
                      if (dragZone !== member.id) setDragZone(member.id);
                    }
                  }}
                  onDragLeave={(event) => {
                    if (!event.currentTarget.contains(event.relatedTarget as Node | null) && dragZone === member.id) setDragZone(null);
                  }}
                  onDrop={(event) => {
                    setDragZone(null);
                    if (!carriesCreatureDrop([...event.dataTransfer.types])) return;
                    event.preventDefault();
                    dropOnCreature(event.dataTransfer, { recordId: member.id }, { ct: session.ct, effects: session.effects, entryOfRecord: (recordId) => session.combat.entries.find((item) => item.recordId === recordId)?.id }, session.role === "dm");
                  }}
                >
                  <span className="party-face">{member.portrait ? <Picture session={session} id={member.portrait} alt="" still /> : member.name.slice(0, 1)}</span>
                  <span className="party-who">
                    <b>{member.name}</b>
                    <small>
                      {[[member.race, member.classes].filter(Boolean).join(" "), member.owner].filter(Boolean).join(" · ")}
                    </small>
                    {member.abilities?.length ? (
                      <span className="party-abilities" data-party-abilities={member.id}>
                        {member.abilities.map((ability) => (
                          // FG's: the GM double-clicks a member's ability for its check (Shift: its save).
                          <span
                            key={ability.key}
                            className="party-ability"
                            title={gm ? `${ability.key} ${ability.score}: double-click for a ${ability.key} check (Shift: save)` : `${ability.key} ${ability.score}`}
                            data-party-ability={ability.key}
                            onDoubleClick={(event) => {
                              if (!gm) return;
                              // Its full name ("STR": strength), from the game's list or the six.
                              const stat = [...attributes, "strength", "dexterity", "constitution", "intelligence", "wisdom", "charisma"].find((name) => name.slice(0, 3).toUpperCase() === ability.key) ?? ability.key.toLowerCase();
                              session.partyRoll({ kind: event.shiftKey ? "save" : "check", attribute: stat, dc: checkCl, mode: "roll", members: [member.id] });
                            }}
                          >
                            <small>{ability.key}</small>
                            {ability.score}
                            <i className={ability.bonus > 0 ? "up" : ability.bonus < 0 ? "down" : ""}>{ability.bonus >= 0 ? `+${ability.bonus}` : ability.bonus}</i>
                          </span>
                        ))}
                      </span>
                    ) : null}
                    {member.saves?.length ? (
                      <span className="party-saves" data-party-saves={member.id}>
                        <small className="party-saves-label">Saves</small>
                        {member.saves.map((save) => (
                          <span
                            key={save.key}
                            className={`party-save${save.prof ? " prof" : ""}`}
                            title={gm ? `${save.key} save (${save.bonus >= 0 ? `+${save.bonus}` : save.bonus}${save.prof ? ", proficient/prime" : ""}): double-click to roll` : `${save.key} save ${save.bonus >= 0 ? `+${save.bonus}` : save.bonus}`}
                            data-party-save={save.key}
                            onDoubleClick={() => {
                              if (!gm) return;
                              session.partyRoll({ kind: "save", attribute: save.stat, dc: checkCl, mode: "roll", members: [member.id] });
                            }}
                          >
                            <small>{save.key}</small>
                            <b>{save.bonus >= 0 ? `+${save.bonus}` : save.bonus}</b>
                          </span>
                        ))}
                      </span>
                    ) : null}
                    {member.passive || member.passives || member.senses?.length ? (
                      <small className="party-senses">
                        <Icon name="eye" size={12} />{" "}
                        {[
                          member.passives?.perc || member.passive ? `PP ${member.passives?.perc || member.passive}` : "",
                          member.passives?.ins ? `PI ${member.passives.ins}` : "",
                          member.passives?.inv ? `PInv ${member.passives.inv}` : "",
                          ...(member.senses ?? []),
                        ]
                          .filter(Boolean)
                          .join(" · ")}
                      </small>
                    ) : null}
                    {member.defenses ? (
                      <small className="party-senses" data-defenses>
                        <Icon name="shield" size={12} /> {member.defenses}
                      </small>
                    ) : null}
                  </span>
                  {!member.fate && !member.forged && !member.ironsworn && member.hp > 0 ? (
                    <span className="party-bars">
                      <Meter label="HP" value={current} max={member.hp} kind="hp" />
                      {member.hitdice ? <Meter label={`HD${member.hitdice.die ? ` ${member.hitdice.die}` : ""}`} value={member.hitdice.total - member.hitdice.used} max={member.hitdice.total} kind="hd" /> : null}
                    </span>
                  ) : null}
                  {member.fate ? (
                    // Fate: no hit points, armour or experience: fate points and refresh, the high concept, milestones.
                    <>
                      <span className="party-stat" title={`${member.fate.highconcept}${member.fate.trouble ? `; trouble: ${member.fate.trouble}` : ""}${member.fate.consequences.length ? `; consequences: ${member.fate.consequences.join(", ")}` : ""}`} data-fate-member={member.id}>
                        <small>Fate points</small>
                        {member.fate.fatepoints}/{member.fate.refresh}
                      </span>
                      <span className="party-stat" title={member.fate.milestones.join("; ") || "No milestones yet"}>
                        <small>Milestones</small>
                        {member.fate.milestones.length}
                      </span>
                    </>
                  ) : member.forged ? (
                    // Forged in the Dark: Harm & Stress (no D&D HP/AC/XP).
                    <>
                      <span className="party-stat" title={member.forged.harm.length ? `Harm: ${member.forged.harm.join(", ")}` : "No harm"}>
                        <small>Harm</small>
                        {member.forged.harm.length}
                      </span>
                      <span className="party-stat" title={`${member.forged.playbook}${member.forged.alias ? ` "${member.forged.alias}"` : ""}: stress ${member.forged.stress}/${member.forged.stressmax}, trauma ${member.forged.traumas.join(", ") || "none"}${member.forged.harm.length ? `; harm: ${member.forged.harm.join(", ")}` : ""}; stash ${member.forged.stash}${member.forged.status ? `; ${member.forged.status}` : ""}`} data-forged-member={member.id}>
                        <small>Stress</small>
                        {member.forged.stress}/{member.forged.stressmax}
                      </span>
                    </>
                  ) : member.ironsworn ? (
                    // Ironsworn / Starforged: Health, Spirit, Supply, Momentum (no AC/XP).
                    <>
                      <span className="party-stat" title="Health / Spirit / Supply">
                        <small>H / Sp / Su</small>
                        {member.ironsworn.health}/{member.ironsworn.spirit}/{member.ironsworn.supply}
                      </span>
                      <span className="party-stat" title="Momentum">
                        <small>Momentum</small>
                        {member.ironsworn.momentum >= 0 ? `+${member.ironsworn.momentum}` : member.ironsworn.momentum}
                      </span>
                    </>
                  ) : member.traveller ? (
                    // Traveller: Armour & UPP (no AC/XP).
                    <>
                      <span className="party-stat" title="Armour">
                        <small>Armour</small>
                        {member.traveller.armour}
                      </span>
                      {member.traveller.upp ? (
                        <span className="party-stat" title={member.traveller.careers || "UPP"}>
                          <small>UPP</small>
                          {member.traveller.upp}
                        </span>
                      ) : null}
                    </>
                  ) : member.cairn ? (
                    <>
                      <span className="party-stat" title="Armour">
                        <small>Armour</small>
                        {member.ac}
                      </span>
                      <span className="party-stat" title={`STR ${member.cairn.str}, DEX ${member.cairn.dex}, WIL ${member.cairn.wil}; ${member.cairn.slots} of 10 slots, ${member.cairn.fatigue} Fatigue${member.cairn.status ? `; ${member.cairn.status}` : ""}`} data-cairn-member={member.id}>
                        <small>STR/DEX/WIL</small>
                        {member.cairn.str}/{member.cairn.dex}/{member.cairn.wil}
                      </span>
                    </>
                  ) : member.customCols?.length ? (
                    <>
                      {member.customCols.map((col, idx) => (
                        <span key={`${col.label}-${idx}`} className="party-stat" data-party-custom-col={col.label} style={col.color ? { color: col.color } : undefined}>
                          <small>{col.label}</small>
                          {col.value}
                        </span>
                      ))}
                    </>
                  ) : (
                    <>
                      <span className="party-stat" title="Armour class">
                        <small>AC</small>
                        {member.ac}
                      </span>
                      <span className={`party-stat${member.expnext > 0 && member.exp >= member.expnext ? " ready-level" : ""}`} title={member.expnext > 0 && member.exp >= member.expnext ? "Ready to level up!" : "Experience / next level"}>
                        <small>{member.expnext > 0 && member.exp >= member.expnext ? "XP ↑" : "XP"}</small>
                        {member.exp}
                        {member.expnext ? `/${member.expnext}` : ""}
                      </span>
                    </>
                  )}
                  {gm ? (
                    <button type="button" className="party-remove" aria-label={`Remove ${member.name} from party`} title="Take out of the party" onClick={() => patch({ members: party.members.filter((item) => item.id !== member.id).map((item) => item.id) })}>
                      ×
                    </button>
                  ) : null}
                </li>
              );
            })}
          </ul>
          {gm ? (
            <div className="party-controls">
              <button
                type="button"
                data-action="party-ready-check"
                title="After a break: ask the players at the table if they are back; chat shows who is and who is not"
                disabled={!session.players.some((seat) => seat.role === "player" && !seat.lost)}
                onClick={() => session.tableCommand({ type: "ready-check" })}
              >
                Ready check
              </button>
              {/* Who is here tonight: every character of a player at the table joins, and the GM's own (no player holds
                  them); one whose player is not here leaves. */}
              <button
                type="button"
                data-action="party-from-here"
                title={GM("Add every character of the players at the table now and your own (the GM's: characters no player holds), and take out those whose player is not here")}
                onClick={() => {
                  const here = new Set(session.players.filter((seat) => seat.role === "player" && !seat.lost).map((seat) => seat.name));
                  const keep = party.members.filter((member) => {
                    const owner = session.records[member.id]?.owner;
                    return !owner || here.has(owner);
                  });
                  // The GM's own characters (no player holds them) join too: a GM may run one in the party.
                  const joining = characters.filter((record) => (!record.owner || here.has(record.owner)) && !keep.some((member) => member.id === record.id));
                  patch({ members: [...keep.map((member) => member.id), ...joining.map((record) => record.id)] });
                }}
              >
                Party from who's here
              </button>
              {nonMembers.length > 0 ? (
                <select
                  aria-label="Add to the party"
                  value=""
                  onChange={(event) => {
                    if (event.target.value) patch({ members: [...party.members.map((item) => item.id), event.target.value] });
                  }}
                >
                  <option value="">Add a character…</option>
                  {nonMembers.map((record) => (
                    <option key={record.id} value={record.id}>
                      {record.name}
                      {record.owner ? ` (${record.owner})` : ""}
                    </option>
                  ))}
                </select>
              ) : null}
              {/* Forged in the Dark has no group checks: a group action is on the Score panel. */}
              {game.party.groupCheck === false ? null : (
                // The group roll (FG's party sheet roll): a check, save or skill, rolled for them now or asked of the players.
                <div className="party-group" aria-label="Group roll" data-party-roll={rollKind}>
                  <select aria-label="Roll kind" value={rollKind} onChange={(event) => setGroupKind(event.target.value as "check" | "save" | "skill")}>
                    {groupRolls.map((item) => (
                      <option key={item.kind} value={item.kind}>
                        {item.label}
                      </option>
                    ))}
                  </select>
                  <select aria-label="What they roll" value={groupChoice} onChange={(event) => setCheckStat(event.target.value)}>
                    {(groupRoll?.options ?? []).map((option) => (
                      <option key={option.value} value={option.value}>
                        {option.label}
                      </option>
                    ))}
                  </select>
                  <label title={ladder ? "The opposition on the ladder (2: Fair)" : "The DC (0: none)"}>
                    {ladder ? "vs" : cl ? "CL" : "DC"} <input type="number" min={0} value={checkCl} onChange={(event) => setCheckCl(Number(event.target.value) || 0)} style={{ width: "3.5rem" }} />
                  </label>
                  <span className="party-roll-mode" role="group" aria-label="Who rolls">
                    <button type="button" aria-pressed={groupMode === "roll"} aria-label="Roll for the party" data-party-mode="roll" title="Roll for them: the host rolls every member's sheet roll now" onClick={() => setGroupMode("roll")}>
                      <Icon name="d20" size={14} />
                    </button>
                    <button type="button" aria-pressed={groupMode === "ask"} aria-label="Ask players to roll" data-party-mode="ask" title="Ask the players: a card in chat each owner rolls from (their own modifier box); you can roll for anyone offline" onClick={() => setGroupMode("ask")}>
                      <Icon name="chat" size={14} />
                    </button>
                  </span>
                  <button
                    type="button"
                    className="play-button"
                    data-action="party-roll"
                    aria-label={groupMode === "ask" ? "Ask players to roll" : "Roll group check"}
                    title={groupMode === "ask" ? "Send a roll prompt card to players in chat" : "Roll this check for every party member"}
                    onClick={() => session.partyRoll({ kind: rollKind, ...(rollKind === "skill" ? { skill: groupChoice } : { attribute: groupChoice }), dc: checkCl, mode: groupMode })}
                    disabled={party.members.length === 0 || !groupChoice}
                  >
                    {groupMode === "ask" ? "Ask" : <><Icon name="d20" size={14} /> Roll</>}
                  </button>
                  {/* FG's Party Attack: a d20 + bonus at each member's AC (only for AC-based combat rulesets). */}
                  {(packParty.attack !== undefined ? packParty.attack : !["fate", "forged", "ironsworn", "starforged", "cairn", "mgt2"].includes(game.id)) ? (
                    <span className="party-attack cc-inline">
                      <label>
                        Attack +<input type="number" value={attackBonus} onChange={(event) => setAttackBonus(Number(event.target.value) || 0)} style={{ width: "3.6rem" }} aria-label="Party attack bonus" />
                      </label>
                      <button type="button" data-action="party-attack" onClick={() => session.partyAttack(attackBonus)}>
                        Attack the party
                      </button>
                    </span>
                  ) : null}
                </div>
              )}
            </div>
          ) : null}
          {gm && party.members.length ? <RestParty session={session} /> : null}
        </div>
      ) : null}

      {tab === "inventory" ? (
        <div className="party-inventory">
          {gm ? (
            <div
              className={dragZone === "parcel" ? "party-parcel dropping" : "party-parcel"}
              data-parcel-drop
              title="Drop a treasure parcel here: its coins and items join the parcel"
              onDragOver={(event) => {
                if (hasLink(event)) {
                  event.preventDefault();
                  if (dragZone !== "parcel") setDragZone("parcel");
                }
              }}
              onDragLeave={(event) => {
                if (!event.currentTarget.contains(event.relatedTarget as Node | null) && dragZone === "parcel") setDragZone(null);
              }}
              onDrop={(event) => {
                setDragZone(null);
                const link = linkFrom(event);
                const record = link && link.kind === "record" ? session.records[link.record] : null;
                if (record?.type !== "treasureparcel") return;
                event.preventDefault();
                void session.content("parcel", { action: "party", id: record.id });
              }}
            >
              <h3>Parcel to hand out</h3>
              <div className="parcel-coins">
                {[...new Set([...(session.options.currencies?.length ? session.options.currencies : game.party.currency), ...Object.keys(party.parcel.coins ?? {}).filter((coin) => Number(party.parcel.coins?.[coin]) > 0)])].map((coin) => (
                  <label key={coin}>
                    <Coin name={coin} />
                    {/* Sent when it is left or on Enter (each keystroke waiting on the host's echo lost letters). */}
                    <Field value={party.parcel.coins?.[coin] ?? 0} number editable label={`Parcel ${coin}`} onSave={(text) => patch({ parcel: { coins: { [coin]: Math.max(0, Number(text) || 0) } } })} />
                  </label>
                ))}
              </div>
              {(() => {
                // FG's currency values: the parcel's coins' worth in the first coin.
                const worth = coinWorth(Object.entries(party.parcel.coins ?? {}).map(([name, amount]) => ({ name, amount: Number(amount) || 0 })), session.options.currencyInfo);
                const first = (session.options.currencies?.length ? session.options.currencies : game.party.currency)[0] ?? "";
                return worth === null ? null : (
                  <p className="hint" data-parcel-worth={worth}>
                    Worth {worth} {first}
                  </p>
                );
              })()}
              <ul className="sheet-list">
                {Object.entries(party.parcel.items ?? {}).map(([id, item]) => (
                  <li key={id}>
                    {/* FG's Identified: until ticked, players see it by its unidentified name. */}
                    <span className="cc-inline">
                      <input type="checkbox" title="Identified (players see its real name)" aria-label={`${item.name} identified`} checked={isIdentified(item)} onChange={(event) => session.partyIdentify(id, event.target.checked)} />
                      {item.name} ×{item.count}
                    </span>
                    <select
                      aria-label={`Who gets ${item.name}`}
                      value={item.assign ?? ""}
                      onChange={(event) => patch({ parcel: { items: { [id]: { assign: event.target.value } } } })}
                    >
                      <option value="">Unassigned (sell / stash)</option>
                      {party.members.map((m) => (
                        <option key={m.id} value={m.name}>{m.name}</option>
                      ))}
                      {item.assign && !party.members.some((m) => m.name === item.assign) ? <option value={item.assign}>{item.assign}</option> : null}
                    </select>
                    <button type="button" onClick={() => patch({ parcel: { items: { [id]: null } } })} title="Take out of the parcel">
                      ×
                    </button>
                  </li>
                ))}
              </ul>
              <form
                className="parcel-add"
                onSubmit={(event) => {
                  event.preventDefault();
                  if (!itemName.trim()) return;
                  patch({ parcel: { items: { [newKey()]: { name: itemName.trim(), count: Math.max(1, itemCount), assign: "" } } } });
                  setItemName("");
                  setItemCount(1);
                }}
              >
                <input placeholder="Item" value={itemName} onChange={(event) => setItemName(event.target.value)} list="party-item-names" />
                <datalist id="party-item-names">
                  {Object.values(session.records)
                    .filter((record) => record.type === "item")
                    .slice(0, 400)
                    .map((record) => (
                      <option key={record.id} value={record.name} />
                    ))}
                </datalist>
                <input type="number" min={1} value={itemCount} onChange={(event) => setItemCount(Number(event.target.value) || 1)} style={{ width: "4rem" }} />
                <button type="submit">Add</button>
              </form>
              <span className="parcel-actions cc-inline">
                <button type="button" className="play-button" onClick={() => session.partyDistribute()} disabled={party.members.length === 0}>
                  Distribute
                </button>
                {/* FG's Identify All and Sell (unassigned items at a percent of their cost). */}
                <button type="button" data-action="parcel-identify-all" disabled={!Object.keys(party.parcel.items ?? {}).length} onClick={() => session.partyIdentify("", true)}>
                  Identify all
                </button>
                <button type="button" data-action="parcel-sell" title="Sell every item no one is assigned, at this percent of its cost, into the parcel's coins" disabled={!Object.values(party.parcel.items ?? {}).some((item) => !String(item.assign ?? "").trim())} onClick={() => session.partySell(sellPercent)}>
                  Sell
                </button>
                <label>
                  at <input type="number" min={0} max={200} value={sellPercent} onChange={(event) => setSellPercent(Number(event.target.value) || 0)} style={{ width: "4rem" }} aria-label="Sell percent" />%
                </label>
              </span>
            </div>
          ) : (
            // FG's Loot for the players: the parcel's coins and items (unidentified ones by their unidentified names).
            <div className="party-loot-view">
              <h3>Loot</h3>
              <p className="cc-inline">
                {Object.entries(party.parcel.coins ?? {})
                  .filter(([, amount]) => Number(amount) > 0)
                  .map(([coin, amount]) => `${amount} ${coin}`)
                  .join(", ") || "No coins."}
              </p>
              <ul className="sheet-list">
                {Object.entries(party.parcel.items ?? {}).map(([id, item]) => (
                  <li key={id}>
                    {item.name} ×{item.count}
                  </li>
                ))}
              </ul>
            </div>
          )}
          <PartyStash session={session} stash={party.stash ?? []} />
          {/* FG's PSIN: what everyone carries, when the GM lets players see it. */}
          {party.carried !== false ? (
          <>
          <h3>Party inventory</h3>
          <ul className="sheet-list">
            {party.inventory.length === 0 ? <li className="hint empty-state">Nothing carried yet. What the party's characters carry is listed here.</li> : null}
            {party.inventory.map((row) => (
              <li key={row.name}>
                <span>
                  {row.name} ×{row.count}
                </span>
                <small className="hint">
                  {Object.entries(row.carriedBy)
                    .map(([who, count]) => `${who} ${count}`)
                    .join(", ")}
                </small>
              </li>
            ))}
          </ul>
          <h3>Coins</h3>
          <ul className="sheet-list">
            {party.members.length === 0 ? <li className="hint empty-state">Each member's purse shows here.</li> : null}
            {party.members.map((member) => (
              <li key={member.id}>
                <span>{member.name}</span>
                <span className="coin-row" data-member-coins={member.id}>
                  {member.coins.length ? member.coins.map((coin) => <Coin key={coin.name} name={coin.name} amount={coin.amount} />) : "—"}
                </span>
              </li>
            ))}
          </ul>
          </>
          ) : null}
        </div>
      ) : null}

      {tab === "order" ? <OrderTab session={session} party={party} /> : null}
      {tab === "bastion" && bastionsOn(session) ? <BastionTab session={session} party={party} /> : null}

      {tab === "xp" && gm && growth ? (
        <div className="party-xp" data-cairn-growth>
          <p className="hint">{packParty.xpHelp || (game.id === "cairn" ? "Cairn has no experience points: characters grow from what happens to them. Write a change on a character (its sheet's Growth tab), or here." : "Characters advance through growth rather than experience points.")}</p>
          <ul className="sheet-list">
            {party.members.map((member) => (
              <li key={member.id}>
                <b>{member.name}</b>
                <small className="hint">
                  {member.cairn ? (
                    <>
                      {member.cairn.scars.length ? `Scars: ${member.cairn.scars.join(", ")}. ` : ""}
                      {member.cairn.growth.length ? `Growth: ${member.cairn.growth.join("; ")}` : "No growth yet."}
                    </>
                  ) : member.customCols?.length ? member.customCols.map((c) => `${c.label}: ${c.value}`).join(" · ") : `Level ${member.level || 1}`}
                </small>
              </li>
            ))}
          </ul>
          {game.id === "cairn" ? (
          <form
            className="parcel-add"
            onSubmit={(event) => {
              event.preventDefault();
              const form = new FormData(event.currentTarget);
              const who = String(form.get("who") ?? "");
              const text = String(form.get("text") ?? "").trim();
              if (who && text) void session.cairnAction(who, "growth", { text });
              event.currentTarget.reset();
            }}
          >
            <select name="who" aria-label="Who grows">
              {party.members.map((member) => (
                <option key={member.id} value={member.id}>
                  {member.name}
                </option>
              ))}
            </select>
            <input name="text" placeholder="What changed, and why" aria-label="Growth" />
            <button type="submit" disabled={party.members.length === 0}>
              Add growth
            </button>
          </form>
          ) : null}
        </div>
      ) : null}

      {tab === "xp" && gm && milestones ? (
        <div className="party-xp" data-fate-milestones>
          <p className="hint">{packParty.xpHelp || (game.id === "fate" ? "Fate has no experience points: characters change at milestones. A minor one at a session's end; a significant one at a scenario's (a skill point); a major one at an arc's (a refresh more)." : "Characters advance at story milestones.")}</p>
          <ul className="sheet-list">
            {party.members.map((member) => (
              <li key={member.id}>
                <b>{member.name}</b> <small className="hint">{member.fate ? (member.fate.milestones.length ? member.fate.milestones.join("; ") : "No milestones yet.") : member.customCols?.length ? member.customCols.map((c) => `${c.label}: ${c.value}`).join(" · ") : `Level ${member.level || 1}`}</small>
              </li>
            ))}
          </ul>
          {game.id === "fate" ? (
          <p className="cc-inline">
            {(["minor", "significant", "major"] as const).map((kind) => (
              <button key={kind} type="button" data-action={`party-milestone-${kind}`} disabled={party.members.length === 0} onClick={() => party.members.forEach((member) => void session.fateAction(member.id, "milestone", { kind }))}>
                Everyone: a {kind} milestone
              </button>
            ))}
          </p>
          ) : null}
        </div>
      ) : null}

      {tab === "xp" && gm && !growth && !milestones ? (
        <div className="party-xp">
          {(() => {
            const customAwards = party.awards ?? {};
            const bankedXp =
              Object.values(party.encounters).reduce((sum, e) => sum + (e.awarded ? 0 : Number(e.xp) || 0), 0) +
              Object.values(party.quests).reduce((sum, e) => sum + (e.awarded ? 0 : Number(e.xp) || 0), 0) +
              Object.values(customAwards).reduce((sum, e) => sum + (e.awarded ? 0 : Number(e.xp) || 0), 0);
            const hasBanked =
              Object.values(party.encounters).some((e) => !e.awarded) ||
              Object.values(party.quests).some((e) => !e.awarded) ||
              Object.values(customAwards).some((e) => !e.awarded);
            return (
              <div className="xp-mode-bar">
                <label>
                  Earned XP{" "}
                  <select value={session.options.xpMode ?? "bank"} aria-label="Experience awards mode" data-setting="xp-mode" onChange={(event) => session.setTableOptions({ xpMode: event.target.value as "bank" | "immediate" })}>
                    <option value="bank">Bank in party sheet (distribute later)</option>
                    <option value="immediate">Award as it is earned</option>
                  </select>
                </label>
                <span className="hint" data-xp-banked>
                  Banked: <b>{bankedXp}</b> XP
                </span>
                <button type="button" data-action="xp-distribute-all" disabled={!hasBanked || party.members.length === 0} onClick={() => session.partyAward("all")}>
                  Distribute all banked XP
                </button>
              </div>
            );
          })()}
          <div className="xp-list xp-custom-section">
            <h3>
              Custom XP Awards <small className="hint">(good RP, ideas, mysteries &amp; clever solutions — never auto-applied)</small>
              <button type="button" data-action="xp-award-all-custom" onClick={() => session.partyAward("awards")} disabled={!Object.values(party.awards ?? {}).some((entry) => !entry.awarded) || party.members.length === 0}>
                Award all
              </button>
            </h3>
            <form
              className="xp-custom-form"
              onSubmit={(event) => {
                event.preventDefault();
                if (!awardReason.trim() || awardXp <= 0) return;
                session.partyAddAward({ reason: awardReason.trim(), xp: awardXp, member: awardTarget, awardNow: false });
                setAwardReason("");
                setAwardXp(0);
              }}
            >
              <textarea
                rows={2}
                maxLength={300}
                placeholder="Write a sentence or two about why this XP is awarded (e.g., clever plan, great RP, solved the mystery)…"
                aria-label="Reason for XP award"
                value={awardReason}
                onChange={(event) => setAwardReason(event.target.value)}
              />
              <div className="xp-custom-controls">
                <label>
                  XP <input type="number" min={1} value={awardXp || ""} placeholder="XP" aria-label="Custom XP amount" onChange={(event) => setAwardXp(Number(event.target.value) || 0)} style={{ width: "5.5rem" }} />
                </label>
                <label>
                  For{" "}
                  <select value={awardTarget} aria-label="XP recipient" onChange={(event) => setAwardTarget(event.target.value)}>
                    <option value="">Entire party (split)</option>
                    {party.members.map((member) => (
                      <option key={member.id} value={member.id}>
                        {member.name} (single character)
                      </option>
                    ))}
                  </select>
                </label>
                <button type="submit" data-action="xp-bank-custom" disabled={!awardReason.trim() || awardXp <= 0}>
                  Bank for later
                </button>
                <button
                  type="button"
                  data-action="xp-award-now-custom"
                  disabled={!awardReason.trim() || awardXp <= 0 || party.members.length === 0}
                  onClick={() => {
                    if (!awardReason.trim() || awardXp <= 0) return;
                    session.partyAddAward({ reason: awardReason.trim(), xp: awardXp, member: awardTarget, awardNow: true });
                    setAwardReason("");
                    setAwardXp(0);
                  }}
                >
                  Award now
                </button>
              </div>
            </form>
            <ul className="sheet-list">
              {Object.keys(party.awards ?? {}).length === 0 ? <li className="hint empty-state">No custom XP awards yet: add one above for RP, clever ideas, or solved mysteries.</li> : null}
              {Object.entries(party.awards ?? {}).map(([id, entry]) => (
                <li key={id} className={entry.awarded ? "awarded" : ""}>
                  <span className="xp-award-reason">
                    {entry.reason || entry.name}
                    <small className="xp-award-who"> · {entry.memberName || "Entire party"}</small>
                  </span>
                  <span>{entry.xp} XP</span>
                  {entry.awarded ? (
                    <small className="hint">awarded</small>
                  ) : (
                    <button type="button" data-action="xp-award-custom" disabled={party.members.length === 0} onClick={() => session.partyAward("awards", id)}>
                      Award
                    </button>
                  )}
                  <button type="button" onClick={() => patch({ awards: { [id]: null } })} title="Remove">
                    ×
                  </button>
                </li>
              ))}
            </ul>
          </div>
          <form
            className="xp-award"
            onSubmit={(event) => {
              event.preventDefault();
              if (xp > 0) session.partyAwardXP(xp);
              setXp(0);
            }}
          >
            <label>
              Quick XP <input type="number" min={0} value={xp} onChange={(event) => setXp(Number(event.target.value) || 0)} style={{ width: "6rem" }} />
            </label>
            <button type="submit" disabled={party.members.length === 0}>
              Award to the party
            </button>
          </form>
          {/* FG's XP dropped on one character: theirs alone. */}
          <ul className="sheet-list party-xp-members">
            {party.members.map((member) => (
              <li key={member.id} className="cc-inline">
                <span>{member.name}</span>
                <small className="hint">
                  {member.exp ?? 0}
                  {member.expnext ? ` / ${member.expnext}` : ""} XP
                </small>
                <form
                  className="cc-inline"
                  onSubmit={(event) => {
                    event.preventDefault();
                    const input = event.currentTarget.elements.namedItem("xp") as HTMLInputElement;
                    const amount = Number(input.value) || 0;
                    if (amount > 0) session.partyAwardXP(amount, member.id);
                    input.value = "";
                  }}
                >
                  <input name="xp" type="number" min={1} placeholder="XP" aria-label={`XP for ${member.name}`} style={{ width: "5rem" }} />
                  <button type="submit" data-action="xp-to-member">Give</button>
                </form>
              </li>
            ))}
          </ul>
          {(["encounters", "quests"] as const).map((kind) => (
            <div key={kind} className="xp-list">
              <h3>
                {kind === "encounters" ? "Encounters" : "Quests"}
                <button type="button" onClick={() => session.partyAward(kind)} disabled={!Object.values(party[kind]).some((entry) => !entry.awarded)}>
                  Award
                </button>
              </h3>
              <ul className="sheet-list">
                {Object.keys(party[kind]).length === 0 ? <li className="hint empty-state">{kind === "encounters" ? "No encounters yet: add one below with its XP." : "No quests yet: add one below with its XP."}</li> : null}
                {Object.entries(party[kind]).map(([id, entry]) => (
                  <li key={id} className={entry.awarded ? "awarded" : ""}>
                    <span>{entry.name}</span>
                    <span>{entry.xp} XP</span>
                    {entry.awarded ? <small className="hint">awarded</small> : <button type="button" onClick={() => session.partyAward(kind, id)}>Award</button>}
                    <button type="button" onClick={() => patch({ [kind]: { [id]: null } })} aria-label={`Remove ${entry.name}`} title="Remove">
                      ×
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          ))}
          {/* FG's XP tab: quests and encounters dropped on it from their lists (an encounter's XP from its creatures). */}
          <div
            className={dragZone === "xp" ? "xp-drop record-drop dropping" : "xp-drop record-drop"}
            data-xp-drop
            onDragOver={(event) => {
              if (hasLink(event)) {
                event.preventDefault();
                if (dragZone !== "xp") setDragZone("xp");
              }
            }}
            onDragLeave={(event) => {
              if (!event.currentTarget.contains(event.relatedTarget as Node | null) && dragZone === "xp") setDragZone(null);
            }}
            onDrop={(event) => {
              setDragZone(null);
              const link = linkFrom(event);
              const record = link && link.kind === "record" ? session.records[link.record] : null;
              if (record?.type !== "quest" && record?.type !== "battle") return;
              event.preventDefault();
              void (record.type === "quest" ? session.content("quest", { action: "party", id: record.id }) : session.content("encounter", { action: "end", id: record.id }));
            }}
          >
            <span className="hint">Drop a quest (Quests) or an encounter (Encounters) here.</span>
            <form
              className="parcel-add"
              onSubmit={(event) => {
                event.preventDefault();
                if (!entryName.trim()) return;
                // A new quest record, onto the XP tab at once (it is in the Quests list, to write up and share).
                void session
                  .content<{ id: string }>("quest", { action: "create", name: entryName.trim(), xp: Math.max(0, entryXp) })
                  .then((quest) => session.content("quest", { action: "party", id: quest.id }));
                setEntryName("");
                setEntryXp(0);
              }}
            >
              <input placeholder="A new quest" aria-label="New quest name" value={entryName} onChange={(event) => setEntryName(event.target.value)} />
              <input type="number" min={0} value={entryXp} onChange={(event) => setEntryXp(Number(event.target.value) || 0)} style={{ width: "5rem" }} aria-label="XP" />
              <button type="submit" data-kind="quests">
                New quest
              </button>
            </form>
          </div>
        </div>
      ) : null}
    </section>
  );
}
