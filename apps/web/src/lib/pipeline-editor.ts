import {
  type ConnectedStage,
  type Connection,
  isOpenRouter,
  type ModelOption,
  PIPELINE_ADAPTERS,
  type PipelineConfigV2,
  type PipelineEditorCatalog,
  type PipelineIssue,
  type PipelineTest,
  type ReasoningEffort,
  type StageProblem,
  type SttMode,
  validatePipelineConfig,
  voiceOfModel,
} from '@monibot/types'
import { PROBLEM_MESSAGES } from './connections'
import type { PipelineEntry } from './pipelines'

/** What is wrong and what to do about it. */
export const ISSUE_MESSAGES: Record<PipelineIssue['code'], string> = {
  adapter_unknown: 'Este MoniBot não conhece mais este serviço. Escolha outra conexão.',
  adapter_wrong_stage: 'Esta conexão não faz esta etapa. Escolha outra.',
  connection_unknown: 'Esta conexão não existe mais nesta instalação. Escolha outra.',
  connection_wrong_adapter: 'O serviço desta conexão mudou. Escolha-a de novo.',
  connection_wrong_stage: 'Esta conexão não faz esta etapa. Escolha outra.',
  connection_disabled: 'Esta conexão está desativada. Ative-a em Conexões ou escolha outra.',
  credential_missing: 'Falta a credencial desta conexão. Informe-a em Conexões.',
  language_unsupported: 'Este modelo não transcreve este idioma.',
  mode_unsupported: 'Esta conexão não transcreve deste modo.',
  reasoning_unsupported: 'Esta conexão não aceita esforço de raciocínio.',
  voice_unsupported: 'Este modelo não tem esta voz.',
  embedding_model_not_indexed: 'O material está indexado com outro modelo.',
  model_unverified: 'A conexão não listou este modelo. Confira se o nome está certo.',
  temperature_unsupported: 'Este modelo não aceita temperatura: ela seria ignorada. Deixe vazia.',
  effort_unsupported: 'Este modelo não aceita este esforço. Escolha outro.',
  provider_unsupported:
    'Só a OpenRouter deixa escolher quem roda o modelo. Escolha a conexão de novo.',
  provider_not_chosen:
    'Cada resposta pode vir de uma empresa diferente, e a sessão não registra qual.',
  reasons_first: 'Este modelo raciocina antes de responder: segundos de silêncio na chamada.',
}

const STAGE_NAMES: Record<string, string> = {
  vad: 'Detecção de fala',
  stt: 'Transcrição',
  retrieval: 'Busca no material',
  llm: 'Modelo LLM',
  tts: 'Síntese',
}

export const TEST_STAGE_LABELS: Record<PipelineTest['stages'][number]['stage'], string> = {
  stt: 'Transcrição',
  embeddings: 'Busca no material',
  llm: 'Modelo LLM',
  tts: 'Síntese',
}

export const STAGE_PROBLEM_MESSAGES: Record<StageProblem, string> = {
  ...PROBLEM_MESSAGES,
  request_refused: 'O serviço recusou o pedido. Confira o modelo e os parâmetros desta etapa.',
  limit_reached: 'O serviço recusou por limite de uso ou falta de crédito.',
}

/** Name of the stage an issue is in, for lists of issues away from their fields. */
export const issueStage = ({ path }: PipelineIssue): string => {
  const [stage = ''] = path.split('.')
  return STAGE_NAMES[stage] ?? stage
}

/** The API checks again when saving and publishing: this only shows the problems earlier. */
export const checkConfig = (config: PipelineConfigV2, catalog: PipelineEditorCatalog) =>
  validatePipelineConfig(config, {
    adapters: PIPELINE_ADAPTERS,
    connections: catalog.connections,
    models: catalog.connections.flatMap(({ models }) => models),
    indexedEmbeddingModel: catalog.indexedEmbeddingModel,
  })

export const servicesOf = ({ connections }: PipelineEditorCatalog): PipelineEntry['services'] =>
  Object.fromEntries(
    connections.map(({ revisionId, name, endpoint, location }) => [
      revisionId,
      { name, host: new URL(endpoint).host, location },
    ])
  )

export interface ConnectionOption {
  revisionId: string
  label: string
}

/**
 * Connections a stage may use, and the one it already names, even an address that was replaced:
 * a choice never disappears from its own field.
 */
export function connectionOptions(
  { connections, currentRevisionIds }: PipelineEditorCatalog,
  stage: ConnectedStage,
  chosenId: string
): ConnectionOption[] {
  const isCurrent = ({ revisionId }: Connection) => currentRevisionIds.includes(revisionId)
  const options = connections
    .filter(
      (connection) =>
        connection.revisionId === chosenId ||
        (isCurrent(connection) && connection.enabled && connection.stages.includes(stage))
    )
    .map((connection) => ({
      revisionId: connection.revisionId,
      label: isCurrent(connection) ? connection.name : `${connection.name} (endereço antigo)`,
    }))
  return options.some(({ revisionId }) => revisionId === chosenId)
    ? options
    : [{ revisionId: chosenId, label: 'Conexão desconhecida' }, ...options]
}

