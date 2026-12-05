import { accounts, sessions, users, verifications, type Database } from "@leadgrep/database";
import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { SESSION_COOKIE_PREFIX } from "../cookies";

export interface CreateAuthOptions {
  db: Database;
  /** AUTH_SECRET — signs session cookies. */
  secret: string;
  /** Public base URL of the web app (APP_URL). */
  baseURL: string;
  /** Extra origins allowed to call auth endpoints (CSRF protection). The base URL is always trusted. */
  trustedOrigins?: string[];
  /** Built-in auth endpoint rate limiting. Disable only in tests. Default: true. */
  rateLimit?: boolean;
}

const THIRTY_DAYS_SECONDS = 60 * 60 * 24 * 30;
const ONE_DAY_SECONDS = 60 * 60 * 24;

/**
 * Self-hostable email/password authentication backed by the LeadGrep PostgreSQL database.
 * Passwords are hashed by Better Auth (scrypt); sessions are stored in the `sessions` table.
 */
export function createAuth(options: CreateAuthOptions) {
  const secureCookies = options.baseURL.startsWith("https://");

  return betterAuth({
    appName: "LeadGrep",
    baseURL: options.baseURL,
    secret: options.secret,
    trustedOrigins: options.trustedOrigins,
    database: drizzleAdapter(options.db, {
      provider: "pg",
      schema: { user: users, session: sessions, account: accounts, verification: verifications },
    }),
    emailAndPassword: {
      enabled: true,
      autoSignIn: true,
      minPasswordLength: 8,
      maxPasswordLength: 128,
      // Self-hosted installs may have no email transport; verification can be enabled later.
      requireEmailVerification: false,
    },
    session: {
      expiresIn: THIRTY_DAYS_SECONDS,
      updateAge: ONE_DAY_SECONDS,
    },
    rateLimit: {
      enabled: options.rateLimit ?? true,
      window: 60,
      max: 100,
      customRules: {
        "/sign-in/email": { window: 60, max: 10 },
        "/sign-up/email": { window: 60, max: 5 },
      },
    },
    advanced: {
      cookiePrefix: SESSION_COOKIE_PREFIX,
      useSecureCookies: secureCookies,
      database: { generateId: "uuid" },
    },
    telemetry: { enabled: false },
  });
}

export type Auth = ReturnType<typeof createAuth>;
