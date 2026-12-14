import { useState } from "react";
import type { Session } from "../session/useSession";
import { rulesetFor } from "../../shared/rulesets/registry.mjs";
import { RestButtons, type CustomRestDecl } from "./RestButtons";
import "./bookkeeping.css";

// Rest the party (the GM's, on the party sheet and under the combat tracker once the fight is over):
// every member takes the game's short or long rest, and the calendar moves on by it.
export function RestParty({ session, className = "party-rest" }: { session: Session; className?: string }) {
  const bkDecl = rulesetFor(session.ruleset ?? "").bookkeeping as { rest?: { short?: unknown; long?: unknown }; rests?: CustomRestDecl[] } | undefined;
  const rests = bkDecl?.rest;
  const customRests = bkDecl?.rests ?? [];
  const [line, setLine] = useState("");
  if ((!rests && customRests.length === 0) || session.role !== "dm") return null;
  return (
    <div className={className} data-part="rest-party">
      <RestButtons session={session} rests={rests} customRests={customRests} party onError={setLine} onDone={setLine} />
      {line ? (
        <p className="hint" role="status">
          {line}
        </p>
      ) : null}
    </div>
  );
}
