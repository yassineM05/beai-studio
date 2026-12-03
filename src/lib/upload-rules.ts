// Upload rules shared by the admin form (pre-checks, accept attributes, hints)
// and the server (authoritative validation). Size limits can be raised per
// deployment with UPLOAD_MAX_*_MB; the server passes the effective rules to the
// form so both sides agree.

export const UPLOAD_KINDS = [
  "CONSENT_DOCUMENT",
  "FACE_PHOTO",
  "BODY_PHOTO",
  "VOICE_SAMPLE",
  "TEACHING_VIDEO",
  "COURSE_MATERIAL",
  "REFERENCE_PORTRAIT",
] as const;

export type UploadKind = (typeof UPLOAD_KINDS)[number];

export type MediaClass = "image" | "audio" | "video" | "document";

export type UploadRule = {
  kind: UploadKind;
  label: string;
  hint: string;
  media: MediaClass;
  /** Extensions as detected from the file's bytes (not its name). */
  formats: string[];
  /** For <input accept>. */
  accept: string;
  maxMB: number;
  minDurationS?: number;
  maxDurationS?: number;
  /** Outside this range the upload is accepted with a warning. */
  recommendedDurationS?: [number, number];
  minShortSidePx?: number;
  /** Face, body, voice or video of a living person. */
  biometric: boolean;
  /** Several files allowed (course materials). */
  multiple: boolean;
};

const IMAGE_FORMATS = ["jpg", "png", "webp"];
const IMAGE_ACCEPT = "image/jpeg,image/png,image/webp";

export const DEFAULT_UPLOAD_RULES: Record<UploadKind, UploadRule> = {
  CONSENT_DOCUMENT: {
    kind: "CONSENT_DOCUMENT",
    label: "Document de consentement signé",
    hint: "PDF, JPG ou PNG · 10 Mo max",
    media: "document",
    formats: ["pdf", "jpg", "png"],
    accept: "application/pdf,image/jpeg,image/png",
    maxMB: 10,
    biometric: false,
    multiple: false,
  },
  FACE_PHOTO: {
    kind: "FACE_PHOTO",
    label: "Photo du visage",
    hint: "De face, bien éclairée, sans lunettes de soleil · JPG, PNG ou WebP · 512 px minimum",
    media: "image",
    formats: IMAGE_FORMATS,
    accept: IMAGE_ACCEPT,
    maxMB: 20,
    minShortSidePx: 512,
    biometric: true,
    multiple: false,
  },
  BODY_PHOTO: {
    kind: "BODY_PHOTO",
    label: "Photo en pied",
    hint: "Corps entier, debout, bras légèrement écartés · JPG, PNG ou WebP · 512 px minimum",
    media: "image",
    formats: IMAGE_FORMATS,
    accept: IMAGE_ACCEPT,
    maxMB: 20,
    minShortSidePx: 512,
    biometric: true,
    multiple: false,
  },
  VOICE_SAMPLE: {
    kind: "VOICE_SAMPLE",
    label: "Échantillon de voix",
    hint: "30 s minimum, idéalement 1 à 3 min, voix seule sans musique · WAV, MP3, M4A, WebM, OGG ou FLAC",
    media: "audio",
    formats: ["wav", "mp3", "m4a", "mp4", "webm", "ogg", "opus", "flac"],
    accept: "audio/*,.wav,.mp3,.m4a,.webm,.ogg,.opus,.flac",
    maxMB: 50,
    minDurationS: 30,
    maxDurationS: 300,
    recommendedDurationS: [60, 180],
    biometric: true,
    multiple: false,
  },
  TEACHING_VIDEO: {
    kind: "TEACHING_VIDEO",
    label: "Vidéo de cours (facultative)",
    hint: "3 à 10 min, le professeur visible en train d'expliquer · MP4, MOV ou WebM",
    media: "video",
    formats: ["mp4", "mov", "webm"],
    accept: "video/mp4,video/quicktime,video/webm",
    maxMB: 1024,
    minDurationS: 180,
    maxDurationS: 600,
    biometric: true,
    multiple: false,
  },
  COURSE_MATERIAL: {
    kind: "COURSE_MATERIAL",
    label: "Supports de cours (facultatifs)",
    hint: "PDF, PowerPoint, Word, texte ou Markdown · 50 Mo max par fichier",
    media: "document",
    formats: ["pdf", "pptx", "docx", "txt", "md"],
    accept: ".pdf,.pptx,.docx,.txt,.md",
    maxMB: 50,
    biometric: false,
    multiple: true,
  },
  REFERENCE_PORTRAIT: {
    kind: "REFERENCE_PORTRAIT",
    label: "Portrait de référence",
    hint: "Tableau, gravure ou photo de statue · JPG, PNG ou WebP · 256 px minimum",
    media: "image",
    formats: IMAGE_FORMATS,
    accept: IMAGE_ACCEPT,
    maxMB: 20,
    minShortSidePx: 256,
    biometric: false,
    multiple: false,
  },
};

export type SizeLimitsMB = Partial<Record<MediaClass, number>>;

/** Applies deployment size limits; the consent document keeps its own 10 Mo cap. */
export function uploadRules(limits: SizeLimitsMB = {}): Record<UploadKind, UploadRule> {
  const out = {} as Record<UploadKind, UploadRule>;
  for (const kind of UPLOAD_KINDS) {
    const rule = DEFAULT_UPLOAD_RULES[kind];
    const override = kind === "CONSENT_DOCUMENT" ? undefined : limits[rule.media];
    out[kind] = override ? { ...rule, maxMB: override } : rule;
  }
  return out;
}

/** Files a real teacher must provide before generation can start. */
export const REQUIRED_FOR_REAL: UploadKind[] = ["FACE_PHOTO", "BODY_PHOTO", "VOICE_SAMPLE"];
/** Historical figures need a reference image; their voice comes from the library. */
export const REQUIRED_FOR_HISTORICAL: UploadKind[] = ["REFERENCE_PORTRAIT"];

export function formatDuration(seconds: number): string {
  const s = Math.round(seconds);
  const m = Math.floor(s / 60);
  const r = s % 60;
  if (m === 0) return `${r} s`;
  return r === 0 ? `${m} min` : `${m} min ${String(r).padStart(2, "0")} s`;
}
