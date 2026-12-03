/** An expected failure with an HTTP status and a French message safe to show. */
export class AppError extends Error {
  status: number;
  code: string;
  details?: unknown;

  constructor(status: number, code: string, message: string, details?: unknown) {
    super(message);
    this.name = "AppError";
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export const unauthenticated = () => new AppError(401, "unauthenticated", "Connexion requise.");
export const forbidden = (message = "Vous n'avez pas accès à cette ressource.") =>
  new AppError(403, "forbidden", message);
export const notFound = (message = "Ressource introuvable.") => new AppError(404, "not_found", message);
export const conflict = (code: string, message: string, details?: unknown) =>
  new AppError(409, code, message, details);
export const badRequest = (code: string, message: string, details?: unknown) =>
  new AppError(400, code, message, details);
