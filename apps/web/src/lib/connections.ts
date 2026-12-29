import {
  type Connection,
  type ConnectionProblem,
  INSTALLATION_SERVICES,
  type ManagedAdapterId,
  STT_MODES,
} from '@monibot/types'
import { ApiError } from '@/lib/rpc'

export interface ServiceChoice {
  id: string
  label: string
  description: string
  adapterId: ManagedAdapterId
  endpointHint: string
  /** Where the service always is, unless it is told otherwise. */
  endpoint?: string
  example?: string
  /** `always`: no account, no answer, so the form does not ask whether it needs one. */
  credential: 'always' | 'usually' | 'rarely'
  /** What to allow when creating the key, with the service's own names. */
  permissions?: string
}

const KNOWN_ADDRESS = 'Já preenchido. Mude só se a sua conta usa outro endereço.'

/** What the form opens with. */
export const OPENROUTER: ServiceChoice = {
  id: 'openrouter',
  label: 'OpenRouter',
  description: 'Modelos de linguagem, transcrição e vozes de várias empresas, com uma só chave.',
  adapterId: 'openai-compatible',
  endpoint: 'https://openrouter.ai/api/v1',
  endpointHint: KNOWN_ADDRESS,
  credential: 'always',
}

const OTHER_SERVICE: ServiceChoice = {
  id: 'other',
  label: 'Outro serviço',
  description: 'Qualquer um que diga ser compatível com a API da OpenAI.',
  adapterId: 'openai-compatible',
  endpointHint: 'Com o caminho da versão, em geral /v1.',
  example: 'https://api.exemplo.com/v1',
  credential: 'usually',
}

/** The services of the form, by who runs them. Several speak the same protocol. */
export const SERVICE_GROUPS: readonly {
  label: string
  services: readonly ServiceChoice[]
}[] = [
  {
    label: 'Na nuvem, com chave',
    services: [
      OPENROUTER,
      {
        id: 'groq',
        label: 'Groq',
        description:
          'Modelos de linguagem abertos e transcrição com o Whisper, com respostas rápidas.',
        adapterId: 'openai-compatible',
        endpoint: 'https://api.groq.com/openai/v1',
        endpointHint: KNOWN_ADDRESS,
        credential: 'always',
      },
      {
        id: 'openai',
        label: 'OpenAI',
        description: 'Os modelos de linguagem do ChatGPT, e transcrição.',
        adapterId: 'openai-compatible',
        endpoint: 'https://api.openai.com/v1',
        endpointHint: KNOWN_ADDRESS,
        credential: 'always',
      },
      {
        id: 'elevenlabs',
        label: 'ElevenLabs',
        description: 'Vozes e transcrição, inclusive enquanto o aluno fala.',
        permissions: 'Text to Speech, Speech to Text, Voices e Models',
        adapterId: 'elevenlabs',
        endpoint: 'https://api.elevenlabs.io',
        endpointHint: 'Já preenchido. Mude só se a sua conta usa outra região.',
        credential: 'always',
      },
      OTHER_SERVICE,
    ],
  },
  {
    label: 'Em um servidor seu',
    services: [
      {
        id: 'ollama',
        label: 'Modelos (Ollama)',
        description: 'Ollama é um programa que roda modelos de linguagem no seu servidor.',
        adapterId: 'ollama',
        endpointHint: 'Só o endereço do servidor, sem /api.',
        example: 'https://modelos.exemplo.com',
        credential: 'rarely',
      },
      {
        id: 'speaches',
        label: 'Voz (Speaches)',
        description: 'Speaches é um programa que transcreve e fala no seu servidor.',
        adapterId: 'speaches',
        endpointHint: 'Só o endereço do servidor, sem /v1.',
        example: 'https://voz.exemplo.com',
        credential: 'rarely',
      },
    ],
  },
]

const SERVICES = SERVICE_GROUPS.flatMap(({ services }) => services)

export const serviceById = (id: string): ServiceChoice | undefined =>
  SERVICES.find((service) => service.id === id)

const hostOf = (endpoint: string) => (URL.canParse(endpoint) ? new URL(endpoint).host : undefined)

/** Which service of the form a connection is. A shared protocol is told apart by the address. */
export function serviceOf({
  adapterId,
  endpoint,
}: Pick<Connection, 'adapterId' | 'endpoint'>): ServiceChoice {
  const speaking = SERVICES.filter((service) => service.adapterId === adapterId)
  const host = hostOf(endpoint)
  return (
    speaking.find((service) => service.endpoint && hostOf(service.endpoint) === host) ??
    speaking.find((service) => !service.endpoint) ??
    speaking[0] ??
    OTHER_SERVICE
  )
}

/** What the table says a connection is: the company, or the program that runs on a server. */
export function serviceName(connection: Pick<Connection, 'adapterId' | 'endpoint'>): string {
  const { adapterId } = connection
  if (adapterId === 'ollama' || adapterId === 'speaches') {
    return INSTALLATION_SERVICES[adapterId].program
  }
  const service = serviceOf(connection)
  return service === OTHER_SERVICE ? 'Compatível com a API da OpenAI' : service.label
}

/**
 * What a connection does. In the common format a service may do only one of the three things, and
 * its list of models tells which.
 */
export function stagesFound({
  adapterId,
  stages,
  models,
}: Pick<Connection, 'adapterId' | 'stages' | 'models'>): Connection['stages'] {
  if (adapterId !== 'openai-compatible') return stages
  const found = stages.filter((stage) => models.some((model) => model.stage === stage))
  return found.length > 0 ? found : stages
}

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
  bad_response: 'A resposta não é a deste serviço. Confira o serviço e o endereço.',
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
  adapterId,
  models,
  voices,
}: Pick<
  Connection,
  | 'enabled'
  | 'reachability'
  | 'problem'
  | 'credential'
  | 'credentialProved'
  | 'adapterId'
  | 'models'
  | 'voices'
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
  if (problem === 'bad_response' && models.length > 0) {
    return {
      label: 'Funciona em parte',
      variant: 'warning',
      detail: 'Uma parte da lista de modelos não veio. Teste de novo.',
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
  if (adapterId !== 'elevenlabs') return { label: 'Funciona', variant: 'success' }
  if (voices === null) {
    return { label: 'Funciona', variant: 'success', detail: 'Teste de novo para listar as vozes.' }
  }
  const missing = missingPermissions({ models, voices })
  if (missing.length === 0) return { label: 'Funciona', variant: 'success' }
  return {
    label: 'Funciona em parte',
    variant: 'warning',
    detail: `Confira na sua conta do ElevenLabs se a chave permite ${listed.format(missing)}, e teste de novo.`,
  }
}

const listed = new Intl.ListFormat('pt-BR')

/** ElevenLabs' names of what a key may be missing, from what its test did not find. */
function missingPermissions({
  models,
  voices,
}: {
  models: Connection['models']
  voices: readonly unknown[]
}): string[] {
  const has = (stage: string) => models.some((model) => model.stage === stage)
  const hears = STT_MODES.every((mode) => models.some(({ modes }) => modes?.includes(mode)))
  const heard = hears ? [] : ['Speech to Text']
  // Both lists are left out of a key that may not speak, and are empty in one that may not list.
  if (!has('tts') && voices.length === 0) return [...heard, 'Text to Speech', 'Models', 'Voices']
  return [...heard, ...(has('tts') ? [] : ['Models']), ...(voices.length > 0 ? [] : ['Voices'])]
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
