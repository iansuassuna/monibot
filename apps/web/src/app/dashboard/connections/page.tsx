import type { Metadata } from 'next'
import { ConnectionsPanel } from '@/components/connections/connections-panel'

export const metadata: Metadata = { title: 'Conexões' }

export default function ConnectionsPage() {
  return <ConnectionsPanel />
}
