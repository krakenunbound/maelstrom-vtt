export type HostInput = { name: string; port: number; password: string; lan: boolean; cloud: boolean; upnp?: boolean; listed?: boolean; campaignId: string };
// accountPassword: the player's own password (their account at that table).
export type JoinInput = { name: string; address: string; port: number; password: string; accountPassword?: string; rejoin?: boolean; reconnectToken?: string };

export type HostInfo = {
  port: number;
  addresses: string[];
  v6: string[];
  externalV4: string;
  externalV6: string;
  password: string;
  publicGame: boolean;
  lan: boolean;
  cloud: boolean;
  campaignId: string;
  upnp?: import("../kraken").KrakenUpnp | null;
  invite?: import("../kraken").KrakenInvite | null;
  listed?: import("../kraken").KrakenListing | null;
};

// account: the player's account at that table (its password, or the token this browser kept).
export type JoinMessage = { name: string; password: string; hostToken?: string; account?: { password?: string; token?: string }; rejoin?: boolean; reconnectToken?: string };

// A browser stays signed in to a table's account: the name and the token the
// host gave, kept per table (address:port). Never the password.
export type SignIn = { name: string; token: string };
const signInKey = (table: string) => `kraken-signin:${table.toLowerCase()}`;
export function savedSignIn(table: string): SignIn | null {
  try {
    const saved = JSON.parse(window.localStorage.getItem(signInKey(table)) ?? "null") as SignIn | null;
    return saved && typeof saved.name === "string" && typeof saved.token === "string" ? saved : null;
  } catch {
    return null;
  }
}
export function forgetSignIn(table: string) {
  try {
    window.localStorage.removeItem(signInKey(table));
  } catch {
    /* nothing kept */
  }
}
export function keepSignIn(table: string, signIn: SignIn) {
  try {
    window.localStorage.setItem(signInKey(table), JSON.stringify(signIn));
  } catch {
    /* this browser keeps nothing: the password is asked each time */
  }
}

// Per-tab browser refresh (F5) session resume: remembers the active seat (account or guest)
// in sessionStorage ONLY for this browser tab so refreshing resumes play with zero friction.
// Cleared immediately on Leave, Sign Out, Kick, Ban, or Table Closed.
export type TabSession = { name: string; password: string; accountToken?: string; reconnectToken?: string };
const tabSessionKey = (table: string) => `kraken-tab-seat:${table.toLowerCase()}`;
export function savedTabSession(table: string): TabSession | null {
  if (!table) return null;
  try {
    const raw = JSON.parse(window.sessionStorage.getItem(tabSessionKey(table)) ?? "null") as TabSession | null;
    if (!raw || typeof raw.name !== "string" || !raw.name.trim()) return null;
    return {
      name: raw.name.trim().slice(0, 24),
      password: typeof raw.password === "string" ? raw.password : "",
      ...(typeof raw.accountToken === "string" && raw.accountToken ? { accountToken: raw.accountToken } : {}),
      ...(typeof raw.reconnectToken === "string" && raw.reconnectToken ? { reconnectToken: raw.reconnectToken } : {}),
    };
  } catch {
    return null;
  }
}
export function keepTabSession(table: string, seat: TabSession) {
  if (!table) return;
  try {
    window.sessionStorage.setItem(tabSessionKey(table), JSON.stringify(seat));
  } catch {
    /* private/restricted tab */
  }
}
export function forgetTabSession(table: string) {
  if (!table) return;
  try {
    window.sessionStorage.removeItem(tabSessionKey(table));
  } catch {
    /* ignore */
  }
}

export function relayTarget(raw: string): { httpOrigin: string; wsUrl: string; label: string } | null {
  const trimmed = raw.trim();
  const withProto = /^https?:\/\//i.test(trimmed) ? trimmed : /^[^/\s]+\/t\/[A-Za-z0-9_-]{16,40}(?:\/|$)/.test(trimmed) ? `https://${trimmed}` : "";
  if (!withProto) return null;
  try {
    const u = new URL(withProto);
    const m = /^(\/t\/[A-Za-z0-9_-]{16,40})(?:\/|$)/.exec(u.pathname);
    if (!m) return null;
    const httpOrigin = `${u.origin}${m[1]}`;
    const wsOrigin = httpOrigin.replace(/^https:/i, "wss:").replace(/^http:/i, "ws:");
    return { httpOrigin, wsUrl: `${wsOrigin}/ws`, label: `${u.host}${m[1]}` };
  } catch {
    return null;
  }
}

export function endpoint(address: string, port: number, scheme: "ws" | "http"): string {
  const relay = relayTarget(address);
  if (relay) return scheme === "ws" ? relay.wsUrl : relay.httpOrigin;
  const secure = typeof window !== "undefined" && window.location.protocol === "https:" && address !== "127.0.0.1" && address !== "localhost" && address !== "::1";
  const proto = secure ? `${scheme}s` : scheme;
  const host = address.includes(":") && !address.startsWith("[") ? `[${address}]` : address;
  return `${proto}://${host}:${port}`;
}

export function cleanAddress(value: string): string {
  const relay = relayTarget(value);
  if (relay) return relay.httpOrigin;
  return value
    .trim()
    .replace(/^wss?:\/\//i, "")
    .replace(/^https?:\/\//i, "")
    .replace(/\/.*$/, "")
    // A port after a name, an IPv4 address or a bracketed IPv6 one ([::1]:47300); a bare IPv6 address (::1) is all address.
    .replace(/^(\[[^\]]*\]|[^:]*):\d+$/, "$1");
}

export function checkPort(port: number): void {
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error("Port must be from 1 to 65535.");
}

export function plainError(caught: unknown, fallback: string): string {
  const message = caught instanceof Error ? caught.message : fallback;
  const cut = message.split(": Error: ").pop()?.trim();
  return cut || fallback;
}
