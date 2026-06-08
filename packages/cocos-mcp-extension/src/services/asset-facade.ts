import {
  AppError,
  type AssetDeleteResult,
  type AssetFindResult,
  type AssetImportResult,
  type AssetOpenResult,
  type AssetSummary,
  type PrefabCreateResult,
  type ScriptCreateResult,
  type ScriptFindResult,
  type ScriptSummary,
} from "@cocos-mcp/shared";

type RawAssetInfo = {
  uuid?: string;
  url?: string;
  name?: string;
  importer?: string;
  file?: string;
  path?: string;
  type?: string;
  ctor?: string;
  source?: string;
  [key: string]: unknown;
};

export interface AssetFacade {
  findAssets(request: {
    pattern?: string;
    importer?: string;
    assetType?: string;
    exact?: boolean;
    maxResults?: number;
  }): Promise<AssetFindResult>;
  openAsset(request: {
    url?: string;
    uuid?: string;
  }): Promise<AssetOpenResult>;
  resolveAsset(request: {
    url?: string;
    uuid?: string;
  }): Promise<AssetSummary>;
  findScripts(request: {
    pattern?: string;
    exact?: boolean;
    maxResults?: number;
  }): Promise<ScriptFindResult>;
  resolveScript(request: {
    url?: string;
    uuid?: string;
  }): Promise<ScriptSummary>;
  createScript(request: {
    scriptUrl?: string;
    scriptPath?: string;
    className?: string;
    overwrite?: boolean;
    openAfterCreate?: boolean;
    template?: "component";
  }): Promise<ScriptCreateResult>;
  importAsset(request: {
    sourcePath: string;
    targetUrl?: string;
    targetFolder?: string;
    overwrite?: boolean;
  }): Promise<AssetImportResult>;
  deleteAsset(request: {
    url?: string;
    uuid?: string;
  }): Promise<AssetDeleteResult>;
  createPrefab(request: {
    prefabUrl?: string;
    prefabPath?: string;
    prefabName?: string;
    prefabJson: unknown;
    sourceNode: {
      uuid: string;
      path: string;
      name: string;
    };
    overwrite?: boolean;
    openAfterCreate?: boolean;
  }): Promise<PrefabCreateResult>;
}

export class CocosAssetFacade implements AssetFacade {
  async findAssets(request: {
    pattern?: string;
    importer?: string;
    assetType?: string;
    exact?: boolean;
    maxResults?: number;
  }): Promise<AssetFindResult> {
    if (!Editor?.Message?.request) {
      throw new AppError(
        "EDITOR_NOT_READY",
        "Editor.Message.request is unavailable"
      );
    }

    const pattern = request.pattern?.trim();
    const importer = request.importer?.trim();
    const assetType = request.assetType?.trim();
    const exact = request.exact ?? false;
    const maxResults = Math.max(1, Math.floor(request.maxResults ?? 20));

    const query: Record<string, unknown> = {
      pattern: "db://assets/**",
    };
    if (assetType) {
      query.ccType = assetType;
    }

    try {
      const raw = await Editor.Message.request("asset-db", "query-assets", query);
      const entries = Array.isArray(raw) ? raw : [];
      const filtered = entries
        .map((entry) => this.toAssetSummary(entry))
        .filter((entry): entry is AssetSummary => Boolean(entry))
        .filter((entry) => entry.url.startsWith("db://assets/"))
        .filter((entry) =>
          this.matchesAssetQuery(entry, {
            pattern,
            importer,
            assetType,
            exact,
          })
        )
        .slice(0, maxResults);

      return {
        matches: filtered,
      };
    } catch (error) {
      throw this.normalizeAssetError(error);
    }
  }

  async openAsset(request: {
    url?: string;
    uuid?: string;
  }): Promise<AssetOpenResult> {
    if (!Editor?.Message?.request) {
      throw new AppError(
        "EDITOR_NOT_READY",
        "Editor.Message.request is unavailable"
      );
    }

    const asset = await this.resolveAsset(request);
    try {
      await Editor.Message.request("asset-db", "open-asset", asset.uuid);
      return {
        uuid: asset.uuid,
        url: asset.url,
        opened: true,
      };
    } catch (error) {
      throw this.normalizeAssetError(error);
    }
  }

