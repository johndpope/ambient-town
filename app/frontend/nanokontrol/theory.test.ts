import { describe, expect, it } from 'vitest'

import { runTool } from '@/agent/run'

import { createNanokontrolRig } from './testing'

describe('nanoKONTROL Studio theory mode', () => {
  it('controls the 7 role layers on strips 1-7 and Theory Master on strip 8', async () => {
    const rig = await createNanokontrolRig({ settings: { mode: 'theory' } })
    try {
      await runTool(rig.host, 'set_theory_direction', { preset: 'road-to-perdition' }, 'script')

      // Strip 0 = bed gain fader + chance knob
      rig.nk.fader(0, 127)
      expect(rig.host.arrangement.snapshot.theory?.roleSettings.bed?.gainDeltaDb).toBe(6)
      rig.nk.knob(0, 0)
      expect(rig.host.arrangement.snapshot.theory?.roleSettings.bed?.chance).toBeCloseTo(0.1, 2)

      // Strip 0 solo isolates bed; select proposes a ghost stroke
      rig.nk.solo(0)
      expect(rig.host.arrangement.snapshot.theory?.isolatedRole).toBe('bed')
      rig.nk.select(0)
      expect(rig.host.proposals.snapshot.waiting.length).toBeGreaterThanOrEqual(1)

      // Strip 7 = Theory Master: Energy fader, Chords mute, Density solo, Mood rec, Mutate select
      rig.nk.fader(7, 64)
      expect(rig.host.perform.snapshot.dials.energy).toBeCloseTo(64 / 127, 2)
      rig.nk.mute(7)
      expect(rig.host.state().chordsPlaying).toBe(true)
      const densityBefore = rig.host.arrangement.snapshot.theory?.density
      rig.nk.solo(7)
      expect(rig.host.arrangement.snapshot.theory?.density).not.toBe(densityBefore)
      const moodBefore = rig.host.arrangement.snapshot.theory?.mood
      rig.nk.rec(7)
      expect(rig.host.arrangement.snapshot.theory?.mood).not.toBe(moodBefore)
      const cursorBefore = rig.host.arrangement.snapshot.theory?.mutationCursor ?? 0
      rig.nk.select(7)
      expect(rig.host.arrangement.snapshot.theory?.mutationCursor).toBe(cursorBefore + 1)

      const strips = rig.script.strips()
      expect(strips).toHaveLength(8)
      expect(strips[0]!.label).toBe('Bed')
      expect(strips[7]!.label).toBe('Theory Master')
    } finally {
      rig.script.dispose()
      rig.device.close()
      await rig.engine.close()
    }
  })
})
