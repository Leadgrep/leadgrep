/*
 * Helpers for untrusted third-party content (social posts, scraped pages).
 * The output is always plain text. The UI renders it as text (React escapes it), never as HTML.
 */

// C0/C1 control characters except tab (\u0009), newline (\u000A) and carriage return (\u000D).
// eslint-disable-next-line no-control-regex
const CONTROL_CHARS = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F-\u009F]/g;
// Bidirectional overrides/isolates and zero-width characters, which can disguise text.
const INVISIBLE_FORMATTING = /[\u200B-\u200F\u202A-\u202E\u2060-\u2064\u2066-\u2069\uFEFF]/g;

const NAMED_ENTITIES: Record<string, string> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: " ",
};

export function decodeHtmlEntities(input: string): string {
  return input.replace(/&(#x[0-9a-f]+|#[0-9]+|[a-z]+);/gi, (match, entity: string) => {
    if (entity[0] === "#") {
      const codePoint =
        entity[1] === "x" || entity[1] === "X"
          ? Number.parseInt(entity.slice(2), 16)
          : Number.parseInt(entity.slice(1), 10);
      return Number.isInteger(codePoint) && codePoint > 0 && codePoint <= 0x10ffff
        ? String.fromCodePoint(codePoint)
        : match;
    }
    return NAMED_ENTITIES[entity.toLowerCase()] ?? match;
  });
}

/** Converts simple HTML (e.g. Hacker News comment markup) to plain text. */
export function htmlToText(html: string): string {
  const withBreaks = html
    .replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1\s*>/gi, "")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/?(p|div|li|ul|ol|pre|blockquote|h[1-6])\b[^>]*>/gi, "\n");
  return decodeHtmlEntities(withBreaks.replace(/<[^>]*>/g, ""));
}

export interface SanitizeTextOptions {
  /** Truncate to this many characters (adds an ellipsis). */
  maxLength?: number;
}

/**
 * Normalizes untrusted text: Unicode NFC, strips control and invisible formatting characters,
 * collapses runs of blank lines and spaces, trims, and optionally truncates.
 */
export function sanitizeUntrustedText(input: string, options: SanitizeTextOptions = {}): string {
  let text = input
    .normalize("NFC")
    .replace(/\r\n?/g, "\n")
    .replace(CONTROL_CHARS, "")
    .replace(INVISIBLE_FORMATTING, "")
    .replace(/[ \t]+/g, " ")
    .replace(/ *\n */g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();

  if (options.maxLength !== undefined && text.length > options.maxLength) {
    text = `${text.slice(0, Math.max(0, options.maxLength - 1)).trimEnd()}…`;
  }
  return text;
}

/** Returns a normalized http(s) URL, or `null` for anything else (javascript:, data:, malformed). */
export function toSafeExternalUrl(input: string | null | undefined): string | null {
  if (!input) return null;
  try {
    const url = new URL(input.trim());
    if (url.protocol !== "http:" && url.protocol !== "https:") return null;
    if (url.username || url.password) return null;
    return url.toString();
  } catch {
    return null;
  }
}
