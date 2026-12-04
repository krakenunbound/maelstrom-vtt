// The GM's own token and portrait folders in Documents/Kraken VTT (Tokens, Tokens/Party, Portraits): made with their
// guides, and their pictures in the art pickers as My tokens · Party and My portraits.
import { createRequire } from "node:module";
import { mkdtempSync, writeFileSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

const require = createRequire(import.meta.url);
function assert(condition, message) {
  if (!condition) throw new Error(message);
}
const home = mkdtempSync(path.join(tmpdir(), "kraken-home-"));
process.env.KRAKEN_HOME = home;
const kfolders = require("../electron/kfolders.cjs");
kfolders.ready();
const tokens = kfolders.folderOf("tokens");
const portraits = kfolders.folderOf("portraits");
assert(existsSync(path.join(tokens, "README.md")) && existsSync(path.join(tokens, "Party", "README.md")) && existsSync(path.join(portraits, "README.md")), "Tokens, Tokens/Party and Portraits with their guides");
const png = Buffer.from("89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000d4944415478da63f8ffff3f0005fe02fea7d6a6b20000000049454e44ae426082", "hex");
writeFileSync(path.join(tokens, "Party", "Red Banner.png"), png);
writeFileSync(path.join(portraits, "Mira Holt.png"), png);
const { createArtLibrary } = require("../electron/artLibrary.cjs");
const library = createArtLibrary({ base: home, roots: [{ dir: tokens, kind: "token", group: "My tokens", prefix: "mine/tokens/" }, { dir: portraits, kind: "portrait", group: "My portraits", prefix: "mine/portraits/" }] });
const all = [...library.list("token"), ...library.list("portrait")];
assert(all.some((item) => item.id === "mine/tokens/Party/Red Banner.png" && item.group === "My tokens · Party"), `the banner in My tokens · Party: ${JSON.stringify(all)}`);
assert(all.some((item) => item.id === "mine/portraits/Mira Holt.png" && item.group === "My portraits"), "the portrait in My portraits");
assert(!all.some((item) => /README/i.test(item.id)), "the guides are not pictures");
// A token of the GM's named for a creature wins over Maelstrom's creature art of the same name, for every seed.
const shipped = mkdtempSync(path.join(tmpdir(), "kraken-creatures-"));
writeFileSync(path.join(shipped, "Goblin_Token.png"), png);
writeFileSync(path.join(tokens, "Goblin.png"), png);
const both = createArtLibrary({ base: home, roots: [{ dir: tokens, kind: "token", group: "My tokens", prefix: "mine/tokens/" }, { dir: shipped, kind: "token", group: "Creatures", prefix: "creatures/tokens/" }] });
const picks = Array.from({ length: 12 }, (_, seed) => both.creature("Goblin", `seed${seed}`, "token"));
assert(picks.every((id) => id === "mine/tokens/Goblin.png"), `the GM's Goblin token wins every time: ${JSON.stringify(picks)}`);
console.log("ok my art folders: Tokens (and Party) and Portraits made with guides; their pictures in the pickers; the GM's own creature token wins over Maelstrom's");
