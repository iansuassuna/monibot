import { ApiError } from '@/lib/rpc'

const MESSAGES: Record<string, string> = {
  UNAUTHORIZED: 'Sua sessão expirou. Entre novamente.',
  FORBIDDEN: 'Você não tem permissão para esta ação.',
  NOT_FOUND: 'Não encontrado.',
  CONFLICT: 'Esta ação já foi realizada.',
  UPSTREAM_UNAVAILABLE: 'Um serviço do MoniBot está indisponível no momento. Tente novamente.',
  VALIDATION_ERROR: 'Verifique os dados informados.',
}

/** MoniBot was called and did not come in time. */
export class AgentArrivalTimeoutError extends Error {
  override name = 'AgentArrivalTimeoutError'
}

export function describeError(error: unknown): string {
  if (error instanceof AgentArrivalTimeoutError) {
    return 'O MoniBot não entrou na chamada a tempo. Tente de novo.'
  }
  if (error instanceof ApiError) return MESSAGES[error.code] ?? error.message
  return 'Algo deu errado. Tente novamente.'
}
