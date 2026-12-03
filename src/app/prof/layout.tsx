import { AppShell } from "@/components/layout/app-shell";
import { requirePageUser } from "@/server/auth/session";
import { shellUser } from "@/server/auth/shell";

export default async function TeacherLayout({ children }: { children: React.ReactNode }) {
  const user = await requirePageUser(["TEACHER"]);
  return <AppShell user={await shellUser(user)}>{children}</AppShell>;
}
