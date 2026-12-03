export type UploadErrorCode =
  | "empty"
  | "too_large"
  | "unsupported_format"
  | "unreadable"
  | "too_short"
  | "too_long"
  | "too_small"
  | "missing_stream";

/** A rejected upload. `message` is French and safe to show to the admin. */
export class UploadError extends Error {
  code: UploadErrorCode;
  status: number;

  constructor(code: UploadErrorCode, message: string) {
    super(message);
    this.name = "UploadError";
    this.code = code;
    this.status = code === "too_large" ? 413 : 422;
  }
}
