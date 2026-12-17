// @vitest-environment jsdom
import { act, cleanup, fireEvent, render } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { HOVER_ARM_ATTR, HOVER_PLAY_DELAY_MS, useHoverPlay } from '../pages/live/hover-play'

function List({ onPlay, enabled = true, busy = () => false }: { onPlay: (key: string) => void; enabled?: boolean; busy?: (key: string) => boolean }) {
  const hover = useHoverPlay({ rowSelector: '[data-testid="row"]', enabled, busy, onPlay })
  return (
    <ul {...hover.props}>
      <li data-testid="row" data-row-key="a">
        <button type="button" data-testid="cell-a">play</button>
        <span data-testid="name-a">A</span>
      </li>
      <li data-testid="row" data-row-key="b">
        <span data-testid="name-b">B</span>
      </li>
    </ul>
  )
}

const mouse = { pointerType: 'mouse', buttons: 0 }

describe('play on hover', () => {
  beforeEach(() => vi.useFakeTimers())
  afterEach(() => {
    cleanup()
    vi.useRealTimers()
  })

  it('plays the row the mouse rests on once the wait is over, and shows the wait on the row', () => {
    const onPlay = vi.fn()
    const { getByTestId } = render(<List onPlay={onPlay} />)
    fireEvent.pointerOver(getByTestId('name-a'), mouse)
    const row = getByTestId('name-a').closest('li')!
    expect(row.hasAttribute(HOVER_ARM_ATTR)).toBe(true)
    act(() => vi.advanceTimersByTime(HOVER_PLAY_DELAY_MS - 1))
    expect(onPlay).not.toHaveBeenCalled()
    act(() => vi.advanceTimersByTime(1))
    expect(onPlay).toHaveBeenCalledWith('a')
    expect(row.hasAttribute(HOVER_ARM_ATTR)).toBe(false)
  })

  it('keeps waiting while the mouse moves within the row', () => {
    const onPlay = vi.fn()
    const { getByTestId } = render(<List onPlay={onPlay} />)
    fireEvent.pointerOver(getByTestId('name-a'), mouse)
    fireEvent.pointerOut(getByTestId('name-a'), { ...mouse, relatedTarget: getByTestId('cell-a') })
    fireEvent.pointerOver(getByTestId('cell-a'), mouse)
    act(() => vi.advanceTimersByTime(HOVER_PLAY_DELAY_MS))
    expect(onPlay).toHaveBeenCalledTimes(1)
    expect(onPlay).toHaveBeenCalledWith('a')
  })

  it('calls the wait off when the mouse leaves the row', () => {
    const onPlay = vi.fn()
    const { getByTestId } = render(<List onPlay={onPlay} />)
    fireEvent.pointerOver(getByTestId('name-a'), mouse)
    fireEvent.pointerOut(getByTestId('name-a'), { ...mouse, relatedTarget: document.body })
    act(() => vi.advanceTimersByTime(HOVER_PLAY_DELAY_MS * 2))
    expect(onPlay).not.toHaveBeenCalled()
    expect(getByTestId('name-a').closest('li')!.hasAttribute(HOVER_ARM_ATTR)).toBe(false)
  })

  it('moves the wait to the next row the mouse comes to', () => {
    const onPlay = vi.fn()
    const { getByTestId } = render(<List onPlay={onPlay} />)
    fireEvent.pointerOver(getByTestId('name-a'), mouse)
    act(() => vi.advanceTimersByTime(HOVER_PLAY_DELAY_MS / 2))
    fireEvent.pointerOver(getByTestId('name-b'), mouse)
    act(() => vi.advanceTimersByTime(HOVER_PLAY_DELAY_MS))
    expect(onPlay).toHaveBeenCalledTimes(1)
    expect(onPlay).toHaveBeenCalledWith('b')
  })

  it('calls the wait off on a press', () => {
    const onPlay = vi.fn()
    const { getByTestId } = render(<List onPlay={onPlay} />)
    fireEvent.pointerOver(getByTestId('name-a'), mouse)
    fireEvent.pointerDown(getByTestId('name-a'), mouse)
    act(() => vi.advanceTimersByTime(HOVER_PLAY_DELAY_MS * 2))
    expect(onPlay).not.toHaveBeenCalled()
  })

  it('is never started by a finger, with sound off, or on a row that sounds already', () => {
    const onPlay = vi.fn()
    const { getByTestId, rerender } = render(<List onPlay={onPlay} />)
    fireEvent.pointerOver(getByTestId('name-a'), { pointerType: 'touch', buttons: 0 })
    rerender(<List onPlay={onPlay} busy={(key) => key === 'b'} />)
    fireEvent.pointerOver(getByTestId('name-b'), mouse)
    rerender(<List onPlay={onPlay} enabled={false} />)
    fireEvent.pointerOver(getByTestId('name-a'), mouse)
    act(() => vi.advanceTimersByTime(HOVER_PLAY_DELAY_MS * 2))
    expect(onPlay).not.toHaveBeenCalled()
  })
})
