import type { ReactNode } from "react";
import type { Session, TableRecord } from "../session/useSession";
import { StoryView } from "./editor/StoryView";
import { EncounterView } from "./editor/EncounterView";
import { ParcelView } from "./editor/ParcelView";
import { QuestView } from "./editor/QuestView";
import { ShopView } from "./editor/ShopView";

export { isShared, sharedWith, playerNames, shareWords, shareRecord, shareWithPlayer, shareDrop, ShareMenu } from "./editor/sharing";
export { openUnlocked, useRecordActions, UndoToast, useRecordMenu } from "./editor/actions";
export { RecordFields, IdentifyBar } from "./editor/RecordFields";
export { TableRollBar, TableEditor, TableImport } from "./editor/RandomTables";
export { StoryTemplate, StoryView } from "./editor/StoryView";
export { DropZone } from "./editor/RecordDrop";
export { EncounterView } from "./editor/EncounterView";
export { ParcelView } from "./editor/ParcelView";
export { QuestView } from "./editor/QuestView";
export { ShopView } from "./editor/ShopView";

// The core's kinds, each its own window.
export const CORE_VIEWS: Record<string, (props: { session: Session; record: TableRecord; editable: boolean }) => ReactNode> = { story: StoryView, battle: EncounterView, treasureparcel: ParcelView, treasureparcels: ParcelView, quest: QuestView, shop: ShopView };
