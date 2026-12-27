import { AnimateUIProvider } from '@animate-ui/react/provider'
import type { ReactNode } from 'react'
import { TooltipProvider } from '@/components/ui/tooltip'
import { requireResearcherSession } from '@/lib/server-session'
import { DashboardShell } from './dashboard-shell'

export default async function DashboardLayout({ children }: { children: ReactNode }) {
  const session = await requireResearcherSession('/dashboard')
  return (
    <AnimateUIProvider tempo={0.8}>
      <TooltipProvider>
        <DashboardShell researcherName={session.user.name}>{children}</DashboardShell>
      </TooltipProvider>
    </AnimateUIProvider>
  )
}
