// Dice packs (Documents/Maelstrom VTT/Dice on the GM's computer): more dice
// sets for every seat, read from the host when a seat joins. A set may wear
// pictures (the "picture" design): those come from the host too, under this
// seat's own token. electron/dicePacks.cjs reads the packs.

import { fullLook, type DiceLook } from "./diceStore";

// family: the class or kind the set is a choice of ("Paladin"); sets of one family show as one tile with choices.
export type DicePackSet = { name: string; family?: string } & DiceLook;
// group: the Dice window group its sets join (one of Maelstrom's, such as Classes, or a group of its own); without
// it, a group named for the pack.
export type DicePack = { id: string; name: string; author: string; description: string; group?: string; sets: DicePackSet[]; problems?: string[] };

let packs: DicePack[] = [];
let conn = { base: "", token: "" };
let rev = 0;
let fetchSeq = 0;
let urlOf: (id: string) => string = () => "";
const listeners = new Set<() => void>();
const images = new Map<string, Promise<HTMLImageElement>>();
const loadedImages = new Map<string, HTMLImageElement>();
let request: AbortController | null = null;

function touch(id: string) {
  const image = loadedImages.get(id);
  if (image) {
    loadedImages.delete(id);
    loadedImages.set(id, image);
  }
  return image;
}

function fetchPacks(base: string, token: string, force: boolean) {
  const seq = ++fetchSeq;
  request?.abort();
  request = new AbortController();
  return fetch(`${base}/dice/packs?token=${token}${force ? "&refresh=1" : ""}`, { cache: "no-store", signal: request.signal })
    .then((response) => (response.ok ? (response.json() as Promise<DicePack[]>) : null))
    .then((list) => {
      if (seq !== fetchSeq || list === null) return packs;
      rev += 1;
      const version = rev;
      urlOf = (id) => (token ? `${base}/dice/file?token=${token}&id=${encodeURIComponent(id)}&v=${version}` : "");
      images.clear();
      loadedImages.clear();
      // Whole looks, as Kraken's own sets are: what a set leaves out is the default (not the last set's).
      packs = (Array.isArray(list) ? list : []).map((pack) => ({ ...pack, sets: pack.sets.map(({ name, ...look }) => ({ name, ...fullLook(look), pips: Boolean(look.pips) })) }));
      for (const listener of listeners) listener();
      return packs;
    })
    .catch(() => packs);
}

export const dicePacks = {
  list: () => packs,
  version: () => rev,
  connected: () => Boolean(conn.token),
  disconnect() {
    request?.abort();
    request = null;
    fetchSeq++;
    rev++;
    conn = { base: "", token: "" };
    urlOf = () => "";
    packs = [];
    images.clear();
    loadedImages.clear();
    for (const listener of listeners) listener();
  },
  subscribe(listener: () => void) {
    listeners.add(listener);
    return () => listeners.delete(listener);
  },
  // Where this seat fetches the packs from (the host, with its token).
  connect(base: string, token: string) {
    conn = { base, token };
    return fetchPacks(base, token, false);
  },
  // Re-scan Documents/Maelstrom VTT/Dice live on the host (force=true for GM click, false for player broadcast)
  // and bust cached pack images so newly added or edited .kpack files appear immediately without restarting.
  refresh(force = true) {
    if (!conn.base || !conn.token) return Promise.resolve(packs);
    return fetchPacks(conn.base, conn.token, force);
  },
  // Already-loaded picture (synchronous, so Three.js thumbnails render the real texture on frame 1 after preload).
  loaded(id: string): HTMLImageElement | undefined {
    return touch(id);
  },
  // A pack's picture, loaded once.
  image(id: string): Promise<HTMLImageElement> {
    let loading = images.get(id);
    if (loading) touch(id);
    if (!loading) {
      const version = rev;
      loading = new Promise<HTMLImageElement>((resolve, reject) => {
        const url = urlOf(id);
        if (!url) return reject(new Error("Not at a table."));
        const image = new Image();
        image.crossOrigin = "anonymous";
        image.onload = () => {
          if (rev !== version) return reject(new Error("Dice pack changed."));
          loadedImages.set(id, image);
          if (loadedImages.size > 32) {
            const oldest = loadedImages.keys().next().value!;
            loadedImages.delete(oldest);
            images.delete(oldest);
          }
          resolve(image);
        };
        image.onerror = () => reject(new Error(`No picture ${id}.`));
        image.src = url;
      });
      images.set(id, loading);
      // One that failed is asked for again next time (not broken for good).
      loading.catch(() => images.get(id) === loading && images.delete(id));
    }
    return loading;
  },
  // Every picture these looks wear, before they are drawn (the tray's and the sets' pictures).
  async preload(looks: DiceLook[]) {
    const ids = [...new Set(looks.flatMap((look) => [
      ...(look.theme === "picture" ? [look.texture, look.glowTexture] : []),
      ...(look.emblem && look.emblem.includes("/") ? [look.emblem] : []),
    ].filter((id): id is string => Boolean(id))))];
    await Promise.all(ids.map((id) => dicePacks.image(id).catch(() => null)));
  },
};
