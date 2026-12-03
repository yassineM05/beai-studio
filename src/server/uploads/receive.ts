import { createHash, randomBytes } from "node:crypto";
import { createWriteStream } from "node:fs";
import { mkdir, rm } from "node:fs/promises";
import path from "node:path";
import { Readable, Transform } from "node:stream";
import { pipeline } from "node:stream/promises";
import type { ReadableStream as NodeWebReadableStream } from "node:stream/web";
import { tempDir } from "../storage/blob-store.ts";
import { UploadError } from "./errors.ts";

export type ReceivedFile = { path: string; size: number; sha256: string };

/**
 * Streams a request body to a private temp file, hashing it and enforcing the
 * size cap as bytes arrive (nothing is buffered in memory). The caller must
 * delete `path` once the file is validated and encrypted.
 */
export async function receiveToTemp(
  body: ReadableStream<Uint8Array> | Readable | null,
  maxBytes: number,
): Promise<ReceivedFile> {
  if (!body) throw new UploadError("empty", "Le fichier est vide.");
  await mkdir(tempDir(), { recursive: true });
  const file = path.join(tempDir(), `${randomBytes(16).toString("hex")}.upload`);
  const hash = createHash("sha256");
  let size = 0;

  const limiter = new Transform({
    transform(chunk: Buffer, _encoding, callback) {
      size += chunk.length;
      if (size > maxBytes) {
        callback(
          new UploadError(
            "too_large",
            `Le fichier dépasse la taille maximale (${Math.round(maxBytes / 1024 / 1024)} Mo).`,
          ),
        );
        return;
      }
      hash.update(chunk);
      callback(null, chunk);
    },
  });

  const source =
    body instanceof Readable ? body : Readable.fromWeb(body as NodeWebReadableStream<Uint8Array>);

  try {
    await pipeline(source, limiter, createWriteStream(file, { flags: "wx", mode: 0o600 }));
  } catch (error) {
    await rm(file, { force: true });
    throw error;
  }
  if (size === 0) {
    await rm(file, { force: true });
    throw new UploadError("empty", "Le fichier est vide.");
  }
  return { path: file, size, sha256: hash.digest("hex") };
}
