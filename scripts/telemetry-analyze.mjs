import fs from "node:fs";
import path from "node:path";

function usage() {
  console.error(
    "Usage: node scripts/telemetry-analyze.mjs --project=/absolute/project/path | --telemetry-dir=/absolute/telemetry/dir"
  );
  process.exit(2);
}

const args = process.argv.slice(2);
let projectPath = "";
let telemetryDir = "";

for (const arg of args) {
  if (arg.startsWith("--project=")) {
    projectPath = arg.slice("--project=".length);
    continue;
  }

  if (arg.startsWith("--telemetry-dir=")) {
    telemetryDir = arg.slice("--telemetry-dir=".length);
    continue;
  }

  usage();
}

if (!telemetryDir) {
  if (!projectPath) {
    usage();
  }

  telemetryDir = path.join(projectPath, "temp", "cocos-mcp", "telemetry");
}

const eventsPath = path.join(telemetryDir, "events.jsonl");
const sessionsPath = path.join(telemetryDir, "sessions.jsonl");
const reportsDir = path.join(telemetryDir, "reports");

if (!fs.existsSync(eventsPath)) {
  console.error(`Missing telemetry events file: ${eventsPath}`);
  process.exit(1);
}

const events = readJsonLines(eventsPath).filter(
  (event) => event && event.eventType === "tool_call"
);
const sessions = fs.existsSync(sessionsPath) ? readJsonLines(sessionsPath) : [];

if (events.length === 0) {
  console.error(`No tool_call events found in ${eventsPath}`);
  process.exit(1);
}

events.sort(compareEvents);

const summary = buildSummary(events, sessions, telemetryDir);
const report = renderReport(summary);

fs.mkdirSync(reportsDir, { recursive: true });
const reportPath = path.join(reportsDir, `${timestampStamp(new Date())}.md`);
fs.writeFileSync(reportPath, report, "utf8");

console.log(
  JSON.stringify(
    {
      telemetryDir,
      eventsPath,
      sessionsPath: fs.existsSync(sessionsPath) ? sessionsPath : null,
      reportPath,
      totalEvents: summary.totalEvents,
      totalSessions: summary.totalSessions,
      initializedSessions: summary.initializedSessions,
      issueCount: summary.issues.length,
      topTools: summary.toolRows.slice(0, 5).map((row) => ({
        toolName: row.toolName,
        calls: row.calls,
        failureRate: row.failureRate,
      })),
      issueIds: summary.issues.map((issue) => issue.id),
    },
    null,
    2
  )
);

function readJsonLines(filePath) {
  return fs
    .readFileSync(filePath, "utf8")
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line, index) => {
      try {
        return JSON.parse(line);
      } catch (error) {
        throw new Error(
          `Invalid JSONL at ${filePath}:${index + 1}: ${String(error)}`
        );
      }
    });
}

function compareEvents(left, right) {
  const sessionCompare = String(left.sessionId ?? "").localeCompare(
    String(right.sessionId ?? "")
  );
  if (sessionCompare !== 0) {
    return sessionCompare;
  }

  const sequenceCompare = Number(left.sequence ?? 0) - Number(right.sequence ?? 0);
  if (sequenceCompare !== 0) {
    return sequenceCompare;
  }

  return String(left.timestamp ?? "").localeCompare(String(right.timestamp ?? ""));
}

