import type { ReactNode } from 'react'
import { requireResearcherSession } from '@/lib/server-session'
import { DashboardShell } from './dashboard-shell'

export default async function DashboardLayout({ children }: { children: ReactNode }) {
  const session = await requireResearcherSession('/dashboard')
  return <DashboardShell researcherName={session.user.name}>{children}</DashboardShell>
}
