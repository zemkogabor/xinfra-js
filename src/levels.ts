/** The eight PSR-3 log levels, from least to most severe. */
export const LEVELS = ["debug", "info", "notice", "warning", "error", "critical", "alert", "emergency"] as const;

export type Level = (typeof LEVELS)[number];

export function isLevel(value: unknown): value is Level {
  return typeof value === "string" && (LEVELS as readonly string[]).includes(value);
}

export function severity(level: Level): number {
  return LEVELS.indexOf(level);
}

/** Accepts a level name in any letter case. */
export function parseLevel(value: string): Level {
  const level = value.trim().toLowerCase();

  if (!isLevel(level)) {
    throw new Error(`Unknown log level: ${value}`);
  }

  return level;
}
