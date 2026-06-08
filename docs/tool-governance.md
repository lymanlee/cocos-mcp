# Tool Governance

## Goal

Keep the MCP tool surface stable, predictable for AI callers, and easy to
extend without collapsing into overlapping or low-value tools.

This document defines the mandatory rules for adding, changing, or removing
tools in this repository.

## Design Targets

Every tool change must improve at least one of these outcomes:

- higher tool selection accuracy for AI callers
- fewer calls needed to finish a task
- lower token cost per successful task
- clearer long-term domain boundaries

If a proposed tool does not clearly improve one of these outcomes, it should
not be added.

## Primary Structure

The stable public tool surface is grouped by capability, not by implementation
file or editor API.

### 1. Context

Current editor and scene state.

- `editor_status`
- `scene_status`
- `selection_get`
- `scene_save`

### 2. Query

Short, targeted reads for locating and understanding nodes/components.

- `node_find`
- `node_get`
- `scene_tree`
- `component_schema`

### 3. Node Mutation

Atomic node-level edits.

- `node_create`
- `node_update`
- `node_move`
- `node_delete`

### 4. Component Mutation

Atomic component-level edits.

- `component_add`
- `component_update`
- `component_remove`

### 5. Snapshot And Validation

High-signal scene understanding and self-check helpers.

- `scene_snapshot`
- `node_snapshot`
- `scene_validate`

## Core Governance Rules

### Rule 1: Prefer explicit tool names

Do not add giant dispatcher tools such as:

- `cocos_scene { action: ... }`
- `cocos_node { action: ... }`
- `cocos_component { action: ... }`

Use explicit tool names instead:

- `node_create`
- `node_update`
- `component_update`

Reason:

- shorter schemas
- lower tool selection ambiguity
- easier testing and feature gating

### Rule 2: Do not create single-property tools

Do not add tools such as:

- `node_set_position`
- `node_set_scale`
- `node_set_active`
- `component_set_enabled`

These belong in batch-capable mutation tools:

- `node_update`
- `component_update`

Reason:

- prevents tool explosion
- reduces call count
- improves atomicity

### Rule 3: Default reads must be short

Read tools must default to the smallest useful response.

Required defaults:

- `view=brief` for object reads
- bounded result counts for search
- bounded depth for tree traversal
- no raw editor dumps in normal tools

Large outputs are only allowed through explicit detail modes or debug-only
tools.

### Rule 3A: `brief` must mean summary, not partial detail

When a read tool exposes `view=brief`, it should return only the fields needed
for navigation and target confirmation.

Preferred summary fields:

- `name`
- `path`
- `uuid` when identity stability matters
- lightweight kind or type hints
- `childCount` when hierarchy depth matters

Avoid in `brief` unless the tool clearly requires them:

- full transforms
- detailed component payloads
- deep children
- raw editor dump fragments

### Rule 4: New formal tools must be broadly reusable

A new public tool must solve a repeatable cross-task problem.

Do not add a new formal tool when the need is:

- project-specific
- one workflow only
- better solved by composing existing tools
- better solved by a future composite helper

### Rule 5: Prefer extending an existing schema before adding a new tool

When the requested capability is a natural extension of an existing tool,
extend the existing tool first.

Examples:

- add `layer` to `node_update`, not `node_set_layer`
- add `includeComponents` to `scene_tree`, not `scene_tree_with_components`
- add writeable field metadata to `component_schema`, not `component_schema_v2`
- add `componentType` filtering to `node_find`, not `node_find_by_component`

Exception:

When the target payload is a high-frequency editor structure with non-trivial
references or arrays, a semantic tool is preferred over forcing AI callers
through generic property writes.

Examples:

- event binding on `cc.Button.clickEvents`
- animation clip slot assignment with structured references
- prefab or asset reference swaps that require validation and de-duplication

Reason:

- generic property mutation is too ambiguous for complex graph-shaped data
- AI success rate is usually bounded more by schema clarity than by raw write
  reachability
- semantic tools can validate target existence, component existence, method
  existence, and duplicate binding behavior in one call

