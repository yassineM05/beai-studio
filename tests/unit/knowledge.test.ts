import { crc32, deflateRawSync, deflateSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import { chunkText } from "../../src/server/knowledge/chunk.ts";
import {
  ExtractionError,
  extractTextFromBuffer,
  plainMarkdown,
} from "../../src/server/knowledge/extract.ts";

// Course materials → plain text → overlapping passages for retrieval. No
// parsing library: Markdown/TXT, DOCX/PPTX (ZIP of XML) and simple PDFs.

/** Smallest ZIP writer (deflated entries), enough to build DOCX/PPTX fixtures. */
function zip(files: Record<string, string>): Buffer {
  const locals: Buffer[] = [];
  const centrals: Buffer[] = [];
  let offset = 0;
  for (const [name, content] of Object.entries(files)) {
    const raw = Buffer.from(content, "utf8");
    const data = deflateRawSync(raw);
    const fileName = Buffer.from(name, "utf8");
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(8, 8);
    local.writeUInt32LE(crc32(raw), 14);
    local.writeUInt32LE(data.length, 18);
    local.writeUInt32LE(raw.length, 22);
    local.writeUInt16LE(fileName.length, 26);
    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(20, 4);
    central.writeUInt16LE(20, 6);
    central.writeUInt16LE(8, 10);
    central.writeUInt32LE(crc32(raw), 16);
    central.writeUInt32LE(data.length, 20);
    central.writeUInt32LE(raw.length, 24);
    central.writeUInt16LE(fileName.length, 28);
    central.writeUInt32LE(offset, 42);
    locals.push(local, fileName, data);
    centrals.push(central, fileName);
    offset += local.length + fileName.length + data.length;
  }
  const directory = Buffer.concat(centrals);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(Object.keys(files).length, 8);
  end.writeUInt16LE(Object.keys(files).length, 10);
  end.writeUInt32LE(directory.length, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...locals, directory, end]);
}

/** A one-page PDF whose content stream is compressed or not. */
function pdf(content: string, compressed: boolean): Buffer {
  const body = compressed
    ? deflateSync(Buffer.from(content, "latin1"))
    : Buffer.from(content, "latin1");
  const filter = compressed ? " /Filter /FlateDecode" : "";
  return Buffer.concat([
    Buffer.from(
      "%PDF-1.4\n1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj\n" +
        "2 0 obj << /Type /Pages /Kids [3 0 R] /Count 1 >> endobj\n" +
        "3 0 obj << /Type /Page /Parent 2 0 R /Contents 4 0 R >> endobj\n" +
        `4 0 obj << /Length ${body.length}${filter} >>\nstream\n`,
      "latin1",
    ),
    body,
    Buffer.from("\nendstream\nendobj\ntrailer << /Root 1 0 R >>\n%%EOF\n", "latin1"),
  ]);
}

