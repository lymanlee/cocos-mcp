import {
  AppError,
  type ComponentEventBinding,
  type ComponentEventListResult,
  type ComponentEventMutationResult,
  type ComponentSummary,
  type NodeSummary,
  type PrefabInstantiateResult,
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

type LooseEventHandler = {
  target?: LooseNode | null;
  component?: string;
  handler?: string;
  customEventData?: string;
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
  removeFromParent?: () => void;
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
    type: "cc.Node",
    childCount: children.length,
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

function parsePropertyPath(property: string): string[] {
  return property
    .split(".")
    .map((entry) => entry.trim())
    .filter(Boolean);
}

function setNestedPropertyValue(
  target: Record<string, unknown>,
  property: string,
  value: unknown
): void {
  const segments = parsePropertyPath(property);
  if (segments.length === 0) {
    throw new AppError(
      "INVALID_ARGUMENT",
      "component property path must not be empty"
    );
  }

  let cursor: unknown = target;
  for (const segment of segments.slice(0, -1)) {
    if (Array.isArray(cursor)) {
      const index = Number(segment);
      if (!Number.isInteger(index) || index < 0 || index >= cursor.length) {
        throw new AppError(
          "INVALID_ARGUMENT",
          `Invalid array index "${segment}" in property path "${property}"`
        );
      }
      cursor = cursor[index];
      continue;
    }

    if (!cursor || typeof cursor !== "object") {
      throw new AppError(
        "INVALID_ARGUMENT",
        `Cannot resolve nested property path "${property}"`
      );
    }

    cursor = (cursor as Record<string, unknown>)[segment];
  }

  const lastSegment = segments[segments.length - 1]!;
  if (Array.isArray(cursor)) {
    const index = Number(lastSegment);
    if (!Number.isInteger(index) || index < 0) {
      throw new AppError(
        "INVALID_ARGUMENT",
        `Invalid array index "${lastSegment}" in property path "${property}"`
      );
    }
    cursor[index] = value;
    return;
  }

  if (!cursor || typeof cursor !== "object") {
    throw new AppError(
      "INVALID_ARGUMENT",
      `Cannot assign nested property path "${property}"`
    );
  }

  (cursor as Record<string, unknown>)[lastSegment] = value;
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
          constructor: component.constructor?.name
            ? { name: component.constructor.name }
            : undefined,
        }))
      : undefined,
  };
}

function detachNode(node: LooseNode): void {
  const parent = node.parent;
  if (!parent) {
    return;
  }

  if (typeof node.removeFromParent === "function") {
    node.removeFromParent();
    return;
  }

  const siblings = Array.isArray(parent.children) ? parent.children : [];
  const index = siblings.indexOf(node);
  if (index >= 0) {
    siblings.splice(index, 1);
  }
  node.parent = null;
}

