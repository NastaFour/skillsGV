# MCP Code-Mode Implementation Patterns

## 1. Typed Module Layout (On-Demand Discovery)

Expose MCP tools as a lightweight filesystem tree rather than 60+ eager JSON tool definitions:

```text
mcp-sdk/
├── index.d.ts          # 1-line exports per server
├── github.d.ts         # createIssue, listPullRequests, getDiff
├── postgres.d.ts       # queryReadOnly, explainPlan
└── gdrive.d.ts         # searchFiles, readDocSummary
```

The agent reads only `github.d.ts` when working on GitHub tasks—saving tens of thousands of schema tokens per turn.

## 2. Single-Turn Multi-Step Aggregation

Instead of 12 back-and-forth LLM tool calls (each re-sending full conversation history + intermediate JSON), run one script:

```js
// Executed inside bounded sandbox; only compact summary reaches LLM stdout
import * as github from "./mcp-sdk/github.mjs";

const prs = await github.listPullRequests({ state: "open", limit: 100 });
const stale = prs
  .filter((pr) => Date.now() - Date.parse(pr.updatedAt) > 14 * 86400_000)
  .map(({ number, title, author }) => ({ number, title, author: author.login }));

console.log(JSON.stringify({ totalOpen: prs.length, staleCount: stale.length, stale: stale.slice(0, 15) }));
```

## 3. Privacy & Security Guardrails

- **Tokenization / Redaction**: Strip `Bearer ...`, emails, or internal tokens inside the code runtime before emitting `stdout`.
- **Timeout & Output Cap**: Bound script execution (`timeout <= 30s`) and truncate oversized `stdout` (`<= 8 KB`) with counts + sample slice.
- **No Unchecked `eval` / Dynamic Imports**: Reject scripts attempting `child_process`, `.env` reads combined with HTTP sinks, or dynamic code execution (`skill-spector` `SC3`, `TT1`).
