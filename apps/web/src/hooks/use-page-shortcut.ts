import { useEffect, useEffectEvent } from 'react'

const FIELDS = 'input, textarea, select, [contenteditable]:not([contenteditable="false"])'

/** Open Radix layers, which take the keyboard: menus jump to an item by its first letter. */
const OPEN_LAYERS = ['menu', 'listbox', 'dialog', 'alertdialog']
  .map((role) => `[role="${role}"][data-state="open"]`)
  .join(', ')

/** Runs `action` when `key` is pressed on the page itself: not in a field, nor with a layer open. */
export function usePageShortcut(key: string, action: () => void) {
  const onKeyDown = useEffectEvent((event: KeyboardEvent) => {
    if (
      event.key.toLowerCase() !== key ||
      event.defaultPrevented ||
      event.repeat ||
      event.isComposing
    ) {
      return
    }
    if (event.metaKey || event.ctrlKey || event.altKey) return
    if (event.target instanceof Element && event.target.closest(FIELDS)) return
    if (document.querySelector(OPEN_LAYERS)) return
    event.preventDefault()
    action()
  })

  useEffect(() => {
    const listener = (event: KeyboardEvent) => onKeyDown(event)
    window.addEventListener('keydown', listener)
    return () => window.removeEventListener('keydown', listener)
  }, [])
}
