export type ErrorCode =
  | "EDITOR_NOT_READY"
  | "NO_ACTIVE_SCENE"
  | "NODE_NOT_FOUND"
  | "INVALID_ARGUMENT"
  | "IDEMPOTENCY_CONFLICT"
  | "REVISION_CONFLICT"
  | "PERMISSION_DENIED"
  | "NOT_IMPLEMENTED"
  | "INTERNAL_ERROR";

export interface ActionableErrorDetails {
  reason: string;
  context: Record<string, unknown>;
  candidates: unknown[];
  suggestion?: string;
}

export class AppError extends Error {
  public readonly code: ErrorCode;
  public readonly details?: unknown;

  constructor(code: ErrorCode, message: string, details?: unknown) {
    super(message);
    this.code = code;
    this.details = details;
  }
}

export function normalizeErrorDetails(
  code: ErrorCode,
  message: string,
  details?: unknown
): ActionableErrorDetails {
  const fallbackSuggestion = defaultSuggestionForCode(code);

  if (details && typeof details === "object" && !Array.isArray(details)) {
    const record = details as Record<string, unknown>;
    const context =
      record.context && typeof record.context === "object" && !Array.isArray(record.context)
        ? (record.context as Record<string, unknown>)
        : record.reason || record.candidates || record.suggestion
          ? {}
          : record;
    const candidates = Array.isArray(record.candidates) ? record.candidates : [];
    const suggestion =
      typeof record.suggestion === "string"
        ? record.suggestion
        : fallbackSuggestion;

    return {
      reason: typeof record.reason === "string" ? record.reason : message,
      context,
      candidates,
      suggestion,
    };
  }

  return {
    reason: message,
    context:
      details === undefined
        ? {}
        : {
            details,
          },
    candidates: [],
    suggestion: fallbackSuggestion,
  };
}

function defaultSuggestionForCode(code: ErrorCode): string | undefined {
  switch (code) {
    case "NO_ACTIVE_SCENE":
      return "Open a scene in Cocos Creator and retry the tool call.";
    case "NODE_NOT_FOUND":
      return "Use node_find or provide a more specific path or uuid.";
    case "REVISION_CONFLICT":
      return "Refresh scene_status and retry with the latest expectedRevision.";
    case "IDEMPOTENCY_CONFLICT":
      return "Reuse the same idempotencyKey only for the same apply payload, or generate a new key.";
    case "INVALID_ARGUMENT":
      return "Check the tool schema and retry with a narrower or more specific selector.";
    default:
      return undefined;
  }
}
