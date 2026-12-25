// @vitest-environment jsdom

import { resolveInfo } from '@kieranklaassen/live-mix/react'
import { act, cleanup, fireEvent, render, renderHook, screen } from '@testing-library/react'
import { useState, type ComponentProps } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { DEFAULT_SIGNATURE, MAX_BARS, barPlaceLabel, maxBars, setFieldTime } from '@/audio/tempo'
import LengthField, { doubleTitle, lengthFigure, lengthTitle, typedBars } from '@/pages/live/length-field'
import { createPlayheadStore } from '@/pages/live/playhead-store'
import {
  barSecAt,
  barsForSeconds,
  clockText,
  pieceSec,
  pieceSecRange,
  secondsFigure,
  secondsShort,
  secondsWords,
  typedSeconds,
} from '@/pages/live/time-text'
import Timeline from '@/pages/live/timeline'
import Transport from '@/pages/live/transport'
import { LENGTH_SHIFT_STEP, useLengthDrag } from '@/pages/live/use-length-drag'
import { createValueStore } from '@/pages/live/value-store'
import ZoomedTimeline from '@/pages/live/zoomed-timeline'

import { undescribedControls } from './info-coverage'

afterEach(() => {
  cleanup()
  vi.useRealTimers()
  // How the field is read and its signature are the module's own: the next test starts from a new piece's.
  setFieldTime('time', DEFAULT_SIGNATURE)
})

function infoOf(testId: string) {
  return resolveInfo(screen.getByTestId(testId), document.body)
}

describe('Length, above the ruler', () => {
  function field(bars = 16, bpm = 120) {
    const onChange = vi.fn()
    const onDuplicate = vi.fn()
    const view = render(<LengthField bars={bars} bpm={bpm} onChange={onChange} onDuplicate={onDuplicate} />)
    return { onChange, onDuplicate, view, input: screen.getByTestId('length-field') as HTMLInputElement }
  }

  it('shows the length in seconds and says what it is', () => {
    const { input, view } = field()
    expect(input.value).toBe('32')
    // The unit stands after the number.
    expect(screen.getByRole('group', { name: 'Length' }).textContent).toBe('LengthsDouble')
    expect(input.closest('[title]')?.getAttribute('title')).toBe(lengthTitle(16, 120))
    expect(lengthTitle(16, 120)).toContain('32 seconds long, 2 to 512')
    expect(infoOf('length-field')).toMatchObject({ title: 'Length', text: expect.stringContaining('32 seconds now, 2 to 512') })
    expect(infoOf('length-field')?.text).not.toMatch(/\bbars?\b|\bbeats?\b/)
    expect(lengthTitle(16, 120)).not.toMatch(/\bbars?\b|\bbeats?\b/)
    expect(undescribedControls(view.container)).toEqual([])
  })

  it('reads whole seconds when they are whole, and to a tenth when they are not', () => {
    // Twenty bars at 98 bpm are 48.98 s.
    expect(field(20, 98).input.value).toBe('49')
    cleanup()
    // Twenty one are 51.43 s.
    expect(field(21, 98).input.value).toBe('51.4')
    cleanup()
    // Fifty are 122.45 s: from a hundred seconds up the field says whole ones, and the drag writes them so.
    const long = field(50, 98).input
    expect(long.value).toBe('122')
    expect(long.getAttribute('data-drag-decimals')).toBe('0')
    expect([99.9, 100, 122.45, 1228.8].map(lengthFigure)).toEqual(['99.9', '100', '122', '1229'])
    cleanup()
    // The field is as wide as its figures, and makes room for no more than five: the row has none to give.
    const typing = field(16, 120).input
    const figures = () => typing.parentElement?.style.getPropertyValue('--lm-figure-chars')
    expect(figures()).toBe('2')
    fireEvent.change(typing, { target: { value: '25:36.5' } })
    expect(figures()).toBe('5')
    cleanup()
    expect(field(1, 98).input.value).toBe('2.4')
    cleanup()
    expect(field(16, 60).input.value).toBe('64')
    cleanup()
    // The longest piece at the slowest tempo still fits its field.
    const longest = field(MAX_BARS, 40)
    expect(longest.input.value).toBe('1536')
    expect(longest.input.parentElement?.style.getPropertyValue('--lm-figure-chars')).toBe('4')
  })

  it('sets a length only when it is finished: on Return, or when the field is left', () => {
    const { input, onChange } = field()
    fireEvent.change(input, { target: { value: '6' } })
    fireEvent.change(input, { target: { value: '64' } })
    // "6" on the way to "64" cut nothing off.
    expect(onChange).not.toHaveBeenCalled()
    expect(input.value).toBe('64')
    input.focus()
    fireEvent.keyDown(input, { key: 'Enter' })
    expect(onChange).toHaveBeenCalledTimes(1)
    expect(onChange).toHaveBeenCalledWith(32)

    fireEvent.change(input, { target: { value: '16' } })
    fireEvent.blur(input)
    expect(onChange).toHaveBeenLastCalledWith(8)
  })

  it('takes the nearest length the piece can have, and then shows that one', () => {
    function Piece() {
      const [bars, setBars] = useState(16)
      return <LengthField bars={bars} bpm={120} onChange={setBars} onDuplicate={() => {}} />
    }
    render(<Piece />)
    const input = screen.getByTestId('length-field') as HTMLInputElement
    // 45 seconds is between 22 bars and 23: the piece takes 23, and says 46.
    fireEvent.change(input, { target: { value: '45' } })
    fireEvent.blur(input)
    expect(input.dataset.bars).toBe('23')
    expect(input.value).toBe('46')
    // 44.9 is nearer 22.
    fireEvent.change(input, { target: { value: '44.9' } })
    fireEvent.blur(input)
    expect(input.value).toBe('44')
    // A clock is a length too.
    fireEvent.change(input, { target: { value: '1:30' } })
    fireEvent.blur(input)
    expect(input.dataset.bars).toBe('45')
    expect(input.value).toBe('90')
  })

  it('takes the nearest whole bars at a tempo where a bar is no round number of seconds', () => {
    const { input, onChange } = field(20, 98)
    fireEvent.change(input, { target: { value: '60' } })
    fireEvent.blur(input)
    // 60 s / 2.449 s is 24.5 bars: 25 of them, 61.2 s.
    expect(onChange).toHaveBeenLastCalledWith(25)
    expect(barsForSeconds(60, 98)).toBe(25)
    onChange.mockClear()
    // What the field shows, typed back, is the length it is: nothing changes.
    fireEvent.change(input, { target: { value: '49' } })
    fireEvent.blur(input)
    expect(onChange).not.toHaveBeenCalled()
  })

  it('takes figures, a point or one comma for it, and a colon only, keeps a length inside one bar to 256, and leaves the piece alone when nothing changed', () => {
    const { input, onChange } = field()
    fireEvent.change(input, { target: { value: '9x9 seconds' } })
    expect(input.value).toBe('99')
    // A comma is the decimal key of many keyboards: dropped, 45,5 was 455 seconds.
    fireEvent.change(input, { target: { value: '45,5' } })
    expect(input.value).toBe('45,5')
    fireEvent.blur(input)
    expect(onChange).toHaveBeenLastCalledWith(barsForSeconds(45.5, 120))
    expect(barsForSeconds(45.5, 120)).not.toBe(barsForSeconds(455, 120))
    // Beside a point, or more than one, a comma goes as any other sign does, as before.
    fireEvent.change(input, { target: { value: '1,234.5' } })
    expect(input.value).toBe('1234.5')
    fireEvent.change(input, { target: { value: '1,2,3' } })
    expect(input.value).toBe('123')
    fireEvent.change(input, { target: { value: '9999' } })
    fireEvent.blur(input)
    expect(onChange).toHaveBeenLastCalledWith(MAX_BARS)
    fireEvent.change(input, { target: { value: '0' } })
    fireEvent.blur(input)
    expect(onChange).toHaveBeenLastCalledWith(1)

    onChange.mockClear()
    fireEvent.change(input, { target: { value: '' } })
    fireEvent.blur(input)
    fireEvent.change(input, { target: { value: '32' } })
    fireEvent.blur(input)
    // Nothing that reads as a length sets none.
    fireEvent.change(input, { target: { value: '1:2:3' } })
    fireEvent.blur(input)
    fireEvent.change(input, { target: { value: '..' } })
    fireEvent.blur(input)
    fireEvent.focus(input)
    fireEvent.blur(input)
    expect(onChange).not.toHaveBeenCalled()
    expect(input.value).toBe('32')
  })

  it('drops what was typed on Escape', async () => {
    const { input, onChange } = field()
    input.focus()
    fireEvent.change(input, { target: { value: '4' } })
    fireEvent.keyDown(input, { key: 'Escape' })
    await act(async () => {})
    expect(input.value).toBe('32')
    expect(document.activeElement).not.toBe(input)
    expect(onChange).not.toHaveBeenCalled()
  })

  it('steps with the arrow keys, at once: a bar\'s worth of seconds, or four with Shift', () => {
    const { input, onChange } = field()
    fireEvent.keyDown(input, { key: 'ArrowUp' })
    expect(onChange).toHaveBeenLastCalledWith(17)
    fireEvent.keyDown(input, { key: 'ArrowDown', shiftKey: true })
    expect(onChange).toHaveBeenLastCalledWith(16 - LENGTH_SHIFT_STEP)
    expect(infoOf('length-field')?.text).toContain('The arrow keys step it by 2 s (Shift for 8 s)')
    cleanup()
    const top = field(MAX_BARS)
    fireEvent.keyDown(top.input, { key: 'ArrowUp' })
    expect(top.onChange).not.toHaveBeenCalled()
  })

  it('asks to be dragged by a bar\'s worth of seconds, written to a tenth', () => {
    const { input } = field(20, 98)
    expect(input.hasAttribute('data-number-drag')).toBe(true)
    expect(Number(input.getAttribute('data-drag-step'))).toBeCloseTo(240 / 98, 10)
    expect(Number(input.getAttribute('min'))).toBeCloseTo(240 / 98, 10)
    expect(Number(input.getAttribute('max'))).toBeCloseTo((MAX_BARS * 240) / 98, 8)
    expect(input.getAttribute('data-drag-decimals')).toBe('1')
    expect(input.getAttribute('data-drag-px')).toBe('6')
  })

  it('duplicates the loop on Double, and holds it where twice the length is past the longest piece', () => {
    const { onDuplicate } = field(16)
    const double = screen.getByTestId('length-double') as HTMLButtonElement
    expect(double.textContent).toBe('Double')
    expect(double.title).toBe(doubleTitle(16, 120))
    expect(double.title).toContain('64 seconds')
    expect(double.title).not.toMatch(/\bbars?\b/)
    fireEvent.click(double)
    expect(onDuplicate).toHaveBeenCalledTimes(1)
    expect(infoOf('length-double')).toMatchObject({ title: 'Duplicate the loop', text: expect.stringContaining('64 seconds') })
    cleanup()

    const long = field(129)
    const held = screen.getByTestId('length-double') as HTMLButtonElement
    expect(held.disabled).toBe(true)
    expect(held.title).toContain('twice 258 seconds is past the 512')
    expect(infoOf('length-double')?.text).toContain('Held now: a piece can be 512 seconds at most')
    expect(undescribedControls(long.view.container)).toEqual([])
    cleanup()
    field(128)
    expect((screen.getByTestId('length-double') as HTMLButtonElement).disabled).toBe(false)
  })
})