### Rule 5B: Use the simple-vs-structured write test

Before adding or extending a write capability, classify the target field with
the test below.

Use generic write tools such as `node_update` or `component_update` only when
all of the following are true:

- the value is a scalar or a fixed-shape primitive object
- the write affects only the current node or component
- the value does not reference other nodes, components, assets, prefabs, or
  script methods
- the write does not require collection semantics such as append, remove,
  reorder, de-duplicate, or merge
- the write does not require extra semantic validation beyond type checking
- repeated apply with the same intent does not create duplicate side effects

If any condition fails, treat the field as a structured reference workflow and
move it to a semantic tool or domain pack.

Simple field examples:

- `Node.active`
- `Node.position`
- `cc.Label.string`
- `cc.Widget.top`
- `cc.Button.interactable`

Structured reference examples:

- `cc.Button.clickEvents`
- asset reference fields such as sprite, material, or clip assignment
- component arrays or nested handler lists
- fields that target a receiver node, component type, and handler method

Reason:

- this gives a deterministic boundary for tool design
- it prevents generic write tools from absorbing graph-shaped editor data
- it keeps AI callers away from editor-internal serialization details

### Rule 5A: Prefer search refinement before new lookup tools

When lookup quality is insufficient, extend existing lookup tools first.

Preferred evolution path:

- improve `node_find`
- improve selector resolution
- improve `selection_get` or equivalent context reads

Do not add overlapping tools such as:

- `find_nodes_by_component`
- `find_canvas_children`
- `search_scene_nodes_v2`

### Rule 6: Keep the core public tool set small

The public core tool set should remain in the `12-20` range.

Growth beyond that range requires strong justification and should normally be
handled by adding a new domain pack instead of widening the core surface.

### Rule 6A: Selection-aware context is core-worthy

A compact current-selection tool is part of the core editing context because it
reduces lookup ambiguity across many workflows.

Selection tools should:

- return compact read shapes
- support multi-selection
- avoid editor-specific raw dump payloads

### Rule 6B: Generic batch dispatchers are not allowed in the core set

Do not add open-ended tools such as:

- `batch`
- `scene_transaction`
- `node_action_list`

If a bundled multi-step helper is justified later, it must be constrained to a
small, explicit schema and validated by real usage evidence.

### Rule 6C: High-frequency semantic helpers belong in domain packs

If a workflow is common, structurally complex, and repeated across many tasks,
it should be implemented as a small semantic helper inside a domain pack rather
than stretched into the generic core write tools.

Current likely examples:

- `ui-pack`:
  - `component_event_bind`
  - `component_event_unbind`
  - `component_event_list`

This keeps the core stable while still allowing high-success workflows to be
first-class.

## Tool Admission Checklist

Every proposed public tool must pass all checks below.

### A. Overlap Check

- Does an existing tool already cover this job?
- Can the capability fit as an optional field or mode on an existing tool?

If yes, do not add a new tool.

### B. Frequency Check

- Will this be reused across many tasks?
- Will AI callers reasonably discover and use it often?

If no, do not add it as a formal public tool.

### C. Efficiency Check

- Does it reduce the number of calls?
- Does it reduce response size or ambiguity?
- Does it improve write success rate?
- Does it replace a fragile generic-property sequence with one validated
  semantic operation for a frequent workflow?

If not, the tool does not justify its existence.

### D. Boundary Check

- Is the responsibility clear in one sentence?
- Is it obvious which neighboring tools it does not replace?

If not, the boundary is too blurry.

## Naming Rules

Use `<domain>_<verb>` naming.

Examples:

- `node_find`
- `node_update`
- `component_schema`
- `scene_snapshot`

Do not use:

- version suffixes in names
- implementation hints in names
- overloaded generic names such as `manage`, `handle`, `process`

## Input And Output Conventions

All new tools must follow shared conventions.

### Shared selector shape

Node/component tools should converge on a single target shape rather than
inventing new argument names per tool.

Preferred shape:

```json
{
  "target": {
    "uuid": "optional",
    "path": "optional",
    "name": "optional"
  }
}
```

