import { useEffect, useRef, useState, type FormEvent } from "react";
import { BRAND } from "../../shared/brand.mjs";
import { emblemKey, RulesetEmblem } from "./RulesetEmblem";
import { UpdateNotice } from "./UpdateNotice";
import { ArtPacksNotice } from "./ArtPacksNotice";
import { SoundPacksNotice } from "./SoundPacksNotice";
import { CampaignMenu } from "./CampaignMenu";
import { LivingEmblem, Mark } from "../ui/Emblem";
import type { KrakenCampaign, KrakenNetwork } from "../kraken";
import "@fontsource/cinzel/latin-500.css";
import "@fontsource/cinzel/latin-600.css";
import "@fontsource/cinzel/latin-700.css";
import { Backdrop, BackdropDots, randomTheme } from "./Backdrop";
import { forgetSignIn, savedSignIn } from "../session/useSession";
import { campaignRulesets } from "../../shared/rulesets/registry.mjs";
import "./setup.css";
import { Icon } from "../ui/icons";
import { ReleaseNotes } from "./ReleaseNotes";
import { LicensesDialog } from "../ui/Licenses";
import { GM } from "../ui/gmTitle";
import { OpenGames, PastGames, type PastGame } from "./GameLobby";
import type { LobbyGame } from "../kraken";

type HostInput = { name: string; port: number; password: string; lan: boolean; cloud: boolean; upnp?: boolean; listed?: boolean; campaignId: string };
// accountPassword: the player's own password (their account at that table).
type JoinInput = { name: string; address: string; port: number; password: string; accountPassword?: string };

const EMPTY_NET: KrakenNetwork = { v4: [], v6: [], externalV4: "", externalV6: "" };

// The games this screen has joined, newest first, for a quick way back in.
// A game joined: by address, or from the Find a game list (lobbyId and its names: its address may change).
type RecentGame = PastGame;
const sameRecent = (a: RecentGame, b: RecentGame) => (a.lobbyId || b.lobbyId ? a.lobbyId === b.lobbyId : a.address === b.address && a.port === b.port);
const RECENT_KEY = "kraken-recent-games";
const LIST_KEY = "kraken-list-game";
function recentGames(): RecentGame[] {
  try {
    const list = JSON.parse(window.localStorage.getItem(RECENT_KEY) ?? "[]");
    return Array.isArray(list) ? list.filter((game) => game && typeof game.address === "string" && Number.isInteger(game.port)).slice(0, 8) : [];
  } catch {
    return [];
  }
}
function saveRecentGames(list: RecentGame[]) {
  try {
    window.localStorage.setItem(RECENT_KEY, JSON.stringify(list.slice(0, 8)));
  } catch {
    /* this screen only */
  }
}
function rememberGame(game: RecentGame) {
  saveRecentGames([game, ...recentGames().filter((other) => !sameRecent(other, game))]);
}

// The rulesets a campaign can be made with: every manifest's names, each with its blurb (shared/rulesets).

const RELATIVE = typeof Intl !== "undefined" && "RelativeTimeFormat" in Intl ? new Intl.RelativeTimeFormat(undefined, { numeric: "auto" }) : null;

