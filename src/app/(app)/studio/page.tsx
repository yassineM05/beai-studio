import type { Metadata } from "next";
import { StudioHome } from "@/features/studio/studio-home";

export const metadata: Metadata = { title: "Video studio" };

export default function StudioPage() {
  return <StudioHome />;
}
