# V2 Next Backlog

## Goal

Lock the next high-value improvements around AI success rate, token efficiency,
and operational stability without widening the core tool surface in an
uncontrolled way.

This backlog is intentionally narrow. The immediate priority is to strengthen
the non-LLM execution surface so the MCP can assemble runnable game content
from explicit instructions before adding model-assisted spec generation.

## Current Priority: Non-LLM Game Assembly Surface

### Why

The project direction is now broader than editor mutation alone. The MCP should
eventually support enough deterministic capabilities to assemble a playable game
from structured instructions or a future `GameSpec`.

That means the next real bottleneck is not model prompting. It is the lack of a
complete model-free execution surface for:

- scene lifecycle control
- asset lookup/import/binding
- script creation/binding
- runtime reference wiring

### Scope

- add scene lifecycle tools needed for project bootstrap and entry-scene setup
- add asset tools for lookup, import, placeholder creation, and binding
- add script tools for script creation, inspection, and component binding
- add reference helpers for explicit node/component/script linkage
- keep these tools deterministic and independently usable without any model
  dependency

### Acceptance

- a runnable simple game scene can be assembled from explicit structured
  instructions without relying on model inference inside the MCP
- the new tools fit existing governance rules and avoid generic dispatchers
- real-editor validation exists for the new deterministic execution flows

### Expected code areas

- `packages/cocos-mcp-extension/src/mcp/tools/`
- `packages/cocos-mcp-extension/src/services/`
- `packages/cocos-mcp-extension/src/scene.ts`
- `docs/tool-spec-v2.md`

## Deferred Orchestration Layer: GameSpec

`GameSpec` remains on the roadmap, but it is intentionally deferred until the
non-LLM execution surface is broad enough.

Planned high-level tools:

- `game_spec_generate`
  - likely model-assisted
  - gameplay description -> normalized `GameSpec`
- `game_spec_validate`
  - model-free
  - `GameSpec` -> project compatibility report
- `game_build_from_spec`
  - model-free
  - normalized `GameSpec` -> deterministic MCP execution

Deferral rule:

- do not implement the `GameSpec` orchestration layer until the deterministic
  scene/asset/script/reference tool surface is good enough to support it
- once that layer is ready, `GameSpec` sits above it rather than replacing it

## Priority 1: Tighten Default Summary Reads

### Why

Current read tools are already smaller than raw scene dumps, but the default
`brief` shape still carries more fields than AI callers need for first-pass
navigation.

### Scope

- make `scene_tree view=brief` a true summary mode
- make `node_get view=brief` a true summary mode
- keep transforms, component details, and deep children out of summary mode
- add explicit `childCount` and lightweight node kind/type hints where useful

### Acceptance

- `scene_tree` default response is suitable for scene navigation, not inspection
- `node_get view=brief` fits the "confirm target identity" use case
- `standard` and `detail` remain the escalation path for richer reads
- `tool-spec-v2.md` documents the exact field set for each read level

### Expected code areas

- `packages/cocos-mcp-extension/src/mcp/tools/query-tools.ts`
- `packages/cocos-mcp-extension/src/mcp/tools/snapshot-tools.ts`
- `packages/shared/src/protocol.ts`

## Priority 2: Strengthen Search Precision

### Why

Real AI workflows spend extra calls on target confirmation when search results
are broad.

### Scope

- extend `node_find` with `componentType`
- keep `maxResults` bounded by default
- allow tighter filtering by parent and exactness to remain composable
- preserve the current short-result contract

### Acceptance

- common flows such as "find nodes with `cc.Widget` under Canvas" complete in
  one search call
- the result set is still concise by default
- no new overlapping search tool is introduced

### Expected code areas

- `packages/cocos-mcp-extension/src/mcp/tools/query-tools.ts`
- `docs/tool-spec-v2.md`

## Priority 3: Add Selection-Aware Context

### Why

The editor already contains user intent in the current selection. AI hosts
should be able to reuse it instead of re-searching the scene.

### Scope

- add `selection_get`
- return the currently selected nodes in a compact form
- support both single and multi-selection
- keep the output aligned with the shared brief read contract

### Acceptance

- AI can pivot from user selection to direct mutation with fewer lookup calls
- the tool is stable enough to belong to the core public surface
- the result size remains small for normal editor selection counts

### Expected code areas

- `packages/cocos-mcp-extension/src/mcp/tools/context-tools.ts`
- scene facade selection bridge
- `docs/tool-spec-v2.md`

## Priority 4: Make Errors Actionable

### Why

Failures should help the AI recover in the next call, not just stop the
workflow.

### Scope

- standardize error details into `reason`, `context`, `candidates`,
  `suggestion`
- improve `NODE_NOT_FOUND` with parent or search context when available
- improve ambiguous target errors with short candidate lists
- keep error payloads concise and deterministic

### Acceptance

- common lookup failures include enough information to self-correct
- the same error shape is reused across query and mutation tools
- raw internal exceptions do not leak into the public surface

### Expected code areas

- `packages/shared/src/errors.ts`
- selector resolution and tool argument parsing
- MCP error mapping layer

## Priority 5: Turn `idempotencyKey` Into A Real Guarantee

### Why

The schema already exposes `idempotencyKey`, but it is not yet enforced as a
runtime guarantee.

### Scope

- store recent apply results by `idempotencyKey`
- replay the prior result for duplicate apply calls within the retention window
- reject incompatible replays where the key is reused with different payloads
- define retention scope per project and per scene session

### Acceptance

- repeating the same apply call with the same key does not duplicate side
  effects
- the replayed result is structurally equivalent to the original result
- conflict behavior is explicit and documented

### Expected code areas

- tool registry or mutation middleware
- scene facade mutation execution path
- `docs/tool-spec-v2.md`

## Priority 6: Add Operation History And Constrained Composite Helpers

### Why

Repeated call chains reveal where AI hosts need better recovery or a more
reliable bundled action.

### Scope

- add debug or admin-grade recent operation history
- capture enough metadata to reconstruct short call chains
- use evidence from history before introducing any composite write helper
- if a batch helper is added later, keep it constrained and schema-bounded

### Acceptance

- recent tool activity can be inspected without raw editor dumps
- history helps explain failure loops and retry patterns
- no generic dispatcher or unrestricted `batch` tool enters the core set

### Expected code areas

- telemetry and diagnostics layer
- debug-only tool pack if exposed through MCP
- governance and architecture docs

## Constraints

- do not add project-specific semantic tools to the core surface
- do not add single-property mutation tools
- do not widen the public core set without updating governance and specs
- prefer extending existing tools before adding new ones

## Sequence

Recommended implementation order:

1. Priority 1
2. Priority 2
3. Priority 3
4. Priority 4
5. Priority 5
6. Priority 6

The first four directly improve token efficiency and recovery. The last two
make retry behavior safer and give the project better evidence for future tool
changes.
