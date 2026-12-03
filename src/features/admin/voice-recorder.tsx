"use client";

import * as React from "react";
import { Mic, RotateCcw, Square, Upload } from "lucide-react";
import { Waveform } from "@/components/media/waveform";
import { Button } from "@/components/ui/button";
import { useMicRecorder } from "@/hooks/use-media";
import { formatClock } from "@/lib/format";
import type { UploadRule } from "@/lib/upload-rules";
import { cn } from "@/lib/utils";
import { useTeacherUpload } from "./upload-slot";

/** A text that covers most French sounds, read in about 1 min 30 s. */
const READING_TEXT = [
  "Bonjour à toutes et à tous. Aujourd'hui, nous allons reprendre la leçon pas à pas, sans nous presser.",
  "Prenez le temps de bien lire l'énoncé : que cherche-t-on exactement ? Quelles sont les données ?",
  "Souvenez-vous de la méthode vue la semaine dernière. D'abord, on observe ; ensuite, on fait une hypothèse ; enfin, on vérifie.",
  "Si vous vous trompez, ce n'est pas grave : une erreur bien comprise vaut mieux qu'une réponse apprise par cœur.",
  "Regardez ce schéma au tableau. Ici, la flèche indique le sens du mouvement ; là, on voit que la vitesse augmente.",
  "Alors, qui peut me dire pourquoi ? Exactement ! Très bonne remarque. Et maintenant, essayons avec un autre exemple, un peu plus difficile.",
  "Pour la prochaine fois, relisez vos notes et faites les exercices sept et huit. Bon courage, et à jeudi !",
];

export function VoiceRecorder({ teacherId, rule }: { teacherId: string; rule: UploadRule }) {
  const rec = useMicRecorder({ bars: 56 });
  const { upload, progress, error } = useTeacherUpload(teacherId, rule);
  const [previewUrl, setPreviewUrl] = React.useState<string | null>(null);
  const min = rule.minDurationS ?? 30;
  const [lo, hi] = rule.recommendedDurationS ?? [60, 180];

  React.useEffect(() => {
    if (!rec.blob || rec.blob.size === 0) return;
    const url = URL.createObjectURL(rec.blob);
    // eslint-disable-next-line react-hooks/set-state-in-effect -- object URL lifecycle follows the recorded blob
    setPreviewUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [rec.blob]);

  // Hard stop at the maximum duration.
  React.useEffect(() => {
    if (rec.status === "recording" && rule.maxDurationS && rec.seconds >= rule.maxDurationS)
      rec.stop();
  }, [rec, rule.maxDurationS]);

  const tooShort = rec.seconds < min;
  const ext = rec.blob?.type.includes("mp4")
    ? "m4a"
    : rec.blob?.type.includes("ogg")
      ? "ogg"
      : "webm";

  return (
    <div className="border-line bg-surface-2/50 rounded-xl border p-4">
      <div className="flex items-center justify-between gap-3">
        <div>
          <div className="text-sm font-medium">Enregistrer au micro</div>
          <div className="text-fg-muted text-xs">
            Lisez le texte ci-dessous d&apos;une voix naturelle, dans une pièce calme.
          </div>
        </div>
        <div
          className={cn(
            "font-mono text-lg tabular-nums",
            rec.status === "recording" && (tooShort ? "text-warning-fg" : "text-success-fg"),
          )}
          aria-live="polite"
        >
          {formatClock(rec.seconds)}
        </div>
      </div>

      {(rec.status === "idle" || rec.status === "recording" || rec.status === "requesting") && (
        <div className="border-line bg-surface text-fg mt-3 max-h-48 overflow-y-auto rounded-lg border p-3 text-[13.5px] leading-relaxed">
          {READING_TEXT.map((p) => (
            <p key={p} className="mb-2 last:mb-0">
              {p}
            </p>
          ))}
        </div>
      )}

      {rec.status === "recording" && (
        <div className="mt-3">
          <Waveform levels={rec.levels} bars={56} className="h-10" activeClassName="bg-ember" />
          <p className="text-fg-muted mt-2 text-xs">
            {tooShort
              ? `Encore ${Math.ceil(min - rec.seconds)} s avant le minimum de ${min} s.`
              : rec.seconds < lo
                ? `Minimum atteint. Continuez jusqu'à ${Math.round(lo / 60)} min pour un meilleur clonage.`
                : rec.seconds <= hi
                  ? "Durée idéale. Vous pouvez arrêter."
                  : "Vous pouvez arrêter."}
          </p>
        </div>
      )}

      {rec.status === "denied" && (
        <p className="text-danger-fg mt-3 text-[13px]">
          Accès au micro refusé. Autorisez-le dans le navigateur, ou téléversez un fichier audio.
        </p>
      )}
      {rec.status === "unsupported" && (
        <p className="text-danger-fg mt-3 text-[13px]">
          Ce navigateur ne permet pas d&apos;enregistrer. Téléversez un fichier audio.
        </p>
      )}

      {rec.status === "done" && previewUrl && (
        <audio src={previewUrl} controls className="mt-3 w-full" />
      )}

      <div className="mt-3 flex flex-wrap gap-2">
        {(rec.status === "idle" || rec.status === "denied" || rec.status === "unsupported") && (
          <Button variant="ember" size="sm" onClick={rec.start}>
            <Mic /> Commencer l&apos;enregistrement
          </Button>
        )}
        {rec.status === "requesting" && (
          <Button variant="ember" size="sm" loading>
            Autorisation du micro…
          </Button>
        )}
        {rec.status === "recording" && (
          <Button variant="secondary" size="sm" onClick={rec.stop} disabled={tooShort}>
            <Square /> Arrêter
          </Button>
        )}
        {rec.status === "done" && rec.blob && (
          <>
            <Button
              size="sm"
              loading={progress !== null}
              onClick={async () => {
                const ok = await upload(rec.blob as Blob, `enregistrement-voix.${ext}`);
                if (ok) rec.reset();
              }}
            >
              <Upload /> Envoyer cet enregistrement
            </Button>
            <Button variant="ghost" size="sm" onClick={rec.reset} disabled={progress !== null}>
              <RotateCcw /> Recommencer
            </Button>
          </>
        )}
      </div>
      {error && <p className="text-danger-fg mt-2 text-[13px]">{error}</p>}
    </div>
  );
}
