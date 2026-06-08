import {
  AppError,
  type JsonRpcRequest,
  type ToolContext,
  type ToolDefinition,
  type ToolResult,
} from "@cocos-mcp/shared";
import type { EntitlementGate } from "../security/entitlement-gate";
import type { TelemetryService } from "../telemetry/telemetry-service";

type IdempotencyRecord = {
  payloadKey: string;
  promise: Promise<ToolResult>;
  createdAt: number;
  completedAt?: number;
};

export class ToolRegistry {
  private readonly tools = new Map<string, ToolDefinition>();
  private readonly idempotencyRecords = new Map<string, IdempotencyRecord>();
  private static readonly IDEMPOTENCY_RETENTION_MS = 6 * 60 * 60 * 1000;
  private static readonly IDEMPOTENCY_MAX_ENTRIES = 200;

  constructor(
    private readonly gate: EntitlementGate,
    private readonly options: {
      telemetry?: TelemetryService;
      getSceneRevision?: () => Promise<number>;
    } = {}
  ) {}

  register(definition: ToolDefinition): void {
    this.tools.set(definition.name, definition);
  }

  registerMany(definitions: ToolDefinition[]): void {
    for (const definition of definitions) {
      this.register(definition);
    }
  }

  async list(): Promise<
    Array<
      Pick<ToolDefinition, "name" | "title" | "description" | "inputSchema">
    >
  > {
    const visible: Array<
      Pick<ToolDefinition, "name" | "title" | "description" | "inputSchema">
    > = [];

    for (const tool of this.tools.values()) {
      if (await this.gate.hasFeature(tool.feature)) {
        visible.push({
          name: tool.name,
          title: tool.title,
          description: tool.description,
          inputSchema: tool.inputSchema,
        });
      }
    }

    return visible;
  }

  async listToolNames(): Promise<string[]> {
    const visible = await this.list();
    return visible.map((tool) => tool.name);
  }

  async invoke(
    toolName: string,
    args: Record<string, unknown>,
    request: JsonRpcRequest
  ) {
    const startedAt = Date.now();
    const revisionBefore = await this.safeSceneRevision();

    const context: ToolContext = {
      requestId:
        request.id === undefined || request.id === null
          ? undefined
          : String(request.id),
    };

    try {
      const tool = this.tools.get(toolName);

      if (!tool) {
        throw new AppError("INVALID_ARGUMENT", `Unknown tool "${toolName}"`);
      }

      await this.gate.assertFeature(tool.feature);

      const result = await this.executeWithIdempotency(
        toolName,
        tool,
        args,
        context
      );
      this.options.telemetry?.recordToolCall({
        toolName,
        requestId: context.requestId,
        args,
        result,
        success: true,
        durationMs: Date.now() - startedAt,
        sceneRevisionBefore: revisionBefore,
        sceneRevisionAfter: await this.safeSceneRevision(),
      });
      return result;
    } catch (error) {
      this.options.telemetry?.recordToolCall({
        toolName,
        requestId: context.requestId,
        args,
        success: false,
        errorCode: error instanceof AppError ? error.code : "INTERNAL_ERROR",
        durationMs: Date.now() - startedAt,
        sceneRevisionBefore: revisionBefore,
        sceneRevisionAfter: await this.safeSceneRevision(),
      });
      throw error;
    }
  }

