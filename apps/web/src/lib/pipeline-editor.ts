import {
  type ConnectedStage,
  type Connection,
  PIPELINE_ADAPTERS,
  type PipelineConfigV2,
  type PipelineEditorCatalog,
  type PipelineIssue,
  type PipelineTest,
  type StageProblem,
  type SttMode,
  validatePipelineConfig,
  voiceOfModel,
} from '@monibot/types'
import { PROBLEM_MESSAGES } from './connections'
import type { PipelineEntry } from './pipelines'

/** What is wrong and what to do about it. */
export const ISSUE_MESSAGES: Record<PipelineIssue['code'], string> = {
  adapter_unknown: 'Este MoniBot não conhece mais este protocolo. Escolha outra conexão.',
  adapter_wrong_stage: 'Esta conexão não faz esta etapa. Escolha outra.',
  connection_unknown: 'Esta conexão não existe mais nesta instalação. Escolha outra.',
  connection_wrong_adapter: 'O protocolo desta conexão mudou. Escolha-a de novo.',
  connection_wrong_stage: 'Esta conexão não faz esta etapa. Escolha outra.',
  connection_disabled: 'Esta conexão está desativada. Ative-a em Conexões ou escolha outra.',
  credential_missing: 'Falta a credencial desta conexão. Informe-a em Conexões.',
  language_unsupported: 'Este modelo não transcreve este idioma.',
  mode_unsupported: 'Esta conexão não transcreve deste modo.',
  reasoning_unsupported: 'Esta conexão não aceita esforço de raciocínio.',
  voice_unsupported: 'Este modelo não tem esta voz.',
  embedding_model_not_indexed: 'O material está indexado com outro modelo.',
  model_unverified: 'A conexão não listou este modelo. Confira se o nome está certo.',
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

/** Models a connection listed for a stage. Others may be typed: not every service lists all. */
export const modelsOf = (
  { connections }: PipelineEditorCatalog,
  stage: ConnectedStage,
  revisionId: string
): string[] =>
  (connections.find((connection) => connection.revisionId === revisionId)?.models ?? [])
    .filter((option) => option.stage === stage)
    .map(({ model }) => model)

/** Piper models have one voice each, in their name, and ignore any other that is asked for. */
export const hasOwnVoice = (ttsModel: string) => voiceOfModel(ttsModel) !== 'alloy'

/**
 * The configuration with another connection in a stage. The model stays when the new connection
 * also has it; otherwise the first one listed, or none.
 */
export function withConnection(
  config: PipelineConfigV2,
  stage: 'stt' | 'llm' | 'tts',
  revisionId: string,
  catalog: PipelineEditorCatalog
): PipelineConfigV2 {
  const connection = catalog.connections.find((known) => known.revisionId === revisionId)
  if (!connection) return config
  const models = modelsOf(catalog, stage, revisionId)
  const current = config[stage].model
  const model = models.includes(current) ? current : (models[0] ?? '')
  const selection = { adapterId: connection.adapterId, connectionRevisionId: revisionId }
  if (stage === 'llm') {
    const { reasoningEffort } = config.llm
    return {
      ...config,
      llm: {
        ...config.llm,
        ...selection,
        model,
        reasoningEffort: canReason(connection.adapterId) ? reasoningEffort : null,
      },
    }
  }
  if (stage === 'stt') {
    const mode = sttModeWith(connection.adapterId, config.stt.mode)
    return { ...config, stt: { ...config.stt, ...selection, model, mode } }
  }
  return withVoiceModel({ ...config, tts: { ...config.tts, ...selection } }, model)
}

/** The mode stays when the protocol has it; otherwise the first it has. */
const sttModeWith = (adapterId: string, current: SttMode): SttMode => {
  const modes = PIPELINE_ADAPTERS.flatMap((adapter) =>
    adapter.id === adapterId && adapter.stage === 'stt' ? adapter.modes : []
  )
  return modes.includes(current) ? current : (modes[0] ?? current)
}

export const withVoiceModel = (config: PipelineConfigV2, model: string): PipelineConfigV2 => ({
  ...config,
  tts: { ...config.tts, model, voice: voiceOfModel(model) },
})

export const canReason = (adapterId: string): boolean =>
  PIPELINE_ADAPTERS.some(
    (adapter) =>
      adapter.id === adapterId && adapter.stage === 'llm' && adapter.reasoningEfforts.length > 0
  )
