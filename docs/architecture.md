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

### 3. Scene Facade

Owns editor and scene operations.

- editor/project metadata
- current scene hierarchy
- future node/component mutations

The scene facade is intentionally separate from the MCP server. This is the main seam for a future split into `standalone server + bridge`.

### 4. Entitlement Gate

Current version uses a local permissive gate.

Future versions can swap in:

- signed local token verification
- online refresh
- per-feature gating
- grace-period handling

No MCP tool should call the scene facade directly without going through the gate-aware registry.

## Current Scope

Implemented now:

- extension skeleton
- embedded HTTP MCP server
- tool registry
- editor/project info tool
- scene hierarchy tool
- scene node lookup tool
- future entitlement gate seam

Planned next:

- write tools with preview/revision
- scene eventing
- saved entitlement snapshot
- package/release scripts
