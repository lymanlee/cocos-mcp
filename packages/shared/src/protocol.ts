import type { FeatureKey } from "./entitlements";

export interface ProjectInfo {
  projectName: string;
  projectPath: string;
  editorVersion: string;
}

export interface SaveSceneResult {
  saved: boolean;
  dirtyBefore: boolean;
  dirtyAfter: boolean;
  revision: number;
  strategy: string;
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
  active: boolean;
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
