// 16-bit PCM WAV encoding and chunk-level parsing, without dependencies.
// Used by the mock voice (synthesis), the mock STT (reads back the text the
// mock voice embedded) and the mock watermarker (metadata mark).

export type WavInfo = {
  sampleRate: number;
  channels: number;
  bitsPerSample: number;
  durationMs: number;
  /** RIFF chunks in file order (id, payload offset and size). */
  chunks: { id: string; offset: number; size: number }[];
};

const ascii = (s: string) => new TextEncoder().encode(s);

function chunk(id: string, payload: Uint8Array): Uint8Array {
  if (id.length !== 4) throw new Error(`Identifiant de bloc RIFF invalide : ${id}`);
  const padded = payload.byteLength % 2;
  const out = new Uint8Array(8 + payload.byteLength + padded);
  out.set(ascii(id), 0);
  new DataView(out.buffer).setUint32(4, payload.byteLength, true);
  out.set(payload, 8);
  return out;
}

function riff(chunks: Uint8Array[]): Uint8Array {
  const body = chunks.reduce((n, c) => n + c.byteLength, 0);
  const out = new Uint8Array(12 + body);
  out.set(ascii("RIFF"), 0);
  new DataView(out.buffer).setUint32(4, 4 + body, true);
  out.set(ascii("WAVE"), 8);
  let offset = 12;
  for (const c of chunks) {
    out.set(c, offset);
    offset += c.byteLength;
  }
  return out;
}

/** Mono 16-bit PCM WAV, with optional extra chunks (written before "data"). */
export function encodeWav(
  samples: Int16Array,
  sampleRate: number,
  extra: { id: string; data: Uint8Array }[] = [],
): Uint8Array {
  const fmt = new Uint8Array(16);
  const v = new DataView(fmt.buffer);
  v.setUint16(0, 1, true); // PCM
  v.setUint16(2, 1, true); // mono
  v.setUint32(4, sampleRate, true);
  v.setUint32(8, sampleRate * 2, true);
  v.setUint16(12, 2, true);
  v.setUint16(14, 16, true);
  const data = new Uint8Array(samples.buffer, samples.byteOffset, samples.byteLength);
  return riff([chunk("fmt ", fmt), ...extra.map((e) => chunk(e.id, e.data)), chunk("data", data)]);
}

export function isWav(data: Uint8Array): boolean {
  if (data.byteLength < 12) return false;
  const head = new TextDecoder("latin1").decode(data.subarray(0, 12));
  return head.startsWith("RIFF") && head.endsWith("WAVE");
}

export function parseWav(data: Uint8Array): WavInfo {
  if (!isWav(data)) throw new Error("Ce n'est pas un fichier WAV.");
  const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
  const chunks: WavInfo["chunks"] = [];
  let sampleRate = 0;
  let channels = 0;
  let bitsPerSample = 0;
  let dataSize = 0;
  let offset = 12;
  while (offset + 8 <= data.byteLength) {
    const id = new TextDecoder("latin1").decode(data.subarray(offset, offset + 4));
    const size = view.getUint32(offset + 4, true);
    const payload = offset + 8;
    chunks.push({ id, offset: payload, size: Math.min(size, data.byteLength - payload) });
    if (id === "fmt ") {
      channels = view.getUint16(payload + 2, true);
      sampleRate = view.getUint32(payload + 4, true);
      bitsPerSample = view.getUint16(payload + 14, true);
    } else if (id === "data") {
      dataSize = Math.min(size, data.byteLength - payload);
    }
    offset = payload + size + (size % 2);
  }
  if (!sampleRate || !channels || !bitsPerSample) throw new Error("En-tête WAV incomplet.");
  const bytesPerSecond = sampleRate * channels * (bitsPerSample / 8);
  return {
    sampleRate,
    channels,
    bitsPerSample,
    durationMs: Math.round((dataSize / bytesPerSecond) * 1000),
    chunks,
  };
}

/** Payload of the first chunk with this id, or null. */
export function readWavChunk(data: Uint8Array, id: string): Uint8Array | null {
  const found = parseWav(data).chunks.find((c) => c.id === id);
  return found ? data.slice(found.offset, found.offset + found.size) : null;
}

/** Copy of the WAV with chunk `id` replaced (or added before "data"). Samples are untouched. */
export function withWavChunk(data: Uint8Array, id: string, payload: Uint8Array): Uint8Array {
  const info = parseWav(data);
  const kept: Uint8Array[] = [];
  let inserted = false;
  for (const c of info.chunks) {
    if (c.id === id) continue;
    if (c.id === "data" && !inserted) {
      kept.push(chunk(id, payload));
      inserted = true;
    }
    kept.push(chunk(c.id, data.subarray(c.offset, c.offset + c.size)));
  }
  if (!inserted) kept.push(chunk(id, payload));
  return riff(kept);
}

/** LIST/INFO chunk payload from 4-letter tags (INAM, ICMT, ISFT…). */
export function infoListPayload(tags: Record<string, string>): Uint8Array {
  const parts = Object.entries(tags).map(([tag, value]) =>
    chunk(tag, new TextEncoder().encode(`${value}\0`)),
  );
  const body = parts.reduce((n, p) => n + p.byteLength, 0);
  const out = new Uint8Array(4 + body);
  out.set(ascii("INFO"), 0);
  let offset = 4;
  for (const p of parts) {
    out.set(p, offset);
    offset += p.byteLength;
  }
  return out;
}
