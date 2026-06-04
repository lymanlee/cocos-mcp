import {
  AppError,
  type ComponentSummary,
  type NodeSummary,
  type SaveSceneResult,
  type SceneMutationRequest,
  type SceneMutationResult,
} from "@cocos-mcp/shared";

const EXTENSION_NAME = "cocos-mcp-extension";

type RawPropertyDump = {
  value: unknown;
  path?: string;
  type?: string;
  isArray?: boolean;
  cid?: string;
  name?: string;
  [key: string]: unknown;
};

type RawNodeDump = {
  uuid: RawPropertyDump;
  name: RawPropertyDump;
  active: RawPropertyDump;
  position: RawPropertyDump;
  rotation: RawPropertyDump;
  scale: RawPropertyDump;
  __comps__?: RawPropertyDump[];
  [key: string]: unknown;
};

type RawComponentDump = RawPropertyDump & {
  [key: string]: unknown;
};

export interface SceneFacade {
  getRevision(): Promise<number>;
  isDirty(): Promise<boolean>;
  getHierarchy(): Promise<NodeSummary[]>;
  getNode(identifier: { uuid?: string; path?: string }): Promise<NodeSummary>;
  getRawNodeDump(identifier: {
    uuid?: string;
    path?: string;
  }): Promise<Record<string, unknown>>;
  getRawComponentDump(identifier: {
    nodeUuid?: string;
    nodePath?: string;
    componentType: string;
  }): Promise<Record<string, unknown>>;
  listNodeComponents(identifier: {
    nodeUuid?: string;
    nodePath?: string;
  }): Promise<ComponentSummary[]>;
  saveScene(): Promise<SaveSceneResult>;
  createNode(request: {
    parentUuid?: string;
    parentPath?: string;
    name: string;
  } & SceneMutationRequest): Promise<SceneMutationResult>;
  setNodeProperty(request: {
    nodeUuid?: string;
    nodePath?: string;
    property: "name" | "active" | "position" | "rotation" | "scale";
    value: unknown;
  } & SceneMutationRequest): Promise<SceneMutationResult>;
  addComponent(request: {
    nodeUuid?: string;
    nodePath?: string;
    componentType: string;
  } & SceneMutationRequest): Promise<SceneMutationResult>;
  setComponentProperty(request: {
    nodeUuid?: string;
    nodePath?: string;
    componentType: string;
    property: string;
    value: unknown;
  } & SceneMutationRequest): Promise<SceneMutationResult>;
}

export class CocosSceneFacade implements SceneFacade {
  async getRevision(): Promise<number> {
    return this.executeSceneScript("getSceneRevision");
  }

  async isDirty(): Promise<boolean> {
    if (!Editor?.Message?.request) {
      throw new AppError(
        "EDITOR_NOT_READY",
        "Editor.Message.request is unavailable"
      );
    }

    return Boolean(await Editor.Message.request("scene", "query-dirty"));
  }

  async getHierarchy(): Promise<NodeSummary[]> {
    return this.executeSceneScript("getSceneHierarchy");
  }

  async getNode(identifier: {
    uuid?: string;
    path?: string;
  }): Promise<NodeSummary> {
    if (!identifier.uuid && !identifier.path) {
      throw new AppError(
        "INVALID_ARGUMENT",
        "uuid or path is required for scene_get_node"
      );
    }

    return this.executeSceneScript("getSceneNode", identifier);
  }

  async getRawNodeDump(identifier: {
    uuid?: string;
    path?: string;
  }): Promise<Record<string, unknown>> {
    const uuid = await this.resolveNodeUuid(identifier);
    return this.queryNodeDump(uuid);
  }

  async getRawComponentDump(identifier: {
    nodeUuid?: string;
    nodePath?: string;
    componentType: string;
  }): Promise<Record<string, unknown>> {
    const componentRef = await this.executeSceneScript<{
      uuid: string;
      type: string;
      enabled?: boolean;
    }>("getNodeComponentReference", identifier);
    return this.queryComponentDump(componentRef.uuid);
  }

  async listNodeComponents(identifier: {
    nodeUuid?: string;
    nodePath?: string;
  }): Promise<ComponentSummary[]> {
    if (!identifier.nodeUuid && !identifier.nodePath) {
      throw new AppError(
        "INVALID_ARGUMENT",
        "nodeUuid or nodePath is required for component_list_on_node"
      );
    }

    return this.executeSceneScript("listNodeComponents", identifier);
  }

