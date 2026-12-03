import { createReadStream, createWriteStream } from "node:fs";
import { mkdir, rename, rm, stat } from "node:fs/promises";
import path from "node:path";
import type { Readable, Writable } from "node:stream";
import { env } from "../env.ts";

// Where encrypted bytes live. Only ciphertext ever reaches a BlobStore, so a
// cloud bucket can replace the local folder without changing the security model.

export interface BlobStore {
  /** Opens a writer; call commit() after the stream finished to make the object visible. */
  writer(key: string): Promise<{ stream: Writable; commit(): Promise<void>; abort(): Promise<void> }>;
  reader(key: string): Readable;
  delete(key: string): Promise<void>;
  exists(key: string): Promise<boolean>;
}

export function storageRoot(): string {
  return path.resolve(env().STORAGE_DIR);
}

/** Folder for short-lived plaintext during validation. Same volume as objects. */
export function tempDir(): string {
  return path.join(storageRoot(), "tmp");
}

function resolveKey(root: string, key: string): string {
  if (!/^[a-z0-9/_-]+\.enc$/i.test(key) || key.includes("..")) {
    throw new Error(`Clé de stockage invalide : ${key}`);
  }
  const full = path.resolve(root, key);
  if (!full.startsWith(root + path.sep)) throw new Error("Clé de stockage hors du dossier");
  return full;
}

export class LocalBlobStore implements BlobStore {
  readonly root: string;

  constructor(root = path.join(storageRoot(), "objects")) {
    this.root = root;
  }

  async writer(key: string) {
    const target = resolveKey(this.root, key);
    await mkdir(path.dirname(target), { recursive: true });
    const partial = `${target}.partial`;
    const stream = createWriteStream(partial, { flags: "wx" });
    return {
      stream,
      commit: () => rename(partial, target),
      abort: () => rm(partial, { force: true }),
    };
  }

  reader(key: string): Readable {
    return createReadStream(resolveKey(this.root, key));
  }

  async delete(key: string): Promise<void> {
    await rm(resolveKey(this.root, key), { force: true });
  }

  async exists(key: string): Promise<boolean> {
    try {
      await stat(resolveKey(this.root, key));
      return true;
    } catch {
      return false;
    }
  }
}

let store: BlobStore | undefined;

export function blobStore(): BlobStore {
  store ??= new LocalBlobStore();
  return store;
}

/** Tests point the store at a temporary folder. */
export function setBlobStore(next: BlobStore | undefined): void {
  store = next;
}
