import { Suspense } from "react";
import type { Metadata } from "next";
import { CreateWizard } from "@/features/create/wizard";

export const metadata: Metadata = { title: "Create" };

export default function CreatePage() {
  return (
    <Suspense>
      <CreateWizard />
    </Suspense>
  );
}