function buildSummary(events, sessions, sourceTelemetryDir) {
  const perTool = new Map();
  const eventsBySession = new Map();
  const sessionRows = [];

  for (const event of events) {
    const toolName = safeString(event.toolName, "unknown_tool");
    if (!perTool.has(toolName)) {
      perTool.set(toolName, {
        toolName,
        calls: 0,
        activeFailures: 0,
        legacyFailures: 0,
        durationMs: [],
        resultBytes: [],
        activeErrorCounts: new Map(),
        legacyNoiseCounts: new Map(),
      });
    }

    const row = perTool.get(toolName);
    row.calls += 1;
    row.durationMs.push(safeNumber(event.durationMs));
    row.resultBytes.push(safeNumber(event.resultBytes));

    const sessionId = safeString(event.sessionId, "unknown_session");
    if (!eventsBySession.has(sessionId)) {
      eventsBySession.set(sessionId, []);
    }

    eventsBySession.get(sessionId).push(event);
  }

  for (const sessionEvents of eventsBySession.values()) {
    sessionEvents.sort(compareEvents);
  }

  const legacyNoiseCounts = classifyLegacyNoise(eventsBySession);
  const activeErrorCounts = new Map();

  for (const event of events) {
    const row = perTool.get(safeString(event.toolName, "unknown_tool"));
    if (!event.success) {
      const errorCode = safeString(event.errorCode, "UNKNOWN_ERROR");
      if (event.legacyNoiseTag) {
        row.legacyFailures += 1;
        incrementMap(row.legacyNoiseCounts, event.legacyNoiseTag);
      } else {
        row.activeFailures += 1;
        incrementMap(row.activeErrorCounts, errorCode);
        incrementMap(activeErrorCounts, errorCode);
      }
    }
  }

  for (const [sessionId, sessionEvents] of eventsBySession.entries()) {
    sessionRows.push(buildSessionRow(sessionId, sessionEvents, sessions));
  }

  const toolRows = Array.from(perTool.values())
    .map((row) => ({
      toolName: row.toolName,
      calls: row.calls,
      activeFailures: row.activeFailures,
      legacyFailures: row.legacyFailures,
      failureRate: percentage(row.activeFailures, row.calls),
      medianDurationMs: median(row.durationMs),
      medianResultBytes: median(row.resultBytes),
      topErrors: topMapEntries(row.activeErrorCounts, 3),
      legacyNoise: topMapEntries(row.legacyNoiseCounts, 2),
    }))
    .sort((left, right) => {
      if (right.calls !== left.calls) {
        return right.calls - left.calls;
      }

      return left.toolName.localeCompare(right.toolName);
    });

  const issues = [
    ...detectLargeReadIssues(eventsBySession),
    ...detectSnapshotFirstNavigation(eventsBySession),
    ...detectLookupLoops(eventsBySession),
    ...detectApplyWritesWithoutIdempotencyKey(eventsBySession),
    ...detectHighErrorCode(events, "NODE_NOT_FOUND", {
      minimumCount: 3,
      minimumRate: 0.1,
      title: "Frequent missing-node lookup failures",
      recommendation:
        "Tighten target resolution guidance, prefer node_find before name-only writes, and improve candidate hints for failed lookups.",
    }),
    ...detectHighErrorCode(events, "REVISION_CONFLICT", {
      minimumCount: 2,
      minimumRate: 0.05,
      title: "Frequent revision conflicts during writes",
      recommendation:
        "Prioritize expectedRevision guidance, enforce idempotency for apply writes, and consider better conflict recovery hints in tool errors.",
    }),
    ...detectOrphanPreviews(eventsBySession),
    ...detectWriteThenSave(eventsBySession),
  ].sort((left, right) => right.severity - left.severity || left.id.localeCompare(right.id));

  return {
    generatedAt: new Date().toISOString(),
    sourceTelemetryDir,
    totalEvents: events.length,
    totalSessions: eventsBySession.size,
    initializedSessions: sessions.length,
    sessionIds: Array.from(eventsBySession.keys()).sort(),
    sessionRows: sessionRows.sort((left, right) =>
      String(right.startedAt).localeCompare(String(left.startedAt))
    ),
    toolRows,
    topErrorCodes: topMapEntries(activeErrorCounts, 10),
    legacyNoiseCounts: topMapEntries(legacyNoiseCounts, 10),
    issues,
  };
}