  private async executeWithIdempotency(
    toolName: string,
    tool: ToolDefinition,
    args: Record<string, unknown>,
    context: ToolContext
  ): Promise<ToolResult> {
    const keyInfo = this.getIdempotencyKeyInfo(toolName, tool, args);
    if (!keyInfo) {
      return tool.handler(args, context);
    }

    this.pruneIdempotencyRecords();

    const existing = this.idempotencyRecords.get(keyInfo.cacheKey);
    if (existing) {
      if (existing.payloadKey !== keyInfo.payloadKey) {
        throw new AppError(
          "IDEMPOTENCY_CONFLICT",
          `idempotencyKey "${keyInfo.idempotencyKey}" was already used for a different ${toolName} apply payload`,
          {
            reason:
              "The same idempotencyKey was reused with a different apply payload.",
            context: {
              toolName,
              idempotencyKey: keyInfo.idempotencyKey,
            },
            suggestion:
              "Retry with the original payload, or generate a new idempotencyKey for a new apply request.",
          }
        );
      }

      return existing.promise;
    }

    const promise = tool.handler(args, context);
    const createdAt = Date.now();
    this.idempotencyRecords.set(keyInfo.cacheKey, {
      payloadKey: keyInfo.payloadKey,
      promise,
      createdAt,
    });

    try {
      const result = await promise;
      const completedAt = Date.now();
      this.idempotencyRecords.set(keyInfo.cacheKey, {
        payloadKey: keyInfo.payloadKey,
        promise: Promise.resolve(result),
        createdAt,
        completedAt,
      });
      return result;
    } catch (error) {
      this.idempotencyRecords.delete(keyInfo.cacheKey);
      throw error;
    }
  }

  private getIdempotencyKeyInfo(
    toolName: string,
    tool: ToolDefinition,
    args: Record<string, unknown>
  ):
    | {
        cacheKey: string;
        idempotencyKey: string;
        payloadKey: string;
      }
    | undefined {
    if (tool.feature !== "scene.write" || args.preview !== false) {
      return undefined;
    }

    if (typeof args.idempotencyKey !== "string" || !args.idempotencyKey.trim()) {
      return undefined;
    }

    const idempotencyKey = args.idempotencyKey.trim();
    const payloadKey = stableStringify(
      stripIdempotencyEnvelope(args, new Set(["preview", "expectedRevision", "idempotencyKey"]))
    );

    return {
      cacheKey: `${toolName}:${idempotencyKey}`,
      idempotencyKey,
      payloadKey,
    };
  }

  private pruneIdempotencyRecords(): void {
    const now = Date.now();
    for (const [cacheKey, record] of this.idempotencyRecords.entries()) {
      const age = now - (record.completedAt ?? record.createdAt);
      if (age > ToolRegistry.IDEMPOTENCY_RETENTION_MS) {
        this.idempotencyRecords.delete(cacheKey);
      }
    }

    if (this.idempotencyRecords.size <= ToolRegistry.IDEMPOTENCY_MAX_ENTRIES) {
      return;
    }

    const orderedEntries = Array.from(this.idempotencyRecords.entries()).sort(
      (left, right) =>
        (left[1].completedAt ?? left[1].createdAt) -
        (right[1].completedAt ?? right[1].createdAt)
    );
    for (const [cacheKey] of orderedEntries.slice(
      0,
      this.idempotencyRecords.size - ToolRegistry.IDEMPOTENCY_MAX_ENTRIES
    )) {
      this.idempotencyRecords.delete(cacheKey);
    }
  }

  private async safeSceneRevision(): Promise<number | undefined> {
    if (!this.options.getSceneRevision) {
      return undefined;
    }

    try {
      return await this.options.getSceneRevision();
    } catch {
      return undefined;
    }
  }
}

function stripIdempotencyEnvelope(
  value: unknown,
  keysToRemove: Set<string>
): unknown {
  if (Array.isArray(value)) {
    return value.map((item) => stripIdempotencyEnvelope(item, keysToRemove));
  }

  if (!value || typeof value !== "object") {
    return value;
  }

  const entries = Object.entries(value as Record<string, unknown>)
    .filter(([key]) => !keysToRemove.has(key))
    .map(([key, item]) => [key, stripIdempotencyEnvelope(item, keysToRemove)])
    .filter(([, item]) => item !== undefined);
  return Object.fromEntries(entries);
}

function stableStringify(value: unknown): string {
  if (value === undefined) {
    return "null";
  }

  if (value === null || typeof value !== "object") {
    return JSON.stringify(value);
  }

  if (Array.isArray(value)) {
    return `[${value.map((item) => stableStringify(item)).join(",")}]`;
  }

  const entries = Object.entries(value as Record<string, unknown>).sort(
    ([left], [right]) => left.localeCompare(right)
  );
  return `{${entries
    .map(([key, item]) => `${JSON.stringify(key)}:${stableStringify(item)}`)
    .join(",")}}`;
}
