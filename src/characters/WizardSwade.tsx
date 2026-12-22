import { useMemo, useState } from "react";
import type { Session, TableRecord } from "../session/useSession";
import { ArtChoice } from "./ArtPicker";
import { RailFrame, WizardPlate as Plate, type RailTab } from "../core/wizard/RailFrame";
import { FormattedText } from "../books/records/FormattedText";
import { SWADE_ATTRS, SWADE_DICE, SWADE_SKILL_LINKS, swadeRankOf } from "./SwadeAdvanceDialog";

type Page = "concept" | "origin" | "hindrances" | "attributes" | "skills" | "edges" | "gear" | "review";

const PAGES: Page[] = ["concept", "origin", "hindrances", "attributes", "skills", "edges", "gear", "review"];
const PAGE_LABEL: Record<Page, string> = {
  concept: "Concept & Art",
  origin: "Ancestry & Framework",
  hindrances: "Hindrances",
  attributes: "Attributes",
  skills: "Skills",
  edges: "Edges & Powers",
  gear: "Gear & Cyber",
  review: "Review & Finish",
};

const ATTR_HELP: Record<string, string> = {
  agility: "Nimbleness, reflexes, Athletics, Fighting, Shooting, Driving, Piloting & Stealth.",
  smarts: "Intellect, perception, Spellcasting, Psionics, Hacking, Repair, Science & Notice.",
  spirit: "Willpower, grit, Persuasion, Intimidation, and rolling to recover from Shaken.",
  strength: "Raw muscle, melee damage die, carrying capacity, and minimum weapon/armor Strength.",
  vigor: "Endurance, Toughness (2 + half Vigor + Armor), Soak rolls, and Max Cyberware Strain.",
};

const RIFTS_NAMES = [
  "Kaelen Vance",
  "Sera Vex",
  "Dax Ironhold",
  "Lyra Stormweaver",
  "Cassian Cole",
  "Nadia Kuroda",
  "Tarek Stone",
  "Zara Quicksilver",
  "Gideon Rook",
  "Maren Cross",
];

function dedupeByName(list: TableRecord[]) {
  const seen = new Map<string, TableRecord>();
  for (const r of list) {
    const key = r.name.trim().toLowerCase();
    if (key && !seen.has(key)) seen.set(key, r);
  }
  return [...seen.values()].sort((a, b) => a.name.localeCompare(b.name));
}

