import { Suspense } from "react";
import type { Metadata } from "next";
import { NewVideo } from "@/features/studio/studio-home";

export const metadata: Metadata = { title: "New video" };

export default function NewVideoPage() {
  return (
    <Suspense>
      <NewVideo />
    </Suspense>
  );
}
