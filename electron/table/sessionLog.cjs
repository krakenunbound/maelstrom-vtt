const { text } = require("./values.cjs");

function createSessionLog({ chat, sessions, thisSession, sessionStore, onChange = null }) {
  // The Session Log: the campaign's sittings, each one's chat (the GM's whole view), and an export of it.
  function linesOf(session) {
    const index = sessions.indexOf(session);
    const end = session.ended ?? sessions[index + 1]?.started ?? Infinity;
    // What the GM saw: a player's self roll is theirs alone, never in the GM's log.
    const live = chat.filter((line) => (line.at ?? 0) >= session.started && (line.at ?? 0) <= end && (!line.self || line.gm));
    if (session === thisSession) return live;
    const kept = sessionStore.read(session.id);
    return Array.isArray(kept) && kept.length >= live.length ? kept : live;
  }
  function archiveSession() {
    thisSession.ended = Date.now();
    const lines = linesOf(thisSession);
    if (lines.length) {
      sessionStore.save(thisSession.id, lines);
      thisSession.archived = true;
    }
    onChange?.("table");
  }
  function sessionLog(args = {}) {
    const action = String(args.action ?? "sessions");
    const find = (id) => (id && id !== "current" ? sessions.find((item) => item.id === String(id)) : thisSession);
    if (action === "sessions") return sessions.map((item) => ({ ...item, current: item === thisSession, lines: linesOf(item).length })).reverse();
    const session = find(args.id);
    if (!session) throw new Error("No such session in the log.");
    const lines = linesOf(session);
    if (action === "session") return { ...session, current: session === thisSession, lines };
    if (action === "export") {
      const { chatToHtml, chatToMarkdown } = require("../../shared/text/chatExport.mjs");
      const title = `${args.title ? `${text(args.title, "").slice(0, 80)}: ` : ""}session of ${new Date(session.started).toISOString().slice(0, 10)}`;
      const format = args.format === "html" ? "html" : "md";
      return { format, title, file: `${title.replace(/[^\w -]+/g, "").replace(/\s+/g, "-")}.${format === "html" ? "html" : "md"}`, text: format === "html" ? chatToHtml(lines, title) : chatToMarkdown(lines, title) };
    }
    if (action === "archive") {
      archiveSession();
      delete thisSession.ended;
      return { ...thisSession };
    }
    throw new Error("sessions, session, export or archive?");
  }

  return { archiveSession, sessionLog };
}

module.exports = { createSessionLog };