describe('Length, in a piece read by BPM', () => {
  function field(bars = 16, bpm = 120) {
    const onChange = vi.fn()
    const onDuplicate = vi.fn()
    const view = render(<LengthField bars={bars} bpm={bpm} byTempo onChange={onChange} onDuplicate={onDuplicate} />)
    return { onChange, onDuplicate, view, input: screen.getByTestId('length-field') as HTMLInputElement }
  }

  it('is called Bars, shows the count of bars and says what it is', () => {
    const { input, view } = field()
    expect(input.value).toBe('16')
    // No unit stands after the number: the name before it says what it counts, and the row has no room for both.
    expect(screen.getByRole('group', { name: 'Bars' })).toBeTruthy()
    expect(screen.queryByRole('group', { name: 'Length' })).toBeNull()
    expect(input.parentElement?.textContent).toBe('')
    expect(input.getAttribute('aria-label')).toBe('Length in bars')
    expect(input.parentElement?.getAttribute('title')).toBe(lengthTitle(16, 120, true))
    expect(lengthTitle(16, 120, true)).toContain('16 bars long, 1 to 256')
    expect(lengthTitle(16, 120, true)).toContain('Type a count of bars and press Return')
    expect(lengthTitle(16, 120, true)).not.toMatch(/\bseconds?\b/)
    expect(infoOf('length-field')).toMatchObject({ title: 'Length', text: expect.stringContaining('16 bars now, 1 to 256') })
    expect(infoOf('length-field')?.text).toContain('Type a count of bars and press Return')
    expect(infoOf('length-field')?.text).not.toMatch(/\bseconds?\b/)
    expect(undescribedControls(view.container)).toEqual([])
  })

  it('says the same bars whatever the tempo is', () => {
    expect(field(20, 98).input.value).toBe('20')
    cleanup()
    expect(field(1, 98).input.value).toBe('1')
    expect(lengthTitle(1, 98, true)).toContain('1 bar long')
    cleanup()
    // The longest piece fits its field.
    const longest = field(MAX_BARS, 40)
    expect(longest.input.value).toBe('256')
    expect(longest.input.parentElement?.style.getPropertyValue('--lm-figure-chars')).toBe('3')
  })

  it('sets a count of bars only when it is finished: on Return, or when the field is left', () => {
    const { input, onChange } = field()
    fireEvent.change(input, { target: { value: '2' } })
    fireEvent.change(input, { target: { value: '24' } })
    // "2" on the way to "24" cut nothing off.
    expect(onChange).not.toHaveBeenCalled()
    expect(input.value).toBe('24')
    input.focus()
    fireEvent.keyDown(input, { key: 'Enter' })
    expect(onChange).toHaveBeenCalledTimes(1)
    expect(onChange).toHaveBeenCalledWith(24)

    fireEvent.change(input, { target: { value: '8' } })
    fireEvent.blur(input)
    expect(onChange).toHaveBeenLastCalledWith(8)
  })

  it('takes whole figures only, keeps a count inside one bar to the most there can be, and leaves the piece alone when nothing changed', () => {
    const { input, onChange } = field()
    fireEvent.change(input, { target: { value: '2x4 bars' } })
    expect(input.value).toBe('24')
    // No point and no colon: half a bar is no length, and neither is a clock.
    fireEvent.change(input, { target: { value: '1:30.5' } })
    expect(input.value).toBe('1305')
    fireEvent.blur(input)
    expect(onChange).toHaveBeenLastCalledWith(maxBars())
    expect(maxBars()).toBe(MAX_BARS)
    fireEvent.change(input, { target: { value: '9999' } })
    fireEvent.blur(input)
    expect(onChange).toHaveBeenLastCalledWith(MAX_BARS)
    fireEvent.change(input, { target: { value: '0' } })
    fireEvent.blur(input)
    expect(onChange).toHaveBeenLastCalledWith(1)

    onChange.mockClear()
    fireEvent.change(input, { target: { value: '' } })
    fireEvent.blur(input)
    fireEvent.change(input, { target: { value: '16' } })
    fireEvent.blur(input)
    fireEvent.change(input, { target: { value: '016' } })
    fireEvent.blur(input)
    fireEvent.focus(input)
    fireEvent.blur(input)
    expect(onChange).not.toHaveBeenCalled()
    expect(input.value).toBe('16')
  })

  it('reads what is typed as a whole count of bars, and nothing else', () => {
    expect(typedBars('24')).toBe(24)
    expect(typedBars(' 8 ')).toBe(8)
    for (const text of ['', ' ', '2.5', '2,5', '1:30', 'x', '-4', '4 bars']) expect(typedBars(text), text).toBeNaN()
  })

  it('takes as many bars as a piece in three four can be, which is more than in four four', () => {
    // The field's signature is the module's own, as the piece sets it: put back after each test.
    setFieldTime('bpm', { beats: 3, unit: 4 })
    expect(maxBars()).toBe(341)
    const { input, onChange } = field()
    expect(Number(input.getAttribute('max'))).toBe(341)
    expect(lengthTitle(16, 120, true)).toContain('16 bars long, 1 to 341')
    fireEvent.change(input, { target: { value: '300' } })
    fireEvent.blur(input)
    expect(onChange).toHaveBeenLastCalledWith(300)
    fireEvent.change(input, { target: { value: '9999' } })
    fireEvent.blur(input)
    expect(onChange).toHaveBeenLastCalledWith(341)
    // Twice 170 bars still fits; twice 171 does not.
    expect(doubleTitle(170, 120, true)).toContain('Duplicate the loop: 340 bars')
    expect(doubleTitle(171, 120, true)).toContain('twice 171 bars is past the 341 a piece can be')
  })

  it('drops what was typed on Escape', async () => {
    const { input, onChange } = field()
    input.focus()
    fireEvent.change(input, { target: { value: '4' } })
    fireEvent.keyDown(input, { key: 'Escape' })
    await act(async () => {})
    expect(input.value).toBe('16')
    expect(document.activeElement).not.toBe(input)
    expect(onChange).not.toHaveBeenCalled()
  })

  it('steps with the arrow keys, at once: a bar, or four with Shift', () => {
    const { input, onChange } = field()
    fireEvent.keyDown(input, { key: 'ArrowUp' })
    expect(onChange).toHaveBeenLastCalledWith(17)
    fireEvent.keyDown(input, { key: 'ArrowDown' })
    expect(onChange).toHaveBeenLastCalledWith(15)
    fireEvent.keyDown(input, { key: 'ArrowDown', shiftKey: true })
    expect(onChange).toHaveBeenLastCalledWith(16 - LENGTH_SHIFT_STEP)
    expect(infoOf('length-field')?.text).toContain(`The arrow keys step it by a bar (Shift for ${LENGTH_SHIFT_STEP})`)
    cleanup()
    const top = field(MAX_BARS)
    fireEvent.keyDown(top.input, { key: 'ArrowUp' })
    expect(top.onChange).not.toHaveBeenCalled()
    cleanup()
    const foot = field(1)
    fireEvent.keyDown(foot.input, { key: 'ArrowDown' })
    expect(foot.onChange).not.toHaveBeenCalled()
  })

  it('asks to be dragged by a bar, written whole', () => {
    const { input } = field(20, 98)
    expect(input.hasAttribute('data-number-drag')).toBe(true)
    expect(input.getAttribute('data-drag-step')).toBe('1')
    expect(input.getAttribute('min')).toBe('1')
    expect(input.getAttribute('max')).toBe(String(MAX_BARS))
    expect(input.getAttribute('data-drag-decimals')).toBe('0')
    expect(input.getAttribute('data-drag-px')).toBe('6')
  })

  it('duplicates the loop on Double, and says in bars what that comes to and why it is held', () => {
    const { onDuplicate } = field(16)
    const double = screen.getByTestId('length-double') as HTMLButtonElement
    expect(double.title).toBe(doubleTitle(16, 120, true))
    expect(double.title).toContain('Duplicate the loop: 32 bars,')
    expect(double.title).not.toMatch(/\bseconds\b/)
    fireEvent.click(double)
    expect(onDuplicate).toHaveBeenCalledTimes(1)
    expect(infoOf('length-double')).toMatchObject({ title: 'Duplicate the loop', text: expect.stringContaining('twice as long, 32 bars,') })
    cleanup()

    const long = field(129)
    const held = screen.getByTestId('length-double') as HTMLButtonElement
    expect(held.disabled).toBe(true)
    expect(held.title).toContain('twice 129 bars is past the 256 a piece can be')
    expect(infoOf('length-double')?.text).toContain('Held now: a piece can be 256 bars at most')
    expect(undescribedControls(long.view.container)).toEqual([])
    cleanup()
    field(128)
    expect((screen.getByTestId('length-double') as HTMLButtonElement).disabled).toBe(false)
  })
})

