import { createHash } from "node:crypto";
import { writeFile } from "node:fs/promises";
import path from "node:path";
import type { GenerationJob, JobType, Prisma } from "../../generated/prisma/client.ts";
import { MANNER_SCHEMA_VERSION } from "../../lib/ai/manner-profile.ts";
import type { ConsentScope } from "../../lib/teacher-schema.ts";
import { adapterFor, ai } from "../ai/registry.ts";
import type { MediaFile } from "../ai/types.ts";
import { audit } from "../audit.ts";
import { db } from "../db.ts";
import { env } from "../env.ts";
import { chunkText } from "../knowledge/chunk.ts";
import { extractText, ExtractionError } from "../knowledge/extract.ts";
import { replaceChunks } from "../knowledge/store.ts";
import { decryptToFile, deleteEncrypted, encryptToStore } from "../storage/encrypted-files.ts";
import { activeConsent } from "../teachers/access.ts";
import { JobError, type Step, type StepContext } from "./types.ts";

// One step per JobType. A step reads its inputs (decrypted to a temporary
// folder), calls the configured adapter through ai(), and returns a commit
// function that stores the result. Nothing is written before the commit, so
// a cancelled job leaves no trace (discard() removes what lives outside the
// database: encrypted blobs, voices on the provider's side).

type Input = Record<string, string | null | undefined>;

function input(job: GenerationJob): Input {
  return (job.input ?? {}) as Input;
}

async function decrypt(ctx: StepContext, fileId: string | null | undefined, label: string): Promise<MediaFile> {
  const file = fileId
    ? await db.storedFile.findFirst({ where: { id: fileId, teacherId: ctx.teacher.id } })
    : null;
  if (!file) {
    throw new JobError(`${label} introuvable (supprimé depuis le lancement ?). Téléversez-le à nouveau puis relancez.`);
  }
  const dest = path.join(ctx.workDir, `${file.id}${path.extname(file.originalName) || ".bin"}`);
  await decryptToFile(file, dest);
  return { path: dest, mimeType: file.mimeType, durationMs: file.durationMs };
}

function language(ctx: StepContext): string {
  return ctx.teacher.languages[0] ?? "fr";
}

function slug(name: string): string {
  return (
    name
      .normalize("NFD")
      .replace(/\p{Diacritic}/gu, "")
      .replace(/[^a-z0-9]+/gi, "-")
      .replace(/^-|-$/g, "")
      .toLowerCase() || "avatar"
  );
}

// ── Avatar ───────────────────────────────────────────────────────────────────

const avatar: Step = {
  scopes: () => ["FACE"],
  async run(ctx) {
    const i = input(ctx.job);
    const source =
      ctx.teacher.kind === "REAL"
        ? { face: await decrypt(ctx, i.facePhotoId, "Photo du visage"), body: await decrypt(ctx, i.bodyPhotoId, "Photo en pied") }
        : { reference: await decrypt(ctx, i.referencePortraitId, "Portrait de référence") };
    await ctx.progress(20);
    const result = await ai().avatar.generate(
      { teacherKind: ctx.teacher.kind, displayName: ctx.teacher.displayName, source },
      { signal: ctx.signal },
    );
    await ctx.progress(85);

    const glbPath = path.join(ctx.workDir, "avatar.glb");
    await writeFile(glbPath, result.glb);
    const encrypted = await encryptToStore(glbPath);
    const sha256 = createHash("sha256").update(result.glb).digest("hex");
    const { teacher, job } = ctx;

    return {
      async commit(tx) {
        // The GLB is what students see in the classroom, so it is not flagged
        // biometric (admin-only). It is still deleted with everything else if
        // consent is withdrawn.
        const file = await tx.storedFile.create({
          data: {
            teacherId: teacher.id,
            kind: "GENERATED_ASSET",
            originalName: `avatar-${slug(teacher.displayName)}.glb`,
            mimeType: "model/gltf-binary",
            sizeBytes: BigInt(result.glb.byteLength),
            sha256,
            ...encrypted,
            biometric: false,
          },
        });
        const previous = await tx.avatarAsset.findMany({
          where: { teacherId: teacher.id },
          include: { file: { select: { id: true, storageKey: true } } },
        });
        const oldFiles = previous.flatMap((a) => (a.file ? [a.file] : []));
        await tx.avatarAsset.deleteMany({ where: { id: { in: previous.map((a) => a.id) } } });
        await tx.storedFile.deleteMany({ where: { id: { in: oldFiles.map((f) => f.id) } } });
        const asset = await tx.avatarAsset.create({
          data: {
            teacherId: teacher.id,
            status: "READY",
            fileId: file.id,
            provider: job.provider ?? "inconnu",
            providerVersion: job.providerVersion ?? "inconnue",
          },
        });
        return {
          output: {
            avatarAssetId: asset.id,
            fileId: file.id,
            sizeBytes: result.glb.byteLength,
            morphTargets: result.morphTargets.length,
            heightM: result.heightM ?? null,
            warnings: result.warnings,
            replaced: previous.length,
          },
          after: () => Promise.allSettled(oldFiles.map((f) => deleteEncrypted(f.storageKey))),
        };
      },
      discard: () => deleteEncrypted(encrypted.storageKey),
    };
  },
};

