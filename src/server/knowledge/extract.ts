import { readFile } from "node:fs/promises";
import path from "node:path";
import { inflateSync } from "node:zlib";
import { readZip, ZipError } from "./zip.ts";

// Plain text of a course material, for indexing. No dependency: TXT and
// Markdown are read as is, DOCX and PPTX through their XML, PDF with a
// best-effort reader of text operators (works for most exported documents;
// scanned PDFs have no text and come back empty, with a warning).

export type ExtractedText = { text: string; warnings: string[] };

const ENTITIES: Record<string, string> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: " ",
};

function decodeEntities(s: string): string {
  return s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e: string) => {
    if (e[0] === "#") {
      const code =
        e[1] === "x" || e[1] === "X" ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
      return Number.isFinite(code) && code > 0 && code < 0x110000 ? String.fromCodePoint(code) : "";
    }
    return ENTITIES[e.toLowerCase()] ?? m;
  });
}

function xmlToText(xml: string, paragraphTag: string): string {
  return decodeEntities(
    xml
      .replace(/<w:tab\/>|<a:tab\/>/g, "\t")
      .replace(/<w:br\/>|<a:br\/>/g, "\n")
      .replace(new RegExp(`</${paragraphTag}>`, "g"), "\n")
      .replace(/<[^>]+>/g, ""),
  );
}

function docxText(buf: Buffer): string {
  const entries = readZip(buf);
  const doc = entries.find((e) => e.name === "word/document.xml");
  if (!doc) throw new ZipError("Document Word sans contenu (word/document.xml absent).");
  return xmlToText(doc.read().toString("utf8"), "w:p");
}

function pptxText(buf: Buffer): string {
  const slideNumber = (name: string) => Number(/slide(\d+)\.xml$/.exec(name)?.[1] ?? 0);
  const slides = readZip(buf)
    .filter((e) => /^ppt\/slides\/slide\d+\.xml$/.test(e.name))
    .sort((a, b) => slideNumber(a.name) - slideNumber(b.name));
  return slides
    .map((s) => {
      const text = xmlToText(s.read().toString("utf8"), "a:p").trim();
      return text ? `Diapositive ${slideNumber(s.name)}\n${text}` : "";
    })
    .filter(Boolean)
    .join("\n\n");
}

// ── PDF ──────────────────────────────────────────────────────────────────────

function pdfStreams(buf: Buffer): Buffer[] {
  const out: Buffer[] = [];
  const source = buf.toString("latin1");
  const re = /stream\r?\n/g;
  let match: RegExpExecArray | null;
  while ((match = re.exec(source))) {
    const start = match.index + match[0].length;
    const end = source.indexOf("endstream", start);
    if (end < 0) break;
    const dict = source.slice(Math.max(0, match.index - 400), match.index);
    const dictStart = dict.lastIndexOf("<<");
    const header = dictStart >= 0 ? dict.slice(dictStart) : dict;
    let data = buf.subarray(start, end);
    // Trailing end-of-line before "endstream".
    if (data.at(-1) === 0x0a) data = data.subarray(0, -1);
    if (data.at(-1) === 0x0d) data = data.subarray(0, -1);
    re.lastIndex = end + 9;
    if (/\/Subtype\s*\/Image|\/Type\s*\/XObject|\/Length1|\/FontFile/.test(header)) continue;
    if (/\/FlateDecode/.test(header)) {
      try {
        out.push(inflateSync(data, { maxOutputLength: 32 * 1024 * 1024 }));
      } catch {
        // damaged or unsupported stream: skipped
      }
    } else if (!/\/Filter/.test(header)) {
      out.push(Buffer.from(data));
    }
  }
  return out;
}

/** Reads a PDF literal string starting after "(", returns [text, index after ")"]. */
function literal(s: string, i: number): [string, number] {
  let depth = 1;
  let out = "";
  while (i < s.length) {
    const c = s[i++];
    if (c === "\\") {
      const n = s[i++];
      if (n === "n") out += "\n";
      else if (n === "r") out += "\r";
      else if (n === "t") out += "\t";
      else if (n === "b" || n === "f") out += "";
      else if (n >= "0" && n <= "7") {
        let oct = n;
        while (oct.length < 3 && s[i] >= "0" && s[i] <= "7") oct += s[i++];
        out += String.fromCharCode(parseInt(oct, 8));
      } else if (n === "\r" || n === "\n") {
        if (n === "\r" && s[i] === "\n") i++;
      } else out += n;
    } else if (c === "(") {
      depth++;
      out += c;
    } else if (c === ")") {
      if (--depth === 0) break;
      out += c;
    } else out += c;
  }
  return [out, i];
}

