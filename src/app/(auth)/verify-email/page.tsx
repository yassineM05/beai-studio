import { Suspense } from "react";
import type { Metadata } from "next";
import { VerifyEmailForm } from "@/features/auth/forms";

export const metadata: Metadata = { title: "Verify Email" };

export default function Page() {
  return (
    <Suspense>
      <VerifyEmailForm />
    </Suspense>
  );
}
