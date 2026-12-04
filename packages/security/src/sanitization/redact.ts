const SENSITIVE_KEY =
  /(pass(word)?|secret|token|api[-_]?key|authorization|cookie|credential|encrypted|private[-_]?key)/i;

export const REDACTED = "[redacted]";

/**
 * Deep-copies a value for logging, replacing values under sensitive-looking keys.
 * Use before logging request bodies, provider configs or errors that may carry secrets.
 */
export function redactSecrets<T>(value: T, depth = 0): T {
  if (depth > 8 || value === null || typeof value !== "object") return value;
  if (value instanceof Date) return value;
  if (Array.isArray(value)) return value.map((item) => redactSecrets(item, depth + 1)) as T;

  const result: Record<string, unknown> = {};
  for (const [key, entry] of Object.entries(value as Record<string, unknown>)) {
    result[key] = SENSITIVE_KEY.test(key) ? REDACTED : redactSecrets(entry, depth + 1);
  }
  return result as T;
}

/** Shows only the last 4 characters of a secret, e.g. for "key ending in …abcd" UI hints. */
export function maskSecret(secret: string): string {
  return secret.length <= 8 ? "••••" : `••••${secret.slice(-4)}`;
}
