import { AlertTriangle, FileText, FlaskConical } from "lucide-react";
import { Badge, Card, MockBadge } from "@/components/ui/display";

export type EngineView = {
  port: string;
  label: string;
  description: string;
  env: string;
  provider: string;
  available: string[];
  version: string | null;
  model: string | null;
  simulated: boolean | null;
  capabilities: string[];
  error: string | null;
};

/** Read-only view of the AI adapters selected by the *_PROVIDER variables. */
export function AiEngines({ engines }: { engines: EngineView[] }) {
  const simulated = engines.filter((e) => e.simulated).length;
  const failing = engines.filter((e) => e.error).length;

  return (
    <div className="space-y-4">
      {simulated > 0 && (
        <div className="border-warning/40 bg-warning-soft text-warning-fg flex gap-3 rounded-xl border border-dashed px-4 py-3 text-sm">
          <FlaskConical className="mt-0.5 size-4 shrink-0" />
          <p>
            {simulated === engines.length
              ? "Tous les moteurs sont des simulations : avatars, voix et réponses servent à la démonstration et ne viennent d'aucun modèle d'IA."
              : `${simulated} moteur(s) sur ${engines.length} sont des simulations.`}
          </p>
        </div>
      )}
      {failing > 0 && (
        <div className="border-danger/40 bg-danger-soft text-danger-fg flex gap-3 rounded-xl border px-4 py-3 text-sm">
          <AlertTriangle className="mt-0.5 size-4 shrink-0" />
          <p>{failing} moteur(s) mal configuré(s) : les fonctions concernées sont indisponibles.</p>
        </div>
      )}

      <Card className="divide-line divide-y">
        {engines.map((e) => (
          <div
            key={e.port}
            className="flex flex-col gap-3 px-5 py-4 md:flex-row md:items-start md:gap-6"
          >
            <div className="min-w-0 md:flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="text-fg text-sm font-semibold tracking-tight">{e.label}</h3>
                {e.error ? (
                  <Badge tone="danger" size="sm" dot>
                    Erreur
                  </Badge>
                ) : e.simulated ? (
                  <MockBadge label="Démonstration" />
                ) : (
                  <Badge tone="success" size="sm" dot>
                    Modèle branché
                  </Badge>
                )}
              </div>
              <p className="text-fg-muted mt-0.5 text-[13px]">{e.description}</p>
              {e.error && <p className="text-danger-fg mt-2 text-[13px] break-words">{e.error}</p>}
            </div>

            <dl className="grid shrink-0 grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-[12.5px] md:w-[300px]">
              <dt className="text-fg-subtle">Variable</dt>
              <dd className="min-w-0 font-mono break-all">
                {e.env}=<span className="text-fg font-semibold">{e.provider}</span>
              </dd>
              <dt className="text-fg-subtle">Version</dt>
              <dd className="min-w-0 font-mono break-all">
                {e.version ?? "—"}
                {e.model && <span className="text-fg-muted"> · {e.model}</span>}
              </dd>
              <dt className="text-fg-subtle">Disponibles</dt>
              <dd className="min-w-0 font-mono break-all">{e.available.join(", ")}</dd>
              {e.capabilities.length > 0 && (
                <>
                  <dt className="text-fg-subtle">Capacités</dt>
                  <dd className="text-fg-muted min-w-0">{e.capabilities.join(", ")}</dd>
                </>
              )}
            </dl>
          </div>
        ))}
      </Card>

      <p className="text-fg-muted flex items-start gap-2 text-[13px]">
        <FileText className="mt-0.5 size-4 shrink-0" />
        <span>
          Pour brancher un modèle : écrire son adaptateur, l&apos;ajouter au catalogue, puis changer
          la variable dans <code className="font-mono text-[12.5px]">.env.local</code> et
          redémarrer. Marche à suivre détaillée dans{" "}
          <code className="font-mono text-[12.5px]">docs/BRANCHER_UN_MODELE.md</code>.
        </span>
      </p>
    </div>
  );
}
