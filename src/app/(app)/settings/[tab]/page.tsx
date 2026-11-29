import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { SETTINGS_TABS, isSettingsTab } from "@/features/settings/config";
import { SettingsTab } from "@/features/settings/tabs";

export function generateStaticParams() {
  return SETTINGS_TABS.map((t) => ({ tab: t.id }));
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ tab: string }>;
}): Promise<Metadata> {
  const { tab } = await params;
  const t = SETTINGS_TABS.find((x) => x.id === tab);
  return { title: t ? `${t.label} · Settings` : "Settings" };
}

export default async function SettingsTabPage({ params }: { params: Promise<{ tab: string }> }) {
  const { tab } = await params;
  if (!isSettingsTab(tab)) notFound();
  return <SettingsTab tab={tab} />;
}
