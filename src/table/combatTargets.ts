import type { Session } from "../session/useSession";
import { rangesOf } from "../../shared/map/ranges.mjs";
import { foeTargetColor, sideColor } from "../ui/accessibility";

// Who aims at each token, as their colours (each targeter's token ring: a player's
// chosen colour, an NPC's side): the GM is sent every creature's targets, a player
// their own creatures' (combat.cjs viewFor), so the GM sees all the aiming at once.
// The colour of a target that is an enemy: its reticle and the lines aimed at it.
const FOE_TARGET = "#ff5a4d";

function indexCombatTargets(session: Session) {
  const { entries } = session.combat;
  const entryById = new Map<string, (typeof entries)[number]>();
  for (const entry of entries) entryById.set(entry.id, entry);
  const tokenById = new Map<string, (typeof session.map.tokens)[number]>();
  const tokenByRecordId = new Map<string, (typeof session.map.tokens)[number]>();
  for (const token of session.map.tokens) {
    tokenById.set(token.id, token);
    if (token.recordId && !tokenByRecordId.has(token.recordId)) tokenByRecordId.set(token.recordId, token);
  }
  const tokenOf = (entry: (typeof entries)[number]) => (entry.tokenId ? tokenById.get(entry.tokenId) : undefined) ?? (entry.recordId ? tokenByRecordId.get(entry.recordId) : undefined);
  return { entries, entryById, tokenByRecordId, tokenOf };
}

export function targetersOf(session: Session): Record<string, string[]> {
  const { entries, entryById, tokenOf } = indexCombatTargets(session);
  const out: Record<string, string[]> = {};
  for (const source of entries) {
    if (!source.targets?.length) continue;
    const sourceToken = tokenOf(source);
    const color = sideColor(sourceToken?.color, Boolean(sourceToken?.owner)) || foeTargetColor(FOE_TARGET);
    for (const id of source.targets) {
      const target = entryById.get(id);
      const token = target ? tokenOf(target) : null;
      if (!token) continue;
      // An enemy is marked red, whoever aims at it; an ally (a Bless) in the caster's colour.
      const list = out[token.id] ?? (out[token.id] = []);
      list.push(target?.faction === "foe" ? foeTargetColor(FOE_TARGET) : color);
    }
  }
  return out;
}

// Each creature's line to each of its targets (a range line), in its token's colour (the player's own).
export function targetLinksOf(session: Session): { from: string; to: string; color: string; ranges: { normal: number; long: number } | null }[] {
  const { entries, entryById, tokenOf } = indexCombatTargets(session);
  const out: { from: string; to: string; color: string; ranges: { normal: number; long: number } | null }[] = [];
  // In a fight only the creature whose turn it is shows its lines (everyone's at once is a tangle); between turns, all.
  const active = session.combat.active;
  const activeEntry = active ? entryById.get(active) : undefined;
  const sources = activeEntry ? [activeEntry] : entries;
  for (const source of sources) {
    const from = source.targets?.length ? tokenOf(source) : null;
    if (!from) continue;
    // Its weapons' and spells' reach, from its record when this seat may see it (a player's own, the GM's all).
    const record = source.recordId ? session.records[source.recordId] : undefined;
    const ranges = record ? rangesOf(record.data) : null;
    const ownColor = sideColor(from.color, Boolean(from.owner)) || foeTargetColor(FOE_TARGET);
    for (const id of source.targets) {
      const target = entryById.get(id);
      const token = target ? tokenOf(target) : null;
      if (token && token.id !== from.id) out.push({ from: from.id, to: token.id, color: target?.faction === "foe" ? foeTargetColor(FOE_TARGET) : ownColor, ranges });
    }
  }
  return out;
}

// The tokens this seat's creatures have targeted: a player's own characters,
// or for the GM the creature whose turn it is.
export function targetedTokens(session: Session): string[] {
  const { entries, tokenByRecordId } = indexCombatTargets(session);
  const { active } = session.combat;
  const ids = new Set<string>();
  for (const entry of entries) {
    if (session.role === "dm" ? entry.id === active : entry.mine) {
      for (const id of entry.targets) ids.add(id);
    }
  }
  const out: string[] = [];
  for (const entry of entries) {
    if (!ids.has(entry.id)) continue;
    const tokenId = entry.tokenId ?? (entry.recordId ? tokenByRecordId.get(entry.recordId)?.id : undefined) ?? "";
    if (tokenId) out.push(tokenId);
  }
  return out;
}
