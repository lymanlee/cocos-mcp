import {
  AppError,
  type ComponentEventListResult,
  type ComponentEventMutationResult,
  type ComponentSummary,
  type NodeSummary,
  type PrefabCreateResult,
  type PrefabInstantiateResult,
  type SceneEntryResult,
  type SceneOpenResult,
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

type PrefabSourceComponent = {
  type: string;
  dump: Record<string, unknown>;
};

type PendingCustomScriptSerialization = {
  record: Record<string, unknown>;
  value: Record<string, unknown>;
  componentType: string;
};

type PrefabDroppedReference = {
  componentType: string;
  field: string;
  referenceKind: "node" | "component";
  targetUuid: string;
  reason: "outside_prefab_scope";
};

type PrefabSourceNode = {
  uuid: string;
  name: string;
  path: string;
  active: boolean;
  position: {
    x: number;
    y: number;
    z: number;
  };
  rotation: {
    x: number;
    y: number;
    z: number;
  };
  scale: {
    x: number;
    y: number;
    z: number;
  };
  components: PrefabSourceComponent[];
  children: PrefabSourceNode[];
};

export interface SceneFacade {
  getSceneInfo(): Promise<{
    sceneName: string;
    sceneUuid?: string;
  }>;
  getRevision(): Promise<number>;
  isDirty(): Promise<boolean>;
  getHierarchy(): Promise<NodeSummary[]>;
  getNode(identifier: { uuid?: string; path?: string }): Promise<NodeSummary>;
  getSelection(): Promise<NodeSummary[]>;
  getRawNodeDump(identifier: {
    uuid?: string;
    path?: string;
  }): Promise<Record<string, unknown>>;
  getRawComponentDump(identifier: {
    nodeUuid?: string;
    nodePath?: string;
    componentType: string;
  }): Promise<Record<string, unknown>>;
  listComponentEvents(request: {
    nodeUuid?: string;
    nodePath?: string;
    componentType?: string;
    eventName?: string;
  }): Promise<ComponentEventListResult>;
  openScene(request: {
    sceneUrl?: string;
    sceneUuid?: string;
  }): Promise<SceneOpenResult>;
  setEntryScene(request: {
    sceneUrl: string;
  }): Promise<SceneEntryResult>;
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
  moveNode(request: {
    nodeUuid?: string;
    nodePath?: string;
    newParentUuid?: string;
    newParentPath?: string;
    siblingIndex?: number;
    keepWorldTransform?: boolean;
  } & SceneMutationRequest): Promise<SceneMutationResult>;
  deleteNode(request: {
    nodeUuid?: string;
    nodePath?: string;
  } & SceneMutationRequest): Promise<SceneMutationResult>;
  setComponentProperty(request: {
    nodeUuid?: string;
    nodePath?: string;
    componentType: string;
    property: string;
    value: unknown;
  } & SceneMutationRequest): Promise<SceneMutationResult>;
  bindComponentReference(request: {
    nodeUuid?: string;
    nodePath?: string;
    componentType: string;
    property: string;
    referenceUuid?: string;
    expectedType?: string;
    clear?: boolean;
  } & SceneMutationRequest): Promise<SceneMutationResult>;
  bindComponentEvent(request: {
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
  } & SceneMutationRequest): Promise<ComponentEventMutationResult>;
  unbindComponentEvent(request: {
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
  } & SceneMutationRequest): Promise<ComponentEventMutationResult>;
  removeComponent(request: {
    nodeUuid?: string;
    nodePath?: string;
    componentType: string;
  } & SceneMutationRequest): Promise<SceneMutationResult>;
  createPrefabAsset(request: {
    nodeUuid?: string;
    nodePath?: string;
    prefabName: string;
  }): Promise<{
    prefabJson: unknown;
    warnings: string[];
    droppedReferences: PrefabDroppedReference[];
    sourceNode: {
      uuid: string;
      path: string;
      name: string;
    };
  }>;
  instantiatePrefab(request: {
    prefabUuid: string;
    parentUuid?: string;
    parentPath?: string;
    name?: string;
    position?: {
      x: number;
      y: number;
      z: number;
    };
  } & SceneMutationRequest): Promise<PrefabInstantiateResult>;
}

export class CocosSceneFacade implements SceneFacade {
  async getSceneInfo(): Promise<{
    sceneName: string;
    sceneUuid?: string;
  }> {
    return this.executeSceneScript("getSceneInfo");
  }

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
    return this.executeSceneScript("getSceneTreeData");
  }

  async getNode(identifier: {
    uuid?: string;
    path?: string;
  }): Promise<NodeSummary> {
    if (!identifier.uuid && !identifier.path) {
      throw new AppError(
        "INVALID_ARGUMENT",
        "uuid or path is required for node_get"
      );
    }

    return this.executeSceneScript("getNodeDetails", identifier);
  }

  async getSelection(): Promise<NodeSummary[]> {
    const selectionApi = (Editor as any)?.Selection;
    if (!selectionApi) {
      throw new AppError(
        "EDITOR_NOT_READY",
        "Editor.Selection is unavailable"
      );
    }

    const selected =
      this.readSelectionUuids(selectionApi.getSelected?.("node")) ??
      this.readSelectionUuids(selectionApi.curSelection?.("node")) ??
      this.readSelectionUuids(selectionApi.getLastSelected?.("node"));

    if (!selected || selected.length === 0) {
      return [];
    }

    const unique = [...new Set(selected.filter((uuid) => typeof uuid === "string" && uuid.trim()))];
    const resolved = await Promise.allSettled(
      unique.map((uuid) => this.getNode({ uuid }))
    );

    return resolved.flatMap((result) =>
      result.status === "fulfilled" ? [result.value] : []
    );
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
    }>("resolveNodeComponentReference", identifier);
    return this.queryComponentDump(componentRef.uuid);
  }

  async listComponentEvents(request: {
    nodeUuid?: string;
    nodePath?: string;
    componentType?: string;
    eventName?: string;
  }): Promise<ComponentEventListResult> {
    if (!request.nodeUuid && !request.nodePath) {
      throw new AppError(
        "INVALID_ARGUMENT",
        "nodeUuid or nodePath is required for component_event_list"
      );
    }

    return this.executeSceneScript<ComponentEventListResult>(
      "listComponentEvents",
      request
    );
  }

  async openScene(request: {
    sceneUrl?: string;
    sceneUuid?: string;
  }): Promise<SceneOpenResult> {
    if (!Editor?.Message?.request) {
      throw new AppError(
        "EDITOR_NOT_READY",
        "Editor.Message.request is unavailable"
      );
    }

    const sceneUrl = await this.resolveSceneUrl(request);
    try {
      await Editor.Message.request("asset-db", "open-asset", sceneUrl);
      const sceneInfo = await this.getSceneInfo();
      return {
        sceneName: sceneInfo.sceneName,
        sceneUuid: sceneInfo.sceneUuid,
        sceneUrl,
        opened: true,
      };
    } catch (error) {
      throw this.normalizeSceneAccessError(error);
    }
  }

  async setEntryScene(request: { sceneUrl: string }): Promise<SceneEntryResult> {
    if (!request.sceneUrl?.trim()) {
      throw new AppError("INVALID_ARGUMENT", "sceneUrl is required");
    }

    const sceneUrl = request.sceneUrl.trim();
    if (!sceneUrl.endsWith(".scene")) {
      throw new AppError(
        "INVALID_ARGUMENT",
        `sceneUrl must point to a .scene asset`
      );
    }

    if (!Editor?.Profile?.setProject) {
      throw new AppError(
        "EDITOR_NOT_READY",
        "Editor.Profile.setProject is unavailable"
      );
    }

    await this.ensureSceneAssetExists(sceneUrl);
    try {
      await Editor.Profile.setProject(
        "preview",
        "general.start_scene",
        sceneUrl
      );
      return {
        sceneUrl,
        strategy: "profile:preview.general.start_scene",
        updated: true,
      };
    } catch (error) {
      throw this.normalizeSceneAccessError(error);
    }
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
        "parentUuid or parentPath is required for node_create"
      );
    }

    if (!request.name.trim()) {
      throw new AppError(
        "INVALID_ARGUMENT",
        "name is required for node_create"
      );
    }

    if (request.preview ?? true) {
      return this.executeSceneScript<SceneMutationResult>(
        "createNode",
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
        "nodeUuid or nodePath is required for node_update"
      );
    }

    if (request.preview ?? true) {
      return this.executeSceneScript<SceneMutationResult>(
        "updateNodeProperty",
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
        "addComponent",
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

  async moveNode(
    request: {
      nodeUuid?: string;
      nodePath?: string;
      newParentUuid?: string;
      newParentPath?: string;
      siblingIndex?: number;
      keepWorldTransform?: boolean;
    } & SceneMutationRequest
  ): Promise<SceneMutationResult> {
    if ((!request.nodeUuid && !request.nodePath) || (!request.newParentUuid && !request.newParentPath)) {
      throw new AppError(
        "INVALID_ARGUMENT",
        "nodeUuid or nodePath and newParentUuid or newParentPath are required for node_move"
      );
    }

    if (request.preview ?? true) {
      return this.executeSceneScript<SceneMutationResult>("moveNode", request);
    }

    const nodeUuid = await this.resolveNodeUuid({
      uuid: request.nodeUuid,
      path: request.nodePath,
    });
    const newParentUuid = await this.resolveNodeUuid({
      uuid: request.newParentUuid,
      path: request.newParentPath,
    });
    const currentRevision = await this.assertExpectedRevision(
      request.expectedRevision
    );

    const undoId = await this.beginRecording([nodeUuid, newParentUuid]);
    let cancel = true;

    try {
      const result = await this.executeSceneScript<SceneMutationResult>("moveNode", {
        ...request,
        nodeUuid,
        nodePath: undefined,
        newParentUuid,
        newParentPath: undefined,
      });

      await this.touchNode(newParentUuid);
      cancel = false;

      const nextRevision = result.nextRevision;
      const node = await this.getNode({ uuid: nodeUuid });
      return {
        ok: true,
        preview: false,
        currentRevision,
        nextRevision,
        appliedRevision: nextRevision,
        changeSummary: result.changeSummary,
        warnings: result.warnings,
        node,
      };
    } finally {
      await this.finishRecording(undoId, cancel);
    }
  }

  async deleteNode(
    request: {
      nodeUuid?: string;
      nodePath?: string;
    } & SceneMutationRequest
  ): Promise<SceneMutationResult> {
    if (!request.nodeUuid && !request.nodePath) {
      throw new AppError(
        "INVALID_ARGUMENT",
        "nodeUuid or nodePath are required for node_delete"
      );
    }

    if (request.preview ?? true) {
      return this.executeSceneScript<SceneMutationResult>("deleteNode", request);
    }

    const node = await this.getNode({
      uuid: request.nodeUuid,
      path: request.nodePath,
    });
    const nodeUuid = node.uuid;
    const parentPath = node.path.includes("/")
      ? node.path.slice(0, node.path.lastIndexOf("/"))
      : "";

    if (!parentPath) {
      throw new AppError(
        "INVALID_ARGUMENT",
        "node_delete requires a non-root node with a resolvable parent path"
      );
    }

    const parentUuid = await this.resolveNodeUuid({
      path: parentPath,
    });
    const currentRevision = await this.assertExpectedRevision(
      request.expectedRevision
    );

    const undoId = await this.beginRecording([nodeUuid, parentUuid]);
    let cancel = true;

    try {
      const result = await this.executeSceneScript<SceneMutationResult>("deleteNode", {
        ...request,
        nodeUuid,
        nodePath: undefined,
      });

      await this.touchNode(parentUuid);
      cancel = false;

      const nextRevision = result.nextRevision;
      return {
        ok: true,
        preview: false,
        currentRevision,
        nextRevision,
        appliedRevision: nextRevision,
        changeSummary: result.changeSummary,
        warnings: result.warnings,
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
        "nodeUuid or nodePath is required for component_update"
      );
    }

    if (!request.componentType.trim() || !request.property.trim()) {
      throw new AppError(
        "INVALID_ARGUMENT",
        "componentType and property are required for component_update"
      );
    }

    if (request.preview ?? true) {
      return this.executeSceneScript<SceneMutationResult>(
        "updateComponentProperty",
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
    const componentRef = await this.executeSceneScript<{
      uuid: string;
      type: string;
      enabled?: boolean;
    }>("resolveNodeComponentReference", {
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

    const { path: propertyPath, dump: propertyDump } =
      this.resolveComponentPropertyTarget(
        nodeDump,
        componentRef.uuid,
        request.componentType,
        request.property
      );
    const nextDump = this.buildUpdatedPropertyDump(propertyDump, request.value);
    nextDump.path = propertyPath;

    const undoId = await this.beginRecording(nodeUuid);
    let cancel = true;

    try {
      await Editor.Message.request("scene", "set-property", {
        uuid: nodeUuid,
        path: propertyPath,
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

  async bindComponentReference(
    request: {
      nodeUuid?: string;
      nodePath?: string;
      componentType: string;
      property: string;
      referenceUuid?: string;
      expectedType?: string;
      clear?: boolean;
    } & SceneMutationRequest
  ): Promise<SceneMutationResult> {
    if (!request.nodeUuid && !request.nodePath) {
      throw new AppError(
        "INVALID_ARGUMENT",
        "nodeUuid or nodePath is required for component_bind_reference"
      );
    }

    if (!request.componentType.trim() || !request.property.trim()) {
      throw new AppError(
        "INVALID_ARGUMENT",
        "componentType and property are required for component_bind_reference"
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
    const componentRef = await this.executeSceneScript<{
      uuid: string;
      type: string;
      enabled?: boolean;
    }>("resolveNodeComponentReference", {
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

    const { path: propertyPath, dump: propertyDump } =
      this.resolveComponentPropertyTarget(
        nodeDump,
        componentRef.uuid,
        request.componentType,
        request.property
      );
    const nextDump = this.cloneDump(propertyDump);
    nextDump.path = propertyPath;
    nextDump.value = {
      uuid: request.clear ? "" : request.referenceUuid ?? "",
    };

    if (request.expectedType && typeof nextDump.type !== "string") {
      nextDump.type = request.expectedType;
    }

    const undoId = await this.beginRecording(nodeUuid);
    let cancel = true;

    try {
      await Editor.Message.request("scene", "set-property", {
        uuid: nodeUuid,
        path: propertyPath,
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
          request.clear
            ? `Cleared component "${request.componentType}" reference "${request.property}" on ${node.path}`
            : `Bound component "${request.componentType}" reference "${request.property}" on ${node.path}`,
        ],
        warnings: [],
        node,
      };
    } finally {
      await this.finishRecording(undoId, cancel);
    }
  }

  async bindComponentEvent(
    request: {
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
    } & SceneMutationRequest
  ): Promise<ComponentEventMutationResult> {
    if (!request.nodeUuid && !request.nodePath) {
      throw new AppError(
        "INVALID_ARGUMENT",
        "nodeUuid or nodePath is required for component_event_bind"
      );
    }

    if (!request.handlerNodeUuid && !request.handlerNodePath) {
      throw new AppError(
        "INVALID_ARGUMENT",
        "handlerNodeUuid or handlerNodePath is required for component_event_bind"
      );
    }

    if (!request.handlerComponentType.trim() || !request.handlerMethod.trim()) {
      throw new AppError(
        "INVALID_ARGUMENT",
        "handlerComponentType and handlerMethod are required for component_event_bind"
      );
    }

    if (request.preview ?? true) {
      return this.executeSceneScript<ComponentEventMutationResult>(
        "bindComponentEvent",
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
      const result = await this.executeSceneScript<ComponentEventMutationResult>(
        "bindComponentEvent",
        {
          ...request,
          nodeUuid,
          nodePath: undefined,
        }
      );

      if (!result.noop) {
        await this.touchNode(nodeUuid);
        cancel = false;
      }

      return {
        ...result,
        currentRevision,
      };
    } finally {
      await this.finishRecording(undoId, cancel);
    }
  }

  async unbindComponentEvent(
    request: {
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
    } & SceneMutationRequest
  ): Promise<ComponentEventMutationResult> {
    if (!request.nodeUuid && !request.nodePath) {
      throw new AppError(
        "INVALID_ARGUMENT",
        "nodeUuid or nodePath is required for component_event_unbind"
      );
    }

    const hasIndex = Number.isInteger(request.index);
    const hasHandlerMatch =
      (!!request.handlerNodeUuid || !!request.handlerNodePath) &&
      !!request.handlerComponentType?.trim() &&
      !!request.handlerMethod?.trim();

    if (hasIndex === hasHandlerMatch) {
      throw new AppError(
        "INVALID_ARGUMENT",
        "component_event_unbind requires exactly one selector mode: index or handler target + component + method"
      );
    }

    if (request.preview ?? true) {
      return this.executeSceneScript<ComponentEventMutationResult>(
        "unbindComponentEvent",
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
      const result = await this.executeSceneScript<ComponentEventMutationResult>(
        "unbindComponentEvent",
        {
          ...request,
          nodeUuid,
          nodePath: undefined,
        }
      );

      await this.touchNode(nodeUuid);
      cancel = false;

      return {
        ...result,
        currentRevision,
      };
    } finally {
      await this.finishRecording(undoId, cancel);
    }
  }

  async removeComponent(
    request: {
      nodeUuid?: string;
      nodePath?: string;
      componentType: string;
    } & SceneMutationRequest
  ): Promise<SceneMutationResult> {
    if (!request.nodeUuid && !request.nodePath) {
      throw new AppError(
        "INVALID_ARGUMENT",
        "nodeUuid or nodePath is required for component_remove"
      );
    }

    if (!request.componentType.trim()) {
      throw new AppError(
        "INVALID_ARGUMENT",
        "componentType is required for component_remove"
      );
    }

    if (request.preview ?? true) {
      return this.executeSceneScript<SceneMutationResult>(
        "removeComponent",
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
    const componentRef = await this.executeSceneScript<{
      uuid: string;
      type: string;
      enabled?: boolean;
    }>("resolveNodeComponentReference", {
      nodeUuid: request.nodeUuid,
      nodePath: request.nodePath,
      componentType: request.componentType,
    });
    const componentIndex = this.resolveComponentIndex(
      nodeDump,
      componentRef.uuid,
      request.componentType
    );

    const undoId = await this.beginRecording(nodeUuid);
    let cancel = true;

    try {
      await Editor.Message.request("scene", "remove-array-element", {
        uuid: nodeUuid,
        path: "__comps__",
        index: componentIndex,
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
          `Removed component "${request.componentType}" from ${node.path}`,
        ],
        warnings: [],
        node,
      };
    } finally {
      await this.finishRecording(undoId, cancel);
    }
  }

  async createPrefabAsset(request: {
    nodeUuid?: string;
    nodePath?: string;
    prefabName: string;
  }): Promise<{
    prefabJson: unknown;
    warnings: string[];
    droppedReferences: PrefabDroppedReference[];
    sourceNode: {
      uuid: string;
      path: string;
      name: string;
    };
  }> {
    if (!request.nodeUuid && !request.nodePath) {
      throw new AppError(
        "INVALID_ARGUMENT",
        "nodeUuid or nodePath is required for prefab_create"
      );
    }

    if (!request.prefabName.trim()) {
      throw new AppError(
        "INVALID_ARGUMENT",
        "prefabName is required for prefab_create"
      );
    }

    const sourceTree = await this.loadPrefabSourceTree({
      uuid: request.nodeUuid,
      path: request.nodePath,
    });
    sourceTree.name = request.prefabName.trim();

    return {
      ...this.serializePrefabTree(sourceTree),
      sourceNode: {
        uuid: sourceTree.uuid,
        path: sourceTree.path,
        name: sourceTree.name,
      },
    };
  }

  async instantiatePrefab(
    request: {
      prefabUuid: string;
      parentUuid?: string;
      parentPath?: string;
      name?: string;
      position?: {
        x: number;
        y: number;
        z: number;
      };
    } & SceneMutationRequest
  ): Promise<PrefabInstantiateResult> {
    if (!request.prefabUuid?.trim()) {
      throw new AppError(
        "INVALID_ARGUMENT",
        "prefabUuid is required for prefab_instantiate"
      );
    }

    if (!request.parentUuid && !request.parentPath) {
      throw new AppError(
        "INVALID_ARGUMENT",
        "parentUuid or parentPath is required for prefab_instantiate"
      );
    }

    if (request.preview ?? true) {
      return this.executeSceneScript<PrefabInstantiateResult>(
        "instantiatePrefab",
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
      const result = await this.executeSceneScript<PrefabInstantiateResult>(
        "instantiatePrefab",
        {
          ...request,
          prefabUuid: request.prefabUuid.trim(),
          parentUuid,
          parentPath: undefined,
        }
      );

      await this.touchNode(parentUuid);
      cancel = false;

      if (result.node?.uuid) {
        const node = await this.getNode({ uuid: result.node.uuid });
        return {
          ...result,
          currentRevision,
          node,
        };
      }

      return {
        ...result,
        currentRevision,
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

    try {
      return await Editor.Message.request("scene", "execute-scene-script", {
        name: EXTENSION_NAME,
        method,
        args: [payload ?? {}],
      });
    } catch (error) {
      throw this.normalizeSceneAccessError(error);
    }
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

    try {
      return await Editor.Message.request("scene", "query-node", uuid);
    } catch (error) {
      throw this.normalizeSceneAccessError(error);
    }
  }

  private async queryComponentDump(uuid: string): Promise<RawComponentDump> {
    if (!Editor?.Message?.request) {
      throw new AppError(
        "EDITOR_NOT_READY",
        "Editor.Message.request is unavailable"
      );
    }

    try {
      return await Editor.Message.request("scene", "query-component", uuid);
    } catch (error) {
      throw this.normalizeSceneAccessError(error);
    }
  }

  private async loadPrefabSourceTree(identifier: {
    uuid?: string;
    path?: string;
  }): Promise<PrefabSourceNode> {
    const node = await this.getNode(identifier);
    return this.buildPrefabSourceNode(node);
  }

  private async buildPrefabSourceNode(node: NodeSummary): Promise<PrefabSourceNode> {
    const components = await Promise.all(
      (node.components ?? []).map(async (component) => ({
        type: component.type,
        dump: await this.getRawComponentDump({
          nodeUuid: node.uuid,
          componentType: component.type,
        }),
      }))
    );

    const children = await Promise.all(
      node.children.map((child) => this.buildPrefabSourceNode(child))
    );

    return {
      uuid: node.uuid,
      name: node.name,
      path: node.path,
      active: node.active ?? true,
      position: node.position ?? { x: 0, y: 0, z: 0 },
      rotation: node.rotation ?? { x: 0, y: 0, z: 0 },
      scale: node.scale ?? { x: 1, y: 1, z: 1 },
      components,
      children,
    };
  }

  private serializePrefabTree(root: PrefabSourceNode): {
    prefabJson: unknown[];
    warnings: string[];
    droppedReferences: PrefabDroppedReference[];
  } {
    const records: unknown[] = [];
    const nodeRecordIds = new Map<string, number>();
    const componentRecordIds = new Map<string, number>();
    const pendingCustomScriptSerializations: PendingCustomScriptSerialization[] = [];
    const droppedReferences: PrefabDroppedReference[] = [];
    const appendRecord = (record: Record<string, unknown>): number => {
      const id = records.length;
      records.push(record);
      return id;
    };
    const makeRef = (id: number) => ({ __id__: id });
    const nextFileId = (() => {
      let counter = 0;
      return () => `mcp_${counter++}`;
    })();

    const prefabId = appendRecord({
      __type__: "cc.Prefab",
      _name: root.name,
      _objFlags: 0,
      __editorExtras__: {},
      _native: "",
      data: { __id__: 1 },
      optimizationPolicy: 0,
      persistent: false,
    });

    const serializeNode = (node: PrefabSourceNode, parentId: number | null): number => {
      const nodeRecord: Record<string, unknown> = {
        __type__: "cc.Node",
        _name: node.name,
        _objFlags: 0,
        __editorExtras__: {},
        _parent: parentId === null ? null : makeRef(parentId),
        _children: [],
        _active: node.active,
        _components: [],
        _prefab: null,
        _lpos: this.toVec3(node.position),
        _lrot: this.toQuat(node.rotation),
        _lscale: this.toVec3(node.scale),
        _mobility: 0,
        _layer: 1073741824,
        _euler: this.toVec3(node.rotation),
        _id: "",
      };
      const nodeId = appendRecord(nodeRecord);
      nodeRecordIds.set(node.uuid, nodeId);

      const childIds = node.children.map((child) => serializeNode(child, nodeId));
      nodeRecord._children = childIds.map((id) => makeRef(id));

      const componentIds = node.components
        .map((component) =>
          this.serializePrefabComponent(
            component,
            nodeId,
            appendRecord,
            makeRef,
            nextFileId,
            nodeRecordIds,
            componentRecordIds,
            pendingCustomScriptSerializations
          )
        )
        .flatMap((entry) => entry);
      nodeRecord._components = componentIds
        .filter((entry) => entry.kind === "component")
        .map((entry) => makeRef(entry.id));

      const prefabInfoId = appendRecord({
        __type__: "cc.PrefabInfo",
        root: makeRef(nodeId),
        asset: makeRef(prefabId),
        fileId: nextFileId(),
        instance: null,
        targetOverrides: null,
        nestedPrefabInstanceRoots: null,
      });
      nodeRecord._prefab = makeRef(prefabInfoId);

      return nodeId;
    };

    serializeNode(root, null);
    for (const pending of pendingCustomScriptSerializations) {
      this.serializeCustomScriptFields(
        pending.record,
        pending.value,
        pending.componentType,
        nodeRecordIds,
        componentRecordIds,
        droppedReferences
      );
    }

    const warnings = droppedReferences.length
      ? [
          `Dropped ${droppedReferences.length} script reference(s) that point outside the exported prefab subtree.`,
        ]
      : [];

    return {
      prefabJson: records,
      warnings,
      droppedReferences,
    };
  }

  private serializePrefabComponent(
    component: PrefabSourceComponent,
    nodeId: number,
    appendRecord: (record: Record<string, unknown>) => number,
    makeRef: (id: number) => { __id__: number },
    nextFileId: () => string,
    nodeRecordIds: Map<string, number>,
    componentRecordIds: Map<string, number>,
    pendingCustomScriptSerializations: PendingCustomScriptSerialization[]
  ): Array<{ kind: "component" | "prefab"; id: number }> {
    const value =
      component.dump && typeof component.dump === "object"
        ? ((component.dump as Record<string, unknown>).value as Record<string, unknown> | undefined)
        : undefined;

    const normalizedType = this.normalizePrefabComponentType(component.type);
    if (!value || !normalizedType) {
      return [];
    }

    const componentRecord = this.buildPrefabComponentRecord(
      normalizedType,
      value,
      nodeId,
      appendRecord,
      makeRef,
      component.dump,
      nodeRecordIds,
      componentRecordIds,
      pendingCustomScriptSerializations
    );
    if (!componentRecord) {
      return [];
    }

    const componentId = appendRecord(componentRecord);
    const sourceComponentUuid = this.readStringField(value, "uuid", "");
    if (sourceComponentUuid) {
      componentRecordIds.set(sourceComponentUuid, componentId);
    }
    const compPrefabInfoId = appendRecord({
      __type__: "cc.CompPrefabInfo",
      fileId: nextFileId(),
    });
    componentRecord.__prefab = makeRef(compPrefabInfoId);

    return [
      { kind: "component", id: componentId },
      { kind: "prefab", id: compPrefabInfoId },
    ];
  }

  private buildPrefabComponentRecord(
    normalizedType: string,
    value: Record<string, unknown>,
    nodeId: number,
    appendRecord: (record: Record<string, unknown>) => number,
    makeRef: (id: number) => { __id__: number },
    sourceDump: Record<string, unknown>,
    nodeRecordIds: Map<string, number>,
    componentRecordIds: Map<string, number>,
    pendingCustomScriptSerializations: PendingCustomScriptSerialization[]
  ): Record<string, unknown> | null {
    const serializedType = this.resolvePrefabSerializedComponentType(
      normalizedType,
      sourceDump
    );
    const base: Record<string, unknown> = {
      __type__: serializedType,
      _name: this.readStringField(value, "_name", ""),
      _objFlags: 0,
      __editorExtras__: {},
      node: { __id__: nodeId },
      _enabled: this.readBooleanField(value, "_enabled", true),
      _id: "",
    };

    if (normalizedType === "cc.UITransform") {
      base._contentSize = this.toSize(
        this.readObjectField(value, "_contentSize") ??
          this.readObjectField(value, "contentSize") ?? { width: 100, height: 100 }
      );
      base._anchorPoint = this.toVec2(
        this.readObjectField(value, "_anchorPoint") ??
          this.readObjectField(value, "anchorPoint") ?? { x: 0.5, y: 0.5 }
      );
      return base;
    }

    if (normalizedType === "cc.Sprite") {
      base._customMaterial = this.toAssetRef(
        this.readObjectField(value, "_customMaterial") ??
          this.readObjectField(value, "customMaterial")
      );
      base._srcBlendFactor = this.readNumberField(value, "_srcBlendFactor", 2);
      base._dstBlendFactor = this.readNumberField(value, "_dstBlendFactor", 4);
      base._color = this.toColor(
        this.readObjectField(value, "_color") ??
          this.readObjectField(value, "color") ?? { r: 255, g: 255, b: 255, a: 255 }
      );
      base._spriteFrame = this.toAssetRef(
        this.readObjectField(value, "_spriteFrame") ??
          this.readObjectField(value, "spriteFrame")
      );
      base._type = this.readNumberField(value, "_type", this.readNumberField(value, "type", 0));
      base._fillType = this.readNumberField(value, "_fillType", this.readNumberField(value, "fillType", 0));
      base._sizeMode = this.readNumberField(value, "_sizeMode", this.readNumberField(value, "sizeMode", 0));
      base._fillCenter = this.toVec2(
        this.readObjectField(value, "_fillCenter") ??
          this.readObjectField(value, "fillCenter") ?? { x: 0, y: 0 }
      );
      base._fillStart = this.readNumberField(value, "_fillStart", this.readNumberField(value, "fillStart", 0));
      base._fillRange = this.readNumberField(value, "_fillRange", this.readNumberField(value, "fillRange", 0));
      base._isTrimmedMode = this.readBooleanField(value, "_isTrimmedMode", this.readBooleanField(value, "trim", true));
      base._useGrayscale = this.readBooleanField(value, "_useGrayscale", this.readBooleanField(value, "grayscale", false));
      base._atlas = this.toAssetRef(this.readObjectField(value, "_atlas"));
      return base;
    }

    if (normalizedType === "cc.Label") {
      base._customMaterial = this.toAssetRef(
        this.readObjectField(value, "_customMaterial") ??
          this.readObjectField(value, "customMaterial")
      );
      base._srcBlendFactor = this.readNumberField(value, "_srcBlendFactor", 2);
      base._dstBlendFactor = this.readNumberField(value, "_dstBlendFactor", 4);
      base._color = this.toColor(
        this.readObjectField(value, "_color") ??
          this.readObjectField(value, "color") ?? { r: 255, g: 255, b: 255, a: 255 }
      );
      base._string = this.readStringField(value, "_string", this.readStringField(value, "string", ""));
      base._horizontalAlign = this.readNumberField(
        value,
        "_horizontalAlign",
        this.readNumberField(value, "horizontalAlign", 0)
      );
      base._verticalAlign = this.readNumberField(
        value,
        "_verticalAlign",
        this.readNumberField(value, "verticalAlign", 0)
      );
      base._actualFontSize = this.readNumberField(value, "_actualFontSize", this.readNumberField(value, "fontSize", 20));
      base._fontSize = this.readNumberField(value, "_fontSize", this.readNumberField(value, "fontSize", 20));
      base._fontFamily = this.readStringField(value, "_fontFamily", this.readStringField(value, "fontFamily", "Arial"));
      base._lineHeight = this.readNumberField(value, "_lineHeight", this.readNumberField(value, "lineHeight", 20));
      base._overflow = this.readNumberField(value, "_overflow", this.readNumberField(value, "overflow", 0));
      base._enableWrapText = this.readBooleanField(
        value,
        "_enableWrapText",
        this.readBooleanField(value, "enableWrapText", true)
      );
      base._font = this.toAssetRef(
        this.readObjectField(value, "_font") ?? this.readObjectField(value, "font")
      );
      base._isSystemFontUsed = this.readBooleanField(
        value,
        "_isSystemFontUsed",
        this.readBooleanField(value, "useSystemFont", true)
      );
      base._spacingX = this.readNumberField(value, "_spacingX", this.readNumberField(value, "spacingX", 0));
      base._isItalic = this.readBooleanField(value, "_isItalic", this.readBooleanField(value, "isItalic", false));
      base._isBold = this.readBooleanField(value, "_isBold", this.readBooleanField(value, "isBold", false));
      base._isUnderline = this.readBooleanField(value, "_isUnderline", this.readBooleanField(value, "isUnderline", false));
      base._underlineHeight = this.readNumberField(value, "_underlineHeight", this.readNumberField(value, "underlineHeight", 2));
      base._cacheMode = this.readNumberField(value, "_cacheMode", this.readNumberField(value, "cacheMode", 0));
      base._enableOutline = this.readBooleanField(value, "_enableOutline", this.readBooleanField(value, "enableOutline", false));
      base._outlineColor = this.toColor(
        this.readObjectField(value, "_outlineColor") ??
          this.readObjectField(value, "outlineColor") ?? { r: 0, g: 0, b: 0, a: 255 }
      );
      base._outlineWidth = this.readNumberField(value, "_outlineWidth", this.readNumberField(value, "outlineWidth", 2));
      base._enableShadow = this.readBooleanField(value, "_enableShadow", this.readBooleanField(value, "enableShadow", false));
      base._shadowColor = this.toColor(
        this.readObjectField(value, "_shadowColor") ??
          this.readObjectField(value, "shadowColor") ?? { r: 0, g: 0, b: 0, a: 255 }
      );
      base._shadowOffset = this.toVec2(
        this.readObjectField(value, "_shadowOffset") ??
          this.readObjectField(value, "shadowOffset") ?? { x: 2, y: 2 }
      );
      base._shadowBlur = this.readNumberField(value, "_shadowBlur", this.readNumberField(value, "shadowBlur", 2));
      return base;
    }

    if (normalizedType === "cc.UIOpacity") {
      base._opacity = this.readNumberField(value, "_opacity", 255);
      return base;
    }

    if (normalizedType === "cc.Button") {
      base.clickEvents = this.serializeClickEvents(
        this.readArrayField(value, "clickEvents"),
        appendRecord,
        makeRef
      );
      base._interactable = this.readBooleanField(
        value,
        "_interactable",
        this.readBooleanField(value, "interactable", true)
      );
      base._transition = this.readNumberField(
        value,
        "_transition",
        this.readNumberField(value, "transition", 0)
      );
      base._normalColor = this.toColor(
        this.readObjectField(value, "_normalColor") ??
          this.readObjectField(value, "normalColor") ?? {
            r: 255,
            g: 255,
            b: 255,
            a: 255,
          }
      );
      base._hoverColor = this.toColor(
        this.readObjectField(value, "_hoverColor") ??
          this.readObjectField(value, "hoverColor") ?? {
            r: 211,
            g: 211,
            b: 211,
            a: 255,
          }
      );
      base._pressedColor = this.toColor(
        this.readObjectField(value, "_pressedColor") ??
          this.readObjectField(value, "pressedColor") ?? {
            r: 255,
            g: 255,
            b: 255,
            a: 255,
          }
      );
      base._disabledColor = this.toColor(
        this.readObjectField(value, "_disabledColor") ??
          this.readObjectField(value, "disabledColor") ?? {
            r: 124,
            g: 124,
            b: 124,
            a: 255,
          }
      );
      base._normalSprite = this.toAssetRef(
        this.readObjectField(value, "_normalSprite") ??
          this.readObjectField(value, "normalSprite")
      );
      base._hoverSprite = this.toAssetRef(
        this.readObjectField(value, "_hoverSprite") ??
          this.readObjectField(value, "hoverSprite")
      );
      base._pressedSprite = this.toAssetRef(
        this.readObjectField(value, "_pressedSprite") ??
          this.readObjectField(value, "pressedSprite")
      );
      base._disabledSprite = this.toAssetRef(
        this.readObjectField(value, "_disabledSprite") ??
          this.readObjectField(value, "disabledSprite")
      );
      base._duration = this.readNumberField(
        value,
        "_duration",
        this.readNumberField(value, "duration", 0.1)
      );
      base._zoomScale = this.readNumberField(
        value,
        "_zoomScale",
        this.readNumberField(value, "zoomScale", 1.2)
      );
      base._target = this.toNodeValueRef(
        this.readObjectField(value, "_target") ??
          this.readObjectField(value, "target"),
        nodeId
      );
      return base;
    }

    if (normalizedType === "cc.Widget") {
      base._alignFlags = this.readNumberField(
        value,
        "_alignFlags",
        this.readNumberField(value, "alignFlags", 0)
      );
      base._target = this.toWidgetTargetRef(
        this.readObjectField(value, "_target") ??
          this.readObjectField(value, "target")
      );
      base._left = this.readNumberField(
        value,
        "_left",
        this.readNumberField(value, "left", 0)
      );
      base._right = this.readNumberField(
        value,
        "_right",
        this.readNumberField(value, "right", 0)
      );
      base._top = this.readNumberField(
        value,
        "_top",
        this.readNumberField(value, "top", 0)
      );
      base._bottom = this.readNumberField(
        value,
        "_bottom",
        this.readNumberField(value, "bottom", 0)
      );
      base._horizontalCenter = this.readNumberField(
        value,
        "_horizontalCenter",
        this.readNumberField(value, "horizontalCenter", 0)
      );
      base._verticalCenter = this.readNumberField(
        value,
        "_verticalCenter",
        this.readNumberField(value, "verticalCenter", 0)
      );
      base._isAbsLeft = this.readBooleanField(
        value,
        "_isAbsLeft",
        this.readBooleanField(value, "isAbsoluteLeft", true)
      );
      base._isAbsRight = this.readBooleanField(
        value,
        "_isAbsRight",
        this.readBooleanField(value, "isAbsoluteRight", true)
      );
      base._isAbsTop = this.readBooleanField(
        value,
        "_isAbsTop",
        this.readBooleanField(value, "isAbsoluteTop", true)
      );
      base._isAbsBottom = this.readBooleanField(
        value,
        "_isAbsBottom",
        this.readBooleanField(value, "isAbsoluteBottom", true)
      );
      base._isAbsHorizontalCenter = this.readBooleanField(
        value,
        "_isAbsHorizontalCenter",
        this.readBooleanField(value, "isAbsoluteHorizontalCenter", true)
      );
      base._isAbsVerticalCenter = this.readBooleanField(
        value,
        "_isAbsVerticalCenter",
        this.readBooleanField(value, "isAbsoluteVerticalCenter", true)
      );
      base._originalWidth = this.readNumberField(value, "_originalWidth", 0);
      base._originalHeight = this.readNumberField(value, "_originalHeight", 0);
      base._alignMode = this.readNumberField(
        value,
        "_alignMode",
        this.readNumberField(value, "alignMode", 2)
      );
      base._lockFlags = this.readNumberField(value, "_lockFlags", 0);
      return base;
    }

    if (this.isCustomScriptComponent(sourceDump, normalizedType)) {
      pendingCustomScriptSerializations.push({
        record: base,
        value,
        componentType: serializedType,
      });
      return base;
    }

    return null;
  }

  private normalizePrefabComponentType(componentType: string): string | null {
    const normalized = componentType.trim();
    if (!normalized) {
      return null;
    }

    if (normalized.startsWith("cc.")) {
      return normalized;
    }

    if (/^[A-Z][A-Za-z0-9]*$/.test(normalized)) {
      return `cc.${normalized}`;
    }

    return normalized;
  }

  private resolvePrefabSerializedComponentType(
    normalizedType: string,
    sourceDump: Record<string, unknown>
  ): string {
    const cid =
      typeof sourceDump.cid === "string" && sourceDump.cid.trim()
        ? sourceDump.cid.trim()
        : null;
    if (cid) {
      return cid;
    }

    return normalizedType;
  }

  private isCustomScriptComponent(
    sourceDump: Record<string, unknown>,
    normalizedType: string
  ): boolean {
    if (typeof sourceDump.cid === "string" && sourceDump.cid.trim()) {
      return true;
    }

    const sourceValue = sourceDump.value;
    if (
      !sourceValue ||
      typeof sourceValue !== "object" ||
      Array.isArray(sourceValue)
    ) {
      return false;
    }

    return Boolean(
      this.readAssetUuid(
        (sourceValue as Record<string, unknown>)["__scriptAsset"]
      )
    );
  }

  private readStringField(
    value: Record<string, unknown>,
    key: string,
    fallback: string
  ): string {
    const field = this.readFieldValue(value[key]);
    return typeof field === "string" ? field : fallback;
  }

  private readNumberField(
    value: Record<string, unknown>,
    key: string,
    fallback: number
  ): number {
    const field = this.readFieldValue(value[key]);
    return typeof field === "number" && Number.isFinite(field) ? field : fallback;
  }

  private readBooleanField(
    value: Record<string, unknown>,
    key: string,
    fallback: boolean
  ): boolean {
    const field = this.readFieldValue(value[key]);
    return typeof field === "boolean" ? field : fallback;
  }

  private readObjectField(
    value: Record<string, unknown>,
    key: string
  ): Record<string, unknown> | null {
    const field = this.readFieldValue(value[key]);
    return field && typeof field === "object" && !Array.isArray(field)
      ? (field as Record<string, unknown>)
      : null;
  }

  private readArrayField(value: Record<string, unknown>, key: string): unknown[] {
    const field = this.readFieldValue(value[key]);
    return Array.isArray(field) ? field : [];
  }

  private readFieldRecord(
    value: Record<string, unknown>,
    key: string
  ): Record<string, unknown> | null {
    const field = value[key];
    return field && typeof field === "object" && !Array.isArray(field)
      ? (field as Record<string, unknown>)
      : null;
  }

  private readFieldValue(field: unknown): unknown {
    if (!field || typeof field !== "object" || Array.isArray(field)) {
      return field;
    }

    const record = field as Record<string, unknown>;
    return "value" in record ? record.value : field;
  }

  private readAssetUuid(field: unknown): string | null {
    const value = this.readFieldValue(field);
    if (!value || typeof value !== "object" || Array.isArray(value)) {
      return null;
    }

    const uuid = (value as Record<string, unknown>).uuid;
    return typeof uuid === "string" && uuid.trim() ? uuid.trim() : null;
  }

  private toVec3(value: { x?: unknown; y?: unknown; z?: unknown }): Record<string, unknown> {
    return {
      __type__: "cc.Vec3",
      x: typeof value.x === "number" ? value.x : 0,
      y: typeof value.y === "number" ? value.y : 0,
      z: typeof value.z === "number" ? value.z : 0,
    };
  }

  private toVec2(value: { x?: unknown; y?: unknown }): Record<string, unknown> {
    return {
      __type__: "cc.Vec2",
      x: typeof value.x === "number" ? value.x : 0,
      y: typeof value.y === "number" ? value.y : 0,
    };
  }

  private toSize(value: { width?: unknown; height?: unknown }): Record<string, unknown> {
    return {
      __type__: "cc.Size",
      width: typeof value.width === "number" ? value.width : 0,
      height: typeof value.height === "number" ? value.height : 0,
    };
  }

  private toColor(value: {
    r?: unknown;
    g?: unknown;
    b?: unknown;
    a?: unknown;
  }): Record<string, unknown> {
    return {
      __type__: "cc.Color",
      r: typeof value.r === "number" ? value.r : 255,
      g: typeof value.g === "number" ? value.g : 255,
      b: typeof value.b === "number" ? value.b : 255,
      a: typeof value.a === "number" ? value.a : 255,
    };
  }

  private toQuat(value: {
    x?: unknown;
    y?: unknown;
    z?: unknown;
  }): Record<string, unknown> {
    const x = typeof value.x === "number" ? value.x : 0;
    const y = typeof value.y === "number" ? value.y : 0;
    const z = typeof value.z === "number" ? value.z : 0;
    return {
      __type__: "cc.Quat",
      x,
      y,
      z,
      w: 1,
    };
  }

  private toAssetRef(value: Record<string, unknown> | null): Record<string, unknown> | null {
    const uuid = value ? this.readAssetUuid({ value }) : null;
    if (!uuid) {
      return null;
    }

    const type =
      value && typeof value.type === "string" ? value.type : undefined;
    return {
      __uuid__: uuid,
      ...(type ? { __expectedType__: type } : {}),
    };
  }

  private toNodeValueRef(
    value: Record<string, unknown> | null,
    fallbackNodeId: number
  ): Record<string, unknown> {
    const uuid = value ? this.readAssetUuid({ value }) : null;
    if (!uuid) {
      return { __id__: fallbackNodeId };
    }

    return { __id__: fallbackNodeId };
  }

  private serializeCustomScriptFields(
    record: Record<string, unknown>,
    value: Record<string, unknown>,
    componentType: string,
    nodeRecordIds: Map<string, number>,
    componentRecordIds: Map<string, number>,
    droppedReferences: PrefabDroppedReference[]
  ): void {
    const internalKeys = new Set([
      "uuid",
      "name",
      "enabled",
      "_name",
      "_objFlags",
      "__scriptAsset",
      "node",
      "_enabled",
    ]);

    for (const key of Object.keys(value)) {
      if (internalKeys.has(key)) {
        continue;
      }

      const fieldRecord = this.readFieldRecord(value, key);
      if (!fieldRecord) {
        continue;
      }

      if (key.startsWith("_") && fieldRecord.visible === false) {
        continue;
      }

      const serializedValue = this.serializeCustomScriptFieldValue(
        key,
        componentType,
        fieldRecord,
        nodeRecordIds,
        componentRecordIds,
        droppedReferences
      );
      if (serializedValue !== undefined) {
        record[key] = serializedValue;
      }
    }
  }

  private serializeCustomScriptFieldValue(
    fieldName: string,
    componentType: string,
    fieldRecord: Record<string, unknown>,
    nodeRecordIds: Map<string, number>,
    componentRecordIds: Map<string, number>,
    droppedReferences: PrefabDroppedReference[]
  ): unknown {
    const value = this.readFieldValue(fieldRecord);
    if (
      value === null ||
      value === undefined ||
      typeof value === "string" ||
      typeof value === "number" ||
      typeof value === "boolean"
    ) {
      return value;
    }

    if (Array.isArray(value)) {
      return value
        .map((entry, index) =>
          this.serializeCustomScriptFieldValue(
            `${fieldName}[${index}]`,
            componentType,
            this.isFieldRecordLike(entry)
              ? (entry as Record<string, unknown>)
              : this.buildNestedFieldRecord(fieldRecord, entry),
            nodeRecordIds,
            componentRecordIds,
            droppedReferences
          )
        )
        .filter((entry) => entry !== undefined);
    }

    if (typeof value !== "object") {
      return undefined;
    }

    const expectedType =
      typeof fieldRecord.type === "string" ? fieldRecord.type : undefined;
    const extendsList = Array.isArray(fieldRecord.extends)
      ? fieldRecord.extends.filter(
          (entry): entry is string => typeof entry === "string"
        )
      : [];
    const uuid = this.readAssetUuid(fieldRecord);

    if (uuid) {
      if (expectedType === "cc.Node") {
        const nodeId = nodeRecordIds.get(uuid);
        if (nodeId === undefined) {
          droppedReferences.push({
            componentType,
            field: fieldName,
            referenceKind: "node",
            targetUuid: uuid,
            reason: "outside_prefab_scope",
          });
        }
        return nodeId === undefined ? null : { __id__: nodeId };
      }

      if (extendsList.includes("cc.Component")) {
        const componentId = componentRecordIds.get(uuid);
        if (componentId === undefined) {
          droppedReferences.push({
            componentType,
            field: fieldName,
            referenceKind: "component",
            targetUuid: uuid,
            reason: "outside_prefab_scope",
          });
        }
        return componentId === undefined ? null : { __id__: componentId };
      }

      if (extendsList.includes("cc.Asset")) {
        return {
          __uuid__: uuid,
          ...(expectedType ? { __expectedType__: expectedType } : {}),
        };
      }
    }

    if (expectedType === "cc.Vec2") {
      return this.toVec2(value as { x?: unknown; y?: unknown });
    }

    if (expectedType === "cc.Vec3") {
      return this.toVec3(value as { x?: unknown; y?: unknown; z?: unknown });
    }

    if (expectedType === "cc.Color") {
      return this.toColor(value as {
        r?: unknown;
        g?: unknown;
        b?: unknown;
        a?: unknown;
      });
    }

    if (expectedType === "cc.Size") {
      return this.toSize(value as { width?: unknown; height?: unknown });
    }

    const serializedObject = this.serializePlainCustomObject(
      fieldName,
      componentType,
      value as Record<string, unknown>,
      nodeRecordIds,
      componentRecordIds,
      droppedReferences
    );
    if (serializedObject !== undefined) {
      return serializedObject;
    }

    return undefined;
  }

  private serializePlainCustomObject(
    fieldName: string,
    componentType: string,
    value: Record<string, unknown>,
    nodeRecordIds: Map<string, number>,
    componentRecordIds: Map<string, number>,
    droppedReferences: PrefabDroppedReference[]
  ): Record<string, unknown> | undefined {
    const result: Record<string, unknown> = {};
    let hasSerializedField = false;

    for (const [key, entry] of Object.entries(value)) {
      const childRecord = this.isFieldRecordLike(entry)
        ? (entry as Record<string, unknown>)
        : { value: entry };
      const serializedValue = this.serializeCustomScriptFieldValue(
        `${fieldName}.${key}`,
        componentType,
        childRecord,
        nodeRecordIds,
        componentRecordIds,
        droppedReferences
      );
      if (serializedValue !== undefined) {
        result[key] = serializedValue;
        hasSerializedField = true;
      }
    }

    return hasSerializedField ? result : undefined;
  }

  private buildNestedFieldRecord(
    parentFieldRecord: Record<string, unknown>,
    entry: unknown
  ): Record<string, unknown> {
    const nested: Record<string, unknown> = { value: entry };
    if (typeof parentFieldRecord.type === "string") {
      nested.type = this.normalizeCollectionElementType(parentFieldRecord.type);
    }
    if (Array.isArray(parentFieldRecord.extends)) {
      nested.extends = parentFieldRecord.extends;
    }
    return nested;
  }

  private normalizeCollectionElementType(type: string): string {
    const trimmed = type.trim();
    if (!trimmed) {
      return trimmed;
    }

    if (trimmed.endsWith("[]")) {
      return trimmed.slice(0, -2).trim();
    }

    const arrayMatch = trimmed.match(/^Array<(.+)>$/);
    if (arrayMatch) {
      return arrayMatch[1].trim();
    }

    return trimmed;
  }

  private isFieldRecordLike(value: unknown): boolean {
    if (!value || typeof value !== "object" || Array.isArray(value)) {
      return false;
    }

    const record = value as Record<string, unknown>;
    return (
      "value" in record ||
      "type" in record ||
      "extends" in record ||
      "readonly" in record ||
      "visible" in record
    );
  }

  private toWidgetTargetRef(
    value: Record<string, unknown> | null
  ): Record<string, unknown> | null {
    const uuid = value ? this.readAssetUuid({ value }) : null;
    if (!uuid) {
      return null;
    }

    return { __uuid__: uuid };
  }

  private serializeClickEvents(
    entries: unknown[],
    appendRecord: (record: Record<string, unknown>) => number,
    makeRef: (id: number) => { __id__: number }
  ): Array<{ __id__: number }> {
    const result: Array<{ __id__: number }> = [];
    for (const entry of entries) {
      const eventValue = this.readFieldValue(entry);
      if (!eventValue || typeof eventValue !== "object" || Array.isArray(eventValue)) {
        continue;
      }

      const record = eventValue as Record<string, unknown>;
      const target = this.readObjectField(record, "target");
      const targetUuid = target ? this.readAssetUuid({ value: target }) : null;
      const clickEventId = appendRecord({
        __type__: "cc.ClickEvent",
        target: targetUuid ? { __uuid__: targetUuid } : null,
        component: this.readStringField(record, "component", ""),
        _componentId: this.readStringField(record, "_componentId", ""),
        handler: this.readStringField(record, "handler", ""),
        customEventData: this.readStringField(record, "customEventData", ""),
      });
      result.push(makeRef(clickEventId));
    }

    return result;
  }

  private async resolveSceneUrl(identifier: {
    sceneUrl?: string;
    sceneUuid?: string;
  }): Promise<string> {
    const sceneUrl = identifier.sceneUrl?.trim();
    if (sceneUrl) {
      await this.ensureSceneAssetExists(sceneUrl);
      return sceneUrl;
    }

    const sceneUuid = identifier.sceneUuid?.trim();
    if (!sceneUuid) {
      throw new AppError(
        "INVALID_ARGUMENT",
        "sceneUrl or sceneUuid is required"
      );
    }

    if (!Editor?.Message?.request) {
      throw new AppError(
        "EDITOR_NOT_READY",
        "Editor.Message.request is unavailable"
      );
    }

    try {
      const resolved = await Editor.Message.request(
        "asset-db",
        "query-url",
        sceneUuid
      );
      if (typeof resolved !== "string" || !resolved.trim()) {
        throw new AppError(
          "INVALID_ARGUMENT",
          `Scene asset url was not found for uuid "${sceneUuid}"`
        );
      }

      return resolved.trim();
    } catch (error) {
      throw this.normalizeSceneAccessError(error);
    }
  }

  private async ensureSceneAssetExists(sceneUrl: string): Promise<void> {
    if (!Editor?.Message?.request) {
      throw new AppError(
        "EDITOR_NOT_READY",
        "Editor.Message.request is unavailable"
      );
    }

    try {
      const info = await Editor.Message.request(
        "asset-db",
        "query-asset-info",
        sceneUrl
      );
      if (!info || typeof info !== "object") {
        throw new AppError(
          "INVALID_ARGUMENT",
          `Scene asset "${sceneUrl}" was not found`
        );
      }
    } catch (error) {
      if (error instanceof AppError) {
        throw error;
      }

      throw new AppError(
        "INVALID_ARGUMENT",
        `Scene asset "${sceneUrl}" was not found`,
        {
          reason: `The requested scene asset could not be resolved.`,
          context: {
            sceneUrl,
          },
          suggestion:
            "Use a valid db://assets/...scene path or resolve the scene asset first.",
        }
      );
    }
  }

  private normalizeSceneAccessError(error: unknown): unknown {
    if (error instanceof AppError) {
      return error;
    }

    const message = error instanceof Error ? error.message : String(error);
    if (
      message.includes("currentState") ||
      message.includes("No active scene is loaded")
    ) {
      return new AppError(
        "NO_ACTIVE_SCENE",
        "No active scene is loaded",
        {
          reason:
            "The editor did not expose an active scene state for this request.",
          context: {
            originalMessage: message,
          },
          suggestion: "Open a scene in Cocos Creator and retry the tool call.",
        }
      );
    }

    return error;
  }

  private getNodePropertyDump(
    nodeDump: RawNodeDump,
    property: "name" | "active" | "position" | "rotation" | "scale"
  ): RawPropertyDump {
    return nodeDump[property];
  }

  private resolveComponentPropertyTarget(
    nodeDump: RawNodeDump,
    componentUuid: string,
    componentType: string,
    property: string
  ): { path: string; dump: RawPropertyDump } {
    const componentIndex = this.resolveComponentIndex(
      nodeDump,
      componentUuid,
      componentType
    );
    const segments = this.parsePropertyPath(property);
    if (segments.length === 0) {
      throw new AppError(
        "INVALID_ARGUMENT",
        "Component property path must not be empty"
      );
    }

    let dump = this.readDumpAtPath(
      nodeDump,
      `__comps__.${componentIndex}.value.${segments[0]}`
    );
    for (const segment of segments.slice(1)) {
      dump = this.resolveNestedDumpSegment(dump, segment, property);
    }

    return {
      path: `__comps__.${componentIndex}.${property}`,
      dump,
    };
  }

  private parsePropertyPath(property: string): string[] {
    return property
      .split(".")
      .map((entry) => entry.trim())
      .filter(Boolean);
  }

  private resolveNestedDumpSegment(
    currentDump: RawPropertyDump,
    segment: string,
    fullProperty: string
  ): RawPropertyDump {
    if (currentDump.isArray || Array.isArray(currentDump.value)) {
      const index = Number(segment);
      if (!Number.isInteger(index) || index < 0) {
        throw new AppError(
          "INVALID_ARGUMENT",
          `Property path "${fullProperty}" requires a numeric array index at segment "${segment}"`
        );
      }

      const entries = Array.isArray(currentDump.value) ? currentDump.value : [];
      const existing = entries[index];
      if (existing && typeof existing === "object") {
        return existing as RawPropertyDump;
      }

      const template = this.readCollectionElementTemplate(currentDump);
      if (template) {
        return this.cloneDump(template);
      }
    }

    const value = currentDump.value;
    if (value && typeof value === "object" && !Array.isArray(value)) {
      const nested = (value as Record<string, unknown>)[segment];
      if (nested && typeof nested === "object") {
        return nested as RawPropertyDump;
      }
    }

    throw new AppError(
      "INVALID_ARGUMENT",
      `Property dump was not found at nested segment "${segment}" for path "${fullProperty}"`
    );
  }

  private readCollectionElementTemplate(
    dump: RawPropertyDump
  ): RawPropertyDump | null {
    const explicit = dump.elementTypeData;
    if (explicit && typeof explicit === "object") {
      return explicit as RawPropertyDump;
    }

    if (Array.isArray(dump.value)) {
      const firstObject = dump.value.find(
        (entry) => entry && typeof entry === "object"
      );
      if (firstObject && typeof firstObject === "object") {
        return firstObject as RawPropertyDump;
      }
    }

    return null;
  }

  private resolveComponentIndex(
    nodeDump: RawNodeDump,
    componentUuid: string,
    componentType: string
  ): number {
    const components = Array.isArray(nodeDump.__comps__) ? nodeDump.__comps__ : [];
    const componentIndex = components.findIndex((component) => {
      const uuidValue = this.readOptionalDumpValue(component, "value.uuid.value");
      if (typeof uuidValue === "string" && uuidValue === componentUuid) {
        return true;
      }

      return this.matchesComponentType(component, componentType);
    });

    if (componentIndex >= 0) {
      return componentIndex;
    }

    throw new AppError(
      "INVALID_ARGUMENT",
      `Component "${componentType}" was not found on node`
    );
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

  private matchesComponentType(
    component: RawPropertyDump,
    componentType: string
  ): boolean {
    const normalized = componentType.split(".").filter(Boolean).at(-1);
    const candidates = this.collectComponentTypeCandidates(component);

    return candidates.some((candidate) => {
      if (candidate === componentType || candidate === normalized) {
        return true;
      }

      return (
        Boolean(normalized) &&
        (candidate.endsWith(`.${normalized}`) ||
          candidate.endsWith(`/${normalized}`))
      );
    });
  }

  private readOptionalDumpValue(root: unknown, path: string): unknown {
    try {
      return this.readDumpAtPath(root, path).value;
    } catch {
      return undefined;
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

  private buildUpdatedPropertyDump(
    propertyDump: RawPropertyDump,
    value: unknown
  ): RawPropertyDump {
    const nextDump = this.cloneDump(propertyDump);
    nextDump.value = this.encodeValueForDump(nextDump, value);
    return nextDump;
  }

  private encodeValueForDump(templateDump: RawPropertyDump, value: unknown): unknown {
    if (templateDump.isArray || Array.isArray(templateDump.value)) {
      if (!Array.isArray(value)) {
        throw new AppError(
          "INVALID_ARGUMENT",
          `Expected an array value for property type "${templateDump.type ?? "array"}"`
        );
      }

      const elementTemplate = this.readCollectionElementTemplate(templateDump);
      if (!elementTemplate) {
        return value;
      }

      return value.map((entry) =>
        this.buildCollectionElementDump(elementTemplate, entry)
      );
    }

    if (
      value &&
      typeof value === "object" &&
      !Array.isArray(value) &&
      templateDump.value &&
      typeof templateDump.value === "object" &&
      !Array.isArray(templateDump.value) &&
      this.isStructuredFieldRecordMap(
        templateDump.value as Record<string, unknown>
      )
    ) {
      const templateFields = templateDump.value as Record<string, unknown>;
      const inputFields = value as Record<string, unknown>;
      const result: Record<string, unknown> = {};

      for (const [key, templateField] of Object.entries(templateFields)) {
        if (this.isFieldRecordLike(templateField)) {
          const nextField = this.cloneDump(templateField as RawPropertyDump);
          if (Object.prototype.hasOwnProperty.call(inputFields, key)) {
            nextField.value = this.encodeValueForDump(nextField, inputFields[key]);
          }
          result[key] = nextField;
          continue;
        }

        if (Object.prototype.hasOwnProperty.call(inputFields, key)) {
          result[key] = inputFields[key];
        } else {
          result[key] = templateField;
        }
      }

      for (const [key, inputField] of Object.entries(inputFields)) {
        if (!(key in result)) {
          result[key] = inputField;
        }
      }

      return result;
    }

    return value;
  }

  private buildCollectionElementDump(
    elementTemplate: RawPropertyDump,
    value: unknown
  ): RawPropertyDump {
    const nextElement = this.cloneDump(elementTemplate);
    nextElement.value = this.encodeValueForDump(nextElement, value);
    return nextElement;
  }

  private isStructuredFieldRecordMap(
    value: Record<string, unknown>
  ): boolean {
    const entries = Object.values(value);
    return entries.length > 0 && entries.every((entry) => this.isFieldRecordLike(entry));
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

  private async touchNode(uuid: string): Promise<void> {
    const nodeDump = await this.queryNodeDump(uuid);
    const propertyDump = this.getNodePropertyDump(nodeDump, "active");
    const nextDump = this.cloneDump(propertyDump);

    await Editor.Message.request("scene", "set-property", {
      uuid,
      path: propertyDump.path ?? "active",
      dump: nextDump,
    });
  }

  private readSelectionUuids(value: unknown): string[] | null {
    if (Array.isArray(value)) {
      return value.filter((entry): entry is string => typeof entry === "string");
    }

    if (typeof value === "string" && value.trim()) {
      return [value];
    }

    return null;
  }
}
