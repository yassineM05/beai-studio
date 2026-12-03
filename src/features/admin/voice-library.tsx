"use client";

import * as React from "react";
import { Check, CircleAlert, Pause, Play, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge, MockBadge, Skeleton } from "@/components/ui/display";
import type { SegmentSpeech } from "@/lib/ai/speech";
import { cn } from "@/lib/utils";
import type { VoiceChoiceView } from "@/server/teachers/voice";
import { toast } from "@/stores/toast";
import { api } from "./api";

// The library voices a historical figure can speak with: listen to a sample
// sentence (synthesized and watermarked by the server), then choose one.

const GENDER: Record<string, string> = { feminine: "Féminine", masculine: "Masculine", neutral: "Neutre" };

function useSample() {
  const audio = React.useRef<HTMLAudioElement | null>(null);
  const url = React.useRef<string | null>(null);
  const [playing, setPlaying] = React.useState<string | null>(null);

  const stop = React.useCallback(() => {
    audio.current?.pause();
    audio.current = null;
    if (url.current) URL.revokeObjectURL(url.current);
    url.current = null;
    setPlaying(null);
  }, []);

  React.useEffect(() => stop, [stop]);

  const play = (voiceId: string, speech: SegmentSpeech) => {
    stop();
    const bytes = Uint8Array.from(atob(speech.audio), (c) => c.charCodeAt(0));
    url.current = URL.createObjectURL(new Blob([bytes], { type: speech.mimeType }));
    const element = new Audio(url.current);
    element.onended = stop;
    audio.current = element;
    setPlaying(voiceId);
    element.play().catch(stop);
  };

  return { playing, play, stop };
}

export function VoiceLibrary({ teacherId, onChosen }: { teacherId: string; onChosen?: (view: VoiceChoiceView) => void }) {
  const [view, setView] = React.useState<VoiceChoiceView | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [busy, setBusy] = React.useState<string | null>(null);
  const [loading, setLoading] = React.useState<string | null>(null);
  const sample = useSample();

  const fetchView = React.useCallback(
    () =>
      api<VoiceChoiceView>(`/api/admin/teachers/${teacherId}/voice`)
        .then((next) => {
          setView(next);
          setError(null);
        })
        .catch((e: unknown) => setError(e instanceof Error ? e.message : "Bibliothèque indisponible.")),
    [teacherId],
  );

  React.useEffect(() => {
    void fetchView();
  }, [fetchView]);

  const load = () => {
    setError(null);
    setView(null);
    void fetchView();
  };

  const listen = async (voiceId: string) => {
    if (sample.playing === voiceId) return sample.stop();
    setLoading(voiceId);
    try {
      const speech = await api<SegmentSpeech>(`/api/admin/teachers/${teacherId}/voice/preview`, {
        method: "POST",
        json: { voiceId },
      });
      sample.play(voiceId, speech);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Écoute impossible");
    } finally {
      setLoading(null);
    }
  };

  const choose = async (voiceId: string) => {
    setBusy(voiceId);
    try {
      const next = await api<VoiceChoiceView>(`/api/admin/teachers/${teacherId}/voice`, {
        method: "PUT",
        json: { voiceId },
      });
      setView(next);
      onChosen?.(next);
      toast.success("Voix choisie");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Choix impossible");
    } finally {
      setBusy(null);
    }
  };

  if (error || view?.error) {
    return (
      <div role="alert" className="border-danger/25 bg-danger-soft text-danger-fg flex items-center justify-between gap-3 rounded-xl border p-4 text-[13px]">
        <span className="flex items-center gap-2">
          <CircleAlert className="size-4 shrink-0" /> {error ?? view?.error}
        </span>
        <Button variant="secondary" size="sm" onClick={load}>
          <RefreshCw /> Réessayer
        </Button>
      </div>
    );
  }
  if (!view) {
    return (
      <div className="grid gap-3 sm:grid-cols-2">
        {[0, 1, 2, 3].map((i) => (
          <Skeleton key={i} className="h-[108px] rounded-xl" />
        ))}
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="text-fg-muted flex flex-wrap items-center gap-2 text-[13px]">
        Voix disponibles en {view.language === "fr" ? "français" : view.language} chez « {view.provider.name} »
        {view.provider.simulated && <MockBadge label="Voix de démonstration" />}
      </div>
      {view.provider.simulated && (
        <p className="text-fg-subtle -mt-2 text-xs">
          Les voix de démonstration produisent un son qui suit le texte, pas de la parole : le choix reste
          valable quand un vrai moteur de voix sera branché, s&apos;il propose la même voix.
        </p>
      )}
      {view.selected && !view.selected.available && (
        <div role="status" className="border-warning/30 bg-warning-soft text-warning-fg flex gap-2 rounded-xl border p-3 text-[13px]">
          <CircleAlert className="mt-0.5 size-4 shrink-0" />
          La voix choisie n&apos;existe pas chez le moteur de voix actuel : les élèves entendent une voix générique.
          Choisissez-en une nouvelle.
        </div>
      )}
      {view.voices.length === 0 ? (
        <p className="text-fg-muted text-[13px]">Aucune voix de bibliothèque pour cette langue.</p>
      ) : (
        <ul className="grid gap-3 sm:grid-cols-2">
          {view.voices.map((v) => {
            const chosen = view.selected?.available && view.selected.voiceId === v.id;
            return (
              <li
                key={v.id}
                className={cn(
                  "border-line bg-surface flex flex-col gap-3 rounded-xl border p-4 shadow-xs transition-colors",
                  chosen && "border-cobalt bg-cobalt-soft/40",
                )}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="text-sm font-medium">{v.label}</div>
                    <div className="text-fg-muted text-xs">{v.description}</div>
                  </div>
                  <Badge size="sm" tone="neutral">
                    {GENDER[v.gender] ?? v.gender}
                  </Badge>
                </div>
                <div className="flex items-center gap-2">
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => listen(v.id)}
                    loading={loading === v.id}
                    aria-label={sample.playing === v.id ? `Arrêter l'écoute de ${v.label}` : `Écouter ${v.label}`}
                  >
                    {sample.playing === v.id ? <Pause /> : <Play />} {sample.playing === v.id ? "Arrêter" : "Écouter"}
                  </Button>
                  {chosen ? (
                    <span className="text-cobalt-fg inline-flex items-center gap-1 text-[13px] font-medium">
                      <Check className="size-4" /> Voix choisie
                    </span>
                  ) : (
                    <Button size="sm" onClick={() => choose(v.id)} loading={busy === v.id} disabled={busy !== null}>
                      Choisir cette voix
                    </Button>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
