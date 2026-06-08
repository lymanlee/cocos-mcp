import { ConsoleLogger } from "./core/logger";
import { EmbeddedMcpServer } from "./mcp/server";
import { createAssetTools } from "./mcp/tools/asset-tools";
import { createComponentToolsV2 } from "./mcp/tools/component-tools-v2";
import { createContextTools } from "./mcp/tools/context-tools";
import { createDebugTools } from "./mcp/tools/debug-tools";
import { createNodeTools } from "./mcp/tools/node-tools-v2";
import { createPrefabTools } from "./mcp/tools/prefab-tools";
import { createQueryTools } from "./mcp/tools/query-tools";
import { createReferenceTools } from "./mcp/tools/reference-tools";
import { createScriptTools } from "./mcp/tools/script-tools";
import { createSnapshotTools } from "./mcp/tools/snapshot-tools";
import { createUiTools } from "./mcp/tools/ui-tools";
import { createValidationTools } from "./mcp/tools/validation-tools";
import { EmbeddedHttpTransport } from "./mcp/transports/http-transport";
import { DevelopmentEntitlementGate } from "./security/entitlement-gate";
import { CocosAssetFacade } from "./services/asset-facade";
import { ProjectContextService } from "./services/project-context";
import { CocosSceneFacade } from "./services/scene-facade";
import { ToolRegistry } from "./services/tool-registry";
import { TelemetryService } from "./telemetry/telemetry-service";

const logger = new ConsoleLogger("cocos-mcp-extension");
const gate = new DevelopmentEntitlementGate();
const projectContext = new ProjectContextService();
const sceneFacade = new CocosSceneFacade();
const assetFacade = new CocosAssetFacade();
const telemetry = new TelemetryService(projectContext, logger);
const registry = new ToolRegistry(gate, {
  telemetry,
  getSceneRevision: () => sceneFacade.getRevision(),
});

const mcpServer = new EmbeddedMcpServer(
  registry,
  {
    name: "cocos-mcp-extension",
    version: "0.1.0",
  },
  telemetry
);

const transport = new EmbeddedHttpTransport(mcpServer, logger, {
  host: "127.0.0.1",
  port: 3000,
});

registry.registerMany(
  createContextTools(projectContext, sceneFacade, gate, () =>
    transport.getStatus()
  )
);
registry.registerMany(createAssetTools(assetFacade, sceneFacade));
registry.registerMany(createPrefabTools(assetFacade, sceneFacade));
registry.registerMany(createScriptTools(assetFacade, sceneFacade));
registry.registerMany(createReferenceTools(assetFacade, sceneFacade));
registry.registerMany(createQueryTools(sceneFacade));
registry.registerMany(createNodeTools(sceneFacade));
registry.registerMany(createComponentToolsV2(sceneFacade));
registry.registerMany(createUiTools(sceneFacade));
registry.registerMany(createSnapshotTools(sceneFacade));
registry.registerMany(createValidationTools(sceneFacade));
registry.registerMany(createDebugTools(telemetry, sceneFacade));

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