describe('How a length reads', () => {
  it('is seconds: a figure, with its unit, in words and as a clock', () => {
    expect([32, 48.98, 51.43, 2.449, 0.5].map(secondsFigure)).toEqual(['32', '49', '51.4', '2.4', '0.5'])
    expect(secondsShort(8.5)).toBe('8.5 s')
    expect([32, 1, 8.5].map(secondsWords)).toEqual(['32 seconds', '1 second', '8.5 seconds'])
    expect([0, 4, 32, 60, 125, 1536].map((sec) => clockText(sec))).toEqual(['0:00', '0:04', '0:32', '1:00', '2:05', '25:36'])
    expect([2.5, 0.1, 61.2].map((sec) => clockText(sec, 1))).toEqual(['0:02.5', '0:00.1', '1:01.2'])
    expect(clockText(0.05, 2)).toBe('0:00.05')
    // A second that rounds up to the next minute carries.
    expect(clockText(59.96, 1)).toBe('1:00.0')
  })

  it('reads a typed length as seconds or as a clock, and nothing else', () => {
    expect(typedSeconds('45')).toBe(45)
    expect(typedSeconds(' 48.9 ')).toBe(48.9)
    expect(typedSeconds('45,5')).toBe(45.5)
    expect(typedSeconds('1:30,5')).toBe(90.5)
    expect(typedSeconds('1,234.5')).toBeNaN()
    expect(typedSeconds('1,2,3')).toBeNaN()
    expect(typedSeconds('.5')).toBe(0.5)
    expect(typedSeconds('1:30')).toBe(90)
    expect(typedSeconds('0:02.5')).toBe(2.5)
    for (const text of ['', '.', ':', '1:2:3', '1:', 'x', '4..5']) expect(typedSeconds(text)).toBeNaN()
  })

  it('works a piece out from its bars and the tempo it is handed', () => {
    expect(pieceSec(16, 120)).toBe(32)
    expect(pieceSec(20, 98)).toBeCloseTo(48.98, 2)
    expect(barSecAt(120)).toBe(2)
    expect(pieceSecRange(120)).toEqual({ min: 2, max: 512 })
    expect(barsForSeconds(45, 120)).toBe(23)
    expect(barsForSeconds(0, 120)).toBe(1)
    expect(barsForSeconds(1e6, 120)).toBe(MAX_BARS)
  })
})

