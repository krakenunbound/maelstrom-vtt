import { usePreviewed } from "./pickerPreview";
import { useEffect, useState, useSyncExternalStore } from "react";
import { type Session } from "../session/useSession";
import { diceStore } from "../dice/diceStore";
import { themeInfoOf } from "./themes";
import { bundledPicture, useBundledArtwork } from "./bundledArtwork";

// The GM's custom wallpaper tiles the desktop, darkened so the decal and windows
// stand out. When no custom wallpaper is set (or when a player overrides their own
// local theme), each theme supplies its own seamless painted tabletop wallpaper.
export function useWallpaperStyle(session: Session) {
  const localSettings = useSyncExternalStore(diceStore.subscribe, diceStore.settings);
  const localOverride = localSettings.themeOverride ?? "";
  const effectiveTheme = localOverride ? (localOverride === "default" ? "" : localOverride) : (session.options.theme ?? "");
  const customWallpaper = usePreviewed("wallpaper", session.options.wallpaper);
  // A player's own local theme override switches them to that theme's painted wallpaper
  // rather than forcing the GM's custom dark/light wallpaper underneath a mismatched theme.
  const useCustom = Boolean(customWallpaper) && !(session.role !== "dm" && localOverride);
  const info = themeInfoOf(effectiveTheme);
  const builtin = useCustom ? bundledPicture(session.role, "wallpaper", customWallpaper) : "";
  const url = useCustom ? builtin || session.decalUrl(customWallpaper, "wallpaper") : "";
  useBundledArtwork("wallpaper", url ? builtin : info.wallpaper);
  const [big, setBig] = useState<Record<string, boolean>>({});
  useEffect(() => {
    if (!url || url in big) return;
    const image = new Image();
    image.onload = () => setBig((known) => ({ ...known, [url]: image.naturalWidth >= 1500 }));
    image.src = url;
  }, [url]);
  const fit = usePreviewed("wallpaperFit", session.options.wallpaperFit) || "tile";
  if (url) {
    // As Windows': fill (covers the screen, cropped), fit (the whole picture), stretch, tile, center.
    const shade = big[url] || fit !== "tile" ? 0.2 : 0.42;
    const size = fit === "fill" ? "cover" : fit === "fit" ? "contain" : fit === "stretch" ? "100% 100%" : fit === "center" ? "auto" : big[url] ? "auto" : "384px 384px";
    return {
      backgroundImage: `linear-gradient(rgba(6, 8, 10, ${shade}), rgba(6, 8, 10, ${shade})), url("${url}")`,
      backgroundSize: `auto, ${size}`,
      backgroundRepeat: fit === "tile" ? "repeat" : "no-repeat",
      backgroundPosition: "center",
      backgroundColor: "#06080a",
    };
  }
  const vignette =
    info.id === "crypts-and-kingdoms"
      ? "radial-gradient(ellipse at 50% 42%, rgba(255, 248, 230, 0.06) 0%, rgba(92, 64, 30, 0.26) 100%)"
      : info.mode === "light"
      ? info.id === "parchment"
        ? "radial-gradient(ellipse at 50% 42%, rgba(255, 250, 236, 0.14) 0%, rgba(130, 96, 52, 0.24) 100%)"
        : "radial-gradient(ellipse at 50% 38%, rgba(255, 255, 255, 0.16) 0%, rgba(155, 172, 195, 0.22) 100%)"
      : "radial-gradient(ellipse at 50% 42%, rgba(0, 0, 0, 0.12) 0%, rgba(0, 0, 0, 0.48) 100%)";
  const isCover = info.wallpaperFit === "cover";
  return {
    backgroundImage: `${vignette}, url("${info.wallpaper}")`,
    backgroundSize: isCover ? "100% 100%, cover" : `100% 100%, ${info.tileSize}px ${info.tileSize}px`,
    backgroundRepeat: isCover ? "no-repeat, no-repeat" : "no-repeat, repeat",
    backgroundPosition: "center, center",
    backgroundColor: info.panel,
  };
}
