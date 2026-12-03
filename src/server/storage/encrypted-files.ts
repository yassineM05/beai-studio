import { randomBytes } from "node:crypto";
import { createReadStream, createWriteStream } from "node:fs";
import { rm } from "node:fs/promises";
import type { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { blobStore } from "./blob-store.ts";
import {
  CURRENT_KEY_VERSION,
  fileCipher,
  fileDecipher,
  newDataKey,
  unwrapKey,
  wrapKey,
} from "./crypto.ts";

export type EncryptionFields = {
  storageKey: string;
  wrappedKey: string;
  iv: string;
  authTag: string;
  keyVersion: number;
};

function newStorageKey(): string {
  const id = randomBytes(16).toString("hex");
  return `${id.slice(0, 2)}/${id.slice(2, 4)}/${id}.enc`;
}

/** Encrypts a plaintext file into the blob store. The plaintext file is left for the caller to delete. */
export async function encryptToStore(plainPath: string): Promise<EncryptionFields> {
  const { key, iv } = newDataKey();
  const storageKey = newStorageKey();
  const cipher = fileCipher(key, iv);
  const out = await blobStore().writer(storageKey);
  try {
    await pipeline(createReadStream(plainPath), cipher, out.stream);
    await out.commit();
  } catch (error) {
    await out.abort();
    throw error;
  }
  return {
    storageKey,
    wrappedKey: wrapKey(key),
    iv: iv.toString("base64"),
    authTag: cipher.getAuthTag().toString("base64"),
    keyVersion: CURRENT_KEY_VERSION,
  };
}

type Encrypted = Pick<EncryptionFields, "storageKey" | "wrappedKey" | "iv" | "authTag">;

/**
 * Decrypting stream for downloads. GCM verifies integrity at the end of the
 * stream, so a tampered object errors out after its last byte; pipelines that
 * must trust the content first (workers) use decryptToFile instead.
 */
export function openDecrypted(file: Encrypted): Readable {
  const decipher = fileDecipher(
    unwrapKey(file.wrappedKey),
    Buffer.from(file.iv, "base64"),
    Buffer.from(file.authTag, "base64"),
  );
  const source = blobStore().reader(file.storageKey);
  source.on("error", (error) => decipher.destroy(error));
  return source.pipe(decipher);
}

/** Decrypts to a local file and verifies the auth tag before returning. */
export async function decryptToFile(file: Encrypted, destPath: string): Promise<void> {
  try {
    await pipeline(openDecrypted(file), createWriteStream(destPath));
  } catch (error) {
    await rm(destPath, { force: true });
    throw error;
  }
}

export async function deleteEncrypted(storageKey: string): Promise<void> {
  await blobStore().delete(storageKey);
}
