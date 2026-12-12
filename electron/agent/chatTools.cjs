const { out, needTable, string, object } = require("./toolSupport.cjs");

const TOOLS = [
  {
    name: "kraken_roll",
    description: "Roll dice in front of the table (the result goes to chat), or for the GM's eyes only (secret, as the GM's dice tower). Formulas: 1d20+3, 3d6, 4d6dl1 (drop lowest), 2d20kh1 (keep highest), d%.",
    inputSchema: object({ formula: string("Dice formula"), label: string("What the roll is for"), as: string("Name shown in chat, default Agent"), secret: { type: "boolean", description: "Only the GM sees it" } }, ["formula"]),
    run: (args, ctx) => out(needTable(ctx).roll(args.formula, args.label, args.as || "Agent", args.secret === true)),
  },
  {
    name: "kraken_dice_force",
    description: "Fix the next die results, in order (for tests and parity runs). Each value is used for the next die rolled, whatever its size.",
    inputSchema: object({ values: { type: "array", items: { type: "integer" } } }, ["values"]),
    run: (args, ctx) => out({ queued: needTable(ctx).dice.force(args.values) }),
  },
  {
    name: "kraken_dice_clear",
    description: "Drop any fixed die results still queued.",
    inputSchema: object({}),
    run(_args, ctx) {
      needTable(ctx).dice.clearForced();
      return out({ queued: 0 });
    },
  },
  {
    name: "kraken_chat_send",
    description:
      "Post a chat message to the table, as FG's chat commands do (lang: in a language, FG's chat language menu): kind say (default), emote (/emote: \"Agent nods\"), action (/action), ooc (/ooc), story (/story: the GM's narration, no name) or mood (/mood, with mood); to: whisper it to these players only (the GM sees every whisper, as FG's); as: the name shown (/id: an NPC speaking; a character's or NPC's name puts its portrait on the line). link: a link on the line, as anything dropped into the chat's entry (a record, a sheet, a note, a book page, a picture; each player may open it only if they may see it); share with a record link: FG's Share, the record's text posted as the players know it (an unidentified item as unidentified).",
    inputSchema: object(
      {
        text: string("Message"),
        as: string("Name shown, default Agent"),
        kind: { type: "string", enum: ["say", "emote", "action", "ooc", "story", "mood"] },
        mood: string("For kind mood: angry, laughing..."),
        to: { type: "array", items: { type: "string" }, description: "Player names to whisper to" },
        link: { type: "object", description: "A link on the line: { kind: record|sheet|note, record: id, label } | { kind: book, book, page, label } | { kind: picture, book, file, label }" },
        share: { type: "boolean", description: "With a record link: post the record's text (FG's Share)" },
        lang: string("Spoken in this language (FG's chat language): players whose characters know it read the words, the others hear only its sounds; the GM sees who understood"),
      },
      ["text"],
    ),
    run: (args, ctx) =>
      args.link
        ? out(
            needTable(ctx).sayLink(args.text, args.link, {
              from: args.as || "Agent",
              share: args.share === true,
              // A whisper with a link stays a whisper (and its kind, mood and language stay too).
              extra: {
                ...(args.kind && args.kind !== "say" ? { kind: args.kind } : {}),
                ...(args.kind === "mood" && args.mood ? { mood: String(args.mood).slice(0, 24) } : {}),
                ...(Array.isArray(args.to) && args.to.length ? { to: args.to.map((name) => String(name).slice(0, 24)).slice(0, 12) } : {}),
                ...(args.lang ? { lang: String(args.lang).slice(0, 40) } : {}),
              },
            }),
          )
        : out(
        needTable(ctx).say(args.text, args.as || "Agent", false, {
          ...(args.kind && args.kind !== "say" ? { kind: args.kind } : {}),
          ...(args.kind === "mood" && args.mood ? { mood: String(args.mood).slice(0, 24) } : {}),
          ...(Array.isArray(args.to) && args.to.length ? { to: args.to.map((name) => String(name).slice(0, 24)).slice(0, 12) } : {}),
          ...(args.lang ? { lang: String(args.lang).slice(0, 40) } : {}),
        }),
      ),
  },
];

module.exports = { TOOLS };
