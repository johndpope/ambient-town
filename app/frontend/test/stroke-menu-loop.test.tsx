// @vitest-environment jsdom
//
// Loop in the menu of a stroke (`pages/live/stroke-menu.tsx`): the row that
// puts the loop brace around the stroke, the strokes selected with it, or the
// selected part. What it loops is the page's (`loop-selection.ts`), and the
// brace itself is in audio/loop-brace.test.ts.
//
// Lives outside `pages/`: the Inertia page glob bundles every `.tsx` there as
// a page, and `entrypoints/` files are Vite entries.

import { resolveInfo } from '@kieranklaassen/live-mix/react'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { FACTORY_SAMPLES } from '@/audio/factory-sounds'
import { shortcutLabel } from '@/pages/live/keymap'
import StrokeMenu from '@/pages/live/stroke-menu'
import { DEFAULT_VARY } from '@/pages/live/stroke-variants'
import { wayShown } from '@/pages/live/stroke-ways'
import { createSampleRegion } from '@/pages/live/timeline-model'

import { undescribedControls } from './info-coverage'

afterEach(cleanup)

const [pad] = FACTORY_SAMPLES
const stroke = { ...createSampleRegion({ sampleId: pad.id, name: pad.name, url: pad.url, startSec: 0 }), id: 's1' }

function setup({ several, part = false, loop = true, held }: { several?: number; part?: boolean; loop?: boolean; held?: string } = {}) {
  const spies = {
    onAgain: vi.fn(),
    onVary: vi.fn(),
    onChance: vi.fn(),
    onReverse: vi.fn(),
    onQuantize: vi.fn(),
    onMute: vi.fn(),
    onDelete: vi.fn(),
    onMerge: vi.fn(),
    onSplit: vi.fn(),
    onLoop: vi.fn(),
    onHearPass: vi.fn(),
    onStay: vi.fn(),
    onChords: vi.fn(),
    onRandom: vi.fn(() => undefined),
    onClose: vi.fn(),
  }
  const { onLoop, ...rest } = spies
  // A part of the stroke is selected, two seconds of it: the menu has its rows for a part too.
  const selected = part ? { length: '2 s', onCrop: vi.fn(), onDuplicate: vi.fn(), onCopy: vi.fn(), onCut: vi.fn() } : undefined
  const view = render(
    <div data-lm-theme="graphite">
      <StrokeMenu at={{ x: 100, y: 50 }} stroke={stroke} way={{ ...wayShown(stroke, { seed: 0 }), asksEnded: 0 }} onWay={() => {}} shift={0} seed={0} pass={0} several={several} part={selected} vary={DEFAULT_VARY} {...rest} onLoop={loop ? onLoop : undefined} loopHeld={held} />
    </div>,
  )
  return { spies, view }
}

const row = () => screen.getByTestId('stroke-menu-loop') as HTMLButtonElement
const info = () => resolveInfo(row())

describe('Loop in the menu of a stroke', () => {
  it('loops this stroke: the row says so, shows the key, and asks for the loop once', () => {
    const { spies } = setup()
    expect(row().textContent).toContain('Loop this stroke')
    expect(row().textContent).toContain(shortcutLabel('loop.toggle'))
    expect(row().disabled).toBe(false)
    fireEvent.click(row())
    expect(spies.onLoop).toHaveBeenCalledTimes(1)
    // A row that does a thing shuts the menu.
    expect(spies.onClose).toHaveBeenCalledTimes(1)
    // And it is no other row's thing.
    for (const other of [spies.onSplit, spies.onMerge, spies.onDelete, spies.onMute]) expect(other).not.toHaveBeenCalled()
  })

  it('says how many strokes it loops with several selected', () => {
    setup({ several: 3 })
    expect(row().textContent).toContain('Loop 3 strokes')
    expect(row().textContent).toContain(shortcutLabel('loop.toggle'))
    expect(info()?.text).toMatch(/^Puts the loop brace around the 3 strokes selected, from where the first starts to where the last ends/)
  })

  it('loops the part with a part selected, of one stroke or of several', () => {
    setup({ part: true })
    expect(row().textContent).toContain('Loop the part')
    expect(row().textContent).toContain(shortcutLabel('loop.toggle'))
    expect(info()?.text).toMatch(/^Puts the loop brace around the selected part, 2 s of this stroke/)
    cleanup()
    // The part lies across three strokes: the row is still about the part, not about the three.
    setup({ part: true, several: 3 })
    expect(row().textContent).toContain('Loop the part')
    expect(row().textContent).not.toContain('strokes')
    expect(info()?.text).toMatch(/^Puts the loop brace around the selected part, 2 s of each of 3 strokes/)
  })

  it('says in the info view what the brace does, that nothing is deleted, and the way back', () => {
    setup()
    expect(info()?.title).toBe('Loop selection')
    expect(info()?.text).toMatch(/^Puts the loop brace around this stroke, from its start to its end, and switches the loop on/)
    expect(info()?.text).toContain('Nothing is taken off the field')
    expect(info()?.text).toContain('A click on the brace, on the ruler, loops the whole piece again')
    expect(info()?.text).toMatch(/One undo step/)
  })

  it('is held where the loop is around this already, and says why', () => {
    const why = 'The loop is around this already.'
    const { spies } = setup({ held: why })
    expect(row().textContent).toContain('Loop this stroke')
    expect(row().disabled).toBe(true)
    expect(row().title).toBe(why)
    expect(info()).toEqual({ title: 'Loop selection', text: why })
    fireEvent.click(row())
    expect(spies.onLoop).not.toHaveBeenCalled()
    expect(spies.onClose).not.toHaveBeenCalled()
    // The rows around it are the stroke's as they were.
    for (const id of ['split', 'merge', 'delete']) expect((screen.getByTestId(`stroke-menu-${id}`) as HTMLButtonElement).title, id).not.toBe(why)
    expect(undescribedControls(document.body)).toEqual([])
  })

  it('sits between Split and Merge', () => {
    setup({ several: 2 })
    const rows = [...screen.getByTestId('stroke-menu').querySelectorAll('[role="menuitem"]')].map((each) => each.getAttribute('data-testid'))
    expect(rows.indexOf('stroke-menu-loop')).toBe(rows.indexOf('stroke-menu-split') + 1)
    expect(rows.indexOf('stroke-menu-loop')).toBe(rows.indexOf('stroke-menu-merge') - 1)
  })

  it('has no Loop where the page gives it none', () => {
    setup({ loop: false })
    expect(screen.queryByTestId('stroke-menu-loop')).toBeNull()
    cleanup()
    // Why it would be held is nothing to say without the row.
    setup({ loop: false, held: 'The loop is around this already.' })
    expect(screen.queryByTestId('stroke-menu-loop')).toBeNull()
  })

  it('describes every control in the info view, with a stroke, several or a part', () => {
    for (const options of [{}, { several: 2 }, { part: true }]) {
      const { view } = setup(options)
      expect(undescribedControls(view.container), JSON.stringify(options)).toEqual([])
      cleanup()
    }
  })
})
