import type { JsonRpcRequest, ToolResult } from "@cocos-mcp/shared";
import type { Logger } from "../core/logger";
import type { ProjectContextService } from "../services/project-context";

const fs = require("node:fs");
const path = require("node:path");

type SessionRecord = {
  sessionId: string;
  startedAt: string;
  hostName: string;
  hostVersion?: string;
  projectPath: string;
  editorVersion: string;
};

export type ToolCallRecord = {
  eventType: "tool_call";
  timestamp: string;
  sessionId?: string;
  requestId?: string;
  sequence: number;
  toolName: string;
  mode: "preview" | "apply" | "read";
  success: boolean;
  errorCode?: string;
  durationMs: number;
  resultBytes: number;
  sceneRevisionBefore?: number;
  sceneRevisionAfter?: number;
  argsSummary: Record<string, unknown>;
  resultSummary: Record<string, unknown>;
};

export class TelemetryService {
  private currentSessionId?: string;
  private sequence = 0;

  constructor(
    private readonly projectContext: ProjectContextService,
    private readonly logger: Logger
  ) {}

  startSession(request: JsonRpcRequest): string {
    const params = this.asRecord(request.params);
    return this.openSession({
      clientInfo: this.asRecord(params.clientInfo),
    });
  }

  getCurrentSessionId(): string | undefined {
    return this.currentSessionId;
  }

  ensureSession(
    request?: JsonRpcRequest,
    defaults?: {
      hostName?: string;
      hostVersion?: string;
    }
  ): string {
    if (this.currentSessionId) {
      return this.currentSessionId;
    }

    const params = this.asRecord(request?.params);
    const clientInfo = {
      ...this.asRecord(params.clientInfo),
      ...(defaults?.hostName ? { name: defaults.hostName } : {}),
      ...(defaults?.hostVersion ? { version: defaults.hostVersion } : {}),
    };

    return this.openSession({
      clientInfo,
    });
  }

  getTelemetryDir(): string {
    return this.telemetryDir();
  }

  getRecentToolCalls(input?: {
    limit?: number;
    toolName?: string;
    sessionId?: string;
    mode?: "preview" | "apply" | "read";
    success?: boolean;
  }): ToolCallRecord[] {
    const limit = clampInteger(input?.limit, 20, 1, 50);
    const events = this.readJsonLines<ToolCallRecord>("events.jsonl").filter(
      (event) =>
        event &&
        event.eventType === "tool_call" &&
        (input?.toolName ? event.toolName === input.toolName : true) &&
        (input?.sessionId ? event.sessionId === input.sessionId : true) &&
        (input?.mode ? event.mode === input.mode : true) &&
        (typeof input?.success === "boolean" ? event.success === input.success : true)
    );

    return events
      .sort(compareToolCallRecords)
      .slice(-limit)
      .reverse();
  }

  recordToolCall(input: {
    toolName: string;
    requestId?: string;
    args: Record<string, unknown>;
    result?: ToolResult;
    errorCode?: string;
    success: boolean;
    durationMs: number;
    sceneRevisionBefore?: number;
    sceneRevisionAfter?: number;
  }): void {
    const record: ToolCallRecord = {
      eventType: "tool_call",
      timestamp: new Date().toISOString(),
      sessionId: this.currentSessionId,
      requestId: input.requestId,
      sequence: ++this.sequence,
      toolName: input.toolName,
      mode: summarizeMode(input.args),
      success: input.success,
      errorCode: input.errorCode,
      durationMs: input.durationMs,
      resultBytes: measureResultBytes(input.result),
      sceneRevisionBefore: input.sceneRevisionBefore,
      sceneRevisionAfter: input.sceneRevisionAfter,
      argsSummary: summarizeArgs(input.args),
      resultSummary: summarizeResult(input.result),
    };

    this.writeJsonLine("events.jsonl", record);
  }

  private telemetryDir(): string {
    return path.join(
      this.projectContext.getProjectInfo().projectPath,
      "temp",
      "cocos-mcp",
      "telemetry"
    );
  }

  private openSession(input: {
    clientInfo?: Record<string, unknown>;
  }): string {
    const clientInfo = input.clientInfo ?? {};
    const projectInfo = this.projectContext.getProjectInfo();
    const sessionId = `sess_${Date.now().toString(36)}_${Math.random()
      .toString(36)
      .slice(2, 8)}`;
    const record: SessionRecord = {
      sessionId,
      startedAt: new Date().toISOString(),
      hostName:
        typeof clientInfo.name === "string" && clientInfo.name.trim()
          ? clientInfo.name.trim()
          : "implicit-client",
      hostVersion:
        typeof clientInfo.version === "string" && clientInfo.version.trim()
          ? clientInfo.version.trim()
          : undefined,
      projectPath: projectInfo.projectPath,
      editorVersion: projectInfo.editorVersion,
    };

    this.currentSessionId = sessionId;
    this.sequence = 0;
    this.writeJsonLine("sessions.jsonl", record);
    return sessionId;
  }

  private writeJsonLine(filename: string, payload: unknown): void {
    try {
      const dir = this.telemetryDir();
      fs.mkdirSync(dir, { recursive: true });
      const filePath = path.join(dir, filename);
      rotateIfNeeded(filePath);
      fs.appendFileSync(filePath, `${JSON.stringify(payload)}\n`, "utf8");
    } catch (error) {
      this.logger.warn("Failed to write telemetry record", {
        filename,
        error: error instanceof Error ? error.message : String(error),
      });
    }
  }