  async resolveAsset(request: {
    url?: string;
    uuid?: string;
  }): Promise<AssetSummary> {
    const url = request.url?.trim();
    const uuid = request.uuid?.trim();

    if (!url && !uuid) {
      throw new AppError("INVALID_ARGUMENT", "url or uuid is required");
    }

    if (!Editor?.Message?.request) {
      throw new AppError(
        "EDITOR_NOT_READY",
        "Editor.Message.request is unavailable"
      );
    }

    try {
      const raw = await Editor.Message.request(
        "asset-db",
        "query-asset-info",
        url || uuid
      );
      const summary = this.toAssetSummary(raw);
      if (!summary) {
        throw new AppError("INVALID_ARGUMENT", "Asset was not found");
      }

      return summary;
    } catch (error) {
      if (error instanceof AppError) {
        throw error;
      }

      throw new AppError("INVALID_ARGUMENT", "Asset was not found", {
        reason: "The requested asset could not be resolved.",
        context: {
          url,
          uuid,
        },
        suggestion: "Use asset_find first or provide a valid asset url or uuid.",
      });
    }
  }

  async findScripts(request: {
    pattern?: string;
    exact?: boolean;
    maxResults?: number;
  }): Promise<ScriptFindResult> {
    const result = await this.findAssets({
      importer: "typescript",
      maxResults: Math.max(1, Math.floor(request.maxResults ?? 20)) * 3,
    });
    const pattern = request.pattern?.trim().toLowerCase();
    const exact = request.exact ?? false;

    const matches = result.matches
      .map((asset) => this.toScriptSummary(asset))
      .filter((entry): entry is ScriptSummary => Boolean(entry))
      .filter((entry) => {
        if (!pattern) {
          return true;
        }

        const candidates = [
          entry.name,
          entry.url,
          entry.path,
          entry.className,
        ]
          .filter((value): value is string => typeof value === "string")
          .map((value) => value.toLowerCase());

        return candidates.some((candidate) =>
          exact ? candidate === pattern : candidate.includes(pattern)
        );
      })
      .slice(0, Math.max(1, Math.floor(request.maxResults ?? 20)));

    return {
      matches,
    };
  }

  async resolveScript(request: {
    url?: string;
    uuid?: string;
  }): Promise<ScriptSummary> {
    const asset = await this.resolveAsset(request);
    const summary = this.toScriptSummary(asset);
    if (!summary) {
      throw new AppError(
        "INVALID_ARGUMENT",
        "Resolved asset is not a TypeScript script asset",
        {
          reason: `Resolved asset "${asset.url}" is not a supported script asset.`,
          context: {
            uuid: asset.uuid,
            url: asset.url,
            importer: asset.importer,
            type: asset.type,
          },
          suggestion:
            "Use script_find first or provide a valid TypeScript script asset url or uuid.",
        }
      );
    }

    return summary;
  }

  async createScript(request: {
    scriptUrl?: string;
    scriptPath?: string;
    className?: string;
    overwrite?: boolean;
    openAfterCreate?: boolean;
    template?: "component";
  }): Promise<ScriptCreateResult> {
    if (!Editor?.Message?.request) {
      throw new AppError(
        "EDITOR_NOT_READY",
        "Editor.Message.request is unavailable"
      );
    }

    const normalizedUrl = this.normalizeScriptTargetUrl({
      scriptUrl: request.scriptUrl,
      scriptPath: request.scriptPath,
    });
    const className = this.resolveRequestedClassName(
      request.className,
      this.deriveAssetName(normalizedUrl)
    );
    const content = this.buildComponentScriptTemplate(className);

    try {
      await Editor.Message.request(
        "asset-db",
        "create-asset",
        normalizedUrl,
        content,
        {
          overwrite: request.overwrite ?? false,
          rename: !(request.overwrite ?? false),
        }
      );
      await Editor.Message.request("asset-db", "refresh-asset", normalizedUrl);
      const script = await this.resolveScript({ url: normalizedUrl });

      if (script.className !== className) {
        throw new AppError(
          "INVALID_ARGUMENT",
          `Created script class "${script.className}" does not match requested class "${className}"`,
          {
            reason:
              "The generated script file was created, but the resolved attach-ready class name did not match the expected class.",
            context: {
              requestedClassName: className,
              resolvedClassName: script.className,
              scriptUrl: normalizedUrl,
            },
            suggestion:
              "Use a file name and class name that match, then retry script_create.",
          }
        );
      }

      const openAfterCreate = request.openAfterCreate ?? false;
      if (openAfterCreate) {
        await this.openAsset({ url: script.url });
      }

      return {
        script,
        created: true,
        overwritten: request.overwrite ?? false,
        opened: openAfterCreate,
      };
    } catch (error) {
      if (error instanceof AppError) {
        throw error;
      }

      throw new AppError("INVALID_ARGUMENT", "Failed to create script asset", {
        reason: "The requested script asset could not be created.",
        context: {
          scriptUrl: normalizedUrl,
          className,
          overwrite: request.overwrite ?? false,
        },
        suggestion:
          "Check whether the target script path is valid and whether overwrite should be enabled.",
      });
    }
  }

