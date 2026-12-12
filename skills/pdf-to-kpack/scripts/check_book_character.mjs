// Diagnostic only. Exercise ordinary blank creation in a separate process, using
// the definition in the archive and an in-memory record sink. No profile or saves.
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { strFromU8, unzipSync } from "fflate";

const require = createRequire(import.meta.url);
const { registerPackGame } = require("../../../shared/packgame/register.mjs");
const { createBlank } = require("../../../electron/characters.cjs");
const bytes = readFileSync(process.argv[2]);
const files = unzipSync(bytes, { filter: (file) => file.name === "game.json" });
const result = { sha256: createHash("sha256").update(bytes).digest("hex"), tests: [] };
if (files["game.json"]) {
  const game = JSON.parse(strFromU8(files["game.json"]));
  const manifest = registerPackGame(game);
  const table = {
    ruleset: () => game.name,
    records: { blankCharacterName: () => "Blank", create: (record) => record },
  };
  for (const role of ["dm", "player"]) {
    const test = { role, expected: manifest.id, enabled: !!manifest.blank };
    try {
      const record = createBlank(table, "Blank", { role, name: "Test" });
      test.actual = record.data.ruleset ?? null;
      test.fields = Object.keys(record.data);
      test.pass = test.enabled && test.actual === manifest.id;
    } catch (error) {
      test.pass = false;
      test.error = error.message;
    }
    result.tests.push(test);
  }
}
console.log(JSON.stringify(result));
