import { setTimeout as delay } from 'node:timers/promises'
import { createLogger } from '@monibot/logger'
import type { PipelineConfigV2, TutoringSession, WorkerInferenceConfig } from '@monibot/types'
import { fetchSessionConnections, sendInferenceConfig } from './api-client'
import { env, hostedLlm, trustedEndpoints } from './env'
import {
  describeInference,
  describeInferenceV2,
  unsupportedPipelineFields,
} from './inference-config'
import { type ModelSettings, resolveInference } from './resolved-inference'
import { PipelineRefusedError, resolvePipeline } from './resolved-pipeline'
import { TelemetryRejectedError } from './telemetry-reporter'

const logger = createLogger('SessionInference')

const REPORT_ATTEMPTS = 3
const REPORT_RETRY_MS = 1000

export interface SessionInference {
  settings: ModelSettings
  /** What to report once in the call. Unset when the API already has it, as with every v2. */
  pendingReport?: WorkerInferenceConfig
}

/**
 * What this session's models are built with, or undefined when this worker cannot run it as asked:
 * it must then leave without joining the call.
 */
export async function prepareInference(
  session: TutoringSession,
  grant: string | undefined
): Promise<SessionInference | undefined> {
  const requested = session.pipeline?.config
  if (requested?.schemaVersion === 2) return preparePipeline(session, requested, grant)
  const { config, settings } = resolveInference(session.llmModel, { env, hosted: hostedLlm })
  const unsupported = unsupportedPipelineFields(requested, config)
  if (unsupported.length > 0) return refuse(session, { unsupported })
  return { settings, pendingReport: describeInference(config, env.APP_COMMIT) }
}

async function preparePipeline(
  session: TutoringSession,
  requested: PipelineConfigV2,
  grant: string | undefined
): Promise<SessionInference | undefined> {
  try {
    const { config, settings } = await resolvePipeline(requested, {
      env,
      hosted: hostedLlm,
      trusted: trustedEndpoints,
      fetchConnections: () => {
        if (!grant) throw new PipelineRefusedError(['grant'])
        return fetchSessionConnections(session.id, grant)
      },
    })
    await settle(() => sendInferenceConfig(session.id, describeInferenceV2(config, env.APP_COMMIT)))
    return { settings }
  } catch (error) {
    return refuse(session, { error })
  }
}

/** Recorded before the first turn, or the session does not run: only outages are worth waiting for. */
async function settle(report: () => Promise<unknown>) {
  for (let attempt = 1; ; attempt += 1) {
    try {
      return await report()
    } catch (error) {
      if (error instanceof TelemetryRejectedError || attempt === REPORT_ATTEMPTS) throw error
      await delay(REPORT_RETRY_MS)
    }
  }
}

function refuse({ id, pipeline }: TutoringSession, details: Record<string, unknown>): undefined {
  logger.error('This worker does not run the pipeline of the session; leaving', {
    sessionId: id,
    pipelineVersionId: pipeline?.versionId,
    ...details,
  })
}