  async importAsset(request: {
    sourcePath: string;
    targetUrl?: string;
    targetFolder?: string;
    overwrite?: boolean;
  }): Promise<AssetImportResult> {
    if (!Editor?.Message?.request) {
      throw new AppError(
        "EDITOR_NOT_READY",
        "Editor.Message.request is unavailable"
      );
    }

    const sourcePath = request.sourcePath?.trim();
    if (!sourcePath) {
      throw new AppError("INVALID_ARGUMENT", "sourcePath is required");
    }

    const targetUrl = this.normalizeImportTargetUrl({
      sourcePath,
      targetUrl: request.targetUrl,
      targetFolder: request.targetFolder,
    });

    try {
      await Editor.Message.request("asset-db", "import-asset", sourcePath, targetUrl, {
        overwrite: request.overwrite ?? false,
        rename: !(request.overwrite ?? false),
      });
      await Editor.Message.request("asset-db", "refresh-asset", targetUrl);
      const asset = await this.resolveAsset({ url: targetUrl });

      return {
        asset,
        sourcePath,
        targetUrl,
        imported: true,
        overwritten: request.overwrite ?? false,
      };
    } catch (error) {
      if (error instanceof AppError) {
        throw error;
      }

      throw new AppError("INVALID_ARGUMENT", "Failed to import asset", {
        reason: "The source file could not be imported into the project assets.",
        context: {
          sourcePath,
          targetUrl,
          overwrite: request.overwrite ?? false,
        },
        suggestion:
          "Check that the sourcePath exists and the target asset url points inside db://assets/.",
      });
    }
  }

  async deleteAsset(request: {
    url?: string;
    uuid?: string;
  }): Promise<AssetDeleteResult> {
    if (!Editor?.Message?.request) {
      throw new AppError(
        "EDITOR_NOT_READY",
        "Editor.Message.request is unavailable"
      );
    }

    const asset = await this.resolveAsset(request);

    try {
      await Editor.Message.request("asset-db", "delete-asset", asset.url);
      await Editor.Message.request("asset-db", "refresh-asset", "db://assets");
      return {
        url: asset.url,
        deleted: true,
      };
    } catch (error) {
      if (error instanceof AppError) {
        throw error;
      }

      throw new AppError("INVALID_ARGUMENT", "Failed to delete asset", {
        reason: "The requested asset could not be deleted from the project.",
        context: {
          url: asset.url,
          uuid: asset.uuid,
        },
        suggestion:
          "Check that the asset exists in db://assets/ and is not locked by the editor.",
      });
    }
  }

