/**
 * @leadgrep/auth/cookies — cheap, optimistic session-cookie presence check for edge/proxy code.
 * It does NOT validate the session: always authorize with `SessionProvider` on the server.
 */
import { getSessionCookie } from "better-auth/cookies";

export const SESSION_COOKIE_PREFIX = "leadgrep";

export function hasSessionCookie(request: Request | Headers): boolean {
  return Boolean(getSessionCookie(request, { cookiePrefix: SESSION_COOKIE_PREFIX }));
}
