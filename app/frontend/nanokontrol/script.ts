// The KORG nanoKONTROL Studio script: maps the hardware's transport, jog
// wheel, 8 faders, 8 knobs, and 32 strip buttons onto Ambient Town's own
// functions. Holds no duplicate copy of app state: every event and every
// render() reads AgentHost afresh, so changes made on screen, by an agent, or
// on a Push are reflected immediately in the LEDs and readings.
//
// Scene 1 runs the selected mode (Mixer, Perform, or Device). Scenes 2–5
// forward their strip controls directly to the page's MIDI Map ControlSurface
// (192 assignable controls) while global transport and the jog wheel stay live.

import { absoluteEvent, findDevice, findStripHost, isMapped, withScene } from '@kieranklaassen/live-mix'

import type { AgentHost } from '@/agent/host'
import { INPUT_TRACK, MASTER_REVERB, SYNTH_TRACK, inTheMix } from '@/audio/arrangement-score'
import { STRIP_LEVEL_MAX, liveControl } from '@/audio/live-controls'
import { BEAT_SEC, BEATS_PER_BAR, LOOP_LENGTH_SEC, MAX_BPM, MIN_BPM } from '@/audio/tempo'
import { THEORY_ROLES, type TheoryDensity, type TheoryMood, type TheoryRole } from '@/audio/theory-direction'
import { DEVICE_CHANNELS } from '@/pages/live/device-strip'
import {
  addMarker,
  markerAt,
  markerPlaceFor,
  nextMarker,
  previousMarker,
  removeMarker,
} from '@/pages/live/markers'
import { PERFORM_DIALS, isIn, storableSet } from '@/pages/live/perform'
import { deckSounds, nextSceneName, resetHasWork, sceneIdFor } from '@/pages/live/perform-view'
import { reverseClip } from '@/pages/live/timeline-clips'
import { channelDevices, soundMix, soundParam, toggleSound } from '@/push/devices'

import {
  DEFAULT_NANOKONTROL_SETTINGS,
  NANOKONTROL_BANK_MAX,
  NANOKONTROL_BANKS,
  type NanokontrolButtonReading,
  type NanokontrolScene,
  type NanokontrolSettings,
  type NanokontrolStripReading,
} from './model'
import {
  NANOKONTROL_BUTTON_NAMES,
  NANOKONTROL_FADER_CCS,
  NANOKONTROL_KNOB_CCS,
  NANOKONTROL_MUTE_CCS,
  NANOKONTROL_REC_CCS,
  NANOKONTROL_SELECT_CCS,
  NANOKONTROL_SOLO_CCS,
  NANOKONTROL_TRANSPORT_CCS,
  type NanokontrolDevice,
  type NanokontrolEvent,
  type NanokontrolTransportButton,
} from './protocol'

export interface NanokontrolScriptHost {
  page(): AgentHost | null
}

export interface NanokontrolScriptOptions {
  settings?: NanokontrolSettings
  onSettingsChange?: (settings: NanokontrolSettings) => void
  now?: () => number
}

/** Taps further apart than this start counting tap tempo again. */
export const NANOKONTROL_TAP_GAP_MS = 2000
/** Delay before holding Rew/FF begins repeating. */
export const NANOKONTROL_HOLD_DELAY_MS = 400
/** Interval between repeated playhead steps while Rew/FF is held. */
export const NANOKONTROL_HOLD_REPEAT_MS = 160
/** The Mixer bank reserved for Main controls (Master, Keys, Strokes, Mic, Reverb, Dials). Banks 0–6 are painted stems. */
export const NANOKONTROL_MAIN_BANK = 7
/** Distance from center (0.5) where a Perform dial is treated as resting. */
const DIAL_REST_EPSILON = 0.01

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value))
}

/** Pan with a center deadband (raw 55..70 snaps cleanly to 0), matching knksflstudio. */
export function snapPan(raw: number): number {
  if (raw >= 55 && raw <= 70) return 0
  return clamp((raw - 63.5) / 63.5, -1, 1)
}

/** Normalised 0..1 value with a center deadband (raw 55..70 snaps cleanly to 0.5). */
export function snapCenterUnit(raw: number): number {
  if (raw >= 55 && raw <= 70) return 0.5
  return clamp(raw / 127, 0, 1)
}

/** Fader raw 0..127 mapped to mixer strip level (unity 1.0 when unityCap is true, else STRIP_LEVEL_MAX). */
export function faderLevelValue(raw: number, unityCap: boolean): number {
  return clamp(raw / 127, 0, 1) * (unityCap ? 1 : STRIP_LEVEL_MAX)
}

/** Fader raw 0..127 mapped to a normalised 0..1 unit over STRIP_LEVEL_MAX. */
export function faderLevelUnit(raw: number, unityCap: boolean): number {
  return clamp(raw / 127, 0, 1) * (unityCap ? 1 / STRIP_LEVEL_MAX : 1)
}

function decibels(gain: number): string {
  if (gain <= 0.0005) return '-inf dB'
  const db = 20 * Math.log10(gain)
  return `${db >= 0 ? '+' : ''}${db.toFixed(1)} dB`
}

function panText(pan: number): string {
  if (Math.abs(pan) < 0.01) return 'C'
  const pct = Math.round(Math.abs(pan) * 100)
  return pan < 0 ? `L ${pct}` : `R ${pct}`
}

