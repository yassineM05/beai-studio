import type { Metadata } from "next";
import { PageContainer, PageHeader } from "@/components/layout/page";
import { AiEngines, type EngineView } from "@/features/admin/ai-engines";
import { aiStatus } from "@/server/ai/registry";
import { ADMIN_ROLES } from "@/server/auth/permissions";
import { requirePageUser } from "@/server/auth/session";

export const metadata: Metadata = { title: "Moteurs IA" };

export default async function AiEnginesPage() {
  await requirePageUser(ADMIN_ROLES);
  const engines: EngineView[] = aiStatus().map((s) => ({
    port: s.port,
    label: s.label,
    description: s.description,
    env: s.env,
    provider: s.provider,
    available: s.available,
    version: s.info?.version ?? null,
    model: s.info?.model ?? null,
    simulated: s.info?.simulated ?? null,
    capabilities: s.info?.capabilities ?? [],
    error: s.error,
  }));

  return (
    <PageContainer>
      <PageHeader
        title="Moteurs IA"
        description="Chaque fonction d'IA passe par un adaptateur choisi dans la configuration du serveur. Rien n'est envoyé à un service extérieur tant qu'aucun modèle réel n'est branché."
      />
      <AiEngines engines={engines} />
    </PageContainer>
  );
}
