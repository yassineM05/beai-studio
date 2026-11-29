import { PageTransition } from "@/components/motion/reveal";

/** Re-mounts on every navigation inside the app, giving each page the same entrance. */
export default function Template({ children }: { children: React.ReactNode }) {
  return <PageTransition>{children}</PageTransition>;
}
