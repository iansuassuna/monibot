import { createLogger } from '@monibot/logger'
import type { PipelineTest, PublishPipeline, StageProblem } from '@monibot/types'
import { HttpError } from '../lib/http-error'
import { checkLlm, checkStt, checkTts, type StageService } from '../lib/stage-check'
import { openService } from './connections.service'
import { getManagedPipeline } from './managed-pipelines.service'
import { embedQuery } from './ollama.service'

const logger = createLogger('PipelineTestService')

/** Between two tests of one pipeline: each may cost money. */
const TEST_INTERVAL_MS = 10_000
const lastTests = new Map<string, number>()

async function checkEmbeddings(): Promise<StageProblem | null> {
  try {
    await embedQuery('Teste.')
    return null
  } catch {
    return 'unreachable'
  }
}

/**
 * Makes one short, fixed request to each service of a draft, from the API and outside any session:
 * no student's words, no course material, and no row in the study's tables. The worker may be on
 * another network, so this does not prove that it reaches them too.
 */
export async function testPipeline(
  id: string,
  { draftRevision }: PublishPipeline
): Promise<PipelineTest> {
  const pipeline = await getManagedPipeline(id)
  if (pipeline.draftRevision !== draftRevision) {
    throw new HttpError(409, 'CONFLICT', 'The draft was changed by someone else')
  }
  const issues = pipeline.draftIssues
  if (issues.some(({ severity }) => severity === 'error')) {
    throw new HttpError(422, 'VALIDATION_ERROR', 'The draft has problems', { issues })
  }
  const now = Date.now()
  if (now - (lastTests.get(id) ?? 0) < TEST_INTERVAL_MS) {
    throw new HttpError(429, 'TOO_MANY_REQUESTS', 'This pipeline was tested a moment ago')
  }
  lastTests.set(id, now)

  const { stt, llm, tts } = pipeline.draft
  const on = async (
    { connectionRevisionId }: { connectionRevisionId: string },
    check: (service: StageService) => Promise<StageProblem | null>
  ) => {
    const opened = await openService(connectionRevisionId)
    return 'problem' in opened ? opened.problem : check(opened)
  }
  const [sttProblem, embeddingsProblem, llmProblem, ttsProblem] = await Promise.all([
    on(stt, (service) => checkStt(service, stt)),
    checkEmbeddings(),
    on(llm, (service) => checkLlm(service, llm)),
    on(tts, (service) => checkTts(service, tts)),
  ])
  const stages: PipelineTest['stages'] = [
    { stage: 'stt', problem: sttProblem },
    { stage: 'embeddings', problem: embeddingsProblem },
    { stage: 'llm', problem: llmProblem },
    { stage: 'tts', problem: ttsProblem },
  ]
  logger.info('Pipeline tested', { pipelineId: id, stages })
  return { stages }
}
