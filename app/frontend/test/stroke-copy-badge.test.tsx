// @vitest-environment jsdom
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { StrokeCopyBadge, formatStrokeMcpContext, shortStrokeCode } from '@/pages/live/stroke-copy-badge'
import type { SampleRegion } from '@/pages/live/timeline-model'

const SAMPLE_CLIP: SampleRegion = {
  id: 'region-ebcafb73-eae6-45fb-887f-e5ec15a25feb',
  sampleId: -323,
  name: '08_Minted_Stems/Auto_CinderellaM05CDIm/08_Lead_Winds_ThemeAp.wav',
  startSec: 102.86,
  durationSec: 34.28,
  offsetSec: 0,
  sourceDurationSec: 11.43,
  row: 0,
  rows: 2,
  fadeInSec: 0,
  fadeOutSec: 0,
  gainDb: 0.5,
  reversed: false,
  muted: false,
  chance: 1,
  automation: [],
}

describe('StrokeCopyBadge', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('derives a compact 4-char #xxxx code from the end of a UUID', () => {
    expect(shortStrokeCode('region-ebcafb73-eae6-45fb-887f-e5ec15a25feb')).toBe('#5feb')
    expect(shortStrokeCode('abc-12')).toBe('#bc12')
  })

  it('formats a complete MCP context string with short code and stroke fields', () => {
    const text = formatStrokeMcpContext(SAMPLE_CLIP)
    expect(text).toContain('#5feb')
    expect(text).toContain('strokeId="region-ebcafb73-eae6-45fb-887f-e5ec15a25feb"')
    expect(text).toContain('soundId=-323')
    expect(text).toContain('08_Lead_Winds_ThemeAp.wav')
    expect(text).toContain('row=0')
    expect(text).toContain('rows=2')
    expect(text).toContain('gainDb=0.5')
  })

  it('stops propagation, preserves data-region, copies context, and flips to copied state', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined)
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText },
      configurable: true,
    })

    const onParentPointerDown = vi.fn()
    const onParentClick = vi.fn()

    render(
      <div onPointerDown={onParentPointerDown} onClick={onParentClick}>
        <StrokeCopyBadge clip={SAMPLE_CLIP} pxPerSec={10} rowPx={22} />
      </div>,
    )

    const btn = screen.getByTestId('stroke-copy-badge')
    expect(btn.getAttribute('data-region')).toBe(SAMPLE_CLIP.id)
    expect(btn.textContent).toContain('#5feb')

    fireEvent.pointerDown(btn)
    fireEvent.click(btn)

    expect(onParentPointerDown).not.toHaveBeenCalled()
    expect(onParentClick).not.toHaveBeenCalled()
    expect(writeText).toHaveBeenCalledTimes(1)
    expect(writeText.mock.calls[0][0]).toContain('#5feb')
    await waitFor(() => expect(btn.textContent).toContain('✓ #5feb'))
  })
})