function stripHtml(raw: unknown): string {
  return String(raw ?? "")
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function recordPictureUrl(session: Session, rec: TableRecord): string {
  const d = (rec.data ?? {}) as Record<string, any>;
  const raw = String(d.portrait || d.token || d.picture || "").trim();
  if (!raw) return "";
  if (raw.includes("@")) {
    const [file, ...rest] = raw.split("@");
    return session.bookUrl("picture", rest.join("@"), file);
  }
  if (rec.source) return session.bookUrl("picture", rec.source, raw);
  return "";
}

function dieValue(step: number): number {
  return [4, 6, 8, 10, 12][Math.max(0, Math.min(4, step))] ?? 4;
}

export function WizardSwade({ session, onDone }: { session: Session; onDone: (id: string | null) => void }) {
  const lib = useMemo(() => {
    const all = Object.values(session.records);
    return {
      pregens: dedupeByName(all.filter((r) => ["pregen", "pregencharsheet", "archetype"].includes(r.type))),
      races: dedupeByName(all.filter((r) => r.type === "race")),
      frameworks: dedupeByName(all.filter((r) => r.type === "framework")),
      hindrances: dedupeByName(all.filter((r) => r.type === "hindrance")),
      edges: dedupeByName(all.filter((r) => r.type === "edge")),
      arcaneBgs: dedupeByName(all.filter((r) => r.type === "arcanebackground")),
      powers: dedupeByName(all.filter((r) => r.type === "power")),
      weapons: dedupeByName(all.filter((r) => r.type === "weapon")),
      items: dedupeByName(all.filter((r) => r.type === "item")),
      cyberware: dedupeByName(all.filter((r) => r.type === "cyberware")),
    };
  }, [session.records]);

  const [mode, setMode] = useState<"custom" | "pregen">("custom");
  const [pregenId, setPregenId] = useState("");
  const [pregenName, setPregenName] = useState("");
  const [page, setPage] = useState<Page>("concept");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");

  // Step 1: Concept & Art
  const [charName, setCharName] = useState("");
  const [concept, setConcept] = useState("");
  const [advances, setAdvances] = useState(0);
  const [art, setArt] = useState<{ portrait?: string; token?: string }>({});

  // Step 2: Ancestry & Iconic Framework
  const [ancestry, setAncestry] = useState("Human");
  const [raceSearch, setRaceSearch] = useState("");
  const [framework, setFramework] = useState("");
  const [fwSearch, setFwSearch] = useState("");

  // Step 3: Hindrances & Hindrance Points (max 4 pts: Major = 2, Minor = 1)
  const [hindrancePicks, setHindrancePicks] = useState<Array<{ name: string; severity: "Major" | "Minor" }>>([]);
  const [hindranceSearch, setHindranceSearch] = useState("");
  const [hindranceView, setHindranceView] = useState("");
  const [hpForAttr, setHpForAttr] = useState(0); // each costs 2 hindrance pts
  const [hpForEdge, setHpForEdge] = useState(0); // each costs 2 hindrance pts
  const [hpForSkill, setHpForSkill] = useState(0); // each costs 1 hindrance pt
  const [hpForCredits, setHpForCredits] = useState(0); // each costs 1 hindrance pt

  // Step 4: Attributes (steps 0..4 => d4..d12; base 5 pts + hpForAttr)
  const [attrSteps, setAttrSteps] = useState<Record<string, number>>({
    agility: 1,
    smarts: 1,
    spirit: 1,
    strength: 1,
    vigor: 1,
  });

  // Step 5: Skills (steps 0..4 => d4..d12; 0 for non-core means untrained; base 12 pts + hpForSkill)
  // Core skills start at d4 (value 1 = d4, 2 = d6, ...); non-core start at 0 (untrained), 1 = d4, 2 = d6, ...
  const [skillLevels, setSkillLevels] = useState<Record<string, number>>(() => {
    const init: Record<string, number> = {};
    for (const [k, meta] of Object.entries(SWADE_SKILL_LINKS)) {
      init[k] = meta.core ? 1 : 0;
    }
    return init;
  });

  // Step 6: Edges & Powers
  const [edgePicks, setEdgePicks] = useState<string[]>([]);
  const [edgeSearch, setEdgeSearch] = useState("");
  const [edgeView, setEdgeView] = useState("");
  const [arcaneBg, setArcaneBg] = useState("");
  const [powerPoints, setPowerPoints] = useState(0);
  const [powerPicks, setPowerPicks] = useState<string[]>([]);
  const [powerSearch, setPowerSearch] = useState("");
  const [powerView, setPowerView] = useState("");

  // Step 7: Gear, Weapons, Armor & Cyberware
  const [gearTab, setGearTab] = useState<"weapons" | "items" | "cyberware">("weapons");
  const [gearSearch, setGearSearch] = useState("");
  const [weaponPicks, setWeaponPicks] = useState<string[]>([]);
  const [itemPicks, setItemPicks] = useState<string[]>([]);
  const [cyberPicks, setCyberPicks] = useState<string[]>([]);
  const [armorRating, setArmorRating] = useState(0);
  const [notes, setNotes] = useState("");

  // Hindrance Points math
  const rawHindrancePts = hindrancePicks.reduce((sum, h) => sum + (h.severity === "Major" ? 2 : 1), 0);
  const hindrancePts = Math.min(4, rawHindrancePts);
  const hindranceSpent = hpForAttr * 2 + hpForEdge * 2 + hpForSkill + hpForCredits;
  const hindranceLeft = hindrancePts - hindranceSpent;

  // Attribute Points math
  const attrBudget = 5 + hpForAttr;
  const attrSpent = Object.values(attrSteps).reduce((sum, s) => sum + Math.max(0, s), 0);
  const attrLeft = attrBudget - attrSpent;

  // Authentic SWADE Skill Point cost calculation:
  // Core skills start at level 1 (d4) for free. Non-core start at 0 (untrained).
  // Raising a skill up to its linked Attribute costs 1 pt/step; each step ABOVE linked Attribute costs 2 pts/step.
  const skillCostOf = (key: string, lvl: number): number => {
    const meta = SWADE_SKILL_LINKS[key];
    const start = meta?.core ? 1 : 0;
    if (lvl <= start) return 0;
    const attrLvl = (attrSteps[meta?.attr ?? "smarts"] ?? 0) + 1; // 1=d4 .. 5=d12
    let cost = 0;
    for (let s = start + 1; s <= lvl; s++) {
      cost += s > attrLvl ? 2 : 1;
    }
    return cost;
  };
  const skillBudget = 12 + hpForSkill;
  const skillSpent = Object.entries(skillLevels).reduce((sum, [k, lvl]) => sum + skillCostOf(k, lvl), 0);
  const skillLeft = skillBudget - skillSpent;

  // Derived SWADE stats preview
  const fightingDie = skillLevels.fighting > 0 ? dieValue(skillLevels.fighting - 1) : 0;
  const vigorDie = dieValue(attrSteps.vigor ?? 0);
  const parry = 2 + Math.floor(fightingDie / 2);
  const baseToughness = 2 + Math.floor(vigorDie / 2);
  const totalToughness = baseToughness + armorRating;
  const maxStrain = vigorDie;
  const currentStrain = cyberPicks.reduce((sum, nm) => {
    const rec = lib.cyberware.find((c) => c.name === nm);
    const val = parseFloat(String(rec?.data?.strain ?? "1").replace(/[^0-9.]/g, ""));
    return sum + (Number.isFinite(val) ? val : 1);
  }, 0);
  const edgeBudget = (/human/i.test(ancestry) ? 1 : 0) + hpForEdge;

  const raceRec = useMemo(() => lib.races.find((r) => r.name.toLowerCase() === ancestry.toLowerCase()) ?? null, [lib.races, ancestry]);
  const fwRec = useMemo(() => lib.frameworks.find((f) => f.name.toLowerCase() === framework.toLowerCase()) ?? null, [lib.frameworks, framework]);
  const selectedPregen = useMemo(() => lib.pregens.find((p) => p.id === pregenId) ?? null, [lib.pregens, pregenId]);

  const idx = PAGES.indexOf(page);
  const goPrev = () => idx > 0 && setPage(PAGES[idx - 1]);
  const goNext = () => idx < PAGES.length - 1 && setPage(PAGES[idx + 1]);

  const toggleHindrance = (rec: TableRecord, severity: "Major" | "Minor") => {
    setHindrancePicks((prev) => {
      const exists = prev.find((h) => h.name === rec.name);
      if (exists) {
        if (exists.severity === severity) return prev.filter((h) => h.name !== rec.name);
        return prev.map((h) => (h.name === rec.name ? { ...h, severity } : h));
      }
      return [...prev, { name: rec.name, severity }];
    });
    setHindranceView(rec.name);
  };

  const toggleIn = (_arr: string[], setArr: React.Dispatch<React.SetStateAction<string[]>>, name: string) => {
    setArr((prev) => (prev.includes(name) ? prev.filter((x) => x !== name) : [...prev, name]));
  };

  const finishPregen = async () => {
    if (!selectedPregen || busy) return;
    setBusy(true);
    setProblem("");
    try {
      const builtId = await session.buildCharacter({
        pregen: selectedPregen.id,
        name: pregenName.trim() || selectedPregen.name,
      });
      onDone(builtId);
    } catch (err) {
      setProblem(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  const finishCustom = async () => {
    if (busy) return;
    setBusy(true);
    setProblem("");
    try {
      const finalName = charName.trim() || `${framework || ancestry || "Rifts"} Hero`;
      const abilitiesSpec: Record<string, string> = {};
      for (const a of SWADE_ATTRS) {
        abilitiesSpec[a.key] = SWADE_DICE[Math.max(0, Math.min(4, attrSteps[a.key] ?? 0))];
      }
      const skillsSpec: Record<string, { name: string; die: string }> = {};
      for (const [k, meta] of Object.entries(SWADE_SKILL_LINKS)) {
        const lvl = skillLevels[k] ?? 0;
        if (lvl > 0) {
          skillsSpec[k] = { name: meta.label, die: SWADE_DICE[Math.max(0, Math.min(4, lvl - 1))] };
        } else {
          skillsSpec[k] = { name: meta.label, die: "d4" };
        }
      }
      const spec: Record<string, unknown> = {
        name: finalName,
        ancestry: ancestry || "Human",
        framework: framework || "",
        arcaneBackground: arcaneBg || "",
        rank: swadeRankOf(advances),
        advances,
        abilities: abilitiesSpec,
        skills: skillsSpec,
        armor: armorRating,
        pace: 6,
        runDie: "d6",
        bennies: 3,
        powerPoints,
        maxPowerPoints: powerPoints,
        strain: currentStrain,
        gold: 500 + hpForCredits * 1000,
        chosenHindrances: hindrancePicks.map((h) => h.name),
        chosenEdges: edgePicks,
        chosenPowers: powerPicks,
        chosenWeapons: weaponPicks,
        chosenItems: itemPicks,
        chosenCyberware: cyberPicks,
        notes: [concept ? `Concept: ${concept}` : "", notes].filter(Boolean).join("\n\n"),
        ...(art.portrait ? { portrait: art.portrait } : {}),
        ...(art.token ? { token: art.token } : {}),
      };
      const builtId = await session.buildCharacter(spec);
      onDone(builtId);
    } catch (err) {
      setProblem(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  const tabs: RailTab[] = PAGES.map((p) => {
    const done =
      p === "concept"
        ? Boolean(charName.trim())
        : p === "origin"
          ? Boolean(ancestry)
          : p === "hindrances"
            ? hindrancePicks.length > 0 && hindranceLeft >= 0
            : p === "attributes"
              ? attrLeft === 0
              : p === "skills"
                ? skillLeft >= 0 && skillSpent > 0
                : p === "edges"
                  ? edgePicks.length > 0
                  : p === "gear"
                    ? weaponPicks.length + itemPicks.length + cyberPicks.length > 0
                    : Boolean(charName.trim());
    return {
      id: p,
      label: PAGE_LABEL[p],
      badge: { done, todo: "•", title: done ? "Completed" : "Optional / In progress" },
    };
  });

  const isLast = page === "review";

  return (
    <RailFrame
      className="ccw ccw-swade"
      attrs={{ "data-wizard": "swade", "data-page": mode === "pregen" ? "pregen" : page }}
      aria="Savage Worlds & Savage Rifts Character Creation Wizard"
      heading={<h2>Savage Worlds &amp; Savage Rifts — Character Wizard</h2>}
      next={
        mode === "pregen"
          ? {
              label: busy ? "Creating…" : "Create Archetype",
              title: "Instantiate the selected Iconic Archetype into this campaign",
              disabled: !selectedPregen || busy,
              onClick: () => void finishPregen(),
            }
          : isLast
            ? {
                label: busy ? "Creating…" : "Create Character",
                title: "Build this Savage Worlds / Rifts character into your campaign",
                disabled: busy,
                onClick: () => void finishCustom(),
              }
            : {
                label: `Next: ${PAGE_LABEL[PAGES[idx + 1]]} →`,
                title: "Continue to the next step (you can go back anytime)",
                disabled: false,
                onClick: goNext,
              }
      }
      onCancel={() => onDone(null)}
      top={
        <div className="swade-wiz-top">
          <div className="swade-wiz-mode">
            <button type="button" className={mode === "custom" ? "active" : "ghost"} onClick={() => setMode("custom")} data-swade-mode="custom">
              Build Custom Character (8 Steps)
            </button>
            <button type="button" className={mode === "pregen" ? "active" : "ghost"} onClick={() => setMode("pregen")} data-swade-mode="pregen">
              Quick-Start Iconic Archetype ({lib.pregens.length})
            </button>
          </div>
          {mode === "custom" ? (
            <div className="swade-wiz-livebar">
              <span><b>Parry:</b> {parry}</span>
              <span><b>Toughness:</b> {totalToughness}{armorRating ? ` (${armorRating})` : ""}</span>
              <span><b>Attr:</b> {attrSpent}/{attrBudget}</span>
              <span><b>Skills:</b> {skillSpent}/{skillBudget}</span>
              <span><b>Hindrance Pts:</b> {hindranceSpent}/{hindrancePts}</span>
              {idx > 0 ? (
                <button type="button" className="ghost swade-back-btn" onClick={goPrev} data-wizard-back>
                  ← Back
                </button>
              ) : null}
            </div>
          ) : null}
        </div>
      }
      tabs={mode === "custom" ? tabs : null}
      page={page}
      onPage={(id) => setPage(id as Page)}
      note={problem || undefined}
      onNote={() => setProblem("")}
    >
      {mode === "pregen" ? (
        <div className="ccw-page swade-wiz-body">
          <Plate>Ready-to-Play Iconic Archetypes</Plate>
          <p className="hint">
            Pick any pre-built Savage Rifts or SWADE Archetype from your active books — complete with portrait, stats, skills, Edges, Powers, and iconic gear.
          </p>
          <div className="swade-pregen-grid">
            {lib.pregens.map((p) => {
              const pic = recordPictureUrl(session, p);
              const d = (p.data ?? {}) as Record<string, any>;
              const picked = pregenId === p.id;
              return (
                <button
                  key={p.id}
                  type="button"
                  className={`swade-pregen-card${picked ? " selected" : ""}`}
                  onClick={() => {
                    setPregenId(p.id);
                    setPregenName(p.name);
                  }}
                >
                  {pic ? <img src={pic} alt="" className="swade-pregen-thumb" /> : <div className="swade-pregen-thumb placeholder">{p.name.slice(0, 2)}</div>}
                  <div className="swade-pregen-meta">
                    <b>{p.name}</b>
                    <small>{[d.race, d.framework].filter(Boolean).join(" · ") || p.source}</small>
                    <small className="hint">
                      AGI {d.agility || "d6"} · SMA {d.smarts || "d6"} · SPI {d.spirit || "d6"} · STR {d.strength || "d6"} · VIG {d.vigor || "d6"}
                    </small>
                  </div>
                </button>
              );
            })}
            {!lib.pregens.length ? <p className="hint">Activate Archetypes Set 1 or 2 in Modules to see Iconic Archetypes.</p> : null}
          </div>
          {selectedPregen ? (
            <div className="ccw-panel swade-pregen-rename">
              <label>
                Custom Name (optional){" "}
                <input value={pregenName} onChange={(e) => setPregenName(e.target.value)} placeholder={selectedPregen.name} />
              </label>
            </div>
          ) : null}
        </div>
      ) : null}

      {mode === "custom" && page === "concept" ? (
        <div className="ccw-page swade-wiz-body">
          <Plate>Step 1 — Character Concept, Rank &amp; Portrait</Plate>
          <p className="hint">
            In <b>Savage Worlds</b>, heroes are <i>Wild Cards</i> — they roll an exploding Trait die alongside a <b>d6 Wild Die</b> and take the higher result (4+ is a Success, 8+ is a Raise!). Characters grow via <b>Advances</b> rather than D&amp;D levels.
          </p>
          <div className="swade-two-col">
            <div className="ccw-panel swade-form-col">
              <label>
                Character Name
                <div className="swade-inline-row">
                  <input
                    value={charName}
                    onChange={(e) => setCharName(e.target.value)}
                    placeholder="e.g. Kaelen Vance, Cyber-Knight"
                    aria-label="Character name"
                    data-swade-name
                  />
                  <button
                    type="button"
                    className="ghost"
                    onClick={() => setCharName(RIFTS_NAMES[Math.floor(Math.random() * RIFTS_NAMES.length)])}
                  >
                    Random
                  </button>
                </div>
              </label>
              <label>
                Concept / Role
                <input
                  value={concept}
                  onChange={(e) => setConcept(e.target.value)}
                  placeholder="e.g. Former Coalition pilot now defending frontier towns"
                />
              </label>
              <label>
                Starting Rank &amp; Advances
                <select value={advances} onChange={(e) => setAdvances(Number(e.target.value))}>
                  <option value={0}>Novice (0 Advances — Standard Start)</option>
                  <option value={4}>Seasoned (4 Advances — Experienced Legionnaire)</option>
                  <option value={8}>Veteran (8 Advances)</option>
                  <option value={12}>Heroic (12 Advances)</option>
                  <option value={16}>Legendary (16 Advances)</option>
                </select>
              </label>
              <label>
                Background / Notes
                <textarea rows={3} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Backstory, allies, enemies, or Rifts faction ties..." />
              </label>
            </div>
            <div className="ccw-panel">
              <h4>Portrait &amp; Token Art</h4>
              <ArtChoice session={session} race={ancestry} cls={framework} value={art} onChange={setArt} />
              {lib.pregens.length > 0 ? (
                <div className="swade-art-quick">
                  <small className="hint">Or pick a Savage Rifts book portrait:</small>
                  <div className="swade-art-strip">
                    {lib.pregens.slice(0, 12).map((p) => {
                      const d = (p.data ?? {}) as Record<string, any>;
                      const raw = String(d.portrait || d.token || "").trim();
                      if (!raw) return null;
                      const qual = raw.includes("@") ? raw : p.source ? `${raw}@${p.source}` : raw;
                      const preview = recordPictureUrl(session, p);
                      return (
                        <button
                          key={p.id}
                          type="button"
                          title={p.name}
                          className={`swade-art-chip${art.portrait === qual ? " selected" : ""}`}
                          onClick={() => setArt({ portrait: qual, token: qual })}
                        >
                          <img src={preview} alt={p.name} />
                        </button>
                      );
                    })}
                  </div>
                </div>
              ) : null}
            </div>
          </div>
        </div>
      ) : null}

      {mode === "custom" && page === "origin" ? (
        <div className="ccw-page swade-wiz-body">
          <Plate>Step 2 — Ancestry (Race) &amp; Iconic Framework (Savage Rifts)</Plate>
          <p className="hint">
            Choose your <b>Ancestry</b> (Humans get 1 free Edge!) and optionally a <b>Savage Rifts Iconic Framework</b> (Glitter Boy, Juicer, Ley Line Walker, Cyber-Knight, Mind Melter, Burster, Combat Cyborg, etc.). Click any entry to inspect its full book description.
          </p>
          <div className="swade-two-col">
            <div className="ccw-panel swade-picker-col">
              <h4>Ancestry / Race: <span className="swade-pick-val">{ancestry}</span></h4>
              <input type="search" value={raceSearch} onChange={(e) => setRaceSearch(e.target.value)} placeholder="Filter ancestries (Human, Dog Boy, D-Bee...)" />
              <div className="swade-scroll-list">
                <button type="button" className={`swade-list-row${ancestry === "Human" ? " selected" : ""}`} onClick={() => setAncestry("Human")}>
                  <b>Human</b>
                  <small>Adaptable (+1 free Edge)</small>
                </button>
                {lib.races
                  .filter((r) => !/^human$/i.test(r.name) && (!raceSearch.trim() || r.name.toLowerCase().includes(raceSearch.toLowerCase())))
                  .map((r) => (
                    <button key={r.id} type="button" className={`swade-list-row${ancestry === r.name ? " selected" : ""}`} onClick={() => setAncestry(r.name)}>
                      <b>{r.name}</b>
                      <small>{r.source}</small>
                    </button>
                  ))}
              </div>
              <div className="swade-desc-box">
                {raceRec?.data?.text ? (
                  <FormattedText text={String(raceRec.data.text)} />
                ) : (
                  <p className="hint"><b>Human:</b> Versatile survivors of Rifts Earth. Begin play with one free Novice Edge.</p>
                )}
              </div>
            </div>

            <div className="ccw-panel swade-picker-col">
              <h4>Iconic Framework: <span className="swade-pick-val">{framework || "None (Standard SWADE)"}</span></h4>
              <input type="search" value={fwSearch} onChange={(e) => setFwSearch(e.target.value)} placeholder="Filter Iconic Frameworks (Glitter Boy, Juicer...)" />
              <div className="swade-scroll-list">
                <button type="button" className={`swade-list-row${framework === "" ? " selected" : ""}`} onClick={() => setFramework("")}>
                  <b>None (Standard SWADE Hero)</b>
                  <small>Core Savage Worlds character</small>
                </button>
                {lib.frameworks
                  .filter((f) => !fwSearch.trim() || f.name.toLowerCase().includes(fwSearch.toLowerCase()))
                  .map((f) => (
                    <button key={f.id} type="button" className={`swade-list-row${framework === f.name ? " selected" : ""}`} onClick={() => setFramework(f.name)}>
                      <b>{f.name}</b>
                      <small>{f.source}</small>
                    </button>
                  ))}
              </div>
              <div className="swade-desc-box">
                {fwRec?.data?.text ? (
                  <FormattedText text={String(fwRec.data.text)} />
                ) : (
                  <p className="hint">Pick an Iconic Framework from <i>The Tomorrow Legion Player&apos;s Guide</i>, <i>Arcana &amp; Mysticism</i>, or <i>Empires of Humanity</i> to read its powers, gear, and Hero&apos;s Journey tables.</p>
                )}
              </div>
            </div>
          </div>
        </div>
      ) : null}

      {mode === "custom" && page === "hindrances" ? (
        <div className="ccw-page swade-wiz-body">
          <Plate>Step 3 — Hindrances &amp; Hindrance Points ({hindrancePts}/4 pts earned)</Plate>
          <p className="hint">
            Take up to <b>4 points of Hindrances</b> (a <b>Major</b> Hindrance grants 2 pts; a <b>Minor</b> Hindrance grants 1 pt) to earn extra Attributes, Edges, Skills, or Starting Credits!
          </p>
          <div className="ccw-panel swade-hp-spend">
            <div className="swade-hp-row">
              <span><b>Hindrance Points Available:</b> {hindranceLeft} of {hindrancePts}</span>
              <div className="swade-hp-controls">
                <label>
                  +Attribute (2pt):
                  <button type="button" className="ghost" disabled={hpForAttr <= 0} onClick={() => setHpForAttr((n) => Math.max(0, n - 1))}>−</button>
                  <b>{hpForAttr}</b>
                  <button type="button" className="ghost" disabled={hindranceLeft < 2} onClick={() => setHpForAttr((n) => n + 1)}>+</button>
                </label>
                <label>
                  +Edge (2pt):
                  <button type="button" className="ghost" disabled={hpForEdge <= 0} onClick={() => setHpForEdge((n) => Math.max(0, n - 1))}>−</button>
                  <b>{hpForEdge}</b>
                  <button type="button" className="ghost" disabled={hindranceLeft < 2} onClick={() => setHpForEdge((n) => n + 1)}>+</button>
                </label>
                <label>
                  +Skill Pt (1pt):
                  <button type="button" className="ghost" disabled={hpForSkill <= 0} onClick={() => setHpForSkill((n) => Math.max(0, n - 1))}>−</button>
                  <b>{hpForSkill}</b>
                  <button type="button" className="ghost" disabled={hindranceLeft < 1} onClick={() => setHpForSkill((n) => n + 1)}>+</button>
                </label>
                <label>
                  +1k Credits (1pt):
                  <button type="button" className="ghost" disabled={hpForCredits <= 0} onClick={() => setHpForCredits((n) => Math.max(0, n - 1))}>−</button>
                  <b>{hpForCredits}</b>
                  <button type="button" className="ghost" disabled={hindranceLeft < 1} onClick={() => setHpForCredits((n) => n + 1)}>+</button>
                </label>
              </div>
            </div>
          </div>

          <div className="swade-two-col">
            <div className="ccw-panel swade-picker-col">
              <input type="search" value={hindranceSearch} onChange={(e) => setHindranceSearch(e.target.value)} placeholder="Search Hindrances (Code of Honor, Heroic, Loyal...)" />
              <div className="swade-scroll-list">
                {lib.hindrances
                  .filter((h) => !hindranceSearch.trim() || h.name.toLowerCase().includes(hindranceSearch.toLowerCase()))
                  .map((h) => {
                    const picked = hindrancePicks.find((p) => p.name === h.name);
                    return (
                      <div key={h.id} className={`swade-list-row swade-hindrance-row${picked ? " selected" : ""}`} onClick={() => setHindranceView(h.name)}>
                        <div>
                          <b>{h.name}</b>
                          <small>{stripHtml(h.data?.type || h.data?.shortdescription).slice(0, 60)}</small>
                        </div>
                        <div className="swade-sev-btns">
                          <button type="button" className={picked?.severity === "Minor" ? "active" : "ghost"} onClick={(e) => { e.stopPropagation(); toggleHindrance(h, "Minor"); }}>Minor (1)</button>
                          <button type="button" className={picked?.severity === "Major" ? "active" : "ghost"} onClick={(e) => { e.stopPropagation(); toggleHindrance(h, "Major"); }}>Major (2)</button>
                        </div>
                      </div>
                    );
                  })}
              </div>
            </div>
            <div className="ccw-panel swade-picker-col">
              <h4>Selected ({hindrancePicks.length})</h4>
              <div className="swade-tag-wrap">
                {hindrancePicks.map((h) => (
                  <button key={h.name} type="button" className="swade-tag" onClick={() => setHindrancePicks((prev) => prev.filter((x) => x.name !== h.name))}>
                    {/\((major|minor)/i.test(h.name) ? h.name : `${h.name} (${h.severity})`} ×
                  </button>
                ))}
                {!hindrancePicks.length ? <small className="hint">No Hindrances selected yet.</small> : null}
              </div>
              <div className="swade-desc-box">
                {(() => {
                  const rec = lib.hindrances.find((h) => h.name === hindranceView);
                  if (!rec) return <p className="hint">Click any Hindrance to read its rules and roleplaying impact.</p>;
                  return (
                    <>
                      <h4>{rec.name}</h4>
                      {rec.data?.text ? <FormattedText text={String(rec.data.text)} /> : <p>{stripHtml(rec.data?.shortdescription || rec.data?.description)}</p>}
                    </>
                  );
                })()}
              </div>
            </div>
          </div>
        </div>
      ) : null}

      {mode === "custom" && page === "attributes" ? (
        <div className="ccw-page swade-wiz-body">
          <Plate>Step 4 — Attributes ({attrSpent} / {attrBudget} pts spent)</Plate>
          <p className="hint">
            Every Attribute begins at <b>d4</b>. Spend <b>{attrBudget} points</b> (5 base{hpForAttr ? ` + ${hpForAttr} from Hindrances` : ""}) — each point raises an Attribute by one die type (<b>d4 → d6 → d8 → d10 → d12</b>).
          </p>
          <div className="swade-attr-cards">
            {SWADE_ATTRS.map((a) => {
              const step = attrSteps[a.key] ?? 0;
              const die = SWADE_DICE[step];
              return (
                <div key={a.key} className="ccw-panel swade-attr-card">
                  <div className="swade-attr-card-head">
                    <b>{a.label}</b>
                    <span className="swade-die-big">{die}</span>
                  </div>
                  <div className="swade-step-btns">
                    <button type="button" className="ghost" disabled={step <= 0} onClick={() => setAttrSteps((prev) => ({ ...prev, [a.key]: Math.max(0, (prev[a.key] ?? 0) - 1) }))} data-attr-dec={a.key}>−</button>
                    <span>{step} pt{step === 1 ? "" : "s"}</span>
                    <button type="button" className="ghost" disabled={step >= 4} onClick={() => setAttrSteps((prev) => ({ ...prev, [a.key]: Math.min(4, (prev[a.key] ?? 0) + 1) }))} data-attr-inc={a.key}>+</button>
                  </div>
                  <small className="hint">{ATTR_HELP[a.key]}</small>
                </div>
              );
            })}
          </div>
          <div className="ccw-panel swade-derived-preview">
            <span><b>Derived Parry:</b> {parry} <small>(2 + ½ Fighting)</small></span>
            <span><b>Base Toughness:</b> {baseToughness} <small>(2 + ½ Vigor)</small></span>
            <span><b>Max Cyberware Strain:</b> {maxStrain} <small>(= Vigor die)</small></span>
            <span><b>Pace:</b> 6 · <b>Bennies:</b> 3</span>
          </div>
        </div>
      ) : null}

      {mode === "custom" && page === "skills" ? (
        <div className="ccw-page swade-wiz-body">
          <Plate>Step 5 — Skills ({skillSpent} / {skillBudget} pts spent)</Plate>
          <p className="hint">
            The 5 <b>Core Skills</b> (Athletics, Common Knowledge, Notice, Persuasion, Stealth) start free at <b>d4</b>.
            Buying or raising a skill up to its linked Attribute costs <b>1 pt/step</b>; raising it <i>above</i> its linked Attribute costs <b>2 pts/step</b>.
          </p>
          <div className="swade-skill-wiz-grid">
            {Object.entries(SWADE_SKILL_LINKS).map(([k, meta]) => {
              const lvl = skillLevels[k] ?? 0;
              const minLvl = meta.core ? 1 : 0;
              const attrStep = attrSteps[meta.attr] ?? 0;
              const attrDieStr = SWADE_DICE[attrStep];
              const nextStepCost = lvl + 1 > attrStep + 1 ? 2 : 1;
              const dieLabel = lvl === 0 ? "Untrained" : SWADE_DICE[lvl - 1];
              return (
                <div key={k} className={`swade-skill-wiz-row${lvl > minLvl ? " raised" : ""}`}>
                  <div className="swade-skill-wiz-info">
                    <b>{meta.label}</b>
                    <small>
                      {meta.attr.slice(0, 3).toUpperCase()} ({attrDieStr}){meta.core ? " · Core" : ""}
                    </small>
                  </div>
                  <div className="swade-skill-wiz-ctrl">
                    <button type="button" className="ghost" disabled={lvl <= minLvl} onClick={() => setSkillLevels((prev) => ({ ...prev, [k]: Math.max(minLvl, (prev[k] ?? minLvl) - 1) }))} data-skill-dec={k}>−</button>
                    <span className="swade-skill-die">{dieLabel}</span>
                    <button type="button" className="ghost" disabled={lvl >= 5} onClick={() => setSkillLevels((prev) => ({ ...prev, [k]: Math.min(5, (prev[k] ?? 0) + 1) }))} title={`Raise skill (costs ${nextStepCost} pt)`} data-skill-inc={k}>+</button>
                    <small className="hint">{lvl < 5 ? `${nextStepCost}pt` : "Max"}</small>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      ) : null}

      {mode === "custom" && page === "edges" ? (
        <div className="ccw-page swade-wiz-body">
          <Plate>Step 6 — Edges, Arcane Background &amp; Powers</Plate>
          <p className="hint">
            Edges give unique heroic perks (suggested Novice budget: <b>{edgeBudget}</b> from Ancestry/Hindrances, plus any granted by your Savage Rifts Iconic Framework). If your hero uses magic or psionics, select an Arcane Background &amp; starting Powers below.
          </p>
          <div className="swade-two-col">
            <div className="ccw-panel swade-picker-col">
              <h4>Edges ({edgePicks.length} picked)</h4>
              <input type="search" value={edgeSearch} onChange={(e) => setEdgeSearch(e.target.value)} placeholder="Search Edges (Frenzy, Quick, Sweep, Arcane Background...)" />
              <div className="swade-scroll-list">
                {lib.edges
                  .filter((e) => !edgeSearch.trim() || e.name.toLowerCase().includes(edgeSearch.toLowerCase()))
                  .slice(0, 120)
                  .map((e) => {
                    const picked = edgePicks.includes(e.name);
                    return (
                      <button
                        key={e.id}
                        type="button"
                        className={`swade-list-row${picked ? " selected" : ""}`}
                        onClick={() => {
                          toggleIn(edgePicks, setEdgePicks, e.name);
                          setEdgeView(e.name);
                        }}
                      >
                        <b>{picked ? "✓ " : ""}{e.name}</b>
                        <small>{String(e.data?.type ?? e.source ?? "")}</small>
                      </button>
                    );
                  })}
              </div>
              <div className="swade-desc-box">
                {(() => {
                  const rec = lib.edges.find((e) => e.name === edgeView);
                  if (!rec) return <p className="hint">Click an Edge to toggle it and read its requirements &amp; effects.</p>;
                  return (
                    <>
                      <h4>{rec.name}</h4>
                      {rec.data?.prerequisites ? <small className="hint"><b>Req:</b> {String(rec.data.prerequisites)}</small> : null}
                      {rec.data?.text ? <FormattedText text={String(rec.data.text)} /> : <p>{stripHtml(rec.data?.shortdescription)}</p>}
                    </>
                  );
                })()}
              </div>
            </div>

            <div className="ccw-panel swade-picker-col">
              <h4>Arcane Background &amp; Powers ({powerPicks.length} picked)</h4>
              <div className="swade-inline-row">
                <select
                  value={arcaneBg}
                  onChange={(e) => {
                    const v = e.target.value;
                    setArcaneBg(v);
                    if (v && powerPoints === 0) setPowerPoints(15);
                  }}
                >
                  <option value="">None (Mundane / Tech)</option>
                  {lib.arcaneBgs.map((ab) => (
                    <option key={ab.id} value={ab.name}>{ab.name}</option>
                  ))}
                  {!lib.arcaneBgs.length ? (
                    <>
                      <option value="Arcane Background (Magic)">Arcane Background (Magic — PPE)</option>
                      <option value="Arcane Background (Psionics)">Arcane Background (Psionics — ISP)</option>
                      <option value="Arcane Background (Miracles)">Arcane Background (Miracles)</option>
                      <option value="Arcane Background (Gifted)">Arcane Background (Gifted)</option>
                    </>
                  ) : null}
                </select>
                <label className="swade-pp-box">
                  PPE/ISP{" "}
                  <input type="number" min={0} max={200} value={powerPoints} onChange={(e) => setPowerPoints(Math.max(0, Number(e.target.value) || 0))} />
                </label>
              </div>
              <input type="search" value={powerSearch} onChange={(e) => setPowerSearch(e.target.value)} placeholder="Search Powers (Bolt, Smite, Protection, Telekinesis...)" />
              <div className="swade-scroll-list">
                {lib.powers
                  .filter((p) => !powerSearch.trim() || p.name.toLowerCase().includes(powerSearch.toLowerCase()))
                  .map((p) => {
                    const picked = powerPicks.includes(p.name);
                    return (
                      <button
                        key={p.id}
                        type="button"
                        className={`swade-list-row${picked ? " selected" : ""}`}
                        onClick={() => {
                          toggleIn(powerPicks, setPowerPicks, p.name);
                          setPowerView(p.name);
                        }}
                      >
                        <b>{picked ? "✓ " : ""}{p.name}</b>
                        <small>{[p.data?.rank, p.data?.powerpoints ? `${p.data.powerpoints} PP` : ""].filter(Boolean).join(" · ")}</small>
                      </button>
                    );
                  })}
              </div>
              <div className="swade-desc-box">
                {(() => {
                  const rec = lib.powers.find((p) => p.name === powerView);
                  if (!rec) return <p className="hint">Click any Power to add it and inspect its PP cost, Range, Duration, and Trappings.</p>;
                  return (
                    <>
                      <h4>{rec.name}</h4>
                      <small className="hint">
                        {[rec.data?.rank && `Rank: ${rec.data.rank}`, rec.data?.powerpoints && `PP: ${rec.data.powerpoints}`, rec.data?.range && `Range: ${rec.data.range}`, rec.data?.duration && `Duration: ${rec.data.duration}`].filter(Boolean).join(" · ")}
                      </small>
                      {rec.data?.text ? <FormattedText text={String(rec.data.text)} /> : <p>{stripHtml(rec.data?.notes || rec.data?.trappings)}</p>}
                    </>
                  );
                })()}
              </div>
            </div>
          </div>
        </div>
      ) : null}

      {mode === "custom" && page === "gear" ? (
        <div className="ccw-page swade-wiz-body">
          <Plate>Step 7 — Weapons, Armor, Equipment &amp; Cyberware</Plate>
          <p className="hint">
            Selected Weapons are automatically equipped into your sheet&apos;s <b>Attacks</b> table. Set your total <b>Armor</b> value (e.g. +4 Light EBA, +6 Medium EBA, +25 Glitter Boy Power Armor) and watch Cyberware <b>Strain</b> ({currentStrain}/{maxStrain}).
          </p>
          <div className="ccw-panel swade-gear-bar">
            <div className="swade-wiz-mode">
              <button type="button" className={gearTab === "weapons" ? "active" : "ghost"} onClick={() => setGearTab("weapons")}>
                Weapons ({weaponPicks.length})
              </button>
              <button type="button" className={gearTab === "items" ? "active" : "ghost"} onClick={() => setGearTab("items")}>
                Armor &amp; Gear ({itemPicks.length})
              </button>
              <button type="button" className={gearTab === "cyberware" ? "active" : "ghost"} onClick={() => setGearTab("cyberware")}>
                Cyberware ({cyberPicks.length} · Strain {currentStrain}/{maxStrain})
              </button>
            </div>
            <label className="swade-pp-box">
              Equipped Armor (+Toughness){" "}
              <input type="number" min={0} max={50} value={armorRating} onChange={(e) => setArmorRating(Math.max(0, Number(e.target.value) || 0))} />
            </label>
          </div>
          <input type="search" value={gearSearch} onChange={(e) => setGearSearch(e.target.value)} placeholder={`Search ${gearTab}...`} />
          <div className="swade-gear-grid">
            {(gearTab === "weapons" ? lib.weapons : gearTab === "items" ? lib.items : lib.cyberware)
              .filter((r) => !gearSearch.trim() || r.name.toLowerCase().includes(gearSearch.toLowerCase()))
              .slice(0, 120)
              .map((r) => {
                const picked = gearTab === "weapons" ? weaponPicks.includes(r.name) : gearTab === "items" ? itemPicks.includes(r.name) : cyberPicks.includes(r.name);
                const d = (r.data ?? {}) as Record<string, any>;
                const meta =
                  gearTab === "weapons"
                    ? [d.damage && `Dmg ${d.damage}`, d.armorpiercing && `AP ${d.armorpiercing}`, d.range && `Rng ${d.range}`].filter(Boolean).join(" · ")
                    : gearTab === "cyberware"
                      ? [d.strain && `Strain ${d.strain}`, d.cost && `Cost ${d.cost}`].filter(Boolean).join(" · ")
                      : [d.protection && `Armor +${d.protection}`, d.cost && `Cost ${d.cost}`, d.catname].filter(Boolean).join(" · ");
                return (
                  <button
                    key={r.id}
                    type="button"
                    className={`swade-list-row${picked ? " selected" : ""}`}
                    onClick={() => {
                      if (gearTab === "weapons") toggleIn(weaponPicks, setWeaponPicks, r.name);
                      else if (gearTab === "items") {
                        const adding = !itemPicks.includes(r.name);
                        toggleIn(itemPicks, setItemPicks, r.name);
                        const prot = Number(d.protection ?? d.armor ?? 0);
                        if (adding && prot > armorRating) setArmorRating(prot);
                      } else toggleIn(cyberPicks, setCyberPicks, r.name);
                    }}
                  >
                    <b>{picked ? "✓ " : ""}{r.name}</b>
                    <small>{meta || r.source}</small>
                  </button>
                );
              })}
          </div>
        </div>
      ) : null}

      {mode === "custom" && page === "review" ? (
        <div className="ccw-page swade-wiz-body">
          <Plate>Step 8 — Review &amp; Create Hero</Plate>
          <div className="ccw-panel swade-review-card">
            <div className="swade-review-head">
              <div>
                <h3>{charName.trim() || `${framework || ancestry || "Rifts"} Hero`}</h3>
                <p className="hint">
                  {[ancestry, framework, swadeRankOf(advances) + ` (${advances} Adv)`, arcaneBg].filter(Boolean).join(" · ")}
                </p>
              </div>
              <div className="swade-review-stats">
                <span><b>Parry</b> {parry}</span>
                <span><b>Toughness</b> {totalToughness}{armorRating ? ` (${armorRating})` : ""}</span>
                <span><b>Pace</b> 6</span>
                <span><b>Bennies</b> 3</span>
                {powerPoints > 0 ? <span><b>PPE/ISP</b> {powerPoints}</span> : null}
                <span><b>Strain</b> {currentStrain}/{maxStrain}</span>
              </div>
            </div>
            <div className="swade-review-grid">
              <div>
                <h4>Attributes <button type="button" className="ghost" onClick={() => setPage("attributes")}>Edit</button></h4>
                <p>{SWADE_ATTRS.map((a) => `${a.label} ${SWADE_DICE[attrSteps[a.key] ?? 0]}`).join(" · ")}</p>
                <h4>Trained Skills <button type="button" className="ghost" onClick={() => setPage("skills")}>Edit</button></h4>
                <p>
                  {Object.entries(SWADE_SKILL_LINKS)
                    .filter(([k]) => (skillLevels[k] ?? 0) > 0)
                    .map(([k, meta]) => `${meta.label} ${SWADE_DICE[(skillLevels[k] ?? 1) - 1]}`)
                    .join(", ")}
                </p>
              </div>
              <div>
                <h4>Hindrances <button type="button" className="ghost" onClick={() => setPage("hindrances")}>Edit</button></h4>
                <p>{hindrancePicks.length ? hindrancePicks.map((h) => (/\((major|minor)/i.test(h.name) ? h.name : `${h.name} (${h.severity})`)).join(", ") : "None"}</p>
                <h4>Edges &amp; Powers <button type="button" className="ghost" onClick={() => setPage("edges")}>Edit</button></h4>
                <p><b>Edges:</b> {edgePicks.length ? edgePicks.join(", ") : "None"}</p>
                {powerPicks.length ? <p><b>Powers:</b> {powerPicks.join(", ")}</p> : null}
                <h4>Gear &amp; Cyberware <button type="button" className="ghost" onClick={() => setPage("gear")}>Edit</button></h4>
                <p><b>Weapons:</b> {weaponPicks.length ? weaponPicks.join(", ") : "None"}</p>
                {itemPicks.length ? <p><b>Equipment:</b> {itemPicks.join(", ")}</p> : null}
                {cyberPicks.length ? <p><b>Cyberware:</b> {cyberPicks.join(", ")}</p> : null}
              </div>
            </div>
          </div>
        </div>
      ) : null}
    </RailFrame>
  );
}
