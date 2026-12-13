import type { KrakenCampaign } from "../kraken";
import type { PastGame } from "./GameLobby";

// The games this screen has joined, newest first, for a quick way back in.
// A game joined: by address, or from the Find a game list (lobbyId and its names: its address may change).
export type RecentGame = PastGame;
export const sameRecent = (a: RecentGame, b: RecentGame) => (a.lobbyId || b.lobbyId ? a.lobbyId === b.lobbyId : a.address === b.address && a.port === b.port);
const RECENT_KEY = "kraken-recent-games";
export const LIST_KEY = "kraken-list-game";
export function recentGames(): RecentGame[] {
  try {
    const list = JSON.parse(window.localStorage.getItem(RECENT_KEY) ?? "[]");
    return Array.isArray(list) ? list.filter((game) => game && typeof game.address === "string" && Number.isInteger(game.port)).slice(0, 8) : [];
  } catch {
    return [];
  }
}
export function saveRecentGames(list: RecentGame[]) {
  try {
    window.localStorage.setItem(RECENT_KEY, JSON.stringify(list.slice(0, 8)));
  } catch {
    /* this screen only */
  }
}
export function rememberGame(game: RecentGame) {
  saveRecentGames([game, ...recentGames().filter((other) => !sameRecent(other, game))]);
}

const RELATIVE = typeof Intl !== "undefined" && "RelativeTimeFormat" in Intl ? new Intl.RelativeTimeFormat(undefined, { numeric: "auto" }) : null;

export function ago(stamp: number): string {
  const days = Math.round((stamp - Date.now()) / 86400000);
  if (!RELATIVE) return new Date(stamp).toLocaleDateString();
  if (days === 0) {
    const hours = Math.round((stamp - Date.now()) / 3600000);
    return hours === 0 ? "just now" : RELATIVE.format(hours, "hour");
  }
  if (Math.abs(days) < 30) return RELATIVE.format(days, "day");
  if (Math.abs(days) < 365) return RELATIVE.format(Math.round(days / 30), "month");
  return RELATIVE.format(Math.round(days / 365), "year");
}

export function formatPlayed(campaign: KrakenCampaign): string {
  if (!campaign.playedAt) return `Begun ${ago(campaign.createdAt)}, not played yet.`;
  const when = new Date(campaign.playedAt).toLocaleDateString(undefined, { weekday: "long", year: "numeric", month: "long", day: "numeric" });
  return `Last played ${when}.`;
}
