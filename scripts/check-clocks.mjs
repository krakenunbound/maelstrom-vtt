// Progress clocks' links (electron/clocks.cjs): a racing or linked clock named by a long name finds it;
// a clock may not wait on or race itself, nor two clocks wait on each other; a rival set later races both ways.
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { createClocks } = require("../electron/clocks.cjs");

function assert(condition, message) {
  if (!condition) throw new Error(message);
}
const refused = (fn) => {
  try {
    fn();
    return "";
  } catch (error) {
    return String(error.message);
  }
};
const GM = { role: "dm", name: "GM" };
const clocks = createClocks({ saved: {} });

const long = clocks.add({ name: "The Duke's Guards Close In On The Hideout", segments: 6 }, GM);
const after = clocks.add({ name: "Escape", segments: 4, after: long.name }, GM);
assert(after.after === long.id && after.locked && after.kind === "linked", `linked by a long name: ${JSON.stringify(after)}`);
const race = clocks.add({ name: "Outrun", segments: 4, rival: long.name }, GM);
assert(race.rival === long.id && clocks.find(long.id).rival === race.id, "a rival by a long name races both ways");

assert(/itself/.test(refused(() => clocks.update(after.id, { after: after.id }, GM))), "a clock may not wait on itself");
assert(/itself/.test(refused(() => clocks.update(race.id, { rival: race.name }, GM))), "nor race itself");
assert(/wait/.test(refused(() => clocks.update(long.id, { after: after.id }, GM))), "two clocks may not wait on each other");
assert(clocks.find(long.id).after === "", "the refused change is not made");

const plain = clocks.add({ name: "Ritual", segments: 8 }, GM);
const changed = clocks.update(plain.id, { rival: "Escape" }, GM);
assert(changed.rival === after.id && clocks.find(after.id).rival === plain.id && changed.kind === "racing", `a rival set later races both ways: ${JSON.stringify(changed)}`);
assert(clocks.update(plain.id, { note: "chanting" }, GM).rival === after.id, "a change of something else keeps the link");

console.log("CLOCKS_OK links by name, no self or loop, racing both ways");
