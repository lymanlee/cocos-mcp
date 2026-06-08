import {
  AppError,
  type ScriptCreateResult,
  type ScriptAttachResult,
  type ToolDefinition,
} from "@cocos-mcp/shared";
import type { AssetFacade } from "../../services/asset-facade";
import type { SceneFacade } from "../../services/scene-facade";
import { resolveSelectorForSceneFacade } from "./target-resolution";
import { mutationText, parseTargetSelector } from "./v2-shared";

export function createScriptTools(
  assetFacade: AssetFacade,
  sceneFacade: SceneFacade
): ToolDefinition[] {
  return [
    {
      name: "script_find",
      title: "Script Find",
      description:
        "Find project TypeScript component scripts and return compact attach-ready candidates.",
      feature: "project.read",
      inputSchema: {
        type: "object",
        properties: {
          pattern: { type: "string" },
          exact: { type: "boolean" },
          maxResults: { type: "number" },
        },
        additionalProperties: false,
      },
      handler: async (args: Record<string, unknown>) => {
        const result = await assetFacade.findScripts({
          pattern: typeof args.pattern === "string" ? args.pattern : undefined,
          exact: typeof args.exact === "boolean" ? args.exact : undefined,
          maxResults:
            typeof args.maxResults === "number" ? args.maxResults : undefined,
        });

        return {
          content: [
            {
              type: "text",
              text: `Found ${result.matches.length} script match(es).`,
            },
          ],
          structuredContent: result,
        };
      },
    },
    {
      name: "script_create",
      title: "Script Create",
      description:
        "Create a project TypeScript component script under assets and return an attach-ready script summary.",
      feature: "project.write",
      inputSchema: {
        type: "object",
        properties: {
          scriptUrl: { type: "string" },
          scriptPath: { type: "string" },
          className: { type: "string" },
          overwrite: { type: "boolean" },
          openAfterCreate: { type: "boolean" },
        },
        additionalProperties: false,
      },
      handler: async (args: Record<string, unknown>) => {
        const result = await assetFacade.createScript({
          scriptUrl:
            typeof args.scriptUrl === "string" ? args.scriptUrl : undefined,
          scriptPath:
            typeof args.scriptPath === "string" ? args.scriptPath : undefined,
          className:
            typeof args.className === "string" ? args.className : undefined,
          overwrite:
            typeof args.overwrite === "boolean" ? args.overwrite : undefined,
          openAfterCreate:
            typeof args.openAfterCreate === "boolean"
              ? args.openAfterCreate
              : undefined,
          template: "component",
        });

        const structuredContent: ScriptCreateResult = result;
        return {
          content: [
            {
              type: "text",
              text: `Created script ${result.script.className} at ${result.script.url}.`,
            },
          ],
          structuredContent,
        };
      },
    },
    {
      name: "component_attach_script",
      title: "Component Attach Script",
      description:
        "Attach a project TypeScript component script to a node by script url or uuid.",
      feature: "component.write",
      inputSchema: {
        type: "object",
        properties: {
          target: {
            type: "object",
            properties: {
              uuid: { type: "string" },
              path: { type: "string" },
              name: { type: "string" },
            },
            additionalProperties: false,
          },
          scriptUrl: { type: "string" },
          scriptUuid: { type: "string" },
          preview: { type: "boolean" },
          expectedRevision: { type: "number" },
          idempotencyKey: { type: "string" },
        },
        required: ["target"],
        additionalProperties: false,
      },
      handler: async (args: Record<string, unknown>) => {
        const target = parseTargetSelector(args.target);
        const targetIdentifier = await resolveSelectorForSceneFacade(
          sceneFacade,
          target
        );
        const scriptUrl =
          typeof args.scriptUrl === "string" ? args.scriptUrl : undefined;
        const scriptUuid =
          typeof args.scriptUuid === "string" ? args.scriptUuid : undefined;
        if (!scriptUrl?.trim() && !scriptUuid?.trim()) {
          throw new AppError(
            "INVALID_ARGUMENT",
            "scriptUrl or scriptUuid is required"
          );
        }

        const script = await assetFacade.resolveScript({
          url: scriptUrl,
          uuid: scriptUuid,
        });
        const result = await sceneFacade.addComponent({
          nodeUuid: targetIdentifier.uuid,
          nodePath: targetIdentifier.path,
          componentType: script.className,
          preview: typeof args.preview === "boolean" ? args.preview : true,
          expectedRevision:
            typeof args.expectedRevision === "number"
              ? args.expectedRevision
              : undefined,
          idempotencyKey:
            typeof args.idempotencyKey === "string"
              ? args.idempotencyKey
              : undefined,
        });

        const structuredContent: ScriptAttachResult = {
          ...result,
          componentType: script.className,
          script,
        };

        return {
          content: [
            {
              type: "text",
              text: mutationText(result),
            },
          ],
          structuredContent,
        };
      },
    },
  ];
}
