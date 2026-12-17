import { useState } from "react";
import type { Session, TableRecord } from "../../session/useSession";
import { Picture } from "../../characters/ArtPicker";
import { useWindows } from "../../ui/Windows";
import { derive as derive2e, SAVE_NAMES } from "../../../shared/adnd2e/rules.mjs";

type AnyObj = Record<string, unknown>;

function abilityText(ab: AnyObj | undefined): string {
  if (!ab || typeof ab !== "object") return "—";
  const score = Number(ab.total ?? ab.score ?? ab.base ?? ab.now ?? 0);
  const pct = Number(ab.percent ?? ab.percenttotal ?? 0);
  if (!score) return "—";
  return score === 18 && pct > 0 ? `18/${pct === 100 ? "00" : String(pct).padStart(2, "0")}` : String(score);
}

function abilitySub(ab: AnyObj | undefined): string {
  if (!ab || typeof ab !== "object") return "";
  if (typeof ab.dm === "number") return ab.dm >= 0 ? `DM +${ab.dm}` : `DM ${ab.dm}`;
  if (typeof ab.bonus === "number") {
    const b = ab.bonus >= 0 ? `+${ab.bonus}` : String(ab.bonus);
    return Number(ab.prime) ? `${b} ★` : b;
  }
  return Number(ab.prime) ? "★ Prime" : "";
}

function listFromMap(val: unknown): AnyObj[] {
  if (Array.isArray(val)) return val.filter((v): v is AnyObj => Boolean(v) && typeof v === "object");
  if (val && typeof val === "object") return Object.values(val as AnyObj).filter((v): v is AnyObj => Boolean(v) && typeof v === "object");
  return [];
}

function classSummary(data: AnyObj): string {
  if (Array.isArray(data.classes) && data.classes.length) {
    return data.classes
      .map((c) => {
        const obj = c as AnyObj;
        return `${String(obj.name ?? "Class")} ${Number(obj.level ?? data.level ?? 1)}`;
      })
      .join(" / ");
  }
  if (data.classes && typeof data.classes === "object") {
    const list = listFromMap(data.classes);
    if (list.length) return list.map((c) => `${String(c.name ?? "Class")} ${Number(c.level ?? data.level ?? 1)}`).join(" / ");
  }
  if (typeof data.className === "string" && data.className) {
    const lvl = Number(data.level ?? 1);
    return `${data.className} ${lvl}`;
  }
  if (typeof data.class === "string" && data.class) {
    const cls = data.class.charAt(0).toUpperCase() + data.class.slice(1);
    return `${cls} ${Number(data.level ?? 1)}`;
  }
  // 5E / C&C packages
  const pkgs = listFromMap(data.packages).filter((p) => /class/i.test(String(p.kind ?? p.type ?? "")));
  if (pkgs.length) {
    return pkgs.map((p) => `${String(p.name ?? "Class")} ${Number(p.level ?? data.level ?? 1)}`).join(" / ");
  }
  // Traveller careers / terms
  if (Array.isArray(data.careers) && data.careers.length) {
    const names = [...new Set(data.careers.map((c) => String((c as AnyObj)?.name ?? c ?? "")).filter(Boolean))];
    const terms = Number(data.terms ?? data.careers.length ?? 1);
    return `${names.join(" / ")} (${terms} ${terms === 1 ? "Term" : "Terms"})`;
  }
  const lvl = Number(data.level ?? 0);
  return lvl > 0 ? `Level ${lvl}` : "";
}

function coinSummary(coins: unknown): string {
  if (!coins || typeof coins !== "object") return "";
  const c = coins as Record<string, number>;
  if ("cr" in c || "Cr" in c || "credits" in c) {
    const cr = Number(c.cr ?? c.Cr ?? c.credits ?? 0);
    return cr > 0 ? `Cr ${cr.toLocaleString()}` : "";
  }
  if ("gp" in c || "sp" in c || "cp" in c || "pp" in c || "GP" in c) {
    const parts = (["pp", "gp", "ep", "sp", "cp", "PP", "GP", "EP", "SP", "CP"] as const)
      .filter((k) => Number(c[k]) > 0)
      .map((k) => `${c[k]} ${k.toLowerCase()}`);
    return [...new Set(parts)].join(", ");
  }
  return listFromMap(coins)
    .filter((item) => Number(item.amount) > 0)
    .map((item) => `${item.amount} ${String(item.name ?? "").toLowerCase()}`)
    .join(", ");
}

