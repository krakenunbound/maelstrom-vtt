// One queue per seat. Reply numbers keep increasing across reconnects so a
// delayed reply cannot complete a different request on the new connection.
type Message = Record<string, unknown>;
type Waiter = { resolve: (reply: Message) => void; reject: (error: Error) => void };

export function createSessionRequests(socketRef: { readonly current: Pick<WebSocket, "readyState" | "send"> | null }) {
  const pending = new Map<number, Waiter>();
  let counter = 0;

  function request(message: Message): Promise<Message> {
    const socket = socketRef.current;
    if (!socket || socket.readyState !== WebSocket.OPEN) return Promise.reject(new Error("Not connected."));
    const req = ++counter;
    return new Promise((resolve, reject) => {
      pending.set(req, { resolve, reject });
      try {
        socket.send(JSON.stringify({ ...message, req }));
      } catch (error) {
        pending.delete(req);
        reject(error);
      }
    });
  }

  function receive(reply: Message) {
    if (reply.type !== "op-result" || typeof reply.req !== "number") return;
    const waiter = pending.get(reply.req);
    if (!waiter) return;
    pending.delete(reply.req);
    if (reply.ok) waiter.resolve(reply);
    else waiter.reject(new Error(typeof reply.error === "string" ? reply.error : "Not allowed."));
  }

  function close(reason: string) {
    for (const waiter of pending.values()) waiter.reject(new Error(reason));
    pending.clear();
  }

  return {
    request, receive, close,
    id: (message: Message) => request(message).then(reply => String(reply.id ?? "")),
    action: (message: Message) => request(message).then(reply => (reply.result ?? {}) as Message),
    done: (message: Message) => request(message).then(() => undefined),
  };
}

export type SendMessage = (message: Message) => boolean;
