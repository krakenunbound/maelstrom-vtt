import { useCallback, useRef, type RefObject } from "react";
import type { MapScene } from "../table/map/mapTypes";
import { readSceneImage } from "../table/sceneImages";
import { plainError } from "./connection";

// Each destination can supersede its own pending fetches. Both destinations
// share a commit queue because the host stores artwork and scene data together.
export function useScenePublisher(socketRef: RefObject<WebSocket | null>, roleRef: RefObject<"dm" | "player" | null>) {
  const publishSeqRef = useRef({ table: 0, prep: 0 });
  const publishCommitRef = useRef<Promise<void>>(Promise.resolve());

  // An image put on the table, or (prep) opened in the GM's image window alone:
  // the same master either way (its walls, lights and paint kept by its id).
  return useCallback(async (scene: MapScene, options: { prep?: boolean } = {}) => {
    const socket = socketRef.current;
    if (roleRef.current !== "dm" || !socket || socket.readyState !== WebSocket.OPEN) {
      throw new Error("The table is not hosting.");
    }
    const lane = options.prep ? "prep" : "table";
    const seq = (publishSeqRef.current[lane] += 1);
    const isStale = () => publishSeqRef.current[lane] !== seq || socketRef.current !== socket || socket.readyState !== WebSocket.OPEN;

    // Fetch all scene artwork, token art, and tile decals before committing any host state,
    // so overlapping scene switches never pair one scene's picture with another scene's walls/tokens.
    let sceneImage: { bytes: ArrayBuffer; mime: string } | null = null;
    if (window.kraken && !options.prep) {
      try {
        if (scene.imageUrl) {
          const response = await readSceneImage(scene.imageUrl);
          if (!response.ok) throw new Error("Could not read the map image.");
          const bytes = await response.arrayBuffer();
          const mime = response.headers.get("content-type")?.split(";")[0] || "image/jpeg";
          sceneImage = { bytes, mime };
        } else {
          sceneImage = { bytes: new ArrayBuffer(0), mime: "" };
        }
      } catch (caught) {
        if (isStale()) return;
        throw new Error(plainError(caught, "Could not share the map image."));
      }
      if (isStale()) return;
    }
    const tokens = scene.tokens.map((token) => ({
      id: token.id,
      name: token.name,
      x: token.x,
      y: token.y,
      width: token.width,
      height: token.height,
      disposition: token.disposition,
      hidden: token.hidden,
    }));
    const art: { id: string; bytes: ArrayBuffer; mime: string }[] = [];
    let artReady = false;
    if (window.kraken) {
      try {
        for (const token of scene.tokens) {
          if (!token.imageUrl) continue;
          const response = await readSceneImage(token.imageUrl);
          if (isStale()) return;
          if (response.ok) art.push({ id: token.id, bytes: await response.arrayBuffer(), mime: response.headers.get("content-type")?.split(";")[0] || "image/png" });
          if (isStale()) return;
        }
        artReady = true;
      } catch {
        /* Token pictures are optional: players then see initials. */
      }
      if (isStale()) return;
    }
    // A bundle's tiles: their pictures into the tile library, then placed by the host (once per scene).
    const tiles: Record<string, unknown>[] = [];
    if (window.kraken) {
      for (const tile of scene.tiles ?? []) {
        if (!tile.image) continue;
        try {
          const made = await window.kraken.addDecal(tile.src.split("/").pop() || "tile.webp", tile.image, "tile");
          if (isStale()) return;
          const { image: _image, src: _src, ...rest } = tile;
          tiles.push({ ...rest, src: made.id });
        } catch {
          /* a picture the library refuses is left off */
        }
      }
      if (isStale()) return;
    }

    const commit = publishCommitRef.current.then(async () => {
      if (isStale()) return;
      let stagedImageHash: string | undefined;
      if (window.kraken) {
        if (sceneImage) {
          try {
            const hash = await window.kraken.setSceneImage(sceneImage.bytes, sceneImage.mime, true);
            if (isStale()) return;
            stagedImageHash = typeof hash === "string" ? hash : "";
          } catch (caught) {
            throw new Error(plainError(caught, "Could not share the map image."));
          }
        }
        if (artReady) {
          try {
            // The image window's tokens join the table's pictures; they do not replace them.
            await window.kraken.setTokenArt(art, options.prep === true);
            if (isStale()) return;
          } catch {
            /* Token pictures are optional: players then see initials. */
          }
        }
      }
      if (isStale() || socketRef.current !== socket || socket.readyState !== WebSocket.OPEN) return;
      socket.send(
        JSON.stringify({
          type: "scene",
          ...(options.prep ? { prep: true } : {}),
          ...(stagedImageHash !== undefined ? { imageHash: stagedImageHash } : {}),
          scene: {
            ...(tiles.length ? { tiles } : {}),
            id: scene.id,
            name: scene.name,
            width: scene.width,
            height: scene.height,
            padding: scene.padding,
            backgroundColor: scene.backgroundColor,
            grid: scene.grid,
            offsetX: scene.offsetX,
            offsetY: scene.offsetY,
            scaleX: scene.scaleX,
            scaleY: scene.scaleY,
            anchorX: scene.anchorX,
            anchorY: scene.anchorY,
            fit: scene.fit,
            lights: scene.lights,
            darkness: scene.darkness,
            ...(scene.ambient ? { ambient: scene.ambient } : {}),
            tokens,
            walls: scene.walls,
            // A bundle's regions (traps, difficult terrain, teleports): the host keeps them, never a player.
            regions: scene.regions,
          },
        }),
      );
    });
    publishCommitRef.current = commit.catch(() => undefined);
    await commit;
  }, [roleRef, socketRef]);
}
