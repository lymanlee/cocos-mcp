# Project Status

## Snapshot

Current repository status as of 2026-06-08:

- embedded Cocos Creator `3.8.8` MCP extension is running end to end
- V2 core public tool surface is implemented and validated in a real project
- local telemetry capture, offline analysis, and debug recent-operation history
  are implemented
- apply-mode `idempotencyKey` replay guarantee is implemented and verified

Target validation project:

- `/Users/lymanli/Cocos/cocos-tutorial-mind-your-step-2d`

## Current Tool Surface

Formal V2 public core tools: `18`

Implemented asset-pack public tools: `5`

Implemented script-pack public tools: `4`

Implemented UI-pack public tools: `3`

Total public tools currently visible: `32`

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
- `component_event_bind`
- `component_event_unbind`

Snapshot and validation:

- `scene_snapshot`
- `node_snapshot`
- `scene_validate`

Development-only debug tools:

- `debug_recent_operations`
- `debug_component_dump`

Observed `tools/list` count in the real editor today: `34`

## Completed

### Core runtime

- embedded HTTP MCP transport on `127.0.0.1:3000`
- stable V2 tool registry and grouped tool packs
- shared selector, read-view, preview, revision, and mutation-result contracts
- real-editor dirty/save flow verified

### Mutation safety

- `expectedRevision` enforcement on apply-mode writes
- real `idempotencyKey` replay guarantee in the registry middleware
- `IDEMPOTENCY_CONFLICT` public error for incompatible key reuse

### Error recovery

- normalized actionable error details:
  - `reason`
  - `context`
  - `candidates`
  - `suggestion`
- improved missing-target recovery hints

### Diagnostics

- session and tool-call JSONL telemetry
- offline markdown report generator
- deterministic report rules for:
  - large read over-fetching
  - snapshot-first navigation
  - lookup loops
  - frequent public errors
  - missing `idempotencyKey` on apply writes
  - preview-without-apply
  - write-then-save
- legacy no-active-scene internal-error samples are separated from active error
  conclusions in reports
- session summary in reports
- implicit session fallback for direct tool callers that skip `initialize`
- debug-only recent operations tool backed by telemetry logs

### Snapshot shaping

- `scene_snapshot` now defaults to:
  - `view=standard`
  - `maxDepth=2`
  - `includeComponents=false`
- `node_snapshot` now defaults to:
  - `view=standard`
  - `maxDepth=2`
  - `includeComponents=false`
- `scene_snapshot` supports `rootPath` for scoped scene snapshots
- `component_event_list` now defaults to:
  - `view=brief`
  - compact binding summaries with `targetPath` and `handlerMethod`

## Real Validation

Validated directly in Cocos Creator:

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
- `node_create`
- `node_update`
- `node_move`
- `node_delete`
- `component_add`
- `component_update`
- `component_remove`
- `component_event_list`
- `component_event_bind`
- `component_event_unbind`
- `scene_save`
- `prefab_create`

Additional event-flow validation completed:

- `component_event_unbind` by `index`
- `component_event_unbind` by handler selector:
  - `handlerTarget`
  - `handlerComponentType`
  - `handlerMethod`
- `component_event_bind` multi-item apply via `bindings[]`
- `component_event_unbind` multi-item apply via `removals[]`
- `cc.Toggle.checkEvents` real validation:
  - `component_event_list`
  - `component_event_bind`
  - `component_event_unbind`
- `cc.ToggleContainer.checkEvents` real validation:
  - `component_event_list`
  - `component_event_bind`
  - `component_event_unbind`

Additional asset-flow validation completed:

- `asset_find` project-scope filtering verified:
  - `{}`
  - `pattern`
  - `pattern + importer`
- `asset_open` verified for:
  - root asset
  - `SpriteFrame` sub-asset
- `asset_import` verified for:
  - single-file external import into `db://assets/...`
  - post-import `asset_find`
  - post-import `asset_open`
  - asset-db visibility confirmed with sequential validation
- `asset_delete` verified for:
  - editor-side asset deletion through `asset-db delete-asset`
  - post-delete `asset_find` returns no matches
- `asset_bind_sprite` verified for:
  - `preview`
  - `apply`
  - post-apply dump readback of `cc.Sprite.spriteFrame.value.uuid`
  - revert-to-original and `scene_save`

