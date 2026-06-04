import type { ProjectInfo } from "@cocos-mcp/shared";

export class ProjectContextService {
  getProjectInfo(): ProjectInfo {
    const projectPath = Editor?.Project?.path ?? "";
    const editorVersion = Editor?.App?.version ?? "unknown";
    const parts = String(projectPath).split(/[\\/]/).filter(Boolean);
    const projectName = parts.at(-1) ?? "unknown-project";

    return {
      projectName,
      projectPath,
      editorVersion,
    };
  }
}
