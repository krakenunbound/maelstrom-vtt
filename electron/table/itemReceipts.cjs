// A reconnect can ask whether a use finished. Never send the inventory, roll,
// target or even an item name in a receipt. Nothing is written to the campaign.
const { createHash } = require("node:crypto");

function createItemReceipts(limit = 512) {
  const recent = new Map();
  const key = (client, id) => {
    if (typeof id !== "string" || !/^[0-9a-f]{32}$/.test(id)) return null;
    // The account token is stable across automatic reconnects. Guests also
    // need the unpredictable request ID. Do not keep credentials in the cache.
    return createHash("sha256").update(JSON.stringify([client.role, client.name.toLowerCase(), client.accountToken, id])).digest("hex");
  };
  function start(client, id) {
    const k = key(client, id);
    if (!k || recent.has(k)) return null;
    const entry = { used: false };
    recent.set(k, entry);
    if (recent.size > limit) recent.delete(recent.keys().next().value);
    return () => { entry.used = true; };
  }
  function confirmed(client, ids) {
    if (!Array.isArray(ids)) return [];
    return ids.slice(0, 32).filter(id => recent.get(key(client, id))?.used);
  }
  return { start, confirmed };
}

module.exports = { createItemReceipts };
