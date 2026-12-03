import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { cache } from "react";
import type { Role } from "../../generated/prisma/client.ts";
import { sessionUserFromHeaders } from "../http.ts";
import { homeFor, type SessionUser } from "./permissions.ts";

// Session access for Server Components. Every page that shows private data
// calls requirePageUser, even under a layout that already did: layouts don't
// re-run on client-side navigation.

export const getSessionUser = cache(
  async (): Promise<SessionUser | null> => sessionUserFromHeaders(await headers()),
);

export async function requirePageUser(roles?: Role[]): Promise<SessionUser> {
  const user = await getSessionUser();
  if (!user) redirect("/connexion");
  if (roles && !roles.includes(user.role)) redirect(homeFor(user.role));
  return user;
}
