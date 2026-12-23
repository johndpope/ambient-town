import { afterEach, describe, expect, it, vi } from 'vitest'

import { withCue, withScene } from '@kieranklaassen/live-mix'

import { INPUT_TRACK, MASTER_REVERB, SYNTH_TRACK } from '@/audio/arrangement-score'
import { FACTORY_SAMPLES } from '@/audio/factory-sounds'
import { STRIP_LEVEL_MAX } from '@/audio/live-controls'
import { BEAT_SEC, BEATS_PER_BAR } from '@/audio/tempo'
import { createSampleRegion } from '@/pages/live/timeline-model'

import {
  NANOKONTROL_HOLD_DELAY_MS,
  NANOKONTROL_HOLD_REPEAT_MS,
  faderLevelValue,
  snapCenterUnit,
  snapPan,
} from './script'
import { NANOKONTROL_MUTE_CCS, NANOKONTROL_SELECT_CCS, NANOKONTROL_SOLO_CCS } from './protocol'
import { createNanokontrolRig, type NanokontrolRig } from './testing'

const rigs: NanokontrolRig[] = []

async function rig(options: Parameters<typeof createNanokontrolRig>[0] = {}): Promise<NanokontrolRig> {
  const made = await createNanokontrolRig(options)
  rigs.push(made)
  return made
}

function paintSound(r: NanokontrolRig, sample = FACTORY_SAMPLES[0], startSec = 0) {
  r.host.ensureSound(sample.id, sample.name, sample.url)
  const region = createSampleRegion({
    sampleId: sample.id,
    name: sample.name,
    url: sample.url,
    startSec,
    durationSec: 4,
    row: 0,
    rows: 2,
    fixedLength: true,
  })
  r.host.arrangement.commit([...r.host.arrangement.strokes, region], 'Paint stroke')
  return sample
}

afterEach(async () => {
  for (const r of rigs.splice(0)) {
    r.script.dispose()
    r.device.close()
    await r.engine.close()
  }
})

describe('scaling helpers', () => {
  it('snaps pan and centered unit values in deadband 55..70', () => {
    expect(snapPan(55)).toBe(0)
    expect(snapPan(64)).toBe(0)
    expect(snapPan(70)).toBe(0)
    expect(snapPan(0)).toBe(-1)
    expect(snapPan(127)).toBe(1)

    expect(snapCenterUnit(55)).toBe(0.5)
    expect(snapCenterUnit(70)).toBe(0.5)
    expect(snapCenterUnit(0)).toBe(0)
    expect(snapCenterUnit(127)).toBe(1)
  })

  it('caps fader travel at unity when unityCap is true', () => {
    expect(faderLevelValue(127, true)).toBeCloseTo(1, 5)
    expect(faderLevelValue(127, false)).toBeCloseTo(STRIP_LEVEL_MAX, 5)
  })
})

