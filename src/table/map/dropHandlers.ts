import { cssX, cssY } from "../../ui/pageZoom";
import { dropOnMap, type DroppedLink } from "../mapDrops";
import { placePicture } from "../editor/ImagesTab";
import { carriesCreatureDrop, dropOnCreature, SET_FACTION_DRAG } from "../../effects/drops";
import { ENCOUNTER_SPOT_DRAG, encounterPlacementStore, type DroppedEncounterSpot } from "../encounterPlacement";
import type { MapModel } from "./useMapModel";

export function mapDropHandlers(model: MapModel) {
  const { gm, actions, gmSeat } = model.table;
  const { openTokenRecord } = model.links;
  const { editorOpen, editTab, editTool } = model.editor;
  const { setHint } = model.gestures;
  const { worldAt } = model.art;
  const { finishShape } = model.commands;
  const { tokenAt, entryFor } = model.play;
  return {
    onDoubleClick(event: React.MouseEvent<HTMLDivElement>) {
      if ((event.target as HTMLElement).closest(".map-controls, .map-corner, .map-nav, .legend, .token-tray, .token, .token-menu, .token-hud, .scene-settings, .light-handle, .map-editor, .vision-preview-bar")) return;
      if (gm && editorOpen && editTool && editTool !== "select" && editTool !== "light") {
        finishShape();
        return;
      }
      const point = worldAt(cssX(event.clientX), cssY(event.clientY));
      // A double-click on a token (the map holds the pointer, so it arrives here): its sheet or record, not a ping.
      const onToken = tokenAt(point);
      if (onToken?.recordId) {
        openTokenRecord(onToken);
        return;
      }
      if (point) actions.ping(point.x, point.y);
    },
    onDragOver(event: React.DragEvent<HTMLDivElement>) {
      if (gm && editorOpen && editTab === "images" && [...event.dataTransfer.types].includes("Files")) {
        event.preventDefault();
        event.stopPropagation();
        return;
      }
      // (A link from a quick slot, a book or the Sound window: the GM's, as a pin or a sound on the map.)
      if (["application/x-kraken-record", "application/x-kraken-ct", "application/x-kraken-faction", "application/x-kraken-damage", "application/x-kraken-card", SET_FACTION_DRAG, ...(gm ? ["text/kraken-slot", "text/kraken-sound", ENCOUNTER_SPOT_DRAG] : [])].some((type) => [...event.dataTransfer.types].includes(type)) || carriesCreatureDrop([...event.dataTransfer.types])) {
        event.preventDefault();
        event.stopPropagation();
      }
    },
    onDrop(event: React.DragEvent<HTMLDivElement>) {
      // An unplaced encounter token dragged from an Encounter window's Placement row onto this map.
      const encSpotRaw = gm ? event.dataTransfer.getData(ENCOUNTER_SPOT_DRAG) : "";
      if (encSpotRaw) {
        event.preventDefault();
        event.stopPropagation();
        const point = worldAt(cssX(event.clientX), cssY(event.clientY));
        if (point) {
          try {
            const payload = JSON.parse(encSpotRaw) as DroppedEncounterSpot;
            if (encounterPlacementStore.placeDropped(payload, point.x, point.y)) {
              setHint(`Placed ${payload.name} on map.`);
              window.setTimeout(() => setHint(""), 2500);
            }
          } catch {
            /* ignore malformed drag payload */
          }
        }
        return;
      }
      if (gm && editorOpen && editTab === "images" && event.dataTransfer.files.length && !event.dataTransfer.types.includes("text/kraken-slot") && window.kraken) {
        // A picture file dropped on the map: into the tile library, then onto the map where it fell (not a new map).
        event.preventDefault();
        event.stopPropagation();
        const point = worldAt(cssX(event.clientX), cssY(event.clientY));
        for (const file of [...event.dataTransfer.files].slice(0, 10)) {
          void file
            .arrayBuffer()
            .then((bytes) => window.kraken!.addDecal(file.name, new Uint8Array(bytes), "tile"))
            .then((made) => placePicture(made.id, actions.decalUrl ? actions.decalUrl(made.id, "tile") : "", point, (tile) => actions.tile?.("add", { tile }), made.name))
            .catch((error) => setHint(error instanceof Error ? error.message : String(error)));
        }
        return;
      }
      // An ability card dropped on a creature's token (or open ground for AoE templates):
      // that creature becomes the only target, then the spell is cast or the weapon attacks.
      const card = event.dataTransfer.getData("application/x-kraken-card");
      if (card) {
        event.preventDefault();
        event.stopPropagation();
        const at = worldAt(cssX(event.clientX), cssY(event.clientY));
        const hit = tokenAt(at);
        const target = entryFor(hit);
        let used: { recordId: string; entryId: string; kind: string; name: string; powerKey?: string; slot?: number; weapon: string; item?: string; use?: boolean; spent?: boolean; id?: string };
        try {
          used = JSON.parse(card) as typeof used;
        } catch {
          return; // not a card
        }
        {
          const refuse = (why: string) => {
            setHint(why);
            window.setTimeout(() => setHint((now) => (now === why ? "" : now)), 4000);
          };
          if (used.kind === "item" && used.use) {
            if (!hit) refuse("Drop the item on a creature's token.");
            else {
              setHint("");
              dropOnCreature(event.dataTransfer, { tokenId: hit.id, entryId: target?.id }, { ct: actions.ct }, gmSeat);
            }
          } else if (used.kind !== "spell" && used.kind !== "weapon") {
            refuse("Turn that card over to read or use it from the hand.");
          } else if (used.kind === "spell" && used.spent) {
            refuse(`No spell slot left for ${used.name}.`);
          } else if (!used.entryId) refuse("Your character is not in the fight: add them to the combat tracker first.");
          else if (!hit && used.kind === "spell" && at) {
            // A spell dropped on open ground: its area's template there (a Fireball's centre), then cast at everyone inside.
            setHint("");
            actions.ct("cast", { recordId: used.recordId, power: used.powerKey || used.name, ...(used.slot ? { slot: used.slot } : {}), template: { x: Math.round(at.x), y: Math.round(at.y) } });
            window.dispatchEvent(new CustomEvent("kraken-card-used", { detail: used.id ?? "" }));
          } else if (!target) refuse(hit ? `${hit.name} is not on the combat tracker.` : "Drop the card on a creature's token.");
          else {
            setHint("");
            actions.ct("clear-targets", { id: used.entryId });
            actions.ct("target", { sourceId: used.entryId, targetId: target.id, on: true });
            if (used.kind === "spell") actions.ct("cast", { recordId: used.recordId, power: used.powerKey || used.name, ...(used.slot ? { slot: used.slot } : {}) });
            else actions.ct("attack", { recordId: used.recordId, weapon: used.weapon });
            window.dispatchEvent(new CustomEvent("kraken-card-used", { detail: used.id ?? "" }));
          }
        }
        return;
      }
      // A damage or healing roll from chat, an effect, or a CT/sheet action dropped on a creature's token.
      if (carriesCreatureDrop([...event.dataTransfer.types])) {
        event.preventDefault();
        event.stopPropagation();
        const hit = tokenAt(worldAt(cssX(event.clientX), cssY(event.clientY)));
        if (!hit) {
          setHint("Drop it on a creature's token.");
          return;
        }
        dropOnCreature(event.dataTransfer, { tokenId: hit.id, entryId: entryFor(hit)?.id }, { ct: actions.ct, effects: actions.effects, entryOfRecord: (recordId) => actions.combat?.entries.find((item) => item.recordId === recordId)?.id }, gmSeat);
        return;
      }
      const damage = event.dataTransfer.getData("application/x-kraken-damage");
      if (damage && gmSeat) {
        event.preventDefault();
        event.stopPropagation();
        const at = worldAt(cssX(event.clientX), cssY(event.clientY));
        const hit = tokenAt(at);
        const entry = entryFor(hit);
        try {
          const roll = JSON.parse(damage) as { amount: number; heal?: boolean };
          if (entry && roll.amount > 0) actions.ct(roll.heal ? "heal" : "damage", { id: entry.id, amount: roll.amount });
          else setHint(hit ? `${hit.name} is not on the combat tracker.` : "Drop it on a creature's token.");
        } catch {
          /* not a roll */
        }
        return;
      }
      // A side's icon from the combat tracker dropped on a token (the GM's): that token's side, as its menu's.
      const side = event.dataTransfer.getData(SET_FACTION_DRAG);
      if (side && gmSeat) {
        event.preventDefault();
        event.stopPropagation();
        const hit = tokenAt(worldAt(cssX(event.clientX), cssY(event.clientY)));
        if (!hit) setHint("Drop it on a creature's token.");
        else if (["friend", "neutral", "foe"].includes(side) && hit.faction !== side) actions.updateToken(hit.id, { faction: side as "friend" | "neutral" | "foe" });
        return;
      }
      // A side from the combat tracker (FG's faction chip): all of it in formation where it fell.
      const faction = event.dataTransfer.getData("application/x-kraken-faction");
      if (faction && gmSeat) {
        event.preventDefault();
        event.stopPropagation();
        const at = worldAt(cssX(event.clientX), cssY(event.clientY));
        if (at) actions.ct("place-faction", { faction, x: at.x, y: at.y });
        return;
      }
      // A creature from the combat tracker (the GM's): its token where it fell.
      const entryId = event.dataTransfer.getData("application/x-kraken-ct");
      if (entryId && gmSeat) {
        event.preventDefault();
        event.stopPropagation();
        const at = worldAt(cssX(event.clientX), cssY(event.clientY));
        if (at) actions.ct("place-token", { id: entryId, x: at.x, y: at.y });
        return;
      }
      // A character, NPC, or party token dragged from a character sheet, party sheet, or Characters list:
      // checked BEFORE text/kraken-slot so dragging a sheet's portrait/token places the token instead of a pin!
      const recordId = event.dataTransfer.getData("application/x-kraken-record");
      if (recordId) {
        event.preventDefault();
        event.stopPropagation();
        const point = worldAt(cssX(event.clientX), cssY(event.clientY));
        if (point) actions.placeToken(recordId, point.x, point.y);
        return;
      }
      // A link dragged onto the map (the GM's): a campaign record or note, a book page or picture, a sound
      // (mapDrops.ts says what each makes): a clickable map pin, a sound placed on the map, or an image layer.
      const slotRaw = event.dataTransfer.getData("text/kraken-slot") || (() => {
        // The Sound window's drag carries the sound as its own type too.
        try {
          const ref = JSON.parse(event.dataTransfer.getData("text/kraken-sound")) as { sound?: string; kind?: string; label?: string };
          return ref.sound ? JSON.stringify({ kind: "sound", sound: ref.sound, soundKind: ref.kind, label: ref.label }) : "";
        } catch {
          return "";
        }
      })();
      if (slotRaw && gm && actions.label) {
        let dropped: DroppedLink | null = null;
        try {
          dropped = JSON.parse(slotRaw) as DroppedLink;
        } catch {
          /* not a link */
        }
        const made = dropOnMap(dropped, { imagesTab: editorOpen && editTab === "images" && Boolean(window.kraken) });
        if (made.do !== "none" || made.why) {
          event.preventDefault();
          event.stopPropagation();
          const at = worldAt(cssX(event.clientX), cssY(event.clientY));
          if (made.do === "none") setHint(made.why);
          else if (at && made.do === "pin") actions.label("add", { label: { x: Math.round(at.x), y: Math.round(at.y), text: made.text, icon: "pin", size: 0.7, link: made.link } });
          else if (at && made.do === "map-sound") actions.mapSound?.("add", { sound: { sound: made.sound, x: Math.round(at.x), y: Math.round(at.y), name: made.name } });
          else if (at && made.do === "tile") {
            // The book's picture into the tile library, then onto the map where it fell (as a picture file dropped here).
            const url = actions.bookUrl?.("picture", made.book, made.file) ?? "";
            void fetch(url)
              .then((response) => {
                if (!response.ok) throw new Error(`${made.name} could not be read.`);
                return response.arrayBuffer();
              })
              .then((bytes) => window.kraken!.addDecal(made.file.split("/").pop() || made.name, new Uint8Array(bytes), "tile"))
              .then((tile) => placePicture(tile.id, actions.decalUrl ? actions.decalUrl(tile.id, "tile") : "", at, (layer) => actions.tile?.("add", { tile: layer }), made.name))
              .catch((error) => setHint(error instanceof Error ? error.message : String(error)));
          }
          return;
        }
      }
    },
  };
}
