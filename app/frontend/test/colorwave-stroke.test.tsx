// @vitest-environment jsdom

import { render } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { type WaveformPeaks } from '@kieranklaassen/live-mix'

import { COLORWAVE_BAND_HEX, type ColorwaveSignature } from '@/audio/colorwave'
import TimelineClip from '@/pages/live/timeline-clip'
import { createSampleRegion } from '@/pages/live/timeline-model'

import { undescribedControls } from './info-coverage'

function makePeaks(len = 64): WaveformPeaks {
  const min = new Float32Array(len).fill(-0.6)
  const max = new Float32Array(len).fill(0.6)
  return { min, max }
}

function makeColorwave(overallBand: number, subBand = 5, len = 64): ColorwaveSignature {
  return {
    dominant: new Uint8Array(len).fill(overallBand),
    subordinate: new Uint8Array(len).fill(subBand),
    subRatio: new Uint8Array(len).fill(64), // 0.25 subordinate ratio
    overallBand,
  }
}

describe('TimelineClip colorwave overlay', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('draws a FindSounds sandwiched colorwave canvas and sets --al-colorwave-band', () => {
    const fillRect = vi.fn()
    const setTransform = vi.fn()
    const clearRect = vi.fn()
    const fakeCtx = {
      fillRect,
      setTransform,
      clearRect,
      globalAlpha: 1,
      fillStyle: '#000000',
    } as unknown as CanvasRenderingContext2D

    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(fakeCtx)

    const clip = createSampleRegion({
      id: 'c1',
      sampleId: -1,
      name: 'Strings',
      startSec: 0,
      durationSec: 4,
      row: 0,
      rows: 2,
      sourceDurationSec: 4,
    })

    const { container, rerender } = render(
      <TimelineClip
        clip={clip}
        fades={{ fadeInSec: 0, fadeOutSec: 0 }}
        crossfade={false}
        peaks={makePeaks()}
        colorwave={makeColorwave(3, 5)}
        analysis={null}
        brush={1}
        pxPerSec={40}
        rowPx={20}
        selected={false}
        cursor="grab"
        onPointerDown={() => {}}
        onPointerMove={() => {}}
        onPointerUp={() => {}}
        onDoubleClick={() => {}}
      />,
    )

    const stroke = container.querySelector<HTMLElement>('[data-testid="timeline-clip"]')!
    expect(stroke.classList.contains('al-stroke--colorwave')).toBe(true)
    expect(stroke.style.getPropertyValue('--al-colorwave-band')).toBe(COLORWAVE_BAND_HEX[3])

    const canvas = stroke.querySelector<HTMLCanvasElement>(':scope > canvas.al-stroke__colorwave')
    expect(canvas).not.toBeNull()
    expect(stroke.firstChild).toBe(canvas)
    expect(clearRect).toHaveBeenCalled()
    expect(fillRect).toHaveBeenCalled()
    expect(undescribedControls(container)).toEqual([])

    // Removing colorwave removes the canvas and class cleanly.
    rerender(
      <TimelineClip
        clip={clip}
        fades={{ fadeInSec: 0, fadeOutSec: 0 }}
        crossfade={false}
        peaks={makePeaks()}
        colorwave={null}
        analysis={null}
        brush={1}
        pxPerSec={40}
        rowPx={20}
        selected={false}
        cursor="grab"
        onPointerDown={() => {}}
        onPointerMove={() => {}}
        onPointerUp={() => {}}
        onDoubleClick={() => {}}
      />,
    )

    expect(stroke.classList.contains('al-stroke--colorwave')).toBe(false)
    expect(stroke.querySelector(':scope > canvas.al-stroke__colorwave')).toBeNull()
    expect(undescribedControls(container)).toEqual([])
  })

  it('does not add colorwave class or canvas when colorwave is omitted', () => {
    const clip = createSampleRegion({
      id: 'c2',
      sampleId: -2,
      name: 'Bass',
      startSec: 0,
      durationSec: 4,
      row: 0,
      rows: 2,
      sourceDurationSec: 4,
    })

    const { container } = render(
      <TimelineClip
        clip={clip}
        fades={{ fadeInSec: 0, fadeOutSec: 0 }}
        crossfade={false}
        peaks={makePeaks()}
        analysis={null}
        brush={1}
        pxPerSec={40}
        rowPx={20}
        selected={false}
        cursor="grab"
        onPointerDown={() => {}}
        onPointerMove={() => {}}
        onPointerUp={() => {}}
        onDoubleClick={() => {}}
      />,
    )

    const stroke = container.querySelector<HTMLElement>('[data-testid="timeline-clip"]')!
    expect(stroke.classList.contains('al-stroke--colorwave')).toBe(false)
    expect(stroke.style.getPropertyValue('--al-colorwave-band')).toBe('')
    expect(stroke.querySelector(':scope > canvas.al-stroke__colorwave')).toBeNull()
    expect(undescribedControls(container)).toEqual([])
  })
})
