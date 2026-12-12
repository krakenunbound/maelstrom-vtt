import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import type { Session, TableRecord } from "../session/useSession";
import { Icon } from "../ui/icons";
import { cardsFor, SCHOOLS } from "../../shared/cards/cards.mjs";
import { cardsStore } from "./cardsStore";
import { useWindows } from "../ui/Windows";
import { cssRect } from "../ui/pageZoom";
import "./cards.css";

// Ability cards: a character's spells and weapons laid out as cards, the way
// some tables use printed spell cards. Click a card to turn it over (its text,
// Cast or Attack); drag it onto a creature's token to target it and use it.
// A spell card goes grey and tips over when no slot of its level is left;
// A long rest (the GM's, from the party sheet) stands them all up again. The cards only show the sheet.

export type Card = ReturnType<typeof cardsFor>[number];
import { ACTION_DRAG } from "../effects/drops";
export const CARD_DRAG = "application/x-kraken-card";
const SPARK_COUNT = 14;
// The cards' pictures: a weapon's by its kind (shared/cards weaponKind), a spell's by its school
// (school-<school>), the rest by their artKey (potion, feature-divine, asset-companion...).
const WEAPON_ART = Object.fromEntries(
  Object.entries(import.meta.glob("../assets/cards/*.webp", { eager: true, query: "?url", import: "default" }) as Record<string, string>).map(([file, url]) => [file.replace(/^.*\/|\.webp$/g, ""), url]),
);

function useMine(session: Session) {
  const me = session.players.find((seat) => seat.id === session.selfId)?.name ?? "";
  const gm = session.role === "dm";
  return Object.values(session.records)
    .filter((record) => record.type === "character" && (gm || (me !== "" && record.owner === me)))
    .sort((a, b) => a.name.localeCompare(b.name));
}

// The cards on their character's sheet (its Cards tab, for whoever turned cards on): the hand there,
// docked; Undock lifts it into a window of its own (moved anywhere on the table, or popped out of the
// app); while it is out, the tab says so and docks it back.
export function CardsTab({ session, character }: { session: Session; character: TableRecord }) {
  const windows = useWindows();
  const settings = useSyncExternalStore(cardsStore.subscribe, cardsStore.settings);
  const out = windows.windows.find((item) => item.kind === "cards" && item.payload === character.id);
  if (out)
    return (
      <div className="cards-docked-out" data-cards-out={character.id}>
        <p className="hint">{character.name}'s cards are in a window of their own.</p>
        <span className="cc-inline">
          <button type="button" data-action="cards-show" onClick={() => windows.focus(out.key)}>
            Show them
          </button>
          <button type="button" data-action="cards-dock" title="Back on this tab" onClick={() => windows.close(out.key)}>
            <Icon name="dock" size={14} /> Dock them here
          </button>
        </span>
      </div>
    );
  return (
    <div className={`cards-window cards-on-sheet layout-${settings.layout}${settings.effects ? "" : " still"}`} data-cards={character.id}>
      <header className="cards-bar">
        <b>Cards</b>
        <span className="cards-bar-gap" />
        <button type="button" className="ghost" data-action="cards-layout" title="Lay the cards out in rows, or fan them as a hand" onClick={() => cardsStore.set({ layout: settings.layout === "fan" ? "spread" : "fan" })}>
          {settings.layout === "fan" ? "Spread" : "Fan"}
        </button>
        <button type="button" className="ghost" data-action="cards-undock" title="Undock: the cards in a window of their own, to put anywhere on the table (or out of the app with its pop-out)" onClick={() => windows.open("cards", `${character.name}'s cards`, character.id)}>
          <Icon name="popout" size={14} /> Undock
        </button>
      </header>
      <Hand key={character.id} session={session} character={character} docked layout={settings.layout} />
    </div>
  );
}

