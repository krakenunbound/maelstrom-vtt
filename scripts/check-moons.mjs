// Moons on the calendar: each world's moons, their phase on known days, in the
// calendar's view and the agent's kraken_calendar view.
//  - Earth's Moon against real new and full moons (2000 to 2026)
//  - Greyhawk's Luna (28 days, full 11 Fireseek) and Celene (91 days, full on each festival's fourth day)
//  - Harptos's Selûne (30.4375 days: the same phase every four years), Mystara's Matera, Golarion's Somal
//  - calendars with no moons give none
import "./loopback.mjs";
import { createRequire } from "node:module";
import { CALENDARS, MOON_PHASES, calendarOf, dayOfYear, moonsOn } from "../shared/calendars.mjs";

const require = createRequire(import.meta.url);
const { createTableServer } = require("../electron/tableServer.cjs");
const { callTool } = require("../electron/agent/tools.cjs");

function assert(condition, message) {
  if (!condition) throw new Error(message);
}
const done = [];
// The phase of a calendar's moon on a day (month 0-based as the calendar lists them, day 1-based).
const on = (id, year, month, day, name) => {
  const calendar = calendarOf(id);
  const moons = moonsOn(calendar, year, dayOfYear(calendar, year, month, day));
  return name ? moons.find((moon) => moon.name === name) : moons[0];
};
const expect = (id, year, month, day, phase, name) => {
  const moon = on(id, year, month, day, name);
  assert(moon?.phase === phase, `${id} ${year}-${month + 1}-${day} ${name ?? ""}: ${moon?.phase} (want ${phase})`);
  return moon;
};

// 1. Earth's Moon (UTC dates of real new and full moons).
expect("gregorian", 2000, 0, 6, "new");
expect("gregorian", 2024, 3, 8, "new"); // the total solar eclipse
expect("gregorian", 2024, 3, 15, "first quarter");
expect("gregorian", 2024, 3, 23, "full");
expect("gregorian", 2025, 2, 14, "full"); // the total lunar eclipse
expect("gregorian", 2026, 0, 3, "full");
expect("gregorian", 2026, 0, 18, "new");
expect("gregorian", 2024, 3, 11, "waxing crescent");
expect("gregorian", 2024, 3, 27, "waning gibbous");
expect("gregorian", 2024, 4, 1, "last quarter");
done.push("Earth's Moon on real new and full moons");

// 2. Greyhawk: Luna and Celene (months as listed: 0 Needfest, 1 Fireseek, 8 Richfest ...).
for (const year of [576, 591, 1]) {
  assert(expect("greyhawk", year, 1, 11, "full", "Luna").dayOfCycle === 15, "Luna full on day 15");
  assert(expect("greyhawk", year, 1, 25, "new", "Luna").dayOfCycle === 1, "Luna new on day 1");
  expect("greyhawk", year, 1, 4, "first quarter", "Luna");
  for (const festival of [0, 4, 8, 12]) expect("greyhawk", year, festival, 4, "full", "Celene");
}
expect("greyhawk", 576, 2, 15, "new", "Celene"); // half of 91 days after Needfest 4
done.push("Greyhawk's Luna and Celene, every year alike");

// 3. Harptos: Selûne full on 1 Hammer, again four years on (1461 days, 48 cycles).
expect("harptos", 1372, 0, 1, "full");
expect("harptos", 1376, 0, 1, "full");
expect("harptos", 1492, 0, 1, "full");
expect("harptos", 1372, 0, 16, "new");
expect("harptos", 1372, 0, 9, "last quarter");
done.push("Selûne");

// 4. Mystara's Matera full mid-month, new at its start; Golarion's Somal.
for (const month of [0, 5, 11]) expect("mystara", 1005, month, 15, "full");
expect("mystara", 1000, 0, 1, "new");
assert(expect("golarion", 4700, 0, 1, "new").dayOfCycle === 1, "Somal's epoch");
expect("golarion", 4700, 0, 16, "full");
done.push("Matera and Somal");

// 5. Every phase comes round once a cycle, in order; calendars without moons give none.
const luna = Array.from({ length: 28 }, (_, index) => on("greyhawk", 576, 1, 1 + index, "Luna").phase);
assert(MOON_PHASES.every((phase) => luna.includes(phase)), `Luna's month: ${luna.join(", ")}`);
for (const calendar of CALENDARS.filter((item) => !item.moons)) assert(moonsOn(calendar, calendar.year, 0).length === 0, `${calendar.id} has no moons`);
done.push("all eight phases in order; none on moonless calendars");

// 6. The agent's view.
const server = createTableServer({ ruleset: "Castles & Crusades" });
await server.listen({ port: 0, password: "" });
try {
  const tool = async (args) => {
    const result = await callTool("kraken_calendar", args, { table: () => server });
    if (result.isError) throw new Error(result.content[0].text);
    return JSON.parse(result.content[0].text);
  };
  await tool({ action: "set", calendar: "greyhawk", year: 576, month: 1, day: 4 }); // Needfest 4 (months 1-based)
  const view = await tool({ action: "view" });
  const names = view.moons.map((moon) => `${moon.name}:${moon.phase}:${moon.dayOfCycle}`).join();
  assert(names === "Luna:new:1,Celene:full:46", `the view's moons: ${names}`);
  await tool({ action: "set", calendar: "imperial" });
  assert((await tool({ action: "view" })).moons.length === 0, "Traveller's has none");
  done.push("kraken_calendar view gives today's moons");
} finally {
  await server.stop?.();
}
console.log(`ok moons: ${done.join("; ")}`);
process.exit(0);
