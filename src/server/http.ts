import { ZodError } from "zod";
import type { Role } from "../generated/prisma/client.ts";
import { auth } from "./auth/auth.ts";
import type { SessionUser } from "./auth/permissions.ts";
import { AppError, forbidden, unauthenticated } from "./errors.ts";
import { UploadError } from "./uploads/errors.ts";

// Helpers for route handlers: JSON responses, session lookup and a wrapper that
// turns expected errors into `{ error: { code, message } }` bodies.

export function json(data: unknown, status = 200, headers: HeadersInit = {}): Response {
  return Response.json(data, { status, headers: { "Cache-Control": "no-store", ...headers } });
}

export function toSessionUser(user: Record<string, unknown>): SessionUser {
  return {
    id: String(user.id),
    name: String(user.name ?? ""),
    email: String(user.email ?? ""),
    role: (user.role as Role | undefined) ?? "STUDENT",
    schoolId: (user.schoolId as string | null | undefined) ?? null,
  };
}

export async function sessionUserFromHeaders(headers: Headers): Promise<SessionUser | null> {
  const session = await auth.api.getSession({ headers });
  return session ? toSessionUser(session.user) : null;
}

export async function requireApiUser(request: Request, roles?: Role[]): Promise<SessionUser> {
  const user = await sessionUserFromHeaders(request.headers);
  if (!user) throw unauthenticated();
  if (roles && !roles.includes(user.role)) throw forbidden();
  return user;
}

/** Mutating requests must come from our own pages (cookies are SameSite=Lax, this closes the rest). */
export function assertSameOrigin(request: Request): void {
  const origin = request.headers.get("origin");
  if (!origin) return; // non-browser clients (tests, scripts) send none
  const allowed = new URL(process.env.BETTER_AUTH_URL ?? request.url).origin;
  if (origin !== allowed && origin !== new URL(request.url).origin) {
    throw forbidden("Origine de la requête refusée.");
  }
}

export function route<C>(handler: (request: Request, context: C) => Promise<Response>) {
  return async (request: Request, context: C): Promise<Response> => {
    try {
      if (request.method !== "GET" && request.method !== "HEAD") assertSameOrigin(request);
      return await handler(request, context);
    } catch (error) {
      if (error instanceof AppError) {
        return json(
          { error: { code: error.code, message: error.message, details: error.details } },
          error.status,
        );
      }
      if (error instanceof UploadError) {
        return json({ error: { code: error.code, message: error.message } }, error.status);
      }
      if (error instanceof ZodError) {
        return json(
          {
            error: {
              code: "invalid_input",
              message: "Certains champs sont invalides.",
              details: error.issues.map((i) => ({ path: i.path.join("."), message: i.message })),
            },
          },
          400,
        );
      }
      console.error(error);
      return json({ error: { code: "internal", message: "Erreur interne. Réessayez." } }, 500);
    }
  };
}

export type IdContext = { params: Promise<{ id: string }> };

/**
 * Streams events as NDJSON (one JSON object per line), flushed as they come.
 * Closing the connection stops the generator (and so the model call).
 */
export function ndjson(events: AsyncIterable<unknown>): Response {
  const encoder = new TextEncoder();
  const iterator = events[Symbol.asyncIterator]();
  const body = new ReadableStream<Uint8Array>({
    async pull(controller) {
      try {
        const { value, done } = await iterator.next();
        if (done) controller.close();
        else controller.enqueue(encoder.encode(`${JSON.stringify(value)}
`));
      } catch (error) {
        console.error(error);
        controller.enqueue(
          encoder.encode(`${JSON.stringify({ type: "error", code: "internal", message: "Erreur interne. Réessayez." })}
`),
        );
        controller.close();
      }
    },
    async cancel() {
      await iterator.return?.();
    },
  });
  return new Response(body, {
    headers: {
      "Content-Type": "application/x-ndjson; charset=utf-8",
      "Cache-Control": "no-store",
      "X-Accel-Buffering": "no",
    },
  });
}
