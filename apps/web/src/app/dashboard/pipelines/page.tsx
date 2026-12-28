import type { Metadata } from 'next'
import { PipelinesPanel } from '@/components/pipelines/pipelines-panel'

export const metadata: Metadata = { title: 'Pipelines' }

export default function PipelinesPage() {
  return <PipelinesPanel />
}
