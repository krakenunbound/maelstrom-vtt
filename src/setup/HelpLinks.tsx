import { useState } from "react";
import { Icon } from "../ui/icons";
import { ReleaseNotes } from "./ReleaseNotes";
import { LicensesDialog } from "../ui/Licenses";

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
export function HelpLinks() {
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
