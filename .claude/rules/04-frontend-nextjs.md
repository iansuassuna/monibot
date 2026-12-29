---
description: Next.js App Router — RSC-first boundaries, Hono RPC client + TanStack Query, Zustand stores, Tailwind + shadcn/ui
paths:
  - "apps/web/**"
---

# Frontend — Next.js App Router (`apps/web`)

## Layout

```
apps/web/src/
├── app/
│   ├── (site)/                     # pages with the site header: home, (auth)/, evaluation/
│   │   ├── (auth)/                 # sign-in / sign-up
│   │   └── evaluation/[sessionId]/ # SUS / TAM questionnaire
│   ├── dashboard/                  # researcher shell: sidebar, no site header
│   ├── dashboard/knowledge/        # knowledge studio + RAG playground
│   ├── dashboard/sessions/         # session management
│   ├── dashboard/pipelines/        # drafts, publishing and history of pipelines
│   ├── dashboard/connections/      # services the pipelines run on; credentials go in and never come back
│   ├── dashboard/analytics/        # scientific telemetry dashboard
│   ├── room/[sessionId]/           # live tutoring room (Element Call widget); passes the site header to the client room as a slot
│   └── not-found.tsx               # 404, with the site header
├── components/
│   ├── ui/                         # shadcn/ui primitives (generated, edit sparingly)
│   └── <feature>/                  # feature components
├── hooks/queries/<domain>.ts       # TanStack Query hooks + key factories
├── lib/rpc.ts                      # hc<AppType> client
├── lib/auth-client.ts              # Better Auth client
├── providers/                      # QueryClientProvider etc.
└── stores/<feature>-store.ts       # Zustand stores
```

## Server/Client boundary

- Pages and layouts are **React Server Components** by default. Add `'use client'` only to the leaf that needs state, effects, event handlers, or browser APIs (Element Call frame, event stream, forms).
- A server module may *render* a client component but never *call* a function exported from a `'use client'` file. Keep query-key factories, fetchers, and constants in non-client modules.
- Never import `@monibot/db`, `@monibot/auth` (server), or anything reading secrets into client code. Only `NEXT_PUBLIC_*` env reaches the browser.

## Talking to the API

- The browser never calls apps/api cross-origin. `next.config.ts` rewrites `/api/*` to `API_INTERNAL_URL`, so Better Auth cookies are first-party on the web origin. Rewrites are baked in at **build time**: `API_INTERNAL_URL` must be set when running `next build` (the `build` script loads the root `.env`; a Docker image needs it as a build arg).
- The **only** way to call the backend is the typed Hono client in `src/lib/rpc.ts` (`hc<AppType>`, same-origin in the browser, `API_INTERNAL_URL` on the server), unwrapped with `unwrap()`.
- Server Components read the session with `getServerSession()` / `requireServerSession()` / `requireResearcherSession()` from `src/lib/server-session.ts` (forwards the cookies and the visitor's `x-real-ip`, which Better Auth's rate limits count by; bypasses the cookie cache). Client code uses `authClient` from `src/lib/auth-client.ts`.

- `import type` only — the API runtime never enters the web bundle.
- No raw `fetch` to our API, no hand-written response types. Infer with `InferResponseType<typeof rpc.api.sessions.$get>` when a type is needed. Download links use `rpc...$url()` (see `evaluationExportHref`).

## Server state — TanStack Query

```ts
export const sessionKeys = {
  all: ['sessions'] as const,
  list: () => [...sessionKeys.all, 'list'] as const,
  detail: (id: string) => [...sessionKeys.all, 'detail', id] as const,
}

export function useSessions() {
  return useQuery({
    queryKey: sessionKeys.list(),
    queryFn: async ({ signal }) => {
      const res = await rpc.api.sessions.$get({}, { init: { signal } })
      return unwrap(res)
    },
  })
}
```

- One key factory per domain, in `hooks/queries/<domain>.ts`. Mutations invalidate through the factory, never with string literals.
- `unwrap()` parses the envelope: returns `data` on success, throws an `ApiError(code, message, details)` on `{ success: false }`.
- Never `useState` + `useEffect` + `fetch` for server data.