function percentText(unit: number): string {
  return `${Math.round(clamp(unit, 0, 1) * 100)} %`
}

function setLiveControlValue(page: AgentHost, id: Parameters<typeof liveControl>[0], value: number): void {
  const spec = liveControl(id)
  page.setControl(id, clamp(value, spec.min, spec.max))
}

function toggleMasterReverbBypass(page: AgentHost): void {
  const engine = page.engine()
  if (!engine) return
  const found = findDevice(engine.arbiter.score, MASTER_REVERB)
  if (!found) return
  engine.arbiter.apply({ type: 'device.bypass', device: MASTER_REVERB, bypass: !found.device.bypass })
  engine.arbiter.endGesture()
}

function masterReverbBypassed(page: AgentHost): boolean {
  const engine = page.engine()
  if (!engine) return false
  return findDevice(engine.arbiter.score, MASTER_REVERB)?.device.bypass ?? false
}

function toggleFixedTrack(page: AgentHost, owner: string, what: 'mute' | 'solo'): void {
  const engine = page.engine()
  if (!engine) return
  const strip = findStripHost(engine.arbiter.score, owner)?.strip
  if (!strip) return
  engine.arbiter.apply(
    what === 'mute'
      ? { type: 'strip.mute', owner, mute: !strip.mute }
      : { type: 'strip.solo', owner, solo: !strip.solo },
  )
  engine.arbiter.endGesture()
}

function fixedTrackMix(page: AgentHost, owner: string): { mute: boolean; solo: boolean } {
  const engine = page.engine()
  if (!engine) return { mute: false, solo: false }
  const strip = findStripHost(engine.arbiter.score, owner)?.strip
  return { mute: strip?.mute ?? false, solo: strip?.solo ?? false }
}

const MAIN_STRIP_LABELS = ['Master', 'Keys', 'Strokes', 'Mic', 'Reverb', 'Energy', 'Space', 'Tone'] as const

const TRANSPORT_ORDER: readonly NanokontrolTransportButton[] = [
  'cycle',
  'play',
  'stop',
  'record',
  'beginning',
  'rew',
  'ff',
  'markerSet',
  'markerPrev',
  'markerNext',
  'trackPrev',
  'trackNext',
]

export class NanokontrolScript {
  private settingsValue: NanokontrolSettings
  private shift = false
  private deviceIndex = 0
  private taps: number[] = []
  private heldMove: { dir: 1 | -1; since: number; last: number } | null = null
  private readonly now: () => number
  private readonly unsubscribe: () => void

  constructor(
    private readonly device: NanokontrolDevice,
    private readonly host: NanokontrolScriptHost,
    private readonly options: NanokontrolScriptOptions = {},
  ) {
    this.settingsValue = options.settings ?? DEFAULT_NANOKONTROL_SETTINGS
    this.now = options.now ?? (() => Date.now())
    this.unsubscribe = device.on((event) => this.handle(event))
  }

  get settings(): NanokontrolSettings {
    return this.settingsValue
  }

  set(patch: Partial<NanokontrolSettings>): void {
    const next: NanokontrolSettings = {
      ...this.settingsValue,
      ...patch,
    }
    next.bank = clamp(Math.round(next.bank), 0, NANOKONTROL_BANK_MAX)
    const same = (Object.keys(next) as (keyof NanokontrolSettings)[]).every(
      (key) => next[key] === this.settingsValue[key],
    )
    if (same) return
    this.settingsValue = next
    this.options.onSettingsChange?.(next)
  }

  dispose(): void {
    this.unsubscribe()
    this.heldMove = null
    this.shift = false
  }

  // Event handling -------------------------------------------------------------------

  handle(event: NanokontrolEvent): void {
    const page = this.host.page()
    if (!page) return

    if (event.type === 'scene') {
      this.set({ scene: event.scene })
      return
    }

    if (event.type === 'transport') {
      this.handleTransport(page, event.button, event.value)
      return
    }

    if (event.type === 'jog') {
      const steps = Math.max(1, event.steps)
      const stepSec = this.shift ? BEAT_SEC / 4 : BEAT_SEC
      this.movePlayhead(page, event.direction * steps * stepSec)
      return
    }

    // Without SysEx (or when the browser refused it), follow scene changes by MIDI channel 0..4.
    if (event.channel >= 0 && event.channel <= 4) {
      const inferred = (event.channel + 1) as NanokontrolScene
      if (inferred !== this.settingsValue.scene) {
        this.set({ scene: inferred })
      }
    }

    // Scenes 2–5 (MIDI channels 1–4) act as 192 freely assignable MIDI Map controls.
    if (event.channel >= 1 && event.channel <= 4) {
      page.surface.handle(
        absoluteEvent({ kind: 'cc', channel: event.channel + 1, controller: event.controller }, event.value / 127, event.value),
      )
      return
    }

    if (event.type === 'cc') {
      page.surface.handle(
        absoluteEvent({ kind: 'cc', channel: event.channel + 1, controller: event.controller }, event.value / 127, event.value),
      )
      return
    }

    if (this.settingsValue.mode === 'perform') {
      this.handlePerform(page, event)
    } else if (this.settingsValue.mode === 'device') {
      this.handleDevice(page, event)
    } else if (this.settingsValue.mode === 'theory') {
      this.handleTheory(page, event)
    } else {
      this.handleMixer(page, event)
    }
  }

