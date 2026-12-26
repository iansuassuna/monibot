'use client'

import type { KnowledgeDocumentStatus } from '@monibot/types'
import { BookOpen, Trash2 } from 'lucide-react'
import { Alert } from '@/components/ui/alert'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from '@/components/ui/alert-dialog'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from '@/components/ui/empty'
import { Skeleton } from '@/components/ui/skeleton'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { useDeleteDocument, useKnowledgeDocuments } from '@/hooks/queries/knowledge'
import { describeError } from '@/lib/errors'
import { CATEGORY_LABELS, DOCUMENT_STATUS_LABELS } from '@/lib/labels'

const STATUS_VARIANT = {
  processing: 'warning',
  indexed: 'success',
  failed: 'destructive',
} as const satisfies Record<KnowledgeDocumentStatus, 'warning' | 'success' | 'destructive'>

export function DocumentsTable() {
  const documents = useKnowledgeDocuments()
  const deleteDocument = useDeleteDocument()

  const totalDocuments = documents.data?.length ?? 0
  const totalChunks = documents.data?.reduce((sum, item) => sum + item.chunkCount, 0) ?? 0

  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between gap-2 pb-2">
        <CardTitle className="text-base">Documentos indexados</CardTitle>
        {documents.data && (
          <span className="font-mono text-muted-foreground text-xs tabular-nums">
            {totalDocuments} {totalDocuments === 1 ? 'material' : 'materiais'} · {totalChunks}{' '}
            chunks
          </span>
        )}
      </CardHeader>
      <CardContent>
        {documents.isPending ? (
          <Skeleton className="h-32 w-full" />
        ) : documents.error ? (
          <Alert variant="destructive">{describeError(documents.error)}</Alert>
        ) : documents.data.length === 0 ? (
          <Empty className="border py-10">
            <EmptyHeader>
              <EmptyMedia variant="icon">
                <BookOpen aria-hidden="true" />
              </EmptyMedia>
              <EmptyTitle>Nenhum material cadastrado</EmptyTitle>
              <EmptyDescription>
                Adicione notas de aula, listas ou códigos de referência acima para habilitar o RAG.
              </EmptyDescription>
            </EmptyHeader>
          </Empty>
        ) : (
          <Table>
            <TableHeader>
              <TableRow className="bg-muted/40">
                <TableHead>Título</TableHead>
                <TableHead>Categoria</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="text-right">Chunks</TableHead>
                <TableHead className="text-right">Ações</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {documents.data.map((document) => (
                <TableRow key={document.id} className="h-10">
                  <TableCell className="font-medium">{document.title}</TableCell>
                  <TableCell className="text-muted-foreground">
                    {CATEGORY_LABELS[document.category]}
                  </TableCell>
                  <TableCell>
                    <Badge variant={STATUS_VARIANT[document.status]} className="rounded-full">
                      {DOCUMENT_STATUS_LABELS[document.status]}
                    </Badge>
                  </TableCell>
                  <TableCell className="text-right font-mono text-xs tabular-nums">
                    {document.chunkCount}
                  </TableCell>
                  <TableCell className="text-right">
                    <AlertDialog>
                      <AlertDialogTrigger asChild>
                        <Button
                          size="icon-sm"
                          variant="ghost"
                          aria-label={`Remover ${document.title}`}
                          disabled={deleteDocument.isPending}
                          className="text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
                        >
                          <Trash2 className="size-3.5" aria-hidden="true" />
                        </Button>
                      </AlertDialogTrigger>
                      <AlertDialogContent>
                        <AlertDialogHeader>
                          <AlertDialogTitle>Remover material da base?</AlertDialogTitle>
                          <AlertDialogDescription>
                            O documento &ldquo;{document.title}&rdquo; e todos os seus{' '}
                            {document.chunkCount} vetores indexados serão excluídos permanentemente.
                          </AlertDialogDescription>
                        </AlertDialogHeader>
                        <AlertDialogFooter>
                          <AlertDialogCancel>Cancelar</AlertDialogCancel>
                          <AlertDialogAction
                            variant="destructive"
                            onClick={() => deleteDocument.mutate(document.id)}
                          >
                            Remover material
                          </AlertDialogAction>
                        </AlertDialogFooter>
                      </AlertDialogContent>
                    </AlertDialog>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
        {deleteDocument.error && (
          <Alert variant="destructive" className="mt-4">
            {describeError(deleteDocument.error)}
          </Alert>
        )}
      </CardContent>
    </Card>
  )
}
