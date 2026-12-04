import type { Auth } from "../providers/better-auth";
import { AuthenticationError } from "../errors";

/** The authenticated user and session, independent of the auth library in use. */
export interface AuthSession {
  user: {
    id: string;
    name: string;
    email: string;
    emailVerified: boolean;
    image: string | null;
  };
  session: {
    id: string;
    expiresAt: Date;
  };
}

/**
 * Port used by the web app to resolve the current user. Other distributions can supply
 * their own implementation (e.g. a hosted identity provider) without touching callers.
 */
export interface SessionProvider {
  getSession(headers: Headers): Promise<AuthSession | null>;
}

export function createSessionProvider(auth: Auth): SessionProvider {
  return {
    async getSession(headers) {
      const result = await auth.api.getSession({ headers });
      if (!result) return null;
      return {
        user: {
          id: result.user.id,
          name: result.user.name,
          email: result.user.email,
          emailVerified: result.user.emailVerified,
          image: result.user.image ?? null,
        },
        session: { id: result.session.id, expiresAt: new Date(result.session.expiresAt) },
      };
    },
  };
}

/** Resolves the session or throws `AuthenticationError` (HTTP 401). */
export async function requireSession(
  provider: SessionProvider,
  headers: Headers,
): Promise<AuthSession> {
  const session = await provider.getSession(headers);
  if (!session) throw new AuthenticationError();
  return session;
}
