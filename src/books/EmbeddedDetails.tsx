import type { ReactNode } from "react";

type Skill = { label?: unknown; rating?: unknown; base?: unknown; total?: unknown };

// Read the values on this character. A shortcut to the rules text may be absent.
export function EmbeddedSkills({ skills }: { skills: unknown }) {
  if (!skills || typeof skills !== "object") return null;
  const rows = Object.entries(skills as Record<string, Skill>).flatMap(([id, row]) => {
    const rating = row?.rating ?? row?.total;
    if (typeof row?.label !== "string" || !row.label.trim() ||
        (typeof rating !== "string" && typeof rating !== "number")) return [];
    return [<tr key={id}><th scope="row">{row.label}</th>
      <td>{typeof row.base === "number" || typeof row.base === "string" ? row.base : "—"}</td>
      <td>{rating}</td></tr>];
  });
  return rows.length ? <section className="record-list"><h4>Skills on this character</h4>
    <table className="record-table"><thead><tr><th>Skill</th><th>Base</th><th>Rating</th></tr></thead>
      <tbody>{rows}</tbody></table></section> : null;
}

export function ParcelDetails({ dm, description, format }: {
  dm: boolean; description: unknown; format: (text: string) => ReactNode;
}) {
  if (!dm || typeof description !== "string" || !description.trim()) return null;
  return <details><summary>Parcel description</summary>{format(description)}</details>;
}
