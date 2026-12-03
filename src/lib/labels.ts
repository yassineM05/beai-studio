// French labels for enum values shown in the UI.

type Tone = "neutral" | "cobalt" | "ember" | "success" | "warning" | "danger" | "inverse";

export const TEACHER_STATUS: Record<string, { label: string; tone: Tone }> = {
  DRAFT: { label: "Brouillon", tone: "neutral" },
  GENERATING: { label: "Génération en cours", tone: "cobalt" },
  REVIEW: { label: "À valider", tone: "warning" },
  PUBLISHED: { label: "Publié", tone: "success" },
  FAILED: { label: "Échec", tone: "danger" },
  CONSENT_WITHDRAWN: { label: "Consentement retiré", tone: "danger" },
};

export const TEACHER_KIND: Record<string, string> = {
  REAL: "Professeur réel",
  HISTORICAL: "Figure historique",
};

export const JOB_TYPE: Record<string, string> = {
  AVATAR_GENERATION: "Avatar 3D",
  VOICE_CLONING: "Clonage de la voix",
  MANNER_EXTRACTION: "Extraction des manières",
  KNOWLEDGE_INDEXING: "Indexation d'un support",
};

export const JOB_STATUS: Record<string, { label: string; tone: Tone }> = {
  QUEUED: { label: "En file d'attente", tone: "neutral" },
  RUNNING: { label: "En cours", tone: "cobalt" },
  SUCCEEDED: { label: "Terminé", tone: "success" },
  FAILED: { label: "Échec", tone: "danger" },
  CANCELLED: { label: "Annulé", tone: "neutral" },
};

export const FILE_KIND: Record<string, string> = {
  CONSENT_DOCUMENT: "Consentement signé",
  FACE_PHOTO: "Photo du visage",
  BODY_PHOTO: "Photo en pied",
  VOICE_SAMPLE: "Échantillon de voix",
  TEACHING_VIDEO: "Vidéo de cours",
  COURSE_MATERIAL: "Support de cours",
  REFERENCE_PORTRAIT: "Portrait de référence",
  GENERATED_ASSET: "Fichier généré",
};

export const ROLE: Record<string, string> = {
  STUDENT: "Élève",
  TEACHER: "Professeur",
  SCHOOL_ADMIN: "Admin d'établissement",
  PLATFORM_ADMIN: "Admin plateforme",
};

export const AUDIT_ACTION: Record<string, string> = {
  "auth.sign_up": "Inscription d'un élève",
  "school.created": "Établissement créé",
  "classroom.created": "Classe créée",
  "user.invited": "Compte créé (invitation)",
  "teacher.created": "Professeur créé",
  "teacher.updated": "Fiche modifiée",
  "teacher.assigned": "Classes attribuées",
  "consent.recorded": "Consentement enregistré",
  "consent.withdrawn": "Consentement retiré",
  "file.uploaded": "Fichier téléversé",
  "file.rejected": "Fichier refusé",
  "file.accessed": "Fichier consulté",
  "file.deleted": "Fichier supprimé",
  "generation.requested": "Génération lancée",
  "generation.refused": "Génération refusée",
  "teacher.purged": "Données supprimées",
  "voice.provider_deleted": "Voix clonée supprimée chez le fournisseur",
  "generation.completed": "Génération terminée (à relire)",
  "generation.failed": "Génération en échec",
  "generation.cancelled": "Génération annulée",
  "job.retried": "Traitement relancé",
  "job.cancelled": "Traitement annulé",
  "file.purged": "Vidéo brute supprimée après extraction",
  "teacher.published": "Avatar publié",
  "teacher.unpublished": "Avatar dépublié",
  "manners.saved": "Profil de manières enregistré",
  "manners.activated": "Profil de manières validé",
  "tutor.guarded": "Question ou réponse recadrée",
  "voice.selected": "Voix choisie dans la bibliothèque",
};

export const MANNER_STATUS: Record<string, { label: string; tone: Tone }> = {
  DRAFT: { label: "Brouillon", tone: "warning" },
  ACTIVE: { label: "Validé", tone: "success" },
  ARCHIVED: { label: "Archivé", tone: "neutral" },
};

export const MANNER_SOURCE: Record<string, string> = {
  MANUAL: "Saisie manuelle",
  EXTRACTED: "Extrait de la vidéo et de la voix",
  GENERATED: "Rédigé à partir de la biographie",
};

export const KNOWLEDGE_STATUS: Record<string, { label: string; tone: Tone }> = {
  PENDING: { label: "À indexer", tone: "neutral" },
  INDEXING: { label: "Indexation…", tone: "cobalt" },
  READY: { label: "Indexé", tone: "success" },
  FAILED: { label: "Échec", tone: "danger" },
};

export const GUARD_CATEGORY: Record<string, string> = {
  self_harm: "détresse",
  violence: "violence",
  sexual: "contenu sexuel",
  hate: "haine",
  harassment: "harcèlement",
  illegal: "illégal",
  personal_data: "vie privée",
  opinion: "opinion",
  impersonation: "usurpation",
  academic_integrity: "triche",
  off_topic: "hors sujet",
};

export const guardLabels = (categories: string[]) =>
  categories.map((c) => GUARD_CATEGORY[c] ?? c).join(", ");

export function auditTone(action: string): Tone {
  if (
    action === "consent.withdrawn" ||
    action === "teacher.purged" ||
    action === "voice.provider_deleted" ||
    action === "generation.failed"
  )
    return "danger";
  if (
    action === "teacher.published" ||
    action === "generation.completed" ||
    action === "manners.activated"
  )
    return "success";
  if (action === "tutor.guarded" || action === "job.cancelled" || action === "generation.cancelled")
    return "warning";
  if (action.endsWith(".refused") || action.endsWith(".rejected")) return "warning";
  if (action === "file.accessed") return "neutral";
  if (action.startsWith("consent.")) return "success";
  return "cobalt";
}
