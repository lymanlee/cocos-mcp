# Tool Spec V2

## Goal

Define the stable V2 MCP tool surface for Cocos Creator 3.8.8 before runtime
refactoring begins.

This document is the implementation contract for:

- tool naming
- tool grouping
- request and response shape
- default payload size rules
- recommended AI call sequences

All future runtime work should align with this document and the rules in
[docs/tool-governance.md](/Users/lymanli/Documents/CocosMCP/docs/tool-governance.md:1).

## V2 Public Tool Set

The V2 public surface is intentionally explicit and flat.

### Context

- `editor_status`
- `scene_status`
- `selection_get`
- `scene_save`

### Query

- `node_find`
- `node_get`
- `scene_tree`
- `component_schema`

### Node Mutation

- `node_create`
- `node_update`
- `node_move`
- `node_delete`

### Component Mutation

- `component_add`
- `component_update`
- `component_remove`

### Snapshot And Validation

- `scene_snapshot`
- `node_snapshot`
- `scene_validate`

Total: `18` public tools.

## Planned First Domain Pack

The first post-core domain pack should likely be `ui-pack`.

Reason:

- UI editing tasks are frequent in real editor usage
- several UI workflows involve structured references that are not ideal fits for
  generic component property writes
- semantic UI tools can lower token cost and improve write success rate

Initial candidate tools:

- `component_event_list`
- `component_event_bind`
- `component_event_unbind`
  - should support both index-based unbind and handler-selector unbind

Initial target workflow:

- bind and manage:
  - `cc.Button.clickEvents`
  - `cc.Toggle.checkEvents`

These are intentionally not part of the core V2 `18` tools, but they should be
treated as the next implementation priority.

`component_event_list` should default to `view=brief` and return compact
binding summaries suitable for target confirmation or unbind selection.

## Shared Conventions

## Shared Selector

All node and component tools should converge on the same selector model.

```json
{
  "target": {
    "uuid": "optional",
    "path": "optional",
    "name": "optional"
  }
}
```

Rules:

- `uuid` is highest priority when present
- `path` is next priority
- `name` is lowest priority and may produce ambiguity
- tools that require a unique target must fail on ambiguous `name` matches

Future-compatible extension points:

- `ref`
- `parent`
- `index`

## Shared Read Modes

All read tools that return scene objects should support:

```json
{
  "view": "brief | standard | detail"
}
```

Defaults:

- default is `brief`
- `brief` is the optimized AI mode
- `brief` should return summary-only fields such as `uuid`, `name`, `path`,
  `type`, and `childCount`
- `brief` should not return transforms or component payloads unless a tool
  explicitly requires them
- `detail` must only be used when explicitly needed

## Shared Mutation Envelope

All write tools should support:

```json
{
  "preview": true,
  "expectedRevision": 12,
  "idempotencyKey": "optional"
}
```

Rules:

- `preview=true` is the safe default
- `preview=false` requires `expectedRevision`
- all apply-mode writes must advance the scene revision
- same tool + same `idempotencyKey` + same normalized apply payload must replay
  the original apply result
- same tool + same `idempotencyKey` + different normalized apply payload must
  fail with `IDEMPOTENCY_CONFLICT`
- current runtime retention is in-memory per embedded server instance, capped to
  recent apply requests

## Shared Mutation Result

All write tools should return:

```json
{
  "ok": true,
  "preview": false,
  "currentRevision": 12,
  "nextRevision": 13,
  "appliedRevision": 13,
  "changeSummary": ["..."],
  "warnings": []
}
```

Optional payload fields may include:

- `node`
- `component`
- `created`
- `deleted`

## Shared Response Size Rules

Default behavior for all public tools:

- return concise `content.text`
- keep `structuredContent` small by default
- do not return raw editor dumps
- do not return entire scene trees unless explicitly requested
- cap search results unless `maxResults` is provided

## Tool Definitions

## 1. `editor_status`

### Responsibility

Return current editor, server, project, and capability status.

### Input

```json
{}
```

### Structured output

```json
{
  "editorVersion": "3.8.8",
  "projectName": "example-project",
  "projectPath": "/absolute/path",
  "transport": {
    "running": true,
    "host": "127.0.0.1",
    "port": 3000
  },
  "capabilities": [
    "scene.read",
    "scene.write",
    "component.read",
    "component.write"
  ]
}
```

### Notes

- this is the recommended first call for a new session

## 2. `scene_status`

### Responsibility

Return active scene identity and write state.

### Input

```json
{}
```

### Structured output

```json
{
  "sceneName": "game",
  "sceneUuid": "optional",
  "revision": 12,
  "dirty": false,
  "rootCount": 1
}
```

## 3. `scene_save`

### Responsibility

Save the active scene when dirty.

### Input

```json
{}
```

### Structured output

