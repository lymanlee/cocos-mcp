import http from "node:http";

function usage() {
  console.error(
    "Usage: node scripts/smoke-v2.mjs [--host=127.0.0.1] [--port=3000] [--node-path=Canvas] [--component-type=cc.Widget]"
  );
  process.exit(2);
}

const args = process.argv.slice(2);
let host = "127.0.0.1";
let port = 3000;
let nodePath = "";
let componentType = "";

for (const arg of args) {
  if (arg.startsWith("--host=")) {
    host = arg.slice("--host=".length);
    continue;
  }

  if (arg.startsWith("--port=")) {
    port = Number(arg.slice("--port=".length));
    continue;
  }

  if (arg.startsWith("--node-path=")) {
    nodePath = arg.slice("--node-path=".length);
    continue;
  }

  if (arg.startsWith("--component-type=")) {
    componentType = arg.slice("--component-type=".length);
    continue;
  }

  usage();
}

async function postJson(body) {
  return new Promise((resolve, reject) => {
    const payload = JSON.stringify(body);
    const req = http.request(
      {
        host,
        port,
        path: "/mcp",
        method: "POST",
        headers: {
          "content-type": "application/json",
          "content-length": Buffer.byteLength(payload),
        },
        timeout: 5000,
      },
      (res) => {
        let raw = "";
        res.setEncoding("utf8");
        res.on("data", (chunk) => {
          raw += chunk;
        });
        res.on("end", () => {
          try {
            resolve({
              statusCode: res.statusCode,
              body: JSON.parse(raw),
            });
          } catch (error) {
            reject(
              new Error(
                `Invalid JSON response for ${body.method}: ${String(error)}`
              )
            );
          }
        });
      }
    );

    req.on("error", reject);
    req.on("timeout", () => {
      req.destroy(new Error(`Request timed out for ${body.method}`));
    });
    req.write(payload);
    req.end();
  });
}

async function callTool(name, args = {}, id = 1) {
  const response = await postJson({
    jsonrpc: "2.0",
    id,
    method: "tools/call",
    params: {
      name,
      arguments: args,
    },
  });

  if (response.statusCode !== 200) {
    throw new Error(`${name} returned HTTP ${response.statusCode}`);
  }

  if (response.body.error) {
    throw new Error(`${name} failed: ${response.body.error.message}`);
  }

  return response.body.result;
}

function requireToolNames(tools, expectedNames) {
  const actualNames = new Set(
    (tools ?? []).map((tool) => (typeof tool.name === "string" ? tool.name : ""))
  );

  for (const name of expectedNames) {
    if (!actualNames.has(name)) {
      throw new Error(`Missing expected tool: ${name}`);
    }
  }
}

function printStep(label, detail) {
  console.log(`[ok] ${label}: ${detail}`);
}

function assert(condition, message) {
  if (!condition) {
    throw new Error(message);
  }
}

function resolveLikelyHandlerComponentType(nodeGetResult, preferredType) {
  if (typeof preferredType === "string" && preferredType.trim()) {
    return preferredType.trim();
  }

  const components = Array.isArray(nodeGetResult?.structuredContent?.components)
    ? nodeGetResult.structuredContent.components
    : [];
  const ignoredTypes = new Set([
    "UITransform",
    "Sprite",
    "Button",
    "Toggle",
    "ToggleContainer",
    "Label",
    "Widget",
    "Camera",
  ]);
  const customComponent = components.find(
    (component) =>
      typeof component?.type === "string" && !ignoredTypes.has(component.type)
  );

  return customComponent?.type;
}

const initialize = await postJson({
  jsonrpc: "2.0",
  id: 1,
  method: "initialize",
  params: {
    protocolVersion: "2025-11-25",
    capabilities: {},
    clientInfo: {
      name: "cocos-mcp-v2-smoke",
      version: "0.1.0",
    },
  },
});

if (initialize.statusCode !== 200 || initialize.body.error) {
  throw new Error("initialize failed");
}
printStep(
  "initialize",
  `${initialize.body.result.serverInfo.name}@${initialize.body.result.serverInfo.version}`
);

const toolsList = await postJson({
  jsonrpc: "2.0",
  id: 2,
  method: "tools/list",
  params: {},
});

if (toolsList.statusCode !== 200 || toolsList.body.error) {
  throw new Error("tools/list failed");
}