  private isActionPress(value: number): boolean {
    return this.settingsValue.toggleButtons ? true : value >= 64
  }

  private movePlayhead(page: AgentHost, bySec: number): void {
    page.seek(clamp(page.state().playheadSec + bySec, 0, LOOP_LENGTH_SEC))
  }

  private showMixerIfWanted(page: AgentHost): void {
    if (!this.settingsValue.autoShowMixer) return
    const state = page.state()
    if (state.stripView !== 'mix') page.setStripView('mix')
    if (!state.barOpen) page.setBarOpen(true)
  }

  private handleTransport(page: AgentHost, button: NanokontrolTransportButton, value: number): void {
    const state = page.state()
    const { arrangement } = page
    const { snapshot } = arrangement

    // Cycle, Rewind, and Fast Forward are always momentary on the hardware.
    if (button === 'cycle') {
      this.shift = value >= 64
      return
    }
    if (button === 'rew' || button === 'ff') {
      const dir: 1 | -1 = button === 'ff' ? 1 : -1
      if (value >= 64) {
        if (button === 'rew' && this.shift) {
          this.reverseSelectedStem(page)
          return
        }
        const step = this.shift ? BEAT_SEC : BEAT_SEC * BEATS_PER_BAR
        this.movePlayhead(page, dir * step)
        const now = this.now()
        this.heldMove = { dir, since: now, last: now }
      } else if (this.heldMove?.dir === dir) {
        this.heldMove = null
      }
      return
    }

    if (!this.isActionPress(value)) return

    switch (button) {
      case 'play':
        if (this.shift) {
          page.setTransport(state.transport === 'playing' ? 'paused' : 'playing')
        } else {
          page.setTransport(state.transport === 'playing' ? 'stopped' : 'playing')
        }
        return
      case 'stop':
        if (this.shift) {
          if (page.perform.snapshot.queued) {
            page.perform.cancel()
            return
          }
          page.setChordsPlaying(false)
          page.noteRouter.releaseLatched()
          page.stopSample()
          page.stopPreview()
          return
        }
        if (state.transport === 'stopped' && state.playheadSec > 0) {
          page.seek(0)
        } else {
          page.setTransport('stopped')
        }
        return
      case 'record':
        if (this.shift) {
          void page.keepPlayed().catch(() => undefined)
        } else if (state.recording.state === 'idle') {
          void page.startRecording().catch(() => undefined)
        } else {
          void page.stopRecording().catch(() => undefined)
        }
        return
      case 'beginning':
        if (this.shift) {
          arrangement.setLoopEnabled(!snapshot.loopEnabled)
        } else {
          page.seek(0)
        }
        return
      case 'markerSet':
        if (this.shift) {
          this.toggleMarker(page)
        } else if (this.inPerformScene()) {
          this.captureScene(page)
        } else {
          this.tapTempo(page)
        }
        return
      case 'markerPrev':
        if (this.shift) {
          arrangement.undo()
        } else if (this.inPerformScene() && page.perform.snapshot.set.scenes.length > 0) {
          this.stepPerformScene(page, -1)
        } else {
          const playing = state.transport === 'playing'
          page.seek(previousMarker(snapshot.markers, state.playheadSec, playing)?.sec ?? 0)
        }
        return
      case 'markerNext':
        if (this.shift) {
          arrangement.redo()
        } else if (this.inPerformScene() && page.perform.snapshot.set.scenes.length > 0) {
          this.stepPerformScene(page, 1)
        } else {
          const next = nextMarker(snapshot.markers, state.playheadSec)
          if (next) page.seek(next.sec)
        }
        return
      case 'trackPrev':
        this.stepBank(page, -1)
        return
      case 'trackNext':
        this.stepBank(page, 1)
        return
    }
  }

  private toggleMarker(page: AgentHost): void {
    const state = page.state()
    const { arrangement } = page
    const { markers } = arrangement.snapshot
    const playing = state.transport === 'playing'
    const there = playing ? null : markerAt(markers, state.playheadSec)
    if (there) {
      arrangement.setMarkers(removeMarker(markers, there.id), 'Remove marker')
      return
    }
    const at = markerPlaceFor(state.playheadSec, playing)
    const edit = addMarker(markers, at)
    if (edit.markers !== markers) arrangement.setMarkers(edit.markers, 'Set marker')
  }

  private tapTempo(page: AgentHost): void {
    const now = this.now()
    if (this.taps.length > 0 && now - this.taps[this.taps.length - 1] > NANOKONTROL_TAP_GAP_MS) {
      this.taps = []
    }
    this.taps = [...this.taps, now].slice(-5)
    if (this.taps.length < 2) return
    const span = this.taps[this.taps.length - 1] - this.taps[0]
    const bpm = clamp(Math.round(60000 / (span / (this.taps.length - 1))), MIN_BPM, MAX_BPM)
    page.setTempo(bpm, NANOKONTROL_TAP_GAP_MS)
  }

  private stepBank(page: AgentHost, dir: -1 | 1): void {
    if (this.settingsValue.mode === 'device' && this.shift) {
      const current = DEVICE_CHANNELS.findIndex((channel) => channel.id === page.state().deviceChannel)
      const next = (current + dir + DEVICE_CHANNELS.length) % DEVICE_CHANNELS.length
      page.showChannel(DEVICE_CHANNELS[next].id)
      this.deviceIndex = 0
      this.set({ bank: 0 })
      return
    }
    if (this.settingsValue.mode === 'mixer' && this.shift) {
      this.set({ bank: dir < 0 ? 0 : NANOKONTROL_MAIN_BANK })
      return
    }
    this.set({ bank: clamp(this.settingsValue.bank + dir, 0, NANOKONTROL_BANK_MAX) })
  }

