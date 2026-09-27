const MAX_DEPTH = 8;
const MAX_ITEMS = 200;

/**
 * Makes any value JSON safe: errors, dates, maps, bigints and circular references become plain data.
 * Very deep or very large structures are cut, the server cuts long fields anyway.
 */
export function normalize(value: unknown, depth = 0, seen: WeakSet<object> = new WeakSet()): unknown {
  if (value === null || typeof value === "string" || typeof value === "boolean") {
    return value;
  }

  if (typeof value === "number") {
    return Number.isFinite(value) ? value : String(value);
  }

  if (typeof value === "bigint") {
    return value.toString();
  }

  if (value === undefined || typeof value === "function" || typeof value === "symbol") {
    return undefined;
  }

  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? "Invalid Date" : value.toISOString();
  }

  if (value instanceof Error) {
    return { name: value.name, message: value.message, stack: value.stack };
  }

  if (depth >= MAX_DEPTH) {
    return `Over ${MAX_DEPTH} levels, left out`;
  }

  if (seen.has(value)) {
    return "[Circular]";
  }

  seen.add(value);

  try {
    if (Array.isArray(value)) {
      const items = value.slice(0, MAX_ITEMS).map((item) => normalize(item, depth + 1, seen) ?? null);

      if (value.length > MAX_ITEMS) {
        items.push(`Over ${MAX_ITEMS} items, the rest is left out`);
      }

      return items;
    }

    if (value instanceof Map) {
      return normalize(Object.fromEntries(value), depth, seen);
    }

    if (value instanceof Set) {
      return normalize([...value], depth, seen);
    }

    if (typeof (value as { toJSON?: unknown }).toJSON === "function") {
      return normalize((value as { toJSON: () => unknown }).toJSON(), depth + 1, seen);
    }

    return normalizeObject(value as Record<string, unknown>, depth, seen);
  } finally {
    seen.delete(value);
  }
}

export function normalizeRecord(value: Record<string, unknown>): Record<string, unknown> {
  const normalized = normalize(value);

  return typeof normalized === "object" && normalized !== null && !Array.isArray(normalized)
    ? (normalized as Record<string, unknown>)
    : {};
}

function normalizeObject(value: Record<string, unknown>, depth: number, seen: WeakSet<object>): Record<string, unknown> {
  const result: Record<string, unknown> = {};
  let count = 0;

  for (const [key, item] of Object.entries(value)) {
    if (count >= MAX_ITEMS) {
      result["..."] = `Over ${MAX_ITEMS} items, the rest is left out`;
      break;
    }

    const normalized = normalize(item, depth + 1, seen);

    if (normalized !== undefined) {
      result[key] = normalized;
    }

    count++;
  }

  return result;
}
