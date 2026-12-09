import castlescrusades from "../assets/ruleset-crests/castlescrusades.webp";
import dd5e from "../assets/ruleset-crests/dd5e.webp";
import dd35e from "../assets/ruleset-crests/dd35e.webp";
import add2e from "../assets/ruleset-crests/add2e.webp";
import traveller from "../assets/ruleset-crests/traveller.webp";
import descendingdarkness from "../assets/ruleset-crests/descendingdarkness.webp";
import apeiraastra from "../assets/ruleset-crests/apeiraastra.webp";
import ironsworn from "../assets/ruleset-crests/ironsworn.webp";
import starforged from "../assets/ruleset-crests/starforged.webp";
import cairn from "../assets/ruleset-crests/cairn.webp";
import basicfantasy from "../assets/ruleset-crests/basicfantasy.webp";
import fatecore from "../assets/ruleset-crests/fatecore.webp";
import fateaccelerated from "../assets/ruleset-crests/fateaccelerated.webp";
import forgedinthedark from "../assets/ruleset-crests/forgedinthedark.webp";
import pfrpg from "../assets/ruleset-crests/pfrpg.webp";
import ddbecmi from "../assets/ruleset-crests/ddbecmi.webp";
import ddbecmibasic from "../assets/ruleset-crests/ddbecmibasic.webp";
import ddbecmiexpert from "../assets/ruleset-crests/ddbecmiexpert.webp";
import ddbecmicompanion from "../assets/ruleset-crests/ddbecmicompanion.webp";
import ddbecmimaster from "../assets/ruleset-crests/ddbecmimaster.webp";
import ddbecmiimmortals from "../assets/ruleset-crests/ddbecmiimmortals.webp";
import worldbuilding from "../assets/ruleset-crests/worldbuilding.webp";

// A ruleset's emblem on the campaign screen: the GM's own picture for it, if
// they put one in their data folder (assets/rulesets, named as the ruleset:
// "D&D 3.5E.png"), else Maelstrom's painted medallion crest for that ruleset,
// else a brass initials medallion for custom third-party games.

// The ruleset's name as a file's: letters and digits only ("D&D 3.5E" -> "dd35e").
export const emblemKey = (name: string) => name.toLowerCase().replace(/[^a-z0-9]/g, "");

const CRESTS: Record<string, string> = {
  castlescrusades,
  dd5e,
  dd35e,
  add2e,
  traveller,
  descendingdarkness,
  apeiraastra,
  ironsworn,
  starforged,
  cairn,
  basicfantasy,
  fatecore,
  fate: fatecore,
  fateaccelerated,
  forgedinthedark,
  pfrpg,
  packpfrpg: pfrpg,
  pathfinder: pfrpg,
  pathfinder1e: pfrpg,
  ddbecmi,
  ddbecmifamily: ddbecmi,
  ddbecmibasic,
  ddbecmiexpert,
  ddbecmicompanion,
  ddbecmimaster,
  ddbecmiimmortals,
  worldbuilding,
};

export function RulesetEmblem({ name, picture, size = 48 }: { name: string; picture?: string; size?: number }) {
  if (picture) return <img className="ruleset-emblem own" src={picture} alt="" width={size} height={size} draggable={false} />;
  const key = emblemKey(name);
  const crest = CRESTS[key] ?? CRESTS[key.replace(/^pack/, "")];
  if (crest) {
    return <img className="ruleset-emblem crest-art" src={crest} alt="" width={size} height={size} draggable={false} />;
  }
  const letters = name
    .split(/[^A-Za-z0-9]+/)
    .filter(Boolean)
    .map((word) => word[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();
  return (
    <svg className="ruleset-emblem" viewBox="0 0 40 40" width={size} height={size} aria-hidden="true">
      <circle cx="20" cy="20" r="18.5" className="emblem-ring" />
      <circle cx="20" cy="20" r="16" className="emblem-inner" />
      <g className="emblem-glyph">
        <text x="20" y="24.5" textAnchor="middle">
          {letters}
        </text>
      </g>
    </svg>
  );
}