Additional script-flow validation completed:

- `script_find` verified:
  - project TypeScript asset lookup
  - attach-ready `className` derivation
- `script_create` verified:
  - creates a TypeScript component script asset
  - immediate `script_find exact=true` by `className`
  - generated script attaches successfully through `component_attach_script`
  - temporary script asset cleaned up after validation
- `component_attach_script` verified:
  - custom script preview no longer blocked
  - apply attaches project script component by asset uuid
  - post-apply dump readback confirms `__scriptAsset.uuid`
  - revert-to-original and `scene_save`
- `component_bind_reference` verified:
  - node reference binding
  - component reference binding
  - asset reference binding
  - `clear`
  - post-apply dump readback confirms referenced `value.uuid`
  - temporary validation component removed and `scene_save` completed

Additional prefab-flow validation completed:

- `prefab_create` verified for:
  - custom script scalar field serialization
  - custom script `Vec3` array serialization
  - custom script asset reference serialization as `__uuid__`
  - cross-subtree node/component references dropped to `null`
  - precise `droppedReferences.field` paths such as:
    - `nodes[0]`
    - `labels[0]`
    - `single.target`
    - `entries[0].target`
- `debug_prefab_payload` verified:
  - exposes in-memory `createPrefabAsset()` payload before `asset-db create-asset`
  - used to isolate prefab generation from asset-db persistence/import

Validated diagnostics flows:

- `npm run smoke:v2 -- --node-path=Canvas --component-type=cc.Widget`
- `npm run telemetry:analyze -- --project=/Users/lymanli/Cocos/cocos-tutorial-mind-your-step-2d`
- `debug_recent_operations`
- `debug_component_dump`
- `debug_prefab_payload`
- apply replay with same `idempotencyKey`
- `IDEMPOTENCY_CONFLICT` on same key with different apply payload

Latest generated telemetry report:

- `/Users/lymanli/Cocos/cocos-tutorial-mind-your-step-2d/temp/cocos-mcp/telemetry/reports/2026-06-05-1757.md`

## Remaining High-Priority Work

These are the next recommended implementation items, in order:

1. extend semantic structured-write coverage beyond UI events, prioritizing
   high-frequency non-LLM workflows needed for playable scene assembly:
   - placeholder asset creation
2. expand telemetry rules around host calling quality, especially larger-sample
   analysis of missing `idempotencyKey`, repeated save patterns, and read/write
   inefficiency loops
3. add a constrained debug export path for telemetry bundles or recent-history
   issue reports
4. continue watching telemetry to decide whether snapshot defaults need another
   tightening pass
5. keep `GameSpec`-driven build capabilities on the roadmap, but defer
   implementation until the non-LLM execution surface is broader and validated:
   - `game_spec_generate`
   - `game_spec_validate`
   - `game_build_from_spec`

## Near-Term Implementation Focus

The next concrete focus is no longer first-slice event binding. That workflow is
already implemented and validated. The near-term focus should now be:

- additional non-LLM tools required to assemble a runnable game from explicit
  instructions or a future spec:
  - scene tools
  - asset tools
  - script tools
  - reference/binding helpers
- additional structured semantic tools for high-frequency reference workflows
- telemetry-driven refinement of read defaults and tool guidance

## Deferred GameSpec Layer

`GameSpec` remains a planned orchestration layer, but it is intentionally not
the current implementation focus.

Planned high-level tools:

- `game_spec_generate`
  - likely model-assisted
  - converts gameplay description into a normalized `GameSpec`
- `game_spec_validate`
  - model-free
  - validates a `GameSpec` against current project reality
- `game_build_from_spec`
  - model-free
  - executes the normalized `GameSpec` through the MCP execution surface

Deferral reason:

- the current priority is to prove the non-LLM execution layer can reliably:
  - create or open scenes
  - create nodes and components
  - create or bind scripts
  - find/import/bind assets
  - wire references and events
- once that execution surface is stable, the `GameSpec` layer can sit on top of
  it without locking the project into premature model-dependent behavior

## Notes

- debug tools are enabled in the current development entitlement, but they are
  not part of the formal V2 public core
- historical telemetry may still contain pre-fix anonymous records; new direct
  callers now land in `implicit-client` sessions instead
