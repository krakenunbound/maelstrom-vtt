import { useEffect, useRef, useState } from "react";
import type { Session, TableRecord } from "../session/useSession";
import { manifestOf } from "../rulesets";
import { rulesetOfRecord } from "../../shared/rulesets/registry.mjs";
import { Icon } from "../ui/icons";
import { showPopoverSafe } from "../ui/popoverSafe";
import { tellUser } from "../ui/Ask";

// Characters in and out, and a blank one: what Character Selection offers
// (FG's charselect: its + , its import, and in edit mode each card's export).

export type ImportSource = "auto" | "fg" | "foundry" | "kraken" | "roll20";

const IMPORT_SOURCES: { id: ImportSource; label: string; accept: string }[] = [
  { id: "auto", label: "Auto-detect", accept: ".json,.xml,application/json,text/xml" },
  { id: "fg", label: "Fantasy Grounds (.xml)", accept: ".xml,text/xml" },
  { id: "foundry", label: "Foundry VTT (.json)", accept: ".json,application/json" },
  { id: "kraken", label: "Maelstrom (.json)", accept: ".json,application/json" },
  { id: "roll20", label: "Roll20 (.json)", accept: ".json,application/json" },
];

// Import reads a file from another table (Kraken, Fantasy Grounds XML, Foundry
// or Roll20 JSON; dropping one on the list does the same).
export function useCharacterFiles(session: Session, onImported: (id: string) => void) {
  const input = useRef<HTMLInputElement>(null);
  const [status, setStatus] = useState("");
  const [dropping, setDropping] = useState(false);
  const [source, setSource] = useState<ImportSource>("auto");
  const currentSource = IMPORT_SOURCES.find((s) => s.id === source) ?? IMPORT_SOURCES[0];
  const importFile = async (file: File) => {
    setStatus(`Reading ${file.name}…`);
    try {
      const id = await session.importCharacter(await file.text(), "", source);
      const via = source === "auto" ? (/\.xml$/i.test(file.name) ? "Fantasy Grounds XML" : "auto-detected format") : currentSource.label;
      setStatus(`Imported ${file.name} (${via}).`);
      onImported(id);
    } catch (error) {
      setStatus(error instanceof Error ? error.message : "Could not import that file.");
    }
  };
  const sourceSelect = (
    <select
      className="charselect-import-source"
      aria-label="Character import format"
      data-setting="import-character-source"
      title="Choose a VTT format or leave on Auto-detect (supports Fantasy Grounds .xml, Foundry VTT .json, Maelstrom .json, Roll20 .json)"
      value={source}
      onChange={(event) => setSource(event.target.value as ImportSource)}
    >
      {IMPORT_SOURCES.map((item) => (
        <option key={item.id} value={item.id}>
          {item.label}
        </option>
      ))}
    </select>
  );
  const picker = (
    <input
      ref={input}
      type="file"
      hidden
      accept={currentSource.accept}
      data-action="import-character-file"
      onChange={(event) => {
        const file = event.target.files?.[0];
        event.target.value = "";
        if (file) void importFile(file);
      }}
    />
  );
  const drop = {
    onDragOver: (event: React.DragEvent) => {
      if (event.dataTransfer.types.includes("Files")) {
        event.preventDefault();
        if (!dropping) setDropping(true);
      }
    },
    onDragLeave: (event: React.DragEvent) => {
      if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setDropping(false);
    },
    onDrop: (event: React.DragEvent) => {
      setDropping(false);
      const file = event.dataTransfer.files?.[0];
      if (!file) return;
      event.preventDefault();
      void importFile(file);
    },
  };
  return { picker, sourceSelect, source, setSource, drop, dropping, status, setStatus, open: () => input.current?.click() };
}

