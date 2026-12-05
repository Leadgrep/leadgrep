/**
 * @leadgrep/auth/client — browser-safe authentication actions (no server or database imports).
 * Talks to the auth endpoints the web app mounts at `/api/auth`.
 */
import { createAuthClient } from "better-auth/client";

export interface AuthActionResult {
  /** User-facing error message; undefined on success. */
  error?: string;
}

export interface AuthClient {
  signUp(input: { name: string; email: string; password: string }): Promise<AuthActionResult>;
  signIn(input: { email: string; password: string }): Promise<AuthActionResult>;
  signOut(): Promise<AuthActionResult>;
}

function toResult(result: { error?: { message?: string; status?: number } | null }) {
  if (!result.error) return {};
  if (result.error.status === 429)
    return { error: "Too many attempts. Wait a minute and try again." };
  return { error: result.error.message || "Something went wrong. Please try again." };
}

/** `baseURL` defaults to the current origin, which is right for the bundled web app. */
export function createLeadGrepAuthClient(options: { baseURL?: string } = {}): AuthClient {
  const client = createAuthClient({ baseURL: options.baseURL, basePath: "/api/auth" });
  return {
    async signUp(input) {
      return toResult(await client.signUp.email(input));
    },
    async signIn(input) {
      return toResult(await client.signIn.email(input));
    },
    async signOut() {
      return toResult(await client.signOut());
    },
  };
}