function buildSessionRow(sessionId, sessionEvents, sessions) {
  const sessionRecord = sessions.find((session) => session.sessionId === sessionId) ?? {};
  let failures = 0;
  let previewWrites = 0;
  let applyWrites = 0;
  let idempotentApplyWrites = 0;
  let idempotentReplays = 0;
  let largeReads = 0;

  for (const event of sessionEvents) {
    if (!event.success) {
      failures += 1;
    }

    if (String(event.mode) === "preview") {
      previewWrites += 1;
    }

    if (String(event.mode) === "apply") {
      applyWrites += 1;
      if (event.argsSummary?.hasIdempotencyKey === true) {
        idempotentApplyWrites += 1;
      }
      if (
        event.success &&
        event.argsSummary?.hasIdempotencyKey === true &&
        safeNumber(event.sceneRevisionBefore) === safeNumber(event.sceneRevisionAfter)
      ) {
        idempotentReplays += 1;
      }
    }

    if (
      event.success &&
      (String(event.toolName) === "scene_tree" ||
        String(event.toolName) === "scene_snapshot") &&
      safeNumber(event.resultBytes) >= 3_000
    ) {
      largeReads += 1;
    }
  }

  return {
    sessionId,
    isLegacyAnonymous: sessionId === "unknown_session",
    startedAt: safeString(sessionRecord.startedAt, safeString(sessionEvents[0]?.timestamp, "")),
    hostName:
      sessionId === "unknown_session"
        ? "legacy-anonymous"
        : safeString(sessionRecord.hostName, "unknown-host"),
    calls: sessionEvents.length,
    failures,
    previewWrites,
    applyWrites,
    idempotentApplyWrites,
    idempotentReplays,
    largeReads,
  };
}

function detectLargeReadIssues(eventsBySession) {
  const largeReadTools = new Set(["scene_tree", "scene_snapshot"]);
  const largeReadThreshold = 3_000;
  let occurrences = 0;
  let followedByTargetedCall = 0;
  let maxBytes = 0;

  for (const sessionEvents of eventsBySession.values()) {
    for (let index = 0; index < sessionEvents.length; index += 1) {
      const event = sessionEvents[index];
      if (!event.success || !largeReadTools.has(String(event.toolName))) {
        continue;
      }

      const bytes = safeNumber(event.resultBytes);
      if (bytes < largeReadThreshold) {
        continue;
      }

      occurrences += 1;
      maxBytes = Math.max(maxBytes, bytes);

      const nextEvents = sessionEvents.slice(index + 1, index + 4);
      if (
        nextEvents.some(
          (candidate) =>
            candidate.success &&
            hasTargetSelector(candidate.argsSummary) &&
            String(candidate.toolName) !== String(event.toolName)
        )
      ) {
        followedByTargetedCall += 1;
      }
    }
  }

  if (occurrences === 0) {
    return [];
  }

  return [
    {
      id: "overfetching-read",
      severity: followedByTargetedCall >= 2 ? 3 : 2,
      title: "Large scene reads are still being used as lookup steps",
      evidence: [
        `${occurrences} large scene read call(s) exceeded ${largeReadThreshold} bytes`,
        `${followedByTargetedCall} large read(s) were followed by targeted node calls within 3 steps`,
        `largest scene read result was ${maxBytes} bytes`,
      ],
      recommendation:
        "Keep brief scene reads tight, encourage root-scoped queries, and prefer node_find or selection_get before requesting full scene snapshots.",
    },
  ];
}

function classifyLegacyNoise(eventsBySession) {
  const sceneAccessTools = new Set([
    "scene_status",
    "scene_snapshot",
    "node_snapshot",
  ]);
  const nonSceneDiagnosticTools = new Set(["editor_status", "debug_recent_operations"]);
  const counts = new Map();

  for (const sessionEvents of eventsBySession.values()) {
    const candidateFailures = sessionEvents.filter(
      (event) =>
        !event.success &&
        safeString(event.errorCode) === "INTERNAL_ERROR" &&
        sceneAccessTools.has(String(event.toolName)) &&
        safeNumber(event.resultBytes) === 0
    );

    if (candidateFailures.length === 0) {
      continue;
    }

    const hasSuccessfulNonDiagnosticTool = sessionEvents.some(
      (event) =>
        event.success &&
        !nonSceneDiagnosticTools.has(String(event.toolName))
    );

    if (hasSuccessfulNonDiagnosticTool) {
      continue;
    }

    for (const event of candidateFailures) {
      event.legacyNoiseTag = "legacy_no_active_scene_internal_error";
      incrementMap(counts, event.legacyNoiseTag);
    }
  }

  return counts;
}

