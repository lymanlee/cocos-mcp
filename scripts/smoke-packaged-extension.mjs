import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const repoRoot = path.resolve(__dirname, "..");
const packagedMain = path.join(
  repoRoot,
  "artifacts",
  "cocos-mcp-extension",
  "dist",
  "main.js"
);

const require = createRequire(import.meta.url);
const mod = require(packagedMain);

if (typeof mod.load !== "function") {
  throw new Error("Packaged extension is missing load()");
}

if (!mod.methods || typeof mod.methods.getServerStatus !== "function") {
  throw new Error("Packaged extension is missing methods.getServerStatus()");
}

console.log("Packaged extension module loaded successfully.");
