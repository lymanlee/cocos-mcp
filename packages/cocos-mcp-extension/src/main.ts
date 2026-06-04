import { ConsoleLogger } from "./core/logger";
import { EmbeddedMcpServer } from "./mcp/server";
import { createComponentTools } from "./mcp/tools/component-tools";
import { createEditorTools } from "./mcp/tools/editor-tools";
import { createSceneTools } from "./mcp/tools/scene-tools";
import { EmbeddedHttpTransport } from "./mcp/transports/http-transport";
import { DevelopmentEntitlementGate } from "./security/entitlement-gate";
import { ProjectContextService } from "./services/project-context";
import { CocosSceneFacade } from "./services/scene-facade";
import { ToolRegistry } from "./services/tool-registry";

const logger = new ConsoleLogger("cocos-mcp-extension");
const gate = new DevelopmentEntitlementGate();
const projectContext = new ProjectContextService();
const sceneFacade = new CocosSceneFacade();
const registry = new ToolRegistry(gate);

for (const tool of createEditorTools(projectContext, sceneFacade)) {
  registry.register(tool);
}

for (const tool of createSceneTools(sceneFacade)) {
  registry.register(tool);
}

for (const tool of createComponentTools(sceneFacade)) {
  registry.register(tool);
}

const mcpServer = new EmbeddedMcpServer(registry, {
  name: "cocos-mcp-extension",
  version: "0.1.0",
});

const transport = new EmbeddedHttpTransport(mcpServer, logger, {
  host: "127.0.0.1",
  port: 3000,
});

export function load() {
  transport.start().catch((error) => {
    logger.error("Failed to start embedded MCP server", error);
  });
}

export function unload() {
  transport.stop().catch((error) => {
    logger.error("Failed to stop embedded MCP server", error);
  });
}

export const methods = {
  async startServer() {
    await gate.assertFeature("server.start");
    await transport.start();
    return transport.getStatus();
  },
  async stopServer() {
    await transport.stop();
    return transport.getStatus();
  },
  async getServerStatus() {
    const snapshot = await gate.getSnapshot();
    const revision = await sceneFacade.getRevision();
    const dirty = await sceneFacade.isDirty();
    const tools = await registry.listToolNames();
    return {
      transport: transport.getStatus(),
      entitlement: snapshot,
      scene: {
        revision,
        dirty,
      },
      tools,
    };
  },
  async openStatusPanel() {
    if (Editor?.Panel?.open) {
      Editor.Panel.open("cocos-mcp-extension.status");
    }

    return true;
  },
};