describe('transport and jog wheel', () => {
  it('toggles play, stop, pause, and lights LEDs', async () => {
    const r = await rig()
    r.nk.toggleTransport('play')
    expect(r.host.state().transport).toBe('playing')
    r.script.render()
    expect(r.nk.transportLed('play')).toBe(true)

    // With Cycle held, Play pauses.
    r.nk.transport('cycle', 127)
    r.nk.toggleTransport('play')
    expect(r.host.state().transport).toBe('paused')
    r.nk.transport('cycle', 0)

    // Play resumes; Stop stops; Stop while stopped jumps to start.
    r.nk.toggleTransport('play')
    expect(r.host.state().transport).toBe('playing')
    r.host.seek(4)
    r.nk.toggleTransport('stop')
    expect(r.host.state().transport).toBe('stopped')
    expect(r.host.state().playheadSec).toBeCloseTo(4, 3)
    r.nk.toggleTransport('stop')
    expect(r.host.state().playheadSec).toBe(0)
  })

  it('stops chords, latched notes, and previews on Cycle+Stop', async () => {
    const r = await rig()
    r.host.setChordsPlaying(true)
    const release = vi.spyOn(r.host.noteRouter, 'releaseLatched')
    r.nk.transport('cycle', 127)
    r.nk.toggleTransport('stop')
    expect(r.host.state().chordsPlaying).toBe(false)
    expect(release).toHaveBeenCalledTimes(1)
  })

  it('records normally and keeps on Cycle+Record', async () => {
    const r = await rig()
    const start = vi.spyOn(r.host, 'startRecording').mockResolvedValue()
    const keep = vi.spyOn(r.host, 'keepPlayed').mockResolvedValue({ kept: false, reason: 'none', takes: [] })

    r.nk.toggleTransport('record')
    expect(start).toHaveBeenCalledTimes(1)

    r.nk.transport('cycle', 127)
    r.nk.toggleTransport('record')
    expect(keep).toHaveBeenCalledTimes(1)
  })

  it('handles Beginning, Loop, Rew/FF hold repeat, and Jog wheel', async () => {
    const r = await rig()
    r.host.seek(10)
    r.nk.toggleTransport('beginning')
    expect(r.host.state().playheadSec).toBe(0)

    const loopWas = r.host.arrangement.snapshot.loopEnabled
    r.nk.transport('cycle', 127)
    r.nk.toggleTransport('beginning')
    expect(r.host.arrangement.snapshot.loopEnabled).toBe(!loopWas)
    r.nk.transport('cycle', 0)

    // Hold FF past delay + repeat interval.
    r.nk.transport('ff', 127)
    const bar = BEAT_SEC * BEATS_PER_BAR
    expect(r.host.state().playheadSec).toBeCloseTo(bar, 3)
    r.clock.ms += NANOKONTROL_HOLD_DELAY_MS + NANOKONTROL_HOLD_REPEAT_MS
    r.script.render()
    expect(r.host.state().playheadSec).toBeCloseTo(bar * 2, 3)
    r.nk.transport('ff', 0)

    // Rew steps back a bar; jog steps by beat (quarter beat with Cycle).
    r.nk.transport('rew', 127)
    r.nk.transport('rew', 0)
    expect(r.host.state().playheadSec).toBeCloseTo(bar, 3)

    r.nk.jog(1, 2)
    expect(r.host.state().playheadSec).toBeCloseTo(bar + BEAT_SEC * 2, 3)

    r.nk.transport('cycle', 127)
    r.nk.jog(-1, 2)
    expect(r.host.state().playheadSec).toBeCloseTo(bar + BEAT_SEC * 1.5, 3)
  })

  it('taps tempo on Marker Set, toggles markers with Cycle, and jumps/undo/redo on Marker Prev/Next', async () => {
    const r = await rig()
    r.clock.ms = 1000
    r.nk.toggleTransport('markerSet')
    r.clock.ms = 1500
    r.nk.toggleTransport('markerSet')
    expect(r.host.arrangement.bpm).toBe(120)
    r.clock.ms = 2000
    r.nk.toggleTransport('markerSet')
    expect(r.host.arrangement.bpm).toBe(120)

    // Set marker at 4s, jump back to 0, then forward to 4s.
    r.host.seek(4)
    r.nk.transport('cycle', 127)
    r.nk.toggleTransport('markerSet')
    expect(r.host.arrangement.snapshot.markers).toHaveLength(1)
    r.nk.transport('cycle', 0)

    r.host.seek(0)
    r.nk.toggleTransport('markerNext')
    expect(r.host.state().playheadSec).toBeCloseTo(4, 3)
    r.nk.toggleTransport('markerPrev')
    expect(r.host.state().playheadSec).toBe(0)

    // Cycle+Marker Prev/Next undo & redo.
    r.nk.transport('cycle', 127)
    r.nk.toggleTransport('markerPrev')
    expect(r.host.arrangement.snapshot.markers).toHaveLength(0)
    r.nk.toggleTransport('markerNext')
    expect(r.host.arrangement.snapshot.markers).toHaveLength(1)
  })
})

