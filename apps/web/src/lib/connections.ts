import type { Connection, ConnectionProblem, ManagedAdapterId } from '@monibot/types'
import { ApiError } from '@/lib/rpc'

export const PROTOCOLS: Record<
  ManagedAdapterId,
  {
    label: string
    endpointHint: string
    example: string
    /** Where the service always is, unless it is told otherwise. */
    endpoint?: string
    asksForCredential: boolean
  }
> = {
  'openai-compatible': {
    label: 'API compatível com OpenAI',
    endpointHint: 'Com o caminho da versão, em geral /v1.',
    example: 'https://api.exemplo.com/v1',
    asksForCredential: true,
  },
  speaches: {
    label: 'Speaches',
    endpointHint: 'Só o endereço do servidor, sem /v1.',
    example: 'https://voz.exemplo.com',
    asksForCredential: false,
  },
  ollama: {
    label: 'Ollama',
    endpointHint: 'Só o endereço do servidor, sem /api.',
    example: 'https://modelos.exemplo.com',
    asksForCredential: false,
  },
  elevenlabs: {
    label: 'ElevenLabs',
    endpointHint: 'Transcreve enquanto o aluno fala. Mude só se sua conta usa outra região.',
    example: 'https://api.elevenlabs.io',
    endpoint: 'https://api.elevenlabs.io',
    asksForCredential: true,
  },
}

export const protocolLabel = (adapterId: string): string =>
  Object.entries(PROTOCOLS).find(([id]) => id === adapterId)?.[1].label ?? adapterId

export const STAGE_LABELS: Record<Connection['stages'][number], string> = {
  stt: 'Transcrição',
  embeddings: 'Embeddings',
  llm: 'LLM',
  tts: 'Síntese',
}

/** What went wrong and what to do about it. */
export const PROBLEM_MESSAGES: Record<ConnectionProblem, string> = {
  invalid: 'O endereço não é válido. Use só o endereço, sem usuário, senha, “?” ou “#”.',
  https_required: 'Endereços de fora da instalação precisam começar com https://.',
  private_address:
    'O endereço leva à rede interna. Quem cuida do servidor precisa autorizá-lo em TRUSTED_ENDPOINTS.',
  redirected: 'O serviço redirecionou para outro endereço. Use o endereço final.',
  not_found: 'Este endereço não existe. Confira se foi digitado certo.',
  unreachable: 'O serviço não respondeu. Confira se ele está no ar.',
  timeout: 'O serviço demorou demais para responder. Teste de novo.',
  certificate: 'O certificado HTTPS do serviço não é válido.',
  credential_missing: 'Falta a credencial deste endereço.',
  credential_unreadable: 'A credencial guardada não pode mais ser lida. Digite-a de novo.',
  unauthorized: 'O serviço recusou a credencial. Troque-a e teste de novo.',
  wrong_path: 'O serviço respondeu, mas não neste caminho. Confira o fim do endereço, como /v1.',
  bad_status: 'O serviço respondeu com um erro. Teste de novo mais tarde.',
  bad_response: 'A resposta não é a deste protocolo. Confira o protocolo e o endereço.',
}

export interface ConnectionStatus {
  label: string
  variant: 'success' | 'warning' | 'destructive' | 'secondary' | 'outline'
  /** Only when there is something to do or to know. */
  detail?: string
}

export function connectionStatus({
  enabled,
  reachability,
  problem,
  credential,
  credentialProved,
}: Pick<
  Connection,
  'enabled' | 'reachability' | 'problem' | 'credential' | 'credentialProved'
>): ConnectionStatus {
  if (!enabled) {
    return { label: 'Desativada', variant: 'outline', detail: 'Nenhuma sessão nova pode usá-la.' }
  }
  if (credential === 'missing') {
    return {
      label: 'Sem credencial',
      variant: 'warning',
      detail: PROBLEM_MESSAGES.credential_missing,
    }
  }
  if (problem) {
    return { label: 'Com problema', variant: 'destructive', detail: PROBLEM_MESSAGES[problem] }
  }
  if (reachability === 'not_verified') return { label: 'Não testada', variant: 'secondary' }
  if (credential === 'set' && !credentialProved) {
    return {
      label: 'Responde',
      variant: 'warning',
      detail: 'O serviço responde sem conferir a credencial: ela só será provada em uma resposta.',
    }
  }
  return { label: 'Funciona', variant: 'success' }
}

const REASONS = new Set<string>(Object.keys(PROBLEM_MESSAGES))
const isProblem = (value: unknown): value is ConnectionProblem =>
  typeof value === 'string' && REASONS.has(value)

/** Why the API refused the address itself, to be shown at its field. */
export function endpointRefusal(error: unknown): string | undefined {
  if (!(error instanceof ApiError) || typeof error.details !== 'object' || !error.details) {
    return undefined
  }
  const reason = 'reason' in error.details ? error.details.reason : undefined
  return isProblem(reason) ? PROBLEM_MESSAGES[reason] : undefined
}
