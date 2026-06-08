# Embedded MCP Extension Architecture

## Goal

Build the first version as a Cocos Creator 3.8.8 extension with an embedded MCP server, while keeping the code split so later commercialization can add:

- signed entitlements
- feature-gated tools
- seat and device checks
- remote policy refresh

## Layers

### 1. Extension Shell

Owns Cocos extension lifecycle and message entrypoints.

- start/stop embedded MCP server
- expose health/status messages
- connect project/editor state to MCP services

### 2. Embedded MCP Layer

Owns protocol and tool registration.

- HTTP `/mcp` endpoint
- `initialize`, `tools/list`, `tools/call`
- tool visibility and invocation gates
- stable public tool surface governance

### 3. Scene Facade

Owns editor and scene operations.

- editor/project metadata
- current scene hierarchy
- node/component mutations
- selection and future editor-context reads

The scene facade is intentionally separate from the MCP server. This is the main seam for a future split into `standalone server + bridge`.

## Tool Surface Strategy

The public MCP tool surface should stay explicit, domain-grouped, and stable.

- Prefer explicit tools such as `node_update` over dispatcher tools with large
  `action` enums.
- Keep the core public surface small and centered on high-frequency editing
  workflows.
- Push domain-specific growth into dedicated packs such as `ui-pack`,
  `prefab-pack`, `asset-pack`, and `animation-pack`.
- Use shared selector, read-detail, and mutation contracts across all tools.

See [docs/tool-governance.md](/Users/lymanli/Documents/CocosMCP/docs/tool-governance.md:1)
for the mandatory admission rules.

### 4. Entitlement Gate

Current version uses a local permissive gate.

Future versions can swap in:

- signed local token verification
- online refresh
- per-feature gating
- grace-period handling

No MCP tool should call the scene facade directly without going through the gate-aware registry.

## Cross-Cutting Diagnostics

The embedded MCP layer should also support local runtime diagnostics as a
cross-cutting concern.

Responsibilities:

- session registration from AI host initialize calls
- per-tool invocation telemetry
- normalized public error capture
- local JSONL event storage
- offline optimization report generation

This layer should not change the public tool surface directly. Its job is to
produce evidence for future tool and schema changes.

## Current Scope

Implemented now:

- extension skeleton
- embedded HTTP MCP server
- tool registry
- V2 core tool surface with `18` public tools
- `1` development-only debug tool
- shared selector, preview, and revision contracts
- real-editor verified write chain for all current write tools
- real `idempotencyKey` replay behavior
- local telemetry capture, report generation, and recent-operation inspection
- future entitlement gate seam

Planned next:

- tighten snapshot payload defaults and keep large reads off the hot path
- expand diagnostics rules over larger real-host samples
- add constrained debug export helpers for issue reporting
- define the first post-core domain pack boundary

See:

- [docs/v2-next-backlog.md](/Users/lymanli/Documents/CocosMCP/docs/v2-next-backlog.md:1)
- [docs/runtime-diagnostics-plan.md](/Users/lymanli/Documents/CocosMCP/docs/runtime-diagnostics-plan.md:1)
