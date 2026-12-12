const { out, needTable, string, number, object } = require("./toolSupport.cjs");

const TOOLS = [
  {
    name: "kraken_vote",
    description: "FG's /vote: ask the table a yes-or-no question (everyone answers in chat and sees the count), or with no question, read the votes so far.",
    inputSchema: object({ question: string("The question") }),
    run(args, ctx) {
      const agent = needTable(ctx);
      if (args.question) return out({ vote: agent.vote(args.question) });
      return out({ votes: agent.votes() });
    },
  },
  {
    name: "kraken_save",
    description: "FG's /save: save the campaign now.",
    inputSchema: object({}),
    run(_args, ctx) {
      if (needTable(ctx).save() === false) throw new Error("The campaign could not be saved to the disk.");
      return out({ saved: true });
    },
  },
  {
    name: "kraken_chat_log",
    description:
      "Recent chat, including roll results (the table's record, also lines the GM has cleared). clear: true clears the GM's chat window, as /clear; it stays cleared when the GM comes back. The Session Log window: action sessions (every sitting of the campaign: id, started, ended, lines; the current one first), session (id, or current: its lines), export (id, format md or html: the session's chat as a Markdown or HTML document, its text and a file name, as the window's Export), archive (the sitting so far into the log; it is archived by itself when the table closes).",
    inputSchema: object({ count: number("How many lines, default 20"), clear: { type: "boolean", description: "Clear the GM's chat window (/clear)" }, action: { type: "string", enum: ["recent", "sessions", "session", "export", "archive"] }, id: string("A session's id (current: this sitting)"), format: { type: "string", enum: ["md", "html"] } }),
    run: (args, ctx) => out(args.clear ? needTable(ctx).clearChat() : args.action && args.action !== "recent" ? needTable(ctx).sessionLog(args) : needTable(ctx).chatLog(args.count)),
  },
  {
    name: "kraken_players",
    description:
      "Who is connected: id, name, role (dm or player), and afk (away: /afk), idle (no input for a while), hand (a raised hand), lost (the connection dropped; the seat waits for a reconnect). The Players window's controls: action ring (Ring bell: a chime and a flash on that player's screen), afk (mark them away or back: afk true/false), lower (lower their raised hand), bans (the Ban list), unban, view-as (the GM's map as that player sees it; name \"\" ends it).",
    inputSchema: object({
      action: { type: "string", enum: ["list", "ring", "afk", "lower", "bans", "unban", "view-as"] },
      name: string("The player's name"),
      afk: { type: "boolean", description: "With action afk: away (true) or back (false)" },
    }),
    run(args, ctx) {
      const table = needTable(ctx);
      const action = args.action ?? "list";
      const named = () => {
        if (!args.name) throw new Error("Which player? Give name.");
        return args.name;
      };
      if (action === "ring") {
        const rung = table.ring(named(), "GM");
        if (!rung) throw new Error(`Nobody called ${args.name} is at the table.`);
        return out({ rang: rung });
      }
      if (action === "afk" || action === "lower") {
        const seat = table.presence(named(), action === "afk" ? { afk: args.afk !== false } : { hand: false });
        if (!seat) throw new Error(`Nobody called ${args.name} is at the table.`);
        return out({ player: seat });
      }
      if (action === "bans") return out({ bans: table.bans() });
      if (action === "unban") {
        const freed = table.unban(named());
        if (!freed) throw new Error(`${args.name} is not banned.`);
        return out({ unbanned: freed, bans: table.bans() });
      }
      if (action === "view-as") return out(table.viewAs(args.name ?? ""));
      return out({ players: table.players() });
    },
  },
];

module.exports = { TOOLS };
