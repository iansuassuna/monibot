---
description: LiveKit Agents worker pipeline (Silero VAD → Whisper → RAG → Ollama → Piper), MatrixRTC MSC4143/MSC4195 integration via a Matrix application service, pedagogical prompt, and per-turn latency telemetry
paths:
  - "apps/agent-worker/**"
  - "apps/api/src/services/livekit*.ts"
  - "apps/api/src/services/matrix*.ts"
  - "apps/api/src/routes/matrix*.ts"
  - "apps/api/src/routes/telemetry*.ts"
  - "apps/api/src/services/analytics*.ts"
  - "packages/types/src/telemetry.ts"
  - "docker/**"
---

# Voice Agent & MatrixRTC

## Topology

```
Element Call ──(MSC4143 m.call.member state event)──▶ Synapse
     │                                                   │ Matrix AS transaction
     │ Synapse → lk-jwt-service: LiveKit JWT              ▼
     ▼                                      apps/api PUT /api/matrix/_matrix/app/v1/transactions/:txnId
LiveKit SFU ◀── agent dispatch (createRoom + createDispatch) ── apps/api
     │
apps/agent-worker (Bun)
  Silero VAD → speaches/faster-whisper (STT) → POST /api/knowledge/retrieve (RAG only)
  → Ollama (OpenAI-compatible /v1) → speaches/Piper (TTS) → audio track
  → POST /api/sessions/:id/agent-events (page, over SSE) → POST /api/telemetry/logs (x-agent-secret)
```

## MatrixRTC

