export type Visibility = "gm" | "owner" | "all" | string[];

// The host's content requests (electron/content.cjs), each with its agent tool.
export type ContentRequest = "record-copy" | "record-revert" | "story" | "table-roll" | "identify" | "encounter" | "parcel" | "quest" | "chat-log" | "npc-import" | "item-forge" | "race-import" | "item-import" | "module-export" | "module-export-info" | "party-bastion" | "module-set" | "character-apply" | "shop" | "foundry-import";
export type TableRecord = {
  id: string;
  type: string;
  name: string;
  owner: string;
  // gm, owner, all, or the players it is shared with by name.
  visibility: Visibility;
  // The book (module) it came from, if any.
  source?: string;
  data: Record<string, unknown>;
  updatedAt: number;
};
export type RecordInput = { type: string; name?: string; owner?: string; visibility?: TableRecord["visibility"]; data?: unknown; id?: string };
export type RecordPatch = { name?: string; owner?: string; visibility?: TableRecord["visibility"]; data?: unknown };
