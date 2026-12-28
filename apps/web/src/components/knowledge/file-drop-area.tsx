'use client'

import { Upload } from 'lucide-react'
import { type DragEvent, useEffect, useState } from 'react'
import { TEXT_FILE_EXTENSIONS } from '@/lib/read-text-file'
import { cn } from '@/lib/utils'

export interface LoadedFile {
  name: string
  /** Tells two readings apart, even of the same file. */
  reading: number
  /** The text was changed after the file was read. */
  edited: boolean
}

interface FileDropAreaProps {
  file: LoadedFile | null
  disabled: boolean
  onFiles: (files: File[]) => void
}

const hasFiles = (event: Pick<DragEvent, 'dataTransfer'>) =>
  event.dataTransfer.types.includes('Files')

function loadedHint(file: LoadedFile) {
  return file.edited
    ? 'O texto foi alterado depois de carregar o arquivo.'
    : 'Arquivo carregado. Arraste outro ou clique para trocar.'
}

/** File input that also accepts files dropped on it; checking them is up to `onFiles`. */
export function FileDropArea({ file, disabled, onFiles }: FileDropAreaProps) {
  const [dragging, setDragging] = useState(false)

  // The browser opens a file dropped anywhere else, and the filled form would be lost.
  useEffect(() => {
    const block = (event: globalThis.DragEvent) => {
      const { dataTransfer } = event
      if (event.defaultPrevented || !dataTransfer || !hasFiles({ dataTransfer })) return
      event.preventDefault()
      dataTransfer.dropEffect = 'none'
    }
    window.addEventListener('dragover', block)
    window.addEventListener('drop', block)
    return () => {
      window.removeEventListener('dragover', block)
      window.removeEventListener('drop', block)
    }
  }, [])

  return (
    <label
      data-dragging={dragging || undefined}
      onDragOver={(event) => {
        if (!hasFiles(event)) return
        event.preventDefault()
        event.dataTransfer.dropEffect = disabled ? 'none' : 'copy'
        setDragging(!disabled)
      }}
      onDragLeave={(event) => {
        const target = event.relatedTarget
        if (!(target instanceof Node && event.currentTarget.contains(target))) setDragging(false)
      }}
      onDrop={(event) => {
        if (!hasFiles(event)) return
        event.preventDefault()
        setDragging(false)
        if (!disabled) onFiles(Array.from(event.dataTransfer.files))
      }}
      className={cn(
        'file-drop-area relative flex cursor-pointer items-center gap-3 rounded-lg border border-input border-dashed bg-muted/30 p-3 hover:bg-accent/50 has-focus-visible:ring-[3px] has-focus-visible:ring-ring/50 has-disabled:cursor-not-allowed has-disabled:opacity-50',
        dragging && 'border-primary bg-accent'
      )}
    >
      <input
        type="file"
        accept={TEXT_FILE_EXTENSIONS.join(',')}
        disabled={disabled}
        className="sr-only"
        onChange={(event) => {
          const files = Array.from(event.target.files ?? [])
          // Without this, choosing the same file again would not fire a change.
          event.target.value = ''
          if (files.length > 0) onFiles(files)
        }}
      />
      <span className="flex size-8 shrink-0 items-center justify-center rounded-md border border-border bg-card text-primary">
        <Upload className="size-4" aria-hidden="true" />
      </span>
      <span className="grid min-w-0 *:col-start-1 *:row-start-1">
        {/* It holds its place under the file name: loading a file must not move the form. */}
        <DropText
          title="Arraste um arquivo de texto ou código"
          hint="Ou clique para escolher: .txt, .md, .c, .py e outros, em UTF-8."
          className={file ? 'invisible' : undefined}
        />
        {file && (
          <DropText
            key={file.reading}
            title={file.name}
            hint={loadedHint(file)}
            className="arrival"
          />
        )}
      </span>
    </label>
  )
}

interface DropTextProps {
  title: string
  hint: string
  className: string | undefined
}

function DropText({ title, hint, className }: DropTextProps) {
  return (
    <span className={cn('flex min-w-0 flex-col gap-0.5', className)}>
      <span className="break-words font-medium text-sm">{title}</span>
      <span className="text-muted-foreground text-xs">{hint}</span>
    </span>
  )
}
