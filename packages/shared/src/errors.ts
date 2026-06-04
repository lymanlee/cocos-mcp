export type ErrorCode =
  | "EDITOR_NOT_READY"
  | "NO_ACTIVE_SCENE"
  | "NODE_NOT_FOUND"
  | "INVALID_ARGUMENT"
  | "REVISION_CONFLICT"
  | "PERMISSION_DENIED"
  | "INTERNAL_ERROR";

export class AppError extends Error {
  public readonly code: ErrorCode;
  public readonly details?: unknown;

  constructor(code: ErrorCode, message: string, details?: unknown) {
    super(message);
    this.code = code;
    this.details = details;
  }
}
