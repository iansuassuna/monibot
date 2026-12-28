import { createLogger } from '@monibot/logger'
import { createMiddleware } from 'hono/factory'

const logger = createLogger('Http')

/** Called several times a second while someone speaks. */
const FREQUENT_PATH = /\/(agent|student)-speech$/

export const requestLogger = createMiddleware(async (c, next) => {
  const start = performance.now()
  await next()
  const level = FREQUENT_PATH.test(c.req.path) && c.res.ok ? 'debug' : 'info'
  logger[level]('request', {
    method: c.req.method,
    path: c.req.path,
    status: c.res.status,
    durationMs: Math.round(performance.now() - start),
  })
})