// ── Voice ────────────────────────────────────────────────────────────────────

const voice: Step = {
  scopes: () => ["VOICE"],
  async run(ctx) {
    const consent = await activeConsent(ctx.teacher.id);
    if (!consent) throw new JobError("Aucun consentement actif : clonage refusé.");
    const sample = await decrypt(ctx, input(ctx.job).voiceSampleId, "Échantillon de voix");
    await ctx.progress(20);
    const cloned = await ai().voiceCloner.clone(
      {
        teacherId: ctx.teacher.id,
        displayName: ctx.teacher.displayName,
        language: language(ctx),
        sample,
        consentId: consent.id,
      },
      { signal: ctx.signal },
    );
    await ctx.progress(90);
    const provider = ctx.job.provider ?? "mock";
    const { teacher, job } = ctx;

    return {
      async commit(tx) {
        const previous = await tx.voiceProfile.findMany({ where: { teacherId: teacher.id } });
        await tx.voiceProfile.deleteMany({ where: { teacherId: teacher.id } });
        const profile = await tx.voiceProfile.create({
          data: {
            teacherId: teacher.id,
            kind: "CLONED",
            status: "READY",
            provider,
            providerVersion: job.providerVersion ?? "inconnue",
            providerVoiceId: cloned.voiceId,
          },
        });
        const stale = previous.filter((v) => v.providerVoiceId && v.providerVoiceId !== cloned.voiceId);
        return {
          output: {
            voiceProfileId: profile.id,
            quality: cloned.quality ?? null,
            warnings: cloned.warnings,
            replaced: previous.length,
          },
          // A replaced clone is deleted on the provider's side too.
          after: () =>
            Promise.allSettled(
              stale.map((v) => adapterFor("voiceCloner", v.provider).deleteVoice(v.providerVoiceId as string)),
            ),
        };
      },
      discard: () => adapterFor("voiceCloner", provider).deleteVoice(cloned.voiceId),
    };
  },
};

// ── Manners ──────────────────────────────────────────────────────────────────

function biography(ctx: StepContext): string {
  const t = ctx.teacher;
  const life = t.birthYear || t.deathYear ? ` (${t.birthYear ?? "?"}–${t.deathYear ?? "?"})` : "";
  return [
    `${t.displayName}${life}${t.era ? `, ${t.era}` : ""}.`,
    t.subjects.length ? `Enseigne : ${t.subjects.join(", ")}.` : "",
    t.bio ?? "",
    t.sources ? `Sources et notes de l'administrateur :\n${t.sources}` : "",
  ]
    .filter(Boolean)
    .join("\n");
}

