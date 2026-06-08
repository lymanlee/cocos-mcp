import {
  AppError,
  type ComponentBindReferenceResult,
  type ToolDefinition,
} from "@cocos-mcp/shared";
import type { AssetFacade } from "../../services/asset-facade";
import type { SceneFacade } from "../../services/scene-facade";
import { resolveSelectorForSceneFacade } from "./target-resolution";
import { mutationText, parseTargetSelector } from "./v2-shared";

export function createReferenceTools(
  assetFacade: AssetFacade,
  sceneFacade: SceneFacade
): ToolDefinition[] {
  return [
    {
      name: "component_bind_reference",
      title: "Component Bind Reference",
      description:
        "Bind or clear a script/component reference field using a node, component, or asset target.",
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
          componentType: { type: "string" },
          field: { type: "string" },
          valueTarget: {
            type: "object",
            properties: {
              uuid: { type: "string" },
              path: { type: "string" },
              name: { type: "string" },
            },
            additionalProperties: false,
          },
          valueComponentType: { type: "string" },
          assetUrl: { type: "string" },
          assetUuid: { type: "string" },
          clear: { type: "boolean" },
          preview: { type: "boolean" },
          expectedRevision: { type: "number" },
          idempotencyKey: { type: "string" },
        },
        required: ["target", "componentType", "field"],
        additionalProperties: false,
      },
      handler: async (args: Record<string, unknown>) => {
        const target = parseTargetSelector(args.target);
        const targetIdentifier = await resolveSelectorForSceneFacade(
          sceneFacade,
          target
        );
        const componentType =
          typeof args.componentType === "string" ? args.componentType : "";
        const field = typeof args.field === "string" ? args.field : "";
        const clear = typeof args.clear === "boolean" ? args.clear : false;
        const preview = typeof args.preview === "boolean" ? args.preview : true;

        const resolved = clear
          ? {
              referenceKind: inferClearKind(args),
              uuid: "",
              type: inferExpectedType(args),
              path: undefined,
              url: undefined,
            }
          : await resolveReferenceBinding(args, assetFacade, sceneFacade);

        let result;
        if (preview) {
          result = await sceneFacade.setComponentProperty({
            nodeUuid: targetIdentifier.uuid,
            nodePath: targetIdentifier.path,
            componentType,
            property: field,
            value: {
              uuid: resolved.uuid,
            },
            preview: true,
            expectedRevision:
              typeof args.expectedRevision === "number"
                ? args.expectedRevision
                : undefined,
            idempotencyKey:
              typeof args.idempotencyKey === "string"
                ? args.idempotencyKey
                : undefined,
          });
        } else {
          result = await sceneFacade.bindComponentReference({
            nodeUuid: targetIdentifier.uuid,
            nodePath: targetIdentifier.path,
            componentType,
            property: field,
            referenceUuid: resolved.uuid,
            expectedType: resolved.type,
            clear,
            preview: false,
            expectedRevision:
              typeof args.expectedRevision === "number"
                ? args.expectedRevision
                : undefined,
            idempotencyKey:
              typeof args.idempotencyKey === "string"
                ? args.idempotencyKey
                : undefined,
          });
        }

        const structuredContent: ComponentBindReferenceResult = {
          ...result,
          componentType,
          field,
          referenceKind: resolved.referenceKind,
          resolvedValue: {
            uuid: resolved.uuid,
            type: resolved.type,
            path: resolved.path,
            url: resolved.url,
          },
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

async function resolveReferenceBinding(
  args: Record<string, unknown>,
  assetFacade: AssetFacade,
  sceneFacade: SceneFacade
): Promise<{
  referenceKind: "node" | "component" | "asset";
  uuid: string;
  type?: string;
  path?: string;
  url?: string;
}> {
  const valueComponentType =
    typeof args.valueComponentType === "string"
      ? args.valueComponentType.trim()
      : "";
  const assetUrl = typeof args.assetUrl === "string" ? args.assetUrl : undefined;
  const assetUuid =
    typeof args.assetUuid === "string" ? args.assetUuid : undefined;
  const hasAsset = !!assetUrl?.trim() || !!assetUuid?.trim();
  const hasValueTarget = !!args.valueTarget;

  if (hasAsset === hasValueTarget) {
    throw new AppError(
      "INVALID_ARGUMENT",
      "Provide exactly one reference source: valueTarget or assetUrl/assetUuid"
    );
  }

  if (hasAsset) {
    const asset = await assetFacade.resolveAsset({
      url: assetUrl,
      uuid: assetUuid,
    });
    return {
      referenceKind: "asset",
      uuid: asset.uuid,
      type: asset.type,
      url: asset.url,
      path: asset.path,
    };
  }

  const valueTarget = parseTargetSelector(args.valueTarget, "valueTarget");
  const valueIdentifier = await resolveSelectorForSceneFacade(
    sceneFacade,
    valueTarget,
    "valueTarget"
  );

  if (valueComponentType) {
    const componentDump = await sceneFacade.getRawComponentDump({
      nodeUuid: valueIdentifier.uuid,
      nodePath: valueIdentifier.path,
      componentType: valueComponentType,
    });
    const resolvedUuid = readNestedString(componentDump, ["value", "uuid", "value"]);
    if (!resolvedUuid) {
      throw new AppError(
        "INVALID_ARGUMENT",
        `Component "${valueComponentType}" uuid is unavailable for reference binding`
      );
    }

    return {
      referenceKind: "component",
      uuid: resolvedUuid,
      type: valueComponentType,
      path: valueIdentifier.path,
    };
  }

  const node = await sceneFacade.getNode(valueIdentifier);
  return {
    referenceKind: "node",
    uuid: node.uuid,
    type: "cc.Node",
    path: node.path,
  };
}

function inferClearKind(
  args: Record<string, unknown>
): "node" | "component" | "asset" {
  if (
    typeof args.assetUrl === "string" ||
    typeof args.assetUuid === "string"
  ) {
    return "asset";
  }

  if (typeof args.valueComponentType === "string" && args.valueComponentType.trim()) {
    return "component";
  }

  return "node";
}

function inferExpectedType(args: Record<string, unknown>): string | undefined {
  if (typeof args.valueComponentType === "string" && args.valueComponentType.trim()) {
    return args.valueComponentType.trim();
  }

  return undefined;
}

function readNestedString(
  root: unknown,
  path: string[]
): string | undefined {
  let cursor: unknown = root;
  for (const key of path) {
    if (!cursor || typeof cursor !== "object") {
      return undefined;
    }

    cursor = (cursor as Record<string, unknown>)[key];
  }

  return typeof cursor === "string" && cursor.trim() ? cursor : undefined;
}
