// scripts/shot-sheets.mjs's command line: the mode and its places, and the flags.
//   --themes a,b   shoot once in each of these table themes (kraken_table_options theme), each shot's name ending in
//                  -theme-<id> ("maelstrom" for the default). light and dark name the pair skills/ruleset/SKILL.md
//                  section 8 checks (parchment and modern-light; maelstrom and dungeon); all is every theme.
//   --theme a      the same, one theme.
//   --dry          print what would be shot and stop (no window opens).
// Without --themes the table's own theme is used and the names are as before, so diff still matches older shots.

// The table themes (src/ui/themes.ts THEMES, the kraken_table_options theme enum); "" is Maelstrom.
export const THEME_IDS = ["", "parchment", "wizards-desk", "dungeon", "gothic", "ember", "abyss", "arcane", "iron", "modern-light"];
const GROUPS = { light: ["parchment", "modern-light"], dark: ["", "dungeon"], all: THEME_IDS };

/** A theme's name in a file name: its id, or maelstrom for the default. @param {string} id */
export const themeName = (id) => id || "maelstrom";

/** @param {string} list @returns {string[]} */
export function themesFrom(list) {
  const out = [];
  for (const word of String(list).split(",").map((item) => item.trim().toLowerCase()).filter(Boolean)) {
    const ids = GROUPS[word] ?? (word === "maelstrom" || word === "default" ? [""] : THEME_IDS.includes(word) ? [word] : null);
    if (!ids) throw new Error(`No theme "${word}": ${THEME_IDS.map(themeName).join(", ")}, or light, dark, all.`);
    for (const id of ids) if (!out.includes(id)) out.push(id);
  }
  if (!out.length) throw new Error("--themes needs at least one theme.");
  return out;
}

/** @param {string[]} argv the arguments after the script's name */
export function parseShotArgs(argv) {
  const words = [];
  let themes = null;
  let dry = false;
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    const flag = /^--(themes?|dry)(?:=(.*))?$/.exec(arg);
    if (!flag) {
      words.push(arg);
      continue;
    }
    if (flag[1] === "dry") dry = true;
    else {
      const value = flag[2] ?? argv[(index += 1)];
      if (value === undefined) throw new Error(`--${flag[1]} needs a theme list.`);
      themes = [...(themes ?? []), ...themesFrom(value)].filter((id, at, all) => all.indexOf(id) === at);
    }
  }
  const [mode, ...rest] = words;
  return { mode, rest, themes, dry };
}
