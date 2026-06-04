import {
  AppError,
  type ComponentSummary,
  type NodeSummary,
  type SceneMutationResult,
  type Vector3Like,
} from "@cocos-mcp/shared";

type LooseComponent = {
  uuid?: string;
  name?: string;
  __classname__?: string;
  enabled?: boolean;
  node?: LooseNode;
  constructor?: {
    name?: string;
  };
  [key: string]: unknown;
};

type LooseNode = {
  uuid?: string;
  name?: string;
  active?: boolean;
  position?: Vector3Like;
  eulerAngles?: Vector3Like;
  scale?: Vector3Like;
  children?: LooseNode[];
  components?: LooseComponent[];
  parent?: LooseNode | null;
  addChild?: (child: LooseNode) => void;
  setPosition?: (x: number, y: number, z?: number) => void;
  setRotationFromEuler?: (x: number, y: number, z?: number) => void;
  setScale?: (x: number, y: number, z?: number) => void;
  addComponent?: (ctor: unknown) => LooseComponent;
};

let sceneRevision = 0;

function getSceneRoots(): LooseNode[] {
  const scene = (globalThis as any).cc?.director?.getScene?.();
  if (!scene) {
    throw new AppError("NO_ACTIVE_SCENE", "No active scene is loaded");
  }

  return Array.isArray(scene.children) ? scene.children : [];
}

function buildPath(node: LooseNode): string {
  const names: string[] = [];
  let cursor: LooseNode | null | undefined = node;

  while (cursor) {
    if (cursor.name) {
      names.unshift(cursor.name);
    }

    cursor = cursor.parent;
  }

  return names.join("/");
}

function matchesNodePath(node: LooseNode, path: string): boolean {
  const actualPath = buildPath(node);
  return actualPath === path || actualPath.endsWith(`/${path}`);
}

function toSummary(node: LooseNode): NodeSummary {
  const children = Array.isArray(node.children) ? node.children : [];
  return {
    uuid: node.uuid ?? "",
    name: node.name ?? "",
    path: buildPath(node),
    active: Boolean(node.active),
    position: readVectorLike(node.position),
    rotation: readVectorLike(node.eulerAngles),
    scale: readVectorLike(node.scale),
    components: listComponents(node),
    children: children.map(toSummary),
  };
}

function listComponents(node: LooseNode): ComponentSummary[] {
  const components = Array.isArray(node.components) ? node.components : [];
  return components.map((component) => ({
    type: component.constructor?.name ?? "UnknownComponent",
    enabled:
      typeof component.enabled === "boolean" ? component.enabled : undefined,
  }));
}

function readVectorLike(value: unknown): Vector3Like | undefined {
  if (!value || typeof value !== "object") {
    return undefined;
  }

  const candidate = value as Record<string, unknown>;
  if (
    typeof candidate.x !== "number" ||
    typeof candidate.y !== "number" ||
    typeof candidate.z !== "number"
  ) {
    return undefined;
  }

  return {
    x: candidate.x,
    y: candidate.y,
    z: candidate.z,
  };
}

function findNode(
  roots: LooseNode[],
  predicate: (node: LooseNode) => boolean
): LooseNode | null {
  const queue = [...roots];
  while (queue.length > 0) {
    const node = queue.shift()!;
    if (predicate(node)) {
      return node;
    }

    const children = Array.isArray(node.children) ? node.children : [];
    queue.push(...children);
  }

  return null;
}

function getSceneNodeRoot(): LooseNode {
  const scene = (globalThis as any).cc?.director?.getScene?.();
  if (!scene) {
    throw new AppError("NO_ACTIVE_SCENE", "No active scene is loaded");
  }

  return scene as LooseNode;
}

function resolveNode(payload: { uuid?: string; path?: string }): LooseNode {
  const roots = getSceneRoots();
  const node = findNode(roots, (current) => {
    if (payload.uuid && current.uuid === payload.uuid) {
      return true;
    }

    if (payload.path && matchesNodePath(current, payload.path)) {
      return true;
    }

    return false;
  });

  if (!node) {
    throw new AppError("NODE_NOT_FOUND", "Scene node was not found", payload);
  }

  return node;
}

function assertRevisionForApply(payload: {
  preview?: boolean;
  expectedRevision?: number;
}): void {
  const preview = payload.preview ?? true;
  if (preview) {
    return;
  }

  if (typeof payload.expectedRevision !== "number") {
    throw new AppError(
      "INVALID_ARGUMENT",
      "expectedRevision is required when preview is false"
    );
  }

  if (payload.expectedRevision !== sceneRevision) {
    throw new AppError(
      "REVISION_CONFLICT",
      `Expected revision ${payload.expectedRevision}, current revision is ${sceneRevision}`,
      {
        expectedRevision: payload.expectedRevision,
        currentRevision: sceneRevision,
      }
    );
  }
}

