import type { Metadata } from 'next'
import { AnalyticsDashboard } from '@/components/analytics/analytics-dashboard'

export const metadata: Metadata = { title: 'Métricas' }

export default function AnalyticsPage() {
  return <AnalyticsDashboard />
}