const manners: Step = {
  scopes(job) {
    const i = input(job);
    const scopes: ConsentScope[] = ["MANNERS"];
    if (i.teachingVideoId) scopes.push("VIDEO");
    if (i.voiceSampleId) scopes.push("VOICE");
    return scopes;
  },
  async run(ctx) {
    const i = input(ctx.job);
    const real = ctx.teacher.kind === "REAL";
    let videoFileId: string | null = null;
    let extraction;
    if (real) {
      const warnings: string[] = [];
      const videoRow = i.teachingVideoId
        ? await db.storedFile.findFirst({ where: { id: i.teachingVideoId, teacherId: ctx.teacher.id } })
        : null;
      if (i.teachingVideoId && !videoRow) warnings.push("Vidéo de cours absente : profil tiré de la voix seule.");
      const video = videoRow ? await decrypt(ctx, videoRow.id, "Vidéo de cours") : undefined;
      videoFileId = videoRow?.id ?? null;
      const voiceRow = i.voiceSampleId
        ? await db.storedFile.findFirst({ where: { id: i.voiceSampleId, teacherId: ctx.teacher.id } })
        : null;
      const voiceFile = voiceRow ? await decrypt(ctx, voiceRow.id, "Échantillon de voix") : undefined;
      if (!video && !voiceFile) {
        throw new JobError("Ni vidéo de cours ni échantillon de voix : rien à analyser.");
      }
      await ctx.progress(20);
      extraction = await ai().manners.extractFromMedia(
        { displayName: ctx.teacher.displayName, language: language(ctx), video, voice: voiceFile },
        { signal: ctx.signal },
      );
      extraction.warnings.unshift(...warnings);
    } else {
      await ctx.progress(20);
      extraction = await ai().manners.generateFromDescription(
        {
          displayName: ctx.teacher.displayName,
          language: language(ctx),
          era: ctx.teacher.era,
          biography: biography(ctx),
        },
        { signal: ctx.signal },
      );
    }
    await ctx.progress(90);
    const deleteVideo = real && videoFileId !== null && env().DELETE_RAW_VIDEO_AFTER_EXTRACTION;
    const { teacher, job } = ctx;

    return {
      async commit(tx) {
        const last = await tx.mannerProfile.findFirst({
          where: { teacherId: teacher.id },
          orderBy: { version: "desc" },
          select: { version: true },
        });
        // Like an edit in the manner editor: a new draft replaces a draft left over
        // from an earlier run, so there is only ever one to review.
        await tx.mannerProfile.updateMany({ where: { teacherId: teacher.id, status: "DRAFT" }, data: { status: "ARCHIVED" } });
        const profile = await tx.mannerProfile.create({
          data: {
            teacherId: teacher.id,
            version: (last?.version ?? 0) + 1,
            schemaVersion: MANNER_SCHEMA_VERSION,
            status: "DRAFT",
            source: real ? "EXTRACTED" : "GENERATED",
            data: extraction.profile as unknown as Prisma.InputJsonValue,
            provider: job.provider,
            providerVersion: job.providerVersion,
            confidence: extraction.confidence,
            warnings: extraction.warnings,
            jobId: job.id,
            createdById: job.requestedById,
          },
        });

        // Only the derived profile is kept: the raw video goes (DELETE_RAW_VIDEO_AFTER_EXTRACTION).
        let videoKey: string | null = null;
        if (deleteVideo && videoFileId) {
          const video = await tx.storedFile.findUnique({ where: { id: videoFileId } });
          if (video) {
            videoKey = video.storageKey;
            await tx.storedFile.delete({ where: { id: video.id } });
            await audit(
              {
                actor: null,
                action: "file.purged",
                targetType: "file",
                targetId: video.id,
                schoolId: teacher.schoolId,
                metadata: { teacherId: teacher.id, kind: video.kind, reason: "after_extraction", jobId: job.id },
              },
              tx,
            );
          }
        }
        return {
          output: {
            mannerProfileId: profile.id,
            version: profile.version,
            confidence: extraction.confidence,
            warnings: extraction.warnings,
            videoDeleted: videoKey !== null,
          },
          after: async () => {
            if (videoKey) await deleteEncrypted(videoKey);
          },
        };
      },
    };
  },
};

// ── Course materials ─────────────────────────────────────────────────────────

const knowledge: Step = {
  scopes: () => ["COURSE_MATERIALS"],
  async run(ctx) {
    const docId = input(ctx.job).knowledgeDocId;
    const doc = docId
      ? await db.knowledgeDoc.findFirst({ where: { id: docId, teacherId: ctx.teacher.id }, include: { file: true } })
      : null;
    if (!doc?.file) throw new JobError("Support de cours supprimé depuis le lancement.");
    await db.knowledgeDoc.update({ where: { id: doc.id }, data: { status: "INDEXING", error: null } });

    const plain = await decrypt(ctx, doc.file.id, "Support de cours");
    let extracted;
    try {
      extracted = await extractText(plain.path, doc.file.mimeType, doc.file.originalName);
    } catch (error) {
      if (error instanceof ExtractionError) throw new JobError(error.message);
      throw error;
    }
    if (!extracted.text) {
      throw new JobError(extracted.warnings[0] ?? "Aucun texte exploitable dans ce support.");
    }
    const chunks = chunkText(extracted.text);
    await ctx.progress(30);
    const embeddings = await ai().embeddings.embed({ texts: chunks, purpose: "document" }, { signal: ctx.signal });
    await ctx.progress(90);

    return {
      async commit(tx) {
        await replaceChunks(tx, { id: doc.id, teacherId: doc.teacherId }, chunks, embeddings);
        await tx.knowledgeDoc.update({
          where: { id: doc.id },
          data: { status: "READY", chunkCount: chunks.length, error: extracted.warnings.join(" ") || null },
        });
        return {
          output: {
            knowledgeDocId: doc.id,
            chunks: chunks.length,
            characters: extracted.text.length,
            model: embeddings.model,
            dimensions: embeddings.dimensions,
            warnings: extracted.warnings,
          },
        };
      },
    };
  },
  async onFailure(job, message) {
    const docId = input(job).knowledgeDocId;
    if (docId) await db.knowledgeDoc.updateMany({ where: { id: docId }, data: { status: "FAILED", error: message } });
  },
};

export const STEPS: Record<JobType, Step> = {
  AVATAR_GENERATION: avatar,
  VOICE_CLONING: voice,
  MANNER_EXTRACTION: manners,
  KNOWLEDGE_INDEXING: knowledge,
};