function createMutationResult(options: {
  preview: boolean;
  currentRevision: number;
  nextRevision: number;
  node?: LooseNode;
  changeSummary: string[];
  warnings?: string[];
}): SceneMutationResult {
  return {
    ok: true,
    preview: options.preview,
    currentRevision: options.currentRevision,
    nextRevision: options.nextRevision,
    appliedRevision: options.preview ? undefined : options.nextRevision,
    changeSummary: options.changeSummary,
    warnings: options.warnings ?? [],
    node: options.node ? toSummary(options.node) : undefined,
  };
}

function cloneNodeForPreview(node: LooseNode): LooseNode {
  return {
    ...node,
    position: node.position ? { ...node.position } : undefined,
    eulerAngles: node.eulerAngles ? { ...node.eulerAngles } : undefined,
    scale: node.scale ? { ...node.scale } : undefined,
    components: Array.isArray(node.components)
      ? node.components.map((component) => ({
          ...component,
          constructor: component.constructor
            ? { ...component.constructor }
            : undefined,
        }))
      : undefined,
  };
}

function normalizeComponentTypeName(componentType: string): string {
  const parts = componentType.split(".").filter(Boolean);
  return parts.at(-1) ?? componentType;
}

function matchesComponentType(
  component: LooseComponent,
  componentType: string
): boolean {
  const normalized = normalizeComponentTypeName(componentType);
  const candidates = [
    component.constructor?.name,
    component.name,
    component.__classname__,
  ].filter((value): value is string => typeof value === "string" && value.length > 0);

  return candidates.some((candidate) => {
    if (candidate === componentType || candidate === normalized) {
      return true;
    }

    return (
      candidate.endsWith(`.${normalized}`) ||
      candidate.endsWith(`/${normalized}`)
    );
  });
}

function resolveComponentClass(componentType: string): unknown {
  const ccNamespace = (globalThis as any).cc;
  if (!ccNamespace || typeof ccNamespace !== "object") {
    throw new AppError(
      "INTERNAL_ERROR",
      "cc namespace is unavailable for component resolution"
    );
  }

  const parts = componentType.split(".").filter(Boolean);
  let current: unknown = ccNamespace;

  if (parts[0] === "cc") {
    parts.shift();
  }

  for (const part of parts) {
    if (!current || typeof current !== "object" || !(part in current)) {
      throw new AppError(
        "INVALID_ARGUMENT",
        `Unsupported component type "${componentType}"`
      );
    }

    current = (current as Record<string, unknown>)[part];
  }

  if (typeof current !== "function") {
    throw new AppError(
      "INVALID_ARGUMENT",
      `Resolved component type "${componentType}" is not constructible`
    );
  }

  return current;
}

function resolveComponentOnNode(
  node: LooseNode,
  componentType: string
): LooseComponent {
  const components = Array.isArray(node.components) ? node.components : [];
  const matched = components.find((component) =>
    matchesComponentType(component, componentType)
  );

  if (!matched) {
    throw new AppError(
      "INVALID_ARGUMENT",
      `Component "${componentType}" was not found on node ${buildPath(node)}`
    );
  }

  return matched;
}

function getNodeComponentReference(payload: {
  nodeUuid?: string;
  nodePath?: string;
  componentType: string;
}): { uuid: string; type: string; enabled?: boolean } {
  if (!payload.componentType?.trim()) {
    throw new AppError("INVALID_ARGUMENT", "componentType is required");
  }

  const node = resolveNode({
    uuid: payload.nodeUuid,
    path: payload.nodePath,
  });
  const component = resolveComponentOnNode(node, payload.componentType);
  return {
    uuid: component.uuid ?? "",
    type: component.constructor?.name ?? normalizeComponentTypeName(payload.componentType),
    enabled:
      typeof component.enabled === "boolean" ? component.enabled : undefined,
  };
}

function parseVector3Value(
  value: unknown,
  property: "position" | "rotation" | "scale"
): Vector3Like {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new AppError(
      "INVALID_ARGUMENT",
      `value must be an object with x, y, z for property "${property}"`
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
      `value.x, value.y and value.z must be numbers for property "${property}"`
    );
  }

  return {
    x: candidate.x,
    y: candidate.y,
    z: candidate.z,
  };
}

function applyVector3Property(
  node: LooseNode,
  property: "position" | "rotation" | "scale",
  value: Vector3Like
): void {
  if (property === "position") {
    if (typeof node.setPosition === "function") {
      node.setPosition(value.x, value.y, value.z);
      return;
    }

    node.position = { ...value };
    return;
  }

  if (property === "rotation") {
    if (typeof node.setRotationFromEuler === "function") {
      node.setRotationFromEuler(value.x, value.y, value.z);
      return;
    }

    node.eulerAngles = { ...value };
    return;
  }

  if (typeof node.setScale === "function") {
    node.setScale(value.x, value.y, value.z);
    return;
  }

  node.scale = { ...value };
}

