import type { TutoringSession } from '@monibot/types'
import {
  CircleStop,
  ClipboardList,
  Copy,
  EllipsisVertical,
  LockKeyhole,
  LockKeyholeOpen,
} from 'lucide-react'
import Link from 'next/link'
import { useId, useRef, useState } from 'react'
import { toast } from 'sonner'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { evaluationExportHref } from '@/hooks/queries/evaluations'
import { EXPORT_FILES } from '@/lib/export-files'

async function copyRoomId(roomId: string) {
  try {
    await navigator.clipboard.writeText(roomId)
    toast.success('ID da sala copiado.')
  } catch {
    toast.error('Não foi possível copiar o ID da sala.')
  }
}

interface SessionActionsProps {
  session: TutoringSession
  /** Whether a session is being ended, which allows no other to be. */
  ending: boolean
  onEnd: () => void
}

export function SessionActions({ session, ending, onEnd }: SessionActionsProps) {
  const [confirming, setConfirming] = useState(false)
  const triggerRef = useRef<HTMLButtonElement>(null)
  const encryptionId = useId()
  const { title, matrixRoomId } = session
  const canEnd = session.status !== 'ended'
  const EncryptionIcon = session.e2eeEnabled ? LockKeyhole : LockKeyholeOpen

  return (
    <div className="flex items-center justify-end gap-1">
      {canEnd && (
        <Button asChild size="xs" variant="link">
          <Link href={`/room/${session.id}`} aria-label={`Abrir sala: ${title}`}>
            Abrir sala
          </Link>
        </Button>
      )}

      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button
            type="button"
            size="xs"
            variant="ghost"
            className="text-muted-foreground"
            aria-label={`Exportar: ${title}`}
          >
            Exportar
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-auto">
          {EXPORT_FILES.map(({ label, dataset, format }) => (
            <DropdownMenuItem key={label} asChild>
              <a href={evaluationExportHref({ dataset, format, sessionId: session.id })} download>
                {label}
              </a>
            </DropdownMenuItem>
          ))}
        </DropdownMenuContent>
      </DropdownMenu>

      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button
            ref={triggerRef}
            type="button"
            size="icon-sm"
            variant="ghost"
            className="text-muted-foreground"
            aria-label={`Mais ações: ${title}`}
          >
            <EllipsisVertical aria-hidden="true" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-auto" aria-describedby={encryptionId}>
          <DropdownMenuItem asChild>
            <Link href={`/evaluation/${session.id}`}>
              <ClipboardList aria-hidden="true" />
              Avaliação
            </Link>
          </DropdownMenuItem>
          {matrixRoomId && (
            <DropdownMenuItem onSelect={() => copyRoomId(matrixRoomId)}>
              <Copy aria-hidden="true" />
              Copiar ID da sala
            </DropdownMenuItem>
          )}
          {canEnd && (
            <>
              <DropdownMenuSeparator />
              <DropdownMenuItem
                variant="destructive"
                disabled={ending}
                onSelect={() => setConfirming(true)}
              >
                <CircleStop aria-hidden="true" />
                Encerrar
              </DropdownMenuItem>
            </>
          )}
          <DropdownMenuSeparator />
          <DropdownMenuLabel id={encryptionId} className="flex items-center gap-1.5">
            <EncryptionIcon aria-hidden="true" className="size-3.5" />
            {session.e2eeEnabled ? 'Chamada criptografada' : 'Chamada sem criptografia'}
          </DropdownMenuLabel>
        </DropdownMenuContent>
      </DropdownMenu>

      {/* Outside the menu, whose content unmounts when it closes. */}
      <AlertDialog open={confirming} onOpenChange={setConfirming}>
        <AlertDialogContent
          onCloseAutoFocus={(event) => {
            event.preventDefault()
            // Runs after the exit animation, when a shortcut may already have moved the focus.
            if (document.activeElement === document.body) triggerRef.current?.focus()
          }}
        >
          <AlertDialogHeader>
            <AlertDialogTitle>Encerrar sessão?</AlertDialogTitle>
            <AlertDialogDescription className="wrap-anywhere">
              A sessão &ldquo;{title}&rdquo; será encerrada. Quem estiver na chamada será
              desconectado, e a sessão não poderá ser reaberta.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              onClick={(event) => {
                // While the dialog fades out, its button still answers the keyboard, with old props.
                if (event.currentTarget.closest('[data-state=open]')) onEnd()
              }}
            >
              Encerrar sessão
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}
