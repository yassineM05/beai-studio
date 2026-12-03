import { AppShell } from "@/components/layout/app-shell";
import { ADMIN_ROLES } from "@/server/auth/permissions";
import { requirePageUser } from "@/server/auth/session";
import { shellUser } from "@/server/auth/shell";

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const user = await requirePageUser(ADMIN_ROLES);
  return <AppShell user={await shellUser(user)}>{children}</AppShell>;
}