describe('The loop brace on the ruler', () => {
  function timeline(overrides: Partial<ComponentProps<typeof Timeline>> = {}) {
    const props: ComponentProps<typeof Timeline> = {
      regions: [],
      clipFades: new Map(),
      sampleInfo: new Map(),
      brushColours: new Map(),
      tool: 'select',
      brush: { sampleId: 1, name: 'pad', url: '/u', rows: 2 },
      selectedId: null,
      depth: 1,
      playhead: createPlayheadStore(),
      startSec: 0,
      onSeek: vi.fn(),
      zoom: 1,
      onZoomChange: vi.fn(),
      follow: false,
      playing: false,
      onFollowHold: vi.fn(),
      onDropSample: vi.fn(),
      onClipAdd: vi.fn(),
      onClipChange: vi.fn(),
      onClipRemove: vi.fn(),
      onErase: vi.fn(),
      onGestureStart: vi.fn(),
      onGestureEnd: vi.fn(),
      onSelect: vi.fn(),
      onPaintStart: vi.fn(),
      onPaintEnd: vi.fn(),
      onBarsChange: vi.fn(),
      ...overrides,
    }
    return { props, view: render(<Timeline {...props} />) }
  }

  it('is drawn anew by each step of a zoom that a store holds, with nothing around it rendered', () => {
    const { props, view } = timeline()
    view.unmount()
    const zoom = createValueStore(1)
    const drawn = render(<ZoomedTimeline {...props} zoom={zoom} />)
    const held = () => drawn.container.querySelector('[data-zoom]')?.getAttribute('data-zoom')
    expect(held()).toBe('1')
    act(() => zoom.set(4))
    expect(held()).toBe('4')
    act(() => zoom.set(2))
    expect(held()).toBe('2')
  })

  it('is as long as the piece, and lit while the loop is on', () => {
    const { props, view } = timeline({ bars: 24 })
    const brace = screen.getByTestId('loop-brace')
    expect(brace.dataset.bars).toBe('24')
    expect(brace.dataset.lit).toBe('true')
    expect(brace.className).toContain('border-al-accent')
    view.rerender(<Timeline {...props} loopEnabled={false} />)
    expect(screen.getByTestId('loop-brace').dataset.lit).toBe('false')
    expect(screen.getByTestId('loop-brace').className).not.toContain('border-al-accent')
  })

  describe('around a part of the piece', () => {
    // jsdom lays nothing out, and a brace around a part is drawn to scale: the pane is 800 px for the 32 s of
    // sixteen bars, 25 px a second.
    let width: { mockRestore: () => void }
    beforeEach(() => {
      width = vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(800)
    })
    afterEach(() => width.mockRestore())

    const BRACE = { startSec: 8, endSec: 12 }
    const part = () => screen.getByTestId('loop-brace-part')
    const shades = () => screen.queryAllByTestId('loop-outside')

    it('is not drawn while the loop is the whole piece: the one brace is lit, and nothing is shaded', () => {
      const { props, view } = timeline()
      expect(screen.getByTestId('loop-brace').dataset.lit).toBe('true')
      expect(screen.queryByTestId('loop-brace-part')).toBeNull()
      expect(shades()).toEqual([])
      // Said outright, no brace is the same as none handed in.
      view.rerender(<Timeline {...props} brace={null} />)
      expect(screen.queryByTestId('loop-brace-part')).toBeNull()
      expect(shades()).toEqual([])
    })

    it('is lit in place of the whole piece\'s brace while the loop is on, from its start to its end, with the field outside it shaded', () => {
      const { view } = timeline({ brace: BRACE })
      expect(part().dataset.lit).toBe('true')
      expect(part().dataset.from).toBe('8')
      expect(part().dataset.to).toBe('12')
      expect(part().className).toContain('border-al-accent')
      expect([part().style.left, part().style.width]).toEqual(['200px', '100px'])
      // The whole piece's brace is still there, grey: the loop does not come round on it.
      const whole = screen.getByTestId('loop-brace')
      expect(whole.dataset.lit).toBe('false')
      expect(whole.className).not.toContain('border-al-accent')
      expect(shades().map((shade) => [shade.dataset.side, shade.style.left, shade.style.width])).toEqual([
        ['before', '0px', '200px'],
        ['after', '300px', '500px'],
      ])
      expect(infoOf('loop-brace-part')).toMatchObject({ title: 'Loop brace', text: expect.stringContaining('4 s of it: the timeline comes round on this stretch alone') })
      expect(infoOf('loop-brace-part')?.text).toContain('A click on the brace loops the whole piece again')
      // The end of the piece says which of the two braces is which.
      expect(infoOf('loop-brace-end')?.text).toContain('The grey brace along the top of the ruler is the whole piece, 32 seconds')
      expect(resolveInfo(shades()[0], document.body)).toMatchObject({ title: 'Outside the loop', text: expect.stringContaining('not heard') })
      expect(undescribedControls(view.container)).toEqual([])
    })

    it('says its ends to the millisecond, and shades one side only where it starts or ends with the piece', () => {
      const { props, view } = timeline({ brace: { startSec: 0, endSec: 2.0004 } })
      expect([part().dataset.from, part().dataset.to]).toEqual(['0', '2'])
      expect(shades().map((shade) => shade.dataset.side)).toEqual(['after'])
      view.rerender(<Timeline {...props} brace={{ startSec: 30.5, endSec: 32 }} />)
      expect([part().dataset.from, part().dataset.to]).toEqual(['30.5', '32'])
      expect(shades().map((shade) => shade.dataset.side)).toEqual(['before'])
    })

    it('waits unlit with the loop off, and shades nothing: the timeline plays through from end to end', () => {
      const { props, view } = timeline({ brace: BRACE, loopEnabled: false })
      expect(part().dataset.lit).toBe('false')
      expect(part().className).not.toContain('border-al-accent')
      expect([part().dataset.from, part().dataset.to]).toEqual(['8', '12'])
      expect(screen.getByTestId('loop-brace').dataset.lit).toBe('false')
      expect(shades()).toEqual([])
      expect(infoOf('loop-brace-part')?.text).toContain('the loop is off')
      expect(undescribedControls(view.container)).toEqual([])
      // Switched on again, it is the loop.
      view.rerender(<Timeline {...props} loopEnabled />)
      expect(part().dataset.lit).toBe('true')
      expect(shades()).toHaveLength(2)
    })

    it('asks for the whole piece again on a single click without seeking the ruler', () => {
      const onLoopWhole = vi.fn()
      const onSeek = vi.fn()
      timeline({ brace: BRACE, onLoopWhole, onSeek })
      fireEvent.click(part())
      expect(onLoopWhole).toHaveBeenCalledTimes(1)
      expect(onSeek).not.toHaveBeenCalled()
      cleanup()
      // Where the page gives it nothing to ask, a click does nothing.
      timeline({ brace: BRACE })
      expect(() => fireEvent.click(part())).not.toThrow()
      expect(part().dataset.lit).toBe('true')
    })
  })

  it('counts the ruler in time, at round seconds, to the end of a piece that is not sixteen bars', () => {
    timeline({ bars: 8 })
    const ruler = screen.getByTestId('timeline-ruler')
    const marks = [...ruler.querySelectorAll<HTMLElement>('[data-sec]')]
    // Eight bars at 120 bpm are sixteen seconds: a label on every second there is room for, and none on the end.
    expect(marks.map((mark) => mark.textContent)).toEqual(
      ['0:00', '0:01', '0:02', '0:03', '0:04', '0:05', '0:06', '0:07', '0:08', '0:09', '0:10', '0:11', '0:12', '0:13', '0:14', '0:15'],
    )
    expect(marks[4].style.left).toBe('25%')
    expect(ruler.textContent).not.toMatch(/\b1\.3\b/)
    expect(infoOf('timeline-ruler')?.text).toContain('from 0:00 to its end at 0:16')
  })

  it('draws one faint line down the field under each label of the ruler, and none between', () => {
    timeline({ bars: 16 })
    const labels = [...screen.getByTestId('timeline-ruler').querySelectorAll<HTMLElement>('[data-sec]')]
    const lines = [...screen.getByTestId('field-time-lines').querySelectorAll<HTMLElement>('[data-sec]')]
    expect(labels.map((mark) => mark.textContent).slice(0, 4)).toEqual(['0:00', '0:02', '0:04', '0:06'])
    expect(lines.map((line) => line.dataset.sec)).toEqual(labels.map((mark) => mark.dataset.sec))
    expect(lines.map((line) => line.style.left)).toEqual(labels.map((mark) => mark.style.left))
    // The field draws no columns of its own: no beat lines and no bar lines.
    expect(screen.getByTestId('timeline-surface').className).not.toContain('lm-field--major-cols')
  })

  it('has no bar ruler and no grid while the piece is read by time, said or left unsaid', () => {
    const { props, view } = timeline({ bars: 16 })
    expect(screen.queryByTestId('bar-ruler-marks')).toBeNull()
    expect(screen.queryByTestId('field-grid-lines')).toBeNull()
    view.rerender(<Timeline {...props} time={{ by: 'time', signature: { beats: 3, unit: 4 } }} grid={{ step: '1/8', triplet: false, snap: true }} />)
    expect(screen.queryByTestId('bar-ruler-marks')).toBeNull()
    expect(screen.queryByTestId('field-grid-lines')).toBeNull()
    expect(screen.getByTestId('field-time-lines')).toBeTruthy()
    expect(infoOf('timeline-ruler')?.title).toBe('Time ruler')
  })

  it('counts the ruler in bars and draws the lines of the grid, in the clock\'s place, once the piece is read by BPM', () => {
    setFieldTime('bpm', DEFAULT_SIGNATURE)
    timeline({ bars: 16, time: { by: 'bpm', signature: DEFAULT_SIGNATURE }, grid: { step: '1/4', triplet: false, snap: true } })
    const ruler = screen.getByTestId('timeline-ruler')
    // No clock on the ruler, and no time lines down the field.
    expect(ruler.querySelectorAll('[data-sec]')).toHaveLength(0)
    expect(screen.queryByTestId('field-time-lines')).toBeNull()
    const marks = [...screen.getByTestId('bar-ruler-marks').querySelectorAll<HTMLElement>('[data-beat]')]
    // Sixteen bars of four: a mark at each bar line, named by its bar, and none on the end.
    expect(marks.map((mark) => mark.dataset.beat)).toEqual(Array.from({ length: 16 }, (_, bar) => String(bar * 4)))
    expect(marks.map((mark) => mark.textContent)).toEqual(Array.from({ length: 16 }, (_, bar) => String(bar + 1)))
    expect(marks[4].style.left).toBe('25%')
    expect(infoOf('timeline-ruler')).toMatchObject({ title: 'Bar ruler', text: expect.stringContaining('16 bars of 4/4') })

    const grid = screen.getByTestId('field-grid-lines')
    expect(grid.dataset.grid).toBe('1/4')
    expect(grid.dataset.stepBeats).toBe('1')
    const lines = [...grid.querySelectorAll<HTMLElement>('[data-beat]')]
    // A line on every beat, the first of each four a bar line.
    expect(lines).toHaveLength(64)
    expect(lines.filter((line) => line.hasAttribute('data-bar')).map((line) => line.dataset.beat)).toEqual(
      marks.map((mark) => mark.dataset.beat),
    )
    // The end of the brace says the length in bars.
    expect(screen.getByTestId('loop-brace-end').getAttribute('aria-valuetext')).toBe('16 bars')
  })

  it('draws every third line of a quarter-note grid as a bar line in three four', () => {
    const waltz = { beats: 3, unit: 4 }
    setFieldTime('bpm', waltz)
    timeline({ bars: 16, time: { by: 'bpm', signature: waltz }, grid: { step: '1/4', triplet: false, snap: true } })
    const lines = [...screen.getByTestId('field-grid-lines').querySelectorAll<HTMLElement>('[data-beat]')]
    // Sixteen bars of three are forty eight beats.
    expect(lines.map((line) => line.dataset.beat)).toEqual(Array.from({ length: 48 }, (_, beat) => String(beat)))
    expect(lines.map((line) => line.hasAttribute('data-bar'))).toEqual(Array.from({ length: 48 }, (_, beat) => beat % 3 === 0))
    // The ruler's bars are the same lines.
    const marks = [...screen.getByTestId('bar-ruler-marks').querySelectorAll<HTMLElement>('[data-beat]')]
    expect(marks.map((mark) => mark.dataset.beat)).toEqual(Array.from({ length: 16 }, (_, bar) => String(bar * 3)))
    expect(marks[marks.length - 1].textContent).toBe('16')
    expect(infoOf('timeline-ruler')?.text).toContain('16 bars of 3/4')
  })

  it('has an end that says its length and steps with the arrow keys', () => {
    const { props, view } = timeline({ bars: 16 })
    const end = screen.getByTestId('loop-brace-end')
    expect(end.getAttribute('role')).toBe('slider')
    expect(end.getAttribute('aria-valuenow')).toBe('16')
    expect(end.getAttribute('aria-valuetext')).toBe('32 seconds')
    expect(end.getAttribute('title')).toBe('The piece is 32 seconds long: drag to make it longer or shorter')
    expect(infoOf('loop-brace-end')).toMatchObject({ title: 'Loop brace', text: expect.stringContaining('the whole piece, 32 seconds') })
    expect(infoOf('loop-brace-end')?.text).toContain('the arrow keys step it by 2 s, Shift by 8 s')
    expect(infoOf('loop-brace-end')?.text).not.toMatch(/\bbars?\b|\bbeats?\b/)
    fireEvent.keyDown(end, { key: 'ArrowRight' })
    expect(props.onBarsChange).toHaveBeenLastCalledWith(17)
    fireEvent.keyDown(end, { key: 'ArrowLeft', shiftKey: true })
    expect(props.onBarsChange).toHaveBeenLastCalledWith(12)
    // A shortcut that happens to hold an arrow is not a step.
    fireEvent.keyDown(end, { key: 'ArrowRight', metaKey: true })
    expect(props.onBarsChange).toHaveBeenCalledTimes(2)
    expect(undescribedControls(view.container)).toEqual([])
  })

  it('brings the zoom back to what a piece made shorter allows', () => {
    const { props, view } = timeline({ bars: 64, zoom: 64 })
    expect(props.onZoomChange).not.toHaveBeenCalled()
    view.rerender(<Timeline {...props} bars={20} />)
    expect(props.onZoomChange).toHaveBeenLastCalledWith(20)
  })

  it('leaves the zoom alone while the end is held, and brings it back when the end is let go', () => {
    const width = vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(800)
    try {
      const { props, view } = timeline({ bars: 64, zoom: 64 })
      const end = screen.getByTestId('loop-brace-end')
      fireEvent.pointerDown(end, { button: 0, pointerId: 1, clientX: 800 })
      fireEvent.pointerMove(end, { pointerId: 1, clientX: 700 })
      expect(props.onGestureStart).toHaveBeenCalledTimes(1)
      // The piece gets shorter under the pointer, bar by bar: the scale stands still.
      view.rerender(<Timeline {...props} bars={40} />)
      view.rerender(<Timeline {...props} bars={20} />)
      expect(props.onZoomChange).not.toHaveBeenCalled()
      fireEvent.pointerUp(end, { pointerId: 1, clientX: 700 })
      expect(props.onGestureEnd).toHaveBeenCalledTimes(1)
      expect(props.onZoomChange).toHaveBeenCalledTimes(1)
      expect(props.onZoomChange).toHaveBeenLastCalledWith(20)
    } finally {
      width.mockRestore()
    }
  })

  it('leaves the pane where it is when a key zooms while the end is held: the zoom waits for the end to be let go', () => {
    const width = vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(800)
    try {
      const { props, view } = timeline({ bars: 16, zoom: 4 })
      const pane = screen.getByTestId('timeline-view')
      pane.scrollLeft = 1000
      fireEvent.scroll(pane)
      const end = screen.getByTestId('loop-brace-end')
      fireEvent.pointerDown(end, { button: 0, pointerId: 1, clientX: 700 })
      fireEvent.pointerMove(end, { pointerId: 1, clientX: 600 })
      expect(props.onGestureStart).toHaveBeenCalledTimes(1)
      expect(pane.scrollLeft).toBe(1000)
      // The zoom key, with the button still down: the page hands the field its new zoom.
      view.rerender(<Timeline {...props} zoom={8} />)
      expect(pane.scrollLeft).toBe(1000)
      fireEvent.pointerUp(end, { pointerId: 1, clientX: 600 })
      expect(props.onGestureEnd).toHaveBeenCalledTimes(1)
    } finally {
      width.mockRestore()
    }
  })

  it('makes following wait where the end is let go, zoomed in, as after a scroll', () => {
    const width = vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(800)
    try {
      const drag = (zoom: number) => {
        const { props, view } = timeline({ bars: 16, zoom })
        const end = screen.getByTestId('loop-brace-end')
        fireEvent.pointerDown(end, { button: 0, pointerId: 1, clientX: 800 })
        fireEvent.pointerMove(end, { pointerId: 1, clientX: 700 })
        // Stopped, taking hold of the end is an edit, which the page lets following run through.
        expect(props.onFollowHold).toHaveBeenLastCalledWith('edit')
        fireEvent.pointerUp(end, { pointerId: 1, clientX: 700 })
        expect(props.onGestureEnd).toHaveBeenCalledTimes(1)
        view.unmount()
        return props.onFollowHold
      }
      expect(drag(4)).toHaveBeenLastCalledWith('scroll')
      // With the whole piece in the pane following has nowhere to go: nothing to wait for.
      expect(drag(1)).not.toHaveBeenCalledWith('scroll')
    } finally {
      width.mockRestore()
    }
  })

  it('brings an end let go past the pane\'s right edge to that edge', () => {
    // The pane is 800 px across and, four times in, the loop 3,200: a bar is 200 px.
    const width = vi
      .spyOn(HTMLElement.prototype, 'clientWidth', 'get')
      .mockImplementation(function (this: HTMLElement) {
        return this.dataset.testid === 'timeline-view' ? 800 : 3200
      })
    try {
      const { props, view } = timeline({ bars: 16, zoom: 4 })
      const pane = screen.getByTestId('timeline-view')
      const end = screen.getByTestId('loop-brace-end')
      fireEvent.pointerDown(end, { button: 0, pointerId: 1, clientX: 790 })
      fireEvent.pointerMove(end, { pointerId: 1, clientX: 770 })
      // A bar longer under the pointer, and its end 27 px past the pane's right edge.
      view.rerender(<Timeline {...props} bars={17} />)
      pane.scrollLeft = 3400 - 827
      fireEvent.pointerUp(end, { pointerId: 1, clientX: 770 })
      expect(props.onGestureEnd).toHaveBeenCalledTimes(1)
      // Fitted again, the end of the loop is at the pane's right edge, not 27 px past it.
      expect(pane.scrollLeft).toBe(3200 - 800)
    } finally {
      width.mockRestore()
    }
  })

  it('lets go of an end that focus mode takes away while it is held, and has it to take hold of again afterwards', () => {
    const width = vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(800)
    try {
      const { props, view } = timeline({ bars: 64, zoom: 64 })
      const end = screen.getByTestId('loop-brace-end')
      fireEvent.pointerDown(end, { button: 0, pointerId: 1, clientX: 800 })
      fireEvent.pointerMove(end, { pointerId: 1, clientX: 700 })
      expect(props.onGestureStart).toHaveBeenCalledTimes(1)
      view.rerender(<Timeline {...props} bars={40} />)
      // Focus mode from its key, with the button still down: the brace has no end there, so no pointer is let go of it.
      view.rerender(<Timeline {...props} bars={40} focus />)
      expect(screen.queryByTestId('loop-brace-end')).toBeNull()
      // The edit ends, and the field is fitted to the piece again, as when the end is let go.
      expect(props.onGestureEnd).toHaveBeenCalledTimes(1)
      expect(props.onZoomChange).toHaveBeenLastCalledWith(40)

      // Out of focus mode the end is there again, and takes a new press.
      view.rerender(<Timeline {...props} bars={40} />)
      const again = screen.getByTestId('loop-brace-end')
      fireEvent.pointerDown(again, { button: 0, pointerId: 1, clientX: 800 })
      fireEvent.pointerMove(again, { pointerId: 1, clientX: 700 })
      expect(props.onGestureStart).toHaveBeenCalledTimes(2)
      fireEvent.pointerUp(again, { pointerId: 1, clientX: 700 })
      expect(props.onGestureEnd).toHaveBeenCalledTimes(2)
    } finally {
      width.mockRestore()
    }
  })

  it('has no end to take hold of where the length cannot be changed', () => {
    timeline({ onBarsChange: undefined })
    expect(screen.getByTestId('loop-brace')).toBeTruthy()
    expect(screen.queryByTestId('loop-brace-end')).toBeNull()
  })
})

