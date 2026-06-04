# CocosMCP

This repository contains the first implementation scaffold for a Cocos Creator 3.8.8 extension with an embedded MCP server.

## Current shape

- `packages/shared`
  - shared protocol, tool, error and entitlement types
- `packages/cocos-mcp-extension`
  - Cocos extension shell
  - embedded HTTP MCP server
  - read-only tool registry
  - scene facade and scene script entrypoints
  - development entitlement gate seam

## Current tools

- `editor_get_status`
- `project_get_info`
- `project_save_scene`
- `scene_get_hierarchy`
- `scene_get_node`
- `scene_create_node`
- `scene_set_node_property`
- `component_list_on_node`
- `component_add`
- `component_set_property`

`scene_set_node_property` currently supports:

- `name`
- `active`
- `position`
- `rotation`
- `scale`

`component_add` and `component_set_property` are now included as the first component-layer tools.

## Design constraint

The current version does not implement commercialization, but the code is already split so later work can add:

- entitlement loading
- feature-gated tool visibility
- feature-gated tool execution
- signed local entitlement snapshots

## Next step

Connect this package to a real Cocos Creator project under `extensions/`, build the TypeScript output to `dist/`, and verify:

1. extension load
2. `start-server`
3. `POST /mcp` with `initialize`
4. `tools/list`
5. `tools/call` for the read-only tools

## Packaging and install

- Build and package a deployable extension:
  - `npm run package:extension`
- Install into a real project:
  - `npm run install:extension -- --target=/absolute/path/to/project`

See [docs/release-flow.md](/Users/lymanli/Documents/CocosMCP/docs/release-flow.md:1).
