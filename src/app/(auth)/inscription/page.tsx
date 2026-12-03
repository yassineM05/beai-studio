import type { Metadata } from "next";
import { Suspense } from "react";
import { SignUpForm } from "@/features/auth/forms";

export const metadata: Metadata = { title: "Rejoindre ma classe" };

export default function Page() {
  return (
    <Suspense>
      <SignUpForm />
    </Suspense>
  );
}
