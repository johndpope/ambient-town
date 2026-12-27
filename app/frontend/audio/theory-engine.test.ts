import { describe, expect, it } from 'vitest'

import { createInitialTheoryState, parseAstraDirection } from './theory-direction'
import { parseIntentPhrase, proposeLegalMutations, resolveIntentBundle } from './theory-engine'
import { THEORY_PRESETS } from './theory-presets'

describe('theory-engine', () => {
  it('parses natural-language intent phrases deterministically', () => {
    expect(parseIntentPhrase('mutate me, make it less sparse')).toMatchObject({
      density: 'thick',
      motion: 'drift',
    })
    expect(parseIntentPhrase('go darker and pull the pluck')).toMatchObject({
      mood: 'darker',
      roleDelta: { pluck: 'out' },
    })
    expect(parseIntentPhrase('thicken the bed')).toMatchObject({
      roleDelta: { bed: 'boost' },
    })
    expect(parseIntentPhrase('isolate lead')).toMatchObject({
      isolateRole: 'lead',
    })
  })

  it('resolves intent bundles across role layers, dials, and modes', () => {
    const rtp = parseAstraDirection(THEORY_PRESETS[0]!.raw, 'road-to-perdition')
    const state = createInitialTheoryState(rtp)

    const sparse = resolveIntentBundle({ density: 'sparse' }, state)
    expect(sparse.roleActive.bed).toBe(true)
    expect(sparse.roleActive.perc).toBe(false)
    expect(sparse.dials.energy).toBeLessThan(0.6)

    const darker = resolveIntentBundle({ mood: 'darker' }, state)
    expect(darker.dials.tone).toBeLessThan(0.5)
    expect(darker.key).toBeDefined()

    const iso = resolveIntentBundle({ isolateRole: 'keys' }, state)
    expect(iso.roleActive.keys).toBe(true)
    expect(iso.roleActive.bed).toBe(false)
    expect(iso.roleActive.perc).toBe(false)
  })

  it('proposes reproducible legal mutations across all 6 Newman albums', () => {
    for (const preset of THEORY_PRESETS) {
      const doc = parseAstraDirection(preset.raw, preset.id)
      const state = createInitialTheoryState(doc)
      const first = proposeLegalMutations(state, 42, 0)
      const repeat = proposeLegalMutations(state, 42, 0)
      expect(first.length).toBeGreaterThanOrEqual(4)
      expect(first.map((m) => m.id)).toEqual(repeat.map((m) => m.id))
      expect(first.some((m) => m.kind === 'mode_shift')).toBe(true)
      expect(first.some((m) => m.kind === 'pedal_shift')).toBe(true)
      expect(first.some((m) => m.kind === 'progression_shift')).toBe(true)
    }
  })
})
