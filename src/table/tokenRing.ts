// The token ring's Whisper and Act on it, worked out the engine's way (no game named): plain code a Node check runs.

type RingToken = { id: string; owner: string; mine: boolean; recordId: string | null };
type RingRecord = { id: string; type: string; owner: string; name: string };

// Who a whisper from the ring goes to: a player's token speaks for its player, a creature of the GM's for the GM.
// None on a player's own token, nor for the GM on one the GM holds.
export function whisperTargetOf(token: RingToken, gm: boolean): string | null {
  if (gm) return token.owner || null;
  return token.mine ? null : token.owner || "GM";
}

// Who acts from the ring (a player's, on a token not theirs): their character with a token on this map, else the
// first they own; none for the GM, on one's own token, or with no character.
export function actorFor(token: RingToken, gm: boolean, me: string, tokens: RingToken[], records: RingRecord[]): RingRecord | null {
  if (gm || token.mine || !me) return null;
  const onMap = new Set(tokens.filter((item) => item.mine && item.recordId).map((item) => item.recordId));
  const own = records.filter((record) => record.type === "character" && record.owner === me);
  return own.find((record) => onMap.has(record.id)) ?? own[0] ?? null;
}

// The sheet tab Act on it opens: the game's combat tab where its sheet has one (every game's attacks and spells roll
// against the targets from their sheet); else the sheet stays on its first tab.
export const ACT_TAB = "combat";