  async createPrefab(request: {
    prefabUrl?: string;
    prefabPath?: string;
    prefabName?: string;
    prefabJson: unknown;
    sourceNode: {
      uuid: string;
      path: string;
      name: string;
    };
    overwrite?: boolean;
    openAfterCreate?: boolean;
  }): Promise<PrefabCreateResult> {
    if (!Editor?.Message?.request) {
      throw new AppError(
        "EDITOR_NOT_READY",
        "Editor.Message.request is unavailable"
      );
    }

    const prefabUrl = this.normalizePrefabTargetUrl({
      prefabUrl: request.prefabUrl,
      prefabPath: request.prefabPath,
      prefabName: request.prefabName,
    });
    const prefabContent = JSON.stringify(request.prefabJson, null, 2);

    try {
      await Editor.Message.request("asset-db", "create-asset", prefabUrl, prefabContent, {
        overwrite: request.overwrite ?? false,
        rename: !(request.overwrite ?? false),
      });
      await Editor.Message.request("asset-db", "refresh-asset", prefabUrl);
      const prefab = await this.resolveAsset({ url: prefabUrl });

      const openAfterCreate = request.openAfterCreate ?? false;
      if (openAfterCreate) {
        await this.openAsset({ url: prefab.url });
      }

      return {
        prefab,
        sourceNode: request.sourceNode,
        created: true,
        overwritten: request.overwrite ?? false,
        opened: openAfterCreate,
      };
    } catch (error) {
      if (error instanceof AppError) {
        throw error;
      }

      throw new AppError("INVALID_ARGUMENT", "Failed to create prefab asset", {
        reason: "The prefab asset could not be created from the generated prefab data.",
        context: {
          prefabUrl,
          sourceNode: request.sourceNode,
          overwrite: request.overwrite ?? false,
        },
        suggestion:
          "Check that the prefab path is valid and the source node can be serialized as a prefab.",
      });
    }
  }

  private matchesAssetQuery(
    asset: AssetSummary,
    query: {
      pattern?: string;
      importer?: string;
      assetType?: string;
      exact: boolean;
    }
  ): boolean {
    if (query.importer) {
      const importer = asset.importer?.toLowerCase() ?? "";
      if (importer !== query.importer.toLowerCase()) {
        return false;
      }
    }

    if (query.assetType) {
      const type = asset.type?.toLowerCase() ?? "";
      if (type !== query.assetType.toLowerCase()) {
        return false;
      }
    }

    if (!query.pattern) {
      return true;
    }

    const pattern = query.pattern.toLowerCase();
    const candidates = [asset.name, asset.url, asset.path]
      .filter((value): value is string => typeof value === "string")
      .map((value) => value.toLowerCase());

    return candidates.some((candidate) =>
      query.exact ? candidate === pattern : candidate.includes(pattern)
    );
  }

  private toAssetSummary(value: unknown): AssetSummary | null {
    if (!value || typeof value !== "object") {
      return null;
    }

    const record = value as RawAssetInfo;
    const uuid = typeof record.uuid === "string" ? record.uuid.trim() : "";
    const url = typeof record.url === "string" ? record.url.trim() : "";
    if (!uuid || !url) {
      return null;
    }

    const name =
      typeof record.name === "string" && record.name.trim()
        ? record.name.trim()
        : this.deriveAssetName(url);

    return {
      uuid,
      name,
      url,
      path:
        typeof record.file === "string"
          ? record.file
          : typeof record.path === "string"
            ? record.path
            : undefined,
      importer:
        typeof record.importer === "string" ? record.importer : undefined,
      type:
        typeof record.type === "string"
          ? record.type
          : typeof record.ctor === "string"
            ? record.ctor
            : undefined,
    };
  }

