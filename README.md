# CocosMCP

This repository contains a working Cocos Creator 3.8.8 extension with an embedded MCP server.

## Current shape

- `packages/shared`
  - shared protocol, tool, error and entitlement types
- `packages/cocos-mcp-extension`
  - Cocos extension shell
  - embedded HTTP MCP server
  - read-only tool registry
  - scene facade and scene script entrypoints
  - development entitlement gate seam

## V2 public tools

Current public tool count: `32`

Current `tools/list` visible count in the real editor: `35`
(`32` public + `3` debug)

Context:

- `editor_status`
- `scene_status`
- `selection_get`
- `scene_open`
- `scene_set_entry`
- `scene_save`

Asset:

- `asset_find`
- `asset_open`
- `asset_import`
- `asset_delete`
- `asset_bind_sprite`

Script:

- `script_find`
- `script_create`
- `component_attach_script`
- `component_bind_reference`

Query:

- `node_find`
- `node_get`
- `scene_tree`
- `component_schema`

Node mutation:

- `node_create`
- `node_update`
- `node_move`
- `node_delete`

Component mutation:

- `component_add`
- `component_update`
- `component_remove`

UI pack:

- `component_event_list`
  - defaults to `view=brief` for compact event summaries
- `component_event_bind`
  - supports single-item and `bindings[]` batch input
- `component_event_unbind`
  - supports single-item and `removals[]` batch input
  - supports index-based unbind and handler-selector unbind
  - current supported event sources:
    `cc.Button.clickEvents`, `cc.Toggle.checkEvents`,
    `cc.ToggleContainer.checkEvents`

Snapshot and validation:

- `scene_snapshot`
- `node_snapshot`
- `scene_validate`

Development-only debug:

- `debug_recent_operations`
- `debug_component_dump`
- `debug_prefab_payload`

Current implementation depth:

- stable read/query skeleton is wired for the full V2 surface
- all current write tools have completed real-editor apply validation
- `node_move` and `node_delete` dirty/save behavior has been verified on a real
  project
- telemetry capture, offline report generation, and debug recent-operation
  history are implemented
- apply-mode `idempotencyKey` replay is implemented and verified
- snapshot tools now default to bounded standard reads instead of deep
  component-heavy payloads
- debug tools remain outside the formal V2 public core and are intended for
  diagnostics only

## Current operating mode

The embedded MCP server is started manually from the Cocos Creator UI:

1. Open the target project in Cocos Creator 3.8.8
2. Open `扩展 > Cocos MCP`
3. Click `Start Server`

Automatic startup is intentionally not required in the current version.

## Verified behavior

The following real write flows are now verified end to end:

- `node_create`
- `node_update`
- `node_move`
- `node_delete`
- `component_add`
- `component_update`
- `component_remove`
- `component_event_bind`
- `component_event_unbind`
- `asset_find`
- `asset_open`
- `asset_import`
- `asset_delete`
- `asset_bind_sprite`
- `script_find`
- `script_create`
- `component_attach_script`
- `component_bind_reference`
- `scene_open`
- `scene_set_entry`
- `scene_save`

This includes confirmed `dirty -> save-scene -> scene file persisted` behavior on a real project.

Additional real-editor scene lifecycle validation completed:

- `scene_open`
- `scene_set_entry`

Additional real-editor asset validation completed:

- `asset_find`
  - project-only filtering works after refresh
  - pattern and importer filtering verified
- `asset_open`
  - root asset and `SpriteFrame` sub-asset open both verified
- `asset_import`
  - imports one external file into `db://assets/...`
  - imported asset is discoverable through `asset_find`
  - imported asset is openable through `asset_open`
  - asset-db visibility should be validated in sequence, not in parallel
- `asset_delete`
  - deletes project assets through `asset-db delete-asset`
  - post-delete `asset_find` returns no matches
- `asset_bind_sprite`
  - verified against `cc.Sprite.spriteFrame`
  - preview and apply both verified
  - real dump readback confirmed `value.uuid` mutation
  - test scene state restored and saved after validation

Additional real-editor script validation completed:

- `script_find`
  - attach-ready `className` mapping verified
- `script_create`
  - creates a TypeScript component script under `db://assets/...`
  - immediate `script_find exact=true` by `className` verified
  - generated script is attach-ready for `component_attach_script`
- `component_attach_script`
  - verified against project TypeScript component assets
  - preview and apply both verified
  - real dump readback confirmed `__scriptAsset.uuid`
  - test scene state restored and saved after validation
