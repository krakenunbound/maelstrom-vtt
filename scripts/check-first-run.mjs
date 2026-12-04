// The GM's Getting started checklist and tour (src/ui/firstRun.ts, src/ui/GettingStarted.tsx):
//  - the steps tick from the table's real state and stay ticked (a fight that ends does not untick it)
//  - the card shows until all is done or it is closed; "Show the checklist again" shows it until closed again
//  - kept per GM per campaign: electron/prefs.cjs keeps firstRun (nonsense dropped), diceStore sends and adopts it
//  - kraken_getting_started asks the GM's screen (ctx.ui) for each action
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { checklist, factsOf, keep, STEP_IDS, STEPS, TOUR } from "../src/ui/firstRun.ts";

const require = createRequire(import.meta.url);
const { cleanPrefs } = require("../electron/prefs.cjs");
const { callTool } = require("../electron/agent/tools.cjs");

function assert(condition, message) {
  if (!condition) throw new Error(message);
}
const done = [];
const none = Object.fromEntries(STEP_IDS.map((id) => [id, false]));

// 1. Facts from the table.
const table = { hosting: true, activeBooks: 0, mapOpen: false, players: [{ role: "dm" }], records: [{ type: "npc" }], combatRound: 0, chat: [{ text: "hi" }] };
let facts = factsOf(table);
assert(facts.campaign && !facts.book && !facts.map && !facts.invite && !facts.character && !facts.fight && !facts.dice, `fresh table: ${JSON.stringify(facts)}`);
facts = factsOf({ ...table, activeBooks: 2, mapOpen: true, players: [{ role: "dm" }, { role: "player" }], records: [{ type: "character" }], combatRound: 1, chat: [{ roll: { total: 7 } }] });
assert(STEP_IDS.every((id) => facts[id]), `everything done: ${JSON.stringify(facts)}`);
done.push("each step read from the table (hosting, active book, map, a player, a character, round > 0, a roll)");

// 2. Done steps are kept, and stay done.
let state = checklist({ ...none, campaign: true, fight: true }, undefined);
assert(state.added.join() === "campaign,fight" && state.visible && !state.allDone, `first: ${JSON.stringify(state.added)}`);
let kept = keep(undefined, { done: state.added });
state = checklist({ ...none, campaign: true }, kept);
assert(state.steps.find((step) => step.id === "fight").done && state.added.length === 0, "the fight ended: still ticked, nothing new to keep");
kept = keep(kept, { tick: "invite" });
assert(checklist(none, kept).steps.find((step) => step.id === "invite").done, "invite ticked by hand");
assert(checklist(none, { done: ["bogus", "map"] }).done.join() === "map", "unknown kept ids ignored");
done.push("a step once done stays done; invite ticked by hand");

// 3. When the card shows.
const all = Object.fromEntries(STEP_IDS.map((id) => [id, true]));
assert(!checklist(all, kept).visible && checklist(all, kept).allDone, "all done: the card goes");
assert(!checklist(none, keep(kept, { hidden: true })).visible, "closed: hidden");
const again = keep(keep(kept, { hidden: true }), { hidden: false });
assert(checklist(all, again).visible, "shown again: shows even when all done");
assert(keep(again, { done: ["map"] }).hidden === false, "a new step keeps the shown-again choice");
done.push("shown until all done or closed; shown again until closed");

// 4. Kept in the GM's settings (prefs.cjs), nonsense dropped.
let prefs = cleanPrefs({ firstRun: { "camp-1": { done: ["campaign", "map", "map"], hidden: false } } }, {});
assert(JSON.stringify(prefs.firstRun) === JSON.stringify({ "camp-1": { done: ["campaign", "map"], hidden: false } }), `kept: ${JSON.stringify(prefs.firstRun)}`);
prefs = cleanPrefs({ firstRun: { "camp-2": { done: ["dice", "<b>", 7], hidden: "yes" } } }, prefs);
assert(prefs.firstRun["camp-1"] && prefs.firstRun["camp-2"].done.join() === "dice" && !("hidden" in prefs.firstRun["camp-2"]), `merged, junk dropped: ${JSON.stringify(prefs.firstRun)}`);
prefs = cleanPrefs({ firstRun: { "camp-1": null } }, prefs);
assert(!prefs.firstRun["camp-1"] && prefs.firstRun["camp-2"], "null takes a campaign's away");
assert(cleanPrefs({ volume: 0.5 }, prefs).firstRun["camp-2"], "kept through other changes");
assert(!("firstRun" in cleanPrefs({ firstRun: "all" }, {})), "a string is not a checklist");
const many = cleanPrefs({ firstRun: Object.fromEntries(Array.from({ length: 130 }, (_, n) => [`c${n}`, { done: [] }])) }, {});
assert(Object.keys(many.firstRun).length === 100 && many.firstRun.c129, "at most 100 campaigns");
// The table server's own store (its prefs message is prefs.set): kept for "@gm" through another change.
const { createPrefsStore } = require("../electron/prefs.cjs");
const kept2 = createPrefsStore(null, () => null);
kept2.set("@gm", { firstRun: { a1b2c3: keep(undefined, { done: ["campaign", "dice"] }) } });
kept2.set("@gm", { volume: 0.3 });
assert(kept2.get("@gm").firstRun?.a1b2c3?.done.join() === "campaign,dice", `the server's store keeps it: ${JSON.stringify(kept2.get("@gm"))}`);
for (const step of STEP_IDS) assert(/^[a-z]{1,20}$/.test(step), `step id ${step} is one prefs.cjs keeps`);
const store = readFileSync(new URL("../src/dice/diceStore.ts", import.meta.url), "utf8");
assert(/SERVER_KEYS = \[[^\]]*"firstRun"/.test(store), "diceStore sends firstRun to the GM's app");
assert(/firstRun: saved\.firstRun/.test(store), "diceStore adopts firstRun from the GM's app");
done.push("kept per campaign in the GM's settings (prefs.cjs whitelist, SERVER_KEYS, adopt)");