  private deriveAssetName(url: string): string {
    const normalized = url.replace(/^db:\/\/assets\//, "");
    const parts = normalized.split("/");
    return parts.at(-1) ?? normalized;
  }

  private toScriptSummary(asset: AssetSummary): ScriptSummary | null {
    if (asset.importer?.toLowerCase() !== "typescript") {
      return null;
    }

    const className = this.deriveScriptClassName(asset.name);
    if (!className) {
      return null;
    }

    return {
      uuid: asset.uuid,
      name: asset.name,
      url: asset.url,
      path: asset.path,
      className,
    };
  }

  private deriveScriptClassName(name: string): string {
    return name.replace(/\.(ts|js)$/i, "").trim();
  }

  private normalizeScriptTargetUrl(request: {
    scriptUrl?: string;
    scriptPath?: string;
  }): string {
    const url = request.scriptUrl?.trim();
    const scriptPath = request.scriptPath?.trim();

    const normalized = url
      ? url
      : scriptPath
        ? `db://assets/${scriptPath.replace(/^\/+/, "")}`
        : "";

    if (!normalized) {
      throw new AppError(
        "INVALID_ARGUMENT",
        "scriptUrl or scriptPath is required"
      );
    }

    if (!normalized.startsWith("db://assets/")) {
      throw new AppError(
        "INVALID_ARGUMENT",
        "Scripts must be created under db://assets/"
      );
    }

    if (!normalized.toLowerCase().endsWith(".ts")) {
      throw new AppError(
        "INVALID_ARGUMENT",
        "Scripts must use a .ts extension"
      );
    }

    return normalized;
  }

  private resolveRequestedClassName(
    requested: string | undefined,
    fileName: string
  ): string {
    const raw = requested?.trim() || this.deriveScriptClassName(fileName);
    if (!raw) {
      throw new AppError("INVALID_ARGUMENT", "Unable to derive script className");
    }

    if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(raw)) {
      throw new AppError(
        "INVALID_ARGUMENT",
        "className must be a valid TypeScript identifier"
      );
    }

    return raw;
  }

  private buildComponentScriptTemplate(className: string): string {
    return `import { _decorator, Component } from 'cc';
const { ccclass } = _decorator;

@ccclass('${className}')
export class ${className} extends Component {
  start() {}

  update(_deltaTime: number) {}
}
`;
  }

  private normalizeImportTargetUrl(request: {
    sourcePath: string;
    targetUrl?: string;
    targetFolder?: string;
  }): string {
    const explicitTargetUrl = request.targetUrl?.trim();
    if (explicitTargetUrl) {
      this.assertProjectAssetUrl(explicitTargetUrl);
      return explicitTargetUrl;
    }

    const targetFolder = request.targetFolder?.trim();
    const fileName = request.sourcePath.split(/[\\/]/).filter(Boolean).at(-1);
    if (!fileName) {
      throw new AppError(
        "INVALID_ARGUMENT",
        "Unable to derive file name from sourcePath"
      );
    }

    const folderUrl = targetFolder
      ? targetFolder.startsWith("db://")
        ? targetFolder
        : `db://assets/${targetFolder.replace(/^\/+/, "")}`
      : "db://assets";
    this.assertProjectAssetUrl(folderUrl);

    return `${folderUrl.replace(/\/+$/, "")}/${fileName}`;
  }

  private assertProjectAssetUrl(url: string): void {
    if (!url.startsWith("db://assets/") && url !== "db://assets") {
      throw new AppError(
        "INVALID_ARGUMENT",
        "Target asset url must be under db://assets/"
      );
    }
  }

  private normalizePrefabTargetUrl(request: {
    prefabUrl?: string;
    prefabPath?: string;
    prefabName?: string;
  }): string {
    const prefabUrl = request.prefabUrl?.trim();
    if (prefabUrl) {
      this.assertProjectAssetUrl(prefabUrl);
      if (!prefabUrl.toLowerCase().endsWith(".prefab")) {
        throw new AppError(
          "INVALID_ARGUMENT",
          "Prefab assets must use a .prefab extension"
        );
      }

      return prefabUrl;
    }

    const prefabPath = request.prefabPath?.trim();
    const prefabName = request.prefabName?.trim();
    const normalizedName = prefabName
      ? prefabName.endsWith(".prefab")
        ? prefabName
        : `${prefabName}.prefab`
      : "";

    if (prefabPath) {
      const base = prefabPath.startsWith("db://")
        ? prefabPath
        : `db://assets/${prefabPath.replace(/^\/+/, "")}`;
      this.assertProjectAssetUrl(base);
      return base.toLowerCase().endsWith(".prefab")
        ? base
        : `${base.replace(/\/+$/, "")}/${normalizedName || "NewPrefab.prefab"}`;
    }

    if (!normalizedName) {
      throw new AppError(
        "INVALID_ARGUMENT",
        "prefabUrl or prefabPath/prefabName is required"
      );
    }

    return `db://assets/${normalizedName}`;
  }

  private normalizeAssetError(error: unknown): unknown {
    if (error instanceof AppError) {
      return error;
    }

    return error;
  }
}
