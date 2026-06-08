# Runtime Diagnostics And Optimization Plan

## Goal

Record enough evidence from real AI-host tool usage to answer three questions:

1. which tools are hard to use or easy to misuse
2. where token and call count are being wasted
3. which concrete tool or schema changes should be prioritized next

This plan is designed for the current embedded MCP server architecture and does
not require commercialization features to exist first.

## Non-Goals

- do not capture full user prompts by default
- do not store full raw editor dumps
- do not let the runtime auto-modify tools or code
- do not add a second analytics server in the current phase

## Success Criteria

- every MCP tool call produces a normalized diagnostic event
- repeated failure patterns can be grouped by rule, not by manual inspection
- maintainers can generate a report from local logs after a real usage session
- the report contains concrete upgrade suggestions, not just raw metrics
- known historical pre-fix noise can be shown separately from active failures

## Core Model

The mechanism has four layers:

### 1. Capture

Wrap every tool invocation with a telemetry middleware.

### 2. Normalize

Convert tool args, result size, duration, and errors into a compact event
record.

### 3. Analyze

Run rule-based aggregation over event logs and detect known pain patterns.

### 4. Recommend

Emit a stable markdown report with evidence-backed upgrade suggestions.

The report should separate active conclusions from historical legacy noise so
old pre-fix samples do not keep dominating current recommendations.

## Event Storage

Recommended local storage:

```text
<project>/temp/cocos-mcp/telemetry/
```

Files:

- `events.jsonl`
- `sessions.jsonl`
- `reports/YYYY-MM-DD-HHMM.md`

Recommended rotation:

- rotate `events.jsonl` at `10 MB`
- keep the latest `5` rotated files
- prune reports older than `30` days unless manually retained

Why project-local storage:

- easier to inspect during development
- naturally scoped to the active Cocos project
- avoids mixing unrelated projects into one log stream

## Session Model

Each MCP initialize handshake should create a local session record.

Required session fields:

```json
{
  "sessionId": "sess_...",
  "startedAt": "2026-06-05T17:10:00.000Z",
  "hostName": "codex",
  "hostVersion": "optional",
  "projectPath": "/absolute/path",
  "editorVersion": "3.8.8"
}
```

Optional future fields:

- `workspaceId`
- `seatId`
- `deviceId`
- `traceSupport`

If a client skips `initialize` and calls tools directly, the embedded runtime
may create an implicit local session so telemetry events still remain
session-attributed instead of falling back to anonymous records.

## Tool Event Model

Write one completion event per tool call. A single event is enough for the
first version and is simpler than separate start and finish events.

Recommended schema:

```json
{
  "eventType": "tool_call",
  "timestamp": "2026-06-05T17:10:02.345Z",
  "sessionId": "sess_01",
  "requestId": "req_01",
  "sequence": 14,
  "traceId": "optional",
  "toolName": "node_find",
  "mode": "preview",
  "success": true,
  "errorCode": null,
  "durationMs": 42,
  "resultBytes": 612,
  "sceneRevisionBefore": 12,
  "sceneRevisionAfter": 12,
  "argsSummary": {
    "targetKind": "path",
    "hasName": false,
    "hasUuid": false,
    "hasPath": true,
    "componentType": null,
    "view": "brief",
    "maxResults": 10
  },
  "resultSummary": {
    "matchCount": 1,
    "warningCount": 0
  }
}
```

## Argument And Result Summaries

Do not store full payloads by default. Store summaries designed for diagnosis.

Recommended summaries:

### Query tools

- selector kind: `uuid | path | name | mixed`
- `view`
- `depth`
- `includeComponents`
- `maxResults`
- `componentType`
- result count

### Mutation tools

- target selector kind
- `preview | apply`
- presence of `expectedRevision`
- presence of `idempotencyKey`
- changed property names
- component type
- revision before and after

### Error tools

- public `errorCode`
- whether candidates were returned
- whether suggestion text was returned

## Privacy And Safety Boundaries

Default rules:

- do not log prompt text
- do not log raw scene dumps
- do not log large free-form string values
- cap stored candidate lists to a small fixed count
- hash large or sensitive string inputs if they must be correlated

Recommended string policy:

- short enum-like values may be stored directly
- node paths may be stored
- long text fields such as label strings should be replaced with length and hash

## Capture Points In This Repository

### 1. MCP session bootstrap

Add session registration at the HTTP MCP server initialize path.

Likely code areas:

- extension MCP server bootstrap
- request router for `initialize`