function attachNode(
  parent: LooseNode,
  node: LooseNode,
  siblingIndex?: number
): void {
  const siblings = Array.isArray(parent.children) ? parent.children : [];

  if (typeof parent.addChild === "function" && siblingIndex === undefined) {
    parent.addChild(node);
    return;
  }

  node.parent = parent;
  const insertIndex =
    typeof siblingIndex === "number"
      ? Math.max(0, Math.min(siblingIndex, siblings.length))
      : siblings.length;
  siblings.splice(insertIndex, 0, node);
  parent.children = siblings;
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

function ensureComponentTypeSupportedForPreview(componentType: string): void {
  try {
    resolveComponentClass(componentType);
    return;
  } catch (error) {
    if (
      error instanceof AppError &&
      error.code === "INVALID_ARGUMENT" &&
      resolveCustomComponentClassName(componentType)
    ) {
      return;
    }

    throw error;
  }
}

function resolveCustomComponentClassName(componentType: string): string | null {
  const normalized = normalizeComponentTypeName(componentType).trim();
  if (!normalized) {
    return null;
  }

  const roots = getSceneRoots();
  const queue = [...roots];
  while (queue.length > 0) {
    const node = queue.shift()!;
    const components = Array.isArray(node.components) ? node.components : [];
    for (const component of components) {
      if (matchesComponentType(component, normalized)) {
        return component.constructor?.name ?? normalized;
      }
    }

    const children = Array.isArray(node.children) ? node.children : [];
    queue.push(...children);
  }

  return /^[A-Za-z_][A-Za-z0-9_]*$/.test(normalized) ? normalized : null;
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

function resolveNodeComponentReference(payload: {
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

function resolveSupportedEventSlot(
  componentType?: string,
  eventName?: string
): {
  componentType: string;
  eventName: string;
  propertyName: string;
} {
  const normalizedComponent = normalizeComponentTypeName(
    componentType?.trim() || "cc.Button"
  );
  const normalizedEvent = (eventName?.trim() || "click").toLowerCase();

  if (normalizedComponent === "Button") {
    if (normalizedEvent !== "click" && normalizedEvent !== "onclick") {
      throw new AppError(
        "NOT_IMPLEMENTED",
        `Unsupported event name "${eventName ?? "click"}" for ${componentType ?? "cc.Button"}`
      );
    }

    return {
      componentType: "cc.Button",
      eventName: "click",
      propertyName: "clickEvents",
    };
  }

  if (normalizedComponent === "Toggle") {
    if (
      normalizedEvent !== "toggle" &&
      normalizedEvent !== "check" &&
      normalizedEvent !== "oncheck"
    ) {
      throw new AppError(
        "NOT_IMPLEMENTED",
        `Unsupported event name "${eventName ?? "toggle"}" for ${componentType ?? "cc.Toggle"}`
      );
    }

    return {
      componentType: "cc.Toggle",
      eventName: "toggle",
      propertyName: "checkEvents",
    };
  }

  if (normalizedComponent === "ToggleContainer") {
    if (
      normalizedEvent !== "toggle" &&
      normalizedEvent !== "check" &&
      normalizedEvent !== "oncheck"
    ) {
      throw new AppError(
        "NOT_IMPLEMENTED",
        `Unsupported event name "${eventName ?? "toggle"}" for ${componentType ?? "cc.ToggleContainer"}`
      );
    }

    return {
      componentType: "cc.ToggleContainer",
      eventName: "toggle",
      propertyName: "checkEvents",
    };
  }

  throw new AppError(
    "NOT_IMPLEMENTED",
    `Unsupported component event source "${componentType ?? "cc.Button"}"`
  );
}

function resolveEventHandlerCtor(): new () => LooseEventHandler {
  const ccNamespace = (globalThis as any).cc;
  const candidate =
    ccNamespace?.Component?.EventHandler ?? ccNamespace?.EventHandler;

  if (typeof candidate !== "function") {
    throw new AppError(
      "INTERNAL_ERROR",
      "EventHandler constructor is unavailable"
    );
  }

  return candidate as new () => LooseEventHandler;
}

function toNodeRef(node: LooseNode | null | undefined): {
  uuid?: string;
  name?: string;
  path?: string;
} | undefined {
  if (!node) {
    return undefined;
  }

  return {
    uuid: node.uuid,
    name: node.name,
    path: buildPath(node),
  };
}

function toEventBindingSummary(
  value: unknown,
  index: number,
  eventName: string
): ComponentEventBinding {
  const record =
    value && typeof value === "object"
      ? (value as Record<string, unknown>)
      : {};
  const target =
    record.target && typeof record.target === "object"
      ? toNodeRef(record.target as LooseNode)
      : undefined;

  return {
    index,
    eventName,
    target,
    componentType:
      typeof record.component === "string" ? record.component : undefined,
    handlerMethod:
      typeof record.handler === "string" ? record.handler : undefined,
    customEventData:
      typeof record.customEventData === "string"
        ? record.customEventData
        : undefined,
  };
}

function readEventBindingSummaries(
  component: LooseComponent,
  slot: { propertyName: string; eventName: string }
): ComponentEventBinding[] {
  const values = Array.isArray(component[slot.propertyName])
    ? (component[slot.propertyName] as unknown[])
    : [];

  return values.map((entry, index) =>
    toEventBindingSummary(entry, index, slot.eventName)
  );
}

function assertHandlerMethodExists(
  component: LooseComponent,
  handlerMethod: string
): void {
  if (!handlerMethod.trim()) {
    throw new AppError("INVALID_ARGUMENT", "handlerMethod is required");
  }

  if (typeof component[handlerMethod] !== "function") {
    throw new AppError(
      "INVALID_ARGUMENT",
      `Handler method "${handlerMethod}" was not found on component`
    );
  }
}

function createEventHandlerBinding(input: {
  target: LooseNode;
  componentType: string;
  handlerMethod: string;
  customEventData?: string;
}): LooseEventHandler {
  const EventHandlerCtor = resolveEventHandlerCtor();
  const handler = new EventHandlerCtor();
  handler.target = input.target;
  handler.component = input.componentType;
  handler.handler = input.handlerMethod;
  handler.customEventData = input.customEventData ?? "";
  return handler;
}

function findMatchingEventBindingIndex(
  values: unknown[],
  eventName: string,
  expected: {
    target: LooseNode;
    componentType: string;
    handlerMethod: string;
    customEventData?: string;
  }
): number {
  const expectedPath = buildPath(expected.target);

  return values.findIndex((entry, index) => {
    const summary = toEventBindingSummary(entry, index, eventName);
    const componentTypeMatches =
      !summary.componentType ||
      summary.componentType === expected.componentType;
    return (
      summary.target?.path === expectedPath &&
      componentTypeMatches &&
      summary.handlerMethod === expected.handlerMethod &&
      (summary.customEventData ?? "") === (expected.customEventData ?? "")
    );
  });
}

function resolveEventBindingIndexToRemove(
  payload: {
    index?: number;
    handlerNodeUuid?: string;
    handlerNodePath?: string;
    handlerComponentType?: string;
    handlerMethod?: string;
    customEventData?: string;
  },
  eventName: string,
  currentValues: unknown[]
): number {
  const hasIndex = Number.isInteger(payload.index);
  const hasHandlerMatch =
    (!!payload.handlerNodeUuid || !!payload.handlerNodePath) &&
    !!payload.handlerComponentType?.trim() &&
    !!payload.handlerMethod?.trim();

  if (hasIndex === hasHandlerMatch) {
    throw new AppError(
      "INVALID_ARGUMENT",
      "Provide exactly one unbind selector: index or handler target + component + method"
    );
  }

  if (hasIndex) {
    return payload.index as number;
  }

  const handlerNode = resolveNode({
    uuid: payload.handlerNodeUuid,
    path: payload.handlerNodePath,
  });
  const handlerComponent = resolveComponentOnNode(
    handlerNode,
    payload.handlerComponentType!.trim()
  );
  const handlerComponentName =
    handlerComponent.constructor?.name ??
    normalizeComponentTypeName(payload.handlerComponentType!.trim());
  const resolvedIndex = findMatchingEventBindingIndex(currentValues, eventName, {
    target: handlerNode,
    componentType: handlerComponentName,
    handlerMethod: payload.handlerMethod!.trim(),
    customEventData: payload.customEventData,
  });

  if (resolvedIndex >= 0) {
    return resolvedIndex;
  }

  throw new AppError(
    "INVALID_ARGUMENT",
    "Matching event binding was not found",
    {
      reason: "No existing event binding matched the provided handler selector",
      context: {
        eventName,
        handlerNodePath: buildPath(handlerNode),
        handlerComponentType: handlerComponentName,
        handlerMethod: payload.handlerMethod?.trim(),
        customEventData: payload.customEventData ?? "",
      },
      candidates: currentValues.map((entry, index) =>
        toEventBindingSummary(entry, index, eventName)
      ),
      suggestion:
        "Use component_event_list first or switch to index-based unbind.",
    }
  );
}

function buildEventListResult(
  node: LooseNode,
  slot: { componentType: string; eventName: string; propertyName: string },
  component: LooseComponent
): ComponentEventListResult {
  return {
    componentType: slot.componentType,
    eventName: slot.eventName,
    target: toNodeRef(node) ?? {},
    bindings: readEventBindingSummaries(component, slot),
  };
}

function createEventMutationResult(options: {
  preview: boolean;
  currentRevision: number;
  nextRevision: number;
  node: LooseNode;
  componentType: string;
  eventName: string;
  propertyName: string;
  component: LooseComponent;
  changeSummary: string[];
  warnings?: string[];
  changedIndex?: number;
  removedIndex?: number;
  noop?: boolean;
}): ComponentEventMutationResult {
  return {
    ...createMutationResult({
      preview: options.preview,
      currentRevision: options.currentRevision,
      nextRevision: options.nextRevision,
      node: options.node,
      changeSummary: options.changeSummary,
      warnings: options.warnings,
    }),
    componentType: options.componentType,
    eventName: options.eventName,
    bindings: readEventBindingSummaries(options.component, {
      propertyName: options.propertyName,
      eventName: options.eventName,
    }),
    changedIndex: options.changedIndex,
    removedIndex: options.removedIndex,
    noop: options.noop,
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

function loadAssetByUuid<T = unknown>(uuid: string): Promise<T> {
  const assetManager = (globalThis as any).cc?.assetManager;
  if (!assetManager?.loadAny) {
    throw new AppError(
      "EDITOR_NOT_READY",
      "cc.assetManager.loadAny is unavailable"
    );
  }

  return new Promise<T>((resolve, reject) => {
    assetManager.loadAny(uuid, (error: Error | null, asset: T) => {
      if (error) {
        reject(error);
        return;
      }

      resolve(asset);
    });
  });
}

function cloneNodeSummaryWithoutChildren(node: LooseNode): NodeSummary {
  const summary = toSummary(node);
  return {
    ...summary,
    children: [],
  };
}

export function load() {}

export function unload() {}

function getSceneRevision(): number {
  return sceneRevision;
}

function getSceneInfo(): { sceneName: string; sceneUuid?: string } {
  const scene = getSceneNodeRoot();
  return {
    sceneName: scene.name ?? "active-scene",
    sceneUuid: scene.uuid,
  };
}

function advanceSceneRevision(): number {
  sceneRevision += 1;
  return sceneRevision;
}

function getSceneTreeData(): NodeSummary[] {
  return getSceneRoots().map(toSummary);
}

function getNodeDetails(payload: {
  uuid?: string;
  path?: string;
}): NodeSummary {
  return toSummary(resolveNode(payload));
}
function createNode(payload: {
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

async function instantiatePrefab(payload: {
  prefabUuid: string;
  parentUuid?: string;
  parentPath?: string;
  name?: string;
  position?: Vector3Like;
  preview?: boolean;
  expectedRevision?: number;
  idempotencyKey?: string;
}): Promise<PrefabInstantiateResult> {
  if (!payload.prefabUuid?.trim()) {
    throw new AppError("INVALID_ARGUMENT", "prefabUuid is required");
  }

  if (!payload.parentUuid && !payload.parentPath) {
    throw new AppError(
      "INVALID_ARGUMENT",
      "parentUuid or parentPath is required"
    );
  }

  const parent = resolveNode({
    uuid: payload.parentUuid,
    path: payload.parentPath,
  });
  const preview = payload.preview ?? true;
  const currentRevision = sceneRevision;
  const nextRevision = currentRevision + 1;

  assertRevisionForApply(payload);

  const prefabAsset = (await loadAssetByUuid(payload.prefabUuid.trim())) as {
    data?: LooseNode;
    name?: string;
  };

  const prefabName =
    typeof payload.name === "string" && payload.name.trim()
      ? payload.name.trim()
      : typeof prefabAsset?.name === "string" && prefabAsset.name.trim()
        ? prefabAsset.name.trim()
        : "PrefabInstance";

  if (preview) {
    const previewNode: LooseNode = {
      uuid: "__preview__",
      name: prefabName,
      active: true,
      children: [],
      parent,
    };

    if (payload.position) {
      previewNode.position = { ...payload.position };
    }

    return {
      ...createMutationResult({
        preview: true,
        currentRevision,
        nextRevision,
        node: previewNode,
        changeSummary: [
          `Instantiate prefab "${prefabName}" under ${buildPath(parent)}`,
        ],
      }),
      prefab: {
        uuid: payload.prefabUuid.trim(),
        name: prefabName,
        url: "",
        type: "cc.Prefab",
      },
    };
  }

  const instantiateFn = (globalThis as any).cc?.instantiate;
  if (typeof instantiateFn !== "function") {
    throw new AppError(
      "EDITOR_NOT_READY",
      "cc.instantiate is unavailable"
    );
  }

  const node = instantiateFn(prefabAsset) as LooseNode;
  if (!node || typeof node !== "object") {
    throw new AppError(
      "INTERNAL_ERROR",
      "Failed to instantiate prefab asset"
    );
  }

  if (payload.name?.trim()) {
    node.name = payload.name.trim();
  }

  if (payload.position) {
    applyVector3Property(node, "position", payload.position);
  }

  attachNode(parent, node);
  sceneRevision = nextRevision;

  return {
    ...createMutationResult({
      preview: false,
      currentRevision,
      nextRevision,
      node,
      changeSummary: [
        `Instantiated prefab "${node.name ?? prefabName}" under ${buildPath(parent)}`,
      ],
    }),
    prefab: {
      uuid: payload.prefabUuid.trim(),
      name:
        typeof prefabAsset?.name === "string" && prefabAsset.name.trim()
          ? prefabAsset.name.trim()
          : prefabName,
      url: "",
      type: "cc.Prefab",
    },
    node: cloneNodeSummaryWithoutChildren(node),
  };
}

function updateNodeProperty(payload: {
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

function addComponent(payload: {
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

  if (preview) {
    ensureComponentTypeSupportedForPreview(payload.componentType);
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

function moveNode(payload: {
  nodeUuid?: string;
  nodePath?: string;
  newParentUuid?: string;
  newParentPath?: string;
  siblingIndex?: number;
  keepWorldTransform?: boolean;
  preview?: boolean;
  expectedRevision?: number;
  idempotencyKey?: string;
}): SceneMutationResult {
  const node = resolveNode({
    uuid: payload.nodeUuid,
    path: payload.nodePath,
  });
  const newParent = resolveNode({
    uuid: payload.newParentUuid,
    path: payload.newParentPath,
  });
  const preview = payload.preview ?? true;
  const currentRevision = sceneRevision;
  const nextRevision = currentRevision + 1;

  assertRevisionForApply(payload);

  if (preview) {
    return createMutationResult({
      preview: true,
      currentRevision,
      nextRevision,
      node: cloneNodeForPreview(node),
      changeSummary: [`Move node ${buildPath(node)} under ${buildPath(newParent)}`],
      warnings: payload.keepWorldTransform
        ? ["keepWorldTransform is accepted but not simulated in preview."]
        : [],
    });
  }

  detachNode(node);
  attachNode(newParent, node, payload.siblingIndex);
  sceneRevision = nextRevision;

  return createMutationResult({
    preview: false,
    currentRevision,
    nextRevision,
    node,
    changeSummary: [`Moved node ${node.name ?? node.uuid ?? "unknown"} under ${buildPath(newParent)}`],
    warnings: payload.keepWorldTransform
      ? ["keepWorldTransform was requested but no transform compensation was applied."]
      : [],
  });
}

function deleteNode(payload: {
  nodeUuid?: string;
  nodePath?: string;
  preview?: boolean;
  expectedRevision?: number;
  idempotencyKey?: string;
}): SceneMutationResult {
  const node = resolveNode({
    uuid: payload.nodeUuid,
    path: payload.nodePath,
  });
  if (!node.parent) {
    throw new AppError(
      "INVALID_ARGUMENT",
      "Root-level scene nodes cannot be deleted by deleteNode"
    );
  }

  const preview = payload.preview ?? true;
  const currentRevision = sceneRevision;
  const nextRevision = currentRevision + 1;

  assertRevisionForApply(payload);

  if (preview) {
    return createMutationResult({
      preview: true,
      currentRevision,
      nextRevision,
      node: cloneNodeForPreview(node),
      changeSummary: [`Delete node ${buildPath(node)}`],
    });
  }

  detachNode(node);
  sceneRevision = nextRevision;

  return createMutationResult({
    preview: false,
    currentRevision,
    nextRevision,
    changeSummary: [`Deleted node ${node.name ?? node.uuid ?? "unknown"}`],
  });
}

function updateComponentProperty(payload: {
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
    setNestedPropertyValue(
      previewComponent as Record<string, unknown>,
      payload.property,
      payload.value
    );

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

  setNestedPropertyValue(
    component as Record<string, unknown>,
    payload.property,
    payload.value
  );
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

function listComponentEvents(payload: {
  nodeUuid?: string;
  nodePath?: string;
  componentType?: string;
  eventName?: string;
}): ComponentEventListResult {
  const slot = resolveSupportedEventSlot(payload.componentType, payload.eventName);
  const node = resolveNode({
    uuid: payload.nodeUuid,
    path: payload.nodePath,
  });
  const component = resolveComponentOnNode(node, slot.componentType);
  return buildEventListResult(node, slot, component);
}

function bindComponentEvent(payload: {
  nodeUuid?: string;
  nodePath?: string;
  componentType?: string;
  eventName?: string;
  handlerNodeUuid?: string;
  handlerNodePath?: string;
  handlerComponentType: string;
  handlerMethod: string;
  customEventData?: string;
  dedupe?: boolean;
  preview?: boolean;
  expectedRevision?: number;
  idempotencyKey?: string;
}): ComponentEventMutationResult {
  if (!payload.handlerComponentType?.trim()) {
    throw new AppError(
      "INVALID_ARGUMENT",
      "handlerComponentType is required"
    );
  }

  if (!payload.handlerMethod?.trim()) {
    throw new AppError("INVALID_ARGUMENT", "handlerMethod is required");
  }

  if (!payload.handlerNodeUuid && !payload.handlerNodePath) {
    throw new AppError(
      "INVALID_ARGUMENT",
      "handlerNodeUuid or handlerNodePath is required"
    );
  }

  const slot = resolveSupportedEventSlot(payload.componentType, payload.eventName);
  const node = resolveNode({
    uuid: payload.nodeUuid,
    path: payload.nodePath,
  });
  const handlerNode = resolveNode({
    uuid: payload.handlerNodeUuid,
    path: payload.handlerNodePath,
  });
  const preview = payload.preview ?? true;
  const currentRevision = sceneRevision;
  const nextRevision = currentRevision + 1;

  assertRevisionForApply(payload);

  const sourceComponent = resolveComponentOnNode(node, slot.componentType);
  const handlerComponent = resolveComponentOnNode(
    handlerNode,
    payload.handlerComponentType
  );
  assertHandlerMethodExists(handlerComponent, payload.handlerMethod);

  const handlerComponentName =
    handlerComponent.constructor?.name ??
    normalizeComponentTypeName(payload.handlerComponentType);
  const currentValues = Array.isArray(sourceComponent[slot.propertyName])
    ? [...(sourceComponent[slot.propertyName] as unknown[])]
    : [];
  const dedupe = payload.dedupe ?? true;
  const existingIndex = findMatchingEventBindingIndex(
    currentValues,
    slot.eventName,
    {
      target: handlerNode,
      componentType: handlerComponentName,
      handlerMethod: payload.handlerMethod,
      customEventData: payload.customEventData,
    }
  );

  if (dedupe && existingIndex >= 0) {
    return createEventMutationResult({
      preview,
      currentRevision,
      nextRevision: currentRevision,
      node,
      componentType: slot.componentType,
      eventName: slot.eventName,
      component: sourceComponent,
      propertyName: slot.propertyName,
      changeSummary: [
        `Event binding already exists on ${buildPath(node)} and was not duplicated`,
      ],
      warnings: ["Equivalent event binding already exists."],
      changedIndex: existingIndex,
      noop: true,
    });
  }

  const newBinding = createEventHandlerBinding({
    target: handlerNode,
    componentType: handlerComponentName,
    handlerMethod: payload.handlerMethod,
    customEventData: payload.customEventData,
  });

  if (preview) {
    const previewNode = cloneNodeForPreview(node);
    const previewComponent = resolveComponentOnNode(previewNode, slot.componentType);
    const previewValues = Array.isArray(previewComponent[slot.propertyName])
      ? [...(previewComponent[slot.propertyName] as unknown[])]
      : [];
    previewValues.push(newBinding);
    previewComponent[slot.propertyName] = previewValues;

    return createEventMutationResult({
      preview: true,
      currentRevision,
      nextRevision,
      node,
      componentType: slot.componentType,
      eventName: slot.eventName,
      component: previewComponent,
      propertyName: slot.propertyName,
      changeSummary: [
        `Bind ${slot.eventName} event on ${buildPath(node)} to ${buildPath(handlerNode)}.${payload.handlerMethod}`,
      ],
      changedIndex: previewValues.length - 1,
    });
  }

  const nextValues = [...currentValues, newBinding];
  sourceComponent[slot.propertyName] = nextValues;
  sceneRevision = nextRevision;

  return createEventMutationResult({
    preview: false,
    currentRevision,
    nextRevision,
    node,
    componentType: slot.componentType,
    eventName: slot.eventName,
    component: sourceComponent,
    propertyName: slot.propertyName,
    changeSummary: [
      `Bound ${slot.eventName} event on ${buildPath(node)} to ${buildPath(handlerNode)}.${payload.handlerMethod}`,
    ],
    changedIndex: nextValues.length - 1,
  });
}

function unbindComponentEvent(payload: {
  nodeUuid?: string;
  nodePath?: string;
  componentType?: string;
  eventName?: string;
  index?: number;
  handlerNodeUuid?: string;
  handlerNodePath?: string;
  handlerComponentType?: string;
  handlerMethod?: string;
  customEventData?: string;
  preview?: boolean;
  expectedRevision?: number;
  idempotencyKey?: string;
}): ComponentEventMutationResult {
  const slot = resolveSupportedEventSlot(payload.componentType, payload.eventName);
  const node = resolveNode({
    uuid: payload.nodeUuid,
    path: payload.nodePath,
  });
  const preview = payload.preview ?? true;
  const currentRevision = sceneRevision;
  const nextRevision = currentRevision + 1;

  assertRevisionForApply(payload);

  const sourceComponent = resolveComponentOnNode(node, slot.componentType);
  const currentValues = Array.isArray(sourceComponent[slot.propertyName])
    ? [...(sourceComponent[slot.propertyName] as unknown[])]
    : [];
  const removeIndex = resolveEventBindingIndexToRemove(
    payload,
    slot.eventName,
    currentValues
  );

  if (removeIndex < 0 || removeIndex >= currentValues.length) {
    throw new AppError(
      "INVALID_ARGUMENT",
      `Event binding index ${removeIndex} is out of range`
    );
  }

  if (preview) {
    const previewNode = cloneNodeForPreview(node);
    const previewComponent = resolveComponentOnNode(previewNode, slot.componentType);
    const previewValues = Array.isArray(previewComponent[slot.propertyName])
      ? [...(previewComponent[slot.propertyName] as unknown[])]
      : [];
    previewValues.splice(removeIndex, 1);
    previewComponent[slot.propertyName] = previewValues;

    return createEventMutationResult({
      preview: true,
      currentRevision,
      nextRevision,
      node,
      componentType: slot.componentType,
      eventName: slot.eventName,
      component: previewComponent,
      propertyName: slot.propertyName,
      changeSummary: [
        `Remove ${slot.eventName} event binding #${removeIndex} from ${buildPath(node)}`,
      ],
      removedIndex: removeIndex,
    });
  }

  currentValues.splice(removeIndex, 1);
  sourceComponent[slot.propertyName] = currentValues;
  sceneRevision = nextRevision;

  return createEventMutationResult({
    preview: false,
    currentRevision,
    nextRevision,
    node,
    componentType: slot.componentType,
    eventName: slot.eventName,
    component: sourceComponent,
    propertyName: slot.propertyName,
    changeSummary: [
      `Removed ${slot.eventName} event binding #${removeIndex} from ${buildPath(node)}`,
    ],
    removedIndex: removeIndex,
  });
}

function removeComponent(payload: {
  nodeUuid?: string;
  nodePath?: string;
  componentType: string;
  preview?: boolean;
  expectedRevision?: number;
  idempotencyKey?: string;
}): SceneMutationResult {
  if (!payload.componentType?.trim()) {
    throw new AppError(
      "INVALID_ARGUMENT",
      "componentType is required"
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
  resolveComponentOnNode(node, payload.componentType);

  if (preview) {
    return createMutationResult({
      preview: true,
      currentRevision,
      nextRevision,
      node: cloneNodeForPreview(node),
      changeSummary: [
        `Remove component "${payload.componentType}" from ${buildPath(node)}`,
      ],
    });
  }

  const components = Array.isArray(node.components) ? node.components : [];
  const index = components.findIndex((component) =>
    matchesComponentType(component, payload.componentType)
  );
  if (index < 0) {
    throw new AppError(
      "INVALID_ARGUMENT",
      `Component "${payload.componentType}" was not found on node ${buildPath(node)}`
    );
  }

  components.splice(index, 1);
  node.components = components;
  sceneRevision = nextRevision;

  return createMutationResult({
    preview: false,
    currentRevision,
    nextRevision,
    node,
    changeSummary: [
      `Removed component "${payload.componentType}" from ${buildPath(node)}`,
    ],
  });
}

export const methods = {
  getSceneInfo,
  getSceneRevision,
  advanceSceneRevision,
  getSceneTreeData,
  getNodeDetails,
  resolveNodeComponentReference,
  createNode,
  instantiatePrefab,
  updateNodeProperty,
  addComponent,
  updateComponentProperty,
  listComponentEvents,
  bindComponentEvent,
  unbindComponentEvent,
  moveNode,
  deleteNode,
  removeComponent,
};
