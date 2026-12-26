import { createMoniBotAuthClient } from '@monibot/auth/client'
import { headers } from 'next/headers'
import { redirect } from 'next/navigation'
import { cache } from 'react'

const serverAuthClient = createMoniBotAuthClient(
  process.env.API_INTERNAL_URL ?? 'http://localhost:3001'
)

/**
 * Header the proxy in front of the site sets with the visitor's IP. The browser's calls to the API
 * carry it already; without it here, every visitor's page loads would share one rate limit.
 */
const CLIENT_IP_HEADER = 'x-real-ip'

/**
 * Reads the Better Auth session in a Server Component by forwarding the request cookies to
 * apps/api. The cookie cache is bypassed so a role change takes effect immediately.
 *
 * Memoized per render: Next renders the root `not-found.tsx`, and its header, along with every page.
 */
export const getServerSession = cache(async () => {
  const incoming = await headers()
  const cookie = incoming.get('cookie') ?? ''
  if (!cookie) return null
  const clientIp = incoming.get(CLIENT_IP_HEADER)
  const { data } = await serverAuthClient.getSession({
    query: { disableCookieCache: true },
    fetchOptions: { headers: { cookie, ...(clientIp && { [CLIENT_IP_HEADER]: clientIp }) } },
  })
  return data
})

export async function requireServerSession(returnTo: string) {
  const session = await getServerSession()
  if (!session) redirect(`/sign-in?next=${encodeURIComponent(returnTo)}`)
  return session
}

export async function requireResearcherSession(returnTo: string) {
  const session = await requireServerSession(returnTo)
  if (session.user.role !== 'researcher') redirect('/')
  return session
}
