'use client'

import { zodResolver } from '@hookform/resolvers/zod'
import { createTutoringSessionSchema } from '@monibot/types'
import { ChevronDown, ChevronUp, Plus } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Controller, useForm } from 'react-hook-form'
import type { z } from 'zod'
import { ConditionBadge } from '@/components/domain/condition-badge'
import { Alert } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible'
import { Input } from '@/components/ui/input'
import { Kbd } from '@/components/ui/kbd'
import { Label } from '@/components/ui/label'
import { Spinner } from '@/components/ui/spinner'
import { Switch } from '@/components/ui/switch'
import { useCreateSession } from '@/hooks/queries/sessions'
import { describeError } from '@/lib/errors'

type FormInput = z.input<typeof createTutoringSessionSchema>
type FormOutput = z.output<typeof createTutoringSessionSchema>

export function CreateSessionForm() {
  const [open, setOpen] = useState(false)
  const createSession = useCreateSession()
  const form = useForm<FormInput, unknown, FormOutput>({
    resolver: zodResolver(createTutoringSessionSchema),
    defaultValues: {
      title: '',
      ragEnabled: true,
      avatarEnabled: true,
      llmModel: undefined,
    },
  })
  const { errors } = form.formState
  const ragEnabled = form.watch('ragEnabled') ?? true
  const avatarEnabled = form.watch('avatarEnabled') ?? true

  // Keyboard shortcut `N` toggles the new-session composer when no form control has focus.
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.metaKey || event.ctrlKey || event.altKey) return
      if (event.key.toLowerCase() !== 'n') return
      const target = event.target as HTMLElement | null
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return
      }
      event.preventDefault()
      setOpen((prev) => !prev)
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [])

  return (
    <Collapsible open={open} onOpenChange={setOpen}>
      <Card>
        <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-3">
          <div className="flex flex-col gap-1">
            <CardTitle className="text-base">Nova sessão experimental</CardTitle>
            <CardDescription>
              O MoniBot cria uma chamada criptografada. As condições experimentais ficam fixas
              durante toda a sessão.
            </CardDescription>
          </div>
          <CollapsibleTrigger asChild>
            <Button type="button" size="sm" variant={open ? 'outline' : 'default'}>
              {open ? (
                <>
                  <ChevronUp aria-hidden="true" />
                  Recolher
                </>
              ) : (
                <>
                  <Plus aria-hidden="true" />
                  Nova sessão
                  <Kbd className="ml-1 bg-primary-foreground/15 text-primary-foreground">N</Kbd>
                  <ChevronDown aria-hidden="true" className="sr-only" />
                </>
              )}
            </Button>
          </CollapsibleTrigger>
        </CardHeader>

        <CollapsibleContent>
          <CardContent className="border-border border-t pt-4">
            <form
              className="grid gap-4 md:grid-cols-2"
              onSubmit={form.handleSubmit(async (values) => {
                await createSession.mutateAsync(values)
                form.reset()
                setOpen(false)
              })}
            >
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="title">Título da sessão</Label>
                <Input
                  id="title"
                  placeholder="Monitoria — Laços de repetição"
                  aria-invalid={Boolean(errors.title)}
                  {...form.register('title')}
                />
                {errors.title && <p className="text-destructive text-xs">Informe um título.</p>}
              </div>

              <div className="flex flex-col gap-1.5">
                <Label htmlFor="llmModel">Modelo LLM</Label>
                <Input
                  id="llmModel"
                  className="font-mono text-xs"
                  placeholder="Padrão do servidor"
                  {...form.register('llmModel', {
                    setValueAs: (value: unknown) =>
                      typeof value === 'string' && value.trim() !== '' ? value.trim() : undefined,
                  })}
                />
              </div>

              <div className="flex items-center justify-between gap-4 rounded-lg border border-border bg-muted/25 p-3">
                <div>
                  <Label htmlFor="ragEnabled">RAG ativado</Label>
                  <p className="text-muted-foreground text-xs">
                    LLM + material da disciplina vs. LLM isolado
                  </p>
                </div>
                <Controller
                  control={form.control}
                  name="ragEnabled"
                  render={({ field }) => (
                    <Switch
                      id="ragEnabled"
                      checked={field.value ?? true}
                      onCheckedChange={field.onChange}
                    />
                  )}
                />
              </div>

              <div className="flex items-center justify-between gap-4 rounded-lg border border-border bg-muted/25 p-3">
                <div>
                  <Label htmlFor="avatarEnabled">Avatar ativado</Label>
                  <p className="text-muted-foreground text-xs">Presença visual vs. apenas áudio</p>
                </div>
                <Controller
                  control={form.control}
                  name="avatarEnabled"
                  render={({ field }) => (
                    <Switch
                      id="avatarEnabled"
                      checked={field.value ?? true}
                      onCheckedChange={field.onChange}
                    />
                  )}
                />
              </div>

              {createSession.error && (
                <Alert variant="destructive" className="md:col-span-2">
                  {describeError(createSession.error)}
                </Alert>
              )}

              <div className="flex flex-wrap items-center justify-between gap-3 md:col-span-2">
                <div className="flex items-center gap-2 text-muted-foreground text-xs">
                  <span>Célula 2×2 selecionada:</span>
                  <ConditionBadge ragEnabled={ragEnabled} avatarEnabled={avatarEnabled} />
                </div>
                <Button type="submit" disabled={createSession.isPending}>
                  {createSession.isPending && <Spinner aria-hidden="true" />}
                  {createSession.isPending ? 'Criando…' : 'Criar sessão'}
                </Button>
              </div>
            </form>
          </CardContent>
        </CollapsibleContent>
      </Card>
    </Collapsible>
  )
}
