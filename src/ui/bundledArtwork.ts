import { useEffect } from "react";

// Only the local GM is guaranteed to have the host's exact build of these
// pictures. Other seats and library imports still use the host's asset route.
export function bundledPicture(role: string | null, kind: "decal" | "wallpaper", id: string) {
  if (role !== "dm" || location.protocol !== "file:" || !id.startsWith("kraken/")) return "";
  return __KRAKEN_ARTWORK__[kind][id] ?? "";
}

// Chromium can retain another native image buffer every time an unmounted
// file image is re-created. Keep only recently displayed, shipped artwork
// reachable between visits. No preloading, map URLs or seat credentials.
const limits = { backdrop: 6, wallpaper: 2, decal: 2 };
type Kind = keyof typeof limits;
const recent: Record<Kind, Map<string, HTMLImageElement>> = {
  backdrop: new Map(), wallpaper: new Map(), decal: new Map(),
};

export function useBundledArtwork(kind: Kind, url: string) {
  useEffect(() => {
    if (!url || location.protocol !== "file:" || !/^(?:\.\/|file:\/\/)/.test(url)) return;
    const images = recent[kind];
    const saved = images.get(url);
    if (saved) {
      images.delete(url);
      images.set(url, saved);
      return;
    }
    const image = new Image();
    image.onerror = () => {
      if (images.get(url) === image) images.delete(url);
    };
    images.set(url, image);
    if (images.size > limits[kind]) images.delete(images.keys().next().value!);
    image.src = url;
  }, [kind, url]);
}