  async saveScene(): Promise<SaveSceneResult> {
    if (!Editor?.Message?.request) {
      throw new AppError(
        "EDITOR_NOT_READY",
        "Editor.Message.request is unavailable"
      );
    }

    const dirtyBefore = await this.isDirty();
    const revision = await this.getRevision();

    if (!dirtyBefore) {
      return {
        saved: true,
        dirtyBefore: false,
        dirtyAfter: false,
        revision,
        strategy: "noop:not-dirty",
      };
    }

    await Editor.Message.request("scene", "save-scene");
    const dirtyAfter = await this.isDirty();
    return {
      saved: !dirtyAfter,
      dirtyBefore: true,
      dirtyAfter,
      revision,
      strategy: "save-scene",
    };
  }

  async createNode(
    request: {
      parentUuid?: string;
      parentPath?: string;
      name: string;
    } & SceneMutationRequest
  ): Promise<SceneMutationResult> {
    if (!request.parentUuid && !request.parentPath) {
      throw new AppError(
        "INVALID_ARGUMENT",
        "parentUuid or parentPath is required for scene_create_node"
      );
    }

    if (!request.name.trim()) {
      throw new AppError(
        "INVALID_ARGUMENT",
        "name is required for scene_create_node"
      );
    }

    if (request.preview ?? true) {
      return this.executeSceneScript<SceneMutationResult>(
        "createSceneNode",
        request
      );
    }

    const parentUuid = await this.resolveNodeUuid({
      uuid: request.parentUuid,
      path: request.parentPath,
    });
    const currentRevision = await this.assertExpectedRevision(
      request.expectedRevision
    );

    const undoId = await this.beginRecording(parentUuid);
    let cancel = true;

    try {
      const createdUuid = await Editor.Message.request("scene", "create-node", {
        parent: parentUuid,
        name: request.name.trim(),
        snapshot: true,
      });
      cancel = false;

      const nextRevision = await this.advanceSceneRevision();
      const node = await this.getNode({ uuid: createdUuid });
      return {
        ok: true,
        preview: false,
        currentRevision,
        nextRevision,
        appliedRevision: nextRevision,
        changeSummary: [
          `Created child node "${request.name.trim()}" under ${node.path.substring(
            0,
            node.path.lastIndexOf("/")
          )}`,
        ],
        warnings: [],
        node,
      };
    } finally {
      await this.finishRecording(undoId, cancel);
    }
  }

  async setNodeProperty(
    request: {
      nodeUuid?: string;
      nodePath?: string;
      property: "name" | "active" | "position" | "rotation" | "scale";
      value: unknown;
    } & SceneMutationRequest
  ): Promise<SceneMutationResult> {
    if (!request.nodeUuid && !request.nodePath) {
      throw new AppError(
        "INVALID_ARGUMENT",
        "nodeUuid or nodePath is required for scene_set_node_property"
      );
    }

    if (request.preview ?? true) {
      return this.executeSceneScript<SceneMutationResult>(
        "setSceneNodeProperty",
        request
      );
    }

    const nodeUuid = await this.resolveNodeUuid({
      uuid: request.nodeUuid,
      path: request.nodePath,
    });
    const currentRevision = await this.assertExpectedRevision(
      request.expectedRevision
    );
    const nodeDump = await this.queryNodeDump(nodeUuid);
    const propertyDump = this.getNodePropertyDump(nodeDump, request.property);
    const nextDump = this.cloneDump(propertyDump);
    nextDump.value = request.value;

    const undoId = await this.beginRecording(nodeUuid);
    let cancel = true;

    try {
      await Editor.Message.request("scene", "set-property", {
        uuid: nodeUuid,
        path: propertyDump.path ?? request.property,
        dump: nextDump,
      });
      cancel = false;

      const nextRevision = await this.advanceSceneRevision();
      const node = await this.getNode({ uuid: nodeUuid });
      return {
        ok: true,
        preview: false,
        currentRevision,
        nextRevision,
        appliedRevision: nextRevision,
        changeSummary: [`Updated ${request.property} on ${node.path}`],
        warnings: [],
        node,
      };
    } finally {
      await this.finishRecording(undoId, cancel);
    }
  }

  async addComponent(
    request: {
      nodeUuid?: string;
      nodePath?: string;
      componentType: string;
    } & SceneMutationRequest
  ): Promise<SceneMutationResult> {
    if (!request.nodeUuid && !request.nodePath) {
      throw new AppError(
        "INVALID_ARGUMENT",
        "nodeUuid or nodePath is required for component_add"
      );
    }

    if (!request.componentType.trim()) {
      throw new AppError(
        "INVALID_ARGUMENT",
        "componentType is required for component_add"
      );
    }

    if (request.preview ?? true) {
      return this.executeSceneScript<SceneMutationResult>(
        "addNodeComponent",
        request
      );
    }

    const nodeUuid = await this.resolveNodeUuid({
      uuid: request.nodeUuid,
      path: request.nodePath,
    });
    const currentRevision = await this.assertExpectedRevision(
      request.expectedRevision
    );

    const undoId = await this.beginRecording(nodeUuid);
    let cancel = true;

    try {
      await Editor.Message.request("scene", "create-component", {
        uuid: nodeUuid,
        component: request.componentType,
      });
      cancel = false;

      const nextRevision = await this.advanceSceneRevision();
      const node = await this.getNode({ uuid: nodeUuid });
      return {
        ok: true,
        preview: false,
        currentRevision,
        nextRevision,
        appliedRevision: nextRevision,
        changeSummary: [
          `Added component "${request.componentType}" to ${node.path}`,
        ],
        warnings: [],
        node,
      };
    } finally {
      await this.finishRecording(undoId, cancel);
    }
  }