requireToolNames(toolsList.body.result.tools, [
  "editor_status",
  "scene_status",
  "selection_get",
  "scene_save",
  "node_find",
  "node_get",
  "scene_tree",
  "component_schema",
  "node_create",
  "node_update",
  "node_move",
  "node_delete",
  "component_add",
  "component_update",
  "component_remove",
  "component_event_list",
  "component_event_bind",
  "component_event_unbind",
  "scene_snapshot",
  "node_snapshot",
  "scene_validate",
]);
printStep("tools/list", `${toolsList.body.result.tools.length} tools visible`);

const editorStatus = await callTool("editor_status", {}, 3);
printStep(
  "editor_status",
  `${editorStatus.structuredContent?.projectName ?? "unknown"} (${editorStatus.structuredContent?.editorVersion ?? "unknown"})`
);

const sceneStatus = await callTool("scene_status", {}, 4);
printStep(
  "scene_status",
  `${sceneStatus.structuredContent?.sceneName ?? "unknown"}@${sceneStatus.structuredContent?.revision ?? "unknown"}`
);

const selection = await callTool("selection_get", {}, 4.5);
assert(
  typeof selection.structuredContent?.count === "number" &&
    Array.isArray(selection.structuredContent?.nodes),
  "selection_get should return count and nodes"
);
printStep("selection_get", `${selection.structuredContent?.count ?? 0} selected`);

await callTool("scene_tree", {}, 5);
printStep("scene_tree", "hierarchy available");

const sceneSnapshot = await callTool("scene_snapshot", {}, 6);
assert(
  sceneSnapshot.structuredContent?.view === "standard",
  "scene_snapshot should default to standard view"
);
assert(
  sceneSnapshot.structuredContent?.maxDepth === 2,
  "scene_snapshot should default to maxDepth=2"
);
assert(
  sceneSnapshot.structuredContent?.includeComponents === false,
  "scene_snapshot should default to includeComponents=false"
);
printStep("scene_snapshot", "bounded default snapshot available");

await callTool("scene_validate", { mode: "hierarchy" }, 7);
printStep("scene_validate", "hierarchy validation available");

if (componentType) {
  await callTool("component_schema", { componentType }, 8);
  printStep("component_schema", componentType);
}

