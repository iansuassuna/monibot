'use client'

import { zodResolver } from '@hookform/resolvers/zod'
import { createKnowledgeDocumentSchema, DEFAULT_COURSE, KNOWLEDGE_CATEGORIES } from '@monibot/types'
import { ChevronDown } from 'lucide-react'
import { useRef, useState } from 'react'
import { Controller, useForm } from 'react-hook-form'
import type { z } from 'zod'
import { CollapsibleReveal } from '@/components/domain/collapsible-reveal'
import { Alert } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Collapsible, CollapsibleTrigger } from '@/components/ui/collapsible'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { Spinner } from '@/components/ui/spinner'
import { Textarea } from '@/components/ui/textarea'
import { useCreateDocument } from '@/hooks/queries/knowledge'
import { describeError } from '@/lib/errors'
import { CATEGORY_LABELS } from '@/lib/labels'
import { readTextFile, TEXT_FILE_EXTENSIONS, type TextFileProblem } from '@/lib/read-text-file'
import { FileDropArea, type LoadedFile } from './file-drop-area'

type FormInput = z.input<typeof createKnowledgeDocumentSchema>
type FormOutput = z.output<typeof createKnowledgeDocumentSchema>

const FILE_PROBLEMS: Record<TextFileProblem, string> = {
  format: `não é de um formato aceito. Use ${TEXT_FILE_EXTENSIONS.join(', ')}.`,
  empty: 'está vazio.',
  encoding: 'não está em UTF-8. Salve o arquivo em UTF-8 e tente de novo.',
  unreadable: 'não pôde ser lido. Tente de novo.',
}

export function DocumentForm() {
  const createDocument = useCreateDocument()
  const [pasteOpen, setPasteOpen] = useState(false)
  const [loadedFile, setLoadedFile] = useState<LoadedFile | null>(null)
  const [reading, setReading] = useState(false)
  const [fileError, setFileError] = useState<string | null>(null)
  const titleFromFile = useRef('')
  const lastRead = useRef(0)
  const form = useForm<FormInput, unknown, FormOutput>({
    resolver: zodResolver(createKnowledgeDocumentSchema),
    defaultValues: { title: '', category: 'lecture_slides', course: DEFAULT_COURSE, rawText: '' },
  })
  const { errors, isSubmitted } = form.formState

  async function loadFiles(files: File[]) {
    const [file] = files
    if (!file) return
    if (files.length > 1) {
      setFileError('Escolha um arquivo por vez.')
      return
    }
    const read = ++lastRead.current
    setReading(true)
    const result = await readTextFile(file)
    if (read !== lastRead.current) return
    setReading(false)
    if (!result.ok) {
      const kept = form.getValues('rawText') === '' ? '' : ' O conteúdo anterior foi mantido.'
      setFileError(`“${file.name}” ${FILE_PROBLEMS[result.reason]}${kept}`)
      return
    }

    setFileError(null)
    setLoadedFile({ name: file.name, reading: read, edited: false })
    form.setValue('rawText', result.text, { shouldValidate: true })
    const title = form.getValues('title')
    if (title.trim() === '' || title === titleFromFile.current) {
      form.setValue('title', result.title, { shouldValidate: isSubmitted })
      titleFromFile.current = result.title
    }
  }

  function clear() {
    form.reset()
    setLoadedFile(null)
    setFileError(null)
    titleFromFile.current = ''
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="font-semibold">
          <h2>Adicionar material</h2>
        </CardTitle>
        <CardDescription className="text-[13px]">
          Texto, markdown ou código. Blocos de código entre ``` nunca são divididos na indexação.
        </CardDescription>
      </CardHeader>
      <CardContent className="@container">
        <form
          noValidate
          onSubmit={form.handleSubmit((values) =>
            createDocument.mutate(values, { onSuccess: clear })
          )}
        >
          <fieldset
            disabled={createDocument.isPending}
            className="grid min-w-0 gap-4 @xl:grid-cols-2"
          >
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="doc-title">Título</Label>
              <Input
                id="doc-title"
                placeholder="Ex.: Aula 05 — Funções e Escopo"
                aria-invalid={Boolean(errors.title)}
                aria-describedby={errors.title && 'doc-title-error'}
                {...form.register('title')}
              />
              {errors.title && (
                <p id="doc-title-error" role="alert" className="text-destructive text-xs">
                  {errors.title.type === 'too_big'
                    ? 'Use no máximo 300 caracteres.'
                    : 'Informe um título.'}
                </p>
              )}
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="doc-category">Categoria</Label>
              <Controller
                control={form.control}
                name="category"
                render={({ field: { ref, value, onChange, onBlur, name, disabled } }) => (
                  <Select value={value} onValueChange={onChange} name={name} disabled={disabled}>
                    <SelectTrigger
                      ref={ref}
                      id="doc-category"
                      onBlur={onBlur}
                      className="w-full rounded-md px-3 shadow-xs data-[size=default]:h-9 dark:bg-transparent"
                    >
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent position="popper">
                      <SelectGroup>
                        {KNOWLEDGE_CATEGORIES.map((category) => (
                          <SelectItem key={category} value={category} className="pl-[9px]">
                            {CATEGORY_LABELS[category]}
                          </SelectItem>
                        ))}
                      </SelectGroup>
                    </SelectContent>
                  </Select>
                )}
              />
            </div>

            <div className="flex min-w-0 flex-col gap-2 @xl:col-span-2">
              <FileDropArea
                file={loadedFile}
                disabled={createDocument.isPending}
                onFiles={loadFiles}
              />
              {fileError && (
                <p role="alert" className="break-words text-destructive text-xs">
                  {fileError}
                </p>
              )}
              <Collapsible open={pasteOpen} onOpenChange={setPasteOpen}>
                <CollapsibleTrigger asChild>
                  <Button type="button" variant="ghost" size="sm" className="group -ml-2 px-2">
                    <ChevronDown
                      className="collapsible-trigger-chevron group-data-[state=closed]:-rotate-90"
                      aria-hidden="true"
                    />
                    Colar texto
                  </Button>
                </CollapsibleTrigger>
                <CollapsibleReveal className="pt-1">
                  <Textarea
                    rows={9}
                    aria-label="Conteúdo do material"
                    className="font-mono text-xs"
                    aria-invalid={Boolean(errors.rawText)}
                    aria-describedby={errors.rawText && 'doc-text-error'}
                    {...form.register('rawText', {
                      onChange: (event: { target: { value: string } }) => {
                        const empty = event.target.value === ''
                        setLoadedFile((file) => (file && !empty ? { ...file, edited: true } : null))
                      },
                    })}
                  />
                </CollapsibleReveal>
              </Collapsible>
              {errors.rawText && (
                <p id="doc-text-error" role="alert" className="text-destructive text-xs">
                  O conteúdo não pode ficar vazio. Escolha um arquivo ou cole o texto.
                </p>
              )}
            </div>

            {createDocument.error && (
              <Alert variant="destructive" className="@xl:col-span-2">
                {describeError(createDocument.error)}
              </Alert>
            )}
            <div className="flex justify-end @xl:col-span-2">
              <Button type="submit" disabled={reading}>
                {createDocument.isPending && <Spinner aria-hidden="true" />}
                {createDocument.isPending ? 'Indexando (gerando embeddings)…' : 'Indexar material'}
              </Button>
            </div>
          </fieldset>
        </form>
      </CardContent>
    </Card>
  )
}
