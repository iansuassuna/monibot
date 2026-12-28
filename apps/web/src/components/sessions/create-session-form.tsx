'use client'

import { zodResolver } from '@hookform/resolvers/zod'
import { createTutoringSessionSchema } from '@monibot/types'
import { ChevronUp, Plus } from 'lucide-react'
import { type ReactNode, useEffect, useRef, useState } from 'react'
import { Controller, useForm } from 'react-hook-form'
import { toast } from 'sonner'
import type { z } from 'zod'
import { CollapsibleReveal } from '@/components/domain/collapsible-reveal'
import { ConditionBadge } from '@/components/domain/condition-badge'
import { Alert } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Collapsible, CollapsibleTrigger } from '@/components/ui/collapsible'
import { Input } from '@/components/ui/input'
import { Kbd } from '@/components/ui/kbd'
import { Label } from '@/components/ui/label'
import { Spinner } from '@/components/ui/spinner'
import { Switch } from '@/components/ui/switch'
import { useCreateSession } from '@/hooks/queries/sessions'
import { usePageShortcut } from '@/hooks/use-page-shortcut'
import { describeError } from '@/lib/errors'

type FormInput = z.input<typeof createTutoringSessionSchema>
type FormOutput = z.output<typeof createTutoringSessionSchema>

const CONDITION_SWITCHES = [
  { name: 'ragEnabled', label: 'RAG' },
  { name: 'avatarEnabled', label: 'Avatar' },
] as const

interface CreateSessionFormProps {
  /** Page title, on the same line as the button that opens the form. */
  children: ReactNode
}

export function CreateSessionForm({ children }: CreateSessionFormProps) {
  const [open, setOpen] = useState(false)
  const triggerRef = useRef<HTMLButtonElement>(null)
  const formRef = useRef<HTMLFormElement>(null)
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
  const { setFocus } = form
  const { errors } = form.formState
  const ragEnabled = form.watch('ragEnabled') ?? true
  const avatarEnabled = form.watch('avatarEnabled') ?? true

  usePageShortcut('n', () => setOpen((prev) => !prev))

  useEffect(() => {
    if (open) setFocus('title')
  }, [open, setFocus])

  const close = () => {
    setOpen(false)
    triggerRef.current?.focus()
  }

  const submit = form.handleSubmit((values) =>
    createSession.mutate(values, {
      onSuccess: () => {
        form.reset()
        toast.success('Sessão criada.')
        // The researcher may have moved on while the call room was being created.
        const { activeElement, body } = document
        if (activeElement === body || formRef.current?.contains(activeElement)) close()
        else setOpen(false)
      },
    })
  )

  return (
    <Collapsible open={open} onOpenChange={setOpen}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-col gap-1">{children}</div>
        <CollapsibleTrigger asChild>
          <Button ref={triggerRef} type="button" size="sm">
            <Plus aria-hidden="true" />
            Nova sessão
            <Kbd className="bg-primary-foreground/15 text-primary-foreground">N</Kbd>
          </Button>
        </CollapsibleTrigger>
      </div>

      <CollapsibleReveal className="pt-4">
        <Card>
          <CardContent>
            <form ref={formRef} className="flex flex-col gap-3" onSubmit={submit}>
              <div className="flex flex-wrap items-end gap-x-3 gap-y-3 sm:gap-x-4">
                <div className="flex min-w-60 flex-1 flex-col gap-1.5">
                  <Label htmlFor="title" className="text-muted-foreground text-xs">
                    Título da sessão
                  </Label>
                  <Input
                    id="title"
                    className="h-8"
                    placeholder="Monitoria — Laços de repetição"
                    aria-invalid={Boolean(errors.title)}
                    aria-describedby={errors.title ? 'title-error' : undefined}
                    {...form.register('title')}
                  />
                </div>

                <div className="flex w-full flex-col gap-1.5 sm:w-44">
                  <Label htmlFor="llmModel" className="text-muted-foreground text-xs">
                    Modelo LLM
                  </Label>
                  <Input
                    id="llmModel"
                    className="h-8 font-mono text-xs"
                    placeholder="Padrão do servidor"
                    {...form.register('llmModel', {
                      setValueAs: (value: unknown) =>
                        typeof value === 'string' && value.trim() !== '' ? value.trim() : undefined,
                    })}
                  />
                </div>

                {CONDITION_SWITCHES.map(({ name, label }) => (
                  <div key={name} className="flex h-8 items-center gap-2">
                    <Controller
                      control={form.control}
                      name={name}
                      render={({ field }) => (
                        <Switch
                          id={name}
                          checked={field.value ?? true}
                          onCheckedChange={field.onChange}
                        />
                      )}
                    />
                    <Label htmlFor={name}>{label}</Label>
                  </div>
                ))}

                <div className="flex flex-col gap-1.5">
                  <span className="font-medium text-muted-foreground text-xs">Célula 2×2</span>
                  {/* The longest label holds the width: a switch must not move under the pointer. */}
                  <div className="condition-preview grid *:col-start-1 *:row-start-1">
                    <ConditionBadge
                      ragEnabled={false}
                      avatarEnabled={false}
                      className="invisible h-8 rounded-lg"
                    />
                    <ConditionBadge
                      ragEnabled={ragEnabled}
                      avatarEnabled={avatarEnabled}
                      className="h-8 w-full justify-start rounded-lg"
                    />
                  </div>
                </div>

                <div className="ml-auto flex items-center gap-2">
                  <Button type="submit" size="sm" disabled={createSession.isPending}>
                    {createSession.isPending && <Spinner aria-hidden="true" />}
                    {createSession.isPending ? 'Criando…' : 'Criar sessão'}
                  </Button>
                  <Button
                    type="button"
                    size="icon"
                    variant="outline"
                    className="size-8"
                    aria-label="Recolher formulário"
                    onClick={close}
                  >
                    <ChevronUp aria-hidden="true" className="collapsible-reveal-chevron" />
                  </Button>
                </div>
              </div>

              {errors.title && (
                <p id="title-error" role="alert" className="text-destructive text-xs">
                  Informe um título.
                </p>
              )}
              <p className="text-muted-foreground text-xs">
                O MoniBot cria uma chamada criptografada. A condição (RAG × Avatar) não pode ser
                alterada depois.
              </p>
              {createSession.error && (
                <Alert variant="destructive">{describeError(createSession.error)}</Alert>
              )}
            </form>
          </CardContent>
        </Card>
      </CollapsibleReveal>
    </Collapsible>
  )
}