function ago(stamp: number): string {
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

function formatPlayed(campaign: KrakenCampaign): string {
  if (!campaign.playedAt) return `Begun ${ago(campaign.createdAt)}, not played yet.`;
  const when = new Date(campaign.playedAt).toLocaleDateString(undefined, { weekday: "long", year: "numeric", month: "long", day: "numeric" });
  return `Last played ${when}.`;
}

// Each campaign's own colour, from its name.
function hueOf(name: string) {
  let hash = 0;
  for (const char of name) hash = (hash * 31 + char.charCodeAt(0)) >>> 0;
  return hash % 360;
}

function Crest({ name }: { name: string }) {
  const hue = hueOf(name);
  const initials = name
    .split(/\s+/)
    .filter((word) => /^[a-z0-9]/i.test(word))
    .slice(0, 2)
    .map((word) => word[0].toUpperCase())
    .join("");
  return (
    <svg className="crest" viewBox="0 0 40 46" aria-hidden="true">
      <defs>
        <linearGradient id={`crest-${hue}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor={`hsl(${hue} 45% 34%)`} />
          <stop offset="1" stopColor={`hsl(${hue} 50% 14%)`} />
        </linearGradient>
      </defs>
      <path d="M20 1 L38 7 V22 C38 33 30 40 20 45 C10 40 2 33 2 22 V7 Z" fill={`url(#crest-${hue})`} stroke="#d9b06a" strokeWidth="1.4" />
      <path d="M20 5 L34 9.6 V22 C34 31 27.5 36.6 20 40.6 C12.5 36.6 6 31 6 22 V9.6 Z" fill="none" stroke="#d9b06a" strokeOpacity="0.35" strokeWidth="0.8" />
      <text x="20" y="27" textAnchor="middle" className="crest-letters">
        {initials || "K"}
      </text>
    </svg>
  );
}

// Puts text on the clipboard: the page's own clipboard first, the app's
// (Electron's) when the page may not write it. True when it got there.
async function copyText(text: string) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    // The app's clipboard below.
  }
  try {
    if (!window.kraken?.copy) return false;
    return (await window.kraken.copy(text)) !== false;
  } catch {
    return false;
  }
}

// Help on the start screen (as FG's launcher has): the wiki's quickstart and pages, the release
// notes, a bug report, the community, the Discord server, the YouTube channel and the website, in the system's
// browser (a player's: a new tab).
const WIKI = "https://krakenunbound.github.io/maelstrom-vtt/";
const REPO = "https://github.com/krakenunbound/maelstrom-vtt";
const DISCORD = "https://discord.gg/8jj4v8UdXr";
const WEBSITE = "https://www.maelstromvtt.com";
const YOUTUBE = "https://www.youtube.com/@MaelstromVTT";
// Each its own icon and colour (Kraken's ink: violet, ember, sea), none of FG's.
const HELP_LINKS = [
  { label: "Quickstart guide", href: `${WIKI}quickstart.html`, title: "From a new campaign to the first fight, in ten steps", icon: "play", tone: "sea" },
  { label: "Tutorials", href: `${WIKI}tutorials.html`, title: "Short walkthroughs: revealing monsters, running a fight, range, languages, treasure, group saves", icon: "levelup", tone: "violet" },
  { label: "Wiki", href: WIKI, title: "Every part of Maelstrom, for GMs and players", icon: "book", tone: "ember" },
  { label: "Game guides", href: `${WIKI}games.html`, title: "The games Maelstrom plays, and their sheets and rules", icon: "d20", tone: "sea" },
  { label: "Release notes", href: `${REPO}/releases`, title: "What each version brought, read here", icon: "bell", tone: "violet", notes: true },
  { label: "Report a bug", href: `${REPO}/issues/new`, title: "Tell us what went wrong (a GitHub account is needed)", icon: "warning", tone: "ember" },
  { label: "Community", href: `${REPO}/discussions`, title: "Questions, ideas and tables looking for players", icon: "players", tone: "sea" },
  { label: "Discord", href: DISCORD, title: "Chat with other GMs and players, get help, find a table", icon: "chat", tone: "violet" },
  { label: "YouTube", href: YOUTUBE, title: "Maelstrom VTT on YouTube (@MaelstromVTT): videos and walkthroughs", icon: "video", tone: "ember" },
  { label: "Website", href: WEBSITE, title: "maelstromvtt.com: the downloads, the news, everything in one place", icon: "globe", tone: "sea" },
  { label: "Licenses", href: `${REPO}/blob/main/THIRD-PARTY-LICENSES.md`, title: "Maelstrom VTT license, SRD 5.2.1 CC-BY-4.0 notice, and open-game attributions", icon: "scroll", tone: "violet", licenses: true },
  { label: "GitHub", href: REPO, title: "Maelstrom VTT on GitHub: source code, releases, and documentation", icon: "github", tone: "ember" },
];
function HelpLinks() {
  const [notes, setNotes] = useState(false);
  const [licenses, setLicenses] = useState(false);
  return (
    <nav className="help-links rise" aria-label="Help">
      {HELP_LINKS.map((link) =>
        link.notes || link.licenses ? (
          <button key={link.label} type="button" className={`help-link tone-${link.tone}`} title={link.title} data-help-link={link.label} onClick={() => (link.licenses ? setLicenses(true) : setNotes(true))}>
            <span className="help-icon" aria-hidden="true">
              <Icon name={link.icon} size={15} />
            </span>
            {link.label}
          </button>
        ) : (
          <a key={link.label} className={`help-link tone-${link.tone}`} href={link.href} target="_blank" rel="noopener noreferrer" title={link.title} data-help-link={link.label}>
            <span className="help-icon" aria-hidden="true">
              <Icon name={link.icon} size={15} />
            </span>
            {link.label}
          </a>
        ),
      )}
      <ReleaseNotes open={notes} onClose={() => setNotes(false)} allUrl={`${REPO}/releases`} />
      <LicensesDialog open={licenses} onClose={() => setLicenses(false)} />
    </nav>
  );
}

// The link a player clicks (pasted into Discord or an email): it opens the table in their browser.
// IPv6 goes in brackets; a link-local one (fe80::) needs this computer's own zone and does not work as a link.
export function tableLink(address: string, port: number | string) {
  if (!address) return "";
  if (address.includes(":")) return /^fe80:/i.test(address) ? "" : `http://[${address}]:${port}/`;
  return `http://${address}:${port}/`;
}

function CopyAddress({ label, value, port }: { label: string; value: string; port?: number | string }) {
  const [state, setState] = useState<"" | "copied" | "failed">("");
  const timer = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(timer.current), []);
  const link = port ? tableLink(value, port) : "";
  const shown = link || value;
  const copy = async () => {
    const ok = await copyText(shown);
    setState(ok ? "copied" : "failed");
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setState(""), 1800);
  };
  return (
    <p className="addr">
      <span className="addr-label">{label}</span>
      {value ? (
        <>
          <span className="secret" data-link={link || undefined}>{shown}</span>
          <button type="button" className={state ? `addr-copy ${state}` : "addr-copy"} title={link ? "Copy the link: pasted into Discord or an email, a click opens the table in a browser" : undefined} aria-label={`Copy ${label} ${shown}`} aria-live="polite" onClick={() => void copy()}>
            {state === "copied" ? "Copied" : state === "failed" ? "Couldn't copy" : "Copy"}
          </button>
        </>
      ) : (
        <span className="hint">None</span>
      )}
    </p>
  );
}