function detectSnapshotFirstNavigation(eventsBySession) {
  const snapshotTools = new Set(["scene_snapshot", "node_snapshot"]);
  const lightLookupTools = new Set([
    "node_find",
    "node_get",
    "scene_tree",
    "selection_get",
  ]);
  let snapshotFirstSessions = 0;
  let revertedToLookupSessions = 0;
  let totalSnapshotBytes = 0;

  for (const sessionEvents of eventsBySession.values()) {
    const meaningfulEvents = sessionEvents.filter(
      (event) =>
        event.success &&
        !["editor_status", "scene_status", "scene_save"].includes(
          String(event.toolName)
        )
    );
    const firstMeaningful = meaningfulEvents[0];
    if (!firstMeaningful || !snapshotTools.has(String(firstMeaningful.toolName))) {
      continue;
    }

    snapshotFirstSessions += 1;
    totalSnapshotBytes += safeNumber(firstMeaningful.resultBytes);

    const remainder = meaningfulEvents.slice(1, 6);
    if (
      remainder.some((event) => lightLookupTools.has(String(event.toolName)))
    ) {
      revertedToLookupSessions += 1;
    }
  }

  if (snapshotFirstSessions === 0) {
    return [];
  }

  return [
    {
      id: "snapshot-first-navigation",
      severity:
        snapshotFirstSessions >= 3 || revertedToLookupSessions >= 2 ? 3 : 2,
      title: "Some sessions still use snapshot tools as the first navigation step",
      evidence: [
        `${snapshotFirstSessions} session(s) used scene_snapshot or node_snapshot as the first meaningful non-status tool`,
        `${revertedToLookupSessions} of those session(s) later fell back to lighter lookup tools within 5 more calls`,
        `average first snapshot size was ${Math.round(totalSnapshotBytes / snapshotFirstSessions)} bytes`,
      ],
      recommendation:
        "Guide the AI host toward node_find, node_get, scene_tree, or selection_get before snapshot tools, and reserve snapshots for second-pass layout reasoning.",
    },
  ];
}

function detectLookupLoops(eventsBySession) {
  let loopCount = 0;
  let sessionCount = 0;

  for (const sessionEvents of eventsBySession.values()) {
    let sessionHasLoop = false;

    for (let index = 0; index <= sessionEvents.length - 3; index += 1) {
      const window = sessionEvents.slice(index, index + 3).map((event) => String(event.toolName));
      const isNodeLoop =
        window[0] === "node_find" && window[1] === "node_get" && window[2] === "node_find";
      const isTreeLoop =
        window[0] === "scene_tree" &&
        window[1] === "node_find" &&
        window[2] === "scene_tree";

      if (isNodeLoop || isTreeLoop) {
        loopCount += 1;
        sessionHasLoop = true;
      }
    }

    if (sessionHasLoop) {
      sessionCount += 1;
    }
  }

  if (loopCount === 0) {
    return [];
  }

  return [
    {
      id: "lookup-loop",
      severity: loopCount >= 3 ? 3 : 2,
      title: "Repeated lookup loops suggest query friction",
      evidence: [
        `${loopCount} lookup loop(s) matched node_find/node_get/node_find or scene_tree/node_find/scene_tree`,
        `${sessionCount} session(s) contained at least one lookup loop`,
      ],
      recommendation:
        "Use telemetry evidence to refine node_find filters, selection-aware flows, and summary read defaults before adding new overlapping query tools.",
    },
  ];
}

