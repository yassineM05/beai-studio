import type { Metadata } from "next";
import { StudioEditor } from "@/features/studio/editor";

export const metadata: Metadata = { title: "Studio" };

export default async function StudioEditorPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <StudioEditor id={id} />;
}
