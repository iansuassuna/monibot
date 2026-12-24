import { createAuthClient } from 'better-auth/client'
import { inferAdditionalFields } from 'better-auth/client/plugins'
import type { Auth } from './index'

/** Request header that carries the invitation code on sign-up (`AUTH_SIGN_UP_CODE`). */
export const SIGN_UP_CODE_HEADER = 'x-sign-up-code'

/** Better Auth error code when sign-up requires an invitation code and the request lacks it. */
export const SIGN_UP_CODE_INVALID = 'SIGN_UP_CODE_INVALID'

/** Browser-safe Better Auth client; points at the API origin that mounts `/api/auth/*`. */
export function createMoniBotAuthClient(baseURL: string) {
  return createAuthClient({
    baseURL,
    basePath: '/api/auth',
    fetchOptions: { credentials: 'include' },
    plugins: [inferAdditionalFields<Auth>()],
  })
}

export type MoniBotAuthClient = ReturnType<typeof createMoniBotAuthClient>
