import { ApiError } from '@/lib/rpc'

/** For a session whose call the current version cannot open. */
export const SESSION_OUTDATED_MESSAGE =
  'Esta sessão é de uma versão anterior do MoniBot e não pode mais ser aberta. Peça uma nova ao pesquisador.'

const MESSAGES: Record<string, string> = {
  UNAUTHORIZED: 'Sua sessão expirou. Entre novamente.',
  FORBIDDEN: 'Você não tem permissão para esta ação.',
  NOT_FOUND: 'Não encontrado.',
  CONFLICT: 'Esta ação já foi realizada.',
  SESSION_OUTDATED: SESSION_OUTDATED_MESSAGE,
  PIPELINE_UNAVAILABLE:
    'A versão escolhida da pipeline não pode ser usada agora. Escolha outra ou tente novamente.',
  CONNECTIONS_DISABLED:
    'Esta instalação ainda não pode guardar credenciais. Quem cuida do servidor precisa definir CONNECTIONS_KEYS.',
  TOO_MANY_REQUESTS: 'Muitas tentativas seguidas. Espere alguns segundos.',
  UPSTREAM_UNAVAILABLE: 'Um serviço do MoniBot está indisponível no momento. Tente novamente.',
  VALIDATION_ERROR: 'Verifique os dados informados.',
}

/** MoniBot was called and did not come in time. */
export class AgentArrivalTimeoutError extends Error {
  override name = 'AgentArrivalTimeoutError'
}

/** Whether the same request could ever work: a session that got too old never opens again. */
export const canRetry = (error: unknown) =>
  !(error instanceof ApiError && error.code === 'SESSION_OUTDATED')

export function describeError(error: unknown): string {
  if (error instanceof AgentArrivalTimeoutError) {
    return 'O MoniBot não entrou na chamada a tempo. Tente de novo.'
  }
  if (error instanceof ApiError) return MESSAGES[error.code] ?? error.message
  return 'Algo deu errado. Tente novamente.'
}
