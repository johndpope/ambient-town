// @vitest-environment jsdom
//
// The whole page and the loop brace: Mod+L with a stroke selected puts the
// brace around it and switches the loop on, with nothing taken off the field;
// pressed again on the same selection it is the loop's switch; a double-click
// on the brace loops the whole piece again; one undo takes a brace back. And
// every control that is on the screen for it has its text in the info view.
//
// The rules are in pages/live/loop-selection.test.ts, the brace in
// audio/loop-brace.test.ts, the ruler's two braces in piece-length.test.tsx
// and the menu's row in stroke-menu-loop.test.tsx. What is read here is the
// page, and the piece it keeps in the browser.
//
// Lives outside `pages/`: the Inertia page glob bundles every `.tsx` there as
// a page, and `entrypoints/` files are Vite entries.

import { resolveInfo } from '@kieranklaassen/live-mix/react'
import { act, cleanup, fireEvent, render, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { braceOf, setPlayedLoop } from '@/audio/loop-brace'
import { Arrangement } from '@/pages/live/arrangement'
import { SAVE_DELAY_MS, readStoredArrangement, storeArrangement } from '@/pages/live/arrangement-storage'
import Live from '@/pages/live/index'
import { ROW_PX } from '@/pages/live/timeline-model'
import { testStroke } from '@/station/piece-testing'

import { undescribedControls } from './info-coverage'

vi.mock('@/audio/instrument-processor?worker&url', () => ({ default: '/instrument-processor.js' }))
vi.mock('@/audio/take-recorder-processor?worker&url', () => ({ default: '/take-recorder-processor.js' }))
vi.mock('@/audio/engine.wasm?url', () => ({ default: '/engine.wasm' }))
vi.mock('@inertiajs/react', () => import('../../../standalone/inertia-stub'))

/** What the page reads of its surroundings that jsdom does not have. */
class NothingToObserve {
  observe() {}
  unobserve() {}
  disconnect() {}
}

const until = (holds: () => void, timeout = 4000) => waitFor(holds, { timeout, interval: 20 })

/** Three strokes of one 10 s sound, each 4 s of it: `a` and `b` over each other from 2 and 4 s, `c` by itself from 20 s. */
const THREE = [testStroke('a', 2), testStroke('b', 4, { row: 8 }), testStroke('c', 20)]

// The field is 800 px wide for its 32 s: 25 px a second.
const FIELD = { width: 800, height: 24 * ROW_PX }
const MOUSE = { pointerType: 'mouse', pointerId: 1, button: 0, buttons: 1 }

describe('the page and the loop brace', () => {
  beforeEach(() => {
    vi.stubGlobal('ResizeObserver', NothingToObserve)
    vi.stubGlobal('CompressionStream', undefined)
    Object.assign(HTMLElement.prototype, {
      setPointerCapture: () => {},
      releasePointerCapture: () => {},
      hasPointerCapture: () => false,
    })
    // jsdom lays nothing out: the field and the ruler over it are 800 px wide for 32 s, and the field 24 rows of 20 px tall.
    vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(FIELD.width)
    vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(FIELD.height)
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
      const box = ['timeline-view', 'timeline-surface', 'timeline-ruler'].includes(this.dataset.testid ?? '')
        ? { left: 0, top: 0, ...FIELD }
        : { left: 0, top: 0, width: 0, height: 0 }
      return { ...box, right: box.left + box.width, bottom: box.top + box.height } as DOMRect
    })
    const kept = new Arrangement()
    kept.ensureSound({ sampleId: 7, name: 'Rain', url: '/rain.wav', colour: 1 })
    kept.commit(THREE, 'Paint')
    storeArrangement(window.localStorage, kept.serialize())
  })

  afterEach(() => {
    cleanup()
    window.localStorage.clear()
    window.sessionStorage.clear()
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
    // The page's arrangement said the loop that plays: the next test starts on the whole piece.
    setPlayedLoop(null)
  })

  const one = (testid: string) => document.querySelector<HTMLElement>(`[data-testid="${testid}"]`)
  const all = (testid: string) => [...document.querySelectorAll<HTMLElement>(`[data-testid="${testid}"]`)]
  const clips = () => all('timeline-clip')
  const drawn = (id: string) => {
    const clip = clips().find((each) => each.dataset.region === id)
    if (!clip) throw new Error(`no stroke ${id} on the field`)
    return clip
  }
  const onField = () => clips().map((clip) => clip.dataset.region!)
  const lit = () => clips().filter((clip) => clip.classList.contains('lm-stroke--selected')).map((clip) => clip.dataset.region!).sort()
  /** The brace around a part as the ruler draws it: whether it is lit, and its two ends; null where the loop is the whole piece. */
  const part = () => {
    const brace = one('loop-brace-part')
    return brace && { lit: brace.dataset.lit === 'true', from: Number(brace.dataset.from), to: Number(brace.dataset.to) }
  }
  const shaded = () => all('loop-outside').map((shade) => shade.dataset.side)

  /** A press on a stroke, let go where it came down: it is the one stroke selected. */
  const click = (id: string) =>
    act(async () => {
      fireEvent.pointerDown(drawn(id), { ...MOUSE, clientX: 10, clientY: 10 })
      fireEvent.pointerUp(drawn(id), { ...MOUSE, buttons: 0, clientX: 10, clientY: 10 })
    })
  /** Shift and a press on a stroke: it joins the strokes selected, or leaves them if it was one. */
  const shiftClick = (id: string) =>
    act(async () => {
      fireEvent.pointerDown(drawn(id), { ...MOUSE, shiftKey: true, clientX: 10, clientY: 10 })
      fireEvent.pointerUp(drawn(id), { ...MOUSE, buttons: 0, shiftKey: true, clientX: 10, clientY: 10 })
    })
  const key = (init: KeyboardEventInit) => act(async () => void fireEvent.keyDown(window, init))
  const loop = () => key({ key: 'l', code: 'KeyL', metaKey: true })
  const undo = () => key({ key: 'z', code: 'KeyZ', metaKey: true })
  const redo = () => key({ key: 'z', code: 'KeyZ', metaKey: true, shiftKey: true })

  /** The piece the browser keeps, once the page has saved what it holds. */
  async function kept(): Promise<Arrangement> {
    await act(async () => void (await new Promise((resolve) => setTimeout(resolve, SAVE_DELAY_MS + 200))))
    const score = readStoredArrangement(window.localStorage)
    if (!score) throw new Error('the browser keeps no piece')
    const read = new Arrangement()
    read.adopt(score)
    return read
  }

  async function open() {
    render(<Live samples={[]} />)
    await until(() => expect([...onField()].sort()).toEqual(['a', 'b', 'c']), 8000)
  }

  it('puts the brace around the selected stroke on Mod+L, with every stroke still on the field, and one undo takes it back', async () => {
    await open()
    expect(part()).toBeNull()
    expect(one('loop-brace')?.dataset.lit).toBe('true')
    expect(shaded()).toEqual([])

    await click('c')
    await loop()
    await until(() => expect(part()).toEqual({ lit: true, from: 20, to: 24 }))
    // The whole piece's brace is grey, and the field either side of the part is shaded: there, and not heard.
    expect(one('loop-brace')?.dataset.lit).toBe('false')
    expect(shaded()).toEqual(['before', 'after'])
    expect(one('loop-note')?.textContent).toBe(
      'Looping 4 s around "Rain". The rest of the piece stays where it is, unheard while the loop is on. A click on the brace loops the whole piece again.',
    )
    // Nothing was deleted, on the field or in the piece the browser keeps, which has the brace with it.
    expect([...onField()].sort()).toEqual(['a', 'b', 'c'])
    const piece = await kept()
    expect(piece.strokes.map((stroke) => [stroke.id, stroke.startSec, stroke.durationSec]).sort()).toEqual([
      ['a', 2, 4],
      ['b', 4, 4],
      ['c', 20, 4],
    ])
    expect(braceOf(piece.score)).toEqual({ startSec: 20, endSec: 24 })
    expect(piece.snapshot.loopEnabled).toBe(true)

    // One step: undo has the loop round the whole piece again, and redo the brace.
    await undo()
    await until(() => expect(part()).toBeNull())
    expect(one('loop-brace')?.dataset.lit).toBe('true')
    expect(shaded()).toEqual([])
    await redo()
    await until(() => expect(part()).toEqual({ lit: true, from: 20, to: 24 }))
  }, 60_000)

  it('is the loop\'s switch when pressed again on the same selection, and with nothing selected', async () => {
    await open()
    // Nothing selected: the key switches the loop, as it did before there was a brace to move.
    expect(lit()).toEqual([])
    await loop()
    await until(() => expect(one('loop-brace')?.dataset.lit).toBe('false'))
    expect(part()).toBeNull()
    await loop()
    await until(() => expect(one('loop-brace')?.dataset.lit).toBe('true'))

    await click('c')
    await loop()
    await until(() => expect(part()).toEqual({ lit: true, from: 20, to: 24 }))
    // Again, on what the loop is around already: the loop goes off, and the brace waits where it is.
    await loop()
    await until(() => expect(part()).toEqual({ lit: false, from: 20, to: 24 }))
    expect(shaded()).toEqual([])
    expect(one('loop-brace')?.dataset.lit).toBe('false')
    // With the loop off the key puts it around the selection again, which switches it on.
    await loop()
    await until(() => expect(part()).toEqual({ lit: true, from: 20, to: 24 }))
    expect(shaded()).toEqual(['before', 'after'])
    // Another stroke selected: the brace moves to it.
    await click('a')
    await loop()
    await until(() => expect(part()).toEqual({ lit: true, from: 2, to: 6 }))
    // With nothing selected again the key leaves the brace where it is, and switches the loop under it.
    await click('c')
    await shiftClick('c')
    expect(lit()).toEqual([])
    await loop()
    await until(() => expect(part()).toEqual({ lit: false, from: 2, to: 6 }))
    await loop()
    await until(() => expect(part()).toEqual({ lit: true, from: 2, to: 6 }))
  }, 60_000)

  it('puts the brace around several selected strokes, from where the first starts to where the last ends', async () => {
    await open()
    await click('b')
    await shiftClick('c')
    expect(lit()).toEqual(['b', 'c'])
    await loop()
    await until(() => expect(part()).toEqual({ lit: true, from: 4, to: 24 }))
    expect(one('loop-note')?.textContent).toContain('Looping 20 s around 2 strokes.')
    expect(shaded()).toEqual(['before', 'after'])
    // Every stroke of the piece, first to last: that is the whole of what is painted, and still a part of the piece.
    await shiftClick('a')
    await loop()
    await until(() => expect(part()).toEqual({ lit: true, from: 2, to: 24 }))
  }, 60_000)

  it('loops the whole piece again on a click on the brace, as one step of undo', async () => {
    await open()
    await click('a')
    await loop()
    await until(() => expect(part()).toEqual({ lit: true, from: 2, to: 6 }))
    await act(async () => void fireEvent.click(one('loop-brace-part')!))
    await until(() => expect(part()).toBeNull())
    expect(one('loop-brace')?.dataset.lit).toBe('true')
    expect(shaded()).toEqual([])
    expect(one('loop-note')?.textContent).toBe('The loop is the whole piece again.')
    expect(braceOf((await kept()).score)).toBeNull()
    await undo()
    await until(() => expect(part()).toEqual({ lit: true, from: 2, to: 6 }))
  }, 60_000)

  it('holds Loop in the stroke\'s menu while the loop is around that stroke already, and loops another from its menu', async () => {
    await open()
    await click('c')
    await loop()
    await until(() => expect(part()).toEqual({ lit: true, from: 20, to: 24 }))
    const menuOn = (id: string) =>
      act(async () => {
        fireEvent(
          drawn(id),
          new PointerEvent('contextmenu', { bubbles: true, cancelable: true, button: 2, pointerId: 1, pointerType: 'mouse', clientX: 10, clientY: 10 }),
        )
      })
    const row = () => one('stroke-menu-loop') as HTMLButtonElement | null
    await menuOn('c')
    await until(() => expect(row()).not.toBeNull())
    expect(row()!.textContent).toContain('Loop this stroke')
    expect(row()!.disabled).toBe(true)
    expect(row()!.title).toBe('The loop is around this already.')
    expect(undescribedControls(one('stroke-menu')!)).toEqual([])
    // Escape shuts the menu wherever the keyboard is.
    await act(async () => void fireEvent.keyDown(document.body, { key: 'Escape', code: 'Escape' }))
    await until(() => expect(row()).toBeNull())

    // A right-click on another stroke selects it: its row can be pressed, and puts the brace around it.
    await menuOn('a')
    await until(() => expect(row()).not.toBeNull())
    expect(row()!.disabled).toBe(false)
    await act(async () => void fireEvent.click(row()!))
    await until(() => expect(part()).toEqual({ lit: true, from: 2, to: 6 }))
    expect(one('loop-note')?.textContent).toContain('Looping 4 s around "Rain".')
  }, 60_000)

  it('describes every control in the info view with a brace on the screen, lit or waiting', async () => {
    await open()
    expect(undescribedControls(document.body)).toEqual([])
    await click('c')
    await loop()
    await until(() => expect(one('loop-note')).not.toBeNull())
    expect(part()).toEqual({ lit: true, from: 20, to: 24 })
    expect(shaded()).toEqual(['before', 'after'])
    expect(undescribedControls(document.body)).toEqual([])
    // And what is new on the screen says what it is.
    expect(resolveInfo(one('loop-note')!, document.body)).toMatchObject({ title: 'Loop selection', text: expect.stringContaining('Nothing is taken off the field') })
    expect(resolveInfo(one('loop-brace-part')!, document.body)).toMatchObject({ title: 'Loop brace', text: expect.stringContaining('4 s of it') })
    for (const shade of all('loop-outside')) expect(resolveInfo(shade, document.body)).toMatchObject({ title: 'Outside the loop' })

    // With the loop off under the brace nothing loses its text either.
    await loop()
    await until(() => expect(part()).toEqual({ lit: false, from: 20, to: 24 }))
    expect(undescribedControls(document.body)).toEqual([])
  }, 60_000)
})
