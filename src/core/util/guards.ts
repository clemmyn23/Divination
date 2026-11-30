// Checks for data that arrives from outside: a file, a request, or Claude's answer.

/** True for a plain object: not a list, and not null. */
export function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** The value as something whose fields can be read, or an empty object when it is not one. */
export function asRecord(value: unknown): Record<string, unknown> {
  return (typeof value === "object" && value !== null ? value : {}) as Record<string, unknown>;
}
