// The wire baseline belongs to the socket, not to React. A dice animation can
// postpone a render, but a following packet still builds on the newest view.
export function createMapReader(requestFull) {
  let current = null;
  let serial = 0;
  let waiting = false;
  function recover() {
    current = null;
    if (!waiting) {
      waiting = true;
      requestFull();
    }
    return null;
  }
  return function read(message) {
    if (message.type === "map") {
      const { mapSerial, ...view } = message;
      waiting = false;
      serial = Number.isSafeInteger(mapSerial) ? mapSerial : 0;
      current = serial ? view : null;
      return view;
    }
    if (!current || message.base !== serial || message.seq !== serial + 1 ||
        !Array.isArray(message.replace) || !message.changed || typeof message.changed !== "object" ||
        !Array.isArray(current.tokens)) return recover();
    const tokens = message.replace.length ? current.tokens.slice() : current.tokens;
    for (const pair of message.replace) {
      if (!Array.isArray(pair)) return recover();
      const [i, token] = pair;
      if (!Number.isSafeInteger(i) || i < 0 || i >= tokens.length || !token || typeof token !== "object") return recover();
      tokens[i] = token;
    }
    current = { ...current, ...message.changed, type: "map", tokens };
    serial = message.seq;
    return current;
  };
}