### Shared read detail levels

Read tools should support:

```json
{
  "view": "brief | standard | detail"
}
```

Default is `brief`.

### Shared mutation contract

All write tools should support:

```json
{
  "preview": true,
  "expectedRevision": 12,
  "idempotencyKey": "optional"
}
```

If `idempotencyKey` is exposed in the public schema, the runtime must treat it
as a real replay guarantee for apply-mode writes:

- same tool + same `idempotencyKey` + same normalized apply payload replays the
  original result
- same tool + same `idempotencyKey` + different normalized apply payload fails
  with `IDEMPOTENCY_CONFLICT`
- retention may stay in-memory in the current embedded architecture, but the
  scope and limits must be documented

### Shared mutation result

All write tools should return the same mutation envelope:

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

### Shared actionable error contract

Public errors should be compact and recovery-oriented.

Preferred detail fields:

```json
{
  "reason": "human-readable short cause",
  "context": {},
  "candidates": [],
  "suggestion": "optional next-step hint"
}
```

The error payload should help the AI recover in the next call without exposing
internal stack traces.

## Core Tools Vs Domain Packs

Not every new capability belongs in the core tool set.

### Core tools

High-frequency tools used by most editing sessions.

Examples:

- `scene_status`
- `node_find`
- `node_get`
- `node_update`
- `component_update`

### Domain packs

Expandable tool groups for specialized workflows.

Examples:

- `ui-pack`
- `prefab-pack`
- `asset-pack`
- `animation-pack`
- `spine-pack`
- `validation-pack`

When a proposal is domain-specific, prefer a dedicated pack over expanding the
core public surface.

## Composite Tools Policy

Composite tools are allowed when they package a common multi-step workflow with
clearly better reliability.

Good candidates:

- `ui_create_button`
- `ui_create_label`
- `ui_apply_widget_preset`
- `tree_build`

Composite tools must not replace the core atomic tools. They are an upper layer,
not a substitute for `node_*` and `component_*`.

They should only be promoted after telemetry shows a repeated multi-call
workflow that is both common and error-prone.

## Debug Tool Policy

Raw editor dumps and unstable helper tools must remain debug-only.

They must:

- stay outside the formal V2 public core
- not appear in the standard public tool list
- not be used as the baseline path for AI workflows

Good debug-only candidates:

- recent operation history
- raw payload inspection
- telemetry export helpers

In the current development architecture, debug tools may be enabled under the
development entitlement, but they still do not count as part of the stable core
tool surface.

## Operational Diagnostics Policy

Tool-surface evolution should be driven by real usage evidence, not only by
theoretical workflow design.

The runtime should be able to capture:

- per-tool success and failure rates
- duration and result-size trends
- repeated lookup or retry loops
- common revision conflict patterns
- frequent candidate-poor not-found errors

Diagnostic capture should:

- avoid prompt logging by default
- avoid raw scene dumps
- prefer compact argument and result summaries
- support local report generation for maintainers

See [docs/runtime-diagnostics-plan.md](/Users/lymanli/Documents/CocosMCP/docs/runtime-diagnostics-plan.md:1)
for the recommended implementation shape.

## Change Process

Any tool surface change should update all of the following together:

- this governance document if the rule set changes
- the architecture document if a new tool pack is introduced
- the public tool documentation
- the prioritized backlog when roadmap ordering changes
- smoke or integration coverage for the new behavior

## Rejection Examples

The following proposals should normally be rejected:

- `node_set_position`
- `node_set_rotation`
- `component_enable`
- `scene_get_full_dump`
- `cocos_node` with 15 actions
- `ui_move_button`

Reason:

- too narrow
- overlaps existing responsibilities
- inflates the public surface
- hurts AI tool selection quality

## Acceptance Examples

The following proposals are aligned with the architecture:

- `node_update`
- `component_schema`
- `scene_snapshot`
- `scene_validate`
- `ui_create_button`

Reason:

- clear boundary
- cross-task reuse
- lower call count
- better AI success rate
