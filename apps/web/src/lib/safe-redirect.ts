/**
 * Post-login destination from `?next=`: only same-site relative paths are accepted, so the
 * sign-in page cannot be used as an open redirect (`//evil.example`, `/\evil.example`, `https://…`).
 * Browsers strip tabs/newlines from URLs and treat `\` like `/`, so any backslash or control
 * character is rejected too (`/\t/evil.example` would otherwise become `//evil.example`).
 */
export function safeRedirectPath(value: string | null | undefined, fallback = "/w"): string {
  if (!value || !value.startsWith("/") || value.startsWith("//") || UNSAFE_CHARACTERS.test(value)) {
    return fallback;
  }
  return value;
}

const UNSAFE_CHARACTERS = /[\\\u0000-\u001f\u007f]/;
