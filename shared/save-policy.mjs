// Units are minutes except retention (backup count). The GM can tune the
// schedule per campaign. Permanent edits, explicit saves and exit stay protected.
export const saveChoices = {
  combat: [1, 2, 5, 10],
  editor: [1, 2, 5, 10],
  table: [1, 2, 5, 10, 15, 30],
  consolidate: [15, 30, 60, 120],
  backup: [15, 30, 60, 120],
  retention: [5, 10, 15, 20, 30],
};
export const saveDefaults = { combat: 2, editor: 2, table: 10, consolidate: 60, backup: 60, retention: 10 };
export function savePolicy(input = {}) {
  const result = { ...saveDefaults };
  for (const [key, choices] of Object.entries(saveChoices)) {
    if (choices.includes(input?.[key])) result[key] = input[key];
  }
  return result;
}