function detectApplyWritesWithoutIdempotencyKey(eventsBySession) {
  let applyWrites = 0;
  let missingKeyWrites = 0;
  const byTool = new Map();

  for (const sessionEvents of eventsBySession.values()) {
    for (const event of sessionEvents) {
      if (String(event.mode) !== "apply") {
        continue;
      }

      applyWrites += 1;
      if (event.argsSummary?.hasIdempotencyKey === true) {
        continue;
      }

      missingKeyWrites += 1;
      incrementMap(byTool, safeString(event.toolName, "unknown_tool"));
    }
  }

  if (
    applyWrites === 0 ||
    missingKeyWrites < 2 ||
    missingKeyWrites / applyWrites < 0.2
  ) {
    return [];
  }

  return [
    {
      id: "missing-idempotency-key",
      severity: missingKeyWrites >= 3 ? 3 : 2,
      title: "A meaningful share of apply writes still omit idempotencyKey",
      evidence: [
        `${missingKeyWrites} of ${applyWrites} apply write attempt(s) did not include idempotencyKey`,
        `this counts apply attempts regardless of success, because retry safety should be present before execution`,
        `top affected tools: ${formatMapEntries(topMapEntries(byTool, 3))}`,
      ],
      recommendation:
        "Update the AI host calling contract so all apply-mode writes send idempotencyKey by default, especially for retry-prone workflows.",
    },
  ];
}

function detectHighErrorCode(events, errorCode, options) {
  const matching = events.filter(
    (event) => !event.success && String(event.errorCode) === errorCode
  );
  const total = events.length;
  const rate = total === 0 ? 0 : matching.length / total;

  if (matching.length < options.minimumCount || rate < options.minimumRate) {
    return [];
  }

  const byTool = new Map();
  for (const event of matching) {
    incrementMap(byTool, safeString(event.toolName, "unknown_tool"));
  }

  return [
    {
      id: `error-${errorCode.toLowerCase()}`,
      severity: matching.length >= options.minimumCount * 2 ? 3 : 2,
      title: options.title,
      evidence: [
        `${matching.length} ${errorCode} failure(s), ${formatPercent(rate)} of all tool calls`,
        `top affected tools: ${formatMapEntries(topMapEntries(byTool, 3))}`,
      ],
      recommendation: options.recommendation,
    },
  ];
}

function detectOrphanPreviews(eventsBySession) {
  let previewCount = 0;
  let orphanCount = 0;

  for (const sessionEvents of eventsBySession.values()) {
    for (let index = 0; index < sessionEvents.length; index += 1) {
      const event = sessionEvents[index];
      if (!event.success || String(event.mode) !== "preview") {
        continue;
      }

      previewCount += 1;
      const signature = applySignature(event);
      const remainder = sessionEvents.slice(index + 1, index + 6);
      const followedByApply = remainder.some(
        (candidate) =>
          candidate.success &&
          String(candidate.mode) === "apply" &&
          applySignature(candidate) === signature
      );

      if (!followedByApply) {
        orphanCount += 1;
      }
    }
  }

  if (previewCount === 0 || orphanCount / previewCount < 0.5) {
    return [];
  }

  return [
    {
      id: "orphan-preview",
      severity: orphanCount >= 3 ? 2 : 1,
      title: "Many preview writes do not progress to apply",
      evidence: [
        `${orphanCount} of ${previewCount} preview write call(s) had no matching apply within 5 later events`,
      ],
      recommendation:
        "Check whether preview payloads are too verbose or ambiguous, and consider clearer apply guidance after successful previews.",
    },
  ];
}

