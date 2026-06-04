# Implementation Plan

## Immediate milestones

1. Verify extension can load in Cocos Creator 3.8.8.
2. Start embedded MCP server through extension lifecycle.
3. Hit `POST /mcp` with:
   - `initialize`
   - `tools/list`
   - `tools/call`
4. Verify read-only tools:
   - `editor_get_status`
   - `project_get_info`
   - `scene_get_hierarchy`
   - `scene_get_node`
5. Verify initial safe write tools:
   - `scene_create_node`
   - `scene_set_node_property`
   - `project_save_scene`
6. For mutation apply, send `preview=false` with `expectedRevision`.

## Next engineering steps

1. Replace `DevelopmentEntitlementGate` with persistent entitlement loading.
2. Add write tools behind feature gates:
   - `scene.write`
   - `component.write`
3. Add `preview` + `expectedRevision` to all write tools.
4. Add status panel for server state and effective tool set.
5. Expand V1 write path from node transforms into component edits.

## Commercialization seams already reserved

- `EntitlementGate`
- `EntitlementSnapshot`
- feature-gated registry visibility
- feature-gated invocation checks
- server config factory
