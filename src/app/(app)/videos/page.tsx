import type { Metadata } from "next";
import { VideoGallery } from "@/features/videos/video-gallery";

export const metadata: Metadata = { title: "Videos" };

export default function VideosPage() {
  return <VideoGallery />;
}