describe('The zoom buttons in a piece of another length', () => {
  function bar(bars: number, zoom: number) {
    const onZoomChange = vi.fn()
    const store = createValueStore(zoom)
    render(
      <Transport
        transport="stopped"
        playhead={createPlayheadStore()}
        loopEnabled
        onTransportChange={vi.fn()}
        onLoopEnabledChange={vi.fn()}
        bars={bars}
        zoom={store}
        onZoomChange={onZoomChange}
      />,
    )
    return { onZoomChange, store, zoomIn: screen.getByTestId('zoom-in') as HTMLButtonElement }
  }

  it('follow the zoom a store holds', () => {
    const { store, zoomIn, onZoomChange } = bar(16, 2)
    expect(zoomIn.disabled).toBe(false)
    const readout = screen.getByTestId('zoom-readout')
    expect(readout.textContent).toContain('2')
    act(() => store.set(16))
    expect(readout.textContent).toContain('16')
    expect(zoomIn.disabled).toBe(true)
    fireEvent.click(screen.getByTestId('zoom-out'))
    expect(onZoomChange).toHaveBeenLastCalledWith(8)
  })

  it('zoom in as far as one bar of a long piece, and say how far that is', () => {
    const { onZoomChange, zoomIn } = bar(64, 16)
    // Sixteen times is where sixteen bars stop; sixty four bars go on.
    expect(zoomIn.disabled).toBe(false)
    expect(infoOf('zoom-in')?.text).toContain('up to 64×')
    expect(infoOf('zoom-readout')?.text).toContain('up to 64×')
    fireEvent.click(zoomIn)
    expect(onZoomChange).toHaveBeenLastCalledWith(32)
    cleanup()
    const most = bar(64, 64)
    expect(most.zoomIn.disabled).toBe(true)
    expect(infoOf('zoom-in')?.text).toContain('as far as it goes, 64×')
  })

  it('stop at sixteen times in a piece of sixteen bars or fewer', () => {
    expect(bar(16, 16).zoomIn.disabled).toBe(true)
    cleanup()
    expect(bar(4, 16).zoomIn.disabled).toBe(true)
    cleanup()
    expect(bar(4, 8).zoomIn.disabled).toBe(false)
  })

  it('stand in one group of their own, so a bar that wraps takes the three to its next row together', () => {
    const group = bar(16, 2).zoomIn.parentElement as HTMLElement
    expect([...group.children].map((cell) => (cell as HTMLElement).dataset.testid)).toEqual([
      'zoom-out',
      'zoom-readout',
      'zoom-in',
    ])
    expect(group.className).toContain('shrink-0')
  })
})

