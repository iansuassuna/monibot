'use client'

import {
  type Connection,
  createConnectionSchema,
  MANAGED_ADAPTER_IDS,
  type ManagedAdapterId,
} from '@monibot/types'
import { XIcon } from 'lucide-react'
import { type FormEvent, type ReactNode, useId, useRef, useState } from 'react'
import { toast } from 'sonner'
import { Alert } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { Switch } from '@/components/ui/switch'
import {
  type ConnectionChange,
  useSaveConnection,
  useTestConnection,
} from '@/hooks/queries/connections'
import { endpointRefusal, PROTOCOLS } from '@/lib/connections'
import { describeError } from '@/lib/errors'
import { ApiError } from '@/lib/rpc'
import { cn } from '@/lib/utils'

export type ConnectionTask =
  | { kind: 'create' }
  | { kind: 'address' | 'credential' | 'rename'; connection: Connection }

type FieldName = 'name' | 'endpoint' | 'credential'

const TEXTS = {
  create: { title: 'Nova conexão', save: 'Salvar e testar', saved: 'Conexão criada.' },
  address: { title: 'Mudar endereço', save: 'Salvar e testar', saved: 'Endereço mudado.' },
  credential: { title: 'Trocar credencial', save: 'Salvar e testar', saved: 'Credencial trocada.' },
  rename: { title: 'Renomear conexão', save: 'Salvar', saved: 'Conexão renomeada.' },
} as const

const FIELDS: Record<ConnectionTask['kind'], readonly FieldName[]> = {
  create: ['name', 'endpoint', 'credential'],
  address: ['endpoint', 'credential'],
  credential: ['credential'],
  rename: ['name'],
}

const { name: nameSchema, endpoint: endpointSchema, credential } = createConnectionSchema.shape
const credentialSchema = credential.unwrap()

interface ConnectionDialogProps {
  task: ConnectionTask | undefined
  onClose: () => void
}

export function ConnectionDialog({ task, onClose }: ConnectionDialogProps) {
  const [saving, setSaving] = useState(false)
  const contentRef = useRef<HTMLDivElement>(null)
  return (
    <Dialog open={task !== undefined} onOpenChange={(open) => !open && !saving && onClose()}>
      <DialogContent
        ref={contentRef}
        showCloseButton={false}
        onOpenAutoFocus={(event) => {
          event.preventDefault()
          contentRef.current?.querySelector('input')?.focus()
        }}
        className="flex max-h-[calc(100dvh-1.5rem)] max-w-[calc(100%-1.5rem)] flex-col gap-0 p-0 shadow-xl sm:max-w-lg"
      >
        {/* Unmounted with the dialog, and with it what was typed as a credential. */}
        {task && <ConnectionForm task={task} onSavingChange={setSaving} onClose={onClose} />}
      </DialogContent>
    </Dialog>
  )
}

interface ConnectionFormProps {
  task: ConnectionTask
  onSavingChange: (saving: boolean) => void
  onClose: () => void
}