  private inPerformScene(): boolean {
    return this.settingsValue.scene === 1 && this.settingsValue.mode === 'perform'
  }

  private captureScene(page: AgentHost): void {
    const { set } = page.perform.snapshot
    const name = nextSceneName(set)
    const scene = page.perform.capture({ id: sceneIdFor(set, name), name })
    page.arrangement.setPerform(storableSet(withScene(set, scene)), 'Capture scene')
    page.perform.go(scene.id, { quantize: 'none', morphBars: 0 })
  }

  private stepPerformScene(page: AgentHost, dir: -1 | 1): void {
    const { set, scene: active, queued } = page.perform.snapshot
    const scenes = set.scenes
    if (scenes.length === 0) return
    const currentId = queued ?? active
    const currentIndex = scenes.findIndex((entry) => entry.id === currentId)
    const nextIndex =
      currentIndex < 0
        ? dir > 0
          ? 0
          : scenes.length - 1
        : (currentIndex + dir + scenes.length) % scenes.length
    page.perform.go(scenes[nextIndex].id)
  }

  private targetStemReversed(page: AgentHost): boolean {
    const state = page.state()
    const { strokes } = page.arrangement
    if (state.selectedId) {
      const selected = strokes.find((stroke) => stroke.id === state.selectedId)
      if (selected) return selected.reversed
    }
    if (state.activeSound) {
      const stem = strokes.filter((stroke) => stroke.sampleId === state.activeSound?.sampleId)
      if (stem.length > 0) return stem.some((stroke) => stroke.reversed)
    }
    if (strokes.length > 0) {
      const firstId = strokes[0].sampleId
      return strokes.filter((stroke) => stroke.sampleId === firstId).some((stroke) => stroke.reversed)
    }
    return false
  }

  private reverseSelectedStem(page: AgentHost): void {
    const state = page.state()
    const { arrangement } = page
    const { strokes } = arrangement
    if (state.selectedId) {
      const index = strokes.findIndex((stroke) => stroke.id === state.selectedId)
      if (index >= 0) {
        arrangement.commit(
          strokes.map((stroke, i) => (i === index ? reverseClip(stroke) : stroke)),
          'Reverse stroke',
        )
        return
      }
    }
    const targetSampleId =
      state.activeSound && strokes.some((stroke) => stroke.sampleId === state.activeSound?.sampleId)
        ? state.activeSound.sampleId
        : strokes[0]?.sampleId
    if (targetSampleId === undefined) return
    arrangement.commit(
      strokes.map((stroke) => (stroke.sampleId === targetSampleId ? reverseClip(stroke) : stroke)),
      'Reverse stem',
    )
  }

  private paintedSounds(page: AgentHost) {
    return page.arrangement.snapshot.sounds.filter(inTheMix)
  }

  // Scene 1: Mixer -------------------------------------------------------------------

  private handleMixer(
    page: AgentHost,
    event: Extract<NanokontrolEvent, { type: 'fader' | 'knob' | 'stripButton' }>,
  ): void {
    const { bank, unityCap } = this.settingsValue

    if (event.type === 'stripButton' && event.kind === 'select') {
      if (this.isActionPress(event.value)) this.set({ bank: event.strip })
      return
    }

    if (event.type === 'fader' || event.type === 'knob') {
      this.showMixerIfWanted(page)
    }

    if (bank === NANOKONTROL_MAIN_BANK) {
      this.handleMainBank(page, event)
      return
    }

    const sound = this.paintedSounds(page)[bank * 8 + event.strip]
    if (!sound) return
    const engine = page.engine()

    if (event.type === 'fader') {
      if (engine) soundParam(engine, sound.sampleId, 'level').set(faderLevelUnit(event.value, unityCap), `nanokontrol:sound:${sound.sampleId}:level`)
      return
    }
    if (event.type === 'knob') {
      if (engine) soundParam(engine, sound.sampleId, 'pan').set((snapPan(event.value) + 1) / 2, `nanokontrol:sound:${sound.sampleId}:pan`)
      return
    }
    if (!this.isActionPress(event.value)) return
    if (event.kind === 'mute') {
      if (engine) toggleSound(engine, sound.sampleId, 'mute')
    } else if (event.kind === 'solo') {
      if (engine) toggleSound(engine, sound.sampleId, 'solo')
    } else if (event.kind === 'rec') {
      const entry = page.state().sounds.find((item) => item.id === sound.sampleId)
      if (entry) page.pickBrush(entry)
      page.showChannel('sound')
    }
  }

