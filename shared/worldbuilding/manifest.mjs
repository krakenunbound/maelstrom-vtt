// @ts-check
// Worldbuilding: no game rules. Its characters are the core's system-free sheet (docs/core-ui-design.md, decision 7):
// a concept line under the name, fields the table makes up (a number rolls d20 + it, or its own formula),
// resources (HP is the one the tracker wounds), the inventory with its containers, coins, abilities and notes.
// The data and its edits are shared/worldbuilding/sheet.mjs; the host electron/worldbuilding.cjs (no rules run).
import { EDIT } from "./sheet.mjs";

/** @type {import("../rulesets/types").RulesetManifest} */
export default {
  id: "worldbuilding",
  names: ["Worldbuilding"],
  blurb: "No game rules: maps, tokens, chat and dice for any system.",
  engine: null,
  host: { module: "electron/worldbuilding.cjs" },
  // The modifier box's keys beside the chat (shared/rulesets/modifiers.mjs).
  dice: { modifiers: { presets: ["plus2", "minus2"] } },
  // No wizard: New character is a blank sheet, filled by hand.
  blank: true,
  features: [],
  party: { currency: ["PP", "GP", "EP", "SP", "CP"], xp: "xp" },
  sheet: {
    level: "inherit",
    className: "sheet-5e sheet-worldbuilding",
    header: {
      identity: [
        { path: "concept", label: "Concept", kind: "text", note: "Concept or role", hook: "concept", box: { className: "wide" } },
        { path: "exp", label: "Experience", kind: "number", note: "XP", hook: "exp" },
      ],
    },
    tabs: [
      {
        id: "main",
        parts: [
          { part: "custom", component: "worldbuilding.fields" },
          { part: "custom", component: "worldbuilding.resources" },
        ],
      },
      {
        id: "inventory",
        page: "panel",
        parts: [
          {
            part: "list",
            path: "inventorylist",
            hook: "item",
            select: { path: "carried", kind: "select", number: true, label: "{name} carried", title: "Ready (worn or in hand), carried or left behind", options: [{ value: "2", label: "Ready" }, { value: "1", label: "Carried" }, { value: "0", label: "Left behind" }] },
            fields: [{ path: "count", kind: "number", label: "{name} count", default: 1, zeroIsEmpty: true }],
            name: { path: "name" },
            head: { select: "Status", fields: ["#"], name: "Item" },
            details: [{ text: "{type}" }, { text: "{weight} lb.", when: { has: "weight" } }],
            remove: { aria: "Drop {name}", title: "Drop it" },
            empty: "Nothing yet: add an item by name, or drag one here from the sidebar's lists.",
          },
          { part: "custom", component: "worldbuilding.addItem" },
          { part: "coins", path: "coins", aria: "{name}", upper: true, add: true },
        ],
      },
      {
        id: "abilities",
        page: "panel",
        parts: [{ part: "notes", fields: [{ path: "abilities", label: "Abilities", kind: "textarea", bare: true }] }],
      },
      {
        id: "notes",
        page: "panel",
        parts: [{ part: "notes", fields: ["appearance", "notes"].map((key) => ({ path: key, label: key[0].toUpperCase() + key.slice(1), kind: "textarea", bare: true })) }],
      },
    ],
  },
  edit: EDIT,
};
