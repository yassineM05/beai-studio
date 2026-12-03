import { createReadStream } from "node:fs";
import { readFile, rm } from "node:fs/promises";
import { Readable } from "node:stream";
import { describe, expect, it } from "vitest";
import { uploadRules, DEFAULT_UPLOAD_RULES } from "../../src/lib/upload-rules.ts";
import { UploadError } from "../../src/server/uploads/errors.ts";
import { receiveToTemp } from "../../src/server/uploads/receive.ts";
import { validateUpload } from "../../src/server/uploads/validate.ts";
import { fixture, rejection } from "../helpers.ts";

const rules = DEFAULT_UPLOAD_RULES;

async function code(promise: Promise<unknown>) {
  return (await rejection(promise)).code;
}

describe("validation des fichiers téléversés", () => {
  it("accepte une photo de visage et lit ses dimensions", async () => {
    const r = await validateUpload(rules.FACE_PHOTO, fixture("face.png"), "visage.png");
    expect(r).toMatchObject({ ext: "png", mimeType: "image/png", width: 600, height: 800, durationMs: null });
  });

  it("refuse une photo trop petite", async () => {
    expect(await code(validateUpload(rules.FACE_PHOTO, fixture("tiny.png"), "petite.png"))).toBe("too_small");
  });

  it("se fie au contenu, pas à l'extension", async () => {
    expect(await code(validateUpload(rules.FACE_PHOTO, fixture("fake.png"), "fake.png"))).toBe(
      "unsupported_format",
    );
    // Un vrai PNG présenté comme une voix est refusé.
    expect(await code(validateUpload(rules.VOICE_SAMPLE, fixture("face.png"), "voix.wav"))).toBe(
      "unsupported_format",
    );
  });

  it("accepte une voix de 45 s avec un avertissement (recommandé : 1 à 3 min)", async () => {
    const r = await validateUpload(rules.VOICE_SAMPLE, fixture("voice.wav"), "voix.wav");
    expect(r.durationMs).toBeGreaterThan(44_000);
    expect(r.durationMs).toBeLessThan(46_000);
    expect(r.warnings).toHaveLength(1);
  });

  it("accepte une voix de 90 s sans avertissement", async () => {
    const r = await validateUpload(rules.VOICE_SAMPLE, fixture("voice-90s.wav"), "voix.wav");
    expect(r.warnings).toEqual([]);
  });

  it("refuse une voix trop courte", async () => {
    expect(await code(validateUpload(rules.VOICE_SAMPLE, fixture("voice-short.wav"), "voix.wav"))).toBe(
      "too_short",
    );
  });

  it("accepte une vidéo de cours de plus de 3 min et refuse une vidéo trop courte", async () => {
    const ok = await validateUpload(rules.TEACHING_VIDEO, fixture("video.mp4"), "cours.mp4");
    expect(ok).toMatchObject({ ext: "mp4", width: 160, height: 120 });
    expect(ok.durationMs).toBeGreaterThan(185_000);
    expect(await code(validateUpload(rules.TEACHING_VIDEO, fixture("video-short.mp4"), "cours.mp4"))).toBe(
      "too_short",
    );
  });

  it("accepte un support Markdown et refuse un faux texte binaire", async () => {
    const md = await validateUpload(rules.COURSE_MATERIAL, fixture("course.md"), "chapitre.md");
    expect(md).toMatchObject({ ext: "md", mimeType: "text/markdown" });
    expect(await code(validateUpload(rules.COURSE_MATERIAL, fixture("binary.md"), "x.md"))).toBe(
      "unsupported_format",
    );
  });

  it("accepte un PDF de consentement", async () => {
    const r = await validateUpload(rules.CONSENT_DOCUMENT, fixture("consent.pdf"), "consentement.pdf");
    expect(r).toMatchObject({ ext: "pdf", mimeType: "application/pdf" });
  });

  it("applique les tailles maximales configurées", () => {
    const custom = uploadRules({ image: 1, audio: 2, video: 3, document: 4 });
    expect(custom.FACE_PHOTO.maxMB).toBe(1);
    expect(custom.VOICE_SAMPLE.maxMB).toBe(2);
    expect(custom.TEACHING_VIDEO.maxMB).toBe(3);
    expect(custom.COURSE_MATERIAL.maxMB).toBe(4);
  });
});

describe("réception en flux", () => {
  it("calcule l'empreinte et la taille", async () => {
    const received = await receiveToTemp(createReadStream(fixture("face.png")), 10 * 1024 * 1024);
    const original = await readFile(fixture("face.png"));
    expect(received.size).toBe(original.length);
    expect(received.sha256).toMatch(/^[0-9a-f]{64}$/);
    await rm(received.path);
  });

  it("coupe au-delà de la taille maximale sans laisser de fichier", async () => {
    const error = await rejection(receiveToTemp(Readable.from([Buffer.alloc(2048)]), 1024));
    expect(error).toBeInstanceOf(UploadError);
    expect(error.code).toBe("too_large");
    expect(error.status).toBe(413);
  });

  it("refuse un fichier vide", async () => {
    expect(await code(receiveToTemp(Readable.from([]), 1024))).toBe("empty");
  });
});