function ConnectionForm({ task, onSavingChange, onClose }: ConnectionFormProps) {
  const id = useId()
  const current = task.kind === 'create' ? undefined : task.connection
  const [adapterId, setAdapterId] = useState<ManagedAdapterId>(
    () => MANAGED_ADAPTER_IDS.find((known) => known === current?.adapterId) ?? 'openai-compatible'
  )
  const [values, setValues] = useState({
    name: current?.name ?? '',
    endpoint: current?.endpoint ?? '',
    credential: '',
  })
  const [needsCredential, setNeedsCredential] = useState(
    current ? current.credential !== 'not_needed' : true
  )
  const [submitted, setSubmitted] = useState(false)
  const formRef = useRef<HTMLFormElement>(null)
  const save = useSaveConnection()
  const test = useTestConnection()

  const { title, save: saveLabel, saved } = TEXTS[task.kind]
  const protocol = PROTOCOLS[adapterId]
  const fields = FIELDS[task.kind].filter(
    (field) => field !== 'credential' || task.kind === 'credential' || needsCredential
  )
  const has = (field: FieldName) => fields.includes(field)
  const refusal = endpointRefusal(save.error)

  const problems: Partial<Record<FieldName, string>> = {
    name: nameSchema.safeParse(values.name).success ? undefined : 'Informe um nome.',
    endpoint: endpointSchema.safeParse(values.endpoint).success
      ? undefined
      : 'Informe o endereço do serviço.',
    credential: credentialSchema.safeParse(values.credential).success
      ? undefined
      : values.credential.trim() === ''
        ? 'Informe a credencial.'
        : 'A credencial não pode ter espaços nem acentos.',
  }

  const change = (): ConnectionChange => {
    const destination = {
      endpoint: values.endpoint,
      needsCredential,
      ...(needsCredential && { credential: values.credential }),
    }
    switch (task.kind) {
      case 'create':
        return { kind: 'create', input: { name: values.name, adapterId, ...destination } }
      case 'address':
        return {
          kind: 'address',
          id: task.connection.id,
          input: { basedOn: task.connection.revisionId, ...destination },
        }
      case 'credential':
        return {
          kind: 'credential',
          id: task.connection.id,
          input: { revisionId: task.connection.revisionId, credential: values.credential },
        }
      case 'rename':
        return { kind: 'update', id: task.connection.id, input: { name: values.name } }
    }
  }

  const focusField = (field: FieldName) =>
    formRef.current?.querySelector<HTMLInputElement>(`[name="${field}"]`)?.focus()

  const submit = (event: FormEvent) => {
    event.preventDefault()
    if (save.isPending) return
    setSubmitted(true)
    const invalid = fields.find((field) => problems[field])
    if (invalid) return focusField(invalid)
    onSavingChange(true)
    save.mutate(change(), {
      onSuccess: ({ id: savedId }) => {
        toast.success(saved)
        onClose()
        if (task.kind !== 'rename') test.mutate(savedId)
      },
      onError: (error) => endpointRefusal(error) && focusField('endpoint'),
      onSettled: () => onSavingChange(false),
    })
  }

  const textField = (
    field: FieldName,
    label: string,
    hint: ReactNode,
    props: React.ComponentProps<typeof Input>
  ) => {
    const problem =
      (submitted ? problems[field] : undefined) ?? (field === 'endpoint' ? refusal : undefined)
    return (
      <div className="flex flex-col gap-2">
        <Label htmlFor={`${id}-${field}`} className="text-[13px]">
          {label}
        </Label>
        <Input
          id={`${id}-${field}`}
          name={field}
          value={values[field]}
          disabled={save.isPending}
          autoComplete="off"
          spellCheck={false}
          aria-invalid={Boolean(problem)}
          aria-describedby={`${id}-${field}-hint`}
          onChange={(event) => {
            setValues({ ...values, [field]: event.target.value })
            if (save.error) save.reset()
          }}
          {...props}
        />
        <p
          id={`${id}-${field}-hint`}
          className={cn('text-xs', problem ? 'text-destructive' : 'text-muted-foreground')}
        >
          {problem ?? hint}
        </p>
      </div>
    )
  }

  return (
    <form
      ref={formRef}
      noValidate
      onSubmit={submit}
      autoComplete="off"
      className="flex min-h-0 flex-col"
    >
      <header className="flex items-center justify-between gap-3 px-4 pt-4 pb-1 sm:px-6 sm:pt-5">
        <DialogTitle className="font-semibold text-lg leading-6 tracking-tight">
          {title}
        </DialogTitle>
        <DialogClose asChild>
          <Button type="button" variant="ghost" size="icon-sm" disabled={save.isPending}>
            <XIcon aria-hidden="true" />
            <span className="sr-only">Fechar</span>
          </Button>
        </DialogClose>
      </header>

      <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto overscroll-contain px-4 pt-1 pb-4 [scrollbar-width:thin] sm:px-6">
        <DialogDescription className="wrap-anywhere text-[13px]">
          {task.kind === 'create' && 'Um serviço de voz ou de LLM que as pipelines poderão usar.'}
          {task.kind === 'address' &&
            `As pipelines salvas com “${current?.name}” continuam no endereço antigo até serem editadas.`}
          {task.kind === 'credential' &&
            `Para ${current?.endpoint}. A anterior é apagada, e as pipelines não mudam.`}
          {task.kind === 'rename' && 'O nome não muda nada nas pipelines nem nas sessões.'}
        </DialogDescription>

        {save.error && !refusal && (
          <Alert variant="destructive">
            {save.error instanceof ApiError && save.error.code === 'CONFLICT'
              ? 'Outra pessoa mudou esta conexão. Feche e abra de novo para ver como ela está.'
              : describeError(save.error)}
          </Alert>
        )}

        {has('name') &&
          textField('name', 'Nome', 'Como ela aparece nas pipelines.', {
            maxLength: 80,
            placeholder: 'Ex. Servidor de voz do laboratório',
          })}

        {task.kind === 'create' && (
          <div className="flex flex-col gap-2">
            <Label htmlFor={`${id}-protocol`} className="text-[13px]">
              Protocolo
            </Label>
            <Select
              value={adapterId}
              disabled={save.isPending}
              onValueChange={(value) => {
                const next = MANAGED_ADAPTER_IDS.find((known) => known === value)
                if (!next) return
                setAdapterId(next)
                setNeedsCredential(PROTOCOLS[next].asksForCredential)
                // An address that was typed stays; one that came with the protocol goes with it.
                if (!values.endpoint || values.endpoint === protocol.endpoint)
                  setValues({ ...values, endpoint: PROTOCOLS[next].endpoint ?? '' })
              }}
            >
              <SelectTrigger id={`${id}-protocol`} className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent position="popper">
                {MANAGED_ADAPTER_IDS.map((known) => (
                  <SelectItem key={known} value={known}>
                    {PROTOCOLS[known].label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        )}

        {has('endpoint') &&
          textField('endpoint', 'Endereço', protocol.endpointHint, {
            type: 'url',
            inputMode: 'url',
            maxLength: 500,
            placeholder: protocol.example,
          })}

        {has('endpoint') && (
          <div className="flex items-center justify-between gap-3">
            <Label htmlFor={`${id}-needs`} className="text-[13px]">
              O serviço pede uma credencial
            </Label>
            <Switch
              id={`${id}-needs`}
              checked={needsCredential}
              disabled={save.isPending}
              onCheckedChange={setNeedsCredential}
            />
          </div>
        )}

        {has('credential') &&
          textField(
            'credential',
            'Credencial',
            'É guardada cifrada e nunca volta a aparecer. Para mudar, digite outra.',
            // Not `off`, which browsers ignore in passwords and offer the account's own.
            { type: 'password', autoComplete: 'new-password', maxLength: 4096 }
          )}
      </div>

      <footer className="mx-4 flex justify-end gap-2.5 border-t py-3 sm:mx-6 sm:pb-4">
        <DialogClose asChild>
          <Button
            type="button"
            variant="outline"
            disabled={save.isPending}
            className="px-3 text-[13px]"
          >
            Cancelar
          </Button>
        </DialogClose>
        <Button type="submit" disabled={save.isPending} className="grid px-3 text-[13px]">
          {/* The longer label holds the width in both states. */}
          <span className={cn('col-start-1 row-start-1', save.isPending && 'invisible')}>
            {saveLabel}
          </span>
          <span className={cn('col-start-1 row-start-1', !save.isPending && 'invisible')}>
            Salvando…
          </span>
        </Button>
      </footer>
    </form>
  )
}
