import { useQueryClient } from '@tanstack/react-query'
import { useRouter } from 'next/navigation'
import { toast } from 'sonner'
import { authClient } from '@/lib/auth-client'

const ERROR_TOAST_ID = 'sign-out-error'

/** Ends the session and goes to `/sign-in`. On failure, stays on the page and says so. */
export function useSignOut() {
  const router = useRouter()
  const queryClient = useQueryClient()
  return async () => {
    // An error response comes back as `error`, but a network failure rejects.
    const signedOut = await authClient.signOut().then(
      ({ error }) => !error,
      () => false
    )
    if (!signedOut) {
      toast.error('Não foi possível sair. Sua conta continua aberta. Tente novamente.', {
        id: ERROR_TOAST_ID,
      })
      return
    }
    toast.dismiss(ERROR_TOAST_ID)
    // The cache outlives the navigation, and the next person may sign in on this same tab.
    queryClient.clear()
    router.replace('/sign-in')
    router.refresh()
  }
}
