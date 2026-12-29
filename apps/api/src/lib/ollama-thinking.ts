import type { ModelDetails, ReasoningEffort } from '@monibot/types'
import { z } from 'zod'
import { lenient } from './service-answer'

const levelSchema = z.union([z.boolean(), z.string()])
const shownSchema = z.object({
  thinking: lenient(
    z.object({ values: z.array(levelSchema).min(1), default: lenient(levelSchema) })
  ),
})

const NAMED_LEVELS = ['low', 'medium', 'high'] as const satisfies ReasoningEffort[]

/**
 * What `/api/show` says of how a model reasons, or `undefined` when it says nothing, as for older
 * models. One that is only turned on and off takes any effort as "on", so a single one is offered.
 */
export function readThinking(
  body: unknown
): Pick<ModelDetails, 'reasoning' | 'reasoningEfforts'> | undefined {
  const { thinking } = shownSchema.parse(body)
  if (!thinking) return undefined
  const { values, default: byItself } = thinking
  const canBeOff = values.includes(false)
  const named = NAMED_LEVELS.filter((level) => values.includes(level))
  const levels: ReasoningEffort[] = values.includes(true) && named.length === 0 ? ['medium'] : named
  if (!values.some(Boolean)) return { reasoning: 'never', reasoningEfforts: [] }
  const whenItCanBeOff = byItself === false ? 'when_asked' : 'by_default'
  return {
    reasoning: canBeOff ? whenItCanBeOff : 'always',
    reasoningEfforts: canBeOff ? ['none', ...levels] : levels,
  }
}
