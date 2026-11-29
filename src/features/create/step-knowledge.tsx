"use client";

import * as React from "react";
import { Info } from "lucide-react";
import { Disclosure } from "@/components/ui/disclosure";
import { useAvatarMap } from "@/hooks/queries";
import { DEFAULT_RETRIEVAL } from "@/mocks/seed";
import type { KnowledgeSource } from "@/types/domain";
import { KnowledgeSources, RetrievalSettingsForm } from "@/features/agents/knowledge-manager";
import { Playground } from "@/features/agents/playground";
import { useWizard } from "./store";
import { StepHeader } from "./step-source";

export function StepKnowledge() {
  const draft = useWizard((s) => s.draft);
  const patchDraft = useWizard((s) => s.patchDraft);
  const avatars = useAvatarMap();
  const sources = draft.knowledge ?? [];
  const retrieval = draft.retrieval ?? DEFAULT_RETRIEVAL;

  const onChange = React.useCallback((fn: (prev: KnowledgeSource[]) => KnowledgeSource[]) => {
    const cur = useWizard.getState().draft.knowledge ?? [];
    useWizard.getState().patchDraft({ knowledge: fn(cur) });
  }, []);

  return (
    <div>
      <StepHeader
        title="Teach it what it knows"
        description="Add the documents and pages your agent should answer from. Optional — you can add more any time after publishing."
      />
      <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_400px]">
        <div className="flex min-w-0 flex-col gap-6">
          <KnowledgeSources sources={sources} onChange={onChange} />
          {sources.length === 0 && (
            <p className="flex items-start gap-2 text-xs text-fg-muted">
              <Info className="mt-px size-3.5 shrink-0" />
              Without sources, the agent relies on its role and instructions only — and will say when it isn&apos;t sure.
            </p>
          )}
          <Disclosure title="Retrieval settings" description="How answers are found in your sources.">
            <RetrievalSettingsForm value={retrieval} onChange={(v) => patchDraft({ retrieval: v })} />
          </Disclosure>
        </div>
        <div className="lg:sticky lg:top-6 lg:self-start">
          <p className="mb-2 text-xs font-medium tracking-wide text-fg-subtle uppercase">Testing playground</p>
          <Playground
            agentName={draft.name}
            greeting={draft.personality?.greeting}
            sources={sources}
            retrieval={retrieval}
            avatar={draft.avatarId ? avatars.get(draft.avatarId) : undefined}
          />
        </div>
      </div>
    </div>
  );
}
