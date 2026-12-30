# MoniBot

Intelligent virtual teaching assistant for synchronous tutoring in **Fundamentos de Programação**. MoniBot joins an Element Call (MatrixRTC) call as a voice participant, answers students' questions with a speech → RAG → LLM → speech pipeline, and records per-turn latency and SUS/TAM questionnaires for a 2 × 2 experiment: **RAG on/off × avatar on/off**.

By default everything runs on one machine: PostgreSQL + pgvector, Ollama, faster-whisper and Piper (via [speaches](https://github.com/speaches-ai/speaches)), LiveKit, Synapse and Element Call. Three parts can change:

- **The models** can be services outside, for machines that cannot run them. A researcher adds each one, with its key, in MoniBot (*LLM outside this machine* below).
- **Speech recognition** can run on an NVIDIA GPU (*Speech on the GPU* below).
- **Calls from other computers** go through a test server on a VPN and LiveKit Cloud (*Tests from other computers* below).

The whole system can also run on Railway, for tests over the internet (*On Railway* below).

## Status

As of 2026-12-25. The plan and the technical decisions are in [`docs/REFATORACAO.md`](docs/REFATORACAO.md) (in Portuguese).

- **Working end to end**: a voice call through Element Call in the four conditions, per-turn telemetry, the SUS/TAM questionnaire, metrics and exports. Tested locally and, with two students on different networks, on Railway.
- **Refactoring**: stages 1 to 6 of 8 are done, among them the external test, the single Matrix call flow and the call backend. Element Call is in `matrix_2_0` mode since 2026-12-25; voice calls passed that day, locally and on Railway. New sessions have an encrypted call room, where each participant has their own media key, since 2026-12-26 (locally and on Railway); the old shared password and its code are gone. Next come stages 7 and 8 (call frontend, ports and adapters).
- **Not ready for real student data.** Still open before the data collection:
  - where the collection runs, and with which LLM and Whisper model;
  - a database backup with a tested restore, and deleting the test sessions.

## Architecture

```
apps/web           Next.js — knowledge studio + RAG playground, sessions, the tutoring room (embedded Element Call
                   as a widget), SUS/TAM form, analytics
apps/api           Bun + Hono — typed RPC (AppType), RAG ingestion/retrieval, LiveKit agent dispatch,
                   Matrix application service (session call rooms, students' Matrix accounts and call credentials,
                   MoniBot's call account), live agent events over SSE, telemetry, analytics, CSV/JSON export
apps/agent-worker  LiveKit Agents (Bun) — Silero VAD → Whisper → RAG → LLM → Piper, its own Matrix client
                   and a media key per participant (E2EE),
                   avatar video track, agent state (sent through the API), telemetry
packages/db        Drizzle schema (auth, knowledge, sessions with their participants and turns, evaluations),
                   pgvector HNSW, migrations
packages/types     Zod contracts shared by every app, plus the pedagogical prompts
packages/auth      Better Auth (email + password, student/researcher roles)
packages/logger    Structured logger
packages/tsconfig  Shared TypeScript presets
docker/            docker-compose.yml (every container) and its GPU variant, monibot.sh (`bun run up` / `down`),
                   synapse-panel.sh (`bun run panel`), Dockerfile, synapse/ (homeserver + appservices),
                   element-call/, external/ (tests from other computers),
                   railway/ (test deployment on Railway; services in .railway/railway.ts)
docs/              REFATORACAO.md (plan and decisions), relatorio.md, ARCHITECTURE.md (the original specification:
                   this README describes the current system)
```

### How a tutoring call works

1. The researcher creates a session: the API creates its encrypted Matrix room as `@monibot`.
2. The student opens the room in the web app and clicks *Entrar na monitoria*: the API calls the agent into the call's LiveKit room (and checks it arrived, calling again if LiveKit dropped the job) and gives the page the student's own Matrix account (`@aluno-…`, created on first use), logged in on a device new to this page load. The page shows *Chamando o MoniBot…* until MoniBot is there, because nobody can read a presence sent before their device existed.
3. The page hosts **Element Call as a widget**; Element Call publishes the student's MatrixRTC membership, encrypted, and joins LiveKit with a token requested from Synapse, which forwards the request to `lk-jwt-service`.
4. The worker, with a Matrix client of its own (`@monibot-chamada`), reads the membership, tells the API that the student arrived, and publishes MoniBot's, so that Element Call shows it. The API cannot read either: the room is encrypted.
5. The student and MoniBot each create a media key and send it, encrypted, to the other's device. MoniBot then greets, with its voice (and its face as video in the avatar condition).
6. The worker relays every agent state to the API, which streams it to the page (SSE): status, transcript and sources beside the call.
7. Ending the session retires the agent, revokes every device of the call, removes the members and closes the room.

The browser only talks to the web origin: Next.js proxies `/api/*` to the API, so auth cookies are first-party.

## Requirements

- [Bun](https://bun.sh) 1.4+
- Linux, with rootless Podman and a Compose provider (or Docker: set `CONTAINER_RUNTIME=docker`), or macOS, with [OrbStack](https://orbstack.dev) (*On macOS* below)
- About 5 GB of free memory without the local LLM, and more with it: `bun run up` stops when there is less (`SKIP_MEMORY_CHECK=1` runs it anyway)
- About 10 GB of disk for models; an NVIDIA GPU is optional (*Speech on the GPU* below; Ollama runs on the CPU in this setup)

## Quick start

```bash
bun install
cp .env.example .env            # replace every change-me secret (openssl rand -base64 32)
bun run up                      # everything, ready to use; the first run downloads images and models
```

| Command | What it does |
|---|---|
| `bun run up` | Starts the containers, applies migrations, warms the models, runs web, API and agent worker, checks that the whole chain answers, and follows the log (`docker/data/apps.log`). Ctrl+C stops the apps only |
| `bun run dev` | Web, API and agent worker with logs in the terminal, for coding; the containers must be running |
| `bun run down` | Stops and removes the containers; the data stays in their volumes |
| `bun run panel` | Opens a web panel to browse Synapse (*Synapse panel* below) |

**In a git worktree**, `bun run up` stops at `.env not found`: the file is not in Git, so each worktree needs its own copy (`cp <main checkout>/.env .env`). The database and the models are the same ones, because the volumes have fixed names: a branch with a new migration changes the database that every checkout uses. Run only one stack at a time.

`bun run up` keeps containers that are already running, and they keep the configuration they started with. **After updating from a version older than 2026-12-25**, stop MoniBot (Ctrl+C) and recreate Synapse and Element Call once, from the repository root. The accounts and rooms stay in Synapse's volume:

```bash
podman compose -f docker/docker-compose.yml --env-file .env up -d --no-deps --force-recreate synapse element-call
```

Recreate both: with only Element Call updated, nobody can join a call; with only Synapse updated, calls stay in the earlier mode. Then run `bun run up` again.

Open http://localhost:3000 and sign up (leave the invitation code empty unless `AUTH_SIGN_UP_CODE` is set). Accounts start as **students**; promote a researcher with:

```bash
podman exec monibot-postgres-1 psql -U monibot -c "update \"user\" set role='researcher' where email='you@example.com'"
```

### On macOS

Install OrbStack (`brew install --cask orbstack`) and open it once. The scripts then use Docker by default. **Podman does not work here**: LiveKit, Synapse and `lk-jwt-service` use host networking, which in Podman's virtual machine is the machine's network, not the Mac's. The commands in this file that start with `podman` work with `docker`.

There is no NVIDIA GPU: keep `SPEACHES_GPU=0` and `WHISPER_MODEL=Systran/faster-whisper-small`. Containers cannot use the Mac's own GPU either, so Whisper and Ollama run on the CPU. **The latencies are not comparable with those of another machine**: record the machine in the methodology.

## Apps in containers too

`bun run up` runs the apps on the host. To run them in containers as well:

```bash
cp .env.example .env    # fill the secrets, including the MATRIX_ and LIVEKIT_ AS/HS tokens
docker compose -f docker/docker-compose.yml --env-file .env --profile apps up -d --build
```

**Only partly tested** (2026-12-20): with the apps on the host network, the web and API passed the API suite; on the network Compose gives them, as in this file, they did not. The worker was not tested in this mode. Prefer `bun run up`.

| Service | Port | Notes |
|---|---|---|
| web | 3000 | Next.js (built with `API_INTERNAL_URL=http://api:3001`) |
| api | 3001 | runs migrations on start |
| agent-worker | — | registers with LiveKit as `monibot` |
| postgres | 5432 | pgvector/pg16 |
| ollama | 11434 | `ollama-init` pulls the embedding and LLM models |
| speaches | 8000 | `speaches-init` downloads Whisper and Piper |
| livekit | 7880/7881/7882udp | host networking; dev keys `devkey` / `secret` |
| synapse | 8008 | local homeserver `localhost`, open registration, MoniBot and lk-jwt-service appservices; host networking |
| lk-jwt-service | 8080 | LiveKit tokens for call members, requested through Synapse |
| element-call | 8090 | MatrixRTC client |
| panel | 8095 | only with `bun run panel` |

## Running a session

1. **Researcher** → *Base de conhecimento*: add lecture notes, exercise lists, past exams or code (fenced code blocks are never split). Try the *Playground RAG comparativo* to compare LLM vs LLM + RAG answers.
2. **Researcher** → *Sessões*: *Nova sessão* (or `N`): give it a title, choose one of the four conditions and a pipeline. None of them can change afterwards. The API creates the session's own Matrix call room (invite-only and encrypted). The table shows the valid turns of each session, and *Exportar* downloads the files of that session only.
3. **Student**: open the session from the home page, click *Entrar na monitoria*, join the call and talk. The page embeds **Element Call** as a widget: the student gets their own Matrix account and the call starts audio-only; MoniBot appears as a call member (its avatar, in the avatar condition, is its video tile). The agent greets, listens, searches the material (RAG condition), thinks, and answers; the side panel shows the transcript and the sources.
4. **Student** → after leaving the room: the SUS/TAM questionnaire.
5. **Researcher** → *Métricas*: latency per pipeline stage and condition, as the median (p50) by default, the mean or p95; mean SUS and TAM per condition, with the number of evaluations (n); and the number of accounts that joined calls (researchers included), sessions, valid turns and discarded turns. A filter shows the sessions of one pipeline version only, and *Pipelines* has a summary of each version with a link to it; the exports always have every session, with its pipeline. *Estatísticas completas* lists n, the mean, p50, p95 and standard deviation of every metric. Export evaluations, interactions, discarded turns and participants as CSV (interactions also as JSON). In the CSVs, text that starts with `=`, `+`, `-` or `@` gets an apostrophe in front, so that a spreadsheet does not run what a student wrote as a formula; the JSON has it unchanged.

### Through Matrix / Element Call

MoniBot joins an Element Call call as a regular participant: it shows up as **MoniBot** in the call, hears the students and answers, with end-to-end encryption and one media key per participant. This does not protect the call from our own server: the API can sign in as MoniBot or as a student.

Each session gets its own encrypted room, created by the API as `@monibot` (room v11, invite-only, history visible from joining, members allowed to publish their MatrixRTC membership). Students join from the web app (*How a tutoring call works* above): no Element Call login, no link to share, no password. A reload or rejoin uses a new Matrix device and gets a new identity in the call: MoniBot follows the newest one, so it keeps hearing the student. If MoniBot leaves while the student is there, the page calls it back. Ending the session removes the members and pending invites, revokes the devices and the bot leaves.

MoniBot takes part with a second account, `@monibot-chamada`, because Synapse does not let `@monibot` sync. If the worker dies, Synapse withdraws its membership about 8 s later (MSC4140 delayed leave), and the page notices and calls MoniBot again about 30 s after the crash. One exception: for up to 2.5 s after a new device arrives there is no automatic leave scheduled, and a crash in that moment leaves MoniBot's tile in the call for up to 1 h, beside the new one.

Element Call runs in its `matrix_2_0` mode, set by `matrix_rtc_mode` in its `config.json`: call memberships are sticky events (MSC4354), which Synapse keeps only with `msc4354_enabled`. `compatibility`, the mode used until 2026-12-25, does not work in the encrypted rooms ([`docs/REFATORACAO.md`](docs/REFATORACAO.md), step 6.2, in Portuguese).

Every session records its call client (`call_client`: `element_call` or `livekit_web`) for the methodology — see the footer.

### Tests from other computers

Browsers only allow the microphone on a secure page, so other people cannot join through this machine's address. [`docker/external/README.md`](docker/external/README.md) (in Portuguese) sets up a test Synapse, Element Call and HTTPS on a server reachable through a VPN. The site, the API, the worker, the database and the models stay on this machine, behind an SSH tunnel, and audio and video go through LiveKit Cloud. With that in place:

```bash
bash docker/external/external.sh start
```

It applies pending migrations and writes its log to `docker/data/external.log`. Open the address it prints: `localhost` does not work in this mode. **Do not use it with real student data yet**: anyone on the VPN can sign up unless `AUTH_SIGN_UP_CODE` is set.

### On Railway

[`docker/railway/README.md`](docker/railway/README.md) (in Portuguese) puts the site, API, worker, database, Synapse, embeddings and speech on Railway, open to the internet, with audio and video through LiveKit Cloud and a hosted LLM. Sign-up needs an invitation code. Keep it stopped between tests:

```bash
bash docker/railway/railway.sh start
bash docker/railway/railway.sh stop
```

**For test data only**: speech and transcripts leave Brazil. Its latencies are not comparable with local ones, and transcription time varies a lot between calls there.

### Presenting

`bun run up` takes about 25 s from a cold machine and 10 s with the containers up. Each step exists for a reason:

- **Warm-up** with the agent's own options, so the first answer does not pay ~20 s of model loading. It warns when `OLLAMA_EMBED_NUM_GPU` is not 0 and runs with `LOG_LEVEL=info`.

Before presenting, do not run the API e2e suite or index documents: on a small GPU the embedding model evicts the LLM and the next answer times out while it reloads (`OLLAMA_EMBED_NUM_GPU=0` keeps the embedder on the CPU).

## Experimental design notes

- The two conditions differ **only** by one system message: the retrieved course material, placed right before the student's question (`packages/types/src/prompts.ts`). The playground uses the same structure.
- Telemetry per turn (ms): `sttLatencyMs`, `ragLatencyMs` (0 without RAG), `llmTtftMs`, `llmTotalLatencyMs`, `ttsLatencyMs`, `totalE2eLatencyMs` (student stops speaking → first agent audio). `answerEnding` tells whether the student heard the whole answer (`complete`), talked over it (`interrupted`) or left (`student_left`); in the last two, `agentResponse` is only the part played. Incomplete turns never count as valid or get invented values: they go to `discarded_turns` with the reason and whatever was measured.
- **Interruptions**: when the student talks over an answer, that turn still counts, with the part of the answer that was played. The answer stays paused while what the student said is transcribed, and goes on if it was only noise. Until 2026-12-24 it played on after 2 s without a transcript, over the student. Before 2026-12-20 each interruption lost two turns, so earlier data under-represents them.
- **Pauses**: a question said with pauses is one turn. The VAD cuts speech at every silence of about half a second; MoniBot answers once the student is silent and everything said is transcribed. If the student goes on before the answer starts, the answer is dropped and the whole question is asked again, under the same `turnId`. Before 2026-12-24 each piece was a turn of its own: some were discarded, the total of others came out too short, and the search used only the last piece.
- **Failed answers**: when the LLM or the TTS fails before any audio, the turn goes to `discarded_turns` as `answer_failed`. Until 2026-12-24, that question was joined to the next one, in a single turn, with their `sttLatencyMs` added up.
- **No early answers**: the LLM is asked only after the turn is confirmed (`preemptiveGeneration` off since 2026-12-23, on by default in LiveKit Agents). Measured that day with it on: no gain without RAG, and twice the requests with RAG, half of them thrown away. Sessions before that ran with it on.
- **Keep models resident** (`OLLAMA_KEEP_ALIVE=-1`, `WHISPER__TTL=-1`): a cold model load adds seconds to the first turn and would confound the comparison. Since 2026-12-29 the worker also asks Ollama and Speaches to load the pipeline's models as soon as it is called, and the API does the same with the embedding model in sessions with RAG; the greeting does not wait for them. A connection to a server of your own needs the same settings there.
- **How much Ollama's LLM remembers** (`OLLAMA_CONTEXT_LENGTH`, 8,192 tokens since 2026-12-29): on a GPU under 24 GB, Ollama's own default is 4,096, and it drops the oldest messages without notice. Sessions with RAG fill that sooner, so the two conditions would stop differing only by the material. It does not apply to LLMs of other services, and a server of your own has its own setting.
- Embeddings use `nomic-embed-text-v2-moe` (multilingual, 768-d): the English-centric v1 misranked Portuguese questions in testing. Changing the embedding model requires re-indexing every document.
- `RETRIEVAL_DEFAULT_MIN_SCORE` is 0.35, calibrated on a small sample. Re-tune it on the real course material.

### What each latency measures

All in integer milliseconds. The worker runs the clocks, except for `ragLatencyMs`, which the API measures.

| Field | Starts | Ends |
|---|---|---|
| `sttLatencyMs` | the worker sends the recorded speech to Whisper | the transcript arrives; adds up when the turn had several stretches of speech, including those transcribed while the student was still speaking, so it can exceed the total |
| `sttFirstPartialMs` | the student starts a stretch of speech | its first words arrive. Empty when they came only with the final text. The first stretch that had them counts |
| `sttFinalizationMs` | the student stops speaking for the last time in the question, according to the VAD | the final text of the whole question is there |
| `ragLatencyMs` | the API gets the question | the passages are found (embedding + `pgvector`). It leaves out the trip between worker and API |
| `llmTtftMs` | the request goes to the LLM | its first token arrives |
| `llmTotalLatencyMs` | the request goes to the LLM | its last token arrives |
| `ttsLatencyMs` | the **first sentence** goes to the voice service | with Piper and with OpenRouter's voices, all of that sentence's audio has arrived; with ElevenLabs, its first piece. It is not the synthesis of the whole answer |
| `totalE2eLatencyMs` | the student stops speaking for the last time in the question, according to the VAD | the first audio of the answer starts playing into the call |

**Transcription has two modes, and each one its own measurements.** The pipeline of the session says which: Whisper (speaches) is `batch`; an ElevenLabs connection, added in *Conexões*, has models of both (`scribe_v3` and `scribe_v2` are `batch`, `scribe_v3_live` and `scribe_v2_realtime` are `streaming`), and sends the student's voice to that service. Any other cloud service (OpenRouter, Groq, OpenAI) is `batch`, and gets the student's voice too. `batch` transcribes speech that has ended and fills `sttLatencyMs`; `streaming` transcribes while the student speaks and fills the other two, leaving `sttLatencyMs` empty. They must not be compared with each other: the first is the duration of requests, the second a wait that includes the VAD's silence. `totalE2eLatencyMs` has the same definition in both. The session's pipeline sets the mode, so it never changes during a call: it is `sttMode` in the exports, and empty there means `batch`. Students of the two modes also see different things, so the dashboard and the analysis keep them apart. Within `batch` they put every service together: `sttAdapter` and `sttModel` in the exports tell them apart. Only `batch` existed until 2026-12-28, and only with Whisper until 2026-12-29.

**`ttsLatencyMs` does not compare ElevenLabs with the others**, because it ends at different moments: a sentence of ElevenLabs starts to play while the rest is still being made. `totalE2eLatencyMs` has the same definition with all of them, and `ttsAdapter` in the exports says which one spoke. Only Piper existed until 2026-12-29.

**The parts do not add up to the total.** The total also includes the silence the VAD waits for before it decides the student has finished, the LLM writing the rest of the first sentence, and the trips between services. It does not include the network to the student's computer.

### Who took part in each session

`session_participants` records who joined each session: session, account and the time they **first** joined the call. Opening the page is not joining, and leaving and coming back changes nothing.

- *Sessões* shows the names, to researchers only. The *Participantes (CSV)* export carries the account id, the same `userId` as the evaluations export, and never the name.
- A researcher who joins to test is recorded too: filter by `userRole`.
- To link a conversation to a student, join the exports by `sessionId`. This holds with one student per session; turns do not record who spoke.
- Someone who joined and has no row in the evaluations export left without answering the questionnaire.
- Deleting an account keeps the row without the person. Sessions from before 2026-12-23 have no participants.

### What the student can tell about the condition

- **Before joining, nothing.** Any student can join any open session, so the API does not send them whether it has RAG or the avatar, nor the LLM. Only researchers list sessions with their condition. Titles are shown to students: do not write the condition in them.
- **During the call, it shows, by decision (2026-12-23).** With RAG, the status says *Consultando o material*, the avatar changes color while it searches, and the panel lists the sources, each with its title, type of material and page when known: *Fontes do material* appears with the first source and stays until the student leaves the page, even if a later answer has none. The student can hide its content (since 2026-12-29), and the next answer with sources shows it again. Until then, and in every session without RAG, the panel shows only the transcript. This helps the student study, shows that MoniBot is not stuck, and helps debugging.
- **For the methodology:** the comparison is between *LLM + RAG with visible sources* and *LLM alone*. A better score may come from the answers, from the panel, or from both, and the data cannot tell them apart. Any change to this belongs before the data collection.

### Pipeline of each session

A pipeline is the set of models that a session answers with: LLM, embeddings, retrieval settings, speech recognition and voice. The API offers what this installation can run: the local one (Ollama) and the ones researchers publish.

- **The default** is already chosen in *Nova sessão* and answers in the RAG playground. A researcher picks it in *Pipelines*, among the published ones, with *Usar como padrão*. Until then it is the local one; with `LOCAL_LLM=off`, there is none. When the default cannot run, no other takes its place.

- **Versions.** The API derives those of the local pipeline from the environment. When a setting changes, it gets a new version in `pipeline_versions`, and the earlier ones stay as they were.
- **Snapshot.** The session keeps a copy in `tutoring_sessions.pipeline`, taken at creation. Exports carry `pipelineName`, `pipelineVersion` and `pipelineVersionId`, empty in sessions from before 2026-12-27.
- **No substitution.** The API refuses a pipeline that cannot run now, before it creates the call room. A worker whose settings differ from the session's snapshot does not join, and logs which ones: restore them or create another session.
- **`WHISPER_MODEL`, `STT_LANGUAGE` and `TTS_MODEL` must be the same in the API and the worker.** `docker-compose` and Railway's configuration pass them to both.
- **Testing a pipeline** sends one short, fixed request to each service of the draft, from the API. It stores nothing and measures nothing, and does not prove that the worker reaches the same services.
- **Making pipelines** is in *Pipelines* (`/dashboard/pipelines`): edit a draft, publish it as a version, consult or bring back an earlier one, archive. Sessions already created keep their copy.

### Configuration recorded with each session

When MoniBot joins, the worker records what it answers with in `tutoring_sessions.inference_config`: code version, LiveKit Agents version, a hash of the prompts, where the LLM runs, temperature, reasoning effort, preemptive generation, Whisper model and language, voice, embedding model, `topK` and `minScore`. The LLM itself stays in `llmModel`. No key is recorded.

- It never changes afterwards. If a worker with other settings joins the same session, the first configuration stays and the worker logs an error with the session id: **leave that session out, or check it by hand**.
- Every export has one column per item, empty in sessions with no recorded configuration (from before 2026-12-23, or that MoniBot never joined).
- **Pipelines made in MoniBot** (`configVersion` 2, since 2026-12-28) fill the same columns and add their own at the end: connection, adapter, voice and mode of each stage. Earlier sessions have `configVersion` 1.
- In v2, the request to the LLM carries exactly the recorded temperature and reasoning effort, and an empty column means "not sent". In v1, the LiveKit plugin drops the temperature and adds a reasoning effort for some model names (GPT-5, o1, o3, o4); no session used one of those.
- **OpenRouter picks who runs the model on every request**, and the companies run different versions of it. A pipeline may name one: the request then goes to it alone (`only`, no fallback) and is refused if it does not support a parameter. The export has it in `llmOpenRouterProvider`; empty means that any of them may have answered.
- **OpenRouter's transcription and voices** are offered only when one company runs the model: with several, it would pick one at random for every sentence, and there is no way to choose it.
- **The voice of ElevenLabs** is recorded by its code (`ttsVoice`), because its name can change in the account. `ttsSampleRateHz` is filled when a voice of Speaches is converted to the 24,000 Hz of the call; empty, it plays at the rate it came.
- Two pipelines may differ in more than the RAG and avatar conditions, and the dashboard groups only by those two: filter by `pipelineVersionId` before comparing.
- The commit is known when the app starts with `bun run up`, `external.sh start` or `railway.sh deploy`; `-dirty` means the files differed from it. With a plain `bun run dev` it is empty.

## Testing

```bash
bun run typecheck && bunx @biomejs/biome check --write .
bun run test                                   # unit specs (question and turn assembly, telemetry, chunking, SUS, CSV, MatrixRTC helpers, call keys, avatar)
bun run --cwd apps/api test:e2e                # HTTP checks (needs api + Postgres + Synapse + lk-jwt-service + LiveKit; Ollama optional)
E2E_STUDENT_EMAIL=… E2E_STUDENT_PASSWORD=… E2E_RESEARCHER_EMAIL=… E2E_RESEARCHER_PASSWORD=… \
  bun run --cwd apps/agent-worker test:voice-e2e <sessionId>   # joins like Element Call, asks, checks answer, avatar video and telemetry, then leaves mid-answer
```

Set `E2E_REPORT_PATH=report.json` on either e2e suite for a machine-readable report.

GitHub Actions (`.github/workflows/ci.yml`) runs everything above except the voice suite on every pull request and on `main`, plus a check that the migrations match the schema and the production build.

## Configuration

All settings live in `.env` (see `.env.example`). Notable ones:

| Variable | Default | Purpose |
|---|---|---|
| `BETTER_AUTH_URL` / `WEB_ORIGIN` | `http://localhost:3000` | browser-facing origin |
| `API_INTERNAL_URL` | `http://localhost:3001` | where the web server reaches the API — **baked in at `next build`** |
| `AUTH_SIGN_UP_CODE` | — | invitation code (16+ characters) required to sign up; without it, anyone who reaches the site can create a student account |
| `AUTH_CLIENT_IP_HEADER` | — | header with the client's IP, for the sign-in limits; only behind a proxy that sets it (Railway: `x-real-ip`) |
| `AGENT_SECRET` | — | worker ↔ API authentication (`x-agent-secret`) |
| `MATRIX_WEBHOOK_SECRET` / `MATRIX_AS_TOKEN` | — | appservice `hs_token` / `as_token`; without `MATRIX_AS_TOKEN` the API cannot create the call rooms nor sign MoniBot and the students in |
| `LIVEKIT_AS_TOKEN` / `LIVEKIT_HS_TOKEN` | — | `lk-jwt-service`'s own appservice tokens, used by it and Synapse: random and different from the two above. Required by the containers |
| `MATRIX_HOMESERVER_URL` | `http://127.0.0.1:8008` | Synapse client-server API, used as the appservice bot |
| `MATRIX_BOT_USER_ID` | `@monibot:localhost` | the appservice's `sender_localpart` user; its server part is the homeserver's `server_name`. For a homeserver other than the local one, generate its registration file with `docker/synapse/render-appservice.sh`, and `lk-jwt-service`'s with `render-lk-jwt-appservice.sh` |
| `MATRIX_PUBLIC_URL` / `ELEMENT_CALL_URL` | `MATRIX_HOMESERVER_URL` / `http://127.0.0.1:8090` | Synapse and Element Call as reached by students' browsers (the call credentials carry them) |
| `OLLAMA_EMBED_MODEL` / `OLLAMA_LLM_MODEL` | `nomic-embed-text-v2-moe` / `llama3.1:8b` | sessions can override the LLM per session |
| `LOCAL_LLM` | `on` | `off` on a machine whose pipelines use other LLMs: Ollama then only searches the material, and its LLM (about 5 GB) is neither downloaded nor loaded by `bun run up` |
| `CONNECTIONS_KEYS` | — | API only: `version:key` pairs that seal the keys of the connections researchers add; without it none can be added. Generate with `echo "1:$(openssl rand -base64 32)"` and keep a copy outside the database. To rotate, append a higher version and keep the old one |
| `TRUSTED_ENDPOINTS` | — | private services a connection may point to, as `scheme://host:port` separated by commas; every other connection needs HTTPS and a public address. The API and the worker must have the same |
| `WHISPER_MODEL` / `TTS_MODEL` | `Systran/faster-whisper-small` / `speaches-ai/piper-pt_BR-faber-medium` | speaches models; the API and the worker must have the same |
| `SPEACHES_GPU` | — | `1` runs speech recognition on an NVIDIA GPU: see *Speech on the GPU* below |
| `OLLAMA_CONTEXT_LENGTH` | `8192` | read by the Ollama container of the Compose: how many tokens of a conversation its LLM remembers. More takes more memory |
| `OLLAMA_EMBED_NUM_GPU` | — | `0` keeps the embedding model on the CPU; required on a small GPU (4 GB), where it would otherwise evict the LLM on every question |
| `LOG_LEVEL` | `info` | `bun run up` always uses `info` |

Never set `NODE_ENV` in `.env`: `next build` fails with `NODE_ENV=development`.

### LLM outside this machine

A researcher adds the service in *Conexões*, publishes a pipeline with it and makes that pipeline the default. The key is sealed in the database (`CONNECTIONS_KEYS`), never in `.env`. With `LOCAL_LLM=off`, `bun run up` neither downloads nor loads Ollama's LLM (about 5 GB of memory).

- **The `LLM_*` variables are ignored since 2026-12-29.** The API and `bun run up` say so when they are still in `.env`. Open sessions that answered with them can no longer be joined, and the page asks for a new one; their data can still be evaluated and exported.
- **Models that reason before answering** need the effort `nenhum` in the pipeline: measured on 2026-12-20, `nvidia/nemotron-3.5-super-vl:free` took 22 s to its first word with reasoning and about 0.6 s without.
- **Free models** (`:free` on OpenRouter) have a daily request limit (50 for an account without credits). A turn uses one request, or more if it fails and is retried. Providers may also refuse requests at busy times, and the answer then fails. The tests have used the paid `meta-llama/llama-3.1-8b-instruct` since 2026-12-26 for this reason.
- **There is no fallback**: if the service fails, the answer fails, because switching models would mix two in one session.
- **Data**: what students say and the retrieved course material are sent to the service. Use it for tests; a data collection needs it in the consent form and the ethics approval.
- **Measurements** are not comparable with local ones, even for the same Llama 3.1 8B: Ollama runs it quantized (Q4), with 8,192 tokens of context (4,096 before 2026-12-29). The dashboard groups only by RAG and avatar, so it mixes both; the exports carry each session's model.

### Synapse panel

`bun run panel` opens a web panel (Ketesa) at http://localhost:8095 to browse Synapse's users, rooms, members and devices. It runs only on this machine, until Ctrl+C. It shows who joined, where and when, not what was said: calls are encrypted and go through LiveKit.

It needs an administrator account, which each Synapse creates from inside. The command asks for a password:

```bash
podman exec -it monibot-synapse-1 register_new_matrix_user -c /config/homeserver.yaml -a -u admin http://127.0.0.1:8008
```

For the external test's Synapse, see [`docker/external/README.md`](docker/external/README.md). **An administrator can delete rooms and accounts**: the panel protects MoniBot's and the students' accounts from edits, but not their rooms.

### Speech on the GPU

With an NVIDIA GPU, install the package that lets containers use it, and check that it lists `nvidia.com/gpu=all`:

```bash
sudo apt install nvidia-container-toolkit
```

```bash
nvidia-ctk cdi list
```

Then set these in `.env` and run `bun run up`:

```
SPEACHES_GPU=1
WHISPER_MODEL=deepdml/faster-whisper-large-v3-turbo-ct2
```

Measured on 2026-12-20 on a GTX 1650 (4 GB), with six questions read by MoniBot's own voice (78 words):

| Where | Whisper model | Time per question (median) | Wrong words |
|---|---|---|---|
| CPU | `small` (default) | 3.8 s | 7 |
| GPU | `small` | 0.8 s | 7 |
| GPU | `large-v3-turbo` | 1.4 s | 4 |

`large-v3-turbo` uses about 1.2 GB of the GPU. Speech synthesis stays on the CPU (about 0.05 to 0.2 s for a first sentence, 0.04 to 0.06 s on the GPU): on the GPU its memory grows until Whisper has none left and every transcription fails. Until 2026-12-26 it ran on either one, chosen at random at each start. Synthetic speech is cleaner than a student's microphone, so expect more errors in calls. In real calls with `large-v3-turbo` on the GPU and a hosted LLM, recognition took about 1.0–1.1 s and the whole response 2.7–3.6 s. Without a GPU keep `small`. **This changes the measured latencies**: choose one setup before a data collection and record it in the methodology.

## Known limitations

- **LiveKit must use host networking** (Linux, or OrbStack on macOS). Behind rootless-Podman or bridge port forwarding, browsers connect (ICE succeeds) but the media handshake times out (`connect timeout after ICE connected`). In containers the API therefore reaches LiveKit at `host.docker.internal`; browsers get its address (`LIVEKIT_PUBLIC_URL`, else `LIVEKIT_URL`) from Synapse. Docker Desktop's host networking is off by default and was not tested here.
- **One student per session**: MoniBot hears only one person, the last to join the call, researchers included. Several students in one session are planned for after the refactoring.
- **The first 3 seconds of MoniBot's first speech**: what the student says then is ignored, without warning (LiveKit's echo protection). Ask students to wait for the greeting.
- **A class on one network** shares one IP, and the sign-in limits count by IP: of 6 simultaneous sign-ins, 3 were refused (measured locally). Space them out.
- **Element Call** is verified locally (Element Call v0.30.2, Synapse 1.167.1, `lk-jwt-service` 0.11.0, LiveKit 1.13.10) but has no automated UI test. Upgrading any of them can break the chain; they are pinned in `docker/docker-compose.yml` for that reason. A real deployment needs a resolvable homeserver name with TLS, as `docker/external` does for tests.
- **E2EE**: a wrong or missing media key fails silently in LiveKit (the audio is digital silence). The worker logs `their media key has not arrived` or `E2EE key mismatch?` when an unmuted student track stays silent for 5 s; the second can be a false alarm when the student's tab dies.
- **Older sessions** (`livekit_web`, linked to a call started elsewhere, with a shared call password, from before 2026-12-26, or that answered with the `LLM_*` variables) keep their data and can still be evaluated, exported and ended, but no longer joined: the page asks for a new session.
- **One API process holds live state in memory**: SSE subscribers and whether MoniBot is in each call. Run a single API instance; an API restart drops open SSE streams (`EventSource` reconnects).
- **LLM latency on a 4 GB GPU**: `llama3.1:8b` does not fit (15 of 33 layers on the GPU), so the first word of an answer takes 5–20 s and grows as the conversation history grows; a turn past the 30 s LLM timeout fails. An LLM elsewhere avoids this (*LLM outside this machine* above); a smaller model, a shorter history or capped answers would also help (not applied).
- **Element Call widget host**: sticky events (MSC4354) are sent and read only in the session's own room, and media keys only encrypted.
- **Transcripts in the logs**: the LiveKit Agents SDK logs what students say and what MoniBot answers (`lk.pii.*` fields), several at `info` level. The worker replaces them with `[redacted]` in every session, whatever `LOG_LEVEL` is; the research record is in `interaction_logs` and `discarded_turns`.
- **Coqui TTS** is not wired in; Piper (through speaches) is the TTS engine.
- On rootless Podman, `localhost` can resolve to `::1` where published ports may not answer; use `127.0.0.1` in scripts if a request hangs.

## Credentials

Demo accounts of the development database. A new database does not have them: sign up and promote the researcher (*Quick start* above). Change these passwords before opening the site to other people.

| Account | Email | Password |
|---|---|---|
| Researcher | pesquisador@monibot.local | monibot123 |
| Student | aluno@monibot.local | monibot123 |
| Student 2 | aluno2@monibot.com | monibot123 |

---

## ⚠️ Pendência metodológica: dados de dois clientes de chamada

> [!WARNING]
> **Tratar antes de analisar os dados do estudo.** A partir de 2026-11-10 a sala do aluno passou a ser uma chamada **MatrixRTC (Element Call embutido)**. Os dados anteriores vieram da sala **LiveKit direta** da aplicação web. Os dois não são diretamente comparáveis, e as análises ainda **não** os separam.
>
> **Como diferenciar:** cada sessão tem a coluna `call_client` (`tutoring_sessions.call_client`, campo `callClient` na API), também presente nas exportações CSV/JSON de interações e de avaliações (*Métricas → Exportar*):
>
> | `call_client` | Como o aluno participou | Avatar (condição `avatarEnabled`) |
> |---|---|---|
> | `livekit_web` | Sala LiveKit direta da aplicação web (removida em 2026-12-17) | Era desenhado na página |
> | `element_call` | Chamada Element Call (embutida na web; até 2026-12-17, também por link colado) | Faixa de vídeo publicada pelo agente na chamada |
>
> - **Atribuição:** definida na criação da sessão e imutável; desde 2026-12-17 é sempre `element_call`. Sessões antigas foram preenchidas pela migração `0003` pela mesma regra: 27 `element_call` e 23 `livekit_web` em 2026-11-10. As sessões Matrix anteriores a essa data usaram o Element Call avulso (link colado pelo pesquisador), sem o avatar em vídeo.
> - **Por que não comparar diretamente:** a apresentação do avatar muda de natureza (página × vídeo na chamada), o áudio do aluno passa pelo Element Call (criptografia por chave compartilhada, outro processamento de áudio) e a interface é outra. Isso afeta SUS/TAM, a nota de naturalidade do avatar e, potencialmente, as latências.
> - **Decidido em 2026-12-23:** todas as sessões existentes são testes e serão apagadas antes da coleta. Por isso, o painel *Métricas* continua sem separar `call_client`. Se alguma for mantida, filtre as exportações por `callClient` antes de analisar.
> - **Base de conhecimento contaminada até 2026-11-10:** a suíte e2e deixava uma cópia do documento de teste "E2E Laços" a cada execução; havia 6 (12 trechos) competindo com o material da disciplina na recuperação do RAG. Foram apagadas em 2026-11-10 e a suíte agora remove o que cria. Turnos RAG anteriores podem ter recuperado esses trechos — confira `retrievedChunks` dos turnos antes dessa data.
> - **Relacionado:** mudanças futuras no LLM (modelo menor, histórico truncado, limite de resposta) também alteram as latências e as respostas. O modelo e os demais ajustes ficam registrados por sessão (`llmModel` e `inference_config`).