export function CardsWindow({ session, characterId }: { session: Session; characterId?: string }) {
  const characters = useMine(session);
  const windows = useWindows();
  const [chosen, setChosen] = useState(characterId ?? "");
  // Opened again for another character (a sheet's Undock, the agent): that character's hand.
  useEffect(() => {
    if (characterId) setChosen(characterId);
  }, [characterId]);
  const character = characters.find((item) => item.id === chosen) ?? characters[0] ?? null;
  const settings = useSyncExternalStore(cardsStore.subscribe, cardsStore.settings);
  if (!character) return <p className="hint cards-empty">No character of yours to lay out yet.</p>;
  return (
    <div className={`cards-window layout-${settings.layout}${settings.effects ? "" : " still"}`} data-cards={character.id}>
      <header className="cards-bar">
        {characters.length > 1 ? (
          <select aria-label="Whose cards" data-action="cards-character" value={character.id} onChange={(event) => setChosen(event.target.value)}>
            {characters.map((item) => (
              <option key={item.id} value={item.id}>
                {item.name}
              </option>
            ))}
          </select>
        ) : (
          <b>{character.name}</b>
        )}
        <span className="cards-bar-gap" />
        <button type="button" className="ghost" data-action="cards-layout" title="Lay the cards out in rows, or fan them as a hand" onClick={() => cardsStore.set({ layout: settings.layout === "fan" ? "spread" : "fan" })}>
          {settings.layout === "fan" ? "Spread" : "Fan"}
        </button>
        {characterId ? (
          // Undocked from its sheet: back onto the sheet's Cards tab.
          <button type="button" className="ghost" data-action="cards-dock" title="Dock: back on the character sheet's Cards tab" onClick={() => {
            const self = windows.windows.find((item) => item.kind === "cards" && item.payload === characterId);
            if (self) windows.close(self.key);
          }}>
            <Icon name="dock" size={14} /> Dock
          </button>
        ) : null}
      </header>
      {/* A hand per character: another one's cards never "stand up again" from this one's. */}
      <Hand key={character.id} session={session} character={character} layout={settings.layout} />
    </div>
  );
}

function Hand({ session, character, docked = false, layout = "spread" }: { session: Session; character: TableRecord; docked?: boolean; layout?: "fan" | "spread" }) {
  const spells = useMemo(() => Object.values(session.records).filter((record) => record.type === "spell"), [session.records]);
  const cards = useMemo(() => cardsFor(character.data, spells) as Card[], [character.data, spells]);
  // Cards that just regained color / stood back up (after a rest): either went from spent -> ready,
  // or a stacked spell recovered used copies back to color.
  const prevState = useRef(new Map<string, { spent: boolean; used: number }>());
  const [restored, setRestored] = useState<string[]>([]);
  useEffect(() => {
    const back = cards
      .filter((card) => {
        const before = prevState.current.get(card.id);
        if (!before) return false;
        const usedNow = card.copies?.used ?? 0;
        return (before.spent && !card.spent) || usedNow < before.used;
      })
      .map((card) => card.id);
    prevState.current = new Map(cards.map((card) => [card.id, { spent: card.spent, used: card.copies?.used ?? 0 }]));
    if (back.length > 0) setRestored(back);
  }, [cards]);
  // Separate timer effect so subsequent record updates (e.g. another PC resting or rations saving)
  // never cancel the cleanup and leave cards stuck with `forwards` rotateY(0deg).
  useEffect(() => {
    if (restored.length === 0) return;
    const timer = window.setTimeout(() => setRestored([]), 650 + restored.length * 90);
    return () => window.clearTimeout(timer);
  }, [restored]);
  if (cards.length === 0) return <p className="hint cards-empty">{character.name} has nothing to lay out as cards yet.</p>;
  return <HandGroups session={session} character={character} cards={cards} restored={restored} docked={docked} layout={layout} />;
}

