import { RequireSession } from "@/components/layout/app-shell";

/** Distraction-free layout for multi-step flows (no sidebar). */
export default function FocusLayout({ children }: { children: React.ReactNode }) {
  return <RequireSession>{children}</RequireSession>;
}
