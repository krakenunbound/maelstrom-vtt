import type { Part } from "../../../shared/rulesets/types";
import { Icon } from "../../ui/icons";
import { Field } from "../fields/Field";
import { at, fill, holds, nodesOf, num, rows, textOf, useSheet, type Format, type Row, type Scope } from "../sheet/context";
import { FieldView } from "./FieldView";
import { CONTAINERS, packedOrder, packingLoop } from "../../../shared/bookkeeping/bookkeeping.mjs";
import { rulesetFor } from "../../../shared/rulesets/registry.mjs";
import { useState } from "react";
import { actionDrag, rollKindOf, rollIconOf, rollLabel } from "./RollButton";
import { INVENTORY_DRAG, STASH_DRAG } from "./inventoryDrag";

// A list of the record's id-* rows (FG's windowlist): a leading select or check, the name and
// its details, the row's buttons, drop it; a line to add one; a sheet-wide choice its buttons read.
// Containers on the inventory (the GM asked for better than FG's typed location): a backpack, sack or
// bag of holding takes an item dragged onto it; an item in one says so (x takes it out); a container is
// dropped or picked up in one click, its contents with it (their weight follows, bookkeeping.mjs).

const containerOf = (item: Row) => Number(item.capacity) > 0 || CONTAINERS.some((kind: { match: string }) => new RegExp(kind.match, "i").test(String(item.name ?? "")));

