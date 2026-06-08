import {
  AppError,
  type NodeMatchSummary,
  type NodeSummary,
  type ReadView,
  type SceneMutationResult,
  type TargetSelector,
  type Vector3Like,
} from "@cocos-mcp/shared";

export function mutationText(result: SceneMutationResult): string {
  if (result.preview) {
    return `Preview ready at revision ${result.currentRevision}, next revision ${result.nextRevision}.`;
  }

  return `Applied mutation at revision ${result.appliedRevision}.`;
}

export function parseTargetSelector(
  value: unknown,
  fieldName = "target"
): TargetSelector {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new AppError(
      "INVALID_ARGUMENT",
      `${fieldName} must be an object with uuid, path, or name`
    );
  }

  const record = value as Record<string, unknown>;
  const selector: TargetSelector = {
    uuid: typeof record.uuid === "string" ? record.uuid : undefined,
    path: typeof record.path === "string" ? record.path : undefined,
    name: typeof record.name === "string" ? record.name : undefined,
  };

  if (!selector.uuid && !selector.path && !selector.name) {
    throw new AppError(
      "INVALID_ARGUMENT",
      `${fieldName} must include at least one of uuid, path, or name`
    );
  }

  return selector;
}

export function parseReadView(value: unknown): ReadView {
  return value === "detail" || value === "standard" ? value : "brief";
}

export function parseVector3(value: unknown, property: string): Vector3Like {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new AppError(
      "INVALID_ARGUMENT",
      `props.${property} must be an object with x, y, z`
    );
  }

  const candidate = value as Record<string, unknown>;
  if (
    typeof candidate.x !== "number" ||
    typeof candidate.y !== "number" ||
    typeof candidate.z !== "number"
  ) {
    throw new AppError(
      "INVALID_ARGUMENT",
      `props.${property}.x, y, z must be numbers`
    );
  }

  return {
    x: candidate.x,
    y: candidate.y,
    z: candidate.z,
  };
}

export function flattenNodes(nodes: NodeSummary[]): NodeSummary[] {
  const flattened: NodeSummary[] = [];
  const queue = [...nodes];

  while (queue.length > 0) {
    const node = queue.shift()!;
    flattened.push(node);
    queue.push(...node.children);
  }

  return flattened;
}

export function toNodeMatch(node: NodeSummary): NodeMatchSummary {
  return {
    uuid: node.uuid,
    name: node.name,
    path: node.path,
    type: node.type,
    childCount: node.childCount ?? node.children.length,
    active: node.active,
  };
}

export function filterNodeView(
  node: NodeSummary,
  options: {
    view: ReadView;
    includeComponents: boolean;
    depth?: number;
  }
): NodeSummary {
  if (options.view === "brief") {
    const depth =
      typeof options.depth === "number" ? Math.max(0, options.depth) : 0;
    return cloneNodeBrief(node, depth);
  }

  const depth =
    typeof options.depth === "number"
      ? Math.max(0, options.depth)
      : options.view === "detail"
        ? Number.POSITIVE_INFINITY
        : 0;

  return cloneNode(node, depth, options.includeComponents);
}

function cloneNodeBrief(node: NodeSummary, depth: number): NodeSummary {
  return {
    uuid: node.uuid,
    name: node.name,
    path: node.path,
    type: node.type ?? "cc.Node",
    childCount: node.childCount ?? node.children.length,
    children:
      depth > 0
        ? node.children.map((child) => cloneNodeBrief(child, depth - 1))
        : [],
  };
}

function cloneNode(
  node: NodeSummary,
  depth: number,
  includeComponents: boolean
): NodeSummary {
  return {
    uuid: node.uuid,
    name: node.name,
    path: node.path,
    active: node.active,
    position: node.position,
    rotation: node.rotation,
    scale: node.scale,
    components: includeComponents ? node.components : undefined,
    children:
      depth > 0
        ? node.children.map((child) =>
            cloneNode(child, depth - 1, includeComponents)
          )
        : [],
  };
}

export function normalizeComponentType(componentType: string): string {
  const trimmed = componentType.trim();
  if (!trimmed) {
    return trimmed;
  }

  const parts = trimmed.split(".").filter(Boolean);
  return parts.at(-1) ?? trimmed;
}
