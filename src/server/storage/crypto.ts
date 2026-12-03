import {
  createCipheriv,
  createDecipheriv,
  createHmac,
  randomBytes,
  timingSafeEqual,
  type CipherGCM,
  type DecipherGCM,
} from "node:crypto";
import { env } from "../env.ts";

// Envelope encryption: every file gets its own random data key (DEK). The file
// is encrypted with AES-256-GCM under the DEK; the DEK is itself encrypted
// ("wrapped") under the master key from STORAGE_MASTER_KEY. Rotating the master
// key only means re-wrapping DEKs, never re-encrypting files.

const ALGORITHM = "aes-256-gcm";
const IV_BYTES = 12;
const TAG_BYTES = 16;

/** Bump when the master key changes; StoredFile.keyVersion records which one wrapped a DEK. */
export const CURRENT_KEY_VERSION = 1;

function masterKey(): Buffer {
  return Buffer.from(env().STORAGE_MASTER_KEY, "base64");
}

export function newDataKey(): { key: Buffer; iv: Buffer } {
  return { key: randomBytes(32), iv: randomBytes(IV_BYTES) };
}

/** iv ‖ tag ‖ ciphertext, base64. */
export function wrapKey(dataKey: Buffer, master: Buffer = masterKey()): string {
  const iv = randomBytes(IV_BYTES);
  const cipher = createCipheriv(ALGORITHM, master, iv);
  const wrapped = Buffer.concat([cipher.update(dataKey), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), wrapped]).toString("base64");
}

export function unwrapKey(wrapped: string, master: Buffer = masterKey()): Buffer {
  const raw = Buffer.from(wrapped, "base64");
  const iv = raw.subarray(0, IV_BYTES);
  const tag = raw.subarray(IV_BYTES, IV_BYTES + TAG_BYTES);
  const body = raw.subarray(IV_BYTES + TAG_BYTES);
  const decipher = createDecipheriv(ALGORITHM, master, iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(body), decipher.final()]);
}

export function fileCipher(key: Buffer, iv: Buffer): CipherGCM {
  return createCipheriv(ALGORITHM, key, iv);
}

export function fileDecipher(key: Buffer, iv: Buffer, authTag: Buffer): DecipherGCM {
  const decipher = createDecipheriv(ALGORITHM, key, iv);
  decipher.setAuthTag(authTag);
  return decipher;
}

// ── Signed, short-lived file links ───────────────────────────────────────────
// A link is bound to one file, one user and an expiry. The download route still
// checks the session and permissions; the signature stops links from being
// replayed by someone else or after they expire.

function linkSignature(fileId: string, userId: string, expiresAt: number): Buffer {
  return createHmac("sha256", env().FILE_LINK_SECRET)
    .update(`${fileId}.${userId}.${expiresAt}`)
    .digest();
}

export function signFileLink(fileId: string, userId: string, ttlSeconds = env().FILE_LINK_TTL_SECONDS) {
  const expiresAt = Math.floor(Date.now() / 1000) + ttlSeconds;
  const sig = linkSignature(fileId, userId, expiresAt).toString("base64url");
  return { expiresAt, sig, url: `/api/files/${fileId}?exp=${expiresAt}&sig=${sig}` };
}

export function verifyFileLink(
  fileId: string,
  userId: string,
  exp: string | null,
  sig: string | null,
): "ok" | "expired" | "invalid" {
  if (!exp || !sig || !/^\d+$/.test(exp)) return "invalid";
  const expiresAt = Number(exp);
  const expected = linkSignature(fileId, userId, expiresAt);
  const given = Buffer.from(sig, "base64url");
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) return "invalid";
  if (expiresAt < Math.floor(Date.now() / 1000)) return "expired";
  return "ok";
}
