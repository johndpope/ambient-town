// @vitest-environment jsdom
//
// The marker disclosure chevron and floating section-context popover.

import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import type { AgentHost } from '@/agent/host'
import * as agentRun from '@/agent/run'
import { MarkerLane, type TimelineMarkers } from '@/pages/live/marker-lane'
import type { Marker } from '@/pages/live/markers'
import { LOOP_LENGTH_SEC } from '@/pages/live/timeline-model'

import { undescribedControls } from './info-coverage'

const LIST: Marker[] = [
  { id: 'a', sec: 4, name: 'Dust & Solar' },
  { id: 'b', sec: 16, name: 'Little Robot' },
]

const WIDTH = LOOP_LENGTH_SEC * 10
const FAKE_HOST = {} as AgentHost

const SAMPLE_STROKE_BED = '11_WALLE_2815AD_UAD_Dm_84bpm/01_Bed_Strings_DustHorizon_2815AD_UAD_Dm_84bpm_8bar_Tonic_Loop_VSL.wav'
const SAMPLE_STROKE_LEAD = '11_WALLE_2815AD_UAD_Dm_84bpm/10_Lead_Strings_SoloViolinStars_2815AD_UAD_Dm_84bpm_8bar_Wonder_Remix_Loop_VSL.wav'
const SAMPLE_REC = '09_Album_Story_Kits/WALLE_Dm_84bpm/06_Pluck_Mallet_GlockSparkle_WALLE_Dm_84bpm_4bar_Wonder_Loop_VSL.wav'

function makeProps(overrides: Partial<TimelineMarkers> = {}) {
  return {
    list: LIST,
    selectedId: null,
    renamingId: null,
    atPlayhead: null,
    onToggleAtPlayhead: vi.fn(),
    onAdd: vi.fn(),
    onJump: vi.fn(),
    onPlay: vi.fn(),
    onSelect: vi.fn(),
    onMove: vi.fn(),
    onMoveStart: vi.fn(),
    onMoveEnd: vi.fn(),
    onRename: vi.fn(),
    sectionContext: {
      agentHost: () => null,
      outsideAgent: { status: 'connected', agents: ['Antigravity'] },
    },
    ...overrides,
  }
}

function makeMockRunTool() {
  return vi.spyOn(agentRun, 'runTool').mockImplementation(async (_host, tool, args) => {
    switch (tool) {
      case 'list_strokes':
        return {
          ok: true,
          result: {
            strokes: [
              {
                strokeId: 'st-1',
                soundId: 11,
                name: SAMPLE_STROKE_BED,
                startSec: 4,
                durationSec: 12,
                endSec: 16,
                row: 1,
                rows: 1,
                gainDb: 0,
              },
              {
                strokeId: 'st-2',
                soundId: 22,
                name: SAMPLE_STROKE_LEAD,
                startSec: 6,
                durationSec: 8,
                endSec: 14,
                row: 2,
                rows: 1,
                gainDb: -1.5,
                chance: 0.85,
              },
            ],
          },
        }
      case 'get_state':
        return {
          ok: true,
          result: {
            transport: { bpm: 84, bars: 96, loopLengthSec: 274.28, loop: false, loopBrace: null },
            chords: { key: 'Dm' },
          },
        }
      case 'get_mix':
        return {
          ok: true,
          result: {
            sounds: [
              { soundId: 11, name: SAMPLE_STROKE_BED, level: 1, pan: 0, mute: false, solo: false },
              { soundId: 22, name: SAMPLE_STROKE_LEAD, level: 0.9, pan: 0.35, mute: false, solo: false },
            ],
          },
        }
      case 'set_loop_brace':
        return { ok: true, result: { loop: Boolean((args as { fromSec?: number }).fromSec !== undefined), loopBrace: null } }
      case 'list_sounds':
        return {
          ok: true,
          result: {
            sounds: [
              { soundId: 11, name: SAMPLE_STROKE_BED },
              { soundId: 22, name: SAMPLE_STROKE_LEAD },
              { soundId: 33, name: SAMPLE_REC },
            ],
          },
        }
      case 'listen':
        return {
          ok: true,
          result: {
            seconds: 4,
            key: 'Dm',
            silent: false,
            level: { lufs: -16.8, peakDb: -2.4 },
            spectrum: { brightnessHz: 1420, mostIn: 'mid', tones: [{ note: 'D4', inKey: true }] },
            stereo: { widthDb: -4.2, correlation: 0.62 },
          },
        }
      default:
        return { ok: true, result: {} }
    }
  })
}

