import { createHash, timingSafeEqual } from 'node:crypto'
import { accounts, authSessions, type Database, getDb, users, verifications } from '@monibot/db'
import { createLogger } from '@monibot/logger'
import { USER_ROLES } from '@monibot/types'
import { betterAuth } from 'better-auth'
import { drizzleAdapter } from 'better-auth/adapters/drizzle'
import { APIError, createAuthMiddleware } from 'better-auth/api'
import { SIGN_UP_CODE_HEADER, SIGN_UP_CODE_INVALID } from './client'
import { type AuthEnv, authEnvSchema } from './config'

const logger = createLogger('Auth')

export interface CreateAuthOptions {
  db: Database
  secret: string
  baseURL: string
  trustedOrigins: string[]
  /** See `AUTH_CLIENT_IP_HEADER` in `authEnvSchema`. */
  clientIpHeader?: string
  /** See `AUTH_SIGN_UP_CODE` in `authEnvSchema`. */
  signUpCode?: string
}

const digest = (value: string) => createHash('sha256').update(value).digest()

/** Compares digests so the time taken reveals neither the code nor its length. */
function isSignUpCode(received: string | null | undefined, expected: string): boolean {
  return received != null && timingSafeEqual(digest(received), digest(expected))
}

/**
 * Builds the Better Auth instance shared by `apps/api` (mounted at `/api/auth/*`) and
 * `apps/web` server code. Both must use the same secret and database so sessions are valid
 * across the two processes.
 */
export function createAuth({
  db,
  secret,
  baseURL,
  trustedOrigins,
  clientIpHeader,
  signUpCode,
}: CreateAuthOptions) {
  return betterAuth({
    secret,
    baseURL,
    basePath: '/api/auth',
    trustedOrigins,
    database: drizzleAdapter(db, {
      provider: 'pg',
      schema: {
        user: users,
        session: authSessions,
        account: accounts,
        verification: verifications,
      },
    }),
    emailAndPassword: {
      enabled: true,
      minPasswordLength: 8,
    },
    hooks: {
      before: createAuthMiddleware(async (ctx) => {
        if (!signUpCode || ctx.path !== '/sign-up/email') return
        if (!isSignUpCode(ctx.headers?.get(SIGN_UP_CODE_HEADER), signUpCode)) {
          throw new APIError('FORBIDDEN', {
            code: SIGN_UP_CODE_INVALID,
            message: 'Sign-up requires a valid invitation code',
          })
        }
      }),
    },
    user: {
      additionalFields: {
        role: {
          type: [...USER_ROLES],
          required: false,
          defaultValue: 'student',
          // Researchers are promoted out-of-band; sign-up must not self-assign the role.
          input: false,
        },
      },
    },
    session: {
      expiresIn: 60 * 60 * 24 * 7,
      updateAge: 60 * 60 * 24,
      cookieCache: { enabled: true, maxAge: 5 * 60 },
    },
    advanced: {
      database: { generateId: () => crypto.randomUUID() },
      ...(clientIpHeader && { ipAddress: { ipAddressHeaders: [clientIpHeader] } }),
    },
    logger: {
      log: (level, message, ...args) => {
        const context = args.length > 0 ? { args } : undefined
        if (level === 'error') logger.error(message, context)
        else if (level === 'warn') logger.warn(message, context)
        else if (level === 'info') logger.info(message, context)
        else logger.debug(message, context)
      },
    },
  })
}

export type Auth = ReturnType<typeof createAuth>
export type AuthSession = Auth['$Infer']['Session']
export type AuthUser = AuthSession['user']

let defaultAuth: Auth | undefined

/**
 * Process-wide auth instance configured from `BETTER_AUTH_*`, `WEB_ORIGIN`, `AUTH_CLIENT_IP_HEADER`,
 * `AUTH_SIGN_UP_CODE` and `DATABASE_URL`.
 */
export function getAuth(): Auth {
  if (!defaultAuth) {
    const env: AuthEnv = authEnvSchema.parse(process.env)
    defaultAuth = createAuth({
      db: getDb(),
      secret: env.BETTER_AUTH_SECRET,
      baseURL: env.BETTER_AUTH_URL,
      trustedOrigins: [env.WEB_ORIGIN],
      clientIpHeader: env.AUTH_CLIENT_IP_HEADER,
      signUpCode: env.AUTH_SIGN_UP_CODE,
    })
  }
  return defaultAuth
}

export { type AuthEnv, authEnvSchema } from './config'
