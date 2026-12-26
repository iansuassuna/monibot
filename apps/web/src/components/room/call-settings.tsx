'use client'

import { Settings } from 'lucide-react'
import { useEffect, useState } from 'react'
import { ThemeToggle } from '@/components/layout/theme-toggle'
import { Button } from '@/components/ui/button'
import { Popover, PopoverContent, PopoverTitle, PopoverTrigger } from '@/components/ui/popover'

/** The page's own settings during a call: only the theme, since Element Call has its device menu. */
export function CallSettings() {
  const [open, setOpen] = useState(false)

  // A click inside the call's iframe reaches this page only as the window losing focus.
  useEffect(() => {
    if (!open) return
    const close = () => setOpen(false)
    window.addEventListener('blur', close)
    return () => window.removeEventListener('blur', close)
  }, [open])

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button variant="outline" size="icon" aria-label="Configurações" className="rounded-lg">
          <Settings aria-hidden="true" />
        </Button>
      </PopoverTrigger>
      <PopoverContent
        align="end"
        aria-label="Configurações"
        className="w-auto rounded-xl p-3"
        // Focus the student moved into the call must stay there.
        onCloseAutoFocus={(event) => {
          if (document.activeElement instanceof HTMLIFrameElement) event.preventDefault()
        }}
      >
        <PopoverTitle>Tema</PopoverTitle>
        <ThemeToggle />
      </PopoverContent>
    </Popover>
  )
}
