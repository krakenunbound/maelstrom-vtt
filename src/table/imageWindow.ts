// FG's image window, reached from anywhere: the Images list, a book's page,
// its pictures, the Library. Every call opens the same image (one master per
// picture: its walls, doors, lights, paint and effects are kept by its id in
// the campaign), in the map window, for the GM alone until it is put in play.
// The app sets the opener once a table is hosted.
// own: one of the campaign's own maps (a picture of the GM's, its file in the campaign's Maps folder), not a book's.
// at: where on the picture it opens (a book's lair: x, y from the picture's centre, y down, as FG's encounters keep them; r how far it spreads).
export type MapSpot = { x: number; y: number; r: number };
export type ImageRef = { book: string; name?: string; file?: string; own?: boolean; at?: MapSpot };
export type ImageOpened = { opened: string; id: string; onTable: boolean };

export const imageWindow: { open: ((image: ImageRef) => Promise<ImageOpened>) | null } = { open: null };

// The map window brought to the front (the image is the table's map already).
export const mapWindow: { front: (() => void) | null } = { front: null };

// Map Studio's window, opened at a page Kraken made for an image (the desktop sets it).
export const studioOpener: { open: ((url: string) => void) | null } = { open: null };

// FG's Quick Map, from an encounter's window or the agent: a picture made a map and opened on the table, then the
// party and the encounter's creatures put in the zones asked for (the app sets it on the GM's screen).
export type QuickMapAsk = { id: string; party: string; enemies: string; image?: ImageRef; bytes?: Uint8Array; name?: string };
export const quickMap: { make: ((ask: QuickMapAsk) => Promise<Record<string, unknown>>) | null } = { make: null };