export function load() {}

export function unload() {}

function getSceneRevision(): number {
  return sceneRevision;
}

function advanceSceneRevision(): number {
  sceneRevision += 1;
  return sceneRevision;
}

function getSceneHierarchy(): NodeSummary[] {
  return getSceneRoots().map(toSummary);
}

function getSceneNode(payload: {
  uuid?: string;
  path?: string;
}): NodeSummary {
  return toSummary(resolveNode(payload));
}

function listNodeComponents(payload: {
  nodeUuid?: string;
  nodePath?: string;
}): ComponentSummary[] {
  const node = resolveNode({
    uuid: payload.nodeUuid,
    path: payload.nodePath,
  });

  return listComponents(node);
}

function createSceneNode(payload: {
  parentUuid?: string;
  parentPath?: string;
  name: string;
  preview?: boolean;
  expectedRevision?: number;
  idempotencyKey?: string;
}): SceneMutationResult {
  if (!payload.parentUuid && !payload.parentPath) {
    throw new AppError(
      "INVALID_ARGUMENT",
      "parentUuid or parentPath is required"
    );
  }

  if (!payload.name?.trim()) {
    throw new AppError("INVALID_ARGUMENT", "name is required");
  }

  const parent = resolveNode({
    uuid: payload.parentUuid,
    path: payload.parentPath,
  });
  const preview = payload.preview ?? true;
  const currentRevision = sceneRevision;
  const nextRevision = currentRevision + 1;
  const previewNode: LooseNode = {
    uuid: preview ? "__preview__" : undefined,
    name: payload.name.trim(),
    active: true,
    children: [],
    parent,
  };

  assertRevisionForApply(payload);

  if (preview) {
    return createMutationResult({
      preview: true,
      currentRevision,
      nextRevision,
      node: previewNode,
      changeSummary: [`Create child node "${payload.name.trim()}" under ${buildPath(parent)}`],
    });
  }

  const NodeCtor = (globalThis as any).cc?.Node;
  if (typeof NodeCtor !== "function") {
    throw new AppError(
      "INTERNAL_ERROR",
      "cc.Node constructor is unavailable"
    );
  }

  const node = new NodeCtor(payload.name.trim()) as LooseNode;
  if (typeof parent.addChild === "function") {
    parent.addChild(node);
  } else {
    const children = Array.isArray(parent.children) ? parent.children : [];
    children.push(node);
    parent.children = children;
    node.parent = parent;
  }

  sceneRevision = nextRevision;

  return createMutationResult({
    preview: false,
    currentRevision,
    nextRevision,
    node,
    changeSummary: [`Created child node "${payload.name.trim()}" under ${buildPath(parent)}`],
  });
}

function setSceneNodeProperty(payload: {
  nodeUuid?: string;
  nodePath?: string;
  property: "name" | "active" | "position" | "rotation" | "scale";
  value: unknown;
  preview?: boolean;
  expectedRevision?: number;
  idempotencyKey?: string;
}): SceneMutationResult {
  const node = resolveNode({
    uuid: payload.nodeUuid,
    path: payload.nodePath,
  });
  const preview = payload.preview ?? true;
  const currentRevision = sceneRevision;
  const nextRevision = currentRevision + 1;

  assertRevisionForApply(payload);

  if (payload.property === "name") {
    if (typeof payload.value !== "string" || !payload.value.trim()) {
      throw new AppError(
        "INVALID_ARGUMENT",
        "value must be a non-empty string for property 'name'"
      );
    }

    if (preview) {
      const previewNode = cloneNodeForPreview(node);
      previewNode.name = payload.value.trim();

      return createMutationResult({
        preview: true,
        currentRevision,
        nextRevision,
        node: previewNode,
        changeSummary: [`Rename node ${buildPath(node)} to "${payload.value.trim()}"`],
      });
    }

    node.name = payload.value.trim();
  } else if (payload.property === "active") {
    if (typeof payload.value !== "boolean") {
      throw new AppError(
        "INVALID_ARGUMENT",
        "value must be boolean for property 'active'"
      );
    }

    if (preview) {
      const previewNode = cloneNodeForPreview(node);
      previewNode.active = payload.value;

      return createMutationResult({
        preview: true,
        currentRevision,
        nextRevision,
        node: previewNode,
        changeSummary: [`Set node ${buildPath(node)} active=${String(payload.value)}`],
      });
    }

    node.active = payload.value;
  } else if (
    payload.property === "position" ||
    payload.property === "rotation" ||
    payload.property === "scale"
  ) {
    const vector = parseVector3Value(payload.value, payload.property);

    if (preview) {
      const previewNode = cloneNodeForPreview(node);
      applyVector3Property(previewNode, payload.property, vector);

      return createMutationResult({
        preview: true,
        currentRevision,
        nextRevision,
        node: previewNode,
        changeSummary: [
          `Set node ${buildPath(node)} ${payload.property}=(${vector.x}, ${vector.y}, ${vector.z})`,
        ],
      });
    }

    applyVector3Property(node, payload.property, vector);
  } else {
    throw new AppError(
      "INVALID_ARGUMENT",
      `Unsupported property "${payload.property}"`
    );
  }

  sceneRevision = nextRevision;

  return createMutationResult({
    preview: false,
    currentRevision,
    nextRevision,
    node,
    changeSummary: [`Updated ${payload.property} on ${buildPath(node)}`],
  });
}

