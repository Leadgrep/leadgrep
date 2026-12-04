/**
 * @leadgrep/security — credential encryption, untrusted-content sanitization and rate limiting.
 */
export {
  createCredentialCipher,
  credentialContext,
  DecryptionError,
  EncryptionKeyError,
  parseEncryptionKey,
  type CredentialCipher,
} from "./encryption/credential-cipher";
export { createMemoryRateLimiter, type MemoryRateLimiterOptions } from "./rate-limits/memory";
export type { RateLimiter, RateLimitOptions, RateLimitResult } from "./rate-limits/rate-limiter";
export { createRedisRateLimiter, type RedisEvalClient } from "./rate-limits/redis";
export { maskSecret, REDACTED, redactSecrets } from "./sanitization/redact";
export {
  decodeHtmlEntities,
  htmlToText,
  sanitizeUntrustedText,
  toSafeExternalUrl,
  type SanitizeTextOptions,
} from "./sanitization/text";
