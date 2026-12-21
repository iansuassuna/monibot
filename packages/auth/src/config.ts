import { z } from 'zod'

export const authEnvSchema = z.object({
  BETTER_AUTH_SECRET: z.string().min(32, 'BETTER_AUTH_SECRET must be at least 32 characters'),
  BETTER_AUTH_URL: z.url(),
  WEB_ORIGIN: z.url(),
  /**
   * Request header that holds the client's IP, set by the proxy in front of the API (Railway:
   * `x-real-ip`). Rate limits are per IP only with it; without it, all clients share one limit.
   * Set it only where clients cannot reach the API directly, or they could pick their own IP.
   */
  AUTH_CLIENT_IP_HEADER: z.preprocess(
    (value) => (value === '' ? undefined : value),
    z.string().min(1).optional()
  ),
})

export type AuthEnv = z.infer<typeof authEnvSchema>
