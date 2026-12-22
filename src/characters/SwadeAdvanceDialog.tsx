import { useEffect, useId, useMemo, useRef, useState, useSyncExternalStore } from "react";
import type { Session, TableRecord } from "../session/useSession";
import { FormattedText } from "../books/records/FormattedText";

// Authentic Savage Worlds Adventure Edition (SWADE) & Savage Rifts Advancement Dialog.
// Characters advance every session/milestone via Advances (Novice 0-3, Seasoned 4-7,
// Veteran 8-11, Heroic 12-15, Legendary 16+). On each Advance, choose one of:
//   1. Gain a New Edge
//   2. Increase Skills (1 skill >= linked attribute, or 2 skills < linked attribute)
//   3. Increase an Attribute by 1 die type (once per Rank, or every 2 Advances at Legendary)
//   4. Reduce a Major Hindrance to Minor, or remove a Minor Hindrance

export const SWADE_DICE = ["d4", "d6", "d8", "d10", "d12"] as const;
export const SWADE_ATTRS = [
  { key: "agility", label: "Agility", short: "AGI" },
  { key: "smarts", label: "Smarts", short: "SMA" },
  { key: "spirit", label: "Spirit", short: "SPI" },
  { key: "strength", label: "Strength", short: "STR" },
  { key: "vigor", label: "Vigor", short: "VIG" },
] as const;

export const SWADE_SKILL_LINKS: Record<string, { label: string; attr: string; core?: boolean }> = {
  athletics: { label: "Athletics", attr: "agility", core: true },
  commonknowledge: { label: "Common Knowledge", attr: "smarts", core: true },
  notice: { label: "Notice", attr: "smarts", core: true },
  persuasion: { label: "Persuasion", attr: "spirit", core: true },
  stealth: { label: "Stealth", attr: "agility", core: true },
  fighting: { label: "Fighting", attr: "agility" },
  shooting: { label: "Shooting", attr: "agility" },
  driving: { label: "Driving", attr: "agility" },
  piloting: { label: "Piloting", attr: "agility" },
  electronics: { label: "Electronics", attr: "smarts" },
  hacking: { label: "Hacking", attr: "smarts" },
  healing: { label: "Healing", attr: "smarts" },
  intimidation: { label: "Intimidation", attr: "spirit" },
  occult: { label: "Occult", attr: "smarts" },
  psionics: { label: "Psionics", attr: "smarts" },
  repair: { label: "Repair", attr: "smarts" },
  science: { label: "Science", attr: "smarts" },
  spellcasting: { label: "Spellcasting", attr: "smarts" },
  survival: { label: "Survival", attr: "smarts" },
  taunt: { label: "Taunt", attr: "smarts" },
  thievery: { label: "Thievery", attr: "agility" },
};

export function swadeRankOf(advances: number): string {
  const a = Math.max(0, Math.floor(Number(advances) || 0));
  if (a >= 16) return "Legendary";
  if (a >= 12) return "Heroic";
  if (a >= 8) return "Veteran";
  if (a >= 4) return "Seasoned";
  return "Novice";
}

export function dieRank(die: unknown): number {
  const s = String(die ?? "d4").trim().toLowerCase();
  const idx = SWADE_DICE.indexOf(s as (typeof SWADE_DICE)[number]);
  return idx >= 0 ? idx : 0;
}

export function nextDie(die: unknown): string {
  const idx = dieRank(die);
  return SWADE_DICE[Math.min(SWADE_DICE.length - 1, idx + 1)];
}

type Ask = { session: Session; id: string };
let asking: Ask | null = null;
const listeners = new Set<() => void>();
const changed = () => listeners.forEach((fn) => fn());
const store = {
  subscribe: (fn: () => void) => (listeners.add(fn), () => void listeners.delete(fn)),
  current: () => asking,
};

export function openSwadeAdvance(session: Session, id: string) {
  asking = { session, id };
  changed();
}

type Mode = "edge" | "skills" | "attribute" | "hindrance";