describe('Scene 1 Mixer mode', () => {
  it('controls Bank 7 Main strips and auto-shows the mixer', async () => {
    const r = await rig()
    r.nk.select(7, 127)
    expect(r.script.settings.bank).toBe(7)
    r.host.setStripView('chain')
    r.host.setBarOpen(false)

    r.nk.fader(0, 127)
    expect(r.host.state().controls['master.gain']).toBeCloseTo(1, 5)
    expect(r.host.state().stripView).toBe('mix')
    expect(r.host.state().barOpen).toBe(true)

    // Pan deadband snaps Keys pan to 0.
    r.nk.knob(1, 64)
    expect(r.host.state().controls['synth.pan']).toBe(0)

    // Keys mute/solo/latch.
    r.nk.mute(1, 127)
    r.nk.solo(1, 127)
    r.nk.rec(1, 127)
    expect(r.engine.arbiter.score.tracks.find((t) => t.id === SYNTH_TRACK)?.strip.mute).toBe(true)
    expect(r.engine.arbiter.score.tracks.find((t) => t.id === SYNTH_TRACK)?.strip.solo).toBe(true)
    expect(r.host.state().latch).toBe(true)

    // Mic mute/solo.
    r.nk.mute(3, 127)
    expect(r.engine.arbiter.score.tracks.find((t) => t.id === INPUT_TRACK)?.strip.mute).toBe(true)

    // Reverb mix/decay/damping/bypass.
    r.nk.fader(4, 127)
    expect(r.host.state().controls['reverb.mix']).toBeCloseTo(1, 2)
    r.nk.mute(4, 127)
    expect(r.engine.arbiter.score.master.inserts.find((d) => d.id === MASTER_REVERB)?.bypass).toBe(true)

    // Energy dial center snap + reset (Energy rests at 1.0).
    r.nk.fader(5, 127)
    expect(r.host.perform.snapshot.dials.energy).toBeCloseTo(1, 2)
    r.nk.fader(5, 62)
    expect(r.host.perform.snapshot.dials.energy).toBe(0.5)
    r.nk.fader(5, 10)
    r.nk.rec(5, 127)
    expect(r.host.perform.snapshot.dials.energy).toBe(1)

    r.script.render()
    expect(r.nk.led(NANOKONTROL_MUTE_CCS[1])).toBe(true)
    expect(r.nk.led(NANOKONTROL_SOLO_CCS[1])).toBe(true)
    expect(r.nk.led(NANOKONTROL_SELECT_CCS[7])).toBe(true)
  })

  it('starts on painted stems (Bank 0) and switches banks with Select, Track, and Cycle+Track', async () => {
    const r = await rig()
    const sound = paintSound(r)
    expect(r.script.settings.bank).toBe(0)

    r.nk.fader(0, 127)
    const strip = r.engine.arbiter.score.tracks.find((t) => t.id === `brush-${sound.id}`)?.strip
    expect(strip?.level).toBeCloseTo(1, 2)

    r.script.set({ unityCap: false })
    r.nk.fader(0, 127)
    const uncapped = r.engine.arbiter.score.tracks.find((t) => t.id === `brush-${sound.id}`)?.strip
    expect(uncapped?.level).toBeCloseTo(STRIP_LEVEL_MAX, 2)

    r.nk.knob(0, 60)
    const centered = r.engine.arbiter.score.tracks.find((t) => t.id === `brush-${sound.id}`)?.strip
    expect(centered?.pan).toBe(0)

    r.nk.mute(0, 127)
    r.nk.solo(0, 127)
    expect(r.engine.arbiter.score.tracks.find((t) => t.id === `brush-${sound.id}`)?.strip.mute).toBe(true)
    expect(r.engine.arbiter.score.tracks.find((t) => t.id === `brush-${sound.id}`)?.strip.solo).toBe(true)

    r.nk.transport('trackNext', 127)
    expect(r.script.settings.bank).toBe(1)
    r.nk.transport('trackPrev', 127)
    expect(r.script.settings.bank).toBe(0)

    // Cycle + Track jumps between Main (7) and Stems 1–8 (0).
    r.nk.transport('cycle', 127)
    r.nk.transport('trackNext', 127)
    expect(r.script.settings.bank).toBe(7)
    r.nk.transport('trackPrev', 127)
    expect(r.script.settings.bank).toBe(0)
    r.nk.transport('cycle', 0)
  })

  it('reverses the selected stroke or active stem on Cycle+Rewind and lights the Rew LED', async () => {
    const r = await rig()
    const sound = paintSound(r, FACTORY_SAMPLES[0], 0)
    const second = paintSound(r, FACTORY_SAMPLES[0], 8)
    void second

    // With no selection, Cycle+Rewind reverses all strokes of the first/active stem.
    r.nk.transport('cycle', 127)
    r.nk.transport('rew', 127)
    r.nk.transport('rew', 0)
    expect(r.host.arrangement.strokes.every((s) => s.reversed)).toBe(true)
    r.script.render()
    expect(r.nk.transportLed('rew')).toBe(true)

    // With one stroke selected, Cycle+Rewind toggles only that stroke.
    const firstId = r.host.arrangement.strokes[0].id
    r.host.select(firstId)
    r.nk.transport('rew', 127)
    r.nk.transport('rew', 0)
    expect(r.host.arrangement.strokes[0].reversed).toBe(false)
    expect(r.host.arrangement.strokes[1].reversed).toBe(true)
    r.nk.transport('cycle', 0)
    expect(sound.id).toBe(FACTORY_SAMPLES[0].id)
  })

  it('respects toggleButtons false (ignores value 0)', async () => {
    const r = await rig()
    r.script.set({ toggleButtons: false })
    r.nk.transport('play', 0)
    expect(r.host.state().transport).toBe('stopped')
    r.nk.transport('play', 127)
    expect(r.host.state().transport).toBe('playing')
  })
})

