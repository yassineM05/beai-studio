import type { Metadata } from "next";
import { Suspense } from "react";
import { ResetPasswordFlow } from "@/features/auth/forms";

export const metadata: Metadata = { title: "Mot de passe" };

export default function Page() {
  return (
    <Suspense>
      <ResetPasswordFlow />
    </Suspense>
  );
}