- Synapse delivers events to MoniBot as a **Matrix application service** (`docker/synapse/monibot-appservice.template.yaml`, rendered by `render-appservice.sh` for the server name in `MATRIX_BOT_USER_ID`). It has no rooms namespace: Synapse only sends the events of rooms the bot or an `@aluno-…` account is in, so the homeserver's other conversations never reach the API. The `hs_token` is `MATRIX_WEBHOOK_SECRET`; `matrix.routes.ts` answers `{}` per the Matrix spec (the one exception to the API envelope) and never fails a whole transaction because one event failed, or the homeserver retries it forever. A resent transaction must not dispatch twice: events are de-duplicated by `event_id` (`RecentIds`, in memory).
- A membership whose content advertises a LiveKit focus (`foci_preferred[].type = 'livekit'` or `focus_active.type = 'livekit'`, MSC4195) means "joined the call"; empty content means "left". Both `m.call.member` and `org.matrix.msc3401.call.member` are accepted, and so is the type `m.livekit`. A focus carries `url`, the SFU's address; `livekitFocusSchema` requires it.
- **LiveKit identity**: `hashedLivekitIdentity`, the unpadded base64 of sha256 of `[user, membershipID]`. The `membershipID` published in the membership stays plain, `<user>:<device>`.
- Room IDs: room versions ≤ 11 are `!opaque:server`; v12+ (MSC4291, Synapse's current default) are `!opaque` with no server part. Validation accepts both.
- Before dispatching, the API adopts the participants' LiveKit room as the session's `livekit_room_name`: the room where the member is connected, polled for up to 5 s (one lookup only for a *replayed* membership, `origin_server_ts` older than `LIVE_MEMBERSHIP_MAX_AGE_MS`, which Synapse delivers late after the API was unreachable). A member with an identity that is not connected is ignored (`Call member is not connected to LiveKit`) instead of opening an empty room; only a member without any identity (older clients) falls back to the session's own room. Never use the focus `livekit_alias`: Element Call ≥ 0.28.1 fills it with the Matrix room id, which is not the LiveKit room name. Current `lk-jwt-service` derives the room name from the Matrix room alone, so successive sessions in one Matrix room share it — `livekit_room_name` is deliberately not unique.
- The same event records who joined, in `session_participants` (`recordParticipant`): the web account whose hashed Matrix id is the `sender`, at the event's own time, first join only. It runs before the dispatch, and a failure is logged without stopping it. Issuing call credentials records nothing: the student may never join.
- **The agent is a MatrixRTC member** (otherwise Element Call hides its LiveKit participant). The dispatch metadata carries `participantIdentity` (`agentLivekitIdentity`: the hash of `<MATRIX_BOT_USER_ID>:MONIBOT`); the worker accepts the job with it. The worker reports `joined` / `heartbeat` (every `AGENT_PRESENCE_HEARTBEAT_MS`) / `left` to `POST /sessions/:id/agent-presence`; the API, as the appservice bot, joins the room, schedules a delayed leave (MSC4140, 3× the heartbeat) **before** publishing the membership, restarts it on each heartbeat, and withdraws on `left`. A crashed worker's membership disappears when the delayed leave fires. A room the homeserver refuses to join (4xx) yields `not_applicable` with a warning, not `UPSTREAM_UNAVAILABLE`. The membership copies the members' LiveKit focus from room state and `membershipID` is always the plain `<MATRIX_BOT_USER_ID>:MONIBOT`: Element Call derives the accepted identities from it and from the focus.
- **Session call rooms**: every session has one; there is no other way into a call. `createSession` creates it as the bot (`callRoomCreation`: v11, invite-only, `history_visibility: joined`, guests forbidden, `call.member` events at power 0) and generates the call password. Rows from before this rule (`callClient = 'livekit_web'`, or linked to a call started elsewhere) are kept, readable and endable, but get no call credentials (409). `endSession` closes only rooms the bot created (`roomCreatedBy` on `m.room.create`): kicks members and pending invites, then the bot leaves (best effort). A user who left can still read the room state as of leaving — test departure with `joined_rooms`.
- **Student Matrix accounts and call credentials**: `POST /sessions/:id/matrix-credentials` (any signed-in user; `Cache-Control: no-store`) gives the page what embedded Element Call needs. The account is `@aluno-<first 20 hex of sha256(web user id)>` (`studentMatrixLocalpart`; exclusive appservice namespace `@aluno-[a-z0-9-]+`, no table), registered on first use, display name synced, invited by the bot and joined server-side. The login is on the session's **fixed** device (`sessionDeviceId(sessionId)`, named `sessionDeviceName(sessionId)`): the LiveKit identity follows from `<user>:<device>` and the agent's voice session stays linked to the first identity it hears, so a new device per page load left MoniBot in the call but deaf. Synapse keeps earlier tokens of a reused device valid; `closeCallRoom` deletes the device when the session ends (appservices skip interactive auth), revoking all of them and withdrawing its call membership. Only rooms the bot created qualify (409 otherwise, and for ended sessions). Browser-facing URLs come from `MATRIX_PUBLIC_URL` and `ELEMENT_CALL_URL`. Tokens and passwords are never logged.
- **Encrypted calls (Element Call shared-key E2EE)**: the API generates the session's key, stores it sealed (`e2ee_key_ciphertext`, AES-256-GCM keyed by HKDF of `AGENT_SECRET`), gives it only to the agent and, in the call credentials, to the student joining, and erases it when the session ends. The worker reads it from `GET /sessions/:id/e2ee-key` (`x-agent-secret`) and connects with `sharedKeyE2eeOptions` — the password as UTF-8, PBKDF2, salt `LKFrameEncryptionKey`, GCM, verified against Element Call in both directions. A session without a readable key fails the job instead of joining deaf.
- A wrong key fails **silently** (no SDK event; Element Call shows nothing either): decryption yields digital silence. `DecryptionWatchdog` logs an error when an unmuted student track is all-zero for 5 s. Per-participant E2EE (Element Web/X, keys over Olm) is not supported.
- The appservice receives the bot's own `call.member` events: `handleCallMemberEvent` ignores `sender = MATRIX_BOT_USER_ID`, or the agent's membership would dispatch it again.
- **`lk-jwt-service` is an application service too** (`docker/synapse/lk-jwt-appservice.template.yaml`, rendered by `render-lk-jwt-appservice.sh`; `LIVEKIT_AS_TOKEN` / `LIVEKIT_HS_TOKEN`). It gives a token only to a member of the Matrix room, asking Synapse (`is_joined`, MSC4502). Synapse proxies `/rtc/livekit/*` to it (MSC4512), the only route our calls use; its own `/sfu/get` belongs to the earlier flow, which nothing here advertises. The SFU address comes from `matrix_rtc.transports`: that `url` must be the same text as the service's `LIVEKIT_URL`. Its users namespace covers only `@aluno-…`: it may act as them, which Synapse ≥ 1.164 requires to send a delegated leave.
- **The student's leave** when a tab closes: Element Call delegates its delayed leave (1 h) to `lk-jwt-service`, which sends it once the student is off LiveKit. LiveKit's webhook (`/sfu_webhook`, signed with the project's API key) tells it so: configured in Compose for the local LiveKit and by hand in LiveKit Cloud for Railway. `LIVEKIT_SANITY_CHECK_INTERVAL_SECONDS` covers a lost webhook and the places LiveKit Cloud cannot reach (local, VPN). The service must also find Synapse: by `.well-known`, or `LIVEKIT_CS_API_URL_OVERRIDES` for `localhost`.
- Synapse drops a state event identical to the current state. Element Call does not always publish a leave on hang-up, so a rejoin can produce **no** event and no dispatch.
- Dispatch is idempotent **per session**: `ensureAgentDispatched` creates the room (dispatch RPCs time out on a room that does not exist yet), keeps an existing dispatch whose metadata carries the same `sessionId` and `participantIdentity` — unless it is orphaned (`isOrphanedDispatch`: no agent in the room `DISPATCH_JOIN_GRACE_MS` after the dispatch; LiveKit keeps reporting a restarted worker's job as RUNNING), in which case it is deleted and recreated — and retires any other MoniBot dispatch and agent participant first, so a leftover agent never logs a new student's turns under an earlier session. Every dispatch is **watched**: `DISPATCH_JOIN_GRACE_MS` + 2 s later, if no agent joined and a student is still in the room, it is dispatched again (`nextArrivalCheck`, up to `MAX_DISPATCH_ATTEMPTS`) — LiveKit drops a job no worker took (seen while another job was ending: `no servers available`) and removes the dispatch without retrying. Issuing call credentials also ensures the agent when the session already knows its call room (`hasAdoptedCallRoom`) and a member's focus is still in the room state: a rejoin from the student's fixed device republishes an identical membership that Synapse drops, so no webhook fires. Ending a session retires its agent (best effort; skipped when the room is already closed, since dispatch RPCs on a missing room time out). `test:e2e` ends every fixture session it creates, which link to fake Matrix rooms.

## Worker pipeline

- Runs on **Bun** (`bun run src/main.ts dev|start`); verified end to end with real audio.
- One `AgentSession` per room. Session flags (`ragEnabled`, `avatarEnabled`, `llmModel`) are read from the API **once at join** and are immutable for the session.
- Local models by default, all through OpenAI-compatible endpoints: STT `openai.STT({ baseURL: speaches, useRealtime: false })` (the plugin defaults to the Realtime API, which speaches does not serve), LLM `createTutorLlm(session.llmModel)` (Ollama, or the hosted service when the session was recorded with `LLM_MODEL`; `hostedLlmFor` in `@monibot/types` is the only place with that rule, there is no fallback between the two, and the provider's error text is dropped because it can quote the student), TTS `openai.TTS({ baseURL: speaches })`. Turn detection **and** interruptions use the local VAD (`turnHandling: { turnDetection: 'vad', interruption: { mode: 'vad' } }`); the adaptive interruption detector is a hosted model.
- **RAG condition**: `TutorAgent.onUserTurnCompleted` retrieves and inserts `buildTutorContextMessage(chunks)` with `createdAt: newMessage.createdAt - 1`. The turn context already contains the student message; appending a system message *after* it makes Llama emit a literal `assistant` header. Retrieval failure throws `voice.StopResponse` (no silent answer without retrieval).
- **LLM-only condition**: no retrieval call at all; `ragLatencyMs = 0`, `retrievedChunks = []`.
- **Avatar condition**: with `avatarEnabled` the worker publishes MoniBot's face as a camera track (`src/avatar/`: pure-TS 480×480 RGBA renderer at 15 fps, the mouth driven by `MouthEnvelope` — fed by `TutorAgent.ttsNode` and replayed from `AgentStateChanged → speaking` — encrypted with the call key like the audio); without it, no video. Measured cost (S3): render p95 ≈ 1–4 ms per frame, ≈ +7 % of one core, no measurable latency effect. The worker publishes the same `AgentState` events in every condition. Older data from another call client are flagged for the methodology (`call_client`, see the README footer).
- The worker sends every agent state to `POST /sessions/:id/agent-events` (in order, never blocking audio); the API fans it out over SSE (`GET` on the same path, in-memory per session, `ready` event first and a 15 s ping, `Cache-Control: no-cache, no-transform` set through `c.header` so Next's rewrite proxy does not gzip-buffer it).
- Nothing of ours goes to the LiveKit data channel, and `encryptRoomData` encrypts it: the SDK publishes transcripts there (`lk.transcription`), and turning that off would lose the record of what the student heard of an interrupted answer. `record: false` is pinned so a LiveKit Cloud project setting can never upload audio or transcripts.
- Agent events (`agentStateEventSchema`): `listening` (user starts speaking), `searching_rag` + `studentTranscript` (RAG) or `thinking` + `studentTranscript` (LLM-only), `thinking`, `speaking` + `sources`, `idle` + `agentResponse`.
- Keep models resident (`OLLAMA_KEEP_ALIVE=-1`, `WHISPER__TTL=-1`): a cold model load inflates the measured latencies by seconds and confounds the experiment.
- Room lifecycle: the session starts with `inputOptions: { closeOnDisconnect: false }`. A student's client reconnecting (Element Call re-joining, a network blip) disconnects them with `CLIENT_INITIATED`, and the SDK default would close the voice session while the job stays in the room — the agent then remains visible in the call but deaf. Kept open, the audio input re-attaches when the same identity publishes a microphone track again. When only the agent is left, LiveKit closes the room (~20 s), which ends the job. Any `AgentSession` close also calls `ctx.shutdown()`, so a closed session never leaves the job (and its MatrixRTC membership) behind.

## Pedagogical system prompt

MoniBot tutors *Fundamentos de Programação*. The system prompt must:

- guide the student's reasoning with questions, hints, and small analogous examples — **never** hand out a complete solution to an assignment or exam question;
- when RAG is active, ground the answer in the retrieved excerpts and cite the source title; say so when the material does not cover the question;
- answer in Brazilian Portuguese, short spoken sentences (it is synthesized to speech — no markdown, no long code listings; describe code verbally and keep snippets to a line).

The prompts live in `@monibot/types` (`packages/types/src/prompts.ts`): `buildTutorSystemPrompt()` (both conditions) and `buildTutorContextMessage(chunks)` (an extra system message placed right before the student message, RAG only). The worker and the API playground send exactly this structure, so the experimental conditions differ **only** by the presence of that message. Never fork a local copy.

## Latency telemetry (scientific requirement)

`TurnTracker` (`src/turn-tracker.ts`, unit-tested) assembles each turn from AgentSession events, all in integer milliseconds:

| Field | Source |
|---|---|
| `sttLatencyMs` | sum of `stt_metrics.durationMs` for the utterances of the turn (STT always precedes its turn) |
| `ragLatencyMs` | server-side `ragLatencyMs` from `/api/knowledge/retrieve` (embedding + pgvector); `0` when RAG disabled |
| `llmTtftMs` / `llmTotalLatencyMs` | first **non-cancelled** `llm_metrics` (`ttftMs`, `durationMs`); cancelled requests report a negative TTFT and are ignored. Preemptive generation stays off (`PREEMPTIVE_GENERATION`): it favours the condition without RAG |
| `ttsLatencyMs` | first `tts_metrics.ttfbMs` of the turn. The OpenAI plugin downloads a sentence whole before its first frame, so this is the full synthesis of the first sentence |
| `totalE2eLatencyMs` | `agent_state_changed → speaking`.createdAt − `eou_metrics.lastSpeakingTimeMs` (both wall-clock ms from the SDK) |

- `describeInference` (`src/inference-config.ts`) reports what the worker answers with when it joins (`POST /api/sessions/:id/inference-config`), once per session: another configuration gets a 409. A new setting that can change answers or latencies goes into `workerInferenceConfigSchema`.
- When the student talks over an answer, the SDK completes the new turn **before** it reports the interrupted answer (`ConversationItemAdded` with `interrupted`). Both turns stay open until then, LLM/TTS metrics are matched by `speechId`, and the interrupted turn counts as valid, with the part of the answer that was played.
- A turn missing a measurement, with no detected end of speech, or with a negative span never counts as valid: it goes to `discarded_turns` (`POST /api/telemetry/discarded-turns`) with one of `TURN_DISCARD_REASONS` and whatever was measured, like a turn superseded, left unanswered when the call ends, or whose retrieval failed. It is never stored with a made-up value.
- Every turn gets a `turnId` when it starts (`onUserTurnCompleted`), carried by its agent events and its telemetry. The API records it once per session: a turn resent after a lost response returns the row already stored. Null only in rows from before 2026-12-23.
- When nobody is left to listen (`watchStudentPresence`), the answer stops and `agentResponse` keeps only the part played. Leaving on purpose counts at once, any other disconnection after `RECONNECT_GRACE_MS`; a lost network is only noticed by LiveKit about 20 s later (`CONNECTION_TIMEOUT`, measured 2026-12-23), so that turn includes what was played meanwhile. The voice session stays open for the student to return. `answerEnding` tells `complete` from `interrupted` (talked over) and `student_left`; the latencies of all three count, since they end at the first audio. A turn whose student left before any audio is discarded as `student_left`, and `TurnTracker.isOpen` keeps its answer from starting.
- `TelemetryReporter` (`src/telemetry-reporter.ts`) sends turns in order without blocking audio: transient failures stay buffered (flushed each turn and at shutdown); a 4xx rejection drops that turn with an error log so it cannot block the queue.
- Analytics aggregate mean, p50, p95, and sample standard deviation grouped by `ragEnabled` × `avatarEnabled` in SQL (`percentile_cont`) in `analytics.service.ts`.

## Verification

- `bun test` in `apps/agent-worker` (turn assembly and telemetry delivery failure modes).
- `bun run --cwd apps/agent-worker test:voice-e2e <sessionId>`: a scripted student joins like Element Call — call credentials, LiveKit address and token from the homeserver (hashed identity), the shared key, and a published `call.member`. It speaks a question synthesized by the deployment's Piper voice and asserts the state sequence, the condition-specific behaviour (RAG or not, agent video iff `avatarEnabled`), and the persisted telemetry row; then it asks again and leaves mid-answer, which must stop the agent and record only what was played. Needs everything `bun run up` starts, and `E2E_STUDENT_*` / `E2E_RESEARCHER_*` credentials. Verified 2026-11-10: all four `ragEnabled × avatarEnabled` cells over MatrixRTC pass.
- Chrome's `--use-file-for-fake-audio-capture` publishes silence through LiveKit; don't use it for voice tests.

## Data handling

- Transcripts are research data: log them only to `interaction_logs` and `discarded_turns`, never to stdout (debug logs carry lengths and durations only).
- The LiveKit Agents SDK logs transcripts and answers in `lk.pii.*` fields, several at `info` and `warn` since 1.9, so no log level keeps them out. `redactSdkTranscripts` (called at the start of `entry`: starting a job replaces the SDK's logger, so `prewarm` is too early) replaces them with `[redacted]` in every job process; `sdk-log-redaction.test.ts` fails when an SDK upgrade logs a field the list lacks. The main worker process is not covered: it logs no sessions.
- Never record raw audio unless the session explicitly has consent tracking (not implemented — do not add recording).