// The tab last chosen, kept on this screen (a group a character lacks shows All).
const TAB_KEY = "kraken-cards-tab";
function readTab() {
  try {
    return window.localStorage.getItem(TAB_KEY) || "All";
  } catch {
    return "All";
  }
}
function HandGroups({ session, character, cards, restored, docked = false, layout = "spread" }: { session: Session; character: TableRecord; cards: Card[]; restored: string[]; docked?: boolean; layout?: "fan" | "spread" }) {
  const [tab, setTab] = useState(readTab);
  const chooseTab = (name: string) => {
    setTab(name);
    try {
      window.localStorage.setItem(TAB_KEY, name);
    } catch {
      /* this sitting only */
    }
  };
  const groups = new Map<string, Card[]>();
  for (const card of cards) {
    const group = "group" in card && card.group ? String(card.group) : card.kind === "weapon" ? "Weapons" : card.level === 0 ? "Cantrips" : `Level ${card.level}`;
    groups.set(group, [...(groups.get(group) ?? []), card]);
  }
  // One group at a time (a tab each, All for the whole hand): a small window keeps its cards big.
  const shown = tab !== "All" && groups.has(tab) ? [[tab, groups.get(tab) ?? []] as const] : [...groups.entries()];
  return (
    <>
      {groups.size > 1 ? (
        <div className="cards-tabs" role="tablist" aria-label="Card groups">
          {["All", ...groups.keys()].map((name) => (
            <button key={name} type="button" role="tab" aria-selected={(groups.has(tab) ? tab : "All") === name} data-cards-tab={name} onClick={() => chooseTab(name)}>
              {name}
              {name !== "All" ? <small>{groups.get(name)?.length}</small> : null}
            </button>
          ))}
        </div>
      ) : null}
    <FitHand docked={docked} layout={layout}>
      {shown.map(([group, list]) => (
        <section key={group} className="cards-row" data-group={group}>
          <h4>
            {group}
            {list[0].pool ? <Pips pool={list[0].pool} higher={list.some((card) => !card.spent && card.slot !== null && card.slot > card.level)} /> : null}
          </h4>
          <div className="cards-row-cards" style={{ ["--count" as string]: list.length }}>
            {list.map((card, index) => (
              <AbilityCard key={card.id} session={session} character={character} card={card} index={index} restoredAt={restored.indexOf(card.id)} />
            ))}
          </div>
        </section>
      ))}
    </FitHand>
    </>
  );
}

// The whole hand in view: as the window opens and whenever it is resized, the cards shrink together (CSS zoom, by
// steps down to a third) until every one fits, and grow back to full size when there is room. A browser without
// zoom scrolls the hand instead, as before.
const CAN_ZOOM = typeof CSS !== "undefined" && CSS.supports?.("zoom", "0.5");
function FitHand({ children, docked = false, layout = "spread" }: { children: React.ReactNode; docked?: boolean; layout?: "fan" | "spread" }) {
  const hand = useRef<HTMLDivElement>(null);
  const inner = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const box = hand.current;
    const content = inner.current;
    if (!box || !content || !CAN_ZOOM) return;
    // On a character sheet's Cards tab in Spread layout, keep cards at full readable size (zoom = 1)
    // wrapping naturally into rows across the tab instead of shrinking into unreadable micro-thumbnails.
    if (docked && layout === "spread") {
      content.style.zoom = "1";
      box.dataset.zoom = "1";
      box.dataset.fits = "false";
      return;
    }
    let frame = 0;
    const minZoom = layout === "spread" ? 0.78 : 0.34;
    const fit = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const style = getComputedStyle(box);
        const padX = (parseFloat(style.paddingLeft) || 0) + (parseFloat(style.paddingRight) || 0);
        const padY = (parseFloat(style.paddingTop) || 0) + (parseFloat(style.paddingBottom) || 0);
        const room = { w: Math.max(0, box.clientWidth - padX), h: Math.max(0, box.clientHeight - padY) };
        let zoom = 1;
        content.style.zoom = "1";
        for (; zoom > minZoom; zoom = Math.round((zoom - 0.04) * 100) / 100) {
          content.style.zoom = String(zoom);
          const size = cssRect(content);
          // A fan's rows may run wider than the box (scrollWidth, in the hand's own zoomed pixels).
          const wide = Math.max(size.width, content.scrollWidth * zoom);
          const tall = Math.max(size.height, content.scrollHeight * zoom);
          if (wide <= room.w + 1 && tall <= room.h + 1) break;
        }
        box.dataset.zoom = String(zoom);
        // All in view: no scrollbar (at the smallest step a hand that still does not fit scrolls).
        const size = cssRect(content);
        box.dataset.fits = String(Math.max(size.width, content.scrollWidth * zoom) <= room.w + 1 && Math.max(size.height, content.scrollHeight * zoom) <= room.h + 1);
      });
    };
    const watch = new ResizeObserver(fit);
    watch.observe(box);
    fit();
    return () => {
      cancelAnimationFrame(frame);
      watch.disconnect();
    };
  }, [children, docked, layout]);
  return (
    <div className="cards-hand" ref={hand}>
      <div className="cards-fit" ref={inner}>
        {children}
      </div>
    </div>
  );
}

