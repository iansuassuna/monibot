import { type RefObject, useCallback, useLayoutEffect, useRef, useState } from 'react'

const viewportOf = (content: RefObject<HTMLDivElement | null>) =>
  content.current?.closest<HTMLElement>('[data-slot="scroll-area-viewport"]')

/** Follow the conversation until a reader leaves the last 48px of the transcript. */
export function useTranscriptScroll() {
  const content = useRef<HTMLDivElement>(null)
  const following = useRef(true)
  const [away, setAway] = useState(false)

  useLayoutEffect(() => {
    const list = content.current
    const viewport = viewportOf(content)
    if (!list || !viewport) return
    let lastTop = viewport.scrollTop
    const onScroll = () => {
      const { scrollTop } = viewport
      const isAtEnd = viewport.scrollHeight - viewport.clientHeight - scrollTop <= 48
      // Only going up is leaving: a message can arrive between our own scroll and its event.
      if (isAtEnd) following.current = true
      else if (scrollTop < lastTop) following.current = false
      lastTop = scrollTop
      setAway(!following.current)
    }
    const pin = () => {
      if (following.current) viewport.scrollTop = viewport.scrollHeight
      else onScroll()
    }
    following.current = true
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

  /**
   * A message got taller: whoever follows the conversation sees it glide up instead of jumping by a
   * line. The list needs a clipping parent, or its movement would change the height to scroll.
   */
  const followGrowth = useCallback((timing: KeyframeAnimationOptions) => {
    const list = content.current
    const viewport = viewportOf(content)
    if (!list || !viewport || !following.current) return
    const { scrollTop } = viewport
    viewport.scrollTop = viewport.scrollHeight
    // What the last glide, if it has not finished, still had to go counts too.
    const left = Number.parseFloat(getComputedStyle(list).translate.split(' ')[1] ?? '0')
    const distance = viewport.scrollTop - scrollTop + left
    for (const animation of list.getAnimations()) animation.cancel()
    if (distance <= 0 || !window.matchMedia('(prefers-reduced-motion: no-preference)').matches)
      return
    list.animate({ translate: [`0 ${distance}px`, '0 0px'] }, timing)
  }, [])

  function jumpToLatest() {
    const viewport = viewportOf(content)
    if (!viewport) return
    viewport.focus({ preventScroll: true })
    viewport.scrollTop = viewport.scrollHeight
  }

  return { content, away, jumpToLatest, followGrowth }
}
