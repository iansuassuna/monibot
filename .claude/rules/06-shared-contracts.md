---
description: Zod single source of truth in @monibot/types — schema naming, envelopes, constants, and how API/web/worker consume contracts
paths:
  - "packages/types/**"
---

# Shared Contracts — `@monibot/types`

## Purpose

Every payload that crosses a process boundary (web ↔ api, worker ↔ api, SSE, DB JSONB columns) is defined **once** here as a Zod schema. Types are inferred from schemas, never hand-written alongside them.

## Layout

```
packages/types/src/
├── index.ts          # barrel
├── constants.ts      # as const tuples + numeric constants (EMBEDDING_DIMENSIONS, KNOWLEDGE_CATEGORIES…)
├── common.ts         # api envelopes, pagination, uuid/likert primitives
├── knowledge.ts      # documents, chunks, retrieval
├── pipelines.ts      # v1 pipeline of a session: one flat object, speech fixed per deployment
├── pipeline-adapters.ts # stages, adapters that exist in code, connections and models (public part)
├── connections.ts    # what researchers may see and change of a connection; the environment's own
├── pipeline-config.ts   # v2 configuration, reader of stored v1/v2, validation issues
├── session-pipeline.ts  # the version a session was created with (v1 or v2), versions on offer
├── managed-pipelines.ts # what researchers edit: draft, published version, editor catalog
├── sessions.ts       # tutoring sessions, call credentials, agent dispatch and presence
├── telemetry.ts      # interaction logs, agent state, analytics
└── evaluations.ts    # SUS / TAM
```

## Conventions

- Schema names are `camelCase` + `Schema`: `createTutoringSessionSchema`. The inferred type drops the suffix and is `PascalCase`: `export type CreateTutoringSession = z.infer<typeof createTutoringSessionSchema>`.
- Request schemas: `create*Schema`, `update*Schema`, `*QuerySchema`, `*ParamsSchema`. Response DTOs: `*Schema` named after the resource (`tutoringSessionSchema`).
- Enumerations: an `as const` tuple in `constants.ts` (`KNOWLEDGE_CATEGORIES`), a `z.enum(TUPLE)` here, and a `pgEnum(..., TUPLE)` in `@monibot/db`. Never repeat the literal values elsewhere.
- Dates on the wire are ISO strings (`z.iso.datetime()`); the API serializes `Date` before responding.
- Use `z.coerce` only for `query`/`param` targets (strings on the wire). JSON bodies are strict.
- Defaults that matter to the experiment (`ragEnabled`, `avatarEnabled`, `topK`, `minScore`) are declared with `.default()` here so API and UI agree.
- This package depends on `zod` only. No Node/Bun/DOM APIs, no logger, no DB.

## Consumption

- `apps/api`: `zValidator('json', createTutoringSessionSchema)`.
- `apps/web`: `zodResolver(createTutoringSessionSchema)` and inferred types for props.
- `apps/agent-worker`: parse API responses with `.parse()`; build telemetry with `interactionLogCreateSchema`.
- `@monibot/db`: `.$type<RetrievedChunk[]>()` for JSONB columns.

## Pipeline configurations

- A stored configuration without `schemaVersion` is v1. Read it with `storedPipelineConfigSchema`; never rewrite it or add the field to it.
- v2 objects are strict and hold neither addresses nor keys, only the connection's revision.
- What ran is recorded in the same shape as what was asked: `reportedInferenceSchema` (worker) and `recordedInferenceSchema` (with the API's part). A new v2 setting also gets a column in `inferenceColumns`, after the existing ones.
- `PIPELINE_ADAPTERS` lists what the code can run: add a descriptor in the same change as its implementation, with limits that are true today.

Changing a schema is a contract change: update every consumer in the same change and run `bun run typecheck` at the root.
