import { inflateRawSync } from "node:zlib";

// Minimal ZIP reader for DOCX and PPTX (both are ZIP archives of XML files).
// Reads the central directory, supports stored and deflated entries, refuses
// ZIP64 and caps the inflated size of each entry (zip bombs).

const EOCD = 0x06054b50;
const CENTRAL = 0x02014b50;
const LOCAL = 0x04034b50;
const MAX_ENTRY_BYTES = 64 * 1024 * 1024;

export type ZipEntry = { name: string; read(): Buffer };

export class ZipError extends Error {}

function findEnd(buf: Buffer): number {
  const stop = Math.max(0, buf.length - 65_557);
  for (let i = buf.length - 22; i >= stop; i--) {
    if (buf.readUInt32LE(i) === EOCD) return i;
  }
  throw new ZipError("Archive ZIP illisible (fin de répertoire introuvable).");
}

export function readZip(buf: Buffer): ZipEntry[] {
  if (buf.length < 22) throw new ZipError("Archive ZIP trop courte.");
  const end = findEnd(buf);
  const count = buf.readUInt16LE(end + 10);
  let p = buf.readUInt32LE(end + 16);
  if (p === 0xffffffff || count === 0xffff) throw new ZipError("Archive ZIP64 non prise en charge.");

  const entries: ZipEntry[] = [];
  for (let n = 0; n < count; n++) {
    if (p + 46 > buf.length || buf.readUInt32LE(p) !== CENTRAL) {
      throw new ZipError("Répertoire ZIP corrompu.");
    }
    const method = buf.readUInt16LE(p + 10);
    const compressed = buf.readUInt32LE(p + 20);
    const size = buf.readUInt32LE(p + 24);
    const nameLength = buf.readUInt16LE(p + 28);
    const extraLength = buf.readUInt16LE(p + 30);
    const commentLength = buf.readUInt16LE(p + 32);
    const local = buf.readUInt32LE(p + 42);
    const name = buf.toString("utf8", p + 46, p + 46 + nameLength);
    p += 46 + nameLength + extraLength + commentLength;

    entries.push({
      name,
      read() {
        if (local + 30 > buf.length || buf.readUInt32LE(local) !== LOCAL) {
          throw new ZipError(`Entrée ZIP corrompue : ${name}`);
        }
        const start = local + 30 + buf.readUInt16LE(local + 26) + buf.readUInt16LE(local + 28);
        const data = buf.subarray(start, start + compressed);
        if (size > MAX_ENTRY_BYTES) throw new ZipError(`Entrée trop volumineuse : ${name}`);
        if (method === 0) return Buffer.from(data);
        if (method === 8) return inflateRawSync(data, { maxOutputLength: MAX_ENTRY_BYTES });
        throw new ZipError(`Compression non prise en charge (${method}) : ${name}`);
      },
    });
  }
  return entries;
}