export function SetupScreen({
  busy,
  error,
  canHost,
  onHost,
  onJoin,
}: {
  busy: boolean;
  error: string | null;
  canHost: boolean;
  onHost: (input: HostInput) => Promise<unknown>;
  onJoin: (input: JoinInput) => Promise<boolean | void>;
}) {
  // Opened in a browser from the host's address (direct IP or Maelstrom Cloud /t/<id>/): this page is a player's way in.
  const inBrowser = !window.kraken && window.location.protocol.startsWith("http");
  const browserRelay = inBrowser ? /^(\/t\/[A-Za-z0-9_-]{16,40})(?:\/|$)/.exec(window.location.pathname)?.[1] ?? "" : "";
  const browserRelayOrigin = browserRelay ? `${window.location.origin}${browserRelay}` : "";
  // In a browser at the table's own address: whether this browser is signed in there.
  const browserTable = inBrowser ? browserRelayOrigin || `${window.location.hostname}:${window.location.port || (window.location.protocol === "https:" ? "443" : "80")}` : "";
  const [signIn, setSignIn] = useState(() => (browserTable ? savedSignIn(browserTable) : null));
  // Home: the two ways in, side by side; then a campaign to run, or a game to join.
  const [mode, setMode] = useState<"home" | "campaigns" | "join">(inBrowser ? "join" : "home");
  // A different painted scene each time Kraken opens; the dots show them all.
  const [theme, setTheme] = useState(randomTheme);
  const [recent, setRecent] = useState<RecentGame[]>(() => recentGames());
  const [joinFill, setJoinFill] = useState<RecentGame | null>(null);
  // Started by a maelstrom://join link (Find a game on maelstromvtt.com): Join a Game, filled in.
  useEffect(() => {
    void window.kraken
      ?.launchLink?.()
      .then((link) => {
        if (!link) return;
        const known = recentGames().find((game) => game.address === link.address && game.port === link.port);
        setJoinFill({ name: known?.name ?? "Player", address: link.address, port: link.port, password: "", at: 0 });
        setMode("join");
      })
      .catch(() => undefined);
  }, []);
  const [rows, setRows] = useState<KrakenCampaign[]>([]);
  const [network, setNetwork] = useState<KrakenNetwork>(EMPTY_NET);
  const [query, setQuery] = useState("");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  // The games a campaign can be made with: the built-in ones, and those the GM's packs define (shared/packgame), read
  // from the host once the screen opens.
  // Only the games whose books are installed (Documents/Kraken VTT/Packs) are offered; Worldbuilding needs none. Until
  // the host answers, every game. Asked again whenever the GM comes back to the window (books copied in or taken out
  // meanwhile), so no restart is needed.
  const [allRulesets, setRulesets] = useState(campaignRulesets);
  const [installed, setInstalled] = useState<string[] | null>(null);
  // The games the GM's own books make playable. 5E played from the shipped SRD alone is shown as "5e SRD" (the SRD's
  // licence covers its rules, not the D&D name); the GM's own 5E books bring the name back.
  const [ownGames, setOwnGames] = useState<string[] | null>(null);
  const shownName = (name: string) => (name === "D&D 5E" && ownGames && !ownGames.includes(name) ? "5e SRD" : name);
  const [gamesAsked, setGamesAsked] = useState(0);
  useEffect(() => {
    // focus and visibilitychange both fire together on Alt-Tab; coalesce into one refresh.
    let timer = 0;
    const again = () => {
      if (document.visibilityState !== "visible") return;
      window.clearTimeout(timer);
      timer = window.setTimeout(() => setGamesAsked((count) => count + 1), 150);
    };
    window.addEventListener("focus", again);
    document.addEventListener("visibilitychange", again);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("focus", again);
      document.removeEventListener("visibilitychange", again);
    };
  }, []);
  useEffect(() => {
    void window.kraken
      ?.packGames?.()
      .then(async (games) => {
        const { registerPackGame } = await import("../../shared/packgame/register.mjs");
        for (const game of games) {
          try {
            registerPackGame(game);
          } catch {
            /* a definition the host read but this side cannot: left out */
          }
        }
        setRulesets(campaignRulesets());
        const names = await window.kraken?.installedGames?.();
        if (Array.isArray(names)) setInstalled(names);
        const own = await window.kraken?.ownGames?.();
        if (Array.isArray(own)) setOwnGames(own);
      })
      .catch(() => undefined);
  }, [gamesAsked]);
  const RULESETS = installed ? allRulesets.filter((item) => installed.includes(item.name)) : allRulesets;
  const [ruleset, setRuleset] = useState(RULESETS[0].name);
  // The game chosen is one offered (the list narrows once the host says which games are installed).
  useEffect(() => {
    if (RULESETS.length && !RULESETS.some((item) => item.name === ruleset)) setRuleset(RULESETS[0].name);
  }, [RULESETS, ruleset]);
  // The rulesets: found by a part of the name or blurb once there are many;
  // each with the GM's own picture for it, if they keep one.
  const [rulesetQuery, setRulesetQuery] = useState("");
  const [rulesetLogos, setRulesetLogos] = useState<Record<string, string>>({});
  useEffect(() => {
    void window.kraken
      ?.rulesetLogos?.()
      .then((found) => setRulesetLogos(found.logos))
      .catch(() => undefined);
  }, []);
  const rulesetsShown = RULESETS.filter((item) => !rulesetQuery || `${item.name} ${item.blurb}`.toLowerCase().includes(rulesetQuery.toLowerCase()));
  const chosen = RULESETS.find((item) => item.name === ruleset);
  const [beckon, setBeckon] = useState(0);
  const newName = useRef<HTMLInputElement>(null);
  const [lanOn, setLanOn] = useState(true);
  const [cloudOn, setCloudOn] = useState(false);
  // Internet play: the router asked to open the port by itself (UPnP / NAT-PMP).
  const [upnpOn, setUpnpOn] = useState(true);
  // On maelstromvtt.com's Find a game list: off until the GM ticks it, then remembered on this computer.
  const [listOn, setListOn] = useState(() => {
    try {
      return localStorage.getItem(LIST_KEY) === "1";
    } catch {
      return false;
    }
  });
  const chooseList = (on: boolean) => {
    setListOn(on);
    try {
      localStorage.setItem(LIST_KEY, on ? "1" : "0");
    } catch {
      /* chosen for now only */
    }
  };
  // An invite link's table password (its #pw= fragment: never sent to the server), taken out of the address bar.
  const [invitePassword] = useState(() => {
    if (!inBrowser) return "";
    // Kept for this tab (a reload, or the join screen again after a drop, still has it).
    const key = `kraken-invite:${window.location.host}`;
    const found = /(?:^#|&)pw=([^&]*)/.exec(window.location.hash);
    if (!found) {
      try {
        return window.sessionStorage.getItem(key) ?? "";
      } catch {
        return "";
      }
    }
    try {
      window.history.replaceState(null, "", window.location.pathname + window.location.search);
    } catch {
      /* the address bar keeps it */
    }
    let password = found[1];
    try {
      password = decodeURIComponent(found[1]);
    } catch {
      /* as it is */
    }
    try {
      window.sessionStorage.setItem(key, password);
    } catch {
      /* this tab only */
    }
    return password;
  });
  const [localError, setLocalError] = useState<string | null>(null);

  useEffect(() => {
    let cancel = false;
    window.kraken
      ?.campaigns()
      .then((list) => {
        if (!cancel) setRows(list);
      })
      .catch(() => undefined);
    window.kraken
      ?.network()
      .then((info) => {
        if (!cancel) setNetwork(info);
      })
      .catch(() => undefined);
    return () => {
      cancel = true;
    };
  }, []);

  // The campaign menu open, and where; the list read again after a change (a copy selected).
  const [menuFor, setMenuFor] = useState<{ id: string; x: number; y: number } | null>(null);
  async function reloadCampaigns(select?: string) {
    const list = await window.kraken?.campaigns().catch(() => null);
    if (!list) return;
    setRows(list);
    if (select) setSelectedId(select);
    else setSelectedId((current) => (current && list.some((item) => item.id === current) ? current : null));
  }
  const shown = rows
    .filter((campaign) => campaign.name.toLowerCase().includes(query.trim().toLowerCase()))
    .sort((a, b) => (b.playedAt ?? b.createdAt) - (a.playedAt ?? a.createdAt));
  const selected = rows.find((campaign) => campaign.id === selectedId) ?? null;
  const [launchingId, setLaunchingId] = useState<string | null>(null);
  const detailForm = useRef<HTMLFormElement>(null);
  // The port and connection toggles in the host form, hydrated from the selected campaign's last Play.
  const [hostPort, setHostPort] = useState<string>("");
  useEffect(() => {
    setHostPort(String(selected?.port ?? ""));
    if (!selected) return;
    setLanOn(selected.lan ?? true);
    setCloudOn(selected.cloud ?? false);
    setUpnpOn(selected.upnp ?? true);
    if (typeof selected.listed === "boolean") setListOn(selected.listed);
  }, [selected?.id, selected?.port, selected?.lan, selected?.cloud, selected?.upnp, selected?.listed]);
  const alert = localError || error;

  function editCampaign(campaignId: string, focusInput = false) {
    setSelectedId(campaignId);
    if (!focusInput) return;
    requestAnimationFrame(() => {
      const form = detailForm.current;
      if (!form) return;
      form.scrollIntoView({ behavior: "smooth", block: "nearest" });
      form.querySelector<HTMLInputElement>('input[name="dm-name"]')?.focus({ preventScroll: true });
    });
  }

  // "New campaign": the form comes into view (below the list in a narrow
  // window), its name ready to type, and it glows to say here.
  function newCampaign() {
    setSelectedId(null);
    setBeckon((count) => count + 1);
  }
  useEffect(() => {
    if (!beckon) return;
    const input = newName.current;
    if (!input) return;
    input.closest("form")?.scrollIntoView({ behavior: "smooth", block: "nearest" });
    input.focus({ preventScroll: true });
  }, [beckon]);

  async function createCampaign(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    const name = String(data.get("new-campaign") || "");
    setLocalError(null);
    try {
      if (!window.kraken) throw new Error("Campaigns are stored in the Maelstrom VTT app.");
      const campaign = await window.kraken.saveCampaign({ name, ruleset: String(data.get("new-ruleset") || ruleset) });
      setRows((current) => [campaign, ...current.filter((item) => item.id !== campaign.id)]);
      setSelectedId(campaign.id);
      form.reset();
    } catch (caught) {
      setLocalError(caught instanceof Error ? caught.message : "Could not create that campaign.");
    }
  }

  async function launchCampaign(campaign: KrakenCampaign, settings: { name: string; port: number; password: string; lan: boolean; cloud: boolean; upnp: boolean; listed: boolean }) {
    setLocalError(null);
    if (!settings.lan && !settings.cloud) {
      setLocalError("Turn on LAN or Internet.");
      return;
    }
    setLaunchingId(campaign.id);
    try {
      try {
        const touched = await window.kraken?.touchCampaign({
          id: campaign.id,
          port: settings.port,
          gmName: settings.name,
          password: settings.password,
          lan: settings.lan,
          cloud: settings.cloud,
          upnp: settings.upnp,
          listed: settings.listed,
        });
        if (touched) setRows((current) => current.map((item) => (item.id === touched.id ? touched : item)));
      } catch {
        /* The table can still start if the date stamp fails. */
      }
      await onHost({
        name: settings.name,
        port: settings.port,
        password: settings.password,
        lan: settings.lan,
        cloud: settings.cloud,
        upnp: settings.cloud && settings.upnp,
        listed: settings.cloud && settings.listed,
        campaignId: campaign.id,
      });
    } finally {
      setLaunchingId(null);
    }
  }

  async function play(event: FormEvent<HTMLFormElement>, campaign: KrakenCampaign) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const port = Number(data.get("port"));
    const password = String(data.get("password") || "");
    const name = String(data.get("dm-name") || "").trim() || "DM";
    await launchCampaign(campaign, { name, port, password, lan: lanOn, cloud: cloudOn, upnp: upnpOn, listed: listOn });
  }

  // Direct Play from a campaign card: starts right away using that campaign's saved table settings.
  async function quickPlay(campaign: KrakenCampaign) {
    const lan = campaign.lan ?? true;
    const cloud = campaign.cloud ?? false;
    await launchCampaign(campaign, {
      name: (campaign.gmName || "").trim() || "DM",
      port: campaign.port || 47300,
      password: campaign.password ?? "",
      lan: lan || !cloud,
      cloud,
      upnp: campaign.upnp ?? true,
      listed: campaign.listed ?? listOn,
    });
  }

  // Joining; a game joined is kept for a quick way back.
  async function join(game: JoinInput) {
    setLocalError(null);
    try {
      // Only a game that let us in is kept, without the player's own password
      // (the host gave this browser a token for that).
      if ((await onJoin(game)) === false) {
        // A sign-in the table no longer takes is gone: the password is asked again.
        if (browserTable) setSignIn(savedSignIn(browserTable));
        return;
      }
      const { accountPassword: _secret, ...kept } = game;
      // Picked from the Find a game list: kept as that game, found again wherever it is hosted next.
      const listed = picked.current && picked.current.address === game.address && picked.current.port === game.port ? picked.current.game : null;
      const earlier = recentGames().find((other) => other.address === game.address && other.port === game.port && other.lobbyId);
      const meta = listed ? { lobbyId: listed.id, gm: listed.gm, campaign: listed.campaign, ruleset: listed.ruleset } : earlier ? { lobbyId: earlier.lobbyId, gm: earlier.gm, campaign: earlier.campaign, ruleset: earlier.ruleset } : {};
      rememberGame({ ...kept, ...meta, at: Date.now() });
      setRecent(recentGames());
    } catch {
      /* the error shows */
    }
  }
  function submitJoin(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    void join({
      name: String(data.get("name") || "Player"),
      address: String(data.get("address") || ""),
      port: Number(data.get("port")),
      password: String(data.get("password") || ""),
      accountPassword: String(data.get("account-password") || ""),
    });
  }
  function forget(game: RecentGame) {
    saveRecentGames(recentGames().filter((other) => !sameRecent(other, game)));
    setRecent(recentGames());
  }
  // A game from the Find a game list: its address now, into the form (the player's name kept).
  const picked = useRef<{ address: string; port: number; game: LobbyGame } | null>(null);
  const joinForm = useRef<HTMLFormElement>(null);
  async function addressOf(id: string) {
    const reply = await window.kraken?.lobbyJoin?.(id);
    if (!reply?.ok || !reply.address || !reply.port) throw new Error(reply?.error ?? "That game is not being hosted now.");
    return { address: reply.address, port: reply.port };
  }
  async function pickListed(game: LobbyGame) {
    setLocalError(null);
    try {
      const { address, port } = await addressOf(game.id);
      picked.current = { address, port, game };
      const name = String(new FormData(joinForm.current ?? undefined).get("name") || "").trim();
      const known = recentGames().find((other) => other.lobbyId === game.id);
      setJoinFill({ name: name || known?.name || "Player", address, port, password: known?.password ?? "", at: 0, lobbyId: game.id, gm: game.gm, campaign: game.campaign, ruleset: game.ruleset });
    } catch (caught) {
      setLocalError(caught instanceof Error ? caught.message : "That game is not being hosted now.");
    }
  }
  async function joinPast(game: RecentGame) {
    setLocalError(null);
    if (!game.lobbyId) return void join(game);
    try {
      const { address, port } = await addressOf(game.lobbyId);
      picked.current = { address, port, game: { id: game.lobbyId, gm: game.gm ?? "", campaign: game.campaign ?? "", ruleset: game.ruleset ?? "", locked: Boolean(game.password), players: 0, version: "" } };
      void join({ ...game, address, port });
    } catch (caught) {
      setLocalError(caught instanceof Error ? caught.message : "That game is not being hosted now.");
    }
  }
  const recentList = (compact: boolean) =>
    recent.length > 0 ? (
      <div className={compact ? "recent-games compact" : "recent-games"}>
        {compact ? null : <h2>Recent games</h2>}
        {recent.slice(0, compact ? 3 : 8).map((game) => (
          <div key={`${game.address}:${game.port}`} className="recent-game" data-recent={`${game.address}:${game.port}`}>
            <button
              type="button"
              className="recent-join"
              disabled={busy}
              title={`Join ${game.address}:${game.port} as ${game.name}`}
              onClick={(event) => {
                event.stopPropagation();
                // A listed game by where it is hosted now (its address or port may have changed).
                void joinPast(game);
              }}
            >
              <b>{game.name}</b>
              <small>
                {game.address}:{game.port}
                {game.password ? " · password" : ""} · {ago(game.at)}
              </small>
            </button>
            {compact ? null : (
              <>
                <button type="button" className="ghost recent-fill" title="Fill the form with it, to change something first" onClick={() => setJoinFill(game)}>
                  Edit
                </button>
                <button type="button" className="ghost recent-forget" aria-label={`Forget ${game.address}:${game.port}`} title="Forget it" onClick={() => forget(game)}>
                  ×
                </button>
              </>
            )}
          </div>
        ))}
      </div>
    ) : null;

  const alertLine = alert ? (
    <p className="error" role="alert">
      {alert}
    </p>
  ) : null;

  return (
    <div className={`setup setup-${mode}`}>
      <Backdrop theme={theme} />
      <BackdropDots theme={theme} onPick={setTheme} />
      <header className="setup-bar">
        <div className="brand">
          <Mark /> {BRAND.short} <span className="brand-sub">{BRAND.sub}</span> <span className="brand-version" title="Beta version">{__KRAKEN_VERSION__}</span>
        </div>
        {inBrowser || mode === "home" ? null : (
          <button type="button" className="join-toggle" data-action="home" onClick={() => setMode("home")}>
            ‹ Home
          </button>
        )}
      </header>
      {/* A new Kraken: on the start screen only, never once a campaign is open. */}
      {inBrowser ? null : <UpdateNotice />}
      {inBrowser ? null : <ArtPacksNotice />}
      {inBrowser ? null : <SoundPacksNotice />}

      {mode === "home" ? (
        <main className="home-stage">
          <div className="home-hero rise">
            <LivingEmblem size={170} />
            <div>
              <p className="hero-kicker">Virtual tabletop</p>
              <h1 className="hero-title">{BRAND.short}</h1>
              <p className="hero-tag">Gather your party. The tide is turning.</p>
            </div>
          </div>
          <div className="home-cards">
            <button type="button" className="home-card glass rise" data-action="campaigns-mode" onClick={() => setMode("campaigns")}>
              <span className="home-card-icon" aria-hidden>
                <Mark />
              </span>
              <h2>My Campaigns</h2>
              <p>Run a game: create a campaign, or load one, and host it for your players.</p>
              <span className="home-card-meta">{rows.length === 0 ? "No campaigns yet" : `${rows.length} campaign${rows.length === 1 ? "" : "s"}${shown[0] ? ` · last: ${shown[0].name}` : ""}`}</span>
              <span className="home-card-go">Create or load ›</span>
            </button>
            <div className="home-card glass rise" role="button" tabIndex={0} data-action="join-mode" onClick={() => setMode("join")} onKeyDown={(event) => (event.key === "Enter" || event.key === " ") && setMode("join")}>
              <span className="home-card-icon join" aria-hidden>
                ⚔
              </span>
              <h2>Join a Game</h2>
              <p>Sit at someone's table: the address and port your GM gives you, and the password if there is one.</p>
              {recentList(true) ?? <span className="home-card-meta">Games you join are kept here</span>}
              <span className="home-card-go">Connect ›</span>
            </div>
          </div>
          <HelpLinks />
          {alertLine}
        </main>
      ) : mode === "join" ? (
        <main className={inBrowser ? "join-stage" : "join-stage lobby"}>
          {inBrowser ? null : <PastGames games={recent} busy={busy} onJoin={(game) => void joinPast(game)} onEdit={(game) => setJoinFill(game)} onForget={forget} />}
          <form ref={joinForm} key={joinFill ? `${joinFill.address}:${joinFill.port}` : "new"} className="join-panel glass" data-form="join" onSubmit={submitJoin}>
            <LivingEmblem size={170} />
            <h1>Take your seat</h1>
            {inBrowser ? (
              <p className="join-lede">
                The table at <span className="secret">{window.location.host}</span> is waiting. Leave the table password blank when the game is public.
              </p>
            ) : (
              <p className="join-lede">
                {joinFill?.campaign ? (
                  <>
                    <b>{joinFill.campaign}</b>, hosted by {joinFill.gm}. Its table password if it has one, then take your seat.
                  </>
                ) : (
                  GM("Pick a game hosted now, or use the address and port from your GM. Leave the table password blank when the game is public.")
                )}
              </p>
            )}
            {signIn ? (
              // Signed in here before: the token this browser kept is enough.
              <p className="join-signed-in" data-signed-in={signIn.name}>
                <input type="hidden" name="name" value={signIn.name} />
                Signed in as <b>{signIn.name}</b>.{" "}
                <button
                  type="button"
                  className="link-button"
                  data-action="join-sign-out"
                  onClick={() => {
                    forgetSignIn(browserTable);
                    setSignIn(null);
                  }}
                >
                  Not you? Sign out
                </button>
              </p>
            ) : (
              <>
                <label className="field">
                  <span>Your name</span>
                  <input name="name" defaultValue={joinFill?.name ?? (inBrowser ? recent.find((game) => game.address === window.location.hostname)?.name ?? "" : "Player")} placeholder="What does the table call you?" maxLength={24} autoComplete="username" required={inBrowser} />
                </label>
                <label className="field">
                  <span>Your password</span>
                  <input name="account-password" type="password" placeholder="Yours alone: it keeps your characters yours" autoComplete="current-password" minLength={6} maxLength={200} required />
                </label>
                <p className="hint">The first time at this table, choose one. Next time this browser remembers you.</p>
              </>
            )}
            {inBrowser ? (
              <>
                <input type="hidden" name="address" value={browserRelayOrigin || window.location.hostname} />
                <input type="hidden" name="port" value={window.location.port || (window.location.protocol === "https:" ? "443" : "80")} />
              </>
            ) : (
              <div className="field-pair">
                <label className="field">
                  <span>Address</span>
                  <input name="address" placeholder="192.168.1.20" required autoComplete="off" defaultValue={joinFill?.address ?? ""} />
                </label>
                <label className="field port">
                  <span>Port</span>
                  <input name="port" type="number" min={1} max={65535} defaultValue={joinFill?.port ?? 47300} required />
                </label>
              </div>
            )}
            <label className="field">
              <span>Table password</span>
              <input name="password" type="text" placeholder={GM("The GM's, blank if the game is public")} autoComplete="off" defaultValue={joinFill?.password ?? invitePassword} />
            </label>
            <button type="submit" className="play-button grand" disabled={busy}>
              {busy ? "Joining…" : "Take your seat"}
            </button>
            {alertLine}
          </form>
          {inBrowser ? null : <OpenGames busy={busy} onPick={(game) => void pickListed(game)} />}
        </main>
      ) : (
        <main className="campaign-stage">
          <section className="campaign-column glass">
            <div className="campaign-hero">
              <LivingEmblem size={150} />
              <div className="hero-words">
                <p className="hero-kicker">Virtual tabletop</p>
                <p className="hero-title">{BRAND.short}</p>
                <p className="hero-line">Gather your party. The tide is turning.</p>
              </div>
            </div>
            <div className="campaign-headline">
              <h1>My Campaigns</h1>
              <input className="campaign-search" aria-label="Search by name" placeholder="Search…" value={query} onChange={(event) => setQuery(event.target.value)} />
            </div>
            <div className="campaign-list" role="list">
              {shown.length === 0 ? (
                <p className="campaign-empty">{rows.length === 0 ? "No campaigns yet. Begin your first one." : "No campaign by that name."}</p>
              ) : null}
              {shown.map((campaign, index) => (
                <div
                  key={campaign.id}
                  role="listitem"
                  className={campaign.id === selectedId ? "campaign-card-row selected" : "campaign-card-row"}
                  style={{ animationDelay: `${index * 60}ms` }}
                  onContextMenu={(event) => {
                    event.preventDefault();
                    setMenuFor({ id: campaign.id, x: event.clientX, y: event.clientY });
                  }}
                >
                  <button
                    type="button"
                    className={campaign.id === selectedId ? "campaign-card selected" : "campaign-card"}
                    data-campaign={campaign.name}
                    onClick={() => setSelectedId(campaign.id === selectedId ? null : campaign.id)}
                  >
                    <Crest name={campaign.name} />
                    <span className="card-words">
                      <span className="card-name">{campaign.name}</span>
                      <span className="card-meta">
                        <span className="ruleset-chip"><RulesetEmblem name={campaign.ruleset} picture={rulesetLogos[emblemKey(campaign.ruleset)]} size={16} />{campaign.ruleset}</span>
                        <span className="card-played">{campaign.playedAt ? `played ${ago(campaign.playedAt)}` : "not played yet"}</span>
                      </span>
                    </span>
                  </button>
                  <div className="campaign-actions">
                    <button
                      type="button"
                      className="campaign-play"
                      data-action="quick-play"
                      disabled={busy || !canHost}
                      aria-label={`Play ${campaign.name}`}
                      title={
                        canHost
                          ? `Play now as ${campaign.gmName || "DM"} on port ${campaign.port}${campaign.password ? " (password saved)" : ""}`
                          : "Hosting runs in the Maelstrom VTT app"
                      }
                      onClick={() => void quickPlay(campaign)}
                    >
                      <Icon name="play" size={12} />
                      <span>{busy && launchingId === campaign.id ? "Starting…" : "Play"}</span>
                    </button>
                    <button
                      type="button"
                      className={campaign.id === selectedId ? "campaign-edit active" : "campaign-edit"}
                      data-action="edit-campaign"
                      aria-label={`Edit table settings for ${campaign.name}`}
                      aria-pressed={campaign.id === selectedId}
                      title="Edit table (DM name, port, password, connection)"
                      onClick={() => editCampaign(campaign.id, true)}
                    >
                      <Icon name="settings" size={15} />
                    </button>
                    {window.kraken?.manageCampaign ? (
                      <>
                        <button
                          type="button"
                          className="campaign-more"
                          data-action="campaign-menu"
                          aria-haspopup="menu"
                          aria-expanded={menuFor?.id === campaign.id}
                          aria-label={`More for ${campaign.name}`}
                          title="Rename, duplicate, export, backups, open folder, delete"
                          onClick={(event) => {
                            const box = event.currentTarget.getBoundingClientRect();
                            setMenuFor(menuFor?.id === campaign.id ? null : { id: campaign.id, x: box.left, y: box.bottom + 4 });
                          }}
                        >
                          ⋯
                        </button>
                        <CampaignMenu
                          campaign={campaign}
                          open={menuFor?.id === campaign.id}
                          anchor={menuFor?.id === campaign.id ? menuFor : null}
                          onOpenChange={(open) => !open && setMenuFor((current) => (current?.id === campaign.id ? null : current))}
                          onEdit={() => editCampaign(campaign.id, true)}
                          onError={setLocalError}
                          onChanged={(select) => void reloadCampaigns(select)}
                        />
                      </>
                    ) : null}
                  </div>
                </div>
              ))}
            </div>
            <button type="button" className="new-campaign" data-action="new-campaign" onClick={newCampaign}>
              <span aria-hidden="true">+</span> New campaign
            </button>
          </section>

          <section className="campaign-side">
            {selected ? (
              <form ref={detailForm} key={selected.id} className="campaign-detail glass rise" data-form="play" onSubmit={(event) => void play(event, selected)}>
                <div className="detail-head">
                  <Crest name={selected.name} />
                  <RulesetEmblem name={selected.ruleset} picture={rulesetLogos[emblemKey(selected.ruleset)]} size={40} />
                  <div>
                    <h2>{selected.name}</h2>
                    <p>
                      <select
                        className="ruleset-chip ruleset-select"
                        aria-label="Ruleset"
                        title="The campaign's ruleset: it decides its books"
                        value={selected.ruleset}
                        onChange={(event) => {
                          const ruleset = event.target.value;
                          void window.kraken
                            ?.setCampaignRuleset({ id: selected.id, ruleset })
                            .then((changed) => setRows((current) => current.map((item) => (item.id === changed.id ? changed : item))))
                            .catch((reason: Error) => setLocalError(reason.message));
                        }}
                      >
                        {[...new Set([...RULESETS.map((item) => item.name), selected.ruleset])].map((name) => (
                          <option key={name} value={name}>
                            {name}
                          </option>
                        ))}
                      </select>{" "}
                      {formatPlayed(selected)}
                    </p>
                  </div>
                </div>
                {selected.hasRecovery ? (
                  <div className="recovery-banner" role="alert">
                    <span>An unsaved crash-recovery copy exists for this campaign.</span>
                    <button
                      type="button"
                      data-action="restore-recovery"
                      onClick={() => {
                        void window.kraken
                          ?.restoreRecovery?.(selected.id)
                          .then(() => reloadCampaigns(selected.id))
                          .catch((reason: Error) => setLocalError(reason.message));
                      }}
                    >
                      Restore recovery
                    </button>
                  </div>
                ) : null}
                <div className="detail-grid">
                  <label className="field">
                    <span>Your name</span>
                    <input name="dm-name" defaultValue={selected.gmName || "DM"} maxLength={24} autoComplete="nickname" />
                  </label>
                  <label className="field port">
                    <span>Port</span>
                    <input name="port" type="number" min={1} max={65535} defaultValue={selected.port} required onChange={(event) => setHostPort(event.target.value)} />
                  </label>
                </div>
                <label className="field">
                  <span>Password</span>
                  <input name="password" type="text" placeholder="Set a password" autoComplete="off" defaultValue={selected.password ?? ""} />
                </label>
                <p className="hint">Leave the password blank for a public game.</p>
                <div className="field">
                  <span>Players connect over</span>
                  <div className="toggles">
                    <label className={lanOn ? "toggle on" : "toggle"}>
                      <input type="checkbox" name="lan" checked={lanOn} onChange={(event) => setLanOn(event.target.checked)} />
                      <strong>LAN</strong>
                      <small>Your home or local network</small>
                    </label>
                    <label className={cloudOn ? "toggle on" : "toggle"}>
                      <input type="checkbox" name="cloud" checked={cloudOn} onChange={(event) => setCloudOn(event.target.checked)} />
                      <strong>Internet</strong>
                      <small>Players anywhere via Maelstrom Cloud — no port forwarding needed</small>
                    </label>
                  </div>
                  {cloudOn ? (
                    <label className="upnp-toggle hint">
                      <input type="checkbox" name="listed" data-action="list-game" checked={listOn} onChange={(event) => chooseList(event.target.checked)} /> List this game on maelstromvtt.com, so players can find it (taken off when I stop)
                    </label>
                  ) : null}
                </div>
                <details className="addr-block">
                  <summary>Addresses to give your players</summary>
                  <p className="addr-heading">On your network</p>
                  {network.v4.length === 0 ? <CopyAddress label="IPv4" value="" /> : null}
                  {network.v4.map((address) => (
                    <CopyAddress key={address} label="IPv4" value={address} port={hostPort} />
                  ))}
                  {network.v6.map((address) => (
                    <CopyAddress key={address} label="IPv6" value={address} port={hostPort} />
                  ))}
                  <p className="addr-heading">On the internet</p>
                  <CopyAddress label="IPv4" value={network.externalV4} port={hostPort} />
                  <CopyAddress label="IPv6" value={network.externalV6} port={hostPort} />
                  <p className="hint">Copy gives a link: paste it into Discord or an email, and a click opens the table in your players' browsers. On this computer: {tableLink("127.0.0.1", hostPort)}</p>
                </details>
                <div className="play-row">
                  {!canHost ? <p className="hint">Hosting runs in the Maelstrom VTT app.</p> : null}
                  <button type="submit" className="play-button grand" data-action="play" disabled={busy || !canHost || (!lanOn && !cloudOn)}>
                    {busy ? "Raising the table…" : "Play"}
                  </button>
                </div>
                {alertLine}
              </form>
            ) : (
              <form key={`create-${beckon}`} className={beckon ? "campaign-create glass rise beckon" : "campaign-create glass rise"} data-form="create" onSubmit={(event) => void createCampaign(event)}>
                <h2>Begin a new campaign</h2>
                <label className="field">
                  <span>Name</span>
                  <input ref={newName} name="new-campaign" placeholder="The Keep on the Borderlands" aria-label="New campaign name" maxLength={80} required />
                </label>
                <div className="field">
                  <span className="ruleset-head">
                    Ruleset
                    {RULESETS.length > 9 ? <input className="ruleset-search" aria-label="Find a ruleset" placeholder="Find a ruleset…" value={rulesetQuery} onChange={(event) => setRulesetQuery(event.target.value)} /> : null}
                  </span>
                  <input type="hidden" name="new-ruleset" value={ruleset} />
                  <div className="ruleset-tiles" role="radiogroup" aria-label="Ruleset">
                    {rulesetsShown.map((item) => (
                      <button
                        key={item.name}
                        type="button"
                        role="radio"
                        aria-checked={ruleset === item.name}
                        className={ruleset === item.name ? "ruleset-tile on" : "ruleset-tile"}
                        data-ruleset={item.name}
                        title={item.blurb}
                        onClick={() => setRuleset(item.name)}
                      >
                        <RulesetEmblem name={item.name} picture={rulesetLogos[emblemKey(item.name)]} />
                        <span className="ruleset-words">
                          <strong>{shownName(item.name)}</strong>
                          <small>{item.blurb}</small>
                        </span>
                      </button>
                    ))}
                    {rulesetsShown.length === 0 ? <p className="hint">No ruleset by that name.</p> : null}
                  </div>
                  {installed ? (
                    <p className="hint" data-installed-games={installed.length}>
                      Games appear here when their books are installed: put a game&apos;s packs in Documents/Kraken VTT/Packs (each game in its own folder), then come back to this window.
                    </p>
                  ) : null}
                  {chosen ? (
                    <p className="ruleset-about" data-ruleset-about={chosen.name}>
                      <b>{shownName(chosen.name)}.</b> {chosen.blurb}
                    </p>
                  ) : null}
                </div>
                <button type="submit" className="play-button grand" data-action="create">
                  Create campaign
                </button>
                {alertLine}
              </form>
            )}
          </section>
        </main>
      )}
    </div>
  );
}