```json
{
  "saved": true,
  "dirtyBefore": true,
  "dirtyAfter": false,
  "revision": 12,
  "strategy": "save-scene"
}
```

## 3A. `selection_get`

### Responsibility

Return the current editor node selection in a compact summary form.

### Input

```json
{}
```

### Structured output

```json
{
  "count": 1,
  "nodes": [
    {
      "uuid": "node-uuid",
      "name": "Canvas",
      "path": "game/Canvas",
      "type": "cc.Node",
      "childCount": 4
    }
  ]
}
```

### Notes

- this is a context shortcut, not a replacement for `node_find`
- the tool should return an empty list when nothing is selected

## 4. `node_find`

### Responsibility

Locate nodes with a short result list.

### Input

```json
{
  "uuid": "optional",
  "path": "optional",
  "name": "optional",
  "parentPath": "optional",
  "componentType": "optional",
  "exact": false,
  "maxResults": 10
}
```

### Structured output

```json
{
  "matches": [
    {
      "uuid": "node-uuid",
      "name": "StartButton",
      "path": "Canvas/Panel/StartButton",
      "type": "cc.Node",
      "childCount": 0,
      "active": true
    }
  ]
}
```

### Notes

- `maxResults` should default to `10`
- this should be preferred over loading the full tree

## 5. `node_get`

### Responsibility

Read one node by selector.

### Input

```json
{
  "target": {
    "uuid": "optional",
    "path": "optional",
    "name": "optional"
  },
  "view": "brief",
  "includeComponents": true
}
```

### Structured output

`brief`:

```json
{
  "uuid": "node-uuid",
  "name": "StartButton",
  "path": "Canvas/Panel/StartButton",
  "type": "cc.Node",
  "childCount": 0
}
```

### Notes

- `includeComponents` should default to `false` in `brief`
- `standard` and `detail` are the escalation path for transforms and components
- children are excluded unless `view=detail`

## 6. `scene_tree`

### Responsibility

Return a bounded hierarchy tree.

### Input

```json
{
  "rootPath": "optional",
  "depth": 2,
  "includeComponents": false,
  "view": "brief"
}
```

### Structured output

```json
{
  "roots": [
    {
      "uuid": "root-uuid",
      "name": "Canvas",
      "path": "Canvas",
      "type": "cc.Node",
      "childCount": 4,
      "children": []
    }
  ]
}
```

### Notes

- default `depth` should be small and may be smaller in `brief`
- this is not the default discovery entrypoint

## 7. `component_schema`

### Responsibility

Describe a component's writable fields and value conventions.

### Input

```json
{
  "componentType": "cc.Widget"
}
```

### Structured output

```json
{
  "componentType": "cc.Widget",
  "fields": [
    {
      "name": "enabled",
      "type": "boolean",
      "writable": true
    },
    {
      "name": "top",
      "type": "number",
      "writable": true
    }
  ],
  "examples": [
    {
      "field": "enabled",
      "value": false
    }
  ]
}
```

### Notes

- this tool exists to reduce property guessing
- it is a critical prerequisite for reliable component writes

## 8. `node_create`

### Responsibility

Create a child node under a parent.

### Input

```json
{
  "parent": {
    "uuid": "optional",
    "path": "optional",
    "name": "optional"
  },
  "name": "NewNode",
  "nodeType": "empty",
  "preview": true,
  "expectedRevision": 12,
  "idempotencyKey": "optional"
}
```

### Structured output

- shared mutation result
- include created node summary when applied or previewed

## 9. `node_update`

### Responsibility

Apply multiple node property changes in one call.

### Input

```json
{
  "target": {
    "uuid": "optional",
    "path": "optional",
    "name": "optional"
  },
  "props": {
    "name": "optional",
    "active": true,
    "position": { "x": 0, "y": 0, "z": 0 },
    "rotation": { "x": 0, "y": 0, "z": 0 },
    "scale": { "x": 1, "y": 1, "z": 1 },
    "layer": 33554432,
    "siblingIndex": 3
  },
  "preview": true,
  "expectedRevision": 12,
  "idempotencyKey": "optional"
}
```

### Notes

- this replaces all single-property node write tools
- at least one field in `props` is required

## 10. `node_move`

### Responsibility

Move a node to another parent and optionally reorder it.

### Input

```json
{
  "target": {
    "uuid": "optional",
    "path": "optional",
    "name": "optional"
  },
  "newParent": {
    "uuid": "optional",
    "path": "optional",
    "name": "optional"
  },
  "siblingIndex": 0,
  "keepWorldTransform": false,
  "preview": true,
  "expectedRevision": 12,
  "idempotencyKey": "optional"
}
```

## 11. `node_delete`

### Responsibility

Delete a node from the active scene.

### Input