export function List({ spec, formats }: { spec: Extract<Part, { part: "list" }>; formats: Record<string, Format> }) {
  const sheet = useSheet();
  const { editable, modifiers } = sheet;
  // Only where the game's host takes an item's location (its manifest's edit whitelist).
  const packs = spec.path === "inventorylist" && (rulesetFor(sheet.session.ruleset ?? "").edit?.string ?? []).includes("inventorylist.*.location");
  // Packed items under their container, a container in another under that one (depth: how deep).
  const tree = packs ? (packedOrder(rulesetFor(sheet.session.ruleset ?? "").bookkeeping ?? null, sheet.data) as [string, Row, number][]) : [];
  const depthOf = new Map(tree.map(([key, , depth], index) => [key, { depth, index }]));
  const listed = rows(at(sheet.data, spec.path));
  const items = packs ? [...listed].sort((a, b) => (depthOf.get(a[0])?.index ?? 0) - (depthOf.get(b[0])?.index ?? 0)) : listed;
  // Would packing this row in that container put it inside itself or inside what it holds?
  const loops = (key: string, bag: string) => bag.trim().toLowerCase() === String((listed.find(([other]) => other === key)?.[1] ?? {}).name ?? "").trim().toLowerCase() || Boolean(packingLoop(sheet.data, [{ path: `inventorylist.${key}.location`, value: bag }]));
  const [over, setOver] = useState("");
  const modifier = spec.modifier ? <ModifierView spec={spec.modifier} /> : null;
  // The containers on this list (backpacks, sacks...), for an item's Put in.
  const bagNames = packs ? items.filter(([, item]) => containerOf(item)).map(([, item]) => String(item.name ?? "").trim()).filter(Boolean) : [];
  return (
    <>
      {spec.label ? <h4>{spec.label}</h4> : null}
      {modifier && spec.modifier?.place === "top" ? modifier : null}
      <ul
        className={`${spec.className ?? "five-items"}${spec.head && items.length ? " has-head" : ""}`}
        {...(spec.count ? { [`data-${spec.count}`]: items.length } : {})}
        {...(spec.path === "inventorylist" && editable
          ? {
              onDragOver: (event: React.DragEvent) => {
                if (event.dataTransfer.types.includes(STASH_DRAG)) event.preventDefault();
              },
              onDrop: (event: React.DragEvent) => {
                const id = event.dataTransfer.getData(STASH_DRAG);
                if (!id) return;
                event.preventDefault();
                event.stopPropagation();
                sheet.session.partyStash({ action: "take", id, character: sheet.record.id });
              },
            }
          : {})}
      >
        {spec.head && items.length ? (
          <li className={`cc-list-head${spec.head.actions?.length ? " has-action-heads" : ""}`} aria-hidden="true">
            {spec.select ? <small className="h-select">{spec.head.select ?? ""}</small> : null}
            {(spec.fields ?? []).map((field, index) => (
              <small key={field.path} className={`h-field${field.kind === "grip" ? " h-grip" : ""}`}>
                {spec.head?.fields?.[index] ?? ""}
              </small>
            ))}
            <small className="h-name">{spec.head.name}</small>
            {spec.head.actions?.length ? (
              <span className="h-actions">
                {spec.head.actions.map((label) => (
                  <small key={label} className="h-action">
                    {label}
                  </small>
                ))}
              </span>
            ) : null}
            {spec.head.end ? <small className="h-end">{spec.head.end}</small> : null}
          </li>
        ) : null}
        {items.map(([key, item]) => {
          const scope: Scope = { row: item, extra: { key }, data: sheet.data };
          const name = String(at(item, spec.name.path) ?? spec.name.else ?? "");
          // A row's details read the row alone (as an FG list item's fields): an item with no "ac" never shows the character's.
          const own: Scope = { row: item, extra: { key }, data: {} };
          const rawDetails = Array.isArray(spec.details) ? spec.details : typeof spec.details === "string" ? [{ text: spec.details }] : [];
          const details = rawDetails.filter((detail) => holds(detail.when, own, sheet)).map((detail) => (detail.format ? (formats[detail.format]?.(item) ?? "") : fill(detail.text ?? "", own))).filter(Boolean);
          const title = spec.name.title?.map((path) => String(at(item, path) ?? "")).find(Boolean) ?? (spec.name.title ? "" : undefined);
          const words = (
            <>
              {spec.name.bold ? <b>{name}</b> : name}
              {spec.name.after !== undefined ? textOf(spec.name.after, own, modifiers) : null}
              {/* A list with details always has their line (empty or not), as every list on the hand-made sheets did, unless hideEmpty. */}
              {spec.small ? (
                <>
                  {" "}
                  <small className="hint">{nodesOf(spec.small, own, modifiers)}</small>
                </>
              ) : spec.details && spec.hideEmpty && !details.length ? (
                <> </>
              ) : spec.details ? (
                <>
                  {" "}
                  <small className="hint">{details.join(spec.sep ?? " · ")}</small>
                </>
              ) : null}
            </>
          );
          // Small words after the name or after the buttons (2E's "(nonproficient)", 3.5E's critical range).
          const smalls = (place: "name" | "end") =>
            (spec.smalls ?? [])
              .filter((item) => item.place === place && holds(item.when, scope, sheet))
              .map((item, index) => (
                <small key={`${place}-${index}`} className="hint" title={item.title} {...(item.attr ? { [`data-${item.attr.name}`]: item.attr.value } : {})}>
                  {nodesOf(item.text, scope, modifiers)}
                </small>
              ));
          const container = packs && containerOf(item);
          const inside = packs ? String(item.location ?? "").trim() : "";
          // Carried unless it says otherwise (FG's carried: 0 not carried, 1 carried, 2 equipped).
          const held = item.carried === undefined || item.carried === "" ? 1 : num(item.carried);
          const bag = spec.path === "inventorylist" && editable
            ? {
                draggable: true,
                onDragStart: (event: React.DragEvent) => {
                  if ((event.target as HTMLElement).closest?.("button, input, select")) return;
                  event.dataTransfer.setData(INVENTORY_DRAG, `${sheet.record.id}|${key}`);
                  event.dataTransfer.effectAllowed = "move";
                },
                ...(packs && container
                  ? {
                      onDragOver: (event: React.DragEvent) => {
                        if (!event.dataTransfer.types.includes(INVENTORY_DRAG)) return;
                        event.preventDefault();
                        setOver(key);
                      },
                      onDragLeave: () => setOver(""),
                      onDrop: (event: React.DragEvent) => {
                        setOver("");
                        const [record, moved] = event.dataTransfer.getData(INVENTORY_DRAG).split("|");
                        if (record !== sheet.record.id || !moved || moved === key || loops(moved, name)) return;
                        event.preventDefault();
                        event.stopPropagation();
                        sheet.change(`${spec.path}.${moved}.location`, name);
                      },
                    }
                  : {}),
              }
            : {};
          const droppedWeapon = spec.path === "attacks" && item.hands !== undefined && num(item.hands) === 0;
          return (
            <li key={key} {...(spec.hook ? { [`data-${spec.hook}`]: key } : {})} {...bag} {...(inside ? { style: { "--depth": Math.max(1, depthOf.get(key)?.depth ?? 1) } as React.CSSProperties, "data-depth": Math.max(1, depthOf.get(key)?.depth ?? 1) } : {})} className={[container ? "is-container" : "", over === key ? "drop-over" : "", inside ? "in-container" : "", droppedWeapon ? "is-dropped" : ""].filter(Boolean).join(" ") || undefined} {...(container ? { "data-container": name } : {})}>
              {spec.select ? <FieldView spec={spec.select} scope={scope} base={`${spec.path}.${key}`} /> : null}
              {(spec.fields ?? [])
                .filter((field) => holds(field.when, own, sheet))
                .map((field) => (
                  <FieldView key={field.path} spec={field} scope={scope} base={`${spec.path}.${key}`} />
                ))}
              {spec.path === "inventorylist" && typeof item.picture === "string" && item.picture ? <img className="item-thumb" src={sheet.session.recordArtUrl(sheet.record.id, "portrait", key)} alt="" loading="lazy" draggable={false} onError={(event) => (event.currentTarget.style.display = "none")} /> : null}
              {spec.check ? (
                <label className="cc-inline">
                  <FieldView spec={spec.check} scope={scope} base={`${spec.path}.${key}`} /> {words}
                </label>
              ) : spec.name.flat ? (
                <span className="cc-row-name">{words}</span>
              ) : (
                <span className="cc-row-name" title={title}>{words}</span>
              )}
              {droppedWeapon ? <small className="cc-dropped-tag">Dropped</small> : null}
              {smalls("name")}
              <span className="cc-row-actions">
                {(spec.rowActions ?? [])
                  .filter((action) => holds(action.when, scope, sheet))
                  .map((action) => {
                    const kind = rollKindOf(action.hook, action.action);
                    const icon = rollIconOf(kind);
                    return (
                      <button
                        key={action.hook}
                        type="button"
                        className={action.className}
                        data-action={action.hook}
                        data-roll-kind={kind || undefined}
                        disabled={!editable || droppedWeapon}
                        title={droppedWeapon ? "Dropped — click Pick up to use this weapon again" : action.title ? textOf(action.title, scope, modifiers) : undefined}
                        onClick={(event) => sheet.act(action.action, { key, shift: event.shiftKey })}
                        {...actionDrag(action.action, sheet.record.id, key, editable && !droppedWeapon)}
                      >
                        {icon ? <Icon name={icon} size={13} /> : null}
                        <span>{rollLabel(nodesOf(action.label, scope, modifiers))}</span>
                      </button>
                    );
                  })}
              </span>
              {smalls("end")}
              {inside ? (
                <span className="in-bag" data-in-container={inside} title={`In the ${inside}`}>
                  in {inside}
                  {editable ? (
                    <button type="button" className="ghost" aria-label={`Take ${name} out of the ${inside}`} onClick={() => sheet.change(`${spec.path}.${key}.location`, "")}>
                      ×
                    </button>
                  ) : null}
                </span>
              ) : null}
              {packs && editable && !inside && bagNames.some((bag) => !loops(key, bag)) ? (
                // Put in a container (as dragging it onto one): it goes where the container goes.
                <select className="cc-field put-in" aria-label={`Put ${name} in a container`} title="Put it in a container: dropped and picked up with it" value="" data-action="put-in" onChange={(event) => event.target.value && sheet.change(`${spec.path}.${key}.location`, event.target.value)}>
                  <option value="">Put in…</option>
                  {bagNames.filter((bag) => !loops(key, bag)).map((bag) => (
                    <option key={bag} value={bag}>
                      {bag}
                    </option>
                  ))}
                </select>
              ) : null}
              {container && editable ? (
                <button type="button" className="ghost bag-toggle" data-action={held > 0 ? "container-drop" : "container-pickup"} title={held > 0 ? `Drop the ${name}: what is packed in it is dropped with it` : `Pick the ${name} up again, and what is packed in it`} onClick={() => sheet.change(`${spec.path}.${key}.carried`, held > 0 ? 0 : 1)}>
                  <Icon name={held > 0 ? "leave" : "hand"} size={13} /> {held > 0 ? "Drop" : "Pick up"}
                </button>
              ) : null}
              {editable && spec.remove ? (
                <button type="button" className="ghost" title={spec.remove.title} aria-label={textOf(spec.remove.aria, scope, modifiers)} onClick={() => (spec.remove?.action ? sheet.act(spec.remove.action, { key }) : sheet.change(`${spec.path}.${key}`, null))}>
                  ×
                </button>
              ) : null}
            </li>
          );
        })}
      </ul>
      {spec.empty && items.length === 0 ? <p className="hint">{spec.empty}</p> : null}
      {editable && spec.add ? (
        <AddLine add={spec.add} before={spec.modifier?.place === "bottom" ? modifier : null} />
      ) : null}
    </>
  );
}
function AddLine({ add, before }: { add: NonNullable<Extract<Part, { part: "list" }>["add"]>; before: React.ReactNode }) {
  const sheet = useSheet();
  const line = (
    <label className={before ? "cc-labelled grow" : "cc-labelled"}>
      <Field value="" editable={sheet.editable} label={add.label} onSave={(value) => value.trim() && sheet.act(add.action, { value })} />
      <small>{add.note}</small>
    </label>
  );
  return before ? (
    <p className="cc-inline">
      {before}
      {line}
    </p>
  ) : (
    line
  );
}
function ModifierView({ spec }: { spec: NonNullable<Extract<Part, { part: "list" }>["modifier"]> }) {
  const sheet = useSheet();
  const value = sheet.modifiers[spec.key];
  return spec.kind === "check" ? (
    <label className="cc-inline" title={spec.title}>
      <input type="checkbox" checked={Boolean(value)} onChange={(event) => sheet.setModifier(spec.key, event.target.checked)} /> {spec.label}
    </label>
  ) : (
    <label className="cc-inline" title={spec.title}>
      <select className="cc-field" aria-label={spec.label} value={String(value ?? "")} onChange={(event) => sheet.setModifier(spec.key, event.target.value)}>
        {(spec.options ?? []).map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
    </label>
  );
}
