import { describe, expect, it } from 'vitest'

import {
  THEORY_ROLES,
  commonTones,
  createInitialTheoryState,
  evaluateAvoidRules,
  extractPedalCandidates,
  inferSoundRole,
  parseAstraDirection,
  parseModeLabel,
  progressionToChordSetup,
  roleGuidanceFor,
  theoryStateFromJson,
  theoryStateToJson,
  transposeChordSymbol,
  transposeDirectionToRoot,
} from './theory-direction'
import { THEORY_PRESETS } from './theory-presets'

describe('theory-direction', () => {
  it('parses all 6 bundled raw Astra direction_*.json presets cleanly', () => {
    expect(THEORY_PRESETS).toHaveLength(6)
    for (const preset of THEORY_PRESETS) {
      const doc = parseAstraDirection(preset.raw, preset.id)
      expect(doc.album).toBe(preset.album)
      expect(doc.typical_modes.length).toBeGreaterThan(0)
      expect(doc.characteristic_progressions.length).toBeGreaterThan(0)
      expect(doc.avoid.length).toBeGreaterThan(0)
      for (const role of THEORY_ROLES) {
        expect(roleGuidanceFor(doc, role).length).toBeGreaterThan(10)
      }
      expect(extractPedalCandidates(doc).length).toBeGreaterThan(0)
    }
  })

  it('accepts unwrapped album_direction objects and rejects invalid payloads', () => {
    const wrapped = THEORY_PRESETS[0]!.raw as { album_direction: unknown }
    const unwrapped = parseAstraDirection(wrapped.album_direction)
    expect(unwrapped.album).toBe('Road To Perdition - Thomas Newman')
    expect(() => parseAstraDirection({})).toThrow(/album/i)
    expect(() => parseAstraDirection({ album: 'Empty' })).toThrow(/typical_modes/i)
  })

  it('parses modal labels including Phrygian and computes common tones', () => {
    const minor = parseModeLabel('Eb minor')!
    const dorian = parseModeLabel('Eb dorian')!
    const phrygian = parseModeLabel('Eb phrygian')!
    expect(minor).toMatchObject({ root: 3, scale: 'minor' })
    expect(dorian).toMatchObject({ root: 3, scale: 'dorian' })
    expect(phrygian).toMatchObject({ root: 3, scale: 'phrygian' })
    expect(commonTones(minor, dorian)).toHaveLength(6)
    expect(commonTones(minor, phrygian)).toHaveLength(6)
  })

  it('maps characteristic progressions to Lilt chord setup', () => {
    const rtp = parseAstraDirection(THEORY_PRESETS[0]!.raw, 'road-to-perdition')
    const mode = parseModeLabel(rtp.typical_modes[0]!)!
    const patch = progressionToChordSetup(
      rtp.characteristic_progressions[0]!,
      { root: mode.root, scale: mode.scale },
      rtp.harmonic_rhythm_bars,
    )
    expect(patch.degrees).toHaveLength(4)
    expect(patch.colours).toHaveLength(4)
    expect(patch.length).toBe(1)
  })

  it('infers all 7 roles from Newman/KONTRA stem names', () => {
    expect(inferSoundRole('01_Bed_ChamberStrings_Dm_84bpm.wav')).toBe('bed')
    expect(inferSoundRole('02_Keys_NoireFelt_Dm_84bpm.wav')).toBe('keys')
    expect(inferSoundRole('03_Pluck_HearthHollow_Dm_84bpm.wav')).toBe('pluck')
    expect(inferSoundRole('04_Lead_SoloViolin_Dm_84bpm.wav')).toBe('lead')
    expect(inferSoundRole('05_Bass_LowStrings_Dm_84bpm.wav')).toBe('bass')
    expect(inferSoundRole('06_Perc_TrueStrike_Dm_84bpm.wav')).toBe('perc')
    expect(inferSoundRole('07_Atmo_Straylight_Dm_84bpm.wav')).toBe('atmosphere')
  })

  it('round-trips TheoryState through ScoreDocument meta JSON', () => {
    const rtp = parseAstraDirection(THEORY_PRESETS[0]!.raw, 'road-to-perdition')
    const state = createInitialTheoryState(rtp)
    state.roleOverrides = { '10': 'pluck' }
    state.isolatedRole = 'bed'
    const encoded = theoryStateToJson(state)
    const decoded = theoryStateFromJson(encoded)!
    expect(decoded.direction.album).toBe(state.direction.album)
    expect(decoded.direction.presetId).toBe('road-to-perdition')
    expect(decoded.mode).toEqual(state.mode)
    expect(decoded.roleOverrides).toEqual({ '10': 'pluck' })
    expect(decoded.isolatedRole).toBe('bed')
  })

  it('flags avoid-list warnings when thick backbeat/low stack occurs', () => {
    const rtp = parseAstraDirection(THEORY_PRESETS[0]!.raw, 'road-to-perdition')
    const checks = evaluateAvoidRules(rtp, {
      activeRoles: [...THEORY_ROLES],
      density: 'thick',
      percChance: 0.95,
      bassGainDeltaDb: 3,
    })
    expect(checks.some((c) => c.status === 'warn')).toBe(true)
  })

  it('transposes Astra album directions cleanly to fit piece root (Eb minor → D minor)', () => {
    const rtp = parseAstraDirection(THEORY_PRESETS[0]!.raw, 'road-to-perdition')
    expect(transposeChordSymbol('Ebm/Gb', -1)).toBe('Dm/F')
    const fitted = transposeDirectionToRoot(rtp, 2) // D
    expect(fitted.typical_modes[0]).toBe('D minor')
    expect(fitted.typical_modes).toContain('D phrygian')
    expect(fitted.characteristic_progressions[0]![0]).toBe('Dm/F')
    expect(fitted.sample_anchors?.[0]?.bass_pedal_pc).toBe('F')
  })
})
