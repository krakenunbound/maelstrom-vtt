// The token ring's Whisper and Act on it (src/table/tokenRing.ts, TokenHud.tsx), the engine's in every game:
//  - Whisper: another player's token whispers that player, a creature of the GM's the GM, one's own none; the GM
//    whispers a player's token's owner;
//  - Act on it: a player's, on a token not theirs: their character with a token on the map acts (else the first they
//    own); none for the GM, on their own token, or with no character;
//  - the sheet opens at the combat tab of every game whose sheet has one, the first tab otherwise (sheetTab.ts read
//    by SheetRenderer for any game); no game is named in the ring's code.
import { readFileSync } from "node:fs";
import { ACT_TAB, actorFor, whisperTargetOf } from "../src/table/tokenRing.ts";

function assert(ok, message) {
  if (!ok) throw new Error(message);
}
const done = [];

const annTok = { id: "t-ann", owner: "Ann", mine: false, recordId: "c-ann" };
const goblin = { id: "t-gob", owner: "", mine: false, recordId: "n-gob" };
const mineTok = { id: "t-me", owner: "Bo", mine: true, recordId: "c-bo" };
assert(whisperTargetOf(annTok, false) === "Ann" && whisperTargetOf(goblin, false) === "GM" && whisperTargetOf(mineTok, false) === null, "a player whispers the token's player, the GM for a creature, none on their own");
assert(whisperTargetOf(annTok, true) === "Ann" && whisperTargetOf(goblin, true) === null, "the GM whispers a player's token's owner, none on the GM's own");
done.push("whisper: its player, else the GM; none on one's own");

const records = [
  { id: "c-bo2", type: "character", owner: "Bo", name: "Bo's other" },
  { id: "c-bo", type: "character", owner: "Bo", name: "Pip" },
  { id: "c-ann", type: "character", owner: "Ann", name: "Mira" },
  { id: "n-gob", type: "npc", owner: "", name: "Goblin" },
];
const tokens = [annTok, goblin, mineTok];
assert(actorFor(goblin, false, "Bo", tokens, records)?.id === "c-bo", "the character with a token on the map acts");
assert(actorFor(goblin, false, "Bo", [annTok, goblin], records)?.id === "c-bo2", "with none on the map, the first they own");
assert(actorFor(goblin, true, "", tokens, records) === null && actorFor(mineTok, false, "Bo", tokens, records) === null && actorFor(goblin, false, "Cy", tokens, records) === null, "none for the GM, on one's own token, or with no character");
done.push("act on it: the player's character on the map targets it");

// Every game: the sheet opens at its combat tab where it has one; any game's sheet takes the request.
const { MANIFESTS } = await import("../shared/rulesets/registry.mjs");
const withCombat = Object.values(MANIFESTS).filter((m) => (m.sheet?.tabs ?? []).some((tab) => tab.id === ACT_TAB)).map((m) => m.id);
assert(ACT_TAB === "combat" && withCombat.length >= 6, `the games whose sheets have a combat tab: ${withCombat}`);
const renderer = readFileSync(new URL("../src/core/sheet/SheetRenderer.tsx", import.meta.url), "utf8");
assert(/takeSheetTab\(record\.id\)/.test(renderer) && /SHEET_TAB_EVENT/.test(renderer) && /spec\.tabs\.some\(\(item\) => item\.id === asked\)/.test(renderer), "the core sheet (every game's) turns to a tab asked for, if it has it");
const ring = readFileSync(new URL("../src/table/tokenRing.ts", import.meta.url), "utf8") + readFileSync(new URL("../src/table/TokenHud.tsx", import.meta.url), "utf8");
assert(!/5E|3\.5E|2E|Castles|Cairn|Fate|Forged|Ironsworn|Traveller|Basic Fantasy|dnd5e|ruleset/i.test(ring.replace(/\/\/.*$/gm, "")), "the ring's code names no game");
done.push(`the sheet opens at its combat tab (${withCombat.join(", ")}), else its first; no game named`);

console.log(`ok token ring: ${done.join("; ")}`);