describe('The playhead readout of a piece read by BPM', () => {
  function bar(overrides: Partial<ComponentProps<typeof Transport>> = {}) {
    const playhead = createPlayheadStore(0)
    render(
      <Transport
        transport="playing"
        playhead={playhead}
        loopEnabled
        onTransportChange={vi.fn()}
        onLoopEnabledChange={vi.fn()}
        bpm={120}
        bars={16}
        signature={{ beats: 4, unit: 4 }}
        {...overrides}
      />,
    )
    return { playhead, readout: screen.getByTestId('playhead-readout') }
  }

  it('says where the playhead is as bar, beat and sixteenth, and the loop as a count of bars', () => {
    const { playhead, readout } = bar()
    const place = screen.getByTestId('playhead-bars')
    expect(readout.firstElementChild).toBe(place)
    expect(place.textContent).toBe('1.1.1')
    // A cell as wide as the last place of the piece is written (`al-ticking`), written to as the playhead moves: no render, so no `act`.
    expect(place.dataset.figures).toBe('00.0.0')
    expect(readout.textContent).toBe('1.1.1of16')
    // At 120 a beat is half a second: 2.25 s is four and a half beats, the third sixteenth of the first beat of bar two.
    playhead.set(2.25)
    expect(place.textContent).toBe('2.1.3')
    expect(place.textContent).toBe(barPlaceLabel(4.5, { beats: 4, unit: 4 }))
    playhead.set(2.5)
    expect(place.textContent).toBe('2.2.1')
    // The last sixteenth of the piece, to its very end: there is no bar after the last.
    playhead.set(31.9)
    expect(place.textContent).toBe('16.4.4')
    playhead.set(31.996)
    expect(place.textContent).toBe('16.4.4')
    playhead.set(32)
    expect(place.textContent).toBe('16.4.4')
    expect(infoOf('playhead-readout')).toMatchObject({ title: 'Playhead', text: expect.stringContaining('as bar, beat and sixteenth') })
    expect(infoOf('playhead-readout')?.text).not.toMatch(/\bseconds\b/)
  })

  it('reads a playhead put on a beat as on it, at a tempo where a beat is no whole number of hundredths', () => {
    // At 90 a beat is two thirds of a second, and the playhead is kept to a hundredth: beat three is at 1.33.
    const { playhead } = bar({ bpm: 90 })
    const place = screen.getByTestId('playhead-bars')
    const beatSec = 60 / 90
    for (let beat = 0; beat < 32; beat++) {
      playhead.set(Math.round(beat * beatSec * 100) / 100)
      expect(place.textContent, `beat ${beat}`).toBe(barPlaceLabel(beat, { beats: 4, unit: 4 }))
    }
    // And a sixteenth, a sixth of a second there.
    for (let part = 0; part < 64; part++) {
      playhead.set(Math.round(part * (beatSec / 4) * 100) / 100)
      expect(place.textContent, `sixteenth ${part}`).toBe(barPlaceLabel(part / 4, { beats: 4, unit: 4 }))
    }
  })

  it('counts the same place in the bars of the signature it is handed', () => {
    const { playhead } = bar({ signature: { beats: 3, unit: 4 } })
    const place = screen.getByTestId('playhead-bars')
    expect(place.textContent).toBe('1.1.1')
    // Four and a half beats into bars of three: the second beat of bar two.
    playhead.set(2.25)
    expect(place.textContent).toBe('2.2.3')
    expect(place.dataset.figures).toBe('00.0.0')
    cleanup()
    // In six eight a count is an eighth, a quarter of a second at 120: 2.25 s is the fourth count of bar two.
    const compound = bar({ signature: { beats: 6, unit: 8 } })
    compound.playhead.set(2.25)
    expect(screen.getByTestId('playhead-bars').textContent).toBe('2.4.1')
  })

  it('counts by the tempo it is handed', () => {
    const { playhead } = bar({ bpm: 60 })
    // A beat is a second at 60: 2.25 s is the second sixteenth of the third beat.
    playhead.set(2.25)
    expect(screen.getByTestId('playhead-bars').textContent).toBe('1.3.2')
  })

  it('says the count alone in every room of the bar, and keeps the tape its room', () => {
    for (const room of ['wide', 'mid', 'tight'] as const) {
      expect(bar({ room }).readout.textContent, room).toBe('1.1.1of16')
      cleanup()
    }
    // With the tape in the bar the count has the room the drift takes in its place ("+6.0%"): nothing moves when
    // a hand takes it, and the readout is as wide as the one in seconds (five figures and six), not wider.
    const tape = { speed: 1, held: false, locked: false, onPointerDown: vi.fn(), onPointerMove: vi.fn(), onPointerUp: vi.fn(), answered: () => false }
    const { readout } = bar({ tape })
    expect((readout.lastElementChild as HTMLElement).style.width).toBe('5ch')
    expect(readout.lastElementChild?.textContent).toBe('16')
    cleanup()
    bar({ tape: { ...tape, held: true, speed: 1.06 } })
    expect(screen.getByTestId('tape-speed').style.width).toBe('5ch')
    expect(screen.getByTestId('tape-speed').textContent).toBe('+6.0%')
    cleanup()
    // The longest piece keeps the room too: three figures are fewer than the drift's five.
    expect((bar({ bars: 256, tape }).readout.lastElementChild as HTMLElement).style.width).toBe('5ch')
  })

  it('says one bar as one', () => {
    const { readout } = bar({ bars: 1 })
    expect(readout.textContent).toBe('1.1.1of1')
    expect(screen.getByTestId('playhead-bars').dataset.figures).toBe('0.0.0')
  })

  it('says seconds, as it always did, with no signature handed to it', () => {
    const { playhead, readout } = bar({ signature: undefined })
    expect(screen.queryByTestId('playhead-bars')).toBeNull()
    expect(readout.textContent).toBe('00.00of32s')
    playhead.set(2.25)
    expect(readout.textContent).toBe('02.25of32s')
    expect(infoOf('playhead-readout')?.text).toContain('in seconds from the start of the piece')
  })
})

