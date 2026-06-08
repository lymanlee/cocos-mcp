export type FeatureKey =
  | "server.start"
  | "debug.read"
  | "editor.read"
  | "project.read"
  | "project.write"
  | "scene.read"
  | "scene.write"
  | "component.read"
  | "component.write";

export interface EntitlementSnapshot {
  mode: "development" | "licensed";
  plan: "dev" | "free" | "pro" | "team" | "enterprise";
  features: FeatureKey[];
  expiresAt?: string;
  graceUntil?: string;
}
