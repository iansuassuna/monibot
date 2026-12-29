import { defineRailway, group, image, preserve, project, service, volume } from 'railway/iac'

/**
 * A variable of another service, resolved by Railway. Text instead of the SDK's reference objects,
 * because most uses are inside a URL and the Matrix services refer to each other.
 */
const from = (serviceName: string, variable: string) => `\${{${serviceName}.${variable}}}`

const privateUrl = (serviceName: string, port: number) =>
  `http://${from(serviceName, 'RAILWAY_PRIVATE_DOMAIN')}:${port}`
const publicDomain = (serviceName: string) => from(serviceName, 'RAILWAY_PUBLIC_DOMAIN')
const publicUrl = (serviceName: string) => `https://${publicDomain(serviceName)}`

const generated = { generator: `\${{secret(48, "abcdef0123456789")}}` }

const dockerfile = (dockerfilePath: string) => ({ builder: 'DOCKERFILE' as const, dockerfilePath })
const appImage = dockerfile('docker/Dockerfile')

/** Virginia: the region closest to the students in Brazil and to the hosted LLM. */
const REGION = 'us-east4-eqdc4a'
/** One replica, in REGION, for every service. */
const placement = { regions: { [REGION]: 1 } }
/** The Hobby plan's volume size. */
const VOLUME_MB = 5000

const EMBED_MODEL = 'nomic-embed-text-v2-moe'
const WHISPER_MODEL = 'Systran/faster-whisper-small'
const TTS_MODEL = 'speaches-ai/piper-pt_BR-faber-medium'
const STT_LANGUAGE = 'pt'

/** The `api` service holds the credentials; the others refer to them. */
const livekit = {
  LIVEKIT_URL: from('api', 'LIVEKIT_URL'),
  LIVEKIT_API_KEY: from('api', 'LIVEKIT_API_KEY'),
  LIVEKIT_API_SECRET: from('api', 'LIVEKIT_API_SECRET'),
}

/**
 * Test deployment (docker/railway/README.md). Services without a `source` are deployed from this
 * checkout by `docker/railway/railway.sh deploy`, so applying this file never publishes a branch.
 */
