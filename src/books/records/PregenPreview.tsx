import { useState } from "react";
import type { Session, TableRecord } from "../../session/useSession";
import { Picture } from "../../characters/ArtPicker";
import { useWindows } from "../../ui/Windows";
import { derive as derive2e, SAVE_NAMES } from "../../../shared/adnd2e/rules.mjs";

type AnyObj = Record<string, unknown>;

function abilityText(ab: AnyObj | undefined): string {
  if (!ab || typeof ab !== "object") return "—";
  const score = Number(ab.total ?? ab.score ?? ab.base ?? 0);
  const pct = Number(ab.percent ?? ab.percenttotal ?? 0);
  if (!score) return "—";
  return score === 18 && pct > 0 ? `18/${pct === 100 ? "00" : String(pct).padStart(2, "0")}` : String(score);
}

function listFromMap(val: unknown): AnyObj[] {
  if (Array.isArray(val)) return val.filter((v): v is AnyObj => Boolean(v) && typeof v === "object");
  if (val && typeof val === "object") return Object.values(val as AnyObj).filter((v): v is AnyObj => Boolean(v) && typeof v === "object");
  return [];
}

function classSummary(data: AnyObj): string {
  const list = listFromMap(data.classes);
  if (list.length) {
    return list
      .map((c) => `${String(c.name ?? "Class")} ${Number(c.level ?? 1)}`)
      .join(" / ");
  }
  const lvl = Number(data.level ?? 0);
  return lvl > 0 ? `Level ${lvl}` : "";
}

function coinSummary(coins: unknown): string {
  if (!coins || typeof coins !== "object") return "";
  if ("gp" in (coins as AnyObj) || "sp" in (coins as AnyObj) || "cp" in (coins as AnyObj) || "pp" in (coins as AnyObj)) {
    const c = coins as Record<string, number>;
    return (["pp", "gp", "ep", "sp", "cp"] as const)
      .filter((k) => Number(c[k]) > 0)
      .map((k) => `${c[k]} ${k}`)
      .join(", ");
  }
  return listFromMap(coins)
    .filter((c) => Number(c.amount) > 0)
    .map((c) => `${c.amount} ${String(c.name ?? "").toLowerCase()}`)
    .join(", ");
}

