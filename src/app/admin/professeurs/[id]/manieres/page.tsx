import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PageContainer } from "@/components/layout/page";
import { MannerEditor } from "@/features/admin/manner-editor";
import { ADMIN_ROLES } from "@/server/auth/permissions";
import { requirePageUser } from "@/server/auth/session";
import { AppError } from "@/server/errors";
import { mannerEditorView } from "@/server/manners/service";

export const metadata: Metadata = { title: "Profil de manières" };

export default async function MannerPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requirePageUser(ADMIN_ROLES);
  let view;
  try {
    view = await mannerEditorView(user, (await params).id);
  } catch (error) {
    if (error instanceof AppError && error.status === 404) notFound();
    throw error;
  }
  return (
    <PageContainer className="max-w-[1400px]">
      <MannerEditor view={view} />
    </PageContainer>
  );
}
