// The GM's Getting started checklist (a card docked bottom right, beside the
// sidebar, never a modal) and the guided tour of the table. The steps tick
// themselves from the table's real state (src/ui/firstRun.ts) and stay ticked,
// kept per campaign in the GM's own settings. The agent's kraken_getting_started
// does what the card's buttons do.
import { useEffect, useId, useLayoutEffect, useRef, useState, useSyncExternalStore } from "react";
import type { Session } from "../session/useSession";
import { diceStore } from "../dice/diceStore";
import { agentCommands } from "./agentCommands";
import { Icon } from "./icons";
import { showPopoverSafe } from "./popoverSafe";
import { checklist, factsOf, keep, keepPlayer, PLAYER_KEY, PLAYER_STEP_IDS, PLAYER_TOUR, playerChecklist, playerFactsOf, STEP_IDS, TOUR, type FirstRunStep, type PlayerStep, type TourStop } from "./firstRun";

const STEP_ICON: Record<FirstRunStep, string> = { campaign: "save", book: "package", map: "map", invite: "players", character: "character", fight: "combat", dice: "d20" };

export function GettingStarted({ session, mapOpen }: { session: Session; mapOpen: boolean }) {
  const settings = useSyncExternalStore(diceStore.subscribe, diceStore.settings);
  const campaign = session.hostInfo?.campaignId ?? "";
  const facts = factsOf({
    hosting: session.role === "dm" && Boolean(session.hostInfo),
    activeBooks: session.bookShelf.active.length,
    mapOpen,
    players: session.players,
    records: Object.values(session.records),
    combatRound: session.combat.round,
    chat: session.chat,
  });
  const state = checklist(facts, settings.firstRun?.[campaign]);
  const [tour, setTour] = useState<number | null>(null);
  const titleId = useId();
  const save = (change: Parameters<typeof keep>[1]) => {
    if (!campaign) return;
    const all = diceStore.settings().firstRun ?? {};
    diceStore.update({ firstRun: { ...all, [campaign]: keep(all[campaign], change) } });
  };
  // A step done now is kept (a fight that ends does not untick it); written only when something new is done.
  const added = state.added.join(",");
  useEffect(() => {
    if (campaign && added) save({ done: added.split(",") });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [campaign, added]);

  // The agent: read the steps, show or close the card, tick a step, run the tour.
  const live = useRef({ state, save, campaign, tour });
  live.current = { state, save, campaign, tour };
  useEffect(
    () =>
      agentCommands.register("getting-started", (command) => {
        if (command.kind !== "getting-started") return null;
        const { state: now, save: keepIt, campaign: id } = live.current;
        if (!id) throw new Error("No campaign is being hosted.");
        const steps = () => Object.fromEntries(live.current.state.steps.map((step) => [step.id, step.done]));
        if (command.action === "state") {
          const stop = live.current.tour;
          return { campaign: id, visible: now.visible, allDone: now.allDone, steps: steps(), tour: stop === null ? null : { stop: stop + 1, id: TOUR[stop].id } };
        }
        if (command.action === "open" || command.action === "dismiss") {
          keepIt({ hidden: command.action === "dismiss" });
          return { visible: command.action === "open" };
        }
        if (command.action === "tick") {
          if (!(STEP_IDS as string[]).includes(command.step ?? "")) throw new Error(`Which step? ${STEP_IDS.join(", ")}.`);
          keepIt({ tick: command.step as FirstRunStep });
          return { ticked: command.step };
        }
        if (command.action === "tour") {
          const stop = command.stop ?? 0;
          if (!Number.isInteger(stop) || stop < 0 || stop >= TOUR.length) throw new Error(`stop is 1 to ${TOUR.length}.`);
          setTour(stop);
          return { tour: TOUR[stop].id, stop: stop + 1, of: TOUR.length };
        }
        setTour(null);
        return { tour: "closed" };
      }),
    [],
  );

  const openWindow = (window: string) => void agentCommands.run({ kind: "windows", action: "open", window }).catch(() => undefined);
  const info = session.hostInfo;
  const address = info ? `http://${info.lan && info.addresses[0] ? info.addresses[0] : "127.0.0.1"}:${info.port}` : "";
  const doneCount = state.done.length;

  return (
    <>
      {state.visible ? (
        <aside className="getting-started" aria-labelledby={titleId} data-getting-started={state.allDone ? "done" : "open"}>
          <header className="gs-head">
            <h2 id={titleId}>Getting started</h2>
            <span className="gs-count" title={`${doneCount} of ${STEP_IDS.length} steps done`}>
              {doneCount}/{STEP_IDS.length}
            </span>
            <button type="button" className="gs-icon" data-action="getting-started-tour" title="Take the tour: the sidebar, the map, chat and dice, combat, the party and Settings" aria-label="Take the tour" onClick={() => setTour(0)}>
              <Icon name="play" size={15} />
            </button>
            <button type="button" className="gs-icon" data-action="getting-started-close" title="Close the checklist (Settings > Table & Tools shows it again)" aria-label="Close the checklist" onClick={() => save({ hidden: true })}>
              <Icon name="close" size={15} />
            </button>
          </header>
          <ol className="gs-steps">
            {state.steps.map((step) => (
              <li key={step.id} className={step.done ? "gs-step done" : "gs-step"} data-step={step.id} data-done={step.done || undefined}>
                <span className="gs-tick" aria-label={step.done ? "Done" : "Not done yet"}>
                  {step.done ? <Icon name="accept" size={13} /> : null}
                </span>
                <span className="gs-text">
                  <span className="gs-label">{step.label}</span>
                  <span className="gs-hint">
                    {step.hint}
                    {step.id === "invite" && address ? (
                      <>
                        {" "}
                        <span className="secret">{address}</span>
                      </>
                    ) : null}
                  </span>
                </span>
                {!step.done && step.byHand ? (
                  <button type="button" className="gs-icon" data-action={`getting-started-tick-${step.id}`} title="Tick it: they have the address" aria-label={`Mark "${step.label}" done`} onClick={() => save({ tick: step.id })}>
                    <Icon name="accept" size={15} />
                  </button>
                ) : null}
                <button
                  type="button"
                  className="gs-icon gs-go"
                  data-action={`getting-started-${step.id}`}
                  title={step.button}
                  aria-label={step.button}
                  onClick={() => (step.tour !== undefined ? setTour(step.tour) : step.window ? openWindow(step.window) : undefined)}
                >
                  <Icon name={STEP_ICON[step.id]} size={15} />
                </button>
              </li>
            ))}
          </ol>
          {state.allDone ? <p className="gs-all-done">All done. Have a good game.</p> : null}
        </aside>
      ) : null}
      {tour !== null ? <Tour stops={TOUR} at={tour} setAt={setTour} onClose={() => setTour(null)} /> : null}
    </>
  );
}

const PLAYER_ICON: Record<PlayerStep, string> = { character: "character", token: "map", roll: "d20", chat: "chat", look: "settings" };

// A player's own Getting started: a card of player steps (never the GM's: those are the GM's to do) and a tour of
// what a player has. Ticks itself from what this player has done, kept in their own settings (PLAYER_KEY).
export function PlayerGettingStarted({ session, foregroundBusy = false }: { session: Session; foregroundBusy?: boolean }) {
  const settings = useSyncExternalStore(diceStore.subscribe, diceStore.settings);
  const me = session.players.find((seat) => seat.id === session.selfId)?.name ?? "";
  const facts = playerFactsOf({ me, records: Object.values(session.records), tokens: session.map.tokens, chat: session.chat, themeOverride: settings.themeOverride });
  const state = playerChecklist(facts, settings.firstRun?.[PLAYER_KEY]);
  const [tour, setTour] = useState<number | null>(null);
  const [narrow, setNarrow] = useState(() => (typeof window !== "undefined" ? window.innerWidth <= 620 : false));
  const [pillExpanded, setPillExpanded] = useState(false);
  useEffect(() => {
    const onResize = () => setNarrow(window.innerWidth <= 620);
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);
  useEffect(() => {
    if (!foregroundBusy) setPillExpanded(false);
  }, [foregroundBusy]);
  const titleId = useId();
  const save = (change: Parameters<typeof keepPlayer>[1]) => {
    const all = diceStore.settings().firstRun ?? {};
    diceStore.update({ firstRun: { ...all, [PLAYER_KEY]: keepPlayer(all[PLAYER_KEY], change) } });
  };
  const added = state.added.join(",");
  useEffect(() => {
    if (me && added) save({ done: added.split(",") });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [me, added]);
  // Settings > You: show the card again, or take the tour.
  const live = useRef({ state, save, tour });
  live.current = { state, save, tour };
  useEffect(
    () =>
      agentCommands.register("player-getting-started", (command) => {
        if (command.kind !== "player-getting-started") return null;
        const now = live.current;
        if (command.action === "state") return { visible: now.state.visible, allDone: now.state.allDone, steps: Object.fromEntries(now.state.steps.map((step) => [step.id, step.done])), tour: now.tour === null ? null : PLAYER_TOUR[now.tour].id };
        if (command.action === "open" || command.action === "dismiss") {
          now.save({ hidden: command.action === "dismiss" });
          return { visible: command.action === "open" };
        }
        if (command.action === "tour") {
          const stop = command.stop ?? 0;
          if (!Number.isInteger(stop) || stop < 0 || stop >= PLAYER_TOUR.length) throw new Error(`stop is 1 to ${PLAYER_TOUR.length}.`);
          setTour(stop);
          return { tour: PLAYER_TOUR[stop].id };
        }
        setTour(null);
        return { tour: "closed" };
      }),
    [],
  );
  const openWindow = (window: string) => void agentCommands.run({ kind: "windows", action: "open", window }).catch(() => undefined);
  const doneCount = state.done.length;
  const collapseToPill = narrow && foregroundBusy && !pillExpanded;
  return (
    <>
      {state.visible && collapseToPill ? (
        <button
          type="button"
          className="getting-started-pill"
          data-getting-started="pill"
          data-player-start=""
          aria-label={`Show Getting started checklist (${doneCount} of ${PLAYER_STEP_IDS.length} done)`}
          onClick={() => setPillExpanded(true)}
        >
          <span>Getting started</span>
          <span className="gs-count">
            {doneCount}/{PLAYER_STEP_IDS.length}
          </span>
        </button>
      ) : state.visible ? (
        <aside className="getting-started" aria-labelledby={titleId} data-getting-started={state.allDone ? "done" : "open"} data-player-start="">
          <header className="gs-head">
            <h2 id={titleId}>Getting started</h2>
            <span className="gs-count" title={`${doneCount} of ${PLAYER_STEP_IDS.length} steps done`}>
              {doneCount}/{PLAYER_STEP_IDS.length}
            </span>
            <button type="button" className="gs-icon" data-action="getting-started-tour" title="Take the tour: the sidebar, the map, chat and dice, your characters, the party and your settings" aria-label="Take the tour" onClick={() => setTour(0)}>
              <Icon name="play" size={15} />
            </button>
            <button type="button" className="gs-icon" data-action="getting-started-close" title="Close the checklist (Settings > You shows it again)" aria-label="Close the checklist" onClick={() => save({ hidden: true })}>
              <Icon name="close" size={15} />
            </button>
          </header>
          <ol className="gs-steps">
            {state.steps.map((step) => (
              <li key={step.id} className={step.done ? "gs-step done" : "gs-step"} data-step={step.id} data-done={step.done || undefined}>
                <span className="gs-tick" aria-label={step.done ? "Done" : "Not done yet"}>
                  {step.done ? <Icon name="accept" size={13} /> : null}
                </span>
                <span className="gs-text">
                  <span className="gs-label">{step.label}</span>
                  <span className="gs-hint">{step.hint}</span>
                </span>
                {!step.done && step.byHand ? (
                  <button type="button" className="gs-icon" data-action={`getting-started-tick-${step.id}`} title="Tick it: done" aria-label={`Mark "${step.label}" done`} onClick={() => save({ tick: step.id })}>
                    <Icon name="accept" size={15} />
                  </button>
                ) : null}
                <button
                  type="button"
                  className="gs-icon gs-go"
                  data-action={`getting-started-${step.id}`}
                  title={step.button}
                  aria-label={step.button}
                  onClick={() => (step.tour !== undefined ? setTour(step.tour) : step.window ? openWindow(step.window) : undefined)}
                >
                  <Icon name={PLAYER_ICON[step.id]} size={15} />
                </button>
              </li>
            ))}
          </ol>
          {state.allDone ? <p className="gs-all-done">All set. Have a good game.</p> : null}
        </aside>
      ) : null}
      {tour !== null ? <Tour stops={PLAYER_TOUR} at={tour} setAt={setTour} onClose={() => setTour(null)} /> : null}
    </>
  );
}

// The tour: one callout at a time, tethered to what it explains (CSS anchor
// positioning; centred when the thing is not on screen), Back, Next and Done.
function Tour({ stops, at, setAt, onClose }: { stops: TourStop[]; at: number; setAt: (stop: number) => void; onClose: () => void }) {
  const [found, setFound] = useState(true);
  const box = useRef<HTMLDivElement>(null);
  const next = useRef<HTMLButtonElement>(null);
  // Focus goes back where it was when the tour ends.
  const returnTo = useRef<HTMLElement | null>(document.activeElement instanceof HTMLElement ? document.activeElement : null);
  const titleId = useId();
  const stop = stops[at];
  const last = at === stops.length - 1;
  // The stop's target carries the tour's anchor (and its highlight) while the stop shows.
  useLayoutEffect(() => {
    const target = stop.targets.map((selector) => document.querySelector<HTMLElement>(selector)).find(Boolean) ?? null;
    target?.setAttribute("data-tour-target", "");
    setFound(Boolean(target));
    return () => target?.removeAttribute("data-tour-target");
  }, [stop]);
  useEffect(() => {
    showPopoverSafe(box.current);
    next.current?.focus();
  }, [at]);
  useEffect(
    () => () => {
      if (returnTo.current?.isConnected) returnTo.current.focus();
    },
    [],
  );
  return (
    <div
      ref={box}
      className={found ? "tour-stop anchored" : "tour-stop"}
      popover="manual"
      role="dialog"
      aria-labelledby={titleId}
      data-tour-stop={stop.id}
      onKeyDown={(event) => {
        if (event.key === "Escape") onClose();
      }}
    >
      <header className="tour-head">
        <h2 id={titleId}>{stop.title}</h2>
        <span className="gs-count">
          {at + 1}/{stops.length}
        </span>
        <button type="button" className="gs-icon" data-action="tour-close" title="End the tour (Esc)" aria-label="End the tour" onClick={onClose}>
          <Icon name="close" size={15} />
        </button>
      </header>
      <p>{stop.text}</p>
      {!found && stop.missing ? <p className="tour-missing">{stop.missing}</p> : null}
      <footer className="tour-foot">
        <button type="button" data-action="tour-back" disabled={at === 0} onClick={() => setAt(at - 1)}>
          Back
        </button>
        <button type="button" ref={next} className="primary" data-action={last ? "tour-done" : "tour-next"} onClick={() => (last ? onClose() : setAt(at + 1))}>
          {last ? "Done" : "Next"}
        </button>
      </footer>
    </div>
  );
}