function extractAbilities(data: AnyObj): { label: string; score: string; sub: string }[] {
  const isTrav = data.ruleset === "mgt2" || Boolean(data.characteristics);
  if (isTrav && data.characteristics && typeof data.characteristics === "object") {
    const ch = data.characteristics as Record<string, AnyObj>;
    return (["str", "dex", "end", "int", "edu", "soc"] as const).map((k) => ({
      label: k.toUpperCase(),
      score: abilityText(ch[k]),
      sub: abilitySub(ch[k]),
    }));
  }
  const src = (
    data.abilities && typeof data.abilities === "object"
      ? data.abilities
      : data.attributes && typeof data.attributes === "object"
        ? data.attributes
        : {}
  ) as Record<string, AnyObj>;
  const pairs: [string, string, string][] = [
    ["STR", "strength", "str"],
    ["DEX", "dexterity", "dex"],
    ["CON", "constitution", "con"],
    ["INT", "intelligence", "int"],
    ["WIS", "wisdom", "wis"],
    ["CHA", "charisma", "cha"],
  ];
  const out = pairs.map(([label, longKey, shortKey]) => {
    const ab = src[longKey] ?? src[shortKey];
    return { label, score: abilityText(ab), sub: abilitySub(ab) };
  });
  return out.some((x) => x.score !== "—") ? out : [];
}

function extractSaves(data: AnyObj): { label: string; value: string }[] {
  const out: { label: string; value: string }[] = [];
  if (data.saves && typeof data.saves === "object") {
    for (const [k, v] of Object.entries(data.saves as Record<string, AnyObj | number>)) {
      const val = typeof v === "number" ? v : Number((v as AnyObj)?.total ?? (v as AnyObj)?.target ?? (v as AnyObj)?.bonus ?? NaN);
      if (!Number.isFinite(val)) continue;
      const pretty =
        (SAVE_NAMES as Record<string, string>)[k] ??
        ({
          fortitude: "Fortitude",
          fort: "Fortitude",
          reflex: "Reflex",
          ref: "Reflex",
          will: "Will",
          death: "Death / Poison",
          wands: "Wands",
          paralysis: "Paralysis",
          breath: "Breath",
          spells: "Spells",
        }[k.toLowerCase()] ??
          k.charAt(0).toUpperCase() + k.slice(1));
      const signed = data.ruleset === "dnd35" || data.ruleset === "packpfrpg";
      out.push({ label: pretty, value: signed && val >= 0 ? `+${val}` : String(val) });
    }
  } else if (data.ruleset === "dnd5e" && data.abilities && typeof data.abilities === "object") {
    for (const k of ["strength", "dexterity", "constitution", "intelligence", "wisdom", "charisma"] as const) {
      const ab = (data.abilities as Record<string, AnyObj>)[k];
      if (!ab || typeof ab.save !== "number") continue;
      const star = Number(ab.saveprof) ? " ★" : "";
      out.push({ label: `${k.slice(0, 3).toUpperCase()}${star}`, value: ab.save >= 0 ? `+${ab.save}` : String(ab.save) });
    }
  }
  return out;
}