function cleanSummary(raw: unknown): string {
  return String(raw ?? "")
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function SwadeAdvanceDialog() {
  const ask = useSyncExternalStore(store.subscribe, store.current);
  const dialog = useRef<HTMLDialogElement>(null);
  const own = useId();
  const [mode, setMode] = useState<Mode>("edge");
  const [edgeSearch, setEdgeSearch] = useState("");
  const [edgePick, setEdgePick] = useState("");
  const [attrPick, setAttrPick] = useState("agility");
  const [skillPicks, setSkillPicks] = useState<string[]>([]);
  const [hindrancePick, setHindrancePick] = useState("");
  const [busy, setBusy] = useState(false);

  const record: TableRecord | null = ask ? ask.session.records[ask.id] ?? null : null;
  const data = (record?.data ?? {}) as Record<string, any>;
  const curAdvances = Math.max(0, Math.floor(Number(data.advances) || 0));
  const nextAdvances = curAdvances + 1;
  const curRank = swadeRankOf(curAdvances);
  const nextRank = swadeRankOf(nextAdvances);
  const rankCrossed = curRank !== nextRank;

  const history: Array<{ advance: number; rank: string; kind: string; summary: string }> = Array.isArray(data.advanceHistory)
    ? data.advanceHistory
    : [];
  // SWADE rule: once per Rank for Novice..Heroic; every 2 Advances at Legendary
  const attrUsedThisRank = useMemo(() => {
    if (nextRank === "Legendary") {
      const lastAttrAdv = [...history].reverse().find((h) => h.kind === "attribute")?.advance ?? -99;
      return nextAdvances - lastAttrAdv < 2;
    }
    return history.some((h) => h.kind === "attribute" && h.rank === nextRank);
  }, [history, nextRank, nextAdvances]);

  const edgesPool = useMemo(() => {
    if (!ask) return [];
    const seen = new Map<string, TableRecord>();
    for (const r of Object.values(ask.session.records)) {
      if (r.type !== "edge") continue;
      const k = r.name.trim().toLowerCase();
      if (!seen.has(k)) seen.set(k, r);
    }
    return [...seen.values()].sort((a, b) => a.name.localeCompare(b.name));
  }, [ask]);

  const filteredEdges = useMemo(() => {
    const q = edgeSearch.trim().toLowerCase();
    return edgesPool.filter((e) => !q || e.name.toLowerCase().includes(q) || cleanSummary(e.data?.type || e.data?.shortdescription || e.data?.text).toLowerCase().includes(q));
  }, [edgesPool, edgeSearch]);

  const selectedEdgeRec = useMemo(
    () => edgesPool.find((e) => e.name.toLowerCase() === edgePick.toLowerCase()) ?? null,
    [edgesPool, edgePick],
  );

  const hindrancesMap: Record<string, any> = (data.hindrances && typeof data.hindrances === "object" ? data.hindrances : {}) as Record<string, any>;
  const hindranceEntries = useMemo(
    () => Object.entries(hindrancesMap).filter(([, row]) => row && typeof row === "object" && row.name),
    [hindrancesMap],
  );

  const abilities = (data.abilities && typeof data.abilities === "object" ? data.abilities : {}) as Record<string, { die?: string }>;
  const skills = (data.skills && typeof data.skills === "object" ? data.skills : {}) as Record<string, { name?: string; die?: string }>;

  // Determine SWADE skill advance cost for a given skill key:
  // If current skill die >= linked attribute die, raising it uses BOTH slots (cost 2).
  // Otherwise it uses 1 slot (cost 1), allowing two below-attribute skills per Advance!
  const skillCostOf = (key: string): number => {
    const meta = SWADE_SKILL_LINKS[key];
    const skDie = dieRank(skills[key]?.die ?? "d4");
    const attrDie = dieRank(abilities[meta?.attr ?? "smarts"]?.die ?? "d4");
    return skDie >= attrDie ? 2 : 1;
  };
  const skillSlotsUsed = skillPicks.reduce((sum, k) => sum + skillCostOf(k), 0);

  useEffect(() => {
    setMode("edge");
    setEdgeSearch("");
    setEdgePick("");
    setAttrPick("agility");
    setSkillPicks([]);
    setHindrancePick(hindranceEntries[0]?.[0] ?? "");
    setBusy(false);
    if (ask && dialog.current && !dialog.current.open) dialog.current.showModal();
    if (!ask && dialog.current?.open) dialog.current.close();
  }, [ask]);

  const close = () => {
    asking = null;
    changed();
  };

  const toggleSkill = (key: string) => {
    setSkillPicks((prev) => {
      if (prev.includes(key)) return prev.filter((k) => k !== key);
      if (dieRank(skills[key]?.die ?? "d4") >= SWADE_DICE.length - 1) return prev;
      const cost = skillCostOf(key);
      const used = prev.reduce((sum, k) => sum + skillCostOf(k), 0);
      if (used + cost <= 2) return [...prev, key];
      if (cost === 2) return [key];
      return prev;
    });
  };

  const ready =
    Boolean(ask && record) &&
    !busy &&
    (mode === "edge"
      ? Boolean(edgePick.trim())
      : mode === "attribute"
        ? !attrUsedThisRank && dieRank(abilities[attrPick]?.die ?? "d4") < SWADE_DICE.length - 1
        : mode === "skills"
          ? skillPicks.length > 0 && skillSlotsUsed <= 2
          : Boolean(hindrancePick && hindrancesMap[hindrancePick]));

  const applyAdvance = async () => {
    if (!ask || !record || !ready) return;
    setBusy(true);
    try {
      const edits: Array<{ path: string; value: unknown }> = [
        { path: "advances", value: nextAdvances },
        { path: "rank", value: nextRank },
      ];
      let summaryText = "";

      if (mode === "edge") {
        const curEdges = { ...(data.edges && typeof data.edges === "object" ? data.edges : {}) };
        let n = Object.keys(curEdges).length + 1;
        while (curEdges[`id-${String(n).padStart(5, "0")}`]) n += 1;
        const { fgPath: _p, ...copy } = (selectedEdgeRec?.data ?? {}) as Record<string, any>;
        curEdges[`id-${String(n).padStart(5, "0")}`] = {
          ...copy,
          name: selectedEdgeRec?.name ?? edgePick.trim(),
        };
        edits.push({ path: "edges", value: curEdges });
        summaryText = `New Edge: ${selectedEdgeRec?.name ?? edgePick.trim()}`;
      } else if (mode === "attribute") {
        const prev = String(abilities[attrPick]?.die ?? "d4");
        const nxt = nextDie(prev);
        edits.push({ path: `abilities.${attrPick}.die`, value: nxt });
        const label = SWADE_ATTRS.find((a) => a.key === attrPick)?.label ?? attrPick;
        summaryText = `Raised ${label} (${prev} → ${nxt})`;
      } else if (mode === "skills") {
        const parts: string[] = [];
        for (const k of skillPicks) {
          const prev = String(skills[k]?.die ?? "d4");
          const nxt = nextDie(prev);
          edits.push({ path: `skills.${k}.die`, value: nxt });
          const label = SWADE_SKILL_LINKS[k]?.label ?? skills[k]?.name ?? k;
          parts.push(`${label} ${prev}→${nxt}`);
        }
        summaryText = `Raised Skills: ${parts.join(", ")}`;
      } else if (mode === "hindrance") {
        const curH = { ...hindrancesMap };
        const chosen = curH[hindrancePick];
        const hName = String(chosen?.name ?? "Hindrance");
        const isMajor = /major/i.test(String(chosen?.type ?? chosen?.description ?? chosen?.shortdescription ?? hName));
        if (isMajor && !/\(reduced to minor\)/i.test(hName)) {
          curH[hindrancePick] = { ...chosen, name: `${hName.replace(/\s*\(major\)/i, "")} (Minor — Reduced)`, type: "Minor" };
          summaryText = `Reduced Hindrance: ${hName} → Minor`;
        } else {
          delete curH[hindrancePick];
          summaryText = `Removed Hindrance: ${hName}`;
        }
        edits.push({ path: "hindrances", value: curH });
      }

      const nextHistory = [
        ...history,
        { advance: nextAdvances, rank: nextRank, kind: mode, summary: summaryText },
      ];
      edits.push({ path: "advanceHistory", value: nextHistory });

      await ask.session.editCharacter(record.id, edits);
      ask.session.sendChat(
        `[ADVANCE] ${record.name} → Advance ${nextAdvances} (${nextRank}${rankCrossed ? " — RANK UP!" : ""}): ${summaryText}`,
      );
      close();
    } finally {
      setBusy(false);
    }
  };

  return (
    <dialog
      ref={dialog}
      className="level-up-dialog swade-advance-dialog"
      aria-labelledby={`${own}-title`}
      onCancel={(event) => (event.preventDefault(), close())}
      data-swade-advance-dialog
    >
      {ask && record ? (
        <form
          method="dialog"
          onSubmit={(event) => {
            event.preventDefault();
            void applyAdvance();
          }}
        >
          <h3 id={`${own}-title`}>
            {record.name} — Advance #{nextAdvances} ({nextRank})
          </h3>
          <p className="swade-adv-sub">
            Current: <b>{curRank}</b> ({curAdvances} Advances) → Next: <b>{nextRank}</b> ({nextAdvances} Advances)
            {rankCrossed ? <span className="swade-rank-up-pill">RANK UP: {nextRank}!</span> : null}
          </p>

          <div className="swade-adv-modes" role="radiogroup" aria-label="Advance Type">
            <button type="button" className={mode === "edge" ? "active" : "ghost"} onClick={() => setMode("edge")} data-adv-mode="edge">
              New Edge
            </button>
            <button type="button" className={mode === "skills" ? "active" : "ghost"} onClick={() => setMode("skills")} data-adv-mode="skills">
              Increase Skills
            </button>
            <button
              type="button"
              className={mode === "attribute" ? "active" : "ghost"}
              onClick={() => setMode("attribute")}
              data-adv-mode="attribute"
            >
              Increase Attribute {attrUsedThisRank ? "(Used)" : ""}
            </button>
            <button
              type="button"
              className={mode === "hindrance" ? "active" : "ghost"}
              disabled={!hindranceEntries.length}
              onClick={() => setMode("hindrance")}
              data-adv-mode="hindrance"
            >
              Reduce Hindrance
            </button>
          </div>

          {mode === "edge" ? (
            <div className="swade-adv-body">
              <input
                type="search"
                value={edgeSearch}
                onChange={(e) => setEdgeSearch(e.target.value)}
                placeholder="Search SWADE & Savage Rifts Edges..."
                aria-label="Search Edges"
              />
              <div className="swade-adv-split">
                <div className="swade-adv-list">
                  {filteredEdges.slice(0, 80).map((e) => (
                    <button
                      key={e.id}
                      type="button"
                      className={`swade-adv-item${edgePick.toLowerCase() === e.name.toLowerCase() ? " selected" : ""}`}
                      onClick={() => setEdgePick(e.name)}
                    >
                      <b>{e.name}</b>
                      <small>{String(e.data?.type ?? e.data?.rank ?? e.source ?? "")}</small>
                    </button>
                  ))}
                  {!filteredEdges.length ? <p className="hint">No matching Edges found in active books.</p> : null}
                </div>
                <div className="swade-adv-detail">
                  {selectedEdgeRec ? (
                    <>
                      <h4>{selectedEdgeRec.name}</h4>
                      {selectedEdgeRec.data?.prerequisites ? <p className="hint"><b>Requirements:</b> {String(selectedEdgeRec.data.prerequisites)}</p> : null}
                      {selectedEdgeRec.data?.text ? (
                        <FormattedText text={String(selectedEdgeRec.data.text)} />
                      ) : (
                        <p>{cleanSummary(selectedEdgeRec.data?.shortdescription || selectedEdgeRec.data?.notes || "Edge from active ruleset book.")}</p>
                      )}
                    </>
                  ) : (
                    <p className="hint">Select an Edge on the left to read its requirements and effects.</p>
                  )}
                </div>
              </div>
            </div>
          ) : null}

          {mode === "skills" ? (
            <div className="swade-adv-body">
              <p className="hint">
                SWADE Rule: Pick <b>1 skill ≥ its linked Attribute</b> (uses both points) OR <b>2 skills below their linked Attribute</b> (1 point each).
                Used: <b>{skillSlotsUsed} / 2</b>
              </p>
              <div className="swade-adv-skill-grid">
                {Object.entries(SWADE_SKILL_LINKS).map(([k, meta]) => {
                  const cur = String(skills[k]?.die ?? "d4");
                  const maxed = dieRank(cur) >= SWADE_DICE.length - 1;
                  const cost = skillCostOf(k);
                  const picked = skillPicks.includes(k);
                  const disabled = maxed || (!picked && skillSlotsUsed + cost > 2);
                  return (
                    <button
                      key={k}
                      type="button"
                      disabled={disabled}
                      className={`swade-adv-skill-btn${picked ? " selected" : ""}`}
                      onClick={() => toggleSkill(k)}
                      data-adv-skill={k}
                    >
                      <span>
                        <b>{meta.label}</b> <small>({meta.attr.slice(0, 3).toUpperCase()})</small>
                      </span>
                      <span className="swade-adv-die-pill">
                        {picked ? `${cur} → ${nextDie(cur)}` : cur} · {cost}pt
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          ) : null}

          {mode === "attribute" ? (
            <div className="swade-adv-body">
              {attrUsedThisRank ? (
                <p className="assistant-note error">
                  You already raised an Attribute during <b>{nextRank}</b> Rank. SWADE allows one Attribute increase per Rank (or every 2 Advances at Legendary).
                </p>
              ) : (
                <p className="hint">Raise one Attribute by 1 die type (once per Rank):</p>
              )}
              <div className="swade-adv-attr-grid">
                {SWADE_ATTRS.map((a) => {
                  const cur = String(abilities[a.key]?.die ?? "d4");
                  const maxed = dieRank(cur) >= SWADE_DICE.length - 1;
                  return (
                    <button
                      key={a.key}
                      type="button"
                      disabled={attrUsedThisRank || maxed}
                      className={`swade-adv-attr-btn${attrPick === a.key && !attrUsedThisRank ? " selected" : ""}`}
                      onClick={() => setAttrPick(a.key)}
                      data-adv-attr={a.key}
                    >
                      <b>{a.label}</b>
                      <span>{maxed ? `${cur} (Max)` : `${cur} → ${nextDie(cur)}`}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          ) : null}

          {mode === "hindrance" ? (
            <div className="swade-adv-body">
              <p className="hint">Remove a Minor Hindrance, or reduce a Major Hindrance to Minor:</p>
              <div className="swade-adv-list">
                {hindranceEntries.map(([k, h]) => (
                  <button
                    key={k}
                    type="button"
                    className={`swade-adv-item${hindrancePick === k ? " selected" : ""}`}
                    onClick={() => setHindrancePick(k)}
                  >
                    <b>{String(h.name)}</b>
                    <small>{cleanSummary(h.shortdescription || h.description || h.type).slice(0, 100)}</small>
                  </button>
                ))}
              </div>
            </div>
          ) : null}

          {history.length > 0 ? (
            <details className="swade-adv-history">
              <summary>Advancement History ({history.length})</summary>
              <ul>
                {history.map((h, i) => (
                  <li key={i}>
                    <b>#{h.advance} ({h.rank}):</b> {h.summary}
                  </li>
                ))}
              </ul>
            </details>
          ) : null}

          <div className="level-up-actions">
            <button type="submit" disabled={!ready} data-swade-advance-apply>
              {busy ? "Applying…" : `Apply Advance #${nextAdvances}`}
            </button>
            <button type="button" className="ghost" onClick={close}>
              Cancel
            </button>
          </div>
        </form>
      ) : null}
    </dialog>
  );
}
