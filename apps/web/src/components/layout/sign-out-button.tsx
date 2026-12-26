'use client'

import { LogOut } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { useSignOut } from '@/hooks/use-sign-out'

export function SignOutButton() {
  const signOut = useSignOut()
  return (
    <Button variant="ghost" size="sm" onClick={signOut}>
      <LogOut aria-hidden />
      Sair
    </Button>
  )
}
