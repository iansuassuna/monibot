import {
  createUserEvaluationSchema,
  evaluationExportQuerySchema,
  idParamsSchema,
} from '@monibot/types'
import { Hono } from 'hono'
import { toCsv } from '../lib/csv'
import { success } from '../lib/envelope'
import { validate } from '../lib/validate'
import { requireResearcher, requireSession } from '../middlewares/auth.middleware'
import {
  createEvaluation,
  DISCARDED_TURN_EXPORT_COLUMNS,
  EVALUATION_EXPORT_COLUMNS,
  exportDiscardedTurnRows,
  exportEvaluationRows,
  exportInteractionRows,
  exportParticipantRows,
  getQuestionnaire,
  INTERACTION_EXPORT_COLUMNS,
  PARTICIPANT_EXPORT_COLUMNS,
} from '../services/evaluations.service'
import { getSessionRow } from '../services/sessions.service'

export const evaluationsRoutes = new Hono()
  .post('/', requireSession, validate('json', createUserEvaluationSchema), async (c) =>
    c.json(success(await createEvaluation(c.req.valid('json'), c.var.user.id)), 201)
  )
  .get('/questionnaire/:id', requireSession, validate('param', idParamsSchema), async (c) =>
    c.json(success(await getQuestionnaire(c.req.valid('param').id)), 200)
  )
  .get('/export', requireResearcher, validate('query', evaluationExportQuerySchema), async (c) => {
    const { dataset, format, sessionId } = c.req.valid('query')
    // An unknown session is an error, not a session without data.
    if (sessionId) await getSessionRow(sessionId)
    const scope = sessionId ? `${dataset}-${sessionId}` : dataset
    const filename = `monibot-${scope}-${new Date().toISOString().slice(0, 10)}`

    if (dataset === 'interactions') {
      const rows = await exportInteractionRows(sessionId)
      if (format === 'json') return c.json(success(rows), 200)
      return c.body(toCsv(rows, INTERACTION_EXPORT_COLUMNS), 200, {
        'content-type': 'text/csv; charset=utf-8',
        'content-disposition': `attachment; filename="${filename}.csv"`,
      })
    }

    if (dataset === 'discarded-turns') {
      const rows = await exportDiscardedTurnRows(sessionId)
      if (format === 'json') return c.json(success(rows), 200)
      return c.body(toCsv(rows, DISCARDED_TURN_EXPORT_COLUMNS), 200, {
        'content-type': 'text/csv; charset=utf-8',
        'content-disposition': `attachment; filename="${filename}.csv"`,
      })
    }

    if (dataset === 'participants') {
      const rows = await exportParticipantRows(sessionId)
      if (format === 'json') return c.json(success(rows), 200)
      return c.body(toCsv(rows, PARTICIPANT_EXPORT_COLUMNS), 200, {
        'content-type': 'text/csv; charset=utf-8',
        'content-disposition': `attachment; filename="${filename}.csv"`,
      })
    }

    const rows = await exportEvaluationRows(sessionId)
    if (format === 'json') return c.json(success(rows), 200)
    return c.body(toCsv(rows, EVALUATION_EXPORT_COLUMNS), 200, {
      'content-type': 'text/csv; charset=utf-8',
      'content-disposition': `attachment; filename="${filename}.csv"`,
    })
  })
