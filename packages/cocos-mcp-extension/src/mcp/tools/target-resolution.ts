import { AppError, type NodeSummary, type TargetSelector } from "@cocos-mcp/shared";
import type { SceneFacade } from "../../services/scene-facade";
import { flattenNodes } from "./v2-shared";

export async function resolveSelectorForSceneFacade(
  sceneFacade: SceneFacade,
  selector: TargetSelector,
  fieldName = "target"
): Promise<{ uuid?: string; path?: string }> {
  if (selector.uuid || selector.path) {
    return {
      uuid: selector.uuid,
      path: selector.path,
    };
  }

  const hierarchy = await sceneFacade.getHierarchy();
  const name = selector.name?.trim().toLowerCase();
  const matches = flattenNodes(hierarchy).filter((node) =>
    typeof name === "string" ? node.name.toLowerCase() === name : false
  );

  if (matches.length === 0) {
    const candidates = findCandidateMatches(hierarchy, selector.name);
    throw new AppError("NODE_NOT_FOUND", "Scene node was not found", {
      reason:
        typeof selector.name === "string" && selector.name.trim()
          ? `${fieldName} name "${selector.name}" did not match any scene node`
          : `${fieldName} did not resolve to a scene node`,
      context: {
        fieldName,
        selector,
      },
      candidates,
      suggestion: candidates.length
        ? "Use one of the candidate paths or switch to uuid targeting."
        : "Use node_find first or provide a more specific path or uuid.",
    });
  }

  if (matches.length > 1) {
    throw new AppError(
      "INVALID_ARGUMENT",
      `${fieldName} name "${selector.name}" is ambiguous`,
      {
        reason: `${fieldName} name "${selector.name}" matched multiple scene nodes`,
        context: {
          fieldName,
          selector,
          matchCount: matches.length,
        },
        candidates: matches.map(toMatchDetail),
        suggestion: "Use path or uuid targeting instead of name.",
      }
    );
  }

  return {
    uuid: matches[0].uuid,
  };
}

function toMatchDetail(node: NodeSummary): { uuid: string; path: string } {
  return {
    uuid: node.uuid,
    path: node.path,
  };
}

function findCandidateMatches(
  hierarchy: NodeSummary[],
  targetName: string | undefined
): Array<{ uuid: string; path: string }> {
  const normalizedTarget = targetName?.trim().toLowerCase();
  if (!normalizedTarget) {
    return [];
  }

  return flattenNodes(hierarchy)
    .filter((node) => {
      const normalizedName = node.name.toLowerCase();
      return (
        normalizedName.includes(normalizedTarget) ||
        normalizedTarget.includes(normalizedName)
      );
    })
    .slice(0, 5)
    .map(toMatchDetail);
}
