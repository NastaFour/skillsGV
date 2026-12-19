---
name: backend-driven
description: "Trigger: backend-driven, verify-backend-gates, Backend Read, api architecture, backend gate, rest endpoint, microservice, database schema. Use before generating or refactoring any API, service, worker, or backend module to run the 3-Phase Backend Engine (Phase 1 3-line Backend Read & contract design, Phase 2 composable <=5 capability loading, Phase 3 deterministic verify-backend-gates.mjs audit). Do NOT use for purely visual UI/CSS tasks without API, data, or server logic."
license: MIT
compatibility: "Compatible with Claude Code, OpenCode, Cursor, Copilot, Codex, Antigravity. Requires Node 20+ and pnpm 9+."
allowed-tools: Bash(node:*,pnpm:*,git:*) Read Write
allows-script-exec: "verify-backend-gates.mjs spawns sibling 04-backend audit scripts via node:child_process"
metadata:
  trigger: ["backend-driven", "verify-backend-gates", "backend read", "backend gate", "api architecture", "rest endpoint", "graphql api", "database schema", "backend service"]
  scope: [global, project]
  version: "1.0.0"
---

# ⚙️ Backend-Driven Development — 3-Phase Backend Engine & Gate

Enforces secure, schema-validated, bounded backend engineering across **3 non-blocking phases** (`<= 5` skills/turn) anchored on the **3-Line `Backend Read`**, composable domain skills, and deterministic **`verify-backend-gates.mjs`**.

## 🚦 Execution Topology & Fast-Path

- **Small Change (`< 50` backend lines, single module/endpoint)**: Edit inline following RED -> GREEN TDD, run focused tests + `verify-backend-gates.mjs` (`Backend Read` is optional on frontier reasoning models).
- **Large / High-Risk Change (auth, schema migrations, public contracts, concurrency)**: Track in `odd/tasks/<feature>.md` (+ Engram mirror when available), record contract notes (`Runtime & Boundary`, `Schema & Validation`, `Data & Bounds`), slice work units (`~400` lines), and run deterministic gates + at most 1 blind critic on High-Risk items.

## 🔄 The 3-Phase Backend Engine

### Phase 1 — Contract First (`Backend Read`, optional chat output on frontier models)
Confirm before touching backend code (write into `odd/tasks/<feature>.md` on Large work; keep concise/internal on frontier models):
- **Runtime & Boundary**: Target framework, transport, entrypoints, and environment/secret boundaries (zero hardcoded fallbacks).
- **Schema & Validation**: Request/payload schema validator (`zod`, `valibot`, `pydantic`, SQL constraints) at every trust boundary + typed error envelopes.
- **Data & Bounds**: Parameterized queries only, bounded pagination (`take`/`limit`), idempotency/locking on mutations, and explicit timeouts on I/O.

### Phase 2 — Composable Backend Capability Matrix (`<= 5` skills/turn)
Load only relevant domain skills cleanly alongside `backend-driven`:
- **Contracts, Fullstack Bridge & Auth**: `api-design`, `modern-ts-backend`, `api-response-normalizer`, `prisma-frontend-types`, `jwt-bcrypt`, `security-audit`
- **Data & Concurrency**: `postgresql`, `prisma-orm`, `booking-scheduling-domain`
- **Resilience & Ops**: `rate-limiting-design`, `background-jobs-queues`, `file-uploads-storage`, `notifications-multichannel`, `reports-exports`, `nodejs-module-loading`, `performance-refactor`, `observability`, `monitoring`
- **Fullstack Contract Bridge**: On fullstack work (`isUiTask && isBackendTask`), freeze `api_contract_paths` (e.g. `src/types/api.ts` or OpenAPI/Zod schema) in Phase 1 before parallel `frontend-builder` and backend implementation.

### Phase 3 — Deterministic Gate (`verify-backend-gates.mjs`)
Run after implementation and before completion:
```bash
# Installed project (e.g. .claude/skills/ or .opencode/skills/); in the catalog repo use 04-backend/backend-driven/scripts/verify-backend-gates.mjs
node <skills-dir>/backend-driven/scripts/verify-backend-gates.mjs --srcDir <src-dir> --rootDir <root-dir> [--live <http://localhost:PORT>] [--strict] --json
```
- Automatically chains applicable sibling checkers (`check-id-consistency`, `check-limiters`, `check-jobs`, `check-booking-queries`, `check-uploads`, `check-notifications`, `check-reports`, `check-env-loading`) based on detected stack signals.
- Runs 8 built-in deterministic static guards (`raw-sql-interpolation` single & multi-line, `hardcoded-secret-fallback`, `unsafe-cors-wildcard-credentials`, `empty-catch-block`, per-handler `unvalidated-mutation-body`, `unbounded-list-query` across Prisma/SQL/Drizzle, `n-plus-one-query-in-loop`, and `unsafe-migration-ddl` in `.sql` migrations) plus optional `--live <url>` HTTP CORS/header/status probing. Pass `--strict` in CI/release audits to fail on warnings.
