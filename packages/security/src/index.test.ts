import { randomBytes } from "node:crypto";
import { describe, expect, it } from "vitest";
import {
  createCredentialCipher,
  createMemoryRateLimiter,
  credentialContext,
  DecryptionError,
  EncryptionKeyError,
  htmlToText,
  maskSecret,
  REDACTED,
  redactSecrets,
  sanitizeUntrustedText,
  toSafeExternalUrl,
} from "./index";

const key = () => randomBytes(32).toString("base64");

describe("credential cipher", () => {
  it("round-trips plaintext", () => {
    const cipher = createCredentialCipher(key());
    const secret = "sk-test-🔐-value";
    expect(cipher.decrypt(cipher.encrypt(secret))).toBe(secret);
  });

  it("never stores plaintext and uses a fresh nonce per encryption", () => {
    const cipher = createCredentialCipher(key());
    const a = cipher.encrypt("same-secret");
    const b = cipher.encrypt("same-secret");
    expect(a).not.toBe(b);
    expect(a).not.toContain("same-secret");
    expect(a.split(".")[1]).not.toBe(b.split(".")[1]);
    expect(a.startsWith("v1.")).toBe(true);
  });

  it("refuses to operate without a valid key (no plaintext fallback)", () => {
    expect(() => createCredentialCipher(undefined)).toThrow(EncryptionKeyError);
    expect(() => createCredentialCipher("")).toThrow(EncryptionKeyError);
    expect(() => createCredentialCipher("not base64!")).toThrow(EncryptionKeyError);
    expect(() => createCredentialCipher(randomBytes(16).toString("base64"))).toThrow(
      EncryptionKeyError,
    );
  });

  it("fails to decrypt with a different key", () => {
    const payload = createCredentialCipher(key()).encrypt("secret");
    expect(() => createCredentialCipher(key()).decrypt(payload)).toThrow(DecryptionError);
  });

  it("detects tampering", () => {
    const cipher = createCredentialCipher(key());
    const [version, iv, tag, data] = cipher.encrypt("secret").split(".") as [
      string,
      string,
      string,
      string,
    ];
    const flipped = Buffer.from(data, "base64url");
    flipped[0] = (flipped[0] ?? 0) ^ 0xff;
    const tampered = [version, iv, tag, flipped.toString("base64url")].join(".");
    expect(() => cipher.decrypt(tampered)).toThrow(DecryptionError);
    expect(() => cipher.decrypt("garbage")).toThrow(DecryptionError);
  });

  it("binds ciphertext to its context (workspace/provider/field)", () => {
    const cipher = createCredentialCipher(key());
    const contextA = credentialContext("workspace-a", "reddit", "apiKey");
    const contextB = credentialContext("workspace-b", "reddit", "apiKey");
    const payload = cipher.encrypt("secret", contextA);
    expect(cipher.decrypt(payload, contextA)).toBe("secret");
    expect(() => cipher.decrypt(payload, contextB)).toThrow(DecryptionError);
    expect(() => cipher.decrypt(payload)).toThrow(DecryptionError);
  });
});

describe("untrusted text sanitization", () => {
  it("converts HN-style HTML to text without executing anything", () => {
    const html =
      "Looking for a <i>Mailchimp</i> alternative<p>Any tips? &gt; budget &amp; &#x27;deliverability&#x27;<script>alert(1)</script>";
    expect(htmlToText(html)).toBe(
      "Looking for a Mailchimp alternative\nAny tips? > budget & 'deliverability'",
    );
  });

  it("strips control and bidi-override characters and collapses whitespace", () => {
    const input = "  hello\u0000\u202Eworld \u200B  \n\n\n\nnext\u0007 line  ";
    expect(sanitizeUntrustedText(input)).toBe("helloworld\n\nnext line");
  });

  it("truncates with an ellipsis", () => {
    expect(sanitizeUntrustedText("abcdefghij", { maxLength: 5 })).toBe("abcd…");
  });

  it("only allows http(s) external URLs", () => {
    expect(toSafeExternalUrl("https://news.ycombinator.com/item?id=1")).toBe(
      "https://news.ycombinator.com/item?id=1",
    );
    expect(toSafeExternalUrl("javascript:alert(1)")).toBeNull();
    expect(toSafeExternalUrl("data:text/html,hi")).toBeNull();
    expect(toSafeExternalUrl("https://user:pass@example.com")).toBeNull();
    expect(toSafeExternalUrl("not a url")).toBeNull();
    expect(toSafeExternalUrl(null)).toBeNull();
  });
});

describe("secret redaction", () => {
  it("redacts sensitive keys deeply without mutating the input", () => {
    const input = {
      provider: "reddit",
      apiKey: "abc",
      nested: { client_secret: "x", headers: { Authorization: "Bearer y" }, count: 2 },
      list: [{ password: "p" }],
    };
    const output = redactSecrets(input);
    expect(output).toEqual({
      provider: "reddit",
      apiKey: REDACTED,
      nested: { client_secret: REDACTED, headers: { Authorization: REDACTED }, count: 2 },
      list: [{ password: REDACTED }],
    });
    expect(input.apiKey).toBe("abc");
  });

  it("masks secrets for display", () => {
    expect(maskSecret("sk-1234567890abcd")).toBe("••••abcd");
    expect(maskSecret("short")).toBe("••••");
  });
});

describe("memory rate limiter", () => {
  it("allows up to the limit then blocks until the window resets", async () => {
    let now = 1_000_000;
    const limiter = createMemoryRateLimiter({ limit: 2, windowMs: 60_000, now: () => now });

    expect((await limiter.consume("ip:1")).allowed).toBe(true);
    const second = await limiter.consume("ip:1");
    expect(second).toMatchObject({ allowed: true, remaining: 0 });
    const third = await limiter.consume("ip:1");
    expect(third).toMatchObject({ allowed: false, retryAfterSeconds: 60 });

    expect((await limiter.consume("ip:2")).allowed).toBe(true);

    now += 60_000;
    expect((await limiter.consume("ip:1")).allowed).toBe(true);
  });

  it("rejects invalid options", () => {
    expect(() => createMemoryRateLimiter({ limit: 0, windowMs: 1000 })).toThrow(RangeError);
  });
});