beforeEach(() => {
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue({
    left: 40,
    top: 80,
    right: WIDTH,
    bottom: 100,
    width: WIDTH,
    height: 20,
    x: 40,
    y: 80,
    toJSON: () => ({}),
  })
})

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

describe('marker disclosure indicator and section popover', () => {
  it('renders a disclosure button beside each marker and describes every control', () => {
    const props = makeProps()
    const { container } = render(<MarkerLane {...props} />)
    expect(screen.getByTestId('marker-disclosure-1').getAttribute('aria-expanded')).toBe('false')
    expect(screen.getByTestId('marker-disclosure-2').getAttribute('aria-expanded')).toBe('false')
    expect(undescribedControls(container)).toEqual([])
  })

  it('expands the popover for the right marker span without jumping or selecting, and closes on toggle or Escape', () => {
    const props = makeProps()
    render(<MarkerLane {...props} />)

    const d1 = screen.getByTestId('marker-disclosure-1')
    fireEvent.pointerDown(d1, { pointerId: 1, button: 0 })
    fireEvent.click(d1)

    expect(props.onJump).not.toHaveBeenCalled()
    expect(props.onSelect).not.toHaveBeenCalled()
    expect(d1.getAttribute('aria-expanded')).toBe('true')

    const popover = screen.getByTestId('marker-section-popover')
    expect(popover.textContent).toContain('#1 Dust & Solar')
    expect(popover.textContent).toContain('0:04–0:16')
    expect(popover.textContent).toContain('MCP: Antigravity')
    expect(undescribedControls(popover)).toEqual([])

    fireEvent.keyDown(window, { key: 'Escape' })
    expect(screen.queryByTestId('marker-section-popover')).toBeNull()
    expect(d1.getAttribute('aria-expanded')).toBe('false')

    const d2 = screen.getByTestId('marker-disclosure-2')
    fireEvent.click(d2)
    const popover2 = screen.getByTestId('marker-section-popover')
    expect(popover2.textContent).toContain('#2 Little Robot')
    expect(popover2.textContent).toContain('0:16–0:32')

    fireEvent.click(d2)
    expect(screen.queryByTestId('marker-section-popover')).toBeNull()
  })

  it('loads active tracks and executes Focus & Ears MCP tools', async () => {
    const runSpy = makeMockRunTool()
    render(
      <MarkerLane
        {...makeProps({
          sectionContext: {
            agentHost: () => FAKE_HOST,
            outsideAgent: { status: 'connected', agents: ['Antigravity'] },
          },
        })}
      />,
    )

    fireEvent.click(screen.getByTestId('marker-disclosure-1'))
    const popover = await screen.findByTestId('marker-section-popover')

    await waitFor(() => {
      expect(popover.textContent).toContain('Active tracks (2)')
      expect(popover.textContent).toContain('01_Bed_Strings_DustHorizon')
      expect(popover.textContent).toContain('10_Lead_Strings_SoloViolinStars')
    })

    // Loop Section
    fireEvent.click(screen.getByTestId('mp-loop'))
    await waitFor(() => {
      expect(runSpy).toHaveBeenCalledWith(FAKE_HOST, 'set_loop_brace', { fromSec: 4, toSec: 16 }, 'window')
      expect(runSpy).toHaveBeenCalledWith(FAKE_HOST, 'seek', { positionSec: 4 }, 'window')
      expect(runSpy).toHaveBeenCalledWith(FAKE_HOST, 'set_transport', { state: 'playing' }, 'window')
    })

    // Select Span
    fireEvent.click(screen.getByTestId('mp-select-span'))
    await waitFor(() => {
      expect(runSpy).toHaveBeenCalledWith(FAKE_HOST, 'select_span', { fromSec: 4, toSec: 16 }, 'window')
    })

    // Listen (4s)
    fireEvent.click(screen.getByTestId('mp-listen'))
    await waitFor(() => {
      expect(runSpy).toHaveBeenCalledWith(FAKE_HOST, 'listen', { fromSec: 4, seconds: 4, play: true }, 'window')
      expect(popover.textContent).toContain('LUFS -16.8')
      expect(popover.textContent).toContain('Peak -2.4dB')
      expect(popover.textContent).toContain('1420Hz')
      expect(popover.textContent).toContain('Corr 0.62')
      expect(popover.textContent).toContain('Tone D4')
    })

    expect(undescribedControls(popover)).toEqual([])
  })

  it('runs 4-Gate Audit, + Suggest Next (Ghost & Paint), transforms, and Pin for MCP', async () => {
    const runSpy = makeMockRunTool()
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (url) => {
      const u = String(url)
      if (u.endsWith('/api/section/audit')) {
        return new Response(
          JSON.stringify({
            ok: true,
            resolved_count: 2,
            unresolved: [],
            passes_gates: true,
            min_bar_dia: 0.86,
            mean_bar_dia: 0.89,
            low250_share: 0.22,
            peak: 0.38,
            corr: 0.67,
            register_collisions: [],
            roles_present: ['Bed', 'Lead'],
            missing_roles: ['Bass', 'Keys'],
            advice: ['All 4 gates PASS — clean headroom, harmony & register separation.'],
          }),
          { status: 200 },
        )
      }
      if (u.endsWith('/api/section/recommend-next')) {
        return new Response(
          JSON.stringify({
            ok: true,
            compat: 'Wonder',
            arc_pos: 0.04,
            recommendations: [
              {
                rel_path: SAMPLE_REC,
                role: 'Pluck',
                compat: 'Wonder',
                bars: 4,
                score: 0.601,
                why: 'fills air_8k+, new role Pluck',
                parts: { newman_mlp: 0.84, band_fill: 0.68, arc_fit: 0.71, dm_dia: 0.86, taste_adj: 0.08 },
                stack_eval: { min_bar_dia: 0.85, low250_share: 0.18, passes_gates: true },
              },
            ],
            rejected_count: 1,
            rejected_sample: [
              {
                rel_path: '09_Album_Story_Kits/WALLE_Dm_84bpm/03_Bass_Sub.wav',
                role: 'Bass',
                score: 0.41,
                rejected_reasons: ['mud(0.51>0.45)'],
              },
            ],
            model_meta: {
              ranker_loaded: true,
              train_albums: 50,
              val_top3_acc: 0.72,
              taste_votes: 2,
            },
          }),
          { status: 200 },
        )
      }
      if (u.endsWith('/api/section/feedback')) {
        return new Response(
          JSON.stringify({ ok: true, stats: { n_votes: 3, n_likes: 2, n_dislikes: 1 } }),
          { status: 200 },
        )
      }
      if (u.endsWith('/api/section/context')) {
        return new Response(JSON.stringify({ ok: true, path: '/tmp/active_section_context.json' }), { status: 200 })
      }
      return new Response(JSON.stringify({ ok: false }), { status: 404 })
    })

    render(
      <MarkerLane
        {...makeProps({
          sectionContext: {
            agentHost: () => FAKE_HOST,
            outsideAgent: { status: 'connected', agents: ['Antigravity'] },
          },
        })}
      />,
    )

    fireEvent.click(screen.getByTestId('marker-disclosure-1'))
    const popover = await screen.findByTestId('marker-section-popover')
    await waitFor(() => expect(popover.textContent).toContain('Active tracks (2)'))

    // 4-Gate Audit
    fireEvent.click(screen.getByTestId('mp-audit'))
    await waitFor(() => {
      expect(popover.textContent).toContain('PASS')
      expect(popover.textContent).toContain('Dia 86%')
      expect(popover.textContent).toContain('<250Hz 22%')
      expect(popover.textContent).toContain('Reg OK')
    })

    // + Suggest Next
    fireEvent.click(screen.getByTestId('mp-recommend'))
    await waitFor(() => {
      expect(popover.textContent).toContain('Recommendations (Wonder)')
      expect(popover.textContent).toContain('[Pluck] 06_Pluck_Mallet_GlockSparkle')
      expect(screen.getByTestId('mp-model-meta').textContent).toContain('Newman MLP (50 alb · T3 72%)')
      expect(screen.getByTestId('mp-rec-pills').textContent).toContain('MLP 84%')
      expect(screen.getByTestId('mp-rec-pills').textContent).toContain('Band 68%')
      expect(screen.getByTestId('mp-rec-pills').textContent).toContain('Taste +8%')
    })

    // Vetoed by 4-Gate Physics disclosure
    fireEvent.click(screen.getByTestId('mp-veto-toggle'))
    await waitFor(() => {
      expect(screen.getByTestId('mp-veto-list').textContent).toContain('mud(0.51>0.45)')
    })

    // Zero undescribed controls even with tracks, audit, recommendation pills, voting, and veto list rendered
    expect(undescribedControls(popover)).toEqual([])

    // Thumbs-up taste vote
    fireEvent.click(screen.getByTestId('mp-rec-like'))
    await waitFor(() => {
      const fbCall = fetchSpy.mock.calls.find(([u]) => String(u).endsWith('/api/section/feedback'))
      expect(fbCall).toBeTruthy()
      expect(JSON.parse(String((fbCall?.[1] as RequestInit | undefined)?.body ?? '{}')).label).toBe(1)
      expect(screen.getByTestId('mp-model-meta').textContent).toContain('Taste: 3 votes')
    })

    // Ghost proposal
    fireEvent.click(screen.getByRole('button', { name: 'Ghost' }))
    await waitFor(() => {
      expect(runSpy).toHaveBeenCalledWith(
        FAKE_HOST,
        'propose_strokes',
        expect.objectContaining({
          strokes: [expect.objectContaining({ soundId: 33, startSec: 4 })],
        }),
        'window',
      )
    })

    // Direct Paint
    fireEvent.click(screen.getByRole('button', { name: 'Paint' }))
    await waitFor(() => {
      expect(runSpy).toHaveBeenCalledWith(
        FAKE_HOST,
        'add_strokes',
        expect.objectContaining({
          strokes: [expect.objectContaining({ soundId: 33, startSec: 4, gainDb: -1.5 })],
        }),
        'window',
      )
    })

    // Breath Drop (targets upper Lead stroke st-2: -1.5 -> -4.5 dB)
    fireEvent.click(screen.getByTestId('mp-breath'))
    await waitFor(() => {
      expect(runSpy).toHaveBeenCalledWith(
        FAKE_HOST,
        'update_strokes',
        {
          snap: false,
          updates: [expect.objectContaining({ strokeId: 'st-2', gainDb: -4.5, fadeInSec: 1.5, fadeOutSec: 2 })],
        },
        'window',
      )
    })

    // Auto-Pan
    fireEvent.click(screen.getByTestId('mp-autopan'))
    await waitFor(() => {
      expect(runSpy).toHaveBeenCalledWith(FAKE_HOST, 'set_sound_mix', { soundId: 11, pan: 0 }, 'window')
      expect(runSpy).toHaveBeenCalledWith(FAKE_HOST, 'set_sound_mix', { soundId: 22, pan: -0.5 }, 'window')
    })

    // +8 Bars insert
    fireEvent.click(screen.getByTestId('mp-insert-bars'))
    await waitFor(() => {
      expect(runSpy).toHaveBeenCalledWith(FAKE_HOST, 'insert_bars', { afterMarker: 1, bars: 8, crossing: 'keep' }, 'window')
    })

    // Quick-intent chip + Pin for MCP
    fireEvent.click(screen.getByRole('button', { name: 'Fix mud' }))
    const input = screen.getByTestId('mp-prompt-input') as HTMLInputElement
    expect(input.value).toBe('Fix mud')

    fireEvent.click(screen.getByTestId('mp-pin-mcp'))
    await waitFor(() => {
      expect(screen.getByTestId('mp-status').textContent).toContain('Pinned active_section_context.json')
    })

    const ctxCall = fetchSpy.mock.calls.find(([u]) => String(u).endsWith('/api/section/context'))
    expect(ctxCall).toBeTruthy()
    const body = JSON.parse(String((ctxCall?.[1] as RequestInit | undefined)?.body ?? '{}'))
    expect(body.intent).toBe('Fix mud')
    expect(body.marker.name).toBe('Dust & Solar')
    expect(body.strokes).toHaveLength(2)
    expect(body.audit.passes_gates).toBe(true)
  })
})
