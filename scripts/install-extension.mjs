import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { execFile } from "node:child_process";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const repoRoot = path.resolve(__dirname, "..");
const releaseDir = path.join(repoRoot, "artifacts", "cocos-mcp-extension");

function parseTargetArg(argv) {
  for (const entry of argv) {
    if (entry.startsWith("--target=")) {
      return entry.slice("--target=".length);
    }
  }

  return "";
}

async function ensurePackaged() {
  await execFileAsync("npm", ["run", "package:extension"], {
    cwd: repoRoot,
  });
}

async function installExtension(targetProjectPath) {
  if (!targetProjectPath) {
    throw new Error("Missing required argument: --target=/absolute/path/to/project");
  }

  const targetDir = path.join(targetProjectPath, "extensions", "cocos-mcp-extension");
  await fs.mkdir(path.dirname(targetDir), { recursive: true });
  await fs.rm(targetDir, { recursive: true, force: true });
  await fs.cp(releaseDir, targetDir, { recursive: true });
  return targetDir;
}

await ensurePackaged();
const target = parseTargetArg(process.argv.slice(2));
const installedTo = await installExtension(target);
console.log(`Installed extension to ${installedTo}`);
