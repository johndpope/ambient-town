import { describe, expect, it } from 'vitest'

import { runTool } from '../run'
import { createTestHost } from '../testing'

describe('theory agent tools', () => {
  it('loads Astra preset, shifts gravity, applies intent, mutates, and clears cleanly', async () => {
    const host = createTestHost()

    const initial = await runTool(host, 'get_theory_state', {}, 'script')
    expect(initial.ok).toBe(true)
    expect((initial as { ok: true; result: { active: boolean } }).result.active).toBe(false)

    const loaded = await runTool(
      host,
      'set_theory_direction',
      { preset: 'road-to-perdition', openPane: true },
      'script',
    )
    expect(loaded.ok).toBe(true)
    const loadedState = (loaded as {
      ok: true
      result: { active: boolean; paneOpen: boolean; album: string; mode: { label: string } }
    }).result
    expect(loadedState.active).toBe(true)
    expect(loadedState.paneOpen).toBe(true)
    expect(loadedState.album).toBe('Road To Perdition - Thomas Newman')

    const shifted = await runTool(
      host,
      'set_theory_gravity',
      { mode: 'Eb phrygian', pedal: 'Bb', softConstraint: true },
      'script',
    )
    expect(shifted.ok).toBe(true)
    const shiftedState = (shifted as {
      ok: true
      result: { mode: { scale: string }; pedal: { pc: number }; commonTones: string[] }
    }).result
    expect(shiftedState.mode.scale).toBe('phrygian')
    expect(shiftedState.pedal.pc).toBe(10)
    expect(shiftedState.commonTones.length).toBeGreaterThanOrEqual(5)

    const intent = await runTool(
      host,
      'apply_theory_intent',
      { phrase: 'go darker and make it sparser' },
      'script',
    )
    expect(intent.ok).toBe(true)

    const accepted = await runTool(host, 'mutate_theory', { action: 'accept' }, 'script')
    expect(accepted.ok).toBe(true)

    const rejected = await runTool(host, 'mutate_theory', { action: 'reject' }, 'script')
    expect(rejected.ok).toBe(true)

    const bad = await runTool(
      host,
      'set_theory_direction',
      { preset: 'nonexistent-album' },
      'script',
    )
    expect(bad.ok).toBe(false)

    const cleared = await runTool(host, 'set_theory_direction', { clear: true }, 'script')
    expect(cleared.ok).toBe(true)
    expect((cleared as { ok: true; result: { active: boolean } }).result.active).toBe(false)
  })
})