  private handleMainBank(
    page: AgentHost,
    event: Extract<NanokontrolEvent, { type: 'fader' | 'knob' | 'stripButton' }>,
  ): void {
    const { unityCap } = this.settingsValue
    const state = page.state()

    if (event.type === 'fader') {
      switch (event.strip) {
        case 0:
          setLiveControlValue(page, 'master.gain', faderLevelValue(event.value, unityCap))
          return
        case 1:
          setLiveControlValue(page, 'synth.level', faderLevelValue(event.value, unityCap))
          return
        case 2:
          setLiveControlValue(page, 'clips.level', faderLevelValue(event.value, unityCap))
          return
        case 3:
          setLiveControlValue(page, 'input.level', faderLevelValue(event.value, unityCap))
          return
        case 4:
          setLiveControlValue(page, 'reverb.mix', event.value / 127)
          return
        case 5:
        case 6:
        case 7: {
          const dial = PERFORM_DIALS[event.strip - 5]
          if (dial) page.perform.dial(dial.id, snapCenterUnit(event.value))
          return
        }
      }
      return
    }

    if (event.type === 'knob') {
      switch (event.strip) {
        case 0:
          setLiveControlValue(page, 'reverb.mix', event.value / 127)
          return
        case 1:
          setLiveControlValue(page, 'synth.pan', snapPan(event.value))
          return
        case 2:
          setLiveControlValue(page, 'clips.pan', snapPan(event.value))
          return
        case 3:
          setLiveControlValue(page, 'input.pan', snapPan(event.value))
          return
        case 4:
          setLiveControlValue(page, this.shift ? 'reverb.damping' : 'reverb.decay', event.value / 127)
          return
        case 5:
        case 6:
        case 7: {
          const dial = PERFORM_DIALS[event.strip - 5]
          if (dial) page.perform.dial(dial.id, snapCenterUnit(event.value))
          return
        }
      }
      return
    }

    if (!this.isActionPress(event.value)) return
    switch (event.strip) {
      case 0:
        if (event.kind === 'rec') page.showChannel('master')
        return
      case 1:
        if (event.kind === 'mute') toggleFixedTrack(page, SYNTH_TRACK, 'mute')
        else if (event.kind === 'solo') toggleFixedTrack(page, SYNTH_TRACK, 'solo')
        else if (event.kind === 'rec') page.setLatch(!state.latch)
        return
      case 2:
        if (event.kind === 'rec') page.setScaleOn(!state.scaleOn)
        return
      case 3:
        if (event.kind === 'mute') toggleFixedTrack(page, INPUT_TRACK, 'mute')
        else if (event.kind === 'solo') toggleFixedTrack(page, INPUT_TRACK, 'solo')
        else if (event.kind === 'rec') {
          if (state.input.enabled) page.disableLiveInput()
          else void page.enableLiveInput().catch(() => undefined)
        }
        return
      case 4:
        if (event.kind === 'mute') toggleMasterReverbBypass(page)
        return
      case 5:
      case 6:
      case 7:
        if (event.kind === 'rec') {
          const dial = PERFORM_DIALS[event.strip - 5]
          if (dial) page.perform.dial(dial.id, dial.rest)
        }
        return
    }
  }

  // Scene 1: Perform -----------------------------------------------------------------

  private handleTheory(
    page: AgentHost,
    event: Extract<NanokontrolEvent, { type: 'fader' | 'knob' | 'stripButton' }>,
  ): void {
    const theory = page.arrangement.snapshot.theory
    if (event.strip === 7) {
      if (event.type === 'fader') {
        page.perform.dial(PERFORM_DIALS[0].id, clamp(event.value / 127, 0, 1), { seconds: 0.4 })
        return
      }
      if (event.type === 'knob') {
        page.perform.dial(PERFORM_DIALS[2].id, snapCenterUnit(event.value), { seconds: 0.4 })
        return
      }
      if (!this.isActionPress(event.value)) return
      if (event.kind === 'mute') {
        page.setChordsPlaying(!page.state().chordsPlaying)
      } else if (event.kind === 'solo') {
        const densities: readonly TheoryDensity[] = ['sparse', 'normal', 'thick']
        const next = densities[((theory ? densities.indexOf(theory.density) : 0) + 1) % densities.length]!
        page.applyTheoryIntent({ density: next })
      } else if (event.kind === 'rec') {
        const moods: readonly TheoryMood[] = ['darker', 'warmer', 'unease', 'tenderness']
        const next = moods[((theory ? moods.indexOf(theory.mood) : 0) + 1) % moods.length]!
        page.applyTheoryIntent({ mood: next })
      } else if (event.kind === 'select') {
        page.mutateTheory({ action: 'accept' })
      }
      return
    }

    const role = THEORY_ROLES[event.strip]
    if (!role || !theory) return
    if (event.type === 'fader') {
      const gainDeltaDb = Math.round(((event.value / 127) * 12 - 6) * 2) / 2
      const prev = theory.roleSettings[role] ?? {}
      page.arrangement.setTheory(
        {
          ...theory,
          roleSettings: { ...theory.roleSettings, [role]: { ...prev, gainDeltaDb } },
        },
        `Tune ${role} gain`,
      )
      return
    }
    if (event.type === 'knob') {
      const chance = Math.round((0.1 + (event.value / 127) * 0.9) * 20) / 20
      const prev = theory.roleSettings[role] ?? {}
      page.arrangement.setTheory(
        {
          ...theory,
          roleSettings: { ...theory.roleSettings, [role]: { ...prev, chance } },
        },
        `Tune ${role} chance`,
      )
      return
    }
    if (!this.isActionPress(event.value)) return
    if (event.kind === 'mute') {
      page.applyTheoryIntent({ roleDelta: { [role]: 'out' } })
    } else if (event.kind === 'solo') {
      page.applyTheoryIntent({ isolateRole: theory.isolatedRole === role ? null : role })
    } else if (event.kind === 'select') {
      page.proposeTheoryGhost({ role })
    }
  }