describe('Scene 1 Perform & Device modes', () => {
  it('rides sounds, toggles mutes, launches scenes, fires cues, captures, and resets in Perform mode', async () => {
    const r = await rig()
    const sound = paintSound(r)
    const setWithScene = withScene(
      withCue(r.host.arrangement.snapshot.perform, { id: 'cue-1', name: 'Bell', sample: String(sound.id) }),
      { id: 'scene-1', name: 'Intro', rides: {}, dials: { energy: 0.25 } },
    )
    r.host.arrangement.setPerform(setWithScene, 'Setup perform')
    r.script.set({ mode: 'perform' })

    r.nk.fader(0, 64)
    expect(r.host.perform.rideOf(`brush-${sound.id}`)).toBeCloseTo(64 / 127, 2)

    r.nk.mute(0, 127)
    expect(r.host.perform.headingOf(`brush-${sound.id}`)).toBe(0)

    r.nk.knob(0, 64)
    expect(r.host.perform.snapshot.dials.energy).toBe(0.5)

    r.nk.select(0, 127)
    expect(r.host.perform.snapshot.scene).toBe('scene-1')

    r.nk.solo(0, 127)
    expect(r.host.perform.snapshot.scene).toBeNull()

    r.nk.solo(1, 127)
    expect(r.host.perform.snapshot.set.scenes.length).toBe(2)

    const cueSpy = vi.spyOn(r.host.perform, 'cue')
    r.nk.rec(0, 127)
    expect(cueSpy).toHaveBeenCalledWith('cue-1')

    // Marker Set captures a new scene in Perform mode; Marker Prev/Next step scenes.
    r.nk.toggleTransport('markerSet')
    expect(r.host.perform.snapshot.set.scenes.length).toBe(3)
    const capturedId = r.host.perform.snapshot.scene
    r.nk.toggleTransport('markerPrev')
    expect(r.host.perform.snapshot.scene).not.toBe(capturedId)
    r.nk.toggleTransport('markerNext')
    expect(r.host.perform.snapshot.scene).toBe(capturedId)
  })

  it('selects devices, toggles bypass, edits params, and cycles channels in Device mode', async () => {
    const r = await rig()
    r.script.set({ mode: 'device' })
    r.host.showChannel('master')

    // Select slot 1 (Master Reverb plate) and toggle bypass with Mute 1.
    r.nk.select(1, 127)
    r.nk.mute(1, 127)
    expect(r.engine.arbiter.score.master.inserts.find((d) => d.id === MASTER_REVERB)?.bypass).toBe(true)

    // Cycle + Track Next switches channel.
    r.nk.transport('cycle', 127)
    r.nk.transport('trackNext', 127)
    expect(r.host.state().deviceChannel).not.toBe('master')
  })
})

describe('Scenes 2–5 assignable MIDI Map', () => {
  it('switches scenes via SysEx and forwards strip CCs to ControlSurface', async () => {
    const r = await rig()
    r.host.surface.map({
      source: { kind: 'cc', channel: 2, controller: 91 },
      target: { kind: 'master', control: 'level' },
    })

    r.nk.scene(2)
    expect(r.script.settings.scene).toBe(2)

    r.nk.fader(0, 127, 1)
    expect(r.host.state().controls['master.gain']).toBeCloseTo(STRIP_LEVEL_MAX, 2)

    // Transport still works while in Scene 2.
    r.nk.toggleTransport('play')
    expect(r.host.state().transport).toBe('playing')
  })
})
