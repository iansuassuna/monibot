/** The part of a click event that tells where and when it happened. */
export type Tap = Pick<MouseEvent, 'timeStamp' | 'clientX' | 'clientY' | 'detail'>

const REPEAT_MS = 500
const REPEAT_RADIUS_PX = 40

/** Whether `next` is the same finger tapping again, rather than a choice made after `first`. */
export function isRepeatedTap(first: Tap, next: Tap): boolean {
  const pressedByKeyboard = next.detail === 0
  return (
    !pressedByKeyboard &&
    next.timeStamp - first.timeStamp <= REPEAT_MS &&
    Math.hypot(next.clientX - first.clientX, next.clientY - first.clientY) <= REPEAT_RADIUS_PX
  )
}
