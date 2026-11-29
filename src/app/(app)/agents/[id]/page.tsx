import { Suspense } from "react";
import type { Metadata } from "next";
import { AgentDetail } from "@/features/agents/agent-detail";

export const metadata: Metadata = { title: "Agent" };

export default async function AgentPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return (
    <Suspense>
      <AgentDetail id={id} />
    </Suspense>
  );
}
