import { z } from "zod";

// Teacher identity and consent inputs, shared by the admin form and the API.

export const SUBJECTS = [
  "Mathématiques",
  "Physique-Chimie",
  "SVT",
  "Histoire-Géographie",
  "Philosophie",
  "Français",
  "Anglais",
  "Espagnol",
  "Allemand",
  "Arabe",
  "SES",
  "NSI",
  "Économie",
  "Arts plastiques",
  "Musique",
  "EPS",
] as const;

export const LEVELS = [
  "6e",
  "5e",
  "4e",
  "3e",
  "Seconde",
  "Première",
  "Terminale",
  "BTS",
  "Licence",
  "Master",
] as const;

export const LANGUAGES = [
  { code: "fr", label: "Français" },
  { code: "en", label: "Anglais" },
  { code: "ar", label: "Arabe" },
  { code: "es", label: "Espagnol" },
  { code: "de", label: "Allemand" },
] as const;

export const HONORIFICS = ["M.", "Mme", "Pr", "Dr"] as const;

const languageCodes = LANGUAGES.map((l) => l.code) as [string, ...string[]];

export const teacherIdentitySchema = z.object({
  displayName: z
    .string()
    .trim()
    .min(2, "Nom trop court")
    .max(80, "80 caractères maximum"),
  honorific: z.enum(HONORIFICS).nullable().default(null),
  bio: z
    .string()
    .trim()
    .max(1000, "1 000 caractères maximum")
    .nullable()
    .default(null)
    .transform((v) => (v ? v : null)),
  subjects: z.array(z.enum(SUBJECTS)).min(1, "Choisissez au moins une matière").max(5),
  levels: z.array(z.enum(LEVELS)).min(1, "Choisissez au moins un niveau"),
  languages: z.array(z.enum(languageCodes)).min(1, "Choisissez au moins une langue"),
});

export type TeacherIdentityInput = z.input<typeof teacherIdentitySchema>;

// ── Historical figures ───────────────────────────────────────────────────────

/** Years are signed: -570 is 570 BC. */
const year = z
  .number({ error: "Année invalide" })
  .int("Année invalide")
  .min(-3000, "Année trop ancienne")
  .max(2100, "Année invalide");

export const SOURCES_MAX_CHARS = 20_000;

const text = (max: number, message: string) =>
  z
    .string()
    .trim()
    .max(max, message)
    .nullable()
    .default(null)
    .transform((v) => (v ? v : null));

export const historicalFieldsSchema = z.object({
  /** "Grèce antique, VIe siècle av. J.-C." — shown to students and given to the model. */
  era: text(120, "120 caractères maximum"),
  birthYear: year.nullable().default(null),
  deathYear: year.nullable().default(null),
  /** Biographical notes and references, for the model only. */
  sources: text(SOURCES_MAX_CHARS, "20 000 caractères maximum"),
});

type HistoricalFields = { era?: string | null; birthYear?: number | null; deathYear?: number | null; sources?: string | null };

/** Consistency rules of the historical fields, for creation and updates. */
export function checkHistoricalFields(
  kind: "REAL" | "HISTORICAL",
  v: HistoricalFields,
  issue: (path: string, message: string) => void,
) {
  if (kind === "REAL") {
    for (const key of ["era", "birthYear", "deathYear", "sources"] as const) {
      if (v[key] !== undefined && v[key] !== null) issue(key, "Réservé aux figures historiques.");
    }
    return;
  }
  if (v.era !== undefined && (!v.era || v.era.length < 3)) {
    issue("era", "Précisez l'époque (ex. : Grèce antique, VIe siècle av. J.-C.)");
  }
  if (typeof v.birthYear === "number" && typeof v.deathYear === "number" && v.birthYear > v.deathYear) {
    issue("deathYear", "L'année de mort précède l'année de naissance.");
  }
  if (typeof v.deathYear === "number" && v.deathYear > new Date().getFullYear()) {
    issue("deathYear", "Année de mort dans le futur.");
  }
}

export const createTeacherSchema = teacherIdentitySchema
  .extend({
    kind: z.enum(["REAL", "HISTORICAL"]).default("REAL"),
    /** Platform admins pick the school; school admins always use their own. */
    schoolId: z.string().min(1).nullable().optional(),
  })
  .extend(historicalFieldsSchema.shape)
  .superRefine((v, ctx) => {
    checkHistoricalFields(v.kind, v.kind === "HISTORICAL" ? { ...v, era: v.era ?? "" } : v, (path, message) =>
      ctx.addIssue({ code: "custom", path: [path], message }),
    );
  });

