import type { SessionUser } from "./auth/permissions.ts";
import { db, type Tx } from "./db.ts";
import { env } from "./env.ts";
import { sendMail } from "./mail.ts";

// In-app notices (bell in the header), optionally doubled by an email.

export type NotificationTone = "neutral" | "success" | "warning" | "danger";

export type NewNotification = {
  userId: string;
  kind: string;
  tone?: NotificationTone;
  title: string;
  body?: string | null;
  href?: string | null;
};

export async function notify(n: NewNotification, client: Tx | typeof db = db) {
  return client.notification.create({
    data: {
      userId: n.userId,
      kind: n.kind,
      tone: n.tone ?? "neutral",
      title: n.title,
      body: n.body ?? null,
      href: n.href ?? null,
    },
  });
}

/** The same notice by email, after the transaction that created it. Never throws. */
export async function emailNotice(n: NewNotification): Promise<void> {
  try {
    const user = await db.user.findUnique({ where: { id: n.userId }, select: { email: true, name: true } });
    if (!user) return;
    const link = n.href ? `${env().BETTER_AUTH_URL}${n.href}` : null;
    await sendMail({
      to: user.email,
      subject: n.title,
      text: [`Bonjour ${user.name},`, "", n.body ?? n.title, ...(link ? ["", link] : []), "", "— BEAI"].join("\n"),
    });
  } catch (error) {
    console.error("[notifications] e-mail non envoyé", error);
  }
}

export type NotificationDto = {
  id: string;
  kind: string;
  tone: string;
  title: string;
  body: string | null;
  href: string | null;
  read: boolean;
  createdAt: string;
};

export async function listNotifications(user: SessionUser, limit = 20) {
  const [rows, unread] = await Promise.all([
    db.notification.findMany({ where: { userId: user.id }, orderBy: { createdAt: "desc" }, take: limit }),
    db.notification.count({ where: { userId: user.id, readAt: null } }),
  ]);
  return {
    unread,
    items: rows.map(
      (n): NotificationDto => ({
        id: n.id,
        kind: n.kind,
        tone: n.tone,
        title: n.title,
        body: n.body,
        href: n.href,
        read: n.readAt !== null,
        createdAt: n.createdAt.toISOString(),
      }),
    ),
  };
}

export async function markNotificationsRead(user: SessionUser, ids?: string[]) {
  const result = await db.notification.updateMany({
    where: { userId: user.id, readAt: null, ...(ids ? { id: { in: ids } } : {}) },
    data: { readAt: new Date() },
  });
  return result.count;
}