function detectWriteThenSave(eventsBySession) {
  const writeTools = new Set([
    "node_create",
    "node_update",
    "node_move",
    "node_delete",
    "component_add",
    "component_update",
    "component_remove",
  ]);

  let writeCount = 0;
  let followedBySaveCount = 0;

  for (const sessionEvents of eventsBySession.values()) {
    for (let index = 0; index < sessionEvents.length; index += 1) {
      const event = sessionEvents[index];
      if (
        !event.success ||
        String(event.mode) !== "apply" ||
        !writeTools.has(String(event.toolName))
      ) {
        continue;
      }

      writeCount += 1;
      const nextEvents = sessionEvents.slice(index + 1, index + 3);
      if (
        nextEvents.some(
          (candidate) => candidate.success && String(candidate.toolName) === "scene_save"
        )
      ) {
        followedBySaveCount += 1;
      }
    }
  }

  if (writeCount === 0 || followedBySaveCount / writeCount < 0.5) {
    return [];
  }

  return [
    {
      id: "write-then-save",
      severity: followedBySaveCount >= 3 ? 2 : 1,
      title: "Writes are frequently followed by explicit scene_save",
      evidence: [
        `${followedBySaveCount} of ${writeCount} apply write call(s) were followed by scene_save within 2 later events`,
      ],
      recommendation:
        "Document save expectations clearly now, and use evidence from repeated patterns before deciding whether a constrained write-and-save helper is justified.",
    },
  ];
}

function renderReport(summary) {
  const lines = [
    "# Cocos MCP Telemetry Report",
    "",
    `- generatedAt: ${summary.generatedAt}`,
    `- telemetryDir: ${summary.sourceTelemetryDir}`,
    `- sessionsWithToolCalls: ${summary.totalSessions}`,
    `- initializedSessions: ${summary.initializedSessions}`,
    `- toolCalls: ${summary.totalEvents}`,
    "",
    "## Session Summary",
    "",
    "| Session | Started | Host | Calls | Failures | Preview writes | Apply writes | Apply writes with key | Idempotent replays | Large reads |",
    "| --- | --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |",
    ...summary.sessionRows.map((row) =>
      `| ${row.isLegacyAnonymous ? "legacy-anonymous-events" : truncateMiddle(row.sessionId, 18)} | ${shortTimestamp(row.startedAt)} | ${row.hostName} | ${row.calls} | ${row.failures} | ${row.previewWrites} | ${row.applyWrites} | ${row.idempotentApplyWrites} | ${row.idempotentReplays} | ${row.largeReads} |`
    ),
    "",
    "## Tool Summary",
    "",
    "| Tool | Calls | Failure % | Legacy noise | Median ms | Median bytes | Top errors |",
    "| --- | ---: | ---: | ---: | ---: | ---: | --- |",
    ...summary.toolRows.map((row) =>
      `| ${row.toolName} | ${row.calls} | ${row.failureRate} | ${row.legacyFailures} | ${row.medianDurationMs} | ${row.medianResultBytes} | ${formatMapEntries(row.topErrors)} |`
    ),
    "",
    "## Top Error Codes",
    "",
    ...(summary.topErrorCodes.length > 0
      ? summary.topErrorCodes.map(
          ([errorCode, count]) => `- ${errorCode}: ${count} call(s)`
        )
      : ["- none"]),
    "",
    "## Legacy Noise",
    "",
    ...(summary.legacyNoiseCounts.length > 0
      ? summary.legacyNoiseCounts.map(
          ([legacyTag, count]) => `- ${legacyTag}: ${count} call(s)`
        )
      : ["- none"]),
    "",
    "## Calling Quality",
    "",
    ...renderCallingQuality(summary),
    "",
    "## Recommendations",
    "",
    ...(summary.issues.length > 0
      ? summary.issues.flatMap((issue, index) => [
          `${index + 1}. ${issue.title}`,
          `Evidence: ${issue.evidence.join(" | ")}`,
          `Recommendation: ${issue.recommendation}`,
          "",
        ])
      : ["1. No deterministic issue rule fired on the current telemetry sample.", ""]),
  ];

  return `${lines.join("\n").trimEnd()}\n`;
}