function addNodeComponent(payload: {
  nodeUuid?: string;
  nodePath?: string;
  componentType: string;
  preview?: boolean;
  expectedRevision?: number;
  idempotencyKey?: string;
}): SceneMutationResult {
  if (!payload.componentType?.trim()) {
    throw new AppError("INVALID_ARGUMENT", "componentType is required");
  }

  const node = resolveNode({
    uuid: payload.nodeUuid,
    path: payload.nodePath,
  });
  const preview = payload.preview ?? true;
  const currentRevision = sceneRevision;
  const nextRevision = currentRevision + 1;

  assertRevisionForApply(payload);
  resolveComponentClass(payload.componentType);

  if (preview) {
    const previewNode = cloneNodeForPreview(node);
    const previewComponents = Array.isArray(previewNode.components)
      ? [...previewNode.components]
      : [];
    previewComponents.push({
      enabled: true,
      constructor: {
        name: normalizeComponentTypeName(payload.componentType),
      },
    });
    previewNode.components = previewComponents;

    return createMutationResult({
      preview: true,
      currentRevision,
      nextRevision,
      node: previewNode,
      changeSummary: [
        `Add component "${payload.componentType}" to ${buildPath(node)}`,
      ],
    });
  }

  const ctor = resolveComponentClass(payload.componentType);
  if (typeof node.addComponent === "function") {
    node.addComponent(ctor);
  } else {
    const components = Array.isArray(node.components) ? node.components : [];
    components.push({
      enabled: true,
      node,
      constructor: {
        name: normalizeComponentTypeName(payload.componentType),
      },
    });
    node.components = components;
  }

  sceneRevision = nextRevision;

  return createMutationResult({
    preview: false,
    currentRevision,
    nextRevision,
    node,
    changeSummary: [`Added component "${payload.componentType}" to ${buildPath(node)}`],
  });
}

function setNodeComponentProperty(payload: {
  nodeUuid?: string;
  nodePath?: string;
  componentType: string;
  property: string;
  value: unknown;
  preview?: boolean;
  expectedRevision?: number;
  idempotencyKey?: string;
}): SceneMutationResult {
  if (!payload.componentType?.trim() || !payload.property?.trim()) {
    throw new AppError(
      "INVALID_ARGUMENT",
      "componentType and property are required"
    );
  }

  const node = resolveNode({
    uuid: payload.nodeUuid,
    path: payload.nodePath,
  });
  const preview = payload.preview ?? true;
  const currentRevision = sceneRevision;
  const nextRevision = currentRevision + 1;

  assertRevisionForApply(payload);
  const component = resolveComponentOnNode(node, payload.componentType);

  if (preview) {
    const previewNode = cloneNodeForPreview(node);
    const previewComponent = resolveComponentOnNode(
      previewNode,
      payload.componentType
    );
    previewComponent[payload.property] = payload.value;

    return createMutationResult({
      preview: true,
      currentRevision,
      nextRevision,
      node: previewNode,
      changeSummary: [
        `Set component "${payload.componentType}" property "${payload.property}" on ${buildPath(node)}`,
      ],
    });
  }

  component[payload.property] = payload.value;
  sceneRevision = nextRevision;

  return createMutationResult({
    preview: false,
    currentRevision,
    nextRevision,
    node,
    changeSummary: [
      `Updated component "${payload.componentType}" property "${payload.property}" on ${buildPath(node)}`,
    ],
  });
}

export const methods = {
  getSceneRevision,
  advanceSceneRevision,
  getSceneHierarchy,
  getSceneNode,
  listNodeComponents,
  getNodeComponentReference,
  createSceneNode,
  setSceneNodeProperty,
  addNodeComponent,
  setNodeComponentProperty,
};
