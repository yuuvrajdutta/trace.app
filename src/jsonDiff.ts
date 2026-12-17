
export type JsonChange = {
  kind: "added" | "removed" | "modified";
  path: string;
  before?: unknown;
  after?: unknown;
};

export function compareJson(
  before: unknown,
  after: unknown,
  path = "$"
): JsonChange[] {
  const changes: JsonChange[] = [];

  if (JSON.stringify(before) === JSON.stringify(after)) {
    return changes;
  }

  const isObject = (value: unknown): value is Record<string, unknown> =>
    value !== null && typeof value === "object" && !Array.isArray(value);

  if (isObject(before) && isObject(after)) {
    const keys = new Set([...Object.keys(before), ...Object.keys(after)]);

    for (const key of keys) {
      const nextPath = `${path}.${key}`;
      const hasBefore = Object.prototype.hasOwnProperty.call(before, key);
      const hasAfter = Object.prototype.hasOwnProperty.call(after, key);

      if (!hasBefore) {
        changes.push({
          kind: "added",
          path: nextPath,
          after: after[key],
        });
      } else if (!hasAfter) {
        changes.push({
          kind: "removed",
          path: nextPath,
          before: before[key],
        });
      } else {
        changes.push(...compareJson(before[key], after[key], nextPath));
      }
    }

    return changes;
  }

  if (Array.isArray(before) && Array.isArray(after)) {
    const length = Math.max(before.length, after.length);

    for (let i = 0; i < length; i++) {
      const nextPath = `${path}[${i}]`;

      if (i >= before.length) {
        changes.push({
          kind: "added",
          path: nextPath,
          after: after[i],
        });
      } else if (i >= after.length) {
        changes.push({
          kind: "removed",
          path: nextPath,
          before: before[i],
        });
      } else {
        changes.push(...compareJson(before[i], after[i], nextPath));
      }
    }

    return changes;
  }

  changes.push({
    kind: "modified",
    path,
    before,
    after,
  });

  return changes;
}
