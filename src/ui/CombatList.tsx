import { useSyncExternalStore } from "react";
import { Picture } from "../characters/ArtPicker";
import { type Session, type CombatEntry } from "../session/useSession";
import { diceStore } from "../dice/diceStore";
import { barColor, healthColor } from "./accessibility";
import { Icon } from "./icons";

// What the host said to this seat: a refusal or failure (it is in the chat log too), or, with no map
// open to show it, a notice such as "Campaign saved.". Gone after a few seconds, or on a click.
function healthOrbColor(entry: CombatEntry): string | null {
  const status = (entry.health?.status ?? "").toLowerCase();
  if (!status && !entry.health?.color && typeof entry.bar !== "number") return null;
  if (status.includes("dead") || status.includes("dying") || status.includes("unconscious") || entry.bar === 0) return "#363b42";
  if (entry.health?.color) return healthColor(entry.health) ?? entry.health.color;
  if (typeof entry.bar === "number") {
    if (entry.bar <= 0.25) return barColor(entry.bar, "#d93829");
    if (entry.bar <= 0.5) return barColor(entry.bar, "#e67324");
    if (entry.bar < 1) return barColor(entry.bar, "#d9b526");
  }
  return barColor(1, "#2fb344");
}

function effectBadge(label: string): { text: string; tone: "sleep" | "debuff" | "buff" | "info" } {
  const low = label.toLowerCase();
  if (/(unconscious|asleep|sleep|stunned|paralyzed|incapacitated)/.test(low)) return { text: "Zzz", tone: "sleep" };
  if (/(prone|restrained|grappled|slow|frightened|poisoned|blinded|deafened|charmed|exhaustion|cursed|disadv|hex|bane|bleed)/.test(low)) return { text: "↓", tone: "debuff" };
  if (/(bless|haste|shield|inspired|invisible|adv|rage|regen|ward|heroism|guidance)/.test(low)) return { text: "↑", tone: "buff" };
  return { text: label.replace(/[^a-z0-9]/gi, "").slice(0, 2).toUpperCase() || "•", tone: "info" };
}

// FG's desktop combat mode strip: rich turn-order cards with faction square, name plate,
// animated circular portrait, active condition badges, initiative pill, health orb, round
// divider pillar, active-turn highlight, and a convenient Pass Turn arrow button at the end.
export function CombatList({ session, onOpenSheet }: { session: Session; onOpenSheet?: (id: string, name: string) => void }) {
  const size = useSyncExternalStore(diceStore.subscribe, diceStore.settings).combatList ?? 6;
  const view = session.combat;
  const gm = session.role === "dm";
  if (!view || view.entries.length === 0 || size <= 0) return null;
  const limit = size;
  const order = view.entries.filter((entry) => !entry.delayed);
  const at = view.active ? Math.max(0, order.findIndex((entry) => entry.id === view.active)) : 0;
  const coming = order.slice(at);
  const acted = order.slice(0, at);
  const shown: (CombatEntry | "end")[] = view.round > 0 && acted.length > 0 ? [...coming, "end" as const, ...acted].slice(0, limit + 1) : coming.slice(0, limit);
  if (shown[shown.length - 1] === "end") shown.pop();
  const activeEntry = view.entries.find((entry) => entry.id === view.active);
  const canPass = gm || Boolean(activeEntry?.mine && view.round > 0);

  const portraitId = (entry: CombatEntry) => {
    const record = entry.recordId ? session.records[entry.recordId] : null;
    if (!record) return "";
    const p = record.data?.portrait || record.data?.token || record.data?.picture;
    return typeof p === "string" ? p : "";
  };
  const fallbackArt = (entry: CombatEntry) => {
    const record = entry.recordId ? session.records[entry.recordId] : null;
    return record && (record.data?.portrait || record.data?.token || record.data?.picture) ? session.recordArtUrl(record.id) : "";
  };

  return (
    <ol className="combat-list combat-cards" aria-label="Turn order" data-combat-list={limit}>
      {shown.map((entry) => {
        if (entry === "end") {
          return (
            <li key="end" className="combat-list-end" title={`Round ${view.round + 1} begins`} data-combat-list-end>
              <span>{view.round + 1}</span>
            </li>
          );
        }
        const isActive = entry.id === view.active && view.round > 0;
        const orb = healthOrbColor(entry);
        const activeEffects = (entry.effects ?? []).filter((ef) => !ef.inactive && !ef.skip);
        const artId = portraitId(entry);
        const artUrl = !artId ? fallbackArt(entry) : "";
        const tip = [
          `${entry.name}${isActive ? " (Acting now)" : ""}`,
          `Initiative: ${entry.initresult ?? 0}`,
          entry.health?.status ? `Status: ${entry.health.status}` : "",
          activeEffects.length ? `Effects: ${activeEffects.map((e) => e.label).join(", ")}` : "",
        ]
          .filter(Boolean)
          .join("\n");
        const canSheet = Boolean(entry.recordId && (gm || entry.mine));
        return (
          <li key={entry.id} className={["combat-list-entry", entry.faction, isActive ? "on" : ""].filter(Boolean).join(" ")} data-combat-list-entry={entry.name}>
            <button
              type="button"
              title={tip}
              onClick={() => {
                if (entry.tokenId) window.dispatchEvent(new CustomEvent("kraken:focus-token", { detail: entry.tokenId }));
                else if (canSheet && entry.recordId && onOpenSheet) onOpenSheet(entry.recordId, entry.name);
              }}
              onDoubleClick={() => {
                if (canSheet && entry.recordId && onOpenSheet) onOpenSheet(entry.recordId, entry.name);
              }}
            >
              <span className="cl-head">
                <i className={`cl-faction ${entry.faction || "neutral"}`} aria-hidden="true" />
                <span className="cl-name">{entry.name}</span>
              </span>
              <span className="cl-face">
                <span className="combat-list-initials" aria-hidden="true">
                  {entry.name
                    .split(/\s+/)
                    .map((word) => word[0])
                    .join("")
                    .slice(0, 2)
                    .toUpperCase()}
                </span>
                {artId ? <Picture session={session} id={artId} alt="" /> : artUrl ? <img src={artUrl} alt="" onError={(event) => (event.currentTarget.style.display = "none")} /> : null}
                {isActive ? <i className="chip-turn-ring" aria-hidden="true" /> : null}
              </span>
              {activeEffects.length > 0 ? (
                <span className="cl-effects" aria-hidden="true">
                  {activeEffects.slice(0, 3).map((ef) => {
                    const badge = effectBadge(ef.label);
                    return (
                      <i key={ef.id} className={`cl-ef ${badge.tone}`} title={ef.label}>
                        {badge.text}
                      </i>
                    );
                  })}
                </span>
              ) : null}
              <span className="cl-init" title={`Initiative ${entry.initresult ?? 0}`}>
                {entry.initresult ?? 0}
              </span>
              {orb ? <i className="cl-health-orb" style={{ background: orb }} title={entry.health?.status || "Health"} aria-hidden="true" /> : null}
            </button>
          </li>
        );
      })}
      {canPass ? (
        <li className="combat-pass-item">
          <button
            type="button"
            className="top-pass-turn combat-pass-btn"
            data-action="combat-pass-turn"
            title={view.round > 0 ? (gm ? "Next turn" : "Pass turn (End my turn)") : "Start combat"}
            aria-label={view.round > 0 ? (gm ? "Next turn" : "Pass turn") : "Start combat"}
            onClick={() => session.ct("next")}
          >
            <Icon name="next" size={18} />
          </button>
        </li>
      ) : null}
    </ol>
  );
}
