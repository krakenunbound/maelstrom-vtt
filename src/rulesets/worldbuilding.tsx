import { useState } from "react";
import { Field } from "../core/fields/Field";
import { useSheet } from "../core/sheet/context";
import { Icon } from "../ui/icons";
import { DEFAULT_FORMULA, formulaOf, hpKey, resourceValue, rowsOf } from "../../shared/worldbuilding/sheet.mjs";

// Worldbuilding's own parts (docs/core-ui-design.md, decision 7): the fields the table makes up and the resources.
// The rest of its sheet is the core's, laid out by shared/worldbuilding/manifest.mjs. Every change is an edit the
// host takes as typed (electron/worldbuilding.cjs); a number field rolls through the sheet's check (siege-check).

// A line to type a new row's label into: Enter (not while an input method is composing) or the + adds it.
function AddRow({ label, onAdd, hook }: { label: string; onAdd: (text: string) => void; hook: string }) {
  const [text, setText] = useState("");
  const add = () => {
    if (!text.trim()) return;
    onAdd(text.trim());
    setText("");
  };
  return (
    <p className="cc-inline wb-add">
      <input className="cc-field wide" aria-label={label} placeholder={label} value={text} maxLength={60} onChange={(event) => setText(event.target.value)} onKeyDown={(event) => event.key === "Enter" && !event.nativeEvent.isComposing && add()} />
      <button type="button" className="ghost icon-button" data-action={hook} title={label} aria-label={label} disabled={!text.trim()} onClick={add}>
        <Icon name="plus" size={14} />
      </button>
    </p>
  );
}

// The custom fields: a label and a value each, a number or words; a number rolls (d20 + it, or its own formula).
export function WbFields() {
  const { record, session, data, editable, change } = useSheet();
  const [open, setOpen] = useState("");
  const fields = rowsOf(data.fields);
  return (
    <section className="cc-panel wb-fields">
      <h4>Fields</h4>
      {fields.length ? (
        <ul className="wb-rows">
          {fields.map(([key, field]) => {
            const label = String(field.label ?? "");
            const number = field.kind !== "text";
            const formula = formulaOf(field);
            return (
              <li key={key} data-field={label}>
                <Field value={label} editable={editable} label={`${label} label`} className="wb-label" onSave={(value) => change(`fields.${key}.label`, value)} />
                <Field value={field.value} number={number} editable={editable} label={label} className={number ? "wb-value" : "wb-value wide"} onSave={(value) => change(`fields.${key}.value`, number ? Number(value) || 0 : value)} />
                {number && editable ? (
                  <button type="button" className="ghost icon-button" data-action="field-roll" title={`Roll ${label}: ${formula}`} aria-label={`Roll ${label}`} onClick={() => session.siegeCheck(record.id, key, 0, false, { kind: "check" })}>
                    <Icon name="d20" size={15} />
                  </button>
                ) : null}
                {editable ? (
                  <>
                    <button type="button" className={open === key ? "ghost icon-button on" : "ghost icon-button"} data-action="field-settings" title={`${label}: kind and roll`} aria-label={`${label}: kind and roll`} aria-expanded={open === key} onClick={() => setOpen(open === key ? "" : key)}>
                      <Icon name="settings" size={14} />
                    </button>
                    <button type="button" className="ghost icon-button" data-action="field-remove" title={`Remove ${label}`} aria-label={`Remove ${label}`} onClick={() => change(`fields.${key}`, null)}>
                      <Icon name="trash" size={14} />
                    </button>
                  </>
                ) : null}
                {open === key && editable ? (
                  <span className="cc-inline wb-more">
                    <select className="cc-field" aria-label={`${label} kind`} value={number ? "number" : "text"} onChange={(event) => change(`fields.${key}.kind`, event.target.value)}>
                      <option value="number">Number</option>
                      <option value="text">Text</option>
                    </select>
                    {number ? (
                      <label className="cc-inline" title="The dice it rolls: {value} is the field's value">
                        Roll <Field value={String(field.formula ?? "")} editable={editable} label={`${label} roll formula`} className="wb-formula" onSave={(value) => change(`fields.${key}.formula`, value.trim() || null)} />
                        <small className="hint">{field.formula ? "" : DEFAULT_FORMULA}</small>
                      </label>
                    ) : null}
                  </span>
                ) : null}
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="hint">No fields yet: add one (Strength, Sanity, Reputation...). A number rolls d20 + it.</p>
      )}
      {editable ? <AddRow label="Add a field" hook="field-add" onAdd={(text) => change("fields.add", { label: text, kind: "number", value: 0 })} /> : null}
    </section>
  );
}

// The resources: a label, a value and its most each (HP is the one the combat tracker wounds).
export function WbResources() {
  const { data, editable, change } = useSheet();
  const hp = hpKey(data);
  const resources = rowsOf(data.resources);
  return (
    <section className="cc-panel wb-resources">
      <h4>Resources</h4>
      {resources.length ? (
        <ul className="wb-rows">
          {resources.map(([key, resource]) => {
            const label = String(resource.label ?? "");
            return (
              <li key={key} data-resource={label} title={key === hp ? "The hit points the combat tracker wounds" : undefined}>
                <Field value={label} editable={editable} label={`${label} label`} className="wb-label" onSave={(value) => change(`resources.${key}.label`, value)} />
                <Field value={resourceValue(data, key)} number editable={editable} label={`${label} now`} className="wb-value" onSave={(value) => change(`resources.${key}.value`, Number(value) || 0)} />
                <span aria-hidden="true">/</span>
                <Field value={resource.max} number editable={editable} label={`${label} most`} className="wb-value" onSave={(value) => change(`resources.${key}.max`, Number(value) || 0)} />
                {editable ? (
                  <button type="button" className="ghost icon-button" data-action="resource-remove" title={`Remove ${label}`} aria-label={`Remove ${label}`} onClick={() => change(`resources.${key}`, null)}>
                    <Icon name="trash" size={14} />
                  </button>
                ) : null}
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="hint">No resources yet: add one (HP, Mana, Fuel...). One called HP is the hit points the tracker wounds.</p>
      )}
      {editable ? <AddRow label="Add a resource" hook="resource-add" onAdd={(text) => change("resources.add", { label: text, value: 0, max: 0 })} /> : null}
    </section>
  );
}

// An item by name onto the inventory (or drag one from the sidebar's lists).
export function WbAddItem() {
  const { editable, change } = useSheet();
  return editable ? <AddRow label="Add an item" hook="item-add" onAdd={(text) => change("inventory.add", text)} /> : null;
}