export function PregenPreview({ session, record, book }: { session: Session; record: TableRecord; book?: string }) {
  const windows = useWindows();
  const [busy, setBusy] = useState<"" | "claim" | "release" | "dm">("");
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");
  const isDm = session.role === "dm";
  const raw = (record.data ?? {}) as AnyObj;
  const is2e = raw.ruleset === "adnd2e";
  const data = (is2e ? derive2e(raw) : raw) as AnyObj;

  // Portrait resolution: supports book images ("portraits/Name.webp@Book"), relative book paths, and art library paths.
  const rawPortrait = typeof data.portrait === "string" && data.portrait ? data.portrait : "";
  const sourceBook = book || record.source || "";
  const portraitId =
    rawPortrait && !rawPortrait.includes("@") && !rawPortrait.startsWith("characters/") && !rawPortrait.startsWith("kraken-games/") && sourceBook
      ? `${rawPortrait}@${sourceBook}`
      : rawPortrait;

  const statBoxes = extractAbilities(data);
  const saveItems = extractSaves(data);
  const hpObj = (data.hp && typeof data.hp === "object" ? data.hp : {}) as AnyObj;
  const acObj = (data.ac && typeof data.ac === "object" ? data.ac : {}) as AnyObj;
  const hpTotal = Number(hpObj.total ?? hpObj.max ?? 0);
  const acTotal = acObj.total !== undefined ? Number(acObj.total) : typeof data.ac === "number" ? data.ac : null;
  const thaco = data.thaco !== undefined ? Number(data.thaco) : data.thac0 !== undefined ? Number(data.thac0) : null;
  const bab = data.bab !== undefined ? Number(data.bab) : null;
  const bth = data.bth !== undefined ? Number(data.bth) : null;
  const prof = data.prof !== undefined ? Number(data.prof) : null;
  const move =
    typeof data.movement === "number"
      ? data.movement
      : typeof data.speedtotal === "number"
        ? data.speedtotal
        : typeof data.speed === "number"
          ? data.speed
          : typeof (data.speed as AnyObj)?.total === "number"
            ? Number((data.speed as AnyObj).total)
            : null;
  const attacks = listFromMap(data.attacks);
  const inventory = listFromMap(data.inventorylist);
  const spellRows = listFromMap(data.spellrows);
  const spellsList: AnyObj[] = spellRows.length
    ? spellRows
    : Array.isArray(data.spells) && data.spells.length
      ? data.spells.map((s) => (typeof s === "string" ? { name: s } : (s as AnyObj)))
      : Array.isArray(data.spellbook) && data.spellbook.length
        ? data.spellbook.map((s) => (typeof s === "string" ? { name: s } : (s as AnyObj)))
        : listFromMap(data.spells).length
          ? listFromMap(data.spells)
          : listFromMap(data.powers);
  const thiefSkills = (data.thiefskills && typeof data.thiefskills === "object" ? data.thiefskills : {}) as Record<string, AnyObj>;
  const skillEntries =
    data.skills && typeof data.skills === "object"
      ? Object.entries(data.skills as Record<string, AnyObj | number>)
          .map(([k, v]) => {
            if (typeof v === "number") return { name: k, val: String(v) };
            if (!v || typeof v !== "object") return null;
            const total = v.total ?? v.bonus ?? v.level ?? v.ranks ?? v.score;
            const profFlag = Number(v.prof ?? v.ranks ?? v.level ?? 0);
            if (data.ruleset === "dnd5e" && !profFlag) return null;
            if ((data.ruleset === "dnd35" || data.ruleset === "packpfrpg") && !Number(v.ranks ?? 0)) return null;
            if (total === undefined || total === null) return null;
            const label = String(v.name ?? k).replace(/([a-z])([A-Z])/g, "$1 $2");
            return { name: label, val: Number(total) >= 0 && data.ruleset !== "mgt2" ? `+${total}` : String(total) };
          })
          .filter((x): x is { name: string; val: string } => Boolean(x))
      : [];
  const profsObj = (data.profs && typeof data.profs === "object" ? data.profs : {}) as { weapon?: string[]; nonweapon?: string[] };
  const weaponProfs = Array.isArray(profsObj.weapon)
    ? profsObj.weapon
    : listFromMap(data.proficiencylist).map((p) => String(p.name ?? "")).filter(Boolean);
  const nonWeaponProfs = Array.isArray(profsObj.nonweapon)
    ? profsObj.nonweapon
    : listFromMap(data.skilllist).map((s) => String(s.name ?? "")).filter(Boolean);
  const featsList = listFromMap(data.feats).map((f) => String(f.name ?? "")).filter(Boolean);
  const features = listFromMap(data.features)
    .concat(listFromMap(data.classabilities))
    .map((f) => String(f.name ?? f ?? ""))
    .filter(Boolean);
  const coins = coinSummary(data.coins);

  const claim = async (mode: "claim" | "release" | "dm") => {
    if (busy) return;
    setBusy(mode);
    setError("");
    setStatus("");
    try {
      const pregenKey = (typeof raw.fgPath === "string" && raw.fgPath) || record.id || record.name;
      const spec: Record<string, unknown> = {
        pregen: pregenKey,
        ...(mode === "release" ? { released: true } : {}),
      };
      const madeId = await session.buildCharacter(spec);
      if (mode === "release") {
        setStatus(`Added ${record.name} to Character Selection as an unclaimed character for players to inspect and claim.`);
      } else {
        setStatus(`Created ${record.name} — opening character sheet.`);
        if (madeId) windows.open("sheet", record.name.replace(/\s*\((?:Level|Term)\s+\d+\)\s*$/i, ""), madeId);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : `Could not create ${record.name}.`);
    } finally {
      setBusy("");
    }
  };

  return (
    <div className="pregen-preview" data-pregen-preview={record.id} style={{ display: "flex", flexDirection: "column", gap: 12, paddingTop: 4 }}>
      {/* Action banner: examine freely, claim in one click */}
      <div
        className="pregen-claim-bar"
        style={{
          display: "flex",
          flexWrap: "wrap",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 10,
          padding: "10px 12px",
          borderRadius: 8,
          border: "1px solid var(--accent)",
          background: "var(--raise)",
        }}
      >
        <div style={{ fontSize: "0.86rem" }}>
          <strong>{isDm ? "Pregenerated Character" : "Inspect freely before claiming"}</strong>
          <div className="hint" style={{ margin: 0 }}>
            {isDm
              ? "Add this hero to Character Selection as an unclaimed character for players, or create a DM copy."
              : "Review all stats, gear, and spells below. Claiming makes your own editable copy without locking the book for others."}
          </div>
        </div>
        <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
          {!isDm ? (
            <button
              type="button"
              className="accent"
              data-action="pregen-claim"
              disabled={Boolean(busy)}
              onClick={() => void claim("claim")}
            >
              {busy === "claim" ? "Claiming…" : "Claim This Character"}
            </button>
          ) : (
            <>
              <button
                type="button"
                className="accent"
                data-action="pregen-add-unclaimed"
                disabled={Boolean(busy)}
                onClick={() => void claim("release")}
              >
                {busy === "release" ? "Adding…" : "Add to Table (Unclaimed)"}
              </button>
              <button
                type="button"
                className="ghost"
                data-action="pregen-claim-dm"
                disabled={Boolean(busy)}
                onClick={() => void claim("dm")}
              >
                {busy === "dm" ? "Creating…" : "Create DM Copy"}
              </button>
            </>
          )}
        </div>
      </div>

      {status ? <p className="hint" role="status" style={{ margin: 0, color: "var(--accent)" }}>{status}</p> : null}
      {error ? <p className="hint" role="alert" style={{ margin: 0, color: "var(--danger)" }}>{error}</p> : null}

      {/* Identity + Portrait */}
      <div style={{ display: "flex", gap: 14, alignItems: "flex-start" }}>
        {portraitId ? (
          <div className="pregen-portrait-box">
            <Picture session={session} id={portraitId} alt={record.name} still />
          </div>
        ) : null}
        <div style={{ flex: 1, display: "flex", flexDirection: "column", gap: 4 }}>
          <div style={{ fontSize: "1.05rem", fontWeight: 700 }}>
            {[String(data.race ?? data.species ?? ""), classSummary(data)].filter(Boolean).join(" · ")}
          </div>
          <div className="hint" style={{ margin: 0 }}>
            {[
              data.alignment ? String(data.alignment) : "",
              data.kit ? `Kit: ${String(data.kit)}` : "",
              data.homeworld ? `Homeworld: ${String(data.homeworld)}` : "",
              data.deity ? `Deity: ${String(data.deity)}` : "",
              data.background ? `Background: ${String(data.background)}` : "",
            ]
              .filter(Boolean)
              .join(" · ")}
          </div>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 8, marginTop: 6 }}>
            {hpTotal > 0 ? <span className="chat-tag">HP {hpTotal}</span> : null}
            {acTotal !== null && Number.isFinite(acTotal) ? (
              <span className="chat-tag">
                {data.ruleset === "mgt2" ? `Armor ${acTotal}` : `AC ${acTotal}`}
                {acObj.touch !== undefined && acObj.flatfooted !== undefined ? ` (T ${acObj.touch} / FF ${acObj.flatfooted})` : ""}
              </span>
            ) : null}
            {typeof data.upp === "string" && data.upp ? <span className="chat-tag">UPP {data.upp}</span> : null}
            {thaco !== null && Number.isFinite(thaco) ? <span className="chat-tag">THAC0 {thaco}</span> : null}
            {bab !== null && Number.isFinite(bab) ? <span className="chat-tag">BAB {bab >= 0 ? `+${bab}` : bab}</span> : null}
            {bth !== null && Number.isFinite(bth) ? <span className="chat-tag">BtH +{bth}</span> : null}
            {prof !== null && Number.isFinite(prof) ? <span className="chat-tag">Prof +{prof}</span> : null}
            {data.cmb !== undefined && data.cmd !== undefined ? <span className="chat-tag">CMB {Number(data.cmb) >= 0 ? `+${data.cmb}` : String(data.cmb)} / CMD {String(data.cmd)}</span> : null}
            {move !== null && Number.isFinite(move) ? <span className="chat-tag">Move {move}</span> : null}
            {typeof data.rate === "string" && data.rate ? <span className="chat-tag">Attacks {data.rate}</span> : null}
            {coins ? <span className="chat-tag">{coins}</span> : null}
          </div>
        </div>
      </div>

      {/* Ability Scores / Characteristics */}
      {statBoxes.length > 0 ? (
        <div style={{ display: "grid", gridTemplateColumns: `repeat(${statBoxes.length}, minmax(0, 1fr))`, gap: 6 }}>
          {statBoxes.map((s) => (
            <div key={s.label} style={{ padding: "6px 4px", borderRadius: 6, border: "1px solid var(--panel-edge)", background: "var(--raise)", textAlign: "center" }}>
              <div style={{ fontSize: "0.7rem", textTransform: "uppercase", opacity: 0.7 }}>{s.label}</div>
              <div style={{ fontSize: "1rem", fontWeight: 700 }}>{s.score}</div>
              {s.sub ? <div style={{ fontSize: "0.7rem", opacity: 0.8 }}>{s.sub}</div> : null}
            </div>
          ))}
        </div>
      ) : null}

      {/* Saving Throws */}
      {saveItems.length > 0 ? (
        <section>
          <h4 style={{ margin: "0 0 6px" }}>Saving Throws</h4>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
            {saveItems.map((sv) => (
              <span key={sv.label} className="chat-tag">
                {sv.label}: <strong>{sv.value}</strong>
              </span>
            ))}
          </div>
        </section>
      ) : null}

      {/* Attacks */}
      {attacks.length > 0 ? (
        <section>
          <h4 style={{ margin: "0 0 6px" }}>Weapons &amp; Attacks</h4>
          <table className="record-table">
            <thead>
              <tr>
                <th>Weapon</th>
                <th>To Hit</th>
                <th>Damage</th>
                {is2e ? <th>Damage (L)</th> : null}
                {is2e ? <th>Speed</th> : null}
              </tr>
            </thead>
            <tbody>
              {attacks.map((atk, idx) => {
                const hitNum = Number(atk.tohit ?? atk.bonus ?? atk.atk ?? 0);
                return (
                  <tr key={idx}>
                    <td>{String(atk.name ?? "")}</td>
                    <td>{Number.isFinite(hitNum) ? (hitNum >= 0 ? `+${hitNum}` : String(hitNum)) : "—"}</td>
                    <td>{String(atk.damage ?? "—")}</td>
                    {is2e ? <td>{String(atk.damagelarge ?? atk.damage ?? "—")}</td> : null}
                    {is2e ? <td>{atk.speed !== undefined ? String(atk.speed) : "—"}</td> : null}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </section>
      ) : null}

      {/* Spells */}
      {spellsList.length > 0 ? (
        <section>
          <h4 style={{ margin: "0 0 6px" }}>Spells ({spellsList.length})</h4>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
            {spellsList.slice(0, 40).map((sp, idx) => (
              <span key={idx} className="chat-tag">
                {String(sp.name ?? "")}
                {Number(sp.level) > 0 ? ` (L${sp.level})` : ""}
                {Number(sp.memorized ?? sp.prepared) > 0 ? ` ×${Number(sp.memorized ?? sp.prepared)}` : ""}
              </span>
            ))}
            {spellsList.length > 40 ? <span className="chat-tag">+{spellsList.length - 40} more</span> : null}
          </div>
        </section>
      ) : null}

      {/* Thief / Trained Skills */}
      {Object.keys(thiefSkills).length > 0 ? (
        <section>
          <h4 style={{ margin: "0 0 6px" }}>Thief Skills</h4>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
            {Object.entries(thiefSkills).map(([k, v]) => {
              const total = Number(v?.total ?? 0);
              if (!total) return null;
              return (
                <span key={k} className="chat-tag">
                  {String(v?.name ?? k)}: <strong>{total}%</strong>
                </span>
              );
            })}
          </div>
        </section>
      ) : skillEntries.length > 0 ? (
        <section>
          <h4 style={{ margin: "0 0 6px" }}>Trained Skills</h4>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
            {skillEntries.slice(0, 24).map((sk) => (
              <span key={sk.name} className="chat-tag">
                {sk.name}: <strong>{sk.val}</strong>
              </span>
            ))}
          </div>
        </section>
      ) : null}

      {/* Proficiencies, Feats & Features */}
      {weaponProfs.length > 0 || nonWeaponProfs.length > 0 || featsList.length > 0 || features.length > 0 ? (
        <section>
          <h4 style={{ margin: "0 0 6px" }}>Proficiencies, Feats &amp; Abilities</h4>
          {weaponProfs.length > 0 ? (
            <p style={{ margin: "0 0 4px", fontSize: "0.86rem" }}>
              <strong>Proficiencies:</strong> {weaponProfs.join(", ")}
            </p>
          ) : null}
          {nonWeaponProfs.length > 0 ? (
            <p style={{ margin: "0 0 4px", fontSize: "0.86rem" }}>
              <strong>Nonweapon:</strong> {nonWeaponProfs.join(", ")}
            </p>
          ) : null}
          {featsList.length > 0 ? (
            <p style={{ margin: "0 0 4px", fontSize: "0.86rem" }}>
              <strong>Feats:</strong> {featsList.join(", ")}
            </p>
          ) : null}
          {features.length > 0 ? (
            <p style={{ margin: 0, fontSize: "0.86rem" }}>
              <strong>Features:</strong> {features.slice(0, 25).join(", ")}
            </p>
          ) : null}
        </section>
      ) : null}

      {/* Equipment */}
      {inventory.length > 0 ? (
        <section>
          <h4 style={{ margin: "0 0 6px" }}>Equipment ({inventory.length})</h4>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
            {inventory.map((item, idx) => (
              <span key={idx} className="chat-tag">
                {String(item.name ?? "")}
                {Number(item.count) > 1 ? ` ×${item.count}` : ""}
              </span>
            ))}
          </div>
        </section>
      ) : null}

      {/* Bio / Notes */}
      {typeof data.notes === "string" && data.notes.trim() ? (
        <section>
          <h4 style={{ margin: "0 0 6px" }}>Background &amp; Notes</h4>
          <p style={{ margin: 0, fontSize: "0.86rem", whiteSpace: "pre-wrap" }}>{data.notes}</p>
        </section>
      ) : null}
    </div>
  );
}
