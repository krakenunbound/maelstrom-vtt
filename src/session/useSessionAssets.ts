import { useCallback } from "react";
import { sound } from "../sound/soundEngine";
import { GM } from "../ui/gmTitle";
import type { BookContents, BookBlock } from "./bookTypes";
import type { createSessionRequests, SendMessage } from "./requests";
import { type SoundTrigger, type SoundLibrary, type PictureKind, type DecalItem } from "./tableTypes";

type SessionAssetsInput = {
  originRef: React.RefObject<string>;
  assetRef: React.RefObject<string>;
  socketRef: React.RefObject<WebSocket | null>;
  send: SendMessage;
  requests: ReturnType<typeof createSessionRequests>;
  setSoundTriggers: (items: SoundTrigger[]) => void;
  setSoundPackTriggers: (items: SoundTrigger[]) => void;
};

export function useSessionAssets({
  originRef, assetRef, socketRef, send, requests, setSoundTriggers, setSoundPackTriggers,
}: SessionAssetsInput) {
  // Sound, the GM's: the library, playing for the table, ambience, music, the chat's triggers.
  const soundList = useCallback(async (refresh = false): Promise<SoundLibrary> => {
    if (refresh) sound.refresh(Date.now());
    const response = await fetch(`${originRef.current}/sound/list?token=${assetRef.current}${refresh ? "&refresh=1" : ""}`, { cache: "no-store" });
    if (!response.ok) throw new Error("No sounds.");
    const library = (await response.json()) as SoundLibrary;
    if (library.triggers) setSoundTriggers(library.triggers);
    if (library.packTriggers) setSoundPackTriggers(library.packTriggers);
    return library;
  }, []);
  const soundCommand = useCallback((body: Record<string, unknown>) => {
    const socket = socketRef.current;
    if (socket && socket.readyState === WebSocket.OPEN) socket.send(JSON.stringify(body));
  }, []);

  // The GM's art library (portraits and tokens), served by the host to this seat.
  const artUrl = useCallback((id: string) => (id && assetRef.current ? `${originRef.current}/art/file?token=${assetRef.current}&id=${encodeURIComponent(id)}` : ""), []);
  // A creature's picture from its module (NPCs), served by the host.
  const recordArtUrl = useCallback(
    (recordId: string, kind: "token" | "portrait" | "card" = "token", row = "") =>
      assetRef.current ? `${originRef.current}/table/record-art?token=${assetRef.current}&record=${encodeURIComponent(recordId)}&kind=${kind}${row ? `&row=${encodeURIComponent(row)}` : ""}` : "",
    [],
  );
  // A picture of the GM's FG character wizard (its extension's graphics folder, served by the host).
  const wizardArtUrl = useCallback(
    (extension: string, file: string, ink = false) => (assetRef.current ? `${originRef.current}/wizard-art?token=${assetRef.current}&ext=${encodeURIComponent(extension)}&file=${encodeURIComponent(file)}${ink ? "&ink=1" : ""}` : ""),
    [],
  );
  // A call of the GM's FG character wizard's own script (its race, class and alignment words): values, and pictures for icon names.
  const wizardText = useCallback(async (extension: string, fn: string, args: unknown[] = []): Promise<{ values: (string | null)[]; files: (string | null)[] }> => {
    if (!assetRef.current) return { values: [], files: [] };
    const response = await fetch(`${originRef.current}/wizard-text?token=${assetRef.current}&ext=${encodeURIComponent(extension)}&fn=${encodeURIComponent(fn)}&args=${encodeURIComponent(JSON.stringify(args))}`);
    if (!response.ok) return { values: [], files: [] };
    const body = (await response.json()) as { values?: (string | null)[]; files?: (string | null)[] };
    return { values: body.values ?? [], files: body.files ?? [] };
  }, []);
  // Background decals and wallpapers: a picture (any seat), and the list to choose from (the GM's).
  const decalUrl = useCallback(
    (id: string, kind: PictureKind = "decal") => (id && assetRef.current ? `${originRef.current}/${kind}/file?token=${assetRef.current}&id=${encodeURIComponent(id)}` : ""),
    [],
  );
  // Books: a route of the host's (the list, a book's contents, a page), and pictures.
  const bookFetch = useCallback(async <T,>(route: "list" | "contents" | "page" | "record" | "search" | "find" | "link", params: Record<string, string> = {}): Promise<T> => {
    const query = new URLSearchParams({ token: assetRef.current, ...params });
    const response = await fetch(`${originRef.current}/book/${route}?${query}`);
    if (!response.ok) throw new Error(route === "list" ? "No books here." : "That book is not open to you.");
    return (await response.json()) as T;
  }, []);
  // One of the campaign's own maps (the GM's): as a map bundle (its one master), and its picture.
  const ownMap = useCallback(async (file: string) => {
    const response = await fetch(`${originRef.current}/table/own-map?token=${assetRef.current}&file=${encodeURIComponent(file)}`);
    if (!response.ok) throw new Error(response.status === 404 ? "That map's picture is no longer in the campaign's Maps folder." : GM("Only the GM opens the campaign's own maps."));
    return new Uint8Array(await response.arrayBuffer());
  }, []);
  const ownPictureUrl = useCallback((file: string) => (assetRef.current ? `${originRef.current}/table/own-picture?token=${assetRef.current}&file=${encodeURIComponent(file)}` : ""), []);
  const bookUrl = useCallback(
    (route: "cover" | "picture" | "media", book: string, file = "") =>
      // "@own": one of the campaign's own pictures (a handout the GM added to Images).
      route === "picture" && book === "@own" && assetRef.current
        ? `${originRef.current}/table/own-picture?token=${assetRef.current}&file=${encodeURIComponent(file)}`
        : assetRef.current ? `${originRef.current}/book/${route}?${new URLSearchParams({ token: assetRef.current, book, ...(file ? { file } : {}) })}` : "",
    [],
  );
  const decalList = useCallback(async (kind: PictureKind = "decal", refresh = false): Promise<DecalItem[]> => {
    const response = await fetch(`${originRef.current}/${kind}/list?token=${assetRef.current}${refresh ? "&refresh=1" : ""}`, { cache: "no-store" });
    if (!response.ok) throw new Error("Nothing to choose from.");
    return (await response.json()) as DecalItem[];
  }, []);
  const artList = useCallback(async (kind: "portrait" | "token", refresh = false) => {
    const response = await fetch(`${originRef.current}/art/list?token=${assetRef.current}&kind=${kind}${refresh ? "&refresh=1" : ""}`, { cache: "no-store" });
    if (!response.ok) throw new Error("No art library.");
    return (await response.json()) as import("../characters/ArtPicker").ArtItem[];
  }, []);
  // A portrait or token from this computer: kept by the host with the campaign, for everyone at the table. Its art id.
  const uploadArt = useCallback(async (kind: "portrait" | "token", file: File) => {
    const response = await fetch(`${originRef.current}/art/upload?${new URLSearchParams({ token: assetRef.current ?? "", kind, name: file.name })}`, { method: "POST", body: file });
    const rawText = await response.text().catch(() => "");
    let body: { id?: string; error?: string } = {};
    try {
      body = rawText ? (JSON.parse(rawText) as { id?: string; error?: string }) : {};
    } catch {
      /* relay or proxy may return plain text on 413/5xx */
    }
    if (response.status === 413) {
      throw new Error(body.error || "That picture is too large for this connection (maximum 10 MB over Cloud Relay, 25 MB on direct LAN). Resize or compress it and try again.");
    }
    if (!response.ok || !body.id) throw new Error(body.error || (rawText.trim().slice(0, 180) || "That picture could not be added."));
    return body.id;
  }, []);
  const libraryAction = useCallback((action: string, payload: Record<string, unknown> = {}) => send({ type: "library", action, ...payload }), [send]);
  // The GM's: an FG module's maps as a bundle to open on the table.
  const fgMaps = useCallback(async (module: string, only = "", file = "") => {
    const response = await fetch(`${originRef.current}/table/fg-maps?token=${assetRef.current}&module=${encodeURIComponent(module)}${only ? `&only=${encodeURIComponent(only)}` : ""}${file ? `&file=${encodeURIComponent(file)}` : ""}`);
    if (!response.ok) throw new Error(await response.text());
    return new Uint8Array(await response.arrayBuffer());
  }, []);

  return {
    soundList, soundCommand, artUrl, recordArtUrl, wizardArtUrl, wizardText, decalUrl, bookFetch, ownMap,
    ownPictureUrl, bookUrl, decalList, artList, uploadArt, libraryAction, fgMaps,
    // The GM's change to a book's contents (set: its chapters, sections and pages; revert: the book's own).
    editBookContents: (change: { book: string; action: "set" | "revert"; chapters?: BookContents["chapters"] }) => {
      return requests.done({ type: "book-contents", ...change });
    },
    // The GM's change to a book page (set: its name and blocks; revert: the book's own page again).
    editBookPage: (change: { book: string; page: string; action: "set" | "revert"; name?: string; blocks?: BookBlock[] }) => {
      return requests.done({ type: "book-page", ...change });
    },
    // The GM's: a sound on one of a page's sound links, or in its story.
    setBookSound: (change: { book: string; page: string; action: "bind" | "unbind" | "add" | "remove"; key?: string; block?: number; id?: string; sound?: string; kind?: string; label?: string }) => send({ type: "book-sound", ...change }),
    // Module Playtest Mode: flag/unflag a fix, inspect pending fixes for a .kpack, or promote selected fixes back into the .kpack.
    setBookFixFlag: (change: { book: string; kind: "map" | "page" | "record"; key: string; layer?: string; on: boolean }) =>
      requests.action({ type: "book-fix-flag", ...change }) as unknown as Promise<{ flags: import("./tableTypes").BookFixFlags }>,
    inspectBookFixes: (book: string) =>
      requests.action({ type: "book-fixes-inspect", book }) as unknown as Promise<import("./tableTypes").BookFixInspectResult>,
    applyBookFixes: (book: string, selection: import("./tableTypes").BookFixApplySelection) =>
      requests.action({ type: "book-fixes-apply", book, selection }) as unknown as Promise<import("./tableTypes").BookFixApplyResult>,
    // The GM's: share a book with the players (or stop), show them a picture, take it back.
    activateBook: (book: string, active: boolean) => send({ type: "book-activate", book, active }),
    shareBook: (book: string, shared: boolean) => send({ type: "book-share", book, shared }),
    showImage: (book: string, file: string, name: string, to?: string[]) => send({ type: "image-share", book, file, name, ...(to?.length ? { to } : {}) }),
    hideImage: (id: string) => send({ type: "image-unshare", id }),
  };
}
