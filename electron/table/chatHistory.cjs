const { text, num } = require("./values.cjs");

// What a chat line is (FG's and Foundry's chat commands): said, an emote
// (/emote, /me), an action (/action), out of character (/ooc), the GM's story
// text (/story), a line with a mood (/mood); a whisper has `to`.
// The session's chat kept with the campaign (FG keeps the whole session); a joining seat gets the last JOIN_CHAT.
const MAX_CHAT = 2000;
const JOIN_CHAT = 300;
const CHAT_KINDS = new Set(["say", "emote", "action", "ooc", "story", "mood", "readaloud"]);

function savedChat(value) {
  if (!Array.isArray(value)) return [];
  return value
    .filter((line) => line && typeof line === "object" && typeof line.text === "string")
    .slice(-MAX_CHAT)
    .map((line) => ({
      ...(typeof line.msgId === "string" && line.msgId ? { msgId: line.msgId.slice(0, 48) } : {}),
      id: text(line.id, "").slice(0, 32),
      from: text(line.from, "Player").slice(0, 24),
      text: text(line.text, "").slice(0, line.kind === "readaloud" ? 6000 : 500),
      // Its sender's seat (a name, "@gm"): theirs again after a reload; a language and who understands it; a passage's title.
      ...(typeof line.sentBy === "string" ? { sentBy: line.sentBy.slice(0, 40) } : {}),
      ...(typeof line.lang === "string" ? { lang: line.lang.slice(0, 40) } : {}),
      ...(Array.isArray(line.understood) ? { understood: line.understood.filter((name) => typeof name === "string").slice(0, 200) } : {}),
      ...(typeof line.title === "string" ? { title: line.title.slice(0, 120) } : {}),
      at: num(line.at, 0),
      ...(line.roll && typeof line.roll === "object" ? { roll: line.roll } : {}),
      ...(line.secret ? { secret: true } : {}),
      ...(line.tower ? { tower: true } : {}),
      ...(line.revealed ? { revealed: true } : {}),
      ...(line.naturalCheer === "player" || line.naturalCheer === "monster" ? { naturalCheer: line.naturalCheer } : {}),
      ...(typeof line.shownTo === "string" ? { shownTo: line.shownTo.slice(0, 24) } : {}),
      // The players' own line (FG's turn notice to players): the GM has their own.
      ...(line.playersOnly ? { playersOnly: true } : {}),
      ...(line.gm ? { gm: true } : {}),
      ...(CHAT_KINDS.has(line.kind) ? { kind: line.kind } : {}),
      ...(Array.isArray(line.to) ? { to: line.to.filter((name) => typeof name === "string").slice(0, 12) } : {}),
      ...(line.self ? { self: true } : {}),
      ...(typeof line.mood === "string" ? { mood: line.mood.slice(0, 24) } : {}),
      ...(line.vote && typeof line.vote === "object" ? { vote: line.vote } : {}),
      ...(line.ready && typeof line.ready === "object" ? { ready: line.ready } : {}),
      ...(line.secret ? { secret: true } : {}),
      // A link on the line (a record, a picture, a page), a shared record's text, the speaker's record, a prompt to roll.
      ...(line.link && typeof line.link === "object" ? { link: line.link } : {}),
      ...(line.share && typeof line.share === "object" ? { share: line.share } : {}),
      ...(typeof line.recordId === "string" ? { recordId: line.recordId.slice(0, 160) } : {}),
      ...(line.prompt && typeof line.prompt === "object" ? { prompt: line.prompt } : {}),
    }))
    .filter((line) => line.text || line.roll);
}

module.exports = { MAX_CHAT, JOIN_CHAT, CHAT_KINDS, savedChat };