function renderCallingQuality(summary) {
  const applyWrites = summary.sessionRows.reduce(
    (total, row) => total + row.applyWrites,
    0
  );
  const idempotentApplyWrites = summary.sessionRows.reduce(
    (total, row) => total + row.idempotentApplyWrites,
    0
  );
  const idempotentReplays = summary.sessionRows.reduce(
    (total, row) => total + row.idempotentReplays,
    0
  );

  const lines = [
    `- apply writes observed: ${applyWrites}`,
    `- apply writes with idempotencyKey: ${idempotentApplyWrites}`,
    `- idempotent replays observed: ${idempotentReplays}`,
  ];

  if (applyWrites > 0 && applyWrites === idempotentApplyWrites) {
    lines.push("- idempotency coverage: all observed apply writes carried idempotencyKey");
  } else if (applyWrites > 0) {
    lines.push(
      `- idempotency coverage: ${formatPercent(
        idempotentApplyWrites / applyWrites
      )}`
    );
  } else {
    lines.push("- idempotency coverage: no apply writes observed in this sample");
  }

  return lines;
}

function safeString(value, fallback = "") {
  return typeof value === "string" && value.trim() ? value.trim() : fallback;
}

function safeNumber(value) {
  return typeof value === "number" && Number.isFinite(value) ? value : 0;
}

function incrementMap(map, key) {
  map.set(key, (map.get(key) ?? 0) + 1);
}

function topMapEntries(map, limit) {
  return Array.from(map.entries())
    .sort((left, right) => right[1] - left[1] || String(left[0]).localeCompare(String(right[0])))
    .slice(0, limit);
}

function percentage(numerator, denominator) {
  if (denominator === 0) {
    return "0.0";
  }

  return (numerator / denominator * 100).toFixed(1);
}

function formatPercent(value) {
  return `${(value * 100).toFixed(1)}%`;
}

function median(values) {
  if (!values.length) {
    return 0;
  }

  const sorted = [...values].sort((left, right) => left - right);
  const middle = Math.floor(sorted.length / 2);
  if (sorted.length % 2 === 1) {
    return sorted[middle];
  }

  return Math.round((sorted[middle - 1] + sorted[middle]) / 2);
}

function formatMapEntries(entries) {
  if (!entries.length) {
    return "none";
  }

  return entries.map(([key, count]) => `${key}:${count}`).join(", ");
}

function hasTargetSelector(argsSummary) {
  if (!argsSummary || typeof argsSummary !== "object" || Array.isArray(argsSummary)) {
    return false;
  }

  return (
    typeof argsSummary.targetKind === "string" ||
    argsSummary.hasName === true ||
    argsSummary.hasUuid === true ||
    argsSummary.hasPath === true
  );
}

function applySignature(event) {
  const argsSummary = event.argsSummary && typeof event.argsSummary === "object"
    ? event.argsSummary
    : {};
  const props = [
    "toolName",
    "targetKind",
    "hasName",
    "hasUuid",
    "hasPath",
    "componentType",
    "propKeys",
  ];

  return JSON.stringify(
    Object.fromEntries(
      props.map((key) => [
        key,
        key === "toolName" ? safeString(event.toolName, "") : argsSummary[key],
      ])
    )
  );
}

function timestampStamp(date) {
  const year = String(date.getFullYear());
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  const hour = String(date.getHours()).padStart(2, "0");
  const minute = String(date.getMinutes()).padStart(2, "0");
  return `${year}-${month}-${day}-${hour}${minute}`;
}

function shortTimestamp(value) {
  if (!value) {
    return "";
  }

  return String(value).replace("T", " ").replace(".000Z", "Z");
}

function truncateMiddle(value, maxLength) {
  const text = String(value);
  if (text.length <= maxLength) {
    return text;
  }

  const lead = Math.ceil((maxLength - 3) / 2);
  const tail = Math.floor((maxLength - 3) / 2);
  return `${text.slice(0, lead)}...${text.slice(text.length - tail)}`;
}
