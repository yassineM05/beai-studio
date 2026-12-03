// Cuts a course text into overlapping passages for retrieval. Paragraphs and
// sentences are kept whole when they fit; a passage repeats the end of the
// previous one so an idea split across two passages is still found.

export type ChunkOptions = { size?: number; overlap?: number; maxChunks?: number };

function hardSplit(text: string, size: number): string[] {
  const out: string[] = [];
  let rest = text;
  while (rest.length > size) {
    let cut = rest.lastIndexOf(" ", size);
    if (cut < size * 0.5) cut = size;
    out.push(rest.slice(0, cut).trim());
    rest = rest.slice(cut).trim();
  }
  if (rest) out.push(rest);
  return out;
}

function units(text: string, size: number): string[] {
  const out: string[] = [];
  for (const paragraph of text.split(/\n\s*\n/)) {
    const p = paragraph.replace(/[ \t]+/g, " ").trim();
    if (!p) continue;
    if (p.length <= size) {
      out.push(p);
      continue;
    }
    for (const sentence of p.split(/(?<=[.!?;:])\s+|\n/)) {
      const s = sentence.trim();
      if (s) out.push(...hardSplit(s, size));
    }
  }
  return out;
}

export function chunkText(text: string, options: ChunkOptions = {}): string[] {
  const size = options.size ?? 900;
  const overlap = options.overlap ?? 150;
  const maxChunks = options.maxChunks ?? 2000;
  const parts = units(text, size);
  const chunks: string[] = [];
  let current: string[] = [];
  let length = 0;

  const flush = () => {
    if (!current.length) return;
    chunks.push(current.join("\n"));
    // Carry the last units (up to `overlap` characters) into the next passage.
    const carried: string[] = [];
    let carriedLength = 0;
    for (let i = current.length - 1; i >= 0; i--) {
      if (carriedLength + current[i].length > overlap) break;
      carried.unshift(current[i]);
      carriedLength += current[i].length + 1;
    }
    current = carried.length === current.length ? [] : carried;
    length = current.reduce((n, u) => n + u.length + 1, 0);
  };

  for (const unit of parts) {
    if (length + unit.length > size && current.length) flush();
    current.push(unit);
    length += unit.length + 1;
    if (chunks.length >= maxChunks) break;
  }
  if (chunks.length < maxChunks && current.length) {
    const last = current.join("\n");
    if (!chunks.length || !chunks[chunks.length - 1].endsWith(last)) chunks.push(last);
  }
  return chunks.slice(0, maxChunks);
}
