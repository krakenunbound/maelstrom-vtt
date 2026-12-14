import type { LoadedAdventure } from "./importBundle";
import type { MapScene } from "../table/map/mapTypes";
import { forgetMapTiles } from "../table/mapTiles";
import { revokeSceneImage, sceneImageUrl } from "../table/sceneImages";

function imageMime(name: string): string {
  const ext = name.toLowerCase().split(".").pop() ?? "";
  if (ext === "jpg" || ext === "jpeg") return "image/jpeg";
  if (ext === "png") return "image/png";
  if (ext === "gif") return "image/gif";
  if (ext === "svg") return "image/svg+xml";
  if (ext === "webm") return "video/webm";
  if (ext === "mp4" || ext === "m4v") return "video/mp4";
  return "image/webp";
}

// The words file names share at their start ("Dirty Rotten Looters Cellar Floor", "... Ground Floor": "Dirty Rotten Looters").
export function commonName(names: string[]): string {
  const words = names.map((name) => name.split(/\s+/));
  const out: string[] = [];
  for (let i = 0; words.every((list) => i < list.length && list[i] === words[0][i]); i++) out.push(words[0][i]);
  return out.join(" ").trim();
}

export type TableAdventure = {
  name: string;
  scenes: MapScene[];
};

// A book as the shelf lists it (its names, and whether it is active here).
export type ShelfBook = { id: string; name: string; title: string; active?: boolean };

export function releaseImages(urls: string[]) {
  for (const url of urls) {
    forgetMapTiles(url);
    revokeSceneImage(url);
  }
  urls.length = 0;
}

export function toTable(loaded: LoadedAdventure, urls: string[]): TableAdventure {
  return {
    name: loaded.name,
    scenes: loaded.scenes.map((scene) => {
      const imageUrl = scene.image && scene.backgroundSrc ? sceneImageUrl(scene.image, imageMime(scene.backgroundSrc)) : null;
      if (imageUrl) urls.push(imageUrl);
      return {
        id: scene.id,
        name: scene.name,
        width: scene.width,
        height: scene.height,
        padding: scene.padding,
        backgroundColor: scene.backgroundColor,
        grid: scene.grid,
        imageUrl,
        // An animated map: the video loops as the map (MapVideo.tsx).
        video: /\.(webm|mp4|m4v)$/i.test(scene.backgroundSrc ?? ""),
        offsetX: scene.offsetX,
        offsetY: scene.offsetY,
        scaleX: scene.scaleX,
        scaleY: scene.scaleY,
        anchorX: scene.anchorX,
        anchorY: scene.anchorY,
        fit: scene.fit,
        walls: scene.walls,
        darkness: scene.darkness,
        ambient: scene.ambient,
        lights: scene.lights,
        markers: scene.markers,
        regions: scene.regions,
        tiles: scene.tiles,
        tokens: scene.tokens.map((token) => {
          const tokenUrl = token.image && token.imageName ? sceneImageUrl(token.image, imageMime(token.imageName)) : null;
          if (tokenUrl) urls.push(tokenUrl);
          return { ...token, image: null, imageUrl: tokenUrl };
        }),
      };
    }),
  };
}
