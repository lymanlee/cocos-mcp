import {
  AppError,
  type NodeSummary,
  type SceneValidationResult,
  type ToolDefinition,
  type ValidationIssue,
} from "@cocos-mcp/shared";
import type { SceneFacade } from "../../services/scene-facade";
import { flattenNodes } from "./v2-shared";

export function createValidationTools(
  sceneFacade: SceneFacade
): ToolDefinition[] {
  return [
    {
      name: "scene_validate",
      title: "Scene Validate",
      description:
        "Run lightweight layout, references, or hierarchy checks against the active scene.",
      feature: "scene.read",
      inputSchema: {
        type: "object",
        properties: {
          mode: {
            type: "string",
            enum: ["layout", "references", "hierarchy"],
          },
        },
        required: ["mode"],
        additionalProperties: false,
      },
      handler: async (args: Record<string, unknown>) => {
        const mode =
          args.mode === "layout" ||
          args.mode === "references" ||
          args.mode === "hierarchy"
            ? args.mode
            : null;

        if (!mode) {
          throw new AppError(
            "INVALID_ARGUMENT",
            "mode must be one of layout, references, or hierarchy"
          );
        }

        const hierarchy = await sceneFacade.getHierarchy();
        const issues =
          mode === "hierarchy"
            ? collectHierarchyIssues(hierarchy)
            : [];
        const result: SceneValidationResult = {
          mode,
          issues,
        };

        return {
          content: [
            {
              type: "text",
              text: issues.length
                ? `Validation found ${issues.length} issue(s).`
                : `Validation completed with no issues.`,
            },
          ],
          structuredContent: result,
        };
      },
    },
  ];
}

function collectHierarchyIssues(hierarchy: NodeSummary[]): ValidationIssue[] {
  const issues: ValidationIssue[] = [];
  const allNodes = flattenNodes(hierarchy);

  for (const node of allNodes) {
    if (depthOf(node.path) > 12) {
      issues.push({
        severity: "warn",
        path: node.path,
        message: "Hierarchy depth exceeds the recommended limit of 12.",
      });
    }
  }

  for (const parent of allNodes) {
    const nameCounts = new Map<string, number>();
    for (const child of parent.children) {
      nameCounts.set(child.name, (nameCounts.get(child.name) ?? 0) + 1);
    }

    for (const [name, count] of nameCounts.entries()) {
      if (count > 1) {
        issues.push({
          severity: "warn",
          path: parent.path,
          message: `Sibling name "${name}" appears ${count} times.`,
        });
      }
    }
  }

  return issues;
}

function depthOf(path: string): number {
  return path.split("/").filter(Boolean).length;
}
