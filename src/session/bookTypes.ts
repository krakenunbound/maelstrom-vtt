import type { QuickSlot } from "./chatTypes";

// Books (FG's Library): what the GM has shared, and the pictures shown to the players.
export type ShownImage = { id: string; book: string; file: string; name: string; at: number; to?: string[] };
export type BookShelf = { active: string[]; shared: string[]; images: ShownImage[] };
export type BookInfo = { id: string; name: string; title: string; category: string; ruleset: string; author: string; hasBook: boolean; cover: string; adventure: boolean; forPlayers: boolean; active: boolean; shared: boolean; pack?: boolean; kind?: string; group?: string; order?: string; parent?: string; hasStory?: boolean };
export type BookPageRef = { id: string; name: string; keywords: string };
export type BookContents = BookInfo & { edited?: boolean; chapters: { name: string; sections: { name: string; pages: BookPageRef[] }[] }[]; pictures: { name: string; category: string; file: string; sourceBook?: string }[]; assets?: string[]; media?: { file: string; kind: string }[] };

// A book page's blocks, as FG's reference page has them: text (frame: a boxed style), two columns, a header, an
// image, an image with text beside it (side: where the image is), and the GM's links (sounds play on a click).
// text/text2: the words as formatted text (to edit); html/html2: as the page shows them.
type PictureFields = { file: string; sourceBook?: string; caption: string; scale: number; name: string };
export type BookBlock = { id?: string } & (
  | { kind: "text"; html: string; text?: string; frame?: string }
  | { kind: "twocol"; html: string; html2: string; text?: string; text2?: string }
  | { kind: "header"; text: string }
  | ({ kind: "picture"; align: string } & PictureFields)
  | ({ kind: "textpic"; side: "left" | "right"; html: string; text?: string } & PictureFields)
  | { kind: "links"; links: QuickSlot[] }
);
export type BookPage = { book: string; id: string; name: string; blocks: BookBlock[]; edited?: boolean };

// A quick slot: something kept at hand, opened with a click.
// The sounds the GM keeps in a book page: bound to its sound links (by the
// link's key), and dropped in between its paragraphs (after block; -1 the top).
export type BookSoundRef = { sound: string; kind: string; label: string };
export type PageSounds = { links: Record<string, BookSoundRef>; blocks: (BookSoundRef & { block: number; id: string })[] };
