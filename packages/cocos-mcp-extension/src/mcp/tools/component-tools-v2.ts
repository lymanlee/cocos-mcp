import { AppError, type SceneMutationResult, type ToolDefinition } from "@cocos-mcp/shared";
import type { SceneFacade } from "../../services/scene-facade";
import {
  mutationText,
  parseTargetSelector,
} from "./v2-shared";
import { resolveSelectorForSceneFacade } from "./target-resolution";

export function createComponentToolsV2(
  sceneFacade: SceneFacade
): ToolDefinition[] {
  return [
    {
      name: "component_add",
      title: "Component Add",
      description:
        "Add a built-in Cocos component to a node. Defaults to preview mode and requires revision for apply.",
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
          preview: { type: "boolean" },
          expectedRevision: { type: "number" },
          idempotencyKey: { type: "string" },
        },
        required: ["target", "componentType"],
        additionalProperties: false,
      },
      handler: async (args: Record<string, unknown>) => {
        const target = parseTargetSelector(args.target);
        const targetIdentifier = await resolveSelectorForSceneFacade(
          sceneFacade,
          target
        );
        const result = await sceneFacade.addComponent({
          nodeUuid: targetIdentifier.uuid,
          nodePath: targetIdentifier.path,
          componentType:
            typeof args.componentType === "string" ? args.componentType : "",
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

        return {
          content: [
            {
              type: "text",
              text: mutationText(result),
            },
          ],
          structuredContent: result,
        };
      },
    },
    {
      name: "component_update",
      title: "Component Update",
      description:
        "Apply multiple component property changes in one call. The current runtime batches verified single-property writes.",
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
          props: {
            type: "object",
            additionalProperties: true,
          },
          preview: { type: "boolean" },
          expectedRevision: { type: "number" },
          idempotencyKey: { type: "string" },
        },
        required: ["target", "componentType", "props"],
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
        const props = parseProps(args.props);
        const preview = typeof args.preview === "boolean" ? args.preview : true;
        const idempotencyKey =
          typeof args.idempotencyKey === "string"
            ? args.idempotencyKey
            : undefined;

        const results: SceneMutationResult[] = [];
        let expectedRevision =
          typeof args.expectedRevision === "number"
            ? args.expectedRevision
            : undefined;

        for (const [property, value] of Object.entries(props)) {
          const result = await sceneFacade.setComponentProperty({
            nodeUuid: targetIdentifier.uuid,
            nodePath: targetIdentifier.path,
            componentType,
            property,
            value,
            preview,
            expectedRevision,
            idempotencyKey,
          });
          results.push(result);
          if (!preview) {
            expectedRevision = result.nextRevision;
          }
        }

        const combined = combineMutationResults(results);
        return {
          content: [
            {
              type: "text",
              text: mutationText(combined),
            },
          ],
          structuredContent: combined,
        };
      },
    },
    {
      name: "component_remove",
      title: "Component Remove",
      description:
        "Remove a component from a node. Preview-only in the current runtime skeleton.",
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
          preview: { type: "boolean" },
          expectedRevision: { type: "number" },
          idempotencyKey: { type: "string" },
        },
        required: ["target", "componentType"],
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
        const result = await sceneFacade.removeComponent({
          nodeUuid: targetIdentifier.uuid,
          nodePath: targetIdentifier.path,
          componentType,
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

        return {
          content: [
            {
              type: "text",
              text: mutationText(result),
            },
          ],
          structuredContent: result,
        };
      },
    },
  ];
}

function parseProps(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new AppError(
      "INVALID_ARGUMENT",
      "props must be an object for component_update"
    );
  }

  const props = Object.entries(value as Record<string, unknown>).filter(
    ([key]) => key.trim().length > 0
  );
  if (props.length === 0) {
    throw new AppError(
      "INVALID_ARGUMENT",
      "component_update requires at least one property in props"
    );
  }

  return Object.fromEntries(props);
}

function combineMutationResults(results: SceneMutationResult[]): SceneMutationResult {
  if (results.length === 0) {
    throw new AppError(
      "INTERNAL_ERROR",
      "combineMutationResults requires at least one result"
    );
  }

  return {
    ok: true,
    preview: results.every((result) => result.preview),
    currentRevision: results[0].currentRevision,
    nextRevision: results[results.length - 1].nextRevision,
    appliedRevision: results[results.length - 1].appliedRevision,
    changeSummary: results.flatMap((result) => result.changeSummary),
    warnings: [
      ...results.flatMap((result) => result.warnings),
      ...(results.length > 1 && !results.every((result) => result.preview)
        ? [
            "component_update currently applies multi-property writes as sequential verified mutations.",
          ]
        : []),
    ],
    node: results[results.length - 1].node,
  };
}
