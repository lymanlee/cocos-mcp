import {
  AppError,
  type EntitlementSnapshot,
  type FeatureKey,
} from "@cocos-mcp/shared";

export interface EntitlementGate {
  getSnapshot(): Promise<EntitlementSnapshot>;
  assertFeature(feature: FeatureKey): Promise<void>;
  hasFeature(feature: FeatureKey): Promise<boolean>;
}

export class DevelopmentEntitlementGate implements EntitlementGate {
  private readonly snapshot: EntitlementSnapshot = {
    mode: "development",
    plan: "dev",
    features: [
      "server.start",
      "editor.read",
      "project.read",
      "project.write",
      "scene.read",
      "scene.write",
      "component.read",
      "component.write",
    ],
  };

  async getSnapshot(): Promise<EntitlementSnapshot> {
    return this.snapshot;
  }

  async assertFeature(feature: FeatureKey): Promise<void> {
    if (!(await this.hasFeature(feature))) {
      throw new AppError(
        "PERMISSION_DENIED",
        `Feature "${feature}" is not enabled`
      );
    }
  }

  async hasFeature(feature: FeatureKey): Promise<boolean> {
    return this.snapshot.features.includes(feature);
  }
}
