import {
  AppError,
  type JsonRpcRequest,
  type JsonRpcResponse,
  normalizeErrorDetails,
} from "@cocos-mcp/shared";
import type { ToolRegistry } from "../services/tool-registry";
import type { TelemetryService } from "../telemetry/telemetry-service";

export class EmbeddedMcpServer {
  constructor(
    private readonly registry: ToolRegistry,
    private readonly serverInfo: { name: string; version: string },
    private readonly telemetry?: TelemetryService
  ) {}

  async handle(request: JsonRpcRequest): Promise<JsonRpcResponse | null> {
    try {
      switch (request.method) {
        case "initialize":
          this.telemetry?.startSession(request);
          return this.success(request.id ?? null, {
            protocolVersion: "2025-11-25",
            capabilities: {
              tools: {
                listChanged: false,
              },
            },
            serverInfo: this.serverInfo,
          });
        case "notifications/initialized":
          return request.id === undefined
            ? null
            : this.success(request.id, {});
        case "tools/list":
          this.telemetry?.ensureSession(request, {
            hostName: "implicit-client",
          });
          return this.success(request.id ?? null, {
            tools: await this.registry.list(),
          });
        case "tools/call": {
          this.telemetry?.ensureSession(request, {
            hostName: "implicit-client",
          });
          const params = this.asRecord(request.params);
          const name = String(params.name ?? "");
          const args = this.asRecord(params.arguments);
          const result = await this.registry.invoke(name, args, request);
          return this.success(request.id ?? null, result);
        }
        default:
          throw new AppError(
            "INVALID_ARGUMENT",
            `Unsupported MCP method "${request.method}"`
          );
      }
    } catch (error) {
      return this.failure(request.id ?? null, error);
    }
  }

  private asRecord(value: unknown): Record<string, unknown> {
    if (!value || typeof value !== "object" || Array.isArray(value)) {
      return {};
    }

    return value as Record<string, unknown>;
  }

  private success(
    id: string | number | null,
    result: unknown
  ): JsonRpcResponse {
    return {
      jsonrpc: "2.0",
      id,
      result,
    };
  }

  private failure(
    id: string | number | null,
    error: unknown
  ): JsonRpcResponse {
    if (error instanceof AppError) {
      return {
        jsonrpc: "2.0",
        id,
        error: {
          code: -32001,
          message: error.message,
          data: {
            appCode: error.code,
            details: normalizeErrorDetails(
              error.code,
              error.message,
              error.details
            ),
          },
        },
      };
    }

    return {
      jsonrpc: "2.0",
      id,
      error: {
        code: -32603,
        message: error instanceof Error ? error.message : "Internal error",
      },
    };
  }
}