  private readJsonLines<T>(filename: string): T[] {
    try {
      const filePath = path.join(this.telemetryDir(), filename);
      if (!fs.existsSync(filePath)) {
        return [];
      }

      return fs
        .readFileSync(filePath, "utf8")
        .split(/\r?\n/)
        .map((line: string) => line.trim())
        .filter(Boolean)
        .map((line: string) => JSON.parse(line) as T);
    } catch (error) {
      this.logger.warn("Failed to read telemetry records", {
        filename,
        error: error instanceof Error ? error.message : String(error),
      });
      return [];
    }
  }

  private asRecord(value: unknown): Record<string, unknown> {
    if (!value || typeof value !== "object" || Array.isArray(value)) {
      return {};
    }

    return value as Record<string, unknown>;
  }
}

function summarizeMode(args: Record<string, unknown>): "preview" | "apply" | "read" {
  if (typeof args.preview === "boolean") {
    return args.preview ? "preview" : "apply";
  }

  return "read";
}

function summarizeArgs(args: Record<string, unknown>): Record<string, unknown> {
  const summary: Record<string, unknown> = {
    targetKind: summarizeTargetKind(args.target),
    hasName: typeof args.name === "string" || hasTargetField(args.target, "name"),
    hasUuid: typeof args.uuid === "string" || hasTargetField(args.target, "uuid"),
    hasPath: typeof args.path === "string" || hasTargetField(args.target, "path"),
    view: typeof args.view === "string" ? args.view : undefined,
    depth: typeof args.depth === "number" ? args.depth : undefined,
    maxDepth: typeof args.maxDepth === "number" ? args.maxDepth : undefined,
    includeComponents:
      typeof args.includeComponents === "boolean"
        ? args.includeComponents
        : undefined,
    maxResults: typeof args.maxResults === "number" ? args.maxResults : undefined,
    componentType:
      typeof args.componentType === "string" ? args.componentType : undefined,
    preview: typeof args.preview === "boolean" ? args.preview : undefined,
    hasExpectedRevision: typeof args.expectedRevision === "number",
    hasIdempotencyKey: typeof args.idempotencyKey === "string",
    propKeys:
      args.props && typeof args.props === "object" && !Array.isArray(args.props)
        ? Object.keys(args.props as Record<string, unknown>).sort()
        : undefined,
  };

  return compactRecord(summary);
}

function summarizeResult(result: ToolResult | undefined): Record<string, unknown> {
  const structured =
    result?.structuredContent && typeof result.structuredContent === "object"
      ? (result.structuredContent as Record<string, unknown>)
      : undefined;
  const summary: Record<string, unknown> = {
    contentCount: Array.isArray(result?.content) ? result?.content.length : 0,
    matchCount: Array.isArray(structured?.matches) ? structured?.matches.length : undefined,
    rootCount: Array.isArray(structured?.roots) ? structured?.roots.length : undefined,
    nodeCount: Array.isArray(structured?.nodes) ? structured?.nodes.length : undefined,
    issueCount: Array.isArray(structured?.issues) ? structured?.issues.length : undefined,
    warningCount: Array.isArray(structured?.warnings)
      ? structured?.warnings.length
      : undefined,
    saved: typeof structured?.saved === "boolean" ? structured.saved : undefined,
    selectionCount:
      typeof structured?.count === "number" ? structured.count : undefined,
  };

  return compactRecord(summary);
}

function summarizeTargetKind(target: unknown): string | undefined {
  if (!target || typeof target !== "object" || Array.isArray(target)) {
    return undefined;
  }

  const record = target as Record<string, unknown>;
  const present = ["uuid", "path", "name"].filter(
    (key) => typeof record[key] === "string" && String(record[key]).trim()
  );

  if (present.length === 0) {
    return undefined;
  }

  return present.length === 1 ? present[0] : "mixed";
}

function hasTargetField(target: unknown, field: "uuid" | "path" | "name"): boolean {
  if (!target || typeof target !== "object" || Array.isArray(target)) {
    return false;
  }

  return typeof (target as Record<string, unknown>)[field] === "string";
}

function compactRecord(record: Record<string, unknown>): Record<string, unknown> {
  return Object.fromEntries(
    Object.entries(record).filter(([, value]) => value !== undefined)
  );
}

function measureResultBytes(result: ToolResult | undefined): number {
  if (!result) {
    return 0;
  }

  try {
    return Buffer.byteLength(JSON.stringify(result));
  } catch {
    return 0;
  }
}

function rotateIfNeeded(filePath: string): void {
  try {
    if (!fs.existsSync(filePath)) {
      return;
    }

    const stat = fs.statSync(filePath);
    if (stat.size < 10 * 1024 * 1024) {
      return;
    }

    const rotatedPath = `${filePath}.${Date.now()}`;
    fs.renameSync(filePath, rotatedPath);
  } catch {
    // Ignore rotation failures in the first version. The next append will still
    // attempt to write the current record.
  }
}

function compareToolCallRecords(left: ToolCallRecord, right: ToolCallRecord): number {
  const sessionCompare = String(left.sessionId ?? "").localeCompare(
    String(right.sessionId ?? "")
  );
  if (sessionCompare !== 0) {
    return sessionCompare;
  }

  const sequenceCompare = left.sequence - right.sequence;
  if (sequenceCompare !== 0) {
    return sequenceCompare;
  }

  return String(left.timestamp).localeCompare(String(right.timestamp));
}

function clampInteger(
  value: number | undefined,
  fallback: number,
  min: number,
  max: number
): number {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    return fallback;
  }

  return Math.max(min, Math.min(max, Math.floor(value)));
}