  async setComponentProperty(
    request: {
      nodeUuid?: string;
      nodePath?: string;
      componentType: string;
      property: string;
      value: unknown;
    } & SceneMutationRequest
  ): Promise<SceneMutationResult> {
    if (!request.nodeUuid && !request.nodePath) {
      throw new AppError(
        "INVALID_ARGUMENT",
        "nodeUuid or nodePath is required for component_set_property"
      );
    }

    if (!request.componentType.trim() || !request.property.trim()) {
      throw new AppError(
        "INVALID_ARGUMENT",
        "componentType and property are required for component_set_property"
      );
    }

    if (request.preview ?? true) {
      return this.executeSceneScript<SceneMutationResult>(
        "setNodeComponentProperty",
        request
      );
    }

    const nodeUuid = await this.resolveNodeUuid({
      uuid: request.nodeUuid,
      path: request.nodePath,
    });
    const currentRevision = await this.assertExpectedRevision(
      request.expectedRevision
    );
    const componentRef = await this.executeSceneScript<{
      uuid: string;
      type: string;
      enabled?: boolean;
    }>("getNodeComponentReference", {
      nodeUuid: request.nodeUuid,
      nodePath: request.nodePath,
      componentType: request.componentType,
    });

    if (!componentRef.uuid) {
      throw new AppError(
        "INVALID_ARGUMENT",
        `Component "${request.componentType}" uuid is unavailable`
      );
    }

    const componentDump = await this.queryComponentDump(componentRef.uuid);
    const propertyDump = this.resolveComponentPropertyDump(
      componentDump,
      request.property
    );
    const nextDump = this.cloneDump(propertyDump);
    nextDump.value = request.value;

    const undoId = await this.beginRecording(nodeUuid);
    let cancel = true;

    try {
      await Editor.Message.request("scene", "set-property", {
        uuid: componentRef.uuid,
        path: propertyDump.path ?? request.property,
        dump: nextDump,
      });
      cancel = false;

      const nextRevision = await this.advanceSceneRevision();
      const node = await this.getNode({ uuid: nodeUuid });
      return {
        ok: true,
        preview: false,
        currentRevision,
        nextRevision,
        appliedRevision: nextRevision,
        changeSummary: [
          `Updated component "${request.componentType}" property "${request.property}" on ${node.path}`,
        ],
        warnings: [],
        node,
      };
    } finally {
      await this.finishRecording(undoId, cancel);
    }
  }

  private async executeSceneScript<T>(
    method: string,
    payload?: object
  ): Promise<T> {
    if (!Editor?.Message?.request) {
      throw new AppError(
        "EDITOR_NOT_READY",
        "Editor.Message.request is unavailable"
      );
    }

    return Editor.Message.request("scene", "execute-scene-script", {
      name: EXTENSION_NAME,
      method,
      args: [payload ?? {}],
    });
  }

  private async resolveNodeUuid(identifier: {
    uuid?: string;
    path?: string;
  }): Promise<string> {
    const node = await this.getNode(identifier);
    if (!node.uuid) {
      throw new AppError(
        "INTERNAL_ERROR",
        "Resolved node uuid is unavailable",
        identifier
      );
    }

    return node.uuid;
  }

  private async queryNodeDump(uuid: string): Promise<RawNodeDump> {
    if (!Editor?.Message?.request) {
      throw new AppError(
        "EDITOR_NOT_READY",
        "Editor.Message.request is unavailable"
      );
    }

    return Editor.Message.request("scene", "query-node", uuid);
  }

  private async queryComponentDump(uuid: string): Promise<RawComponentDump> {
    if (!Editor?.Message?.request) {
      throw new AppError(
        "EDITOR_NOT_READY",
        "Editor.Message.request is unavailable"
      );
    }

    return Editor.Message.request("scene", "query-component", uuid);
  }

  private getNodePropertyDump(
    nodeDump: RawNodeDump,
    property: "name" | "active" | "position" | "rotation" | "scale"
  ): RawPropertyDump {
    return nodeDump[property];
  }

