export function prefersReducedMotion(): boolean {
  return globalThis.matchMedia('(prefers-reduced-motion: reduce)').matches
}

/** Smooth scrolling started from JavaScript ignores the CSS `scroll-behavior`. */
export function motionSafeScrollBehavior(): ScrollBehavior {
  return prefersReducedMotion() ? 'instant' : 'smooth'
}

/**
 * Runs `update` inside a view transition, or directly where the API is missing or the visitor
 * prefers reduced motion. It runs exactly once in every case: the browser still calls it when the
 * transition is skipped, for example by a second one. `update` must change the DOM synchronously
 * (`flushSync`). The promise resolves when the animation is over, and never rejects.
 */
export async function withViewTransition(update: () => void): Promise<void> {
  if (typeof document.startViewTransition !== 'function' || prefersReducedMotion()) {
    update()
    return
  }
  const transition = document.startViewTransition(() => update())
  // Neither rejection hides a failed update: the browser reports it through `updateCallbackDone`.
  await Promise.allSettled([transition.ready, transition.finished])
}