// 5. The steps and the tour.
assert(STEPS.every((step) => step.label && step.hint && step.button && (step.window || step.tour !== undefined)), "every step has a hint and a button");
assert(TOUR.length >= 5 && TOUR.length <= 7 && TOUR.every((stop) => stop.title && stop.text && stop.targets.length), `tour: ${TOUR.length} stops`);
assert(STEPS.filter((step) => step.tour !== undefined).every((step) => TOUR[step.tour]), "a step's tour stop exists");
done.push(`${STEPS.length} steps, ${TOUR.length} tour stops`);

// 6. The agent's tool.
const asked = [];
const ctx = { ui: async (command) => (asked.push(command), { ok: true }) };
const call = async (args) => {
  const result = await callTool("kraken_getting_started", args, ctx);
  if (result.isError) throw new Error(result.content[0].text);
};
await call({ action: "state" });
await call({ action: "dismiss" });
await call({ action: "open" });
await call({ action: "tick", step: "invite" });
await call({ action: "tour", stop: 3 });
await call({ action: "tour-close" });
assert(JSON.stringify(asked) === JSON.stringify([{ kind: "getting-started", action: "state" }, { kind: "getting-started", action: "dismiss" }, { kind: "getting-started", action: "open" }, { kind: "getting-started", action: "tick", step: "invite" }, { kind: "getting-started", action: "tour", stop: 2 }, { kind: "getting-started", action: "tour-close" }]), `asked: ${JSON.stringify(asked)}`);
const noScreen = await callTool("kraken_getting_started", { action: "state" }, {}).then(
  () => "",
  (error) => error.message,
);
assert(/GM's screen/.test(noScreen), "without the GM's screen: an error");
done.push("kraken_getting_started: state, open, dismiss, tick, tour, tour-close");

// A player's own Getting started: player steps only, apart from the GM's.
const { PLAYER_KEY, PLAYER_STEPS, PLAYER_STEP_IDS, PLAYER_TOUR, keepPlayer, playerChecklist, playerFactsOf } = await import("../src/ui/firstRun.ts");
assert(!PLAYER_STEP_IDS.some((id) => ["campaign", "book", "map", "invite", "fight"].includes(id)), `no GM step for a player: ${PLAYER_STEP_IDS}`);
assert(!PLAYER_STEPS.some((step) => ["campaign", "books:activation", "library", "players", "combat", "folders", "assets"].includes(step.window ?? "")), "no GM window behind a player's step");
assert(!PLAYER_TOUR.some((stop) => stop.targets.some((target) => /combat|effects|players|studio|assistant|folders|campaign/.test(target))), "the player's tour points at no GM tool");
assert(PLAYER_STEPS.every((step) => step.tour === undefined || (step.tour >= 0 && step.tour < PLAYER_TOUR.length)), "the steps' tour stops exist");
const mira = { me: "Ann", records: [{ id: "c1", type: "character", owner: "Ann" }, { id: "c2", type: "character", owner: "Bob" }, { id: "n1", type: "npc", owner: "" }], tokens: [{ mine: false }], chat: [{ from: "Bob", roll: { total: 9 } }, { from: "Bob", text: "hello" }, { from: "Ann", text: "/help", local: true }] };
let pf = playerFactsOf(mira);
assert(pf.character && !pf.token && !pf.roll && !pf.chat && !pf.look, `another player's rolls and words are not mine; a local line is not said: ${JSON.stringify(pf)}`);
pf = playerFactsOf({ ...mira, tokens: [{ mine: true }], chat: [{ from: "Mira Holt", recordId: "c1", roll: { total: 12 } }, { from: "Ann", text: "hi all" }], themeOverride: "gothic" });
assert(PLAYER_STEP_IDS.every((id) => pf[id]), `all done (a roll by my character, a line from me, my token, my theme): ${JSON.stringify(pf)}`);
assert(!playerFactsOf({ ...mira, me: "", records: [{ id: "c9", type: "character", owner: "" }] }).character, "an unowned character is not mine");
let ps = playerChecklist({ character: true }, undefined);
assert(ps.visible && ps.added.join() === "character" && ps.steps.length === PLAYER_STEPS.length, "a player's first step");
let pk = keepPlayer(undefined, { done: ps.added });
pk = keepPlayer(pk, { tick: "look", done: ["book"] });
assert(JSON.stringify(pk.done) === JSON.stringify(["character", "look"]), `kept, a GM step refused: ${JSON.stringify(pk)}`);
assert(playerChecklist({}, keepPlayer(pk, { hidden: true })).visible === false && playerChecklist({}, keepPlayer(pk, { hidden: false })).visible === true, "closed, and shown again");
const keptPlayer = cleanPrefs({ firstRun: { [PLAYER_KEY]: pk } }, {}).firstRun?.[PLAYER_KEY];
assert(JSON.stringify(keptPlayer?.done) === JSON.stringify(["character", "look"]), `the player's steps kept by the GM's app: ${JSON.stringify(keptPlayer)}`);
const desktop = readFileSync(new URL("../src/ui/Desktop.tsx", import.meta.url), "utf8");
assert(/gm \? <GettingStarted [^>]*\/> : <PlayerGettingStarted /.test(desktop), "the GM gets the GM's card, a player the player's");
done.push("a player's own: player steps only (character, token, roll, chat, look), only their own lines, kept under @player, its own tour");

console.log(`ok first run: ${done.join("; ")}`);