if (nodePath) {
  const nodeFind = await callTool(
    "node_find",
    { path: nodePath, exact: true, maxResults: 1 },
    9
  );
  assert(
    Array.isArray(nodeFind.structuredContent?.matches) &&
      nodeFind.structuredContent.matches.length >= 1,
    `node_find should return at least one match for ${nodePath}`
  );
  printStep("node_find", nodePath);

  const nodeGet = await callTool("node_get", { target: { path: nodePath } }, 10);
  assert(
    nodeGet.structuredContent?.type === "cc.Node",
    `node_get brief should include type for ${nodePath}`
  );
  assert(
    typeof nodeGet.structuredContent?.childCount === "number",
    `node_get brief should include childCount for ${nodePath}`
  );
  assert(
    !("position" in (nodeGet.structuredContent ?? {})),
    `node_get brief should not include position for ${nodePath}`
  );
  printStep("node_get brief", nodePath);

  const buttonMatches = await callTool(
    "node_find",
    { componentType: "cc.Button", maxResults: 1 },
    10.5
  );
  if (
    Array.isArray(buttonMatches.structuredContent?.matches) &&
    buttonMatches.structuredContent.matches.length > 0
  ) {
    const buttonPath = buttonMatches.structuredContent.matches[0].path;
    const eventList = await callTool(
      "component_event_list",
      { target: { path: buttonPath } },
      10.6
    );
    assert(
      Array.isArray(eventList.structuredContent?.bindings),
      "component_event_list should return bindings"
    );
    assert(
      eventList.structuredContent?.view === "brief",
      "component_event_list should default to brief view"
    );
    assert(
      typeof eventList.structuredContent?.count === "number",
      "component_event_list should include count"
    );
    if ((eventList.structuredContent?.bindings?.length ?? 0) > 0) {
      const firstBinding = eventList.structuredContent.bindings[0];
      assert(
        !("target" in firstBinding),
        "component_event_list brief should not return nested target objects"
      );
      assert(
        "targetPath" in firstBinding,
        "component_event_list brief should return targetPath"
      );
    }
    printStep("component_event_list", buttonPath);

    const buttonEventListStandard = await callTool(
      "component_event_list",
      {
        target: { path: buttonPath },
        view: "standard",
      },
      10.7
    );
    const baseBindingCount =
      buttonEventListStandard.structuredContent?.count ?? 0;
    const firstBindingTargetPath =
      buttonEventListStandard.structuredContent?.bindings?.[0]?.target?.path;
    const firstBindingComponentType =
      buttonEventListStandard.structuredContent?.bindings?.[0]?.componentType;
    const firstBindingHandlerMethod =
      buttonEventListStandard.structuredContent?.bindings?.[0]?.handlerMethod;

    if (firstBindingTargetPath && firstBindingHandlerMethod) {
      const handlerTargetNode = await callTool(
        "node_get",
        {
          target: { path: firstBindingTargetPath },
          view: "detail",
        },
        10.75
      );
      const handlerComponentType = resolveLikelyHandlerComponentType(
        handlerTargetNode,
        firstBindingComponentType
      );
      assert(
        typeof handlerComponentType === "string" && handlerComponentType.length > 0,
        "component_event_bind batch preview smoke could not resolve handlerComponentType"
      );

      const batchBindPreview = await callTool(
        "component_event_bind",
        {
          target: { path: buttonPath },
          componentType: "cc.Button",
          eventName: "click",
          bindings: [
            {
              handlerTarget: { path: firstBindingTargetPath },
              handlerComponentType,
              handlerMethod: firstBindingHandlerMethod,
              customEventData: "smoke-batch-A",
            },
            {
              handlerTarget: { path: firstBindingTargetPath },
              handlerComponentType,
              handlerMethod: firstBindingHandlerMethod,
              customEventData: "smoke-batch-B",
            },
          ],
          preview: true,
        },
        10.8
      );
      const previewBindings = batchBindPreview.structuredContent?.bindings ?? [];
      assert(
        previewBindings.length === baseBindingCount + 2,
        "component_event_bind batch preview should return cumulative bindings"
      );
      assert(
        previewBindings.at(-2)?.customEventData === "smoke-batch-A" &&
          previewBindings.at(-1)?.customEventData === "smoke-batch-B",
        "component_event_bind batch preview should preserve per-binding customEventData"
      );
      printStep(
        "component_event_bind batch preview",
        `${buttonPath} cumulative bindings`
      );
    }
  }

  const sceneTree = await callTool("scene_tree", { view: "brief" }, 11);
  const firstRoot = sceneTree.structuredContent?.roots?.[0];
  assert(
    firstRoot && typeof firstRoot.childCount === "number",
    "scene_tree brief should include childCount on root nodes"
  );
  assert(
    !("position" in firstRoot),
    "scene_tree brief should not include position on root nodes"
  );
  printStep("scene_tree brief", "summary fields available");

  const nodeSnapshot = await callTool(
    "node_snapshot",
    {
      target: { path: nodePath },
    },
    12
  );
  assert(
    nodeSnapshot.structuredContent?.view === "standard",
    `node_snapshot should default to standard view for ${nodePath}`
  );
  assert(
    nodeSnapshot.structuredContent?.maxDepth === 2,
    `node_snapshot should default to maxDepth=2 for ${nodePath}`
  );
  assert(
    nodeSnapshot.structuredContent?.includeComponents === false,
    `node_snapshot should default to includeComponents=false for ${nodePath}`
  );
  assert(
    nodeSnapshot.structuredContent?.node?.path === nodePath ||
      nodeSnapshot.structuredContent?.node?.path?.endsWith(`/${nodePath}`),
    `node_snapshot should return wrapped node content for ${nodePath}`
  );
  printStep("node_snapshot", nodePath);

  await callTool(
    "node_update",
    {
      target: { path: nodePath },
      props: {
        active: true,
      },
      preview: true,
    },
      13
  );
  printStep("node_update preview", `${nodePath} active=true`);

  if (componentType) {
    const filteredFind = await callTool(
      "node_find",
      {
        path: nodePath,
        exact: true,
        maxResults: 1,
        componentType,
      },
      14
    );
    assert(
      Array.isArray(filteredFind.structuredContent?.matches) &&
        filteredFind.structuredContent.matches.length >= 1,
      `node_find componentType filter should match ${nodePath} with ${componentType}`
    );
    printStep("node_find componentType", `${componentType} on ${nodePath}`);

    await callTool(
      "component_update",
      {
        target: { path: nodePath },
        componentType,
        props: {
          enabled: false,
        },
        preview: true,
      },
      15
    );
    printStep(
      "component_update preview",
      `${componentType}.enabled on ${nodePath}`
    );

    await callTool(
      "component_remove",
      {
        target: { path: nodePath },
        componentType,
        preview: true,
      },
      16
    );
    printStep("component_remove preview", `${componentType} on ${nodePath}`);
  }
}

printStep("smoke:v2", "completed");