  private resolveComponentPropertyPath(
    nodeDump: RawNodeDump,
    componentType: string,
    property: string
  ): string {
    const components = Array.isArray(nodeDump.__comps__) ? nodeDump.__comps__ : [];
    const normalized = componentType.split(".").filter(Boolean).at(-1);
    const componentIndex = components.findIndex((component) => {
      const candidates = this.collectComponentTypeCandidates(component);
      return candidates.some((candidate) => {
        if (candidate === componentType || candidate === normalized) {
          return true;
        }

        return (
          Boolean(normalized) &&
          (candidate.endsWith(`.${normalized}`) || candidate.endsWith(`/${normalized}`))
        );
      });
    });

    if (componentIndex < 0) {
      throw new AppError(
        "INVALID_ARGUMENT",
        `Component "${componentType}" was not found on node`
      );
    }

    const dumpPath = `__comps__.${componentIndex}.${property}`;
    const dump = this.readDumpAtPath(nodeDump, dumpPath);
    if (!dump?.path && dumpPath.split(".").length < 3) {
      throw new AppError(
        "INVALID_ARGUMENT",
        `Component property "${property}" was not found on component "${componentType}"`
      );
    }

    return dump.path ?? dumpPath;
  }

  private collectComponentTypeCandidates(component: RawPropertyDump): string[] {
    const candidates = new Set<string>();
    const push = (value: unknown) => {
      if (typeof value === "string" && value.trim()) {
        candidates.add(value.trim());
      }
    };

    const pushNested = (value: unknown) => {
      if (!value || typeof value !== "object") {
        return;
      }

      const record = value as Record<string, unknown>;
      push(record.value);
      push(record.name);
      push(record.type);
      push(record.cid);
      push(record.displayName);
      push(record.__type__);
    };

    push(component.cid);
    push(component.name);
    push(component.type);
    push(component.displayName);
    push(component.__type__);
    pushNested(component.value);
    pushNested(component.name);
    pushNested(component.type);

    return [...candidates];
  }

  private resolveComponentPropertyDump(
    componentDump: RawComponentDump,
    property: string
  ): RawPropertyDump {
    try {
      const nestedDump = this.readDumpAtPath(componentDump, `value.${property}`);
      if (!nestedDump.path) {
        nestedDump.path = property;
      }
      return nestedDump;
    } catch {
      const directDump = this.readDumpAtPath(componentDump, property);
      if (!directDump.path) {
        directDump.path = property;
      }
      return directDump;
    }
  }

  private readDumpAtPath(root: unknown, path: string): RawPropertyDump {
    const cursor = path.split(".").reduce<unknown>((current, key) => {
      if (current === null || current === undefined) {
        return undefined;
      }

      if (Array.isArray(current)) {
        const index = Number(key);
        return Number.isInteger(index) ? current[index] : undefined;
      }

      if (typeof current !== "object") {
        return undefined;
      }

      return (current as Record<string, unknown>)[key];
    }, root);

    if (!cursor || typeof cursor !== "object") {
      throw new AppError(
        "INVALID_ARGUMENT",
        `Property dump was not found at path "${path}"`
      );
    }

    return cursor as RawPropertyDump;
  }

  private cloneDump(dump: RawPropertyDump): RawPropertyDump {
    return JSON.parse(JSON.stringify(dump)) as RawPropertyDump;
  }

  private async assertExpectedRevision(
    expectedRevision: number | undefined
  ): Promise<number> {
    const currentRevision = await this.getRevision();
    if (typeof expectedRevision !== "number") {
      throw new AppError(
        "INVALID_ARGUMENT",
        "expectedRevision is required when preview is false"
      );
    }

    if (expectedRevision !== currentRevision) {
      throw new AppError(
        "REVISION_CONFLICT",
        `Expected revision ${expectedRevision}, current revision is ${currentRevision}`,
        {
          expectedRevision,
          currentRevision,
        }
      );
    }

    return currentRevision;
  }

  private async advanceSceneRevision(): Promise<number> {
    return this.executeSceneScript<number>("advanceSceneRevision");
  }

  private async beginRecording(uuids: string | string[]): Promise<string> {
    if (!Editor?.Message?.request) {
      throw new AppError(
        "EDITOR_NOT_READY",
        "Editor.Message.request is unavailable"
      );
    }

    return Editor.Message.request("scene", "begin-recording", uuids);
  }

  private async finishRecording(
    undoId: string,
    cancel: boolean
  ): Promise<void> {
    if (!Editor?.Message?.request || !undoId) {
      return;
    }

    if (cancel) {
      await Editor.Message.request("scene", "cancel-recording", undoId);
      return;
    }

    await Editor.Message.request("scene", "end-recording", undoId);
  }
}