describe("extraction du texte des supports", () => {
  it("retire le balisage Markdown que l'avatar lirait à voix haute", () => {
    const md =
      "# Loi d'Ohm\n\nLa **tension** vaut `U = R × I`, voir [le cours](https://exemple.fr).\n\n- un\n* deux\n\n---\n\n> À retenir";
    expect(plainMarkdown(md)).toBe(
      "Loi d'Ohm.\n\nLa tension vaut U = R × I, voir le cours.\n\n• un\n• deux\n\n\n\nÀ retenir",
    );
    const { text, warnings } = extractTextFromBuffer(
      Buffer.from(`﻿${md}`),
      "text/markdown",
      "cours.md",
    );
    expect(text.startsWith("Loi d'Ohm.\n\nLa tension")).toBe(true);
    expect(text).not.toMatch(/\n{3,}/);
    expect(warnings).toEqual([]);
  });

  it("lit un document Word paragraphe par paragraphe", () => {
    const docx = zip({
      "[Content_Types].xml": "<Types/>",
      "word/document.xml":
        "<w:document><w:body><w:p><w:r><w:t>Le th&#233;or&#232;me</w:t></w:r></w:p>" +
        "<w:p><w:r><w:t>a² + b² = c²</w:t></w:r><w:r><w:tab/><w:t>&amp; fin</w:t></w:r></w:p></w:body></w:document>",
    });
    const { text } = extractTextFromBuffer(
      docx,
      "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      "cours.docx",
    );
    expect(text).toBe("Le théorème\na² + b² = c²\t& fin");
  });

  it("lit les diapositives PowerPoint dans l'ordre", () => {
    const pptx = zip({
      "ppt/slides/slide10.xml": "<p:sld><a:p><a:r><a:t>Dixième</a:t></a:r></a:p></p:sld>",
      "ppt/slides/slide2.xml": "<p:sld><a:p><a:r><a:t>Deuxième</a:t></a:r></a:p></p:sld>",
    });
    const { text } = extractTextFromBuffer(
      pptx,
      "application/vnd.openxmlformats-officedocument.presentationml.presentation",
      "cours.pptx",
    );
    expect(text).toBe("Diapositive 2\nDeuxième\n\nDiapositive 10\nDixième");
  });

  it("refuse une archive corrompue ou un format inconnu avec un message clair", () => {
    expect(() =>
      extractTextFromBuffer(
        Buffer.from("PK pas une archive"),
        "application/octet-stream",
        "cours.docx",
      ),
    ).toThrow(ExtractionError);
    expect(() => extractTextFromBuffer(zip({ "autre.xml": "<x/>" }), "", "cours.docx")).toThrow(
      /word\/document\.xml/,
    );
    expect(() => extractTextFromBuffer(Buffer.from("x"), "image/png", "photo.png")).toThrow(
      /non pris en charge/,
    );
  });

  it("extrait le texte simple d'un PDF, compressé ou non", () => {
    const content =
      "BT /F1 12 Tf 72 720 Td (Bonjour la classe) Tj T* [(La loi ) -250 (d\\222Ohm)] TJ ET";
    for (const compressed of [false, true]) {
      const { text, warnings } = extractTextFromBuffer(
        pdf(content, compressed),
        "application/pdf",
        "cours.pdf",
      );
      expect(text).toMatch(/Bonjour la classe/);
      expect(text).toMatch(/La loi/);
      expect(warnings[0]).toMatch(/simplifiée/);
    }
  });

  it("signale un PDF sans texte (scanné)", () => {
    const { text, warnings } = extractTextFromBuffer(
      pdf("q 100 0 0 100 0 0 cm /Im1 Do Q", false),
      "application/pdf",
      "scan.pdf",
    );
    expect(text).toBe("");
    expect(warnings[0]).toMatch(/Aucun texte/);
  });
});

describe("découpage en passages", () => {
  it("garde un texte court en un seul passage", () => {
    expect(chunkText("Un paragraphe.\n\nUn autre.")).toEqual(["Un paragraphe.\nUn autre."]);
  });

  it("découpe un long texte en passages qui se chevauchent", () => {
    const paragraphs = Array.from(
      { length: 30 },
      (_, i) => `Paragraphe ${i + 1} : ${"mot ".repeat(25).trim()}.`,
    );
    const chunks = chunkText(paragraphs.join("\n\n"), { size: 400, overlap: 150 });
    expect(chunks.length).toBeGreaterThan(5);
    for (const c of chunks) expect(c.length).toBeLessThanOrEqual(400);
    // Each passage repeats the end of the previous one.
    for (let i = 1; i < chunks.length; i++) {
      const lastOfPrevious = chunks[i - 1].split("\n").at(-1) as string;
      expect(chunks[i].startsWith(lastOfPrevious)).toBe(true);
    }
    // Nothing lost.
    for (const p of paragraphs) expect(chunks.some((c) => c.includes(p))).toBe(true);
  });

  it("coupe une phrase trop longue et borne le nombre de passages", () => {
    const long = "x".repeat(50) + " " + "mot ".repeat(1000);
    const chunks = chunkText(long, { size: 300, overlap: 0 });
    for (const c of chunks) expect(c.length).toBeLessThanOrEqual(300);
    expect(chunkText(long, { size: 300, overlap: 0, maxChunks: 3 })).toHaveLength(3);
  });
});