## Client state — Zustand

- Synchronous UI, room controls, and real-time voice/avatar state live in `src/stores/`:
  - `room-store.ts`: layout of the room page (side panel), and how many times it was toggled by hand.
  - `agent-state-store.ts`: `AgentState` (`idle | listening | understanding | searching_rag | thinking | speaking`), live transcript, last retrieved sources — from the session's event stream (`AgentEventsListener`, see *Element Call room*).
- Select narrowly: `useRoomStore((s) => s.sidePanelOpen)`. Never subscribe to the whole store.
  - `session-draft-store.ts`: what the *Nova sessão* dialog holds until the session exists. A retry of the same content reuses its `requestId`, so the API never creates a second room.
  - `session-filters-store.ts`: filters and page of the sessions table.
- Stores hold no server data (that is Query's job).
- Use `devtools`; `persist` only with an explicit `partialize` whitelist.

## Element Call room

- `TutoringRoom` renders `ElementCallRoom` for every open session (an older one cannot be joined and gets an explanation instead: `livekit_web` before the click, the rest from the API's `SESSION_OUTDATED`): *Entrar na monitoria* calls `useEnterCall` (`POST /sessions/:id/call`; a mutation — each call is a login, never cache or refetch it), then `ElementCallFrame` hosts Element Call as a **widget** (`src/lib/element-call/`: `widget-url.ts` puts every parameter in the fragment, never a `password`, and starts audio-only; `widget-driver.ts` carries out Element Call's widget API requests with the student's Matrix client; `widget-host.ts` loads `matrix-js-sdk`/`matrix-widget-api` on demand). Element Call's hang-up navigates to the evaluation.
- The driver asks the homeserver for the LiveKit transport, the token and the delegated leave (`getRTCTransports`, `getLivekitToken`, `delegateDelayedLeave`) and relays its error codes (`processError`). There is no fallback: without a transport, Element Call shows `MISSING_MATRIX_RTC_TRANSPORT`. It sends and reads sticky events (MSC4354, Element Call's presence) only in the session's room. Mind the argument order: the widget API passes the delay before the sticky duration, the SDK the other way round. `ClientWidgetApi` pushes the current sticky events when Element Call loads, and `ClientEvent.Event` brings the later ones, timeline or sticky section, once each, so the host needs no extra feed. A refusal must be a rejected promise (the base class throws synchronously and Element Call would never get an answer). Media keys go as encrypted to-device messages; unencrypted ones are refused.
- The iframe needs `allow="microphone; camera; display-capture; autoplay; clipboard-write; speaker-selection; screen-wake-lock"`. `ClientWidgetApi.stop()` neither removes its iframe `load` listener nor clears its `contentLoaded` timer, so a host must never be attached to an iframe it no longer owns: `startElementCallHost` takes an `AbortSignal` and quits before attaching (React StrictMode's double effect would otherwise attach a second, stopped host that logs "timed out waiting for contentLoaded" and syncs a Matrix client for nothing), and new credentials remount the iframe (`key`).
- The host stops syncing on `beforeunload`. A reload disconnects LiveKit before the page is gone, the server publishes the delegated leave, and an Element Call that saw it would join again: in `matrix_2_0` each join has its own `member.id`, so that membership would stay in the call as a ghost until it expires (up to 1 h).
- **Never remount or move the iframe during a call**: a new DOM parent reloads it and drops the call. The panel, the away notice, the settings and the breakpoints change only classes and siblings around `ElementCallFrame`, whose one `key` is the access token.
- The open call has one header, `CallHeader` (56 px, nothing in it navigates), and the site header is not rendered at all. Every other state of the room shows the `siteHeader` slot, with the link to the student's sessions. Call and panel sit side by side in the `room-wide` variant (`globals.css`) and stacked otherwise.
- The avatar condition lives in the call (the agent's video track), not in the page.
- `AgentEventsListener` reads the session's one event stream (`EventSource` on `rpc…events.$url()`, payloads in `sessionEventSchemas`). Each connection starts with a `snapshot` of the current state, so a page that reconnects needs no other request. Its `status` updates the cached `sessionKeys.summary(id)`, which the lobby shows, and leaving the room expires that cache, because no event says that the session became active. On `ended`, or a snapshot of an ended session, it must close the `EventSource`, which would otherwise reconnect forever, and mark the cached `sessionKeys.summary(id)` as ended (without refetching at once: a failure would show an error instead), which makes `TutoringRoom` show that the session is over.

## Forms

- Validate with the **same** Zod schema from `@monibot/types` that the API's `zValidator` uses (react-hook-form + `zodResolver`).

## Connections

- A credential lives only in the open form. Its mutation has `gcTime: 0`, or TanStack Query would keep the variables, and the key with them, after the form closes. Never put one in a store, a query, a URL or a toast.
- Explain a problem by its code (`PROBLEM_MESSAGES` in `lib/connections.ts`).

## Experimental controls in the UI

- Never let participants see which experimental condition they are in beyond what the condition itself shows. In the call, the *Consultando o material* status and the sources section stay visible with RAG, by decision (README, *What the student can tell about the condition*). The section appears with the first source and then stays (`sourcesShown` in `agent-state-store.ts`). The student can hide its content (`sourcesOpen`), and each question whose answer brings sources opens it once. Before the first ones, nothing in the panel, `aria-label`s included, may mention sources.

## Charts

- `components/analytics/analytics-dashboard.tsx` holds the queries and the statistic switch (mean, p50, p95; starts on p50), which applies to latency only: SUS and TAM always show the mean and say so.
- Latency by stage uses Recharts, through `grouped-bar-chart.tsx`. SUS and TAM (`score-cards.tsx`) are plain HTML bars, one row per condition, with the value written beside each bar: SUS from 0 to 100 with a reference line at 68, TAM from 1 to 5. The two TAM constructs differ by label and shape (filled, outlined), not by color.
- Conditions map to fixed colors (`CONDITION_SERIES`, CSS vars `--chart-1..4`, validated for color-vision deficiency in light and dark); never color by rank and never add a second y-axis. No bar of stage proportions: the stages do not add up to the total.
- Tooltip and legend text use text tokens, not the series color. Keep the full table (`full-statistics.tsx`, closed by default) and the table of the chosen statistic (`latency-table.tsx`): two light-mode slots are below 3:1 contrast and rely on them.
- Missing is never 0: a condition without data shows "—", and so does a standard deviation of a single turn or evaluation, which the API sends as 0 (`sampleStdDev`). SUS and TAM show their number of evaluations (`n`). RAG is 0 by definition without RAG, so the table shows it muted.
- The chosen pipeline version is in the address (`analyticsHref` in `lib/pipeline-metrics.ts`), so that *Pipelines* links to it. With one chosen, the transcription mode is the version's, and the number of accounts, which is of every session, is left out.
- Accounts in calls (`analytics-summary.ts`) include researchers, so never label them as participants; the count is left out while it is not loaded.
- The page refetches every 30 s. A failed refetch keeps the data on screen, with a notice that does not move the page; only a failed first load shows the error instead.

## Build & env gotchas

- Never put `NODE_ENV` in `.env`: `next build` with `NODE_ENV=development` fails prerendering (`useContext` of null).
- Next runs on Node, not the Bun runtime (`bun --bun next build` breaks prerendering).

## Design system (mandatory)

`docs/design-system/DESIGN.md` is the source of truth for how the web app looks. Every visual change in `apps/web` follows it.

- **Before** changing a screen or a component, read `docs/design-system/README.md`, the relevant sections of `DESIGN.md` (tokens, typography, components, layout density) and the screen's image in `docs/design-system/screens/`.
- Use the tokens in `globals.css`. Never add a color, font size, radius or spacing that `DESIGN.md` does not define; if one is missing, ask, then update `DESIGN.md` in the same pull request.
- When the sources disagree: research invariants (`CLAUDE.md`) and the validated questionnaire items first, then the exceptions listed in the design system's `README.md`, then `DESIGN.md`, then the Stitch screens. The screens are mockups: never copy their data, thresholds, questions or claims about the study.
- If a change must depart from `DESIGN.md`, say so in the pull request. A lasting exception goes in that `README.md`.
- `src/components/ui/` comes from the shadcn CLI (`bunx shadcn@latest add <component> -c apps/web`; check with `--diff` before overwriting). The style is the one in `apps/web/components.json` (`radix-nova`), not the `base-nova` that `DESIGN.md` names. Domain components compose these primitives.
- **Pipelines page**: `lib/pipeline-editor.ts` runs the shared `validatePipelineConfig` to show problems while typing; the API checks again on save and publish. Every save sends the `draftRevision` that was opened, so two researchers cannot overwrite each other.
- **Lists**: choose between `Select`, `RadioGroup`, an open list with details and `Table` by the *Listas e escolhas* section of `DESIGN.md`. Filtering, hovering and refetching never change what is selected.
- Never use a native `<select>`: the browser draws its list outside the design system. Use `Select` with `position="popper"`.
- **Motion**: follow the motion section of `docs/design-system/DESIGN.md`. The Stitch screens define every resting state; motion only travels between them. Never bring back the layer reverted in PR #100.
  - Shared timings and the primitives' motion live in `src/app/motion.css`, keyed by `data-slot`, so the shadcn files stay as generated. Use its `--motion-*` and `--ease-out-ui` tokens.
  - CSS first (`transition` + `@starting-style`); the Web Animations API only when a distance must be measured, as in the analytics highlight. Animate UI and Motion are references, not dependencies.
  - New content uses the `arrival` class, and only when it is really new: keep the ids or the state present at mount and leave those still (`DocumentRows`).
  - One value among others that stay uses `ChangingValue`, which animates only a value that changed.
  - A control never moves because the text beside it changed: reserve the width of the longest label.
  - Give Recharts' `Tooltip` an element as `content`, never an inline function, which remounts the tooltip on every render.
  - Values that change on every frame go straight to the DOM through a subscription, never through React state (`MicrophoneMeter`). Only measured audio may look like audio: the state pill's cues come from the state.
  - `AgentStatePill` shows one moving cue per state, the same in every condition. The panel's `panel-arrival` runs only when the student opens the panel, never when the call opens with it.
  - Skeletons have the height of what they stand for.
  - In the evaluation, every point of a scale reacts exactly alike: same color, time and size, and no surface sliding between options. Choosing an answer never moves the page or the focus.
  - MoniBot's message grows while he speaks (`agent-message.tsx`): words fade in where they stay, and only the surface, the caption and, on a new line, the list (`followGrowth`) travel. The three must restart together, or the caption jumps. The list needs its clipping parent: a translated list changes the height to scroll.
  - A click that swaps what is under the finger must drop the second half of a double tap (`isRepeatedTap` in `src/lib/repeated-tap.ts`), counted from when the new content shows. In the evaluation it recorded answers that nobody chose.
  - Use `CollapsibleReveal` for expanding content: Radix zeroes the duration of its own node while measuring, so the transition sits on an inner element.
- Respect `prefers-reduced-motion` per interaction: the global rule zeroes CSS durations, but not delays, JavaScript scrolling or the Web Animations API. Keep keyboard focus, data updates and screen-reader announcements immediate.
- **Before declaring it done**, follow *Como revisar um movimento* in `DESIGN.md`, and compare the rendered page with the design in light and dark, at 1440 px and 375 px wide.
- A visual change that students see is a change to the study's interface: record it, dated, in the methodology (`docs/REFATORACAO.md`).

## Styling

- Tailwind CSS + shadcn/ui (`src/components/ui/`). `cn()` for conditional classes. No inline `style` except for genuinely dynamic values (a progress bar width, a chart series color).
- Text is in Brazilian Portuguese for participant-facing screens.
