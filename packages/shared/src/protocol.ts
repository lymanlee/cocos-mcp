import type { FeatureKey } from "./entitlements";

export interface ProjectInfo {
  projectName: string;
  projectPath: string;
  editorVersion: string;
}

export interface TargetSelector {
  uuid?: string;
  path?: string;
  name?: string;
}

export type ReadView = "brief" | "standard" | "detail";

export interface SaveSceneResult {
  saved: boolean;
  dirtyBefore: boolean;
  dirtyAfter: boolean;
  revision: number;
  strategy: string;
}

export interface SceneOpenResult {
  sceneName: string;
  sceneUuid?: string;
  sceneUrl: string;
  opened: boolean;
}

export interface SceneEntryResult {
  sceneUrl: string;
  strategy: string;
  updated: boolean;
}

export interface Vector3Like {
  x: number;
  y: number;
  z: number;
}

export interface ComponentSummary {
  type: string;
  enabled?: boolean;
}

export interface NodeSummary {
  uuid: string;
  name: string;
  path: string;
  type?: string;
  childCount?: number;
  active?: boolean;
  position?: Vector3Like;
  rotation?: Vector3Like;
  scale?: Vector3Like;
  components?: ComponentSummary[];
  children: NodeSummary[];
}

export interface ServerStatusResult {
  transport: {
    running: boolean;
    host: string;
    port: number;
  };
  entitlement: {
    mode: "development" | "licensed";
    plan: "dev" | "free" | "pro" | "team" | "enterprise";
    features: string[];
    expiresAt?: string;
    graceUntil?: string;
  };
  scene: {
    revision: number;
    dirty: boolean;
  };
  tools: string[];
}

export interface EditorStatusResult {
  editorVersion: string;
  projectName: string;
  projectPath: string;
  transport?: {
    running: boolean;
    host: string;
    port: number;
  };
  capabilities: string[];
}

export interface SceneStatusResult {
  sceneName: string;
  sceneUuid?: string;
  revision: number;
  dirty: boolean;
  rootCount: number;
}

export interface NodeMatchSummary {
  uuid: string;
  name: string;
  path: string;
  type?: string;
  childCount?: number;
  active?: boolean;
}

export interface AssetSummary {
  uuid: string;
  name: string;
  url: string;
  path?: string;
  importer?: string;
  type?: string;
}

export interface AssetFindResult {
  matches: AssetSummary[];
}

export interface AssetOpenResult {
  uuid: string;
  url: string;
  opened: boolean;
}

export interface AssetImportResult {
  asset: AssetSummary;
  sourcePath: string;
  targetUrl: string;
  imported: boolean;
  overwritten: boolean;
}

export interface AssetDeleteResult {
  url: string;
  deleted: boolean;
}

export interface AssetBindSpriteResult extends SceneMutationResult {
  componentType: "cc.Sprite";
  property: "spriteFrame";
  asset: AssetSummary;
}

export interface ScriptSummary {
  uuid: string;
  name: string;
  url: string;
  path?: string;
  className: string;
}

export interface ScriptFindResult {
  matches: ScriptSummary[];
}

export interface ScriptCreateResult {
  script: ScriptSummary;
  created: boolean;
  overwritten: boolean;
  opened: boolean;
}

export interface ScriptAttachResult extends SceneMutationResult {
  componentType: string;
  script: ScriptSummary;
}

export interface PrefabCreateResult {
  prefab: AssetSummary;
  sourceNode: {
    uuid: string;
    path: string;
    name: string;
  };
  created: boolean;
  overwritten: boolean;
  opened: boolean;
  warnings?: string[];
  droppedReferences?: Array<{
    componentType: string;
    field: string;
    referenceKind: "node" | "component";
    targetUuid: string;
    reason: "outside_prefab_scope";
  }>;
}

export interface PrefabInstantiateResult extends SceneMutationResult {
  prefab: AssetSummary;
}

export interface ComponentBindReferenceResult extends SceneMutationResult {
  componentType: string;
  field: string;
  referenceKind: "node" | "component" | "asset";
  resolvedValue: {
    uuid: string;
    type?: string;
    path?: string;
    url?: string;
  };
}

export interface ComponentSchemaField {
  name: string;
  type: string;
  writable: boolean;
  enumValues?: Array<string | number | boolean>;
}

export interface ComponentSchemaResult {
  componentType: string;
  fields: ComponentSchemaField[];
  examples: Array<{
    field: string;
    value: unknown;
  }>;
}

export interface ComponentEventTargetRef {
  uuid?: string;
  name?: string;
  path?: string;
}

export interface ComponentEventBinding {
  index: number;
  eventName: string;
  target?: ComponentEventTargetRef;
  componentType?: string;
  handlerMethod?: string;
  customEventData?: string;
}

export interface ComponentEventListResult {
  componentType: string;
  eventName: string;
  target: ComponentEventTargetRef;
  bindings: ComponentEventBinding[];
}

export interface ValidationIssue {
  severity: "info" | "warn" | "error";
  path: string;
  message: string;
}

export interface SceneValidationResult {
  mode: "layout" | "references" | "hierarchy";
  issues: ValidationIssue[];
}

export interface SceneMutationRequest {
  preview?: boolean;
  expectedRevision?: number;
  idempotencyKey?: string;
}

export interface SceneMutationResult {
  ok: true;
  preview: boolean;
  currentRevision: number;
  nextRevision: number;
  appliedRevision?: number;
  changeSummary: string[];
  warnings: string[];
  node?: NodeSummary;
}

export interface ComponentEventMutationResult extends SceneMutationResult {
  componentType: string;
  eventName: string;
  bindings: ComponentEventBinding[];
  changedIndex?: number;
  removedIndex?: number;
  noop?: boolean;
}

export interface ToolContext {
  requestId?: string;
}

export interface ToolResult {
  content: Array<{
    type: "text";
    text: string;
  }>;
  structuredContent?: unknown;
}

export interface ToolSchema {
  type: "object";
  properties: Record<string, unknown>;
  required?: string[];
  additionalProperties?: boolean;
}

export interface ToolDefinition<TArgs = Record<string, unknown>> {
  name: string;
  title: string;
  description: string;
  feature: FeatureKey;
  inputSchema: ToolSchema;
  handler: (args: TArgs, context: ToolContext) => Promise<ToolResult>;
}

export interface JsonRpcRequest {
  jsonrpc: "2.0";
  id?: string | number | null;
  method: string;
  params?: unknown;
}

export interface JsonRpcSuccess {
  jsonrpc: "2.0";
  id: string | number | null;
  result: unknown;
}

export interface JsonRpcFailure {
  jsonrpc: "2.0";
  id: string | number | null;
  error: {
    code: number;
    message: string;
    data?: unknown;
  };
}

export type JsonRpcResponse = JsonRpcSuccess | JsonRpcFailure;
