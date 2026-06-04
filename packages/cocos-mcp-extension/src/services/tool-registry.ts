import {
  AppError,
  type JsonRpcRequest,
  type ToolContext,
  type ToolDefinition,
} from "@cocos-mcp/shared";
import type { EntitlementGate } from "../security/entitlement-gate";

export class ToolRegistry {
  private readonly tools = new Map<string, ToolDefinition>();

  constructor(private readonly gate: EntitlementGate) {}

  register(definition: ToolDefinition): void {
    this.tools.set(definition.name, definition);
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
    const tool = this.tools.get(toolName);

    if (!tool) {
      throw new AppError("INVALID_ARGUMENT", `Unknown tool "${toolName}"`);
    }

    await this.gate.assertFeature(tool.feature);

    const context: ToolContext = {
      requestId:
        request.id === undefined || request.id === null
          ? undefined
          : String(request.id),
    };

    return tool.handler(args, context);
  }
}