  private handlePerform(
    page: AgentHost,
    event: Extract<NanokontrolEvent, { type: 'fader' | 'knob' | 'stripButton' }>,
  ): void {
    const sounds = deckSounds(page.arrangement.snapshot.sounds, page.state().brushColours)
    const sound = sounds[this.settingsValue.bank * 8 + event.strip]
    const { set } = page.perform.snapshot

    if (event.type === 'fader') {
      if (!sound) return
      const scale = this.settingsValue.unityCap ? 1 : 2
      page.perform.ride(sound.track, (event.value / 127) * scale, { quantize: 'none' })
      return
    }

    if (event.type === 'knob') {
      if (event.strip < 3) {
        const dial = PERFORM_DIALS[event.strip]
        if (dial) page.perform.dial(dial.id, snapCenterUnit(event.value))
      } else if (event.strip === 3) {
        setLiveControlValue(page, 'master.gain', faderLevelValue(event.value, this.settingsValue.unityCap))
      } else if (event.strip === 4) {
        setLiveControlValue(page, 'reverb.mix', event.value / 127)
      }
      return
    }

    if (!this.isActionPress(event.value)) return
    if (event.kind === 'mute') {
      if (sound) page.perform.toggle(sound.track)
    } else if (event.kind === 'select') {
      const scene = set.scenes[event.strip]
      if (scene) page.perform.go(scene.id)
    } else if (event.kind === 'rec') {
      const cue = set.cues[event.strip]
      if (cue) page.perform.cue(cue.id)
    } else if (event.kind === 'solo') {
      if (event.strip === 0) {
        page.perform.reset()
      } else if (event.strip === 1) {
        this.captureScene(page)
      }
    }
  }

  // Scene 1: Device ------------------------------------------------------------------

  private handleDevice(
    page: AgentHost,
    event: Extract<NanokontrolEvent, { type: 'fader' | 'knob' | 'stripButton' }>,
  ): void {
    const devices = channelDevices(page, page.state().deviceChannel)
    const activeIndex = clamp(this.deviceIndex, 0, Math.max(0, devices.length - 1))
    const active = devices[activeIndex]

    if (event.type === 'fader') {
      const param = active?.params[this.settingsValue.bank * 8 + event.strip]
      if (param) param.set(clamp(event.value / 127, 0, 1), `nanokontrol:device:${param.key}`)
      return
    }

    if (event.type === 'knob') {
      const param = active?.params[this.settingsValue.bank * 8 + 8 + event.strip]
      if (param) param.set(clamp(event.value / 127, 0, 1), `nanokontrol:device:${param.key}`)
      return
    }

    if (!this.isActionPress(event.value)) return
    if (event.kind === 'select') {
      if (event.strip < devices.length) {
        this.deviceIndex = event.strip
        this.set({ bank: 0 })
      }
    } else if (event.kind === 'mute') {
      devices[event.strip]?.power?.toggle()
    }
  }

  // LEDs & periodic tick -------------------------------------------------------------

  private beatLit(page: AgentHost): boolean {
    const state = page.state()
    if (!this.settingsValue.beat || state.transport !== 'playing') return false
    return state.playheadSec % BEAT_SEC < BEAT_SEC * 0.25
  }

  private transportLed(page: AgentHost, button: NanokontrolTransportButton): boolean {
    const state = page.state()
    const { snapshot } = page.arrangement
    switch (button) {
      case 'cycle':
        return this.shift
      case 'play':
        return state.transport === 'playing'
      case 'stop':
        return state.transport !== 'stopped'
      case 'record':
        return state.recording.state !== 'idle'
      case 'beginning':
        return this.shift ? snapshot.loopEnabled : state.playheadSec > 0
      case 'rew':
        if (this.shift) return this.targetStemReversed(page)
        return this.heldMove?.dir === -1
      case 'ff':
        return this.heldMove?.dir === 1
      case 'markerSet':
        if (this.shift) return markerAt(snapshot.markers, state.playheadSec) !== null
        return this.beatLit(page)
      case 'markerPrev':
        if (this.shift) return snapshot.canUndo
        if (this.inPerformScene() && page.perform.snapshot.set.scenes.length > 0) return true
        return snapshot.markers.length > 0
      case 'markerNext':
        if (this.shift) return snapshot.canRedo
        if (this.inPerformScene() && page.perform.snapshot.set.scenes.length > 0) return true
        return snapshot.markers.length > 0
      case 'trackPrev':
        return this.settingsValue.bank > 0
      case 'trackNext':
        return this.settingsValue.bank < NANOKONTROL_BANK_MAX
    }
  }