export default defineRailway(() => {
  const postgresData = volume('postgres-data', { region: REGION, sizeMB: VOLUME_MB })
  const synapseData = volume('synapse-data', { region: REGION, sizeMB: VOLUME_MB })

  const postgres = service('postgres', {
    ...placement,
    source: image('pgvector/pgvector:pg16'),
    env: {
      POSTGRES_USER: 'monibot',
      POSTGRES_PASSWORD: generated,
      POSTGRES_DB: 'monibot',
      // Postgres refuses the volume's root, which is not empty (lost+found).
      PGDATA: '/var/lib/postgresql/data/pgdata',
    },
    volumeMounts: { '/var/lib/postgresql/data': postgresData },
  })

  const ollama = service('ollama', {
    ...placement,
    build: dockerfile('docker/railway/ollama/Dockerfile'),
    healthcheck: '/api/version',
    env: { PORT: '11434', OLLAMA_KEEP_ALIVE: '-1', OLLAMA_EMBED_MODEL: EMBED_MODEL },
  })

  const speaches = service('speaches', {
    ...placement,
    build: dockerfile('docker/railway/speaches/Dockerfile'),
    healthcheck: '/health',
    // The image defaults to debug, and these logs stay with Railway.
    env: {
      PORT: '8000',
      LOG_LEVEL: 'info',
      WHISPER__TTL: '-1',
      // The model's float16 does not run on these CPUs, and the fallback to float32 is slower.
      WHISPER__COMPUTE_TYPE: 'int8',
      // faster-whisper uses 4 threads by default, well below this service's CPU limit.
      WHISPER__CPU_THREADS: '8',
      WHISPER_MODEL,
      TTS_MODEL,
    },
  })

  const synapse = service('synapse', {
    ...placement,
    build: dockerfile('docker/railway/synapse/Dockerfile'),
    healthcheck: '/_matrix/client/versions',
    env: {
      PORT: '8008',
      MATRIX_SERVER_NAME: publicDomain('synapse'),
      MONIBOT_API_URL: `${privateUrl('api', 3001)}/api/matrix`,
      MATRIX_AS_TOKEN: from('api', 'MATRIX_AS_TOKEN'),
      MATRIX_WEBHOOK_SECRET: from('api', 'MATRIX_WEBHOOK_SECRET'),
      LK_JWT_URL: privateUrl('lk-jwt-service', 8080),
      LIVEKIT_URL: livekit.LIVEKIT_URL,
      LIVEKIT_AS_TOKEN: from('lk-jwt-service', 'LIVEKIT_AS_TOKEN'),
      LIVEKIT_HS_TOKEN: from('lk-jwt-service', 'LIVEKIT_HS_TOKEN'),
    },
    volumeMounts: { '/data': synapseData },
  })

  const lkJwtService = service('lk-jwt-service', {
    ...placement,
    source: image(
      'ghcr.io/element-hq/lk-jwt-service:0.11.0@sha256:72fe4465669c0cd5ebd2ade5466f6d03737543b370fc9978c80088009765f037'
    ),
    healthcheck: '/healthz',
    env: {
      PORT: '8080',
      LIVEKIT_JWT_BIND: ':8080',
      LIVEKIT_URL: livekit.LIVEKIT_URL,
      LIVEKIT_KEY: livekit.LIVEKIT_API_KEY,
      LIVEKIT_SECRET: livekit.LIVEKIT_API_SECRET,
      LIVEKIT_HS_SERVER_NAME: publicDomain('synapse'),
      LIVEKIT_AS_TOKEN: generated,
      LIVEKIT_HS_TOKEN: generated,
      // LiveKit Cloud's webhook reports who left (README). This check covers a lost one: without
      // either, a closed tab would stay in the call for up to an hour.
      LIVEKIT_SANITY_CHECK_INTERVAL_SECONDS: '30',
    },
  })

  const elementCall = service('element-call', {
    ...placement,
    build: dockerfile('docker/railway/element-call/Dockerfile'),
    healthcheck: '/config.json',
    env: {
      PORT: '8080',
      MATRIX_SERVER_NAME: publicDomain('synapse'),
    },
  })

  const api = service('api', {
    // Live state (SSE subscribers, the agent's delay ids) is in memory: never more than one replica.
    ...placement,
    build: appImage,
    healthcheck: '/api/health',
    env: {
      APP_TARGET: 'api',
      PORT: '3001',
      API_PORT: '3001',
      LOG_LEVEL: 'info',
      DATABASE_URL: `postgres://monibot:${from('postgres', 'POSTGRES_PASSWORD')}@${from('postgres', 'RAILWAY_PRIVATE_DOMAIN')}:5432/monibot`,
      BETTER_AUTH_SECRET: generated,
      BETTER_AUTH_URL: publicUrl('web'),
      // Railway's edge sets it; the API has no public address, so clients reach it only that way.
      AUTH_CLIENT_IP_HEADER: 'x-real-ip',
      // Sign-up is by invitation: share this code, from Railway's variables, with the testers.
      AUTH_SIGN_UP_CODE: generated,
      WEB_ORIGIN: publicUrl('web'),
      AGENT_SECRET: generated,
      MATRIX_AS_TOKEN: generated,
      MATRIX_WEBHOOK_SECRET: generated,
      MATRIX_HOMESERVER_URL: privateUrl('synapse', 8008),
      MATRIX_PUBLIC_URL: publicUrl('synapse'),
      MATRIX_BOT_USER_ID: `@monibot:${publicDomain('synapse')}`,
      ELEMENT_CALL_URL: publicUrl('element-call'),
      OLLAMA_BASE_URL: privateUrl('ollama', 11434),
      OLLAMA_EMBED_MODEL: EMBED_MODEL,
      // This Ollama has no LLM: a researcher chooses the default pipeline.
      LOCAL_LLM: 'off',
      // Run by the worker; the API shows and validates them.
      SPEACHES_BASE_URL: privateUrl('speaches', 8000),
      WHISPER_MODEL,
      TTS_MODEL,
      STT_LANGUAGE,
      // Local runs may share this LiveKit project: under one name, either worker could take a call.
      LIVEKIT_AGENT_NAME: 'monibot-railway',
      // Copied from .env by `docker/railway/railway.sh secrets`.
      LIVEKIT_URL: preserve(),
      LIVEKIT_API_KEY: preserve(),
      LIVEKIT_API_SECRET: preserve(),
      LLM_BASE_URL: preserve(),
      LLM_API_KEY: preserve(),
      LLM_MODEL: preserve(),
      LLM_REASONING_EFFORT: preserve(),
      // Set by hand, and never given to the worker: it unseals the keys of every connection.
      CONNECTIONS_KEYS: preserve(),
      TRUSTED_ENDPOINTS: preserve(),
    },
  })

  const web = service('web', {
    ...placement,
    build: appImage,
    healthcheck: '/sign-in',
    env: {
      APP_TARGET: 'web',
      PORT: '3000',
      LOG_LEVEL: 'info',
      // Also a build argument: Next.js bakes the /api/* proxy target into the build.
      API_INTERNAL_URL: privateUrl('api', 3001),
    },
  })

  const agentWorker = service('agent-worker', {
    ...placement,
    build: appImage,
    // Let sessions in progress finish and buffered telemetry flush before the worker exits.
    deploy: { drainingSeconds: 120 },
    env: {
      APP_TARGET: 'agent-worker',
      LOG_LEVEL: 'info',
      ...livekit,
      LIVEKIT_AGENT_NAME: from('api', 'LIVEKIT_AGENT_NAME'),
      API_INTERNAL_URL: privateUrl('api', 3001),
      AGENT_SECRET: from('api', 'AGENT_SECRET'),
      OLLAMA_BASE_URL: privateUrl('ollama', 11434),
      SPEACHES_BASE_URL: privateUrl('speaches', 8000),
      WHISPER_MODEL,
      TTS_MODEL,
      STT_LANGUAGE,
      LLM_BASE_URL: from('api', 'LLM_BASE_URL'),
      LLM_API_KEY: from('api', 'LLM_API_KEY'),
      LLM_MODEL: from('api', 'LLM_MODEL'),
      LLM_REASONING_EFFORT: from('api', 'LLM_REASONING_EFFORT'),
      TRUSTED_ENDPOINTS: from('api', 'TRUSTED_ENDPOINTS'),
      // Set by `railway.sh deploy`: the image has no Git history.
      APP_COMMIT: preserve(),
    },
  })

  return project('monibot', {
    resources: [
      group('Apps', [web, api, agentWorker]),
      group('Matrix', [synapse, lkJwtService, elementCall]),
      group('Models', [ollama, speaches]),
      postgres,
      postgresData,
      synapseData,
    ],
  })
})
