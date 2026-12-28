# MoniBot

MoniBot is a virtual teaching assistant that joins Matrix/LiveKit calls and tutors *Fundamentals of Programming* by voice. It is also a research instrument: the sessions it runs produce the data of a study.

This file holds the repo-wide rules. Area detail lives in `.claude/rules/*.md`, loaded by path when you work on matching files; read the relevant one before editing in that area.

## Workspaces

Modular monolith on Bun Workspaces and Turborepo:

- `apps/web`: Next.js (App Router) frontend.
- `apps/api`: Bun + Hono HTTP/RPC backend.
- `apps/agent-worker`: LiveKit Agents worker (Silero VAD → STT, Whisper by default → RAG → LLM → Piper TTS). The LLM is Ollama by default, or a hosted service when the `LLM_*` variables are set.
- `packages/db`: PostgreSQL 16 + pgvector schema, Drizzle client, vector queries, migrations.
- `packages/auth`: Better Auth configuration shared by web and API.
- `packages/types`: Zod contracts, constants and prompts.
- `packages/outbound`: which addresses a connection may reach, and a `fetch` and a WebSocket that enforce it.
- `packages/logger`: structured logger, `createLogger('ModuleName')`.
- `packages/tsconfig`: strict TypeScript presets.

| Rule | Scope |
|---|---|
| `01-monorepo-tooling.md` | root configs, `package.json`s, tsconfig presets, package boundaries |
| `02-backend-hono.md` | `apps/api/**`: RPC chaining, validation, layers, error envelope, auth |
| `03-database-drizzle.md` | `packages/db/**`: schema split, pgvector, queries, migrations |
| `04-frontend-nextjs.md` | `apps/web/**`: RSC boundary, typed RPC client, TanStack Query, Zustand, design system |
| `05-voice-agent-matrix.md` | `apps/agent-worker/**`, LiveKit/Matrix/telemetry code in the API, `docker/**` |
| `06-shared-contracts.md` | `packages/types/**`: schema naming, envelopes, constants |

## Research invariants

- Each session has two independent variables, `ragEnabled` and `avatarEnabled`. They never change after creation, and the API never sends them to students. The live call events (search status, sources) are the decided exception.
- The two RAG conditions differ **only** by the system message with the retrieved material.
- MoniBot guides the student's reasoning; it never hands out a complete solution to an assignment.
- Every measured turn stores all its latencies in integer milliseconds. `ttsLatencyMs` covers the first sentence only, and the parts do not add up to `totalE2eLatencyMs`; the README defines each one.
- A turn that could not be fully measured goes to `discarded_turns` with a reason, never to `interaction_logs` with made-up values. A failed retrieval never becomes an answer without RAG.
- A change to the prompt, a model, retrieval or latency must be dated and recorded in the methodology.
- Migrations are additive. Never drop or rewrite collected data without asking.
- Transcripts, answers and evaluations are never logged to stdout; they go only to their tables.
- Railway is for test data only, never real student data.

## Code conventions

- **Tooling**: Bun only (never `npm`, `yarn` or `pnpm`) and Biome only (never ESLint or Prettier).
- **Types**: no `any`, `@ts-ignore` or non-null `!`. Use `unknown` with Zod or a narrowing guard. `import type` for type-only imports.
- **Contracts**: every payload between processes is a Zod schema in `@monibot/types`, used by both sides. The web app calls the API only through `hc<AppType>`.
- **Imports**: packages only through their `exports` entry points.
- **Names**: files and folders `kebab-case` (`rag.service.ts`, `element-call-frame.tsx`), React components `PascalCase`, functions and variables `camelCase`, SQL identifiers `snake_case`.
- **Frontend design**: every visual change in `apps/web` follows `docs/design-system/DESIGN.md`, with the exceptions listed in the `README.md` beside it.
- **Logging**: `createLogger`, never `console.*`.
- **Env**: `apps/api` and `apps/agent-worker` parse `process.env` once, in `src/env.ts`; packages read only their own documented variables. `apps/web` has no `src/env.ts` yet and reads `API_INTERNAL_URL` directly; do not add other direct reads.
- **Comments**: names explain *what*; a comment exists only for a non-obvious *why*. TSDoc on exported APIs. No banner separators or commented-out code.
- **Unused bindings** fail lint: delete them instead of prefixing `_`.

## Working agreements

- Commits, pull requests, `docs/` and participant-facing screens are in Brazilian Portuguese. Code, comments and `.claude/` are in English.
- One theme per pull request; never mix a refactor with a behavior change.
- `docs/REFATORACAO.md` holds the plan and the decisions: read it before proposing structural work. `docs/ARCHITECTURE.md` describes the original version, not the current one.
- Start the stack with `bun run up` and stop it with `bun run down`.

## Testing

Prefer tests that hit real boundaries over unit tests that restate the implementation:

- Pure, high-value logic (SUS scoring, chunking, turn assembly) gets focused `bun test` specs, written from its failure modes *before* the code.
- Endpoints are verified against the running API with a real Postgres, not by mocking Drizzle.
- Never write tests that only assert that schemas accept valid input, or that mock every collaborator and assert call arguments.

## Before declaring a change done

Run from the repo root (`/check` does the first two):

```bash
bun run typecheck                    # every workspace via Turborepo
bunx @biomejs/biome check --write .  # format + lint with autofix
bun run test                         # unit specs in every workspace
```

When a check fails, fix the code; never relax the rule or the config.

| Changed | Also run |
|---|---|
| `packages/db/src/schema/**` | `bun run db:generate`, twice: the second run must report no changes |
| `apps/api` | `bun run --cwd apps/api test:e2e` |
| `apps/agent-worker` or the call | `bun run --cwd apps/agent-worker test:voice-e2e <sessionId>` |

The end-to-end suites need the running stack; see *Testing* in `README.md`. If you could not run one, say so.