  private transportDoes(button: NanokontrolTransportButton): string {
    switch (button) {
      case 'cycle':
        return 'Hold as Shift for secondary button functions'
      case 'play':
        return 'Plays and stops. With Cycle, pauses and resumes'
      case 'stop':
        return 'Stops, or jumps to start when stopped. With Cycle, stops queued scene, chords, latched notes, and previews'
      case 'record':
        return 'Starts or stops live input recording. With Cycle, keeps what was just played'
      case 'beginning':
        return 'Jumps to the start of the piece. With Cycle, toggles loop'
      case 'rew':
        return 'Steps playhead back a bar (repeats while held). With Cycle, reverses the selected stroke or active stem'
      case 'ff':
        return 'Steps playhead forward a bar (repeats while held). With Cycle, a beat'
      case 'markerSet':
        return 'Tap tempo (or captures a scene in Perform mode). With Cycle, sets or removes a marker at the playhead'
      case 'markerPrev':
        return 'Previous marker (or previous scene in Perform mode). With Cycle, undo'
      case 'markerNext':
        return 'Next marker (or next scene in Perform mode). With Cycle, redo'
      case 'trackPrev':
        return 'Previous stem bank (with Cycle: Stems 1–8 in Mixer, previous channel in Device)'
      case 'trackNext':
        return 'Next stem bank (with Cycle: Main bank in Mixer, next channel in Device)'
    }
  }

  private stripState(page: AgentHost, strip: number): NanokontrolStripReading {
    const state = page.state()
    const { mode, bank } = this.settingsValue

    if (mode === 'perform') {
      const sounds = deckSounds(page.arrangement.snapshot.sounds, state.brushColours)
      const sound = sounds[bank * 8 + strip]
      const perf = page.perform.snapshot
      const scene = perf.set.scenes[strip]
      const cue = perf.set.cues[strip]
      return {
        index: strip,
        label: sound?.name ?? `Strip ${strip + 1}`,
        fader: sound ? `${Math.round(page.perform.rideOf(sound.track) * 100)} %` : null,
        knob:
          strip < 3
            ? percentText(perf.dials[PERFORM_DIALS[strip].id] ?? PERFORM_DIALS[strip].rest)
            : strip === 3
              ? decibels(state.controls['master.gain'])
              : strip === 4
                ? percentText(state.controls['reverb.mix'])
                : null,
        mute: sound ? !isIn(page.perform.headingOf(sound.track)) : false,
        solo: strip === 0 ? resetHasWork(perf) : false,
        rec: Boolean(cue),
        select: scene ? perf.scene === scene.id || perf.queued === scene.id : false,
      }
    }

    if (mode === 'device') {
      const devices = channelDevices(page, state.deviceChannel)
      const activeIndex = clamp(this.deviceIndex, 0, Math.max(0, devices.length - 1))
      const active = devices[activeIndex]
      const faderParam = active?.params[bank * 8 + strip]
      const knobParam = active?.params[bank * 8 + 8 + strip]
      const entry = devices[strip]
      return {
        index: strip,
        label: entry?.title ?? `Slot ${strip + 1}`,
        fader: faderParam ? `${faderParam.name}: ${faderParam.text()}` : null,
        knob: knobParam ? `${knobParam.name}: ${knobParam.text()}` : null,
        mute: Boolean(entry?.power && !entry.power.on()),
        solo: false,
        rec: false,
        select: strip < devices.length && strip === activeIndex,
      }
    }

    if (mode === 'theory') {
      const theory = page.arrangement.snapshot.theory
      const perf = page.perform.snapshot
      if (strip === 7) {
        return {
          index: 7,
          label: 'Theory Master',
          fader: `Energy ${Math.round((perf.dials[PERFORM_DIALS[0].id] ?? 1) * 100)} %`,
          knob: `Tone ${Math.round((perf.dials[PERFORM_DIALS[2].id] ?? 0.5) * 100)} %`,
          mute: !state.chordsPlaying,
          solo: theory?.density === 'thick',
          rec: theory?.mood === 'darker',
          select: Boolean(theory),
        }
      }
      const role: TheoryRole = THEORY_ROLES[strip]!
      const setting = theory?.roleSettings[role]
      const gainDb = setting?.gainDeltaDb ?? 0
      const chance = setting?.chance ?? 1
      return {
        index: strip,
        label: role.charAt(0).toUpperCase() + role.slice(1),
        fader: `${gainDb >= 0 ? '+' : ''}${gainDb.toFixed(1)} dB`,
        knob: `${Math.round(chance * 100)} %`,
        mute: false,
        solo: theory?.isolatedRole === role,
        rec: false,
        select: false,
      }
    }

    // Mixer mode
    if (bank === NANOKONTROL_MAIN_BANK) {
      const perf = page.perform.snapshot
      const controls = state.controls
      const keysMix = fixedTrackMix(page, SYNTH_TRACK)
      const micMix = fixedTrackMix(page, INPUT_TRACK)
      const faderValues = [
        decibels(controls['master.gain']),
        decibels(controls['synth.level']),
        decibels(controls['clips.level']),
        decibels(controls['input.level']),
        percentText(controls['reverb.mix']),
        percentText(perf.dials[PERFORM_DIALS[0].id] ?? PERFORM_DIALS[0].rest),
        percentText(perf.dials[PERFORM_DIALS[1].id] ?? PERFORM_DIALS[1].rest),
        percentText(perf.dials[PERFORM_DIALS[2].id] ?? PERFORM_DIALS[2].rest),
      ]
      const knobValues = [
        percentText(controls['reverb.mix']),
        panText(controls['synth.pan']),
        panText(controls['clips.pan']),
        panText(controls['input.pan']),
        this.shift ? percentText(controls['reverb.damping']) : percentText(controls['reverb.decay']),
        percentText(perf.dials[PERFORM_DIALS[0].id] ?? PERFORM_DIALS[0].rest),
        percentText(perf.dials[PERFORM_DIALS[1].id] ?? PERFORM_DIALS[1].rest),
        percentText(perf.dials[PERFORM_DIALS[2].id] ?? PERFORM_DIALS[2].rest),
      ]
      const mutes = [false, keysMix.mute, false, micMix.mute, masterReverbBypassed(page), false, false, false]
      const solos = [false, keysMix.solo, false, micMix.solo, false, false, false, false]
      const recs = [
        state.deviceChannel === 'master',
        state.latch,
        state.scaleOn,
        state.input.enabled,
        false,
        Math.abs((perf.dials[PERFORM_DIALS[0].id] ?? PERFORM_DIALS[0].rest) - PERFORM_DIALS[0].rest) > DIAL_REST_EPSILON,
        Math.abs((perf.dials[PERFORM_DIALS[1].id] ?? PERFORM_DIALS[1].rest) - PERFORM_DIALS[1].rest) > DIAL_REST_EPSILON,
        Math.abs((perf.dials[PERFORM_DIALS[2].id] ?? PERFORM_DIALS[2].rest) - PERFORM_DIALS[2].rest) > DIAL_REST_EPSILON,
      ]
      return {
        index: strip,
        label: MAIN_STRIP_LABELS[strip],
        fader: faderValues[strip],
        knob: knobValues[strip],
        mute: mutes[strip],
        solo: solos[strip],
        rec: recs[strip],
        select: strip === bank,
      }
    }

    const sound = this.paintedSounds(page)[bank * 8 + strip]
    const engine = page.engine()
    if (!sound) {
      return {
        index: strip,
        label: `Empty`,
        fader: null,
        knob: null,
        mute: false,
        solo: false,
        rec: false,
        select: strip === bank,
      }
    }
    const mix = engine ? soundMix(engine, sound.sampleId) : { mute: false, solo: false }
    return {
      index: strip,
      label: sound.name,
      fader: engine ? soundParam(engine, sound.sampleId, 'level').text() : null,
      knob: engine ? soundParam(engine, sound.sampleId, 'pan').text() : null,
      mute: mix.mute,
      solo: mix.solo,
      rec: state.activeSound?.sampleId === sound.sampleId,
      select: strip === bank,
    }
  }

