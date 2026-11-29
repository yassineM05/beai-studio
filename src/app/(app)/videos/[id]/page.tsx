import type { Metadata } from "next";
import { VideoDetail } from "@/features/videos/video-detail";

export const metadata: Metadata = { title: "Video" };

export default async function VideoPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <VideoDetail id={id} />;
}