export type CreateTeacherInput = z.input<typeof createTeacherSchema>;

const optionalText = (max: number, message: string) =>
  z
    .string()
    .trim()
    .max(max, message)
    .nullable()
    .optional()
    .transform((v) => (v === undefined ? undefined : v ? v : null));

/**
 * Partial update: only the fields present change. Written out rather than
 * `.partial()`, which would keep the defaults and reset absent fields.
 */
export const updateTeacherSchema = z.object({
  displayName: teacherIdentitySchema.shape.displayName.optional(),
  honorific: z.enum(HONORIFICS).nullable().optional(),
  bio: optionalText(1000, "1 000 caractères maximum"),
  subjects: teacherIdentitySchema.shape.subjects.optional(),
  levels: teacherIdentitySchema.shape.levels.optional(),
  languages: teacherIdentitySchema.shape.languages.optional(),
  era: z.string().trim().max(120, "120 caractères maximum").optional(),
  birthYear: year.nullable().optional(),
  deathYear: year.nullable().optional(),
  sources: optionalText(SOURCES_MAX_CHARS, "20 000 caractères maximum"),
});

export type UpdateTeacherInput = z.input<typeof updateTeacherSchema>;

// ── Consent ──────────────────────────────────────────────────────────────────

export const CONSENT_TERMS_VERSION = "2026-12-v1";

export const CONSENT_SCOPES = ["FACE", "VOICE", "MANNERS", "VIDEO", "COURSE_MATERIALS"] as const;
export type ConsentScope = (typeof CONSENT_SCOPES)[number];

export const CONSENT_SCOPE_LABELS: Record<ConsentScope, { label: string; detail: string }> = {
  FACE: {
    label: "Visage et silhouette",
    detail: "Photos du visage et en pied, utilisées pour créer l'avatar 3D.",
  },
  VOICE: {
    label: "Voix",
    detail: "Échantillon vocal utilisé pour cloner la voix de l'avatar.",
  },
  MANNERS: {
    label: "Manières",
    detail: "Expressions, gestes et tournures de phrase reproduits par l'avatar.",
  },
  VIDEO: {
    label: "Vidéo de cours",
    detail: "Vidéo analysée pour extraire les manières ; supprimée après traitement.",
  },
  COURSE_MATERIALS: {
    label: "Supports de cours",
    detail: "Documents utilisés pour répondre aux questions des élèves.",
  },
};

/** An avatar can't exist without these. */
export const REQUIRED_CONSENT_SCOPES: ConsentScope[] = ["FACE", "VOICE", "MANNERS"];

export const CONSENT_TERMS: string[] = [
  "J'autorise l'établissement à créer un avatar numérique à mon image (visage, silhouette, voix et manières) destiné à répondre aux questions des élèves de mon établissement.",
  "L'avatar est signalé en permanence aux élèves comme une intelligence artificielle. Il n'est visible que des élèves de mon établissement.",
  "Mes données biométriques (photos, voix, vidéo) sont chiffrées, accessibles aux seuls administrateurs, et la vidéo de cours est supprimée après traitement.",
  "Je peux retirer ce consentement à tout moment. Le retrait entraîne la suppression de l'avatar, de la voix clonée, des manières et de toutes mes données biométriques. Seule la preuve du consentement et de son retrait est conservée.",
];

export const consentSchema = z
  .object({
    signerName: z.string().trim().min(2, "Nom du signataire requis").max(120),
    signedAt: z.coerce.date(),
    scopes: z.array(z.enum(CONSENT_SCOPES)),
    documentFileId: z.string().min(1, "Document signé requis"),
    termsVersion: z.literal(CONSENT_TERMS_VERSION),
    attestation: z.literal(true, {
      error: "Vous devez attester avoir recueilli le consentement signé.",
    }),
  })
  .superRefine((value, ctx) => {
    for (const scope of REQUIRED_CONSENT_SCOPES) {
      if (!value.scopes.includes(scope)) {
        ctx.addIssue({
          code: "custom",
          path: ["scopes"],
          message: `Le consentement « ${CONSENT_SCOPE_LABELS[scope].label} » est indispensable.`,
        });
      }
    }
    if (value.signedAt.getTime() > Date.now() + 60_000) {
      ctx.addIssue({ code: "custom", path: ["signedAt"], message: "Date de signature dans le futur." });
    }
  });

export type ConsentInput = z.input<typeof consentSchema>;

export const withdrawConsentSchema = z.object({
  reason: z.string().trim().max(500).optional(),
  /** Retyped teacher name, to avoid accidental withdrawals. */
  confirmName: z.string().trim().min(1),
});