- `component_bind_reference`
  - verified for `cc.Node` reference binding
  - verified for component reference binding by `valueComponentType`
  - verified for asset reference binding by `assetUrl`
  - verified for `clear`
  - real dump readback confirmed referenced `value.uuid` mutations
  - test scene state restored and saved after validation

Additional real-editor prefab serialization validation completed:

- `prefab_create`
  - verified `cc.Widget` prefab serialization
  - verified custom script scalar fields
  - verified custom script `Vec3` arrays
  - verified custom script asset references serialize as `__uuid__`
  - verified out-of-scope node/component references are dropped to `null`
  - verified `droppedReferences.field` reports precise paths such as
    `nodes[0]`, `single.target`, `entries[0].target`
- `debug_prefab_payload`
  - verified in-memory prefab payload inspection before asset-db write/import
  - used to isolate prefab generation vs asset-db persistence behavior

Additional real-editor event validation completed:

- `component_event_unbind` by `index`
- `component_event_unbind` by handler selector
- supported event sources:
  `cc.Button.clickEvents`, `cc.Toggle.checkEvents`,
  `cc.ToggleContainer.checkEvents`
- multi-item `component_event_bind` apply
- multi-item `component_event_unbind` apply

## Design constraint

The current version does not implement commercialization, but the code is already split so later work can add:

- entitlement loading
- feature-gated tool visibility
- feature-gated tool execution
- signed local entitlement snapshots

## Tool governance

Future tool expansion must follow the governance rules in
[docs/tool-governance.md](/Users/lymanli/Documents/CocosMCP/docs/tool-governance.md:1).

Key constraints:

- keep a small stable core public tool set
- prefer explicit tool names over giant `action` dispatchers
- avoid single-property tools
- prefer batch-capable mutation tools
- push specialized capabilities into domain packs

The target V2 public tool surface is specified in
[docs/tool-spec-v2.md](/Users/lymanli/Documents/CocosMCP/docs/tool-spec-v2.md:1).

Current V2 runtime skeleton is now wired into the extension entrypoint, with
new context/query/node/component/snapshot/validation tool packs.

## Next-phase docs

- project status:
  [docs/project-status.md](/Users/lymanli/Documents/CocosMCP/docs/project-status.md:1)
- architecture and layering:
  [docs/architecture.md](/Users/lymanli/Documents/CocosMCP/docs/architecture.md:1)
- tool governance:
  [docs/tool-governance.md](/Users/lymanli/Documents/CocosMCP/docs/tool-governance.md:1)
- V2 surface contract:
  [docs/tool-spec-v2.md](/Users/lymanli/Documents/CocosMCP/docs/tool-spec-v2.md:1)
- prioritized next backlog:
  [docs/v2-next-backlog.md](/Users/lymanli/Documents/CocosMCP/docs/v2-next-backlog.md:1)
- runtime diagnostics and optimization plan:
  [docs/runtime-diagnostics-plan.md](/Users/lymanli/Documents/CocosMCP/docs/runtime-diagnostics-plan.md:1)

## Packaging and install

- Build and package a deployable extension:
  - `npm run package:extension`
- Install into a real project:
  - `npm run install:extension -- --target=/absolute/path/to/project`

## Smoke checks

- Basic MCP handshake:
  - `npm run smoke:mcp`
- V2 workflow smoke:
- `npm run smoke:v2`
- `npm run smoke:v2 -- --node-path=Canvas --component-type=cc.Widget`
  - current real-editor visible tool count: `34` (`32` public + `2` debug)

## Telemetry analysis

- Generate a local telemetry report from a real Cocos project:
  - `npm run telemetry:analyze -- --project=/absolute/path/to/cocos-project`
- The script reads:
  - `<project>/temp/cocos-mcp/telemetry/events.jsonl`
  - `<project>/temp/cocos-mcp/telemetry/sessions.jsonl`
- The script writes:
  - `<project>/temp/cocos-mcp/telemetry/reports/YYYY-MM-DD-HHMM.md`
- Current report rules cover:
  - large `scene_tree` or `scene_snapshot` over-fetching
  - snapshot-first navigation where AI starts with `scene_snapshot` or `node_snapshot`
  - lookup loops such as `node_find -> node_get -> node_find`
  - frequent `NODE_NOT_FOUND`
  - frequent `REVISION_CONFLICT`
  - apply writes that omit `idempotencyKey`
  - preview writes with no later apply
  - apply writes immediately followed by `scene_save`
  - legacy no-active-scene `INTERNAL_ERROR` samples separated from current error conclusions

See [docs/release-flow.md](/Users/lymanli/Documents/CocosMCP/docs/release-flow.md:1).