### 2. Tool invocation middleware

Wrap the public tool registry so every `tools/call` passes through the same
diagnostic collector.

Likely code areas:

- `packages/cocos-mcp-extension/src/services/tool-registry.ts`
- tool call dispatch path in the embedded MCP layer

### 3. Error normalization

Ensure every public `AppError` and uncaught exception is mapped into a stable
diagnostic code plus compact detail summary.

Likely code areas:

- `packages/shared/src/errors.ts`
- MCP error response mapping

### 4. File sink

Add a tiny append-only writer for JSONL events and session records.

Suggested new module area:

- `packages/cocos-mcp-extension/src/telemetry/`

## Rule Engine

Start with deterministic rules. Do not depend on an LLM for first-pass
analysis.

Recommended first rules:

### Rule A: Over-fetching read

Trigger when:

- `scene_tree` or `scene_snapshot` responses are consistently large
- the next successful call only uses one node target

Recommendation:

- tighten default brief fields
- encourage root scoping or lower default depth

### Rule A2: Snapshot-first navigation

Trigger when:

- a session uses `scene_snapshot` or `node_snapshot` as its first meaningful
  non-status tool
- the same session soon falls back to `node_find`, `node_get`, `scene_tree`, or
  `selection_get`

Recommendation:

- improve host-side call guidance so lightweight lookup tools stay first
- keep snapshot tools as second-pass reasoning tools

### Rule B: Lookup loop

Trigger when a session shows repeated patterns such as:

- `node_find -> node_get -> node_find`
- `scene_tree -> node_find -> scene_tree`

Recommendation:

- improve search filters
- add or improve selection-aware tools

### Rule C: Ambiguous target names

Trigger when:

- the same tool repeatedly fails on ambiguous `name` selectors

### Rule D: Missing idempotency on apply writes

Trigger when:

- a meaningful share of apply-mode write attempts omit `idempotencyKey`

Recommendation:

- update the AI host contract so retry-prone write flows always send
  `idempotencyKey`

Recommendation:

- improve candidate hints
- recommend path or uuid promotion in host call templates

### Rule D: Preview abandoned

Trigger when:

- many previews are not followed by apply
- the same preview is repeated with small argument changes

Recommendation:

- improve preview output clarity
- improve write-tool examples or component schema guidance

### Rule E: Revision conflict hotspot

Trigger when:

- `REVISION_CONFLICT` clusters around one tool or one call sequence

Recommendation:

- improve save guidance
- consider transaction or auto-refresh helpers

### Rule F: Repeated immediate save

Trigger when:

- write calls are almost always followed by `scene_save`

Recommendation:

- evaluate constrained transactional helpers for common edit bundles

### Rule G: Candidate-poor not-found errors

Trigger when:

- `NODE_NOT_FOUND` is frequent and usually has no candidates

Recommendation:

- strengthen search fallback
- enrich error `context` and `suggestion`

## Report Format

Generate one markdown report per analysis run.

Recommended sections:

### 1. Summary

- session count
- tool call count
- success rate
- top failing tools

### 2. Highest Impact Problems

For each problem:

- `problem`
- `evidence`
- `impact`
- `proposed_change`
- `priority`

### 3. Tool-Level Findings

Per tool:

- call count
- fail rate
- median duration
- median result size
- top error codes

### 4. Recommended Backlog Updates

Map the evidence back to:

- core tool changes
- governance updates
- test coverage gaps

## Example Recommendation

```text
problem: node lookup requires too many calls
evidence: median 3.4 calls before first successful mutation; 41% of sessions include repeated node_find on the same parent scope
impact: unnecessary token and latency cost before writes
proposed_change: extend node_find with componentType and add selection_get
priority: high
```

## Suggested Deliverables

### Phase 1

- telemetry event schema
- JSONL file sink
- session registration
- tool-call middleware

### Phase 2

- local analyzer script
- markdown report generator
- first deterministic rules
- session-level usage summary

### Phase 3

- richer error summaries
- trace correlation support
- debug MCP tool for recent operations

### Phase 4

- optional export bundle for issue reports
- optional UI entry in the extension panel

## Recommended Local Commands

Current scripts:

- `npm run telemetry:analyze -- --project=/absolute/path/to/cocos-project`
- `npm run telemetry:report -- --project=/absolute/path/to/cocos-project`

The current implementation reads local JSONL files from the project telemetry
directory and writes a markdown report into the telemetry reports directory.
