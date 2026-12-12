import { useEffect, useState, useSyncExternalStore } from "react";
import { dicePacks } from "../../dice/dicePacks";
import { D66_SIDES, PRESETS, type DiceLook } from "../../dice/diceStore";

export const TRAY = [4, 6, 8, 10, 12, 20, 100];

// FG's right-click on a tray die: roll that many of it at once.
export const MANY = [20, 15, 10, 5, 4, 3, 2];

// Dice with no shape of their own (FG's Custom Dice): rolled in chat.
export const CUSTOM = [2, 3, 16, 30, D66_SIDES];

// FG's modifier box: quick values on a right-click.
export const QUICK = [10, 5, 4, 3, 2, 1, -1, -2, -3, -4, -5, -10];

// The tray's dice drawn in 3D in this seat's set (three.js loads for it), plus gentle
// idle background pre-warming of dice set thumbnails so the Dice picker opens smoothly.
export function useTrayArt(look: DiceLook) {
  const [art, setArt] = useState<Record<number, string>>({});
  const packRev = useSyncExternalStore(dicePacks.subscribe, dicePacks.version);
  const packs = useSyncExternalStore(dicePacks.subscribe, dicePacks.list);
  const key = `${packRev}|${JSON.stringify(look)}`;
  useEffect(() => {
    const controller = new AbortController();
    import("../../dice/trayArt")
      .then(({ peekTray, renderTray }) => {
        const cached = peekTray(look);
        if (Object.keys(cached).length > 0 && !controller.signal.aborted) setArt(cached);
        return renderTray(look, {
          signal: controller.signal,
          onProgress: (partial) => !controller.signal.aborted && setArt(partial),
        });
      })
      .then((pictures) => !controller.signal.aborted && setArt(pictures))
      .catch(() => !controller.signal.aborted && setArt({}));
    return () => controller.abort();
    // The look is compared by value.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  // Gentle background pre-warmer: waits until the table is settled and renders 1 die per idle tick
  // (pausing during rolls, hidden tabs, or open Dice picker) so opening Dice feels instant.
  const warmKey = `${packRev}|${packs.map((pack) => `${pack.id}:${pack.sets.length}`).join(",")}`;
  useEffect(() => {
    let stop: (() => void) | null = null;
    let cancelled = false;
    const looks: DiceLook[] = [...PRESETS, ...packs.flatMap((pack) => pack.sets)].map(({ name: _name, family: _family, ...item }: { name?: string; family?: string } & DiceLook) => ({
      ...item,
      pips: Boolean(item.pips),
    }));
    void import("../../dice/trayArt").then(({ warmDiceArt }) => {
      if (cancelled) return;
      stop = warmDiceArt(looks, { initialDelayMs: 4500 });
    });
    return () => {
      cancelled = true;
      stop?.();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [warmKey]);
  return art;
}
