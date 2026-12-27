import { useLayoutEffect, useRef, useState } from 'react'

/** Follow the conversation until a reader leaves the last 48px of the transcript. */
export function useTranscriptScroll() {
  const content = useRef<HTMLDivElement>(null)
  const [away, setAway] = useState(false)

  useLayoutEffect(() => {
    const list = content.current
    const viewport = list?.closest<HTMLElement>('[data-slot="scroll-area-viewport"]')
    if (!list || !viewport) return
    let following = true
    const onScroll = () => {
      following = viewport.scrollHeight - viewport.clientHeight - viewport.scrollTop <= 48
      setAway(!following)
    }
    const pin = () => {
      if (following) viewport.scrollTop = viewport.scrollHeight
      else onScroll()
    }
    pin()
    // Sources can shrink the viewport even when the last turn hasn't changed.
    const observer = new ResizeObserver(pin)
    observer.observe(viewport)
    observer.observe(list)
    viewport.addEventListener('scroll', onScroll)
    return () => {
      observer.disconnect()
      viewport.removeEventListener('scroll', onScroll)
    }
  }, [])

  function jumpToLatest() {
    const viewport = content.current?.closest<HTMLElement>('[data-slot="scroll-area-viewport"]')
    if (!viewport) return
    viewport.focus({ preventScroll: true })
    viewport.scrollTop = viewport.scrollHeight
  }

  return { content, away, jumpToLatest }
}
