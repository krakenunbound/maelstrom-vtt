const crypto = require("crypto");

function createVotes({ onChange, clients, chat, sameName, addChat, broadcast }) {
  function startVote(question, client) {
    const id = crypto.randomBytes(6).toString("hex");
    addChat({ id: client?.id ?? "agent", from: client?.name ?? "Agent", text: question, at: Date.now(), vote: { id, question, yes: [], no: [] } });
    return id;
  }
  // A ready check: every player at the table now is waiting until they answer I'm back. One at a time: a new
  // one ends the last. It ends by itself when everyone is back, or when the GM ends it.
  const openReady = () => chat.find((line) => line.ready?.open)?.ready ?? null;
  function startReadyCheck(client) {
    endReadyCheck(true);
    const waiting = [...new Set([...clients.values()].filter((item) => item.joined && item.role === "player").map((item) => String(item.name).slice(0, 24)))];
    const ready = { id: crypto.randomBytes(6).toString("hex"), waiting, back: [], open: waiting.length > 0 };
    addChat({ id: client?.id ?? "agent", from: client?.name ?? "GM", text: waiting.length ? "Ready check: are you back at the table?" : "Ready check: no players are at the table.", at: Date.now(), ready });
    onChange("table");
    return ready;
  }
  function answerReady(id, name) {
    const ready = openReady();
    if (!ready || ready.id !== id) return null;
    const who = ready.waiting.find((item) => sameName(item, name));
    if (!who) return ready;
    ready.waiting = ready.waiting.filter((item) => item !== who);
    ready.back.push(who);
    if (!ready.waiting.length) ready.open = false;
    broadcast({ type: "ready", ready });
    if (!ready.open) addChat({ id: "table", from: "Maelstrom", text: "Ready check: everyone is back.", at: Date.now() });
    onChange("table");
    return ready;
  }
  function endReadyCheck(quiet = false) {
    const ready = openReady();
    if (!ready) return null;
    ready.open = false;
    broadcast({ type: "ready", ready });
    if (!quiet) addChat({ id: "table", from: "Maelstrom", text: ready.waiting.length ? `Ready check ended. Not back: ${ready.waiting.join(", ")}.` : "Ready check ended.", at: Date.now() });
    onChange("table");
    return ready;
  }
  function castVote(id, choice, name) {
    const line = chat.find((item) => item.vote?.id === id);
    if (!line || (choice !== "yes" && choice !== "no")) return null;
    const vote = line.vote;
    vote.yes = vote.yes.filter((who) => !sameName(who, name));
    vote.no = vote.no.filter((who) => !sameName(who, name));
    vote[choice].push(String(name).slice(0, 24));
    broadcast({ type: "vote", id, yes: vote.yes, no: vote.no });
    onChange("table");
    return vote;
  }

  return { startVote, openReady, startReadyCheck, answerReady, endReadyCheck, castVote };
}

module.exports = { createVotes };
