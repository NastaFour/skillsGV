---
name: tech-stack-advisor
description: "Select and justify a pragmatic technology stack aligned with project requirements, team proficiency, and catalog skills. Use when proposing architectures or evaluating stack trade-offs for a new project. Do NOT use for locking into a single vendor stack when project constraints require Go, Python, Java, Angular, or native mobile."
license: MIT
compatibility: "Compatible with Claude Code, OpenCode, Cursor, Copilot, Codex, Antigravity. Requires Node 20+ and pnpm 9+."
allowed-tools: Read
metadata:
  trigger: ["tech stack advisor", "choose tech stack", "stack selection"]
  scope: [global, project]
  version: "2.0.0"
---

# Tech Stack Advisor (Polyglot & Requirement-Driven)

Selects the simplest, highest-leverage technology stack grounded in real project constraints (latency, SEO, team experience, deployment target, and operational budget) rather than dogma.

## Decision Matrix (Catalog-Aligned)

| Workload / Surface | Recommended Primary Stack | Catalog Skills |
|---|---|---|
| **Web App (SEO / SSR / Fullstack)** | Next.js 15 App Router + React 19 + Tailwind 4 + Zod 4 | `nextjs-15`, `react-19`, `tailwind-4`, `zod-4` |
| **SPA / Internal Dashboard** | React + Vite + Zustand 5 + Tailwind 4 (or Angular 21+ Signals for enterprise) | `react-vite`, `zustand-5`, `angular-core`, `angular-architecture` |
| **TypeScript API / Edge** | Node 20+ / Hono or Express + PostgreSQL + Prisma + Drizzle | `modern-ts-backend`, `expressjs`, `postgresql`, `prisma-orm` |
| **Python API / Data / AI** | Django REST Framework or FastAPI + pytest + uv | `django-drf`, `pytest`, `rag-knowledge-systems` |
| **High-Concurrency Services / CLI** | Go (`go test` + Bubbletea) or Java 21 + Spring Boot 3 | `go-testing`, `java-21`, `spring-boot-3` |
| **Mobile / Desktop** | Expo / React Native, SwiftUI native, Kotlin Compose, or Electron | `react-native`, `swiftui-native`, `kotlin-android-compose`, `electron` |
| **AI / Agentic Pipelines** | AI SDK 5 + MCP Code-Mode + Prompt-Shield + Context Engineering | `ai-sdk-5`, `mcp-code-mode`, `prompt-shield`, `context-engineering` |

## Selection Routine

1. **Extract Constraints**: Identify target platform, SEO needs, concurrency/IO profile, persistence model, and existing team expertise.
2. **Minimize Moving Parts**: Prefer a modular monolith over microservices until scaling or team boundaries demand separation.
3. **Document Trade-offs**: Record the selected stack and rejected alternatives in an ADR (`tech-escalation-adr`) or feature task log (`odd/tasks/<feature>.md`), never inventing unverified requirements.
