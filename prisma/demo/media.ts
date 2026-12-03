import { execFileSync } from "node:child_process";
import { writeFileSync } from "node:fs";
import path from "node:path";

// Demo media generated on the fly with ffmpeg (already required for ffprobe):
// no photo, voice or document of a real person ships with the project. Used
// by the demo seed, the end-to-end tests and the Vitest fixtures.

export function ffmpegPath(): string {
  if (process.env.FFMPEG_PATH) return process.env.FFMPEG_PATH;
  const probe = process.env.FFPROBE_PATH;
  if (probe && /ffprobe(\.exe)?$/i.test(probe)) return probe.replace(/ffprobe(\.exe)?$/i, "ffmpeg$1");
  return "ffmpeg";
}

/** Runs ffmpeg in `dir`; throws with ffmpeg's own message when it fails. */
export function ffmpeg(dir: string, ...args: string[]): void {
  execFileSync(ffmpegPath(), ["-hide_banner", "-loglevel", "error", "-y", ...args], {
    cwd: dir,
    stdio: ["ignore", "ignore", "pipe"],
    windowsHide: true,
  });
}

/** A plain-colour still image (PNG, JPG or WebP from the extension). */
export function stillImage(dir: string, name: string, size: string, color = "0x8899aa"): string {
  ffmpeg(dir, "-f", "lavfi", "-i", `color=c=${color}:s=${size}`, "-frames:v", "1", name);
  return path.join(dir, name);
}

/** A mono 16 kHz tone: a stand-in for a voice recording. */
export function tone(dir: string, name: string, seconds: number, frequency = 220): string {
  ffmpeg(dir, "-f", "lavfi", "-i", `sine=frequency=${frequency}:duration=${seconds}`, "-ac", "1", "-ar", "16000", name);
  return path.join(dir, name);
}

/**
 * A one-page PDF showing the given lines (Helvetica, WinAnsi: French accents
 * render). Byte offsets in the cross-reference table are computed, so readers
 * open it without repairing it.
 */
export function textPdf(lines: string[]): Buffer {
  const escape = (s: string) => s.replace(/[\\()]/g, (c) => `\\${c}`);
  const content = [
    "BT",
    "/F1 13 Tf",
    "16 TL",
    "60 780 Td",
    ...lines.map((line, i) => `${i ? "T* " : ""}(${escape(line)}) Tj`),
    "ET",
  ].join("\n");
  const body = Buffer.from(content, "latin1");
  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>",
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>",
    `<< /Length ${body.length} >>\nstream\n${content}\nendstream`,
  ];
  const chunks: Buffer[] = [Buffer.from("%PDF-1.4\n%\xe2\xe3\xcf\xd3\n", "latin1")];
  let offset = chunks[0].length;
  const offsets: number[] = [];
  objects.forEach((object, i) => {
    offsets.push(offset);
    const chunk = Buffer.from(`${i + 1} 0 obj\n${object}\nendobj\n`, "latin1");
    chunks.push(chunk);
    offset += chunk.length;
  });
  const xref = [
    "xref",
    `0 ${objects.length + 1}`,
    "0000000000 65535 f ",
    ...offsets.map((o) => `${String(o).padStart(10, "0")} 00000 n `),
    "trailer",
    `<< /Size ${objects.length + 1} /Root 1 0 R >>`,
    "startxref",
    String(offset),
    "%%EOF",
    "",
  ].join("\n");
  chunks.push(Buffer.from(xref, "latin1"));
  return Buffer.concat(chunks);
}

export function writePdf(dir: string, name: string, lines: string[]): string {
  const file = path.join(dir, name);
  writeFileSync(file, textPdf(lines));
  return file;
}

/** Everything the demo avatars are built from, written into `dir`. */
export function makeDemoMedia(dir: string) {
  return {
    face: stillImage(dir, "claire-martin-visage.png", "640x800", "0xc9b39b"),
    body: stillImage(dir, "claire-martin-pied.jpg", "600x1100", "0x9fb0c4"),
    voice: tone(dir, "claire-martin-voix.wav", 75, 196),
    consent: writePdf(dir, "consentement-demonstration.pdf", [
      "Consentement de démonstration",
      "",
      "Claire Martin est une personne fictive créée pour la démonstration de BEAI.",
      "Ce document n'a aucune valeur : il remplace le consentement signé",
      "qu'un établissement doit recueillir auprès d'un vrai professeur.",
    ]),
    portrait: stillImage(dir, "pythagore-portrait.png", "600x800", "0xb8a78a"),
  };
}