function contentText(content: string): string {
  let out = "";
  let pending = "";
  let i = 0;
  while (i < content.length) {
    const c = content[i];
    if (c === "(") {
      const [text, next] = literal(content, i + 1);
      pending += text;
      i = next;
      continue;
    }
    if (c === "<" && content[i + 1] !== "<") {
      const end = content.indexOf(">", i);
      const hex = content.slice(i + 1, end < 0 ? i + 1 : end).replace(/\s/g, "");
      // Single-byte hex strings only (2-byte CID strings need the font's map).
      if (hex.length && hex.length % 2 === 0 && !/^(00[0-9a-f]{2})+$/i.test(hex)) {
        pending += Buffer.from(hex, "hex").toString("latin1");
      }
      i = end < 0 ? content.length : end + 1;
      continue;
    }
    if (c === "[") {
      i++;
      continue;
    }
    if (c === "]") {
      i++;
      continue;
    }
    // Operators.
    const op = /^(Tj|TJ|'|"|T\*|Td|TD|Tm|ET|BT)\b/.exec(content.slice(i, i + 3));
    if (op) {
      const name = op[1];
      if (name === "Tj" || name === "TJ" || name === "'" || name === '"') {
        out += pending;
        pending = "";
        if (name === "'" || name === '"') out += "\n";
      } else if (name === "T*" || name === "Td" || name === "TD" || name === "ET") {
        if (!out.endsWith("\n")) out += "\n";
      }
      i += name.length;
      continue;
    }
    if (c === "%") {
      const nl = content.indexOf("\n", i);
      i = nl < 0 ? content.length : nl + 1;
      continue;
    }
    i++;
  }
  return out;
}

function pdfText(buf: Buffer): string {
  return pdfStreams(buf)
    .map((s) => s.toString("latin1"))
    .filter((s) => /\bBT\b/.test(s))
    .map(contentText)
    .join("\n");
}

/** Share of characters that look like text, to reject garbage from unmapped fonts. */
function readable(text: string): number {
  if (!text.length) return 0;
  const ok = text.match(/[\p{L}\p{N}\p{P}\s]/gu)?.length ?? 0;
  return ok / text.length;
}

/** Markdown to plain text: the avatar reads excerpts aloud, so markup must go. */
export function plainMarkdown(md: string): string {
  return md
    .replace(/^\s*```.*$/gm, "")
    .replace(/^[ \t]*([-*_][ \t]*){3,}$/gm, "")
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
    .replace(/^ {0,3}#{1,6}[ \t]+(.+?)[ \t#]*$/gm, (_, title: string) =>
      /[.:!?]$/.test(title) ? title : `${title}.`,
    )
    .replace(/^ {0,3}>[ \t]?/gm, "")
    .replace(/^[ \t]*[-*+][ \t]+/gm, "• ")
    .replace(/(\*\*|__)(.+?)\1/g, "$2")
    .replace(/(^|[\s(])[*_]([^*_\n]+)[*_](?=[\s).,;:!?]|$)/gm, "$1$2")
    .replace(/`([^`]+)`/g, "$1");
}

function tidy(text: string): string {
  return text
    .replace(/\r\n?/g, "\n")
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, " ")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

export function extractTextFromBuffer(
  buf: Buffer,
  mimeType: string,
  fileName: string,
): ExtractedText {
  const ext = path.extname(fileName).toLowerCase();
  const warnings: string[] = [];
  let text: string;

  if (mimeType.startsWith("text/") || ext === ".md" || ext === ".txt") {
    text = buf.toString("utf8").replace(/^﻿/, "");
    if (ext === ".md" || mimeType === "text/markdown") text = plainMarkdown(text);
  } else if (ext === ".docx" || mimeType.includes("wordprocessingml")) {
    text = docxText(buf);
  } else if (ext === ".pptx" || mimeType.includes("presentationml")) {
    text = pptxText(buf);
  } else if (ext === ".pdf" || mimeType === "application/pdf") {
    text = pdfText(buf);
    if (text.trim() && readable(text) < 0.85) {
      text = "";
      warnings.push("Le texte du PDF utilise un encodage de police non pris en charge.");
    }
    if (!text.trim()) {
      warnings.push(
        "Aucun texte trouvé dans le PDF (document scanné ?). Fournissez une version texte, Word ou PowerPoint.",
      );
    } else {
      warnings.push(
        "Extraction PDF simplifiée : la mise en page (colonnes, tableaux) n'est pas conservée.",
      );
    }
  } else {
    throw new ZipError(`Format de support non pris en charge (${ext || mimeType}).`);
  }
  return { text: tidy(text), warnings };
}

export async function extractText(
  filePath: string,
  mimeType: string,
  fileName: string,
): Promise<ExtractedText> {
  return extractTextFromBuffer(await readFile(filePath), mimeType, fileName);
}

export { ZipError as ExtractionError };
