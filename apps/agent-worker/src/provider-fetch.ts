import type { PinnedFetch } from '@monibot/outbound'

/**
 * The SDK logs a failed request with the provider's answer, which can quote what the student said
 * or part of the key. Keeps the status, which is all that retries and diagnosis need.
 */
export function hidingErrorDetails(send: PinnedFetch): PinnedFetch {
  return async (input, init) => {
    const response = await send(input, init)
    if (response.ok) return response
    await response.body?.cancel()
    return Response.json(
      { error: { message: 'The service refused the request' } },
      { status: response.status }
    )
  }
}

/**
 * Sends these parameters as they are, `null` as absent. By itself the plugin adds a reasoning effort
 * to some models, drops the temperature of others and never sends a temperature of zero, which
 * would make the recorded configuration false.
 */
export function withExactParameters(
  send: PinnedFetch,
  parameters: Record<string, string | number | object | null>
): PinnedFetch {
  return (input, init) => {
    if (typeof init?.body !== 'string') throw new Error('Expected a JSON request to the LLM')
    const body = { ...(JSON.parse(init.body) as Record<string, unknown>), ...parameters }
    const sent = Object.entries(body).filter(
      ([name]) => !(name in parameters) || parameters[name] !== null
    )
    return send(input, { ...init, body: JSON.stringify(Object.fromEntries(sent)) })
  }
}
