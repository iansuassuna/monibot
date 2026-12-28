import type { Metadata } from 'next'
import { notFound } from 'next/navigation'

export const metadata: Metadata = { title: 'Pipelines' }

/**
 * Not found in a production build. The condition is written here, not imported, so that the
 * bundler can drop the prototype from that build.
 */
const loadPrototype =
  process.env.NODE_ENV === 'development'
    ? () => import('@/components/pipelines/prototype/pipelines-prototype')
    : undefined

export default async function PipelinesPage() {
  if (!loadPrototype) notFound()
  const { PipelinesPrototype } = await loadPrototype()
  return <PipelinesPrototype />
}
