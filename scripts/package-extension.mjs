import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { execFile } from "node:child_process";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const repoRoot = path.resolve(__dirname, "..");
const sharedDir = path.join(repoRoot, "packages", "shared");
const extensionDir = path.join(repoRoot, "packages", "cocos-mcp-extension");
const artifactRoot = path.join(repoRoot, "artifacts");
const releaseDir = path.join(artifactRoot, "cocos-mcp-extension");
const bundledSharedDir = path.join(
  releaseDir,
  "node_modules",
  "@cocos-mcp",
  "shared"
);

async function rmrf(target) {
  await fs.rm(target, { recursive: true, force: true });
}

async function copyTree(from, to) {
  await fs.mkdir(path.dirname(to), { recursive: true });
  await fs.cp(from, to, { recursive: true });
}

async function buildWorkspace() {
  await execFileAsync("npm", ["run", "build"], {
    cwd: repoRoot,
  });
}

async function writeBundledSharedPackage() {
  const sharedPkg = JSON.parse(
    await fs.readFile(path.join(sharedDir, "package.json"), "utf8")
  );

  const runtimePkg = {
    name: sharedPkg.name,
    version: sharedPkg.version,
    private: true,
    main: "dist/index.js",
    types: "dist/index.d.ts",
  };

  await fs.mkdir(bundledSharedDir, { recursive: true });
  await fs.writeFile(
    path.join(bundledSharedDir, "package.json"),
    `${JSON.stringify(runtimePkg, null, 2)}\n`,
    "utf8"
  );
  await copyTree(
    path.join(sharedDir, "dist"),
    path.join(bundledSharedDir, "dist")
  );
}

async function packageExtension() {
  await buildWorkspace();
  await rmrf(releaseDir);
  await fs.mkdir(artifactRoot, { recursive: true });

  await copyTree(path.join(extensionDir, "dist"), path.join(releaseDir, "dist"));
  await fs.copyFile(
    path.join(extensionDir, "package.json"),
    path.join(releaseDir, "package.json")
  );

  await writeBundledSharedPackage();

  const readme = [
    "# Packaged Cocos MCP Extension",
    "",
    "Copy this folder into your Cocos Creator project's `extensions/` directory.",
    "",
    "Contents:",
    "- `package.json`",
    "- `dist/`",
    "- bundled runtime dependency at `node_modules/@cocos-mcp/shared`",
    "",
    "After copying:",
    "1. Restart or refresh Cocos Creator",
    "2. Verify the extension loads",
    "3. Call the `start-server` extension message or rely on `load()` auto-start",
    "",
  ].join("\n");

  await fs.writeFile(path.join(releaseDir, "README.md"), readme, "utf8");
}

await packageExtension();
console.log(`Packaged extension to ${releaseDir}`);