  strips(): NanokontrolStripReading[] {
    const page = this.host.page()
    if (!page) return []
    return Array.from({ length: NANOKONTROL_BANKS }, (_, strip) => this.stripState(page, strip))
  }

  buttons(): NanokontrolButtonReading[] {
    const page = this.host.page()
    if (!page) return []
    const transport: NanokontrolButtonReading[] = TRANSPORT_ORDER.map((button) => ({
      id: button,
      name: NANOKONTROL_BUTTON_NAMES[button],
      does: this.transportDoes(button),
      lit: this.transportLed(page, button),
    }))
    const strips = this.strips()
    for (const s of strips) {
      transport.push({
        id: `select-${s.index}`,
        name: `Select ${s.index + 1}`,
        does:
          this.settingsValue.mode === 'mixer'
            ? `Switch to bank ${s.index + 1}`
            : this.settingsValue.mode === 'perform'
              ? `Launch scene ${s.index + 1}`
              : `Select device ${s.index + 1}`,
        lit: s.select,
      })
    }
    return transport
  }

  /** Periodic pass: handles Rew/FF hold repeat and updates all changed hardware LEDs. */
  render(): void {
    const page = this.host.page()
    if (!page) return

    if (this.heldMove) {
      const now = this.now()
      if (now - this.heldMove.since >= NANOKONTROL_HOLD_DELAY_MS && now - this.heldMove.last >= NANOKONTROL_HOLD_REPEAT_MS) {
        this.heldMove.last = now
        const step = this.shift ? BEAT_SEC : BEAT_SEC * BEATS_PER_BAR
        this.movePlayhead(page, this.heldMove.dir * step)
      }
    }

    // Transport LEDs always live on MIDI channel 0.
    for (const button of TRANSPORT_ORDER) {
      this.device.setLed(0, NANOKONTROL_TRANSPORT_CCS[button], this.transportLed(page, button))
    }

    const sceneChannel = this.settingsValue.scene - 1
    if (sceneChannel === 0) {
      for (let i = 0; i < 8; i += 1) {
        const s = this.stripState(page, i)
        this.device.setLed(0, NANOKONTROL_MUTE_CCS[i], s.mute)
        this.device.setLed(0, NANOKONTROL_SOLO_CCS[i], s.solo)
        this.device.setLed(0, NANOKONTROL_REC_CCS[i], s.rec)
        this.device.setLed(0, NANOKONTROL_SELECT_CCS[i], s.select)
      }
    } else {
      // Scenes 2–5: light buttons that have a MIDI Map assignment on that channel.
      const table = page.surface.table
      const midiChannel = sceneChannel + 1
      const ccs = [
        ...NANOKONTROL_MUTE_CCS,
        ...NANOKONTROL_SOLO_CCS,
        ...NANOKONTROL_REC_CCS,
        ...NANOKONTROL_SELECT_CCS,
      ]
      for (const cc of ccs) {
        this.device.setLed(sceneChannel, cc, isMapped(table, absoluteEvent({ kind: 'cc', channel: midiChannel, controller: cc }, 0, 0)))
      }
      // Keep unused fader/knob LEDs unaffected (they have no LEDs on hardware).
      void NANOKONTROL_FADER_CCS
      void NANOKONTROL_KNOB_CCS
    }
  }
}
