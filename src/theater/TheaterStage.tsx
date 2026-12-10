import { lazy, Suspense, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import type { Session } from "../session/useSession";
import { diceStore } from "../dice/diceStore";
import { combatVfxPrefs } from "../table/combatVfxPrefs";
import { Icon } from "../ui/icons";
import { moodStyleOf, type TheaterAct } from "./theaterData";
import "./theater.css";

const Weather = lazy(() => import("../table/Weather").then((m) => ({ default: m.Weather })));

// Resolve an Act's backdrop into either a CSS image URL or gradient mood string.
export function resolveActBackdrop(session: Session, act: TheaterAct): { imageUrl: string; gradient: string } {
  const mood = moodStyleOf(act.backdropMood);
  if (act.backdropKind === "wallpaper" && act.backdropId) {
    return { imageUrl: session.decalUrl(act.backdropId, "wallpaper"), gradient: mood.css };
  }
  if (act.backdropKind === "image" && act.backdropId) {
    return { imageUrl: session.recordArtUrl(act.backdropId), gradient: mood.css };
  }
  if (act.backdropKind === "picture" && act.backdropId && act.backdropId.includes("|")) {
    const [book, ...rest] = act.backdropId.split("|");
    return { imageUrl: session.bookUrl("picture", book, rest.join("|")), gradient: mood.css };
  }
  return { imageUrl: "", gradient: mood.css };
}

const STATIC_CAMERA = { x: 0, y: 0, scale: 1 };

export function TheaterStage({
  session,
  hasMapOpen,
  previewActId,
  onClearPreview,
  onOpenDirector,
  onDropToBattleMap,
}: {
  session: Session;
  hasMapOpen: boolean;
  previewActId: string | null;
  onClearPreview: () => void;
  onOpenDirector: () => void;
  onDropToBattleMap: (act: TheaterAct) => void;
}) {
  const gm = session.role === "dm";
  const theater = session.theater;
  const diceSettings = useSyncExternalStore(diceStore.subscribe, diceStore.settings);
  // Subscribe to hardware/local VFX preferences so weather & motion toggles react immediately.
  useSyncExternalStore(combatVfxPrefs.subscribe, combatVfxPrefs.get);

  const stageDisplayLocal = diceSettings.stageDisplayLocal || "show";
  const isPreview = Boolean(gm && previewActId);

  const { act, isLanding } = useMemo(() => {
    if (isPreview && previewActId) {
      const found = theater.acts.find((a) => a.id === previewActId) ?? null;
      return { act: found, isLanding: false };
    }
    if (theater.activeActId) {
      const found = theater.acts.find((a) => a.id === theater.activeActId) ?? null;
      return { act: found, isLanding: false };
    }
    if (theater.landingEnabled && theater.landingActId && !hasMapOpen) {
      const found = theater.acts.find((a) => a.id === theater.landingActId) ?? null;
      return { act: found, isLanding: Boolean(found) };
    }
    return { act: null, isLanding: false };
  }, [isPreview, previewActId, theater.acts, theater.activeActId, theater.landingEnabled, theater.landingActId, hasMapOpen]);

  // Title card flash whenever a live Act launches (not on landing scene).
  const [titleFlashKey, setTitleFlashKey] = useState<string>("");
  const lastLiveRef = useRef<string>("");
  useEffect(() => {
    if (!act || isLanding || isPreview || !act.titleCard) return;
    const stamp = `${act.id}:${theater.liveAt}`;
    if (lastLiveRef.current === stamp) return;
    lastLiveRef.current = stamp;
    setTitleFlashKey(stamp);
    const timer = window.setTimeout(() => setTitleFlashKey(""), 4300);
    return () => window.clearTimeout(timer);
  }, [act, isLanding, isPreview, theater.liveAt]);

  if (!act) return null;

  // Player chose to hide Stage visuals on their own screen — leave a tiny unobtrusive restore chip.
  if (!isPreview && stageDisplayLocal === "hide") {
    return (
      <div className="theater-control-pill" data-theater-pill="hidden">
        <span className={`live-dot${isLanding ? " landing" : ""}`} />
        <span>{act.name} (hidden)</span>
        <button type="button" className="ghost" data-action="stage-local-show" onClick={() => diceStore.update({ stageDisplayLocal: "show" })}>
          Show stage
        </button>
      </div>
    );
  }

  const { imageUrl, gradient } = resolveActBackdrop(session, act);
  const weatherOn = act.weather.type !== "none" && combatVfxPrefs.stageWeatherEnabled();
  const motionOn = act.kenBurns && combatVfxPrefs.stageMotionEnabled();
  const extraDim = stageDisplayLocal === "dim" ? 0.28 : 0;
  const dimAlpha = Math.min(0.88, Math.max(0, (act.dim ?? 0.32) + extraDim));
  const vignetteAlpha = Math.min(1, Math.max(0, act.vignette ?? 0.55));
  const visibleCast = theater.showCast ? (act.spotlight ?? []).filter((m) => m.visible) : [];

  return (
    <>
      <div className="theater-stage" data-theater-stage={act.id} data-theater-mode={isPreview ? "preview" : isLanding ? "landing" : "live"}>
        <div
          className={["theater-backdrop-wrap", act.backdropFit === "contain" ? "fit-contain" : "", motionOn && act.backdropFit !== "contain" ? "ken-burns" : ""].filter(Boolean).join(" ")}
          style={{ backgroundImage: imageUrl ? `url("${imageUrl}")` : gradient }}
        />
        <div className="theater-scrim" style={{ background: `rgba(8, 10, 15, ${dimAlpha.toFixed(2)})` }} />
        <div
          className="theater-vignette"
          style={{ background: `radial-gradient(ellipse at center, transparent 36%, rgba(4, 5, 9, ${(vignetteAlpha * 0.88).toFixed(2)}) 100%)` }}
        />
        {weatherOn ? (
          <div className="theater-weather">
            <Suspense fallback={null}>
              <Weather type={act.weather.type} intensity={act.weather.intensity} direction={act.weather.direction} camera={STATIC_CAMERA} />
            </Suspense>
          </div>
        ) : null}

        <div className="theater-header" data-theater-header>
          <span className="theater-header-badge">
            {isPreview ? "Stage Preview (GM only)" : isLanding ? "Campaign Landing" : "Scene Stage"}
          </span>
          <h2>{act.name}</h2>
          {act.subtitle ? <p>{act.subtitle}</p> : null}
        </div>

        {titleFlashKey ? (
          <div key={titleFlashKey} className="theater-title-card" aria-hidden="true">
            <div className="theater-title-card-inner">
              <h1>{act.name}</h1>
              {act.subtitle ? <p>{act.subtitle}</p> : null}
            </div>
          </div>
        ) : null}

        {visibleCast.length > 0 ? (
          <div className="theater-cast-tray" data-theater-cast>
            {visibleCast.map((member) => {
              const artUrl = member.recordId
                ? session.recordArtUrl(member.recordId, "portrait")
                : member.art || "";
              const initials = member.name
                .split(/\s+/)
                .map((w) => w[0])
                .join("")
                .slice(0, 2)
                .toUpperCase();
              return (
                <button
                  key={member.id}
                  type="button"
                  className={["theater-cast-card", member.speaking ? "speaking" : "", gm && !isPreview ? "interactive" : ""].filter(Boolean).join(" ")}
                  data-cast-member={member.name}
                  title={gm && !isPreview ? `${member.name}: click to toggle active speaker highlight` : member.name}
                  onClick={() => {
                    if (gm && !isPreview) session.theaterCommand({ action: "speak-cast", actId: act.id, castId: member.id });
                  }}
                >
                  {member.speaking ? <span className="theater-cast-speaking-tag">Speaking</span> : null}
                  <span className="theater-cast-portrait">
                    {artUrl ? (
                      <img src={artUrl} alt="" onError={(e) => { e.currentTarget.style.display = "none"; }} />
                    ) : (
                      <span className="theater-cast-initials">{initials}</span>
                    )}
                  </span>
                  <span className="theater-cast-name">{member.name}</span>
                  {member.title ? <span className="theater-cast-role">{member.title}</span> : null}
                </button>
              );
            })}
          </div>
        ) : null}
      </div>

      <div className="theater-control-pill" data-theater-pill={isPreview ? "preview" : isLanding ? "landing" : "live"}>
        <span className={`live-dot${isLanding ? " landing" : ""}`} />
        <span>{isPreview ? `Preview: ${act.name}` : act.name}</span>
        {gm ? (
          <>
            {isPreview ? (
              <button type="button" className="ghost" onClick={onClearPreview}>
                Close preview
              </button>
            ) : (
              <>
                {act.linkedMap || !isLanding ? (
                  <button type="button" className="ghost" data-action="stage-battle-map" title="End stage and jump to battle map" onClick={() => onDropToBattleMap(act)}>
                    <Icon name="map" size={13} /> Battle map
                  </button>
                ) : null}
                <button type="button" className="ghost" data-action="stage-open-director" onClick={onOpenDirector}>
                  Director
                </button>
                {!isLanding ? (
                  <button type="button" className="ghost" data-action="stage-end-live" onClick={() => session.theaterCommand({ action: "stop" })}>
                    End stage
                  </button>
                ) : null}
              </>
            )}
          </>
        ) : (
          <>
            <button
              type="button"
              className="ghost"
              data-action="stage-local-dim"
              title="Toggle dimmer stage contrast so open windows are easier to read"
              onClick={() => diceStore.update({ stageDisplayLocal: stageDisplayLocal === "dim" ? "show" : "dim" })}
            >
              {stageDisplayLocal === "dim" ? "Normal" : "Dim"}
            </button>
            <button
              type="button"
              className="ghost"
              data-action="stage-local-hide"
              title="Hide the Theater Stage on your screen only (saved for your account)"
              onClick={() => diceStore.update({ stageDisplayLocal: "hide" })}
            >
              Hide
            </button>
          </>
        )}
      </div>
    </>
  );
}
