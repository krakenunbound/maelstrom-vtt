// The URL keeps the Blob alive already. Keep the same immutable handle for
// exactly that lifetime so local reads do not fetch the source through
// Chromium again. Remote pictures still go through the normal host route.
const sources = new Map<string, Blob>();

export function sceneImageUrl(bytes: Uint8Array, mime: string): string {
  // Blob snapshots only the supplied view, even for a slice of an archive.
  const view = bytes.buffer instanceof ArrayBuffer
    ? new Uint8Array(bytes.buffer, bytes.byteOffset, bytes.byteLength)
    : new Uint8Array(bytes);
  const blob = new Blob([view], { type: mime });
  const url = URL.createObjectURL(blob);
  sources.set(url, blob);
  return url;
}

export function revokeSceneImage(url: string) {
  sources.delete(url);
  URL.revokeObjectURL(url);
}

export function sceneImageSource(url: string) {
  return sources.get(url);
}

export async function readSceneImage(url: string) {
  const blob = sources.get(url);
  return blob ? new Response(blob) : fetch(url);
}
