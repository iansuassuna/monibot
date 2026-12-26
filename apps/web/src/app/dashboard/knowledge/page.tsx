import type { Metadata } from 'next'
import { DocumentForm } from '@/components/knowledge/document-form'
import { DocumentsTable } from '@/components/knowledge/documents-table'
import { RagPlayground } from '@/components/knowledge/rag-playground'

export const metadata: Metadata = { title: 'Base de conhecimento' }

export default function KnowledgePage() {
  return (
    <>
      <div>
        <h1 className="font-semibold text-2xl">Base de conhecimento</h1>
        <p className="text-muted-foreground text-sm">
          Material de Fundamentos de Programação e comparação das respostas com e sem RAG.
        </p>
      </div>
      <div className="@container">
        <div className="grid gap-6 @5xl:grid-cols-[2fr_3fr]">
          <DocumentForm />
          <DocumentsTable />
        </div>
      </div>
      <RagPlayground />
    </>
  )
}
