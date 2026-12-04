import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";

const ALGORITHM = "aes-256-gcm";
const KEY_BYTES = 32;
const IV_BYTES = 12;
const TAG_BYTES = 16;
const VERSION = "v1";

/** The master key is missing or malformed. Encryption is refused — there is no plaintext fallback. */
export class EncryptionKeyError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "EncryptionKeyError";
  }
}

/** Ciphertext is malformed, was produced with another key, was tampered with, or the context differs. */
export class DecryptionError extends Error {
  constructor(message = "Unable to decrypt credential") {
    super(message);
    this.name = "DecryptionError";
  }
}

export interface CredentialCipher {
  /**
   * Encrypts with AES-256-GCM and a fresh random 96-bit nonce.
   * `context` is bound as additional authenticated data (e.g. `${workspaceId}:${provider}:apiKey`),
   * so a ciphertext copied to another row or workspace fails to decrypt.
   */
  encrypt(plaintext: string, context?: string): string;
  decrypt(payload: string, context?: string): string;
}

export function parseEncryptionKey(base64Key: string | undefined): Buffer {
  if (!base64Key || base64Key.trim() === "") {
    throw new EncryptionKeyError(
      "ENCRYPTION_KEY is not set. Provider credentials cannot be stored or read without it.",
    );
  }
  const trimmed = base64Key.trim();
  if (!/^[A-Za-z0-9+/]+={0,2}$/.test(trimmed)) {
    throw new EncryptionKeyError("ENCRYPTION_KEY must be base64 encoded.");
  }
  const key = Buffer.from(trimmed, "base64");
  if (key.length !== KEY_BYTES) {
    throw new EncryptionKeyError(
      `ENCRYPTION_KEY must decode to exactly ${KEY_BYTES} bytes (got ${key.length}).`,
    );
  }
  return key;
}

const encode = (buffer: Buffer) => buffer.toString("base64url");

/** Creates a cipher bound to the given master key. Throws `EncryptionKeyError` immediately if invalid. */
export function createCredentialCipher(base64Key: string | undefined): CredentialCipher {
  const key = parseEncryptionKey(base64Key);

  return {
    encrypt(plaintext, context) {
      const iv = randomBytes(IV_BYTES);
      const cipher = createCipheriv(ALGORITHM, key, iv, { authTagLength: TAG_BYTES });
      if (context !== undefined) cipher.setAAD(Buffer.from(context, "utf8"));
      const ciphertext = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
      return [VERSION, encode(iv), encode(cipher.getAuthTag()), encode(ciphertext)].join(".");
    },

    decrypt(payload, context) {
      const parts = payload.split(".");
      if (parts.length !== 4 || parts[0] !== VERSION) {
        throw new DecryptionError("Unsupported or malformed credential ciphertext");
      }
      const [, ivPart, tagPart, dataPart] = parts as [string, string, string, string];
      const iv = Buffer.from(ivPart, "base64url");
      const tag = Buffer.from(tagPart, "base64url");
      if (iv.length !== IV_BYTES || tag.length !== TAG_BYTES) {
        throw new DecryptionError("Unsupported or malformed credential ciphertext");
      }
      try {
        const decipher = createDecipheriv(ALGORITHM, key, iv, { authTagLength: TAG_BYTES });
        if (context !== undefined) decipher.setAAD(Buffer.from(context, "utf8"));
        decipher.setAuthTag(tag);
        return Buffer.concat([
          decipher.update(Buffer.from(dataPart, "base64url")),
          decipher.final(),
        ]).toString("utf8");
      } catch {
        // Deliberately generic: never reveal why authentication failed.
        throw new DecryptionError();
      }
    },
  };
}

/** Additional authenticated data for a provider credential field. */
export function credentialContext(
  workspaceId: string,
  provider: string,
  field: "apiKey" | "apiSecret",
): string {
  return `leadgrep:provider-credential:${workspaceId}:${provider}:${field}`;
}
