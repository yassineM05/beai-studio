"use client";

import * as React from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { services, type ProjectListQuery } from "@/services";
import type { Agent, AnalyticsRange, Avatar, GenerationJob, Project } from "@/types/domain";

export const qk = {
  usage: ["usage"] as const,
  projects: (q?: ProjectListQuery) => ["projects", q ?? {}] as const,
  project: (id: string) => ["project", id] as const,
  avatars: ["avatars"] as const,
  voices: ["voices"] as const,
  languages: ["languages"] as const,
  agents: ["agents"] as const,
  agent: (id: string) => ["agent", id] as const,
  notifications: ["notifications"] as const,
  activity: ["activity"] as const,
  analytics: (r: AnalyticsRange) => ["analytics", r] as const,
  studio: (id: string) => ["studio", id] as const,
  invoices: ["invoices"] as const,
  apiKeys: ["apiKeys"] as const,
};

export const useUsage = () =>
  useQuery({ queryKey: qk.usage, queryFn: () => services.account.getUsage() });

export const useProjects = (q?: ProjectListQuery) =>
  useQuery({
    queryKey: qk.projects(q),
    queryFn: () => services.projects.list(q),
    placeholderData: (prev) => prev,
  });

export const useProject = (id: string | undefined) =>
  useQuery({
    queryKey: qk.project(id ?? ""),
    queryFn: () => services.projects.get(id!),
    enabled: !!id,
    retry: false,
  });

export const useAvatars = () =>
  useQuery({ queryKey: qk.avatars, queryFn: () => services.avatars.list() });
export const useVoices = () =>
  useQuery({ queryKey: qk.voices, queryFn: () => services.voices.list(), staleTime: Infinity });
export const useLanguages = () =>
  useQuery({
    queryKey: qk.languages,
    queryFn: () => services.voices.languages(),
    staleTime: Infinity,
  });
export const useAgents = () =>
  useQuery({ queryKey: qk.agents, queryFn: () => services.agents.list() });
export const useAgent = (id: string | undefined) =>
  useQuery({
    queryKey: qk.agent(id ?? ""),
    queryFn: () => services.agents.get(id!),
    enabled: !!id,
    retry: false,
  });
export const useNotifications = () =>
  useQuery({ queryKey: qk.notifications, queryFn: () => services.activity.notifications() });
export const useActivity = () =>
  useQuery({ queryKey: qk.activity, queryFn: () => services.activity.recent() });
export const useAnalytics = (r: AnalyticsRange) =>
  useQuery({
    queryKey: qk.analytics(r),
    queryFn: () => services.analytics.overview(r),
    placeholderData: (prev) => prev,
  });

export const useInvoices = () =>
  useQuery({ queryKey: qk.invoices, queryFn: () => services.account.invoices() });
export const useApiKeys = () =>
  useQuery({ queryKey: qk.apiKeys, queryFn: () => services.developer.listKeys() });

/** Lookup helpers so cards can resolve avatar/voice ids without extra requests. */
export function useAvatarMap() {
  const { data } = useAvatars();
  return React.useMemo(
    () => new Map((data ?? []).map((a) => [a.id, a] as [string, Avatar])),
    [data],
  );
}

export function useVoiceMap() {
  const { data } = useVoices();
  return React.useMemo(() => new Map((data ?? []).map((v) => [v.id, v])), [data]);
}

export function useInvalidate() {
  const qc = useQueryClient();
  return React.useCallback(
    (...keys: readonly (readonly unknown[])[]) =>
      Promise.all(keys.map((k) => qc.invalidateQueries({ queryKey: k }))),
    [qc],
  );
}

export function useProjectMutations() {
  const qc = useQueryClient();
  const refresh = () => {
    qc.invalidateQueries({ queryKey: ["projects"] });
    qc.invalidateQueries({ queryKey: qk.activity });
  };
  return {
    duplicate: useMutation({
      mutationFn: (id: string) => services.projects.duplicate(id),
      onSuccess: refresh,
    }),
    remove: useMutation({
      mutationFn: (id: string) => services.projects.remove(id),
      onMutate: async (id) => {
        // Optimistic removal so the card animates out immediately.
        await qc.cancelQueries({ queryKey: ["projects"] });
        const snapshots = qc.getQueriesData<Project[]>({ queryKey: ["projects"] });
        snapshots.forEach(
          ([key, list]) =>
            list &&
            qc.setQueryData(
              key,
              list.filter((p) => p.id !== id),
            ),
        );
        return { snapshots };
      },
      onError: (_e, _id, ctx) =>
        ctx?.snapshots.forEach(([key, list]) => qc.setQueryData(key, list)),
      onSettled: refresh,
    }),
    update: useMutation({
      mutationFn: ({ id, patch }: { id: string; patch: Partial<Project> }) =>
        services.projects.update(id, patch),
      onSuccess: (p) => {
        qc.setQueryData(qk.project(p.id), p);
        refresh();
      },
    }),
  };
}

export function useAgentMutations() {
  const qc = useQueryClient();
  return {
    update: useMutation({
      mutationFn: ({ id, patch }: { id: string; patch: Partial<Agent> }) =>
        services.agents.update(id, patch),
      onSuccess: (a) => {
        qc.setQueryData(qk.agent(a.id), a);
        qc.invalidateQueries({ queryKey: qk.agents });
      },
    }),
    remove: useMutation({
      mutationFn: (id: string) => services.agents.remove(id),
      onSuccess: () => qc.invalidateQueries({ queryKey: qk.agents }),
    }),
  };
}

/** Live view of every generation job — drives the jobs tray and dashboard progress. */
export function useJobs() {
  const [jobs, setJobs] = React.useState<GenerationJob[]>([]);
  React.useEffect(() => services.generation.subscribeAll(setJobs), []);
  return jobs;
}

export function useJob(jobId?: string | null): GenerationJob | undefined {
  const subscribe = React.useCallback(
    (onChange: () => void) => (jobId ? services.generation.subscribe(jobId, onChange) : () => {}),
    [jobId],
  );
  const get = React.useCallback(
    () => (jobId ? services.generation.get(jobId) : undefined),
    [jobId],
  );
  return React.useSyncExternalStore(subscribe, get, () => undefined);
}