function save(name: string, text: string, type: string) {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const link = document.createElement("a");
  link.href = url;
  link.download = name.replace(/[\/:*?"<>|]+/g, "_");
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

// Target subfolder under Documents/Maelstrom VTT/Exports/Characters/ grouped by ruleset & version
// (so D&D 5E 2014 and D&D 5E 2024 characters never get mixed up).
export function characterExportFolder(record: TableRecord): string {
  const data = (record.data ?? {}) as Record<string, unknown>;
  const ruleset = rulesetOfRecord(data.ruleset);
  const gameName = ruleset?.names?.[0] || "Characters";
  if (ruleset?.id === "dnd5e") {
    const pkgs = Object.values((data.packages && typeof data.packages === "object" ? data.packages : {}) as Record<string, Record<string, unknown>>);
    const classPkgs = pkgs.filter((pkg) => String(pkg?.packagetype ?? "").toLowerCase() === "class");
    const isLegacy2014 =
      String(data.version ?? "") === "2014" ||
      (classPkgs.length > 0 && classPkgs.every((pkg) => Boolean(pkg?.legacy) || String(pkg?.version ?? "") === "2014"));
    return isLegacy2014 ? "D&D 5E (2014)" : "D&D 5E (2024)";
  }
  const ver = String(data.version ?? "").trim();
  return ver ? `${gameName} (${ver})` : gameName;
}

// A character to a file: Maelstrom's own (.json) or XML (the export button, the card's right-click).
// On desktop, routes directly into Documents/Maelstrom VTT/Exports/Characters/<Ruleset & Version>/.
// records: the table's, so a 5E character's spells go to XML with their level and words.
export function exportCharacter(record: TableRecord, kind: "kraken" | "xml", records: Record<string, TableRecord> = {}) {
  void import("../../shared/siege/interchange.mjs").then(async ({ toFgXml, toKrakenFile }) => {
    const gameName = rulesetOfRecord((record.data as { ruleset?: unknown })?.ruleset)?.names?.[0];
    const filename = kind === "kraken" ? `${record.name}.kraken.json` : `${record.name}.xml`;
    const text = kind === "kraken" ? toKrakenFile(record, gameName) : toFgXml(record, { spells: Object.values(records).filter((item) => item.type === "spell") });
    const mime = kind === "kraken" ? "application/json" : "application/xml";
    const desktopSave = window.kraken?.saveCharacterExport;
    if (desktopSave) {
      try {
        const saved = await desktopSave({ folder: characterExportFolder(record), name: filename, text });
        tellUser(`Exported ${record.name} to ${saved.relative}`);
        return;
      } catch {
        // Fall back to browser download if desktop IPC is unavailable.
      }
    }
    save(filename, text, mime);
  });
}

// Export a character as Kraken's file or FG's XML (FG's button_exportchar). The menu closes on a
// click elsewhere or Escape.
export function ExportButton({ record, records }: { record: TableRecord; records?: Record<string, TableRecord> }) {
  const [menu, setMenu] = useState(false);
  const box = useRef<HTMLSpanElement>(null);
  const list = useRef<HTMLSpanElement>(null);
  // The menu sits in the top layer beside the button (right of it, else left), so the card list's
  // scrolling neither clips it nor puts it over the character's name.
  useEffect(() => {
    if (!menu) return;
    const pop = list.current;
    const at = box.current?.getBoundingClientRect();
    if (pop && at) {
      showPopoverSafe(pop);
      const width = pop.offsetWidth;
      pop.style.left = `${at.right + 4 + width <= window.innerWidth ? at.right + 4 : Math.max(4, at.left - 4 - width)}px`;
      pop.style.top = `${Math.min(at.top, window.innerHeight - pop.offsetHeight - 4)}px`;
    }
    const away = (event: PointerEvent) => {
      if (!box.current?.contains(event.target as Node)) setMenu(false);
    };
    const key = (event: KeyboardEvent) => event.key === "Escape" && setMenu(false);
    document.addEventListener("pointerdown", away);
    document.addEventListener("keydown", key);
    return () => {
      document.removeEventListener("pointerdown", away);
      document.removeEventListener("keydown", key);
    };
  }, [menu]);
  return (
    <span className="character-files" ref={box}>
      <button type="button" className="character-file-button" title={`Export ${record.name}`} aria-label={`Export ${record.name}`} data-action="export-character" onClick={() => setMenu(!menu)}>
        <Icon name="export" size={16} />
      </button>
      {menu ? (
        <span className="character-export-menu" role="menu" popover="manual" ref={list}>
          <button
            type="button"
            role="menuitem"
            data-export="kraken"
            onClick={() => {
              setMenu(false);
              exportCharacter(record, "kraken", records);
            }}
          >
            Maelstrom file (.json)
          </button>
          <button
            type="button"
            role="menuitem"
            data-export="fg"
            onClick={() => {
              setMenu(false);
              exportCharacter(record, "xml", records);
            }}
          >
            XML character (.xml)
          </button>
        </span>
      ) : null}
    </span>
  );
}

// A blank sheet and a wizard are independent choices in the game's manifest.
// The host initializes the same sheet for a GM, a player, or the agent.
export const canMakeBlank = (session: Session) => Boolean(manifestOf(session.ruleset).blank);
export async function createBlank(session: Session, name = "New character") {
  return session.op({ op: "create", blank: true, input: { type: "character", name, visibility: session.role === "dm" ? "gm" : "owner" } });
}