/** What a connection listed of a model, or undefined when it did not list it. */
const listedModel = (
  { connections }: PipelineEditorCatalog,
  stage: ConnectedStage,
  { connectionRevisionId, model }: { connectionRevisionId: string; model: string }
): ModelOption | undefined =>
  connections
    .find(({ revisionId }) => revisionId === connectionRevisionId)
    ?.models.find((option) => option.stage === stage && option.model === model)

/** Piper models have one voice each, in their name, and ignore any other that is asked for. */
export const hasOwnVoice = (ttsModel: string) => voiceOfModel(ttsModel) !== 'alloy'

/** A stage whose model is chosen. The one of the embeddings is the one the material has. */
export type ChosenStage = 'stt' | 'llm' | 'tts'

/**
 * The configuration with another model, and without what belonged to the last one: an effort the
 * new one is known to refuse, and who ran it.
 */
export function withModel(
  config: PipelineConfigV2,
  stage: ChosenStage,
  model: string,
  catalog: PipelineEditorCatalog
): PipelineConfigV2 {
  if (stage === 'stt') return { ...config, stt: { ...config.stt, model } }
  if (stage === 'tts') {
    return { ...config, tts: { ...config.tts, model, voice: voiceOfModel(model) } }
  }
  const llm = { ...config.llm, model }
  const reasoningEffort =
    effortsOf(llm, catalog).find((effort) => effort === llm.reasoningEffort) ?? null
  const keepsProvider = model === config.llm.model && hasProviders(llm, catalog)
  const provider = keepsProvider ? llm.provider : undefined
  return { ...config, llm: { ...llm, reasoningEffort, provider } }
}

/** Whether the service has several companies to run its models, and lets one be chosen. */
export const hasProviders = (
  { connectionRevisionId }: Pick<PipelineConfigV2['llm'], 'connectionRevisionId'>,
  { connections }: PipelineEditorCatalog
): boolean =>
  connections.some(
    ({ revisionId, endpoint }) => revisionId === connectionRevisionId && isOpenRouter(endpoint)
  )

/** Not known to refuse is not a refusal: the service may not say. */
export const refusesTemperature = (
  llm: PipelineConfigV2['llm'],
  catalog: PipelineEditorCatalog
): boolean => listedModel(catalog, 'llm', llm)?.details?.acceptsTemperature === false

/**
 * The configuration with another connection in a stage. The model stays when the new connection
 * also has it. Otherwise it is asked for, unless there is only one: the first of a long list would
 * be nobody's choice.
 */
export function withConnection(
  config: PipelineConfigV2,
  stage: ChosenStage,
  revisionId: string,
  catalog: PipelineEditorCatalog
): PipelineConfigV2 {
  const connection = catalog.connections.find((known) => known.revisionId === revisionId)
  if (!connection) return config
  const models = connection.models.filter((option) => option.stage === stage)
  const [only] = models.length === 1 ? models : []
  const current = config[stage].model
  const model = models.some((option) => option.model === current) ? current : (only?.model ?? '')
  const selection = { adapterId: connection.adapterId, connectionRevisionId: revisionId }
  const moved = { ...config, [stage]: { ...config[stage], ...selection } }
  if (stage === 'stt') {
    moved.stt = { ...moved.stt, mode: sttModeWith(connection.adapterId, config.stt.mode) }
  }
  return withModel(moved, stage, model, catalog)
}

/** The mode stays when the protocol has it; otherwise the first it has. */
const sttModeWith = (adapterId: string, current: SttMode): SttMode => {
  const modes = sttModesOf(adapterId)
  return modes.includes(current) ? current : (modes[0] ?? current)
}

export const sttModesOf = (adapterId: string): readonly SttMode[] =>
  PIPELINE_ADAPTERS.flatMap((adapter) =>
    adapter.id === adapterId && adapter.stage === 'stt' ? adapter.modes : []
  )

/** Efforts that can be asked of a model; empty when it cannot be asked for any. */
export function effortsOf(
  llm: PipelineConfigV2['llm'],
  catalog: PipelineEditorCatalog
): readonly ReasoningEffort[] {
  const sent = PIPELINE_ADAPTERS.flatMap((adapter) =>
    adapter.id === llm.adapterId && adapter.stage === 'llm' ? adapter.reasoningEfforts : []
  )
  const accepted = listedModel(catalog, 'llm', llm)?.details?.reasoningEfforts
  return accepted ? sent.filter((effort) => accepted.includes(effort)) : sent
}