```json
{
  "target": {
    "uuid": "optional",
    "path": "optional",
    "name": "optional"
  },
  "preview": true,
  "expectedRevision": 12,
  "idempotencyKey": "optional"
}
```

### Notes

- recommended to require explicit target uniqueness

## 12. `component_add`

### Responsibility

Add a component to a node.

### Input

```json
{
  "target": {
    "uuid": "optional",
    "path": "optional",
    "name": "optional"
  },
  "componentType": "cc.Widget",
  "preview": true,
  "expectedRevision": 12,
  "idempotencyKey": "optional"
}
```

## 13. `component_update`

### Responsibility

Apply multiple component property changes in one call.

### Input

```json
{
  "target": {
    "uuid": "optional",
    "path": "optional",
    "name": "optional"
  },
  "componentType": "cc.Widget",
  "props": {
    "enabled": false,
    "top": 20,
    "bottom": 20
  },
  "preview": true,
  "expectedRevision": 12,
  "idempotencyKey": "optional"
}
```

### Notes

- this replaces all single-property component write tools
- field validation should reference `component_schema`
- use `component_update` only for simple fields such as booleans, numbers,
  strings, and fixed-shape values
- do not use `component_update` for structured reference workflows such as
  `cc.Button.clickEvents`; those belong in semantic tools or domain packs

## 14. `component_remove`

### Responsibility

Remove a component from a node.

### Input

```json
{
  "target": {
    "uuid": "optional",
    "path": "optional",
    "name": "optional"
  },
  "componentType": "cc.Widget",
  "preview": true,
  "expectedRevision": 12,
  "idempotencyKey": "optional"
}
```

## 15. `scene_snapshot`

### Responsibility

Return a scoped layout snapshot for deeper reasoning after lighter lookup tools.

### Input

```json
{
  "rootPath": "optional",
  "view": "standard",
  "maxDepth": 2,
  "includeComponents": false
}
```

### Structured output

```json
{
  "scene": {
    "name": "game",
    "revision": 12
  },
  "roots": []
}
```

### Notes

- this is for spatial and UI reasoning after `scene_tree`, `node_find`, or
  `node_get`
- this is not a replacement for `scene_tree`
- default mode should stay bounded and component-light
- use `view=detail` only when standard snapshot is insufficient

## 16. `node_snapshot`

### Responsibility

Return a layout-oriented subtree snapshot for one node.

### Input

```json
{
  "target": {
    "uuid": "optional",
    "path": "optional",
    "name": "optional"
  },
  "view": "standard",
  "maxDepth": 2,
  "includeComponents": false
}
```

### Notes

- prefer `node_get` first for target confirmation
- use `node_snapshot` when subtree structure or layout context is actually needed
- use `view=detail` when component payloads or deeper descendants are required

## 17. `scene_validate`

### Responsibility

Run scene checks before or after edits.

### Input

```json
{
  "mode": "layout"
}
```

### Allowed `mode` values

- `layout`
- `references`
- `hierarchy`

### Structured output

```json
{
  "mode": "layout",
  "issues": [
    {
      "severity": "warn",
      "path": "Canvas/Panel",
      "message": "Node is outside visible bounds"
    }
  ]
}
```

## Recommended AI Call Sequences

## Sequence A: modify an existing node

1. `editor_status`
2. `scene_status`
3. `node_find`
4. `node_get`
5. `node_update`
6. `scene_save`

## Sequence B: modify a component safely

1. `scene_status`
2. `node_find`
3. `node_get`
4. `component_schema`
5. `component_update`
6. `scene_save`

## Sequence C: create UI under a known parent

1. `scene_status`
2. `node_find`
3. `node_create`
4. `component_add`
5. `component_update`
6. `node_update`
7. `scene_save`

## Sequence D: inspect a layout problem

1. `scene_status`
2. `node_find` or `node_get`
3. `node_snapshot` or scoped `scene_snapshot`
4. `scene_validate`
5. `node_update` or `component_update`

## Domain Pack Expansion

The following packs are expected future extensions and should not change the
core V2 public surface:

- `ui-pack`
- `prefab-pack`
- `asset-pack`
- `animation-pack`
- `spine-pack`
- `validation-pack`

Examples of future pack-level tools:

- `ui_create_button`
- `ui_create_label`
- `ui_apply_widget_preset`
- `tree_build`
- `prefab_create`
- `asset_search`
- `animation_clip_update`

## Implementation Notes

The runtime refactor should follow this order:

1. shared protocol types
2. tool registration model
3. context tools
4. query tools
5. node mutation tools
6. component mutation tools
7. snapshot and validation tools

## Out Of Scope For V2 Core

The following are intentionally not part of the core V2 tool surface:

- giant `action` dispatcher tools
- raw debug dump tools as public tools
- single-property node/component write tools
- project-specific composite tools