// A level's slots. None left but a higher one free: its cards still stand, cast with that slot.
function Pips({ pool, higher }: { pool: { max: number; used: number }; higher: boolean }) {
  return (
    <span className="cards-pips" data-higher={higher ? "yes" : "no"} title={`${Math.max(0, pool.max - pool.used)} of ${pool.max} slots left${higher ? ": a higher slot casts these" : ""}`}>
      {Array.from({ length: pool.max }, (_, i) => (
        <i key={i} className={i < pool.max - pool.used ? "on" : ""} />
      ))}
    </span>
  );
}

const MAX_STACK_LAYERS = 5;

// One card (or a stacked deck of copies when a spell can be cast multiple times before a rest):
// front (picture, name, level), back (its words and what it does), plus peeking corners behind it
// where used copies turn grey and cycle to the back until a rest restores their colour.
export function AbilityCard({ session, character, card, index, restoredAt = -1 }: { session: Session; character: TableRecord; card: Card; index: number; restoredAt?: number }) {
  const [flipped, setFlipped] = useState(false);
  const [casting, setCasting] = useState(0);
  const [cycling, setCycling] = useState(0);
  const [hover, setHover] = useState(false);
  const face = useRef<HTMLDivElement | null>(null);
  const video = useRef<HTMLVideoElement | null>(null);
  const school = SCHOOLS[card.school as keyof typeof SCHOOLS] ?? SCHOOLS.evocation;
  const artKey = "artKey" in card ? String(card.artKey ?? "") : "";
  const still = card.kind === "weapon" ? (WEAPON_ART[card.weaponKind ?? ""] ?? "") : card.art && card.recordId ? session.recordArtUrl(card.recordId, "portrait") : (WEAPON_ART[artKey || `school-${card.school}`] ?? "");
  // Spells and weapons are cast and attacked with; an item is used; the rest are read (and dragged).
  const acts = card.kind === "spell" || card.kind === "weapon";
  const item = "item" in card ? String(card.item ?? "") : "";
  const pending = Boolean(item && session.itemPending(character.id, item));
  const moving = card.art && card.recordId ? session.recordArtUrl(card.recordId, "card") : "";

  const copies = card.kind === "spell" ? card.copies : null;
  const stackTotal = copies && copies.total > 1 ? copies.total : 1;
  const stackUsed = copies ? Math.min(stackTotal, Math.max(0, copies.used)) : card.spent ? 1 : 0;
  const stackLeft = copies ? Math.max(0, copies.left) : card.spent ? 0 : 1;
  // Visible stack layers behind the top card (capped so wide pools stay tidy).
  const visibleLayers = Math.min(stackTotal, MAX_STACK_LAYERS);
  const backCount = Math.max(0, visibleLayers - 1);
  // Active (coloured) cards sit on top; used (greyed-out) copies sit at the back of the stack.
  const activeLayers = card.spent ? 0 : stackLeft > 0 ? Math.min(visibleLayers, Math.max(1, Math.round((stackLeft / stackTotal) * visibleLayers))) : 1;
  const prevUsed = useRef(stackUsed);
  const justCast = useRef(0);
  useEffect(() => {
    if (stackTotal > 1 && stackUsed > prevUsed.current && !card.spent && Date.now() - justCast.current < 2500) {
      setCycling(Date.now());
    }
    prevUsed.current = stackUsed;
  }, [stackTotal, stackUsed, card.spent]);
  useEffect(() => {
    if (!cycling) return;
    const timer = window.setTimeout(() => setCycling(0), 560);
    return () => window.clearTimeout(timer);
  }, [cycling]);

  useEffect(() => {
    if (!casting) return;
    const timer = window.setTimeout(() => setCasting(0), 1400);
    return () => window.clearTimeout(timer);
  }, [casting]);
  // Used from the map (dropped on a token): it flares here too.
  useEffect(() => {
    const onUsed = (event: Event) => {
      if ((event as CustomEvent<string>).detail === card.id) {
        const now = Date.now();
        justCast.current = now;
        setCasting(now);
      }
    };
    const onItemUsed = (event: Event) => {
      const detail = (event as CustomEvent<{ recordId: string; cardId: string }>).detail;
      if (detail.recordId === character.id && detail.cardId === card.id) setCasting(Date.now());
    };
    window.addEventListener("kraken-card-used", onUsed);
    if (item) window.addEventListener("kraken-item-used", onItemUsed);
    return () => {
      window.removeEventListener("kraken-card-used", onUsed);
      window.removeEventListener("kraken-item-used", onItemUsed);
    };
  }, [card.id, character.id, item]);
  // The loop plays only under the pointer, so a hand of cards costs nothing at rest.
  useEffect(() => {
    const element = video.current;
    if (!element) return;
    if (hover) void element.play().catch(() => undefined);
    else element.pause();
  }, [hover]);

  const entry = session.combat.entries.find((item) => item.recordId === character.id);
  const use = (event?: React.MouseEvent) => {
    event?.stopPropagation();
    const now = Date.now();
    justCast.current = now;
    setCasting(now);
    if (card.kind === "spell") session.ct("cast", { recordId: character.id, power: "powerKey" in card && card.powerKey ? String(card.powerKey) : card.name });
    else session.ct("attack", { recordId: character.id, weapon: card.weapon });
  };
  const damage = (event: React.MouseEvent) => {
    event.stopPropagation();
    session.ct("damage-roll", { recordId: character.id, weapon: card.weapon });
  };
  // The foil follows the pointer.
  const onMove = (event: React.PointerEvent) => {
    const box = face.current?.getBoundingClientRect();
    if (!box) return;
    face.current!.style.setProperty("--mx", `${((event.clientX - box.left) / box.width) * 100}%`);
    face.current!.style.setProperty("--my", `${((event.clientY - box.top) / box.height) * 100}%`);
    face.current!.style.setProperty("--tilt-x", `${((event.clientY - box.top) / box.height - 0.5) * -10}deg`);
    face.current!.style.setProperty("--tilt-y", `${((event.clientX - box.left) / box.width - 0.5) * 12}deg`);
  };
  const classes = ["kcard", stackTotal > 1 ? "kcard-stacked" : "", flipped ? "flipped" : "", card.spent ? "spent" : "", casting ? "casting" : "", cycling ? "cycling" : "", card.concentrating ? "concentrating" : "", restoredAt >= 0 ? "restored" : "", hover ? "hover" : ""].filter(Boolean).join(" ");
  return (
    <div
      ref={face}
      className={classes}
      data-card={card.id}
      data-kind={card.kind}
      data-spent={card.spent ? "yes" : "no"}
      data-stack-total={stackTotal}
      data-stack-used={stackUsed}
      data-stack-left={stackLeft}
      style={{ ["--school" as string]: school.color, ["--i" as string]: index, ["--stack-extra" as string]: backCount, ["--rest-delay" as string]: `${Math.max(0, restoredAt) * 90}ms` }}
      role="button"
      tabIndex={0}
      aria-label={`${card.name}${stackTotal > 1 ? ` (${stackLeft} of ${stackTotal} left)` : ""}${card.spent ? " (no slot left)" : ""}: turn over`}
      onClick={() => setFlipped((value) => !value)}
      onContextMenu={(event) => {
        event.preventDefault();
        setFlipped((value) => !value);
      }}
      onKeyDown={(event) => {
        if (event.currentTarget !== event.target) return;
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          setFlipped((value) => !value);
        }
      }}
      onPointerEnter={() => setHover(true)}
      onPointerLeave={() => setHover(false)}
      onPointerMove={onMove}
      draggable={!pending && !(item && session.reconnecting)}
      onDragStart={(event) => {
        event.dataTransfer.setData(
          CARD_DRAG,
          JSON.stringify({
            id: card.id,
            recordId: character.id,
            entryId: entry?.id ?? "",
            kind: card.kind,
            name: card.name,
            powerKey: "powerKey" in card && card.powerKey ? String(card.powerKey) : "",
            slot: card.slot ?? 0,
            weapon: card.weapon ?? "",
            item: "item" in card ? String(card.item ?? "") : "",
            use: "use" in card ? Boolean(card.use) : false,
            spent: Boolean(card.spent),
          }),
        );
        if (card.recordId) event.dataTransfer.setData("text/kraken-slot", JSON.stringify({ kind: "record", record: card.recordId, label: card.name }));
        event.dataTransfer.effectAllowed = "copy";
      }}
    >
      {backCount > 0
        ? Array.from({ length: backCount }, (_, offset) => {
            // Render deepest card first so closer cards sit cleanly above further ones.
            const depth = backCount - offset; // backCount .. 1
            const copySpent = card.spent || depth >= activeLayers;
            return (
              <div
                key={depth}
                className={`kcard-under${copySpent ? " is-spent" : ""}`}
                data-stack-copy={depth}
                data-copy-spent={copySpent ? "yes" : "no"}
                style={{ ["--depth" as string]: depth }}
                aria-hidden="true"
              >
                <div className="kcard-face kcard-under-face">
                  <div className="kcard-art">
                    {still ? <img src={still} alt="" draggable={false} loading="lazy" onError={(event) => (event.currentTarget.style.display = "none")} /> : null}
                  </div>
                </div>
              </div>
            );
          })
        : null}
      {cycling ? (
        <div key={cycling} className={`kcard-cycle-ghost${flipped ? " from-back" : ""}`} aria-hidden="true">
          <div className="kcard-face kcard-under-face">
            <div className="kcard-art">
              {still ? <img src={still} alt="" draggable={false} /> : null}
            </div>
          </div>
        </div>
      ) : null}
      <div className="kcard-inner">
        <div className="kcard-face kcard-front">
          <div className="kcard-art">
            {still ? <img src={still} alt="" draggable={false} loading="lazy" onError={(event) => (event.currentTarget.style.display = "none")} /> : null}
            {moving && hover ? <video ref={video} src={moving} muted loop playsInline onError={(event) => (event.currentTarget.style.display = "none")} /> : null}
            <span className="kcard-glyph">
              <Icon name={school.glyph} size={56} />
            </span>
          </div>
          <span className="kcard-level" title={card.kind === "weapon" ? "Weapon" : card.kind !== "spell" ? school === SCHOOLS.evocation ? "" : card.kind : card.level ? `Level ${card.level}` : "Cantrip"}>
            {card.kind === "weapon" ? <Icon name="combat" size={14} /> : card.kind !== "spell" ? <Icon name={school.glyph} size={14} /> : card.level || "∞"}
          </span>
          {stackTotal > 1 ? (
            <span className={`kcard-stack-badge${stackLeft === 0 ? " empty" : ""}`} data-stack-badge="" title={`${stackLeft} of ${stackTotal} casts left before a rest`}>
              {stackLeft}/{stackTotal}
            </span>
          ) : null}
          {card.concentration ? (
            <span className={`kcard-conc${stackTotal > 1 ? " with-stack" : ""}`} title="Concentration">
              C
            </span>
          ) : null}
          <div className="kcard-title">
            <b>{card.name}</b>
            <small>{card.kind === "weapon" ? card.range : card.kind !== "spell" ? card.castingtime || ("group" in card ? String(card.group ?? "") : "") : `${card.school[0].toUpperCase()}${card.school.slice(1)} · ${card.castingtime || "Action"}`}</small>
          </div>
          <div className="kcard-foil" />
        </div>
        <div className="kcard-face kcard-back">
          <b className="kcard-back-name">{card.name}</b>
          <dl className="kcard-facts">
            {card.castingtime ? (
              <>
                <dt>Time</dt>
                <dd>{card.castingtime}</dd>
              </>
            ) : null}
            {card.range ? (
              <>
                <dt>Range</dt>
                <dd>{card.range}</dd>
              </>
            ) : null}
            {card.duration ? (
              <>
                <dt>Lasts</dt>
                <dd>{card.duration}</dd>
              </>
            ) : null}
          </dl>
          <p className="kcard-text">{card.text || "No description in the books."}</p>
          <div className="kcard-actions">
            {"use" in card && card.use ? (
              <button
                type="button"
                data-action="card-use"
                disabled={pending || Boolean(session.reconnecting)}
                title="Use one (the Supplies count it)"
                onClick={(event) => {
                  event.stopPropagation();
                  void session.consumeItem(character.id, item).then(used => {
                    if (used) setCasting(Date.now());
                  });
                }}
              >
                {pending ? "Waiting…" : "Use"}
              </button>
            ) : !acts ? null : card.kind === "spell" ? (
              <button
                type="button"
                data-action="card-cast"
                disabled={card.spent}
                draggable={!card.spent}
                onDragStart={(event) => {
                  event.stopPropagation();
                  event.dataTransfer.setData(ACTION_DRAG, JSON.stringify({ kind: "cast", recordId: character.id, entryId: entry?.id ?? "", power: "powerKey" in card && card.powerKey ? String(card.powerKey) : card.name, ...(card.slot ? { slot: card.slot } : {}) }));
                  event.dataTransfer.effectAllowed = "copy";
                }}
                title={card.spent ? "No slot of this level left" : card.slot && card.slot > card.level ? `Cast with a level ${card.slot} slot (or drag onto a creature/token)` : "Cast on targets, or drag onto any creature/token"}
                onClick={use}
              >
                Cast
              </button>
            ) : (
              <>
                <button
                  type="button"
                  data-action="card-attack"
                  draggable
                  onDragStart={(event) => {
                    event.stopPropagation();
                    event.dataTransfer.setData(ACTION_DRAG, JSON.stringify({ kind: "attack", recordId: character.id, entryId: entry?.id ?? "", weapon: card.weapon }));
                    event.dataTransfer.effectAllowed = "copy";
                  }}
                  title="Attack targets, or drag onto any creature/token"
                  onClick={use}
                >
                  Attack
                </button>
                <button
                  type="button"
                  data-action="card-damage"
                  draggable
                  onDragStart={(event) => {
                    event.stopPropagation();
                    event.dataTransfer.setData(ACTION_DRAG, JSON.stringify({ kind: "damage", recordId: character.id, entryId: entry?.id ?? "", weapon: card.weapon }));
                    event.dataTransfer.effectAllowed = "copy";
                  }}
                  title="Roll damage on targets, or drag onto any creature/token"
                  onClick={damage}
                >
                  Damage
                </button>
              </>
            )}
            {card.concentrating ? (
              <button
                type="button"
                className="ghost"
                data-action="card-end-concentration"
                title="Stop concentrating on it"
                onClick={(event) => {
                  event.stopPropagation();
                  session.editCharacter(character.id, [{ path: "concentration", value: "" }]);
                }}
              >
                End
              </button>
            ) : null}
          </div>
        </div>
      </div>
      {casting ? (
        <div key={casting} className="kcard-sparks" data-sparks={card.sparks} aria-hidden="true">
          {Array.from({ length: SPARK_COUNT }, (_, i) => (
            <i key={i} style={{ ["--s" as string]: i, ["--x" as string]: `${(i * 37) % 100}%`, ["--d" as string]: `${(i * 53) % 400}ms` }} />
          ))}
        </div>
      ) : null}
    </div>
  );
}