describe('Dragging the end of the brace', () => {
  const PANE_PX = 800
  // Sixteen bars across the pane: 12.5 px a beat, 50 px a bar.
  const PX_PER_BEAT = PANE_PX / 64

  // `fitted`: the whole piece lies across the pane, as at zoom 1, so a beat is narrower in a longer piece.
  function setup(bars = 16, fitted = false) {
    const pane = {
      scrollLeft: 0,
      scrollWidth: PANE_PX,
      clientWidth: PANE_PX,
      getBoundingClientRect: () => ({ left: 0, right: PANE_PX, width: PANE_PX }),
    }
    const extent = { style: { width: '' } }
    const calls = {
      onBarsChange: vi.fn(),
      onGestureStart: vi.fn(),
      onGestureEnd: vi.fn(),
      onHold: vi.fn(),
      onScroll: vi.fn(),
    }
    const hook = renderHook(
      (props: { bars: number }) =>
        useLengthDrag({
          viewRef: { current: pane as unknown as HTMLDivElement },
          extentRef: { current: extent as unknown as HTMLDivElement },
          bars: props.bars,
          pxPerBeat: fitted ? PANE_PX / (props.bars * 4) : PX_PER_BEAT,
          ...calls,
        }),
      { initialProps: { bars } },
    )
    // The page sets the length it is handed, as the arrangement does.
    calls.onBarsChange.mockImplementation((next: number) => hook.rerender({ bars: next }))
    const target = { setPointerCapture: vi.fn(), hasPointerCapture: () => true, releasePointerCapture: vi.fn() }
    const pointer = (clientX: number, more: object = {}) =>
      ({ button: 0, pointerId: 1, clientX, preventDefault: vi.fn(), currentTarget: target, ...more }) as never
    const handle = () => hook.result.current.handleProps
    return { pane, extent, calls, hook, target, pointer, handle }
  }

  it('is no drag until the pointer has moved: a press on the end changes nothing', () => {
    const { calls, hook, pointer, handle } = setup()
    act(() => handle().onPointerDown(pointer(798)))
    act(() => handle().onPointerMove(pointer(800)))
    act(() => handle().onPointerUp(pointer(800)))
    expect(calls.onGestureStart).not.toHaveBeenCalled()
    expect(calls.onGestureEnd).not.toHaveBeenCalled()
    expect(calls.onBarsChange).not.toHaveBeenCalled()
    expect(hook.result.current.view).toBeNull()
  })

  it('puts the end on the bar under the pointer, as one edit, with the scale standing still', () => {
    const { calls, hook, target, pointer, handle } = setup()
    act(() => handle().onPointerDown(pointer(798)))
    expect(target.setPointerCapture).toHaveBeenCalledWith(1)
    act(() => handle().onPointerMove(pointer(600)))
    expect(calls.onHold).toHaveBeenCalledTimes(1)
    expect(calls.onGestureStart).toHaveBeenCalledTimes(1)
    expect(calls.onBarsChange).toHaveBeenLastCalledWith(12)
    // A beat is as wide as it was when the drag began, however long the piece now is.
    expect(hook.result.current.view).toEqual({ pxPerBeat: PX_PER_BEAT, extentPx: PANE_PX })
    act(() => handle().onPointerMove(pointer(149)))
    expect(calls.onBarsChange).toHaveBeenLastCalledWith(3)
    // Between two bars nothing is set again.
    act(() => handle().onPointerMove(pointer(155)))
    expect(calls.onBarsChange).toHaveBeenCalledTimes(2)
    // Never shorter than a bar.
    act(() => handle().onPointerMove(pointer(-40)))
    expect(calls.onBarsChange).toHaveBeenLastCalledWith(1)
    act(() => handle().onPointerUp(pointer(-40)))
    expect(calls.onGestureStart).toHaveBeenCalledTimes(1)
    expect(calls.onGestureEnd).toHaveBeenCalledTimes(1)
    expect(target.releasePointerCapture).toHaveBeenCalledWith(1)
    expect(hook.result.current.view).toBeNull()
  })

  it('takes hold of the end where it is by then: a length that changed under a press held still is not taken back', () => {
    const { calls, hook, pointer, handle } = setup(16, true)
    act(() => handle().onPointerDown(pointer(798)))
    // An arrow key with the button down and the pointer still (an undo or an agent does the same): a bar longer.
    act(() => handle().onKeyDown({ key: 'ArrowRight', preventDefault: vi.fn() } as never))
    expect(calls.onBarsChange).toHaveBeenLastCalledWith(17)
    // Four pixels and the drag takes hold. The end is still at the pane's edge, two pixels from the press:
    // read against the sixteen bars of the press, it would be a bar short, and the bar just added would go.
    act(() => handle().onPointerMove(pointer(794)))
    expect(calls.onGestureStart).toHaveBeenCalledTimes(1)
    expect(calls.onBarsChange).toHaveBeenCalledTimes(1)
    // The scale that stands still is the one the piece is drawn at now.
    expect(hook.result.current.view).toEqual({ pxPerBeat: PANE_PX / 68, extentPx: PANE_PX })
    // From there the end follows the pointer as ever: half the pane is half of seventeen bars.
    act(() => handle().onPointerMove(pointer(400)))
    expect(calls.onBarsChange).toHaveBeenLastCalledWith(9)
    act(() => handle().onPointerUp(pointer(400)))
    expect(calls.onGestureEnd).toHaveBeenCalledTimes(1)
  })

  it('reads a press from where it was made when only the pane has scrolled under it, as before', () => {
    const { pane, calls, pointer, handle } = setup()
    // The pane stands half way along, and the end is pressed two pixels short of it.
    pane.scrollLeft = 400
    act(() => handle().onPointerDown(pointer(398)))
    // Following takes the pane back to the start under the held press: neither the length nor the scale moved.
    pane.scrollLeft = 0
    act(() => handle().onPointerMove(pointer(394)))
    // The end goes to where the pointer is by now, four pixels left of the press: eight bars.
    expect(calls.onBarsChange).toHaveBeenLastCalledWith(8)
    act(() => handle().onPointerUp(pointer(394)))
    expect(calls.onGestureEnd).toHaveBeenCalledTimes(1)
  })

  it('scrolls on while the pointer is held at the edge of the pane, so the piece can be made longer than what is in view', () => {
    vi.useFakeTimers()
    const { pane, extent, calls, hook, pointer, handle } = setup()
    act(() => handle().onPointerDown(pointer(798)))
    // Past the pane's right edge the pointer counts as on it: sixteen bars still.
    act(() => handle().onPointerMove(pointer(900)))
    expect(calls.onBarsChange).not.toHaveBeenCalled()
    act(() => vi.advanceTimersByTime(50))
    // The pane has somewhere to scroll before it is scrolled.
    expect(extent.style.width).toBe('864px')
    expect(pane.scrollLeft).toBe(64)
    expect(calls.onScroll).toHaveBeenLastCalledWith(64)
    expect(calls.onBarsChange).toHaveBeenLastCalledWith(17)
    act(() => vi.advanceTimersByTime(200))
    expect(pane.scrollLeft).toBe(64 * 5)
    expect(calls.onBarsChange).toHaveBeenLastCalledWith(22)
    expect(hook.result.current.view?.extentPx).toBe(PANE_PX + 64 * 5)

    // Back inside the pane it stops scrolling, and the end follows the pointer where the pane now is.
    act(() => handle().onPointerMove(pointer(400)))
    expect(calls.onBarsChange).toHaveBeenLastCalledWith(14)
    act(() => vi.advanceTimersByTime(200))
    expect(pane.scrollLeft).toBe(64 * 5)
    // Held at the left edge it scrolls back, and the reach of the pane does not shrink under the pointer.
    act(() => handle().onPointerMove(pointer(10)))
    act(() => vi.advanceTimersByTime(50))
    expect(pane.scrollLeft).toBe(64 * 5 - 24)
    expect(hook.result.current.view?.extentPx).toBe(PANE_PX + 64 * 5)

    act(() => handle().onPointerUp(pointer(10)))
    const scrolled = pane.scrollLeft
    act(() => vi.advanceTimersByTime(500))
    expect(pane.scrollLeft).toBe(scrolled)
    expect(calls.onGestureEnd).toHaveBeenCalledTimes(1)
  })

  it('stops at the longest a piece can be', () => {
    vi.useFakeTimers()
    const { pane, calls, pointer, handle } = setup(250)
    // 250 bars at this scale are 12,500 px: the pane is scrolled to their end.
    pane.scrollWidth = 12500
    pane.scrollLeft = 12500 - PANE_PX
    act(() => handle().onPointerDown(pointer(798)))
    act(() => handle().onPointerMove(pointer(2000)))
    act(() => vi.advanceTimersByTime(2000))
    expect(calls.onBarsChange).toHaveBeenLastCalledWith(MAX_BARS)
    expect(pane.scrollLeft).toBeGreaterThan(12500 - PANE_PX)
    act(() => handle().onPointerUp(pointer(2000)))
  })

  it('stops scrolling on, and ends the edit, when it is let go of because its handle is gone', () => {
    vi.useFakeTimers()
    const { pane, calls, hook, pointer, handle } = setup()
    act(() => handle().onPointerDown(pointer(798)))
    act(() => handle().onPointerMove(pointer(900)))
    act(() => vi.advanceTimersByTime(100))
    expect(pane.scrollLeft).toBe(64 * 2)
    expect(calls.onBarsChange).toHaveBeenLastCalledWith(19)
    // The handle is taken away with the pointer still at the edge: nothing will say the button came up.
    act(() => hook.result.current.letGo())
    act(() => vi.advanceTimersByTime(500))
    expect(pane.scrollLeft).toBe(64 * 2)
    expect(calls.onBarsChange).toHaveBeenLastCalledWith(19)
    expect(calls.onGestureEnd).toHaveBeenCalledTimes(1)
    expect(hook.result.current.view).toBeNull()
    // Let go of twice, or with nothing held, it does nothing more.
    act(() => hook.result.current.letGo())
    expect(calls.onGestureEnd).toHaveBeenCalledTimes(1)
    // And the next press on the end is a drag of its own.
    act(() => handle().onPointerDown(pointer(798)))
    act(() => handle().onPointerMove(pointer(600)))
    expect(calls.onGestureStart).toHaveBeenCalledTimes(2)
    act(() => handle().onPointerUp(pointer(600)))
    expect(calls.onGestureEnd).toHaveBeenCalledTimes(2)
  })

  it('takes only the pointer that pressed it, and only the main button', () => {
    const { calls, pointer, handle } = setup()
    act(() => handle().onPointerDown(pointer(798, { button: 2 })))
    act(() => handle().onPointerMove(pointer(600)))
    expect(calls.onBarsChange).not.toHaveBeenCalled()
    act(() => handle().onPointerDown(pointer(798)))
    act(() => handle().onPointerMove(pointer(600, { pointerId: 2 })))
    expect(calls.onBarsChange).not.toHaveBeenCalled()
    act(() => handle().onPointerUp(pointer(600, { pointerId: 2 })))
    act(() => handle().onPointerMove(pointer(600)))
    expect(calls.onBarsChange).toHaveBeenLastCalledWith(12)
    act(() => handle().onPointerCancel(pointer(600)))
    expect(calls.onGestureEnd).toHaveBeenCalledTimes(1)
  })
})
