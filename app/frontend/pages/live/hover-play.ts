import { useEffect, useRef, type PointerEvent } from 'react'

/** How long the mouse rests on a row before it sounds. */
export const HOVER_PLAY_DELAY_MS = 450

/** The attribute a row carries while it waits to sound: the stylesheet draws the line that runs along its foot over the wait. */
export const HOVER_ARM_ATTR = 'data-hover-arm'

interface HoverPlayInput {
  /** Which elements are rows that may sound: a selector `closest` is asked with. Each carries its key in `data-row-key`. */
  rowSelector: string
  /** Sound is on and a row may be heard now. */
  enabled: boolean
  /** The row is sounding already, or being read: resting on it does not start it again. */
  busy: (key: string) => boolean
  /** The wait is over: play the row. */
  onPlay: (key: string) => void
  delayMs?: number
}

/**
 * Play on hover: the mouse resting on a row plays it after a short wait, and a
 * thin line along the row's foot shows the wait running out. A click, or the
 * mouse leaving the row, calls the wait off. A finger or a pen never starts
 * it: they have no hover, and a press of theirs is the row's own. The state is
 * kept out of React, on the row element itself, so the list's rows are not
 * drawn again as the mouse moves over them.
 */
export function useHoverPlay({ rowSelector, enabled, busy, onPlay, delayMs = HOVER_PLAY_DELAY_MS }: HoverPlayInput) {
  const armed = useRef<{ row: HTMLElement; timer: ReturnType<typeof setTimeout> } | null>(null)
  const latest = useRef({ enabled, busy, onPlay })
  latest.current = { enabled, busy, onPlay }

  const disarm = () => {
    const was = armed.current
    if (!was) return
    clearTimeout(was.timer)
    was.row.removeAttribute(HOVER_ARM_ATTR)
    was.row.style.removeProperty('--al-hover-delay')
    armed.current = null
  }

  // Sound turned off, or the list gone: nothing waits to sound.
  useEffect(() => {
    if (!enabled) disarm()
  }, [enabled])
  useEffect(() => disarm, [])

  const rowOf = (target: EventTarget | null) =>
    target instanceof Element ? target.closest<HTMLElement>(rowSelector) : null

  return {
    /** What goes on the element that holds the rows. */
    props: {
      onPointerOver: (event: PointerEvent<HTMLElement>) => {
        if (event.pointerType !== 'mouse' || event.buttons !== 0) return
        const row = rowOf(event.target)
        if (row === armed.current?.row) return
        disarm()
        const key = row?.dataset.rowKey
        if (!row || key === undefined || !latest.current.enabled || latest.current.busy(key)) return
        row.style.setProperty('--al-hover-delay', `${delayMs}ms`)
        row.setAttribute(HOVER_ARM_ATTR, '')
        const timer = setTimeout(() => {
          disarm()
          if (latest.current.enabled && !latest.current.busy(key)) latest.current.onPlay(key)
        }, delayMs)
        armed.current = { row, timer }
      },
      onPointerOut: (event: PointerEvent<HTMLElement>) => {
        const was = armed.current
        // Still within the row (from its name onto its play cell): the wait goes on.
        if (!was || (event.relatedTarget instanceof Node && was.row.contains(event.relatedTarget))) return
        disarm()
      },
      // A press calls the wait off, whatever the press then does: picks the row, plays it, stars it.
      onPointerDownCapture: disarm,
      // The list scrolled under a resting mouse: the row under it is not the one it rested on.
      onWheel: disarm,
    },
    /** Calls off any wait: for a key that does something else with the list. */
    disarm,
  }
}
