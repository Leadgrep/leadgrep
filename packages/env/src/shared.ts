import { z } from "zod";

export type EnvSource = Record<string, string | undefined>;

/** Thrown when environment variables are missing or invalid. Never includes values. */
export class EnvValidationError extends Error {
  readonly issues: { variable: string; message: string }[];

  constructor(target: string, issues: { variable: string; message: string }[]) {
    super(
      `Invalid ${target} environment configuration:\n` +
        issues.map((issue) => `  - ${issue.variable}: ${issue.message}`).join("\n") +
        "\nSee .env.example for documentation.",
    );
    this.name = "EnvValidationError";
    this.issues = issues;
  }
}

/** `KEY=` in a .env file yields "", which should behave like an unset variable. */
const blankToUndefined = (value: unknown) =>
  typeof value === "string" && value.trim() === "" ? undefined : value;

export const optionalString = z.preprocess(blankToUndefined, z.string().trim().optional());

/** `true`/`1` → true, `false`/`0`/unset → false. */
export const booleanFlag = z
  .preprocess(
    (value) => (typeof value === "string" ? value.trim().toLowerCase() || undefined : value),
    z.enum(["true", "false", "1", "0"], { error: "must be true or false" }).optional(),
  )
  .transform((value) => value === "true" || value === "1");

export const requiredString = (message: string) =>
  z.preprocess(blankToUndefined, z.string({ error: message }).trim().min(1, message));

export const urlWithProtocol = (protocols: RegExp, message: string) =>
  z.preprocess(blankToUndefined, z.url({ protocol: protocols, error: message }));

/** Like `urlWithProtocol`, but unset (or empty) is allowed. */
export const optionalUrlWithProtocol = (protocols: RegExp, message: string) =>
  z.preprocess(blankToUndefined, z.url({ protocol: protocols, error: message }).optional());

export const nodeEnv = z
  .preprocess(blankToUndefined, z.enum(["development", "test", "production"]).optional())
  .transform((value) => value ?? "development");

export const logLevel = z
  .preprocess(
    blankToUndefined,
    z.enum(["fatal", "error", "warn", "info", "debug", "trace", "silent"]).optional(),
  )
  .transform((value) => value ?? "info");

export const databaseUrl = urlWithProtocol(
  /^postgres(ql)?$/,
  "must be a postgres:// or postgresql:// connection string",
);

export const redisUrl = urlWithProtocol(/^rediss?$/, "must be a redis:// or rediss:// URL");

/** 32-byte key, base64 encoded — required for AES-256-GCM credential encryption. */
export const encryptionKey = z.preprocess(
  blankToUndefined,
  z
    .string({
      error:
        "is required (generate one with: node -e \"console.log(require('crypto').randomBytes(32).toString('base64'))\")",
    })
    .trim()
    .refine(
      (value) => /^[A-Za-z0-9+/]+={0,2}$/.test(value) && Buffer.from(value, "base64").length === 32,
      "must be exactly 32 bytes encoded as base64",
    ),
);

export const aiConfig = {
  AI_PROVIDER: z
    .preprocess(blankToUndefined, z.enum(["gemini", "openai"]).optional())
    .transform((value) => value ?? "gemini"),
  AI_MODEL: optionalString,
  GEMINI_API_KEY: optionalString,
  OPENAI_API_KEY: optionalString,
};

/** Source provider credentials. All optional: users enable only what they configure. */
export const providerConfig = {
  /** Which Reddit service to use; unset: SocialCrawl when its key is set, else redditapis.com. */
  REDDIT_API_PROVIDER: z.preprocess(
    blankToUndefined,
    z.enum(["socialcrawl", "redditapis"]).optional(),
  ),
  /** redditapis.com key (standalone alternative to SocialCrawl for Reddit). */
  REDDIT_API_KEY: optionalString,
  /** Which X service to use; unset: SocialCrawl when its key is set, else TwexAPI. */
  TWITTER_API_PROVIDER: z.preprocess(
    blankToUndefined,
    z.enum(["socialcrawl", "twexapi"]).optional(),
  ),
  /** TwexAPI key (standalone alternative to SocialCrawl for X). */
  TWEX_API_KEY: optionalString,
  /** SocialCrawl key: one key for LinkedIn, X, Reddit, Threads, Bluesky, Quora and Stack Overflow. */
  SOCIALCRAWL_API_TOKEN: optionalString,
};

const SECRET_NAME = /(SECRET|PASSWORD|TOKEN|PRIVATE|API_KEY|ENCRYPTION|DATABASE_URL|REDIS_URL)/;

/** Server secrets must never be exposed to the browser via the NEXT_PUBLIC_ prefix. */
export function findPublicSecrets(source: EnvSource): string[] {
  return Object.keys(source).filter(
    (key) => key.startsWith("NEXT_PUBLIC_") && SECRET_NAME.test(key.slice("NEXT_PUBLIC_".length)),
  );
}

export function parseWith<T extends z.ZodType>(
  schema: T,
  source: EnvSource,
  target: string,
): z.infer<T> {
  const publicSecrets = findPublicSecrets(source);
  if (publicSecrets.length > 0) {
    throw new EnvValidationError(
      target,
      publicSecrets.map((variable) => ({
        variable,
        message: "looks like a secret but uses the browser-exposed NEXT_PUBLIC_ prefix",
      })),
    );
  }

  const result = schema.safeParse(source);
  if (!result.success) {
    throw new EnvValidationError(
      target,
      result.error.issues.map((issue) => ({
        variable: issue.path.join(".") || "(root)",
        message: issue.message,
      })),
    );
  }
  return result.data;
}
