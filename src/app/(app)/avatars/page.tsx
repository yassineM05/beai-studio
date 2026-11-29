import { Suspense } from "react";
import type { Metadata } from "next";
import { AvatarLibrary } from "@/features/avatars/avatar-library";

export const metadata: Metadata = { title: "Avatars" };

export default function AvatarsPage() {
  return (
    <Suspense>
      <AvatarLibrary />
    </Suspense>
  );
}
