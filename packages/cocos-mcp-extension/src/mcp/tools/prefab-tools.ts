import {
  AppError,
  type PrefabCreateResult,
  type PrefabInstantiateResult,
  type ToolDefinition,
} from "@cocos-mcp/shared";
import type { AssetFacade } from "../../services/asset-facade";
import type { SceneFacade } from "../../services/scene-facade";
import { resolveSelectorForSceneFacade } from "./target-resolution";
import { flattenNodes, parseTargetSelector, parseVector3 } from "./v2-shared";

export function createPrefabTools(
  assetFacade: AssetFacade,
  sceneFacade: SceneFacade
): ToolDefinition[] {
  return [
    {
      name: "prefab_create",
      title: "Prefab Create",
      description:
        "Create a prefab asset from an existing scene node and return the created prefab summary.",
      feature: "project.write",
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
          prefabUrl: { type: "string" },
          prefabPath: { type: "string" },
          prefabName: { type: "string" },
          overwrite: { type: "boolean" },
          openAfterCreate: { type: "boolean" },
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
        const prefabUrl =
          typeof args.prefabUrl === "string" ? args.prefabUrl : undefined;
        const prefabPath =
          typeof args.prefabPath === "string" ? args.prefabPath : undefined;
        const prefabName =
          typeof args.prefabName === "string" ? args.prefabName : undefined;

        if (!prefabUrl?.trim() && !prefabPath?.trim() && !prefabName?.trim()) {
          throw new AppError(
            "INVALID_ARGUMENT",
            "prefabUrl or prefabPath/prefabName is required"
          );
        }

        const generated = await sceneFacade.createPrefabAsset({
          nodeUuid: targetIdentifier.uuid,
          nodePath: targetIdentifier.path,
          prefabName:
            prefabName?.trim() ||
            targetIdentifier.path?.split("/").filter(Boolean).at(-1) ||
            "NewPrefab",
        });

        const result = await assetFacade.createPrefab({
          prefabUrl,
          prefabPath,
          prefabName,
          prefabJson: generated.prefabJson,
          sourceNode: generated.sourceNode,
          overwrite:
            typeof args.overwrite === "boolean" ? args.overwrite : undefined,
          openAfterCreate:
            typeof args.openAfterCreate === "boolean"
              ? args.openAfterCreate
              : undefined,
        });

        const structuredContent: PrefabCreateResult = {
          ...result,
          warnings: generated.warnings,
          droppedReferences: generated.droppedReferences,
        };
        return {
          content: [
            {
              type: "text",
              text: generated.warnings.length
                ? `Created prefab ${result.prefab.url} from ${result.sourceNode.path} with ${generated.warnings.length} warning(s).`
                : `Created prefab ${result.prefab.url} from ${result.sourceNode.path}.`,
            },
          ],
          structuredContent,
        };
      },
    },
    {
      name: "prefab_instantiate",
      title: "Prefab Instantiate",
      description:
        "Instantiate one prefab asset into the current scene under a parent node and optionally set name and local position.",
      feature: "scene.write",
      inputSchema: {
        type: "object",
        properties: {
          prefabUrl: { type: "string" },
          prefabUuid: { type: "string" },
          parent: {
            type: "object",
            properties: {
              uuid: { type: "string" },
              path: { type: "string" },
              name: { type: "string" },
            },
            additionalProperties: false,
          },
          name: { type: "string" },
          position: { type: "object" },
          preview: { type: "boolean" },
          expectedRevision: { type: "number" },
          idempotencyKey: { type: "string" },
        },
        additionalProperties: false,
      },
      handler: async (args: Record<string, unknown>) => {
        const prefabUrl =
          typeof args.prefabUrl === "string" ? args.prefabUrl : undefined;
        const prefabUuid =
          typeof args.prefabUuid === "string" ? args.prefabUuid : undefined;

        if (!prefabUrl?.trim() && !prefabUuid?.trim()) {
          throw new AppError(
            "INVALID_ARGUMENT",
            "prefabUrl or prefabUuid is required"
          );
        }

        const prefab = await assetFacade.resolveAsset({
          url: prefabUrl,
          uuid: prefabUuid,
        });
        if (!isPrefabAsset(prefab.type, prefab.url)) {
          throw new AppError(
            "INVALID_ARGUMENT",
            `${prefab.url} is not a prefab asset`
          );
        }

        const parentIdentifier = await resolvePrefabParent(sceneFacade, args.parent);
        const result = await sceneFacade.instantiatePrefab({
          prefabUuid: prefab.uuid,
          parentUuid: parentIdentifier.uuid,
          parentPath: parentIdentifier.path,
          name: typeof args.name === "string" ? args.name : undefined,
          position:
            args.position === undefined
              ? undefined
              : parseVector3(args.position, "position"),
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

        const structuredContent: PrefabInstantiateResult = {
          ...result,
          prefab,
        };
        return {
          content: [
            {
              type: "text",
              text: result.preview
                ? `Preview ready to instantiate ${prefab.url}.`
                : `Instantiated ${prefab.url} under ${result.node?.path ?? parentIdentifier.path ?? "scene"}.`,
            },
          ],
          structuredContent,
        };
      },
    },
  ];
}

function isPrefabAsset(type: string | undefined, url: string): boolean {
  return type === "cc.Prefab" || url.toLowerCase().endsWith(".prefab");
}

async function resolvePrefabParent(
  sceneFacade: SceneFacade,
  rawParent: unknown
): Promise<{ uuid?: string; path?: string }> {
  if (rawParent !== undefined) {
    const parent = parseTargetSelector(rawParent, "parent");
    return resolveSelectorForSceneFacade(sceneFacade, parent, "parent");
  }

  const hierarchy = await sceneFacade.getHierarchy();
  const flat = flattenNodes(hierarchy);
  const preferred = flat.find((node) => node.name === "Canvas");
  if (preferred?.uuid) {
    return {
      uuid: preferred.uuid,
      path: preferred.path,
    };
  }

  const firstRoot = hierarchy[0];
  if (firstRoot?.uuid) {
    return {
      uuid: firstRoot.uuid,
      path: firstRoot.path,
    };
  }

  throw new AppError(
    "NO_ACTIVE_SCENE",
    "No active scene root is available for prefab_instantiate"
  );
}