export function PregenPreview({ session, record, book }: { session: Session; record: TableRecord; book?: string }) {
  const windows = useWindows();
  const [busy, setBusy] = useState<"" | "claim" | "release" | "dm">("");
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");
  const isDm = session.role === "dm";
  const raw = (record.data ?? {}) as AnyObj;
  const is2e = raw.ruleset === "adnd2e" || /2e/i.test(String(session.ruleset ?? ""));
  const data = (is2e && raw.ruleset === "adnd2e" ? derive2e(raw) : raw) as AnyObj;

  // Portrait resolution: supports book images ("portraits/Name.webp@Book"), relative book paths, and art library paths.
  const rawPortrait = typeof data.portrait === "string" && data.portrait ? data.portrait : "";
  const sourceBook = book || record.source || "";
  const portraitId =
    rawPortrait && !rawPortrait.includes("@") && !rawPortrait.startsWith("characters/") && sourceBook
      ? `${rawPortrait}@${sourceBook}`
      : rawPortrait;

  const abilities = (data.abilities && typeof data.abilities === "object" ? data.abilities : {}) as Record<string, AnyObj>;
  const hpObj = (data.hp && typeof data.hp === "object" ? data.hp : {}) as AnyObj;
  const acObj = (data.ac && typeof data.ac === "object" ? data.ac : {}) as AnyObj;
  const hpTotal = Number(hpObj.total ?? hpObj.max ?? 0);
  const acTotal = acObj.total !== undefined ? Number(acObj.total) : typeof data.ac === "number" ? data.ac : null;
  const thaco = data.thaco !== undefined ? Number(data.thaco) : null;
  const move = typeof data.movement === "number" ? data.movement : typeof (data.speed as AnyObj)?.total === "number" ? Number((data.speed as AnyObj).total) : null;
  const attacks = listFromMap(data.attacks);
  const inventory = listFromMap(data.inventorylist);
  const spellRows = listFromMap(data.spellrows);
  const spellsList: AnyObj[] = spellRows.length
    ? spellRows
    : Array.isArray(data.spells) && data.spells.length
      ? data.spells.map((s) => (typeof s === "string" ? { name: s } : (s as AnyObj)))
      : listFromMap(data.powers);
  const savesObj = (data.saves && typeof data.saves === "object" ? data.saves : {}) as Record<string, AnyObj | number>;
  const thiefSkills = (data.thiefskills && typeof data.thiefskills === "object" ? data.thiefskills : {}) as Record<string, AnyObj>;
  const profsObj = (data.profs && typeof data.profs === "object" ? data.profs : {}) as { weapon?: string[]; nonweapon?: string[] };
  const weaponProfs = Array.isArray(profsObj.weapon)
    ? profsObj.weapon
    : listFromMap(data.proficiencylist).map((p) => String(p.name ?? "")).filter(Boolean);
  const nonWeaponProfs = Array.isArray(profsObj.nonweapon)
    ? profsObj.nonweapon
    : listFromMap(data.skilllist).map((s) => String(s.name ?? "")).filter(Boolean);
  const features = listFromMap(data.features);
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
        if (madeId) windows.open("sheet", record.name.replace(/\s*\(Level\s+\d+\)\s*$/i, ""), madeId);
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
          <div style={{ width: 96, height: 120, borderRadius: 8, overflow: "hidden", flexShrink: 0, border: "1px solid var(--panel-edge)", background: "var(--bg)" }}>
            <Picture session={session} id={portraitId} alt={record.name} still />
          </div>
        ) : null}
        <div style={{ flex: 1, display: "flex", flexDirection: "column", gap: 4 }}>
          <div style={{ fontSize: "1.05rem", fontWeight: 700 }}>
            {[String(data.race ?? ""), classSummary(data)].filter(Boolean).join(" · ")}
          </div>
          <div className="hint" style={{ margin: 0 }}>
            {[
              data.alignment ? String(data.alignment) : "",
              data.kit ? `Kit: ${String(data.kit)}` : "",
              data.deity ? `Deity: ${String(data.deity)}` : "",
              data.background ? `Background: ${String(data.background)}` : "",
            ]
              .filter(Boolean)
              .join(" · ")}
          </div>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 8, marginTop: 6 }}>
            {hpTotal > 0 ? <span className="chat-tag">HP {hpTotal}</span> : null}
            {acTotal !== null && Number.isFinite(acTotal) ? <span className="chat-tag">AC {acTotal}</span> : null}
            {thaco !== null && Number.isFinite(thaco) ? <span className="chat-tag">THAC0 {thaco}</span> : null}
            {move !== null && Number.isFinite(move) ? <span className="chat-tag">Move {move}</span> : null}
            {typeof data.rate === "string" && data.rate ? <span className="chat-tag">Attacks {data.rate}</span> : null}
            {coins ? <span className="chat-tag">{coins}</span> : null}
          </div>
        </div>
      </div>

      {/* Ability Scores */}
      {Object.keys(abilities).length > 0 ? (
        <div style={{ display: "grid", gridTemplateColumns: "repeat(6, minmax(0, 1fr))", gap: 6 }}>
          {(["strength", "dexterity", "constitution", "intelligence", "wisdom", "charisma"] as const).map((stat) => (
            <div key={stat} style={{ padding: "6px 4px", borderRadius: 6, border: "1px solid var(--panel-edge)", background: "var(--raise)", textAlign: "center" }}>
              <div style={{ fontSize: "0.7rem", textTransform: "uppercase", opacity: 0.7 }}>{stat.slice(0, 3)}</div>
              <div style={{ fontSize: "1rem", fontWeight: 700 }}>{abilityText(abilities[stat])}</div>
            </div>
          ))}
        </div>
      ) : null}

      {/* Saving Throws */}
      {Object.keys(savesObj).length > 0 ? (
        <section>
          <h4 style={{ margin: "0 0 6px" }}>Saving Throws</h4>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
            {Object.entries(savesObj).map(([k, v]) => {
              const total = typeof v === "number" ? v : Number((v as AnyObj)?.total ?? 0);
              if (!total) return null;
              const label = (SAVE_NAMES as Record<string, string>)[k] ?? k;
              return (
                <span key={k} className="chat-tag">
                  {label}: <strong>{total}</strong>
                </span>
              );
            })}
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
                <th>Damage (S/M)</th>
                <th>Damage (L)</th>
                <th>Speed</th>
              </tr>
            </thead>
            <tbody>
              {attacks.map((atk, idx) => (
                <tr key={idx}>
                  <td>{String(atk.name ?? "")}</td>
                  <td>{Number(atk.tohit ?? 0) >= 0 ? `+${Number(atk.tohit ?? 0)}` : String(atk.tohit)}</td>
                  <td>{String(atk.damage ?? "—")}</td>
                  <td>{String(atk.damagelarge ?? atk.damage ?? "—")}</td>
                  <td>{atk.speed !== undefined ? String(atk.speed) : "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      ) : null}

      {/* Spells */}
      {spellsList.length > 0 ? (
        <section>
          <h4 style={{ margin: "0 0 6px" }}>Spells ({spellsList.length})</h4>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
            {spellsList.map((sp, idx) => (
              <span key={idx} className="chat-tag">
                {String(sp.name ?? "")}
                {Number(sp.level) > 0 ? ` (L${sp.level})` : ""}
                {Number(sp.memorized ?? sp.prepared) > 0 ? ` ×${Number(sp.memorized ?? sp.prepared)}` : ""}
              </span>
            ))}
          </div>
        </section>
      ) : null}

      {/* Thief / Rogue Skills */}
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
      ) : null}

      {/* Proficiencies & Features */}
      {weaponProfs.length > 0 || nonWeaponProfs.length > 0 || features.length > 0 ? (
        <section>
          <h4 style={{ margin: "0 0 6px" }}>Proficiencies &amp; Abilities</h4>
          {weaponProfs.length > 0 ? (
            <p style={{ margin: "0 0 4px", fontSize: "0.86rem" }}>
              <strong>Weapons:</strong> {weaponProfs.join(", ")}
            </p>
          ) : null}
          {nonWeaponProfs.length > 0 ? (
            <p style={{ margin: "0 0 4px", fontSize: "0.86rem" }}>
              <strong>Nonweapon:</strong> {nonWeaponProfs.join(", ")}
            </p>
          ) : null}
          {features.length > 0 ? (
            <p style={{ margin: 0, fontSize: "0.86rem" }}>
              <strong>Features:</strong> {features.map((f) => String(f.name ?? "")).filter(Boolean).join(", ")}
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
