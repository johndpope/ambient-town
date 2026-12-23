// Protocol parser, port discovery, and MIDI device wrapper for the KORG
// nanoKONTROL Studio, matching AftaKNKSFLStudio.nktrl_st_set and
// device_KORG nanoKONTROL Studio.py (knksflstudio), plus factory fader CCs
// 2–9 which do not overlap with the preset.
//
// Pure TypeScript: no React, no DOM, no audio engine.

import type { NanokontrolScene } from './model'

export const NANOKONTROL_KNOB_CCS = [13, 14, 15, 16, 17, 18, 19, 20] as const
export const NANOKONTROL_FADER_CCS = [91, 92, 93, 94, 95, 96, 97, 98] as const
export const NANOKONTROL_FACTORY_FADER_CCS = [2, 3, 4, 5, 6, 7, 8, 9] as const
export const NANOKONTROL_MUTE_CCS = [21, 22, 23, 24, 25, 26, 27, 28] as const
/** CC 32 (Bank Select LSB) is intentionally skipped by the hardware preset. */
export const NANOKONTROL_SOLO_CCS = [29, 30, 31, 33, 34, 35, 36, 37] as const
export const NANOKONTROL_REC_CCS = [38, 39, 40, 41, 42, 43, 44, 45] as const
export const NANOKONTROL_SELECT_CCS = [46, 47, 48, 49, 50, 51, 52, 53] as const

export const NANOKONTROL_TRANSPORT_CCS = {
  cycle: 54,
  markerSet: 55,
  markerPrev: 56,
  markerNext: 57,
  rew: 58,
  ff: 59,
  trackPrev: 60,
  trackNext: 61,
  beginning: 62,
  stop: 63,
  play: 80,
  record: 81,
} as const

export type NanokontrolTransportButton = keyof typeof NANOKONTROL_TRANSPORT_CCS

export const NANOKONTROL_JOG_CW_CC = 83
export const NANOKONTROL_JOG_CCW_CC = 85

export const NANOKONTROL_BUTTON_NAMES: Record<NanokontrolTransportButton, string> = {
  cycle: 'Cycle (Shift)',
  markerSet: 'Marker Set (Tap)',
  markerPrev: 'Marker Prev',
  markerNext: 'Marker Next',
  rew: 'Rewind',
  ff: 'Fast Forward',
  trackPrev: 'Track Prev',
  trackNext: 'Track Next',
  beginning: 'Beginning',
  stop: 'Stop',
  play: 'Play',
  record: 'Record',
}

export type NanokontrolStripButtonKind = 'mute' | 'solo' | 'rec' | 'select'

export type NanokontrolEvent =
  | { type: 'scene'; scene: NanokontrolScene }
  | { type: 'fader'; channel: number; strip: number; value: number; controller: number }
  | { type: 'knob'; channel: number; strip: number; value: number; controller: number }
  | {
      type: 'stripButton'
      kind: NanokontrolStripButtonKind
      channel: number
      strip: number
      value: number
      controller: number
    }
  | {
      type: 'transport'
      button: NanokontrolTransportButton
      channel: number
      value: number
      controller: number
    }
  | { type: 'jog'; direction: 1 | -1; steps: number; channel: number; controller: number }
  | { type: 'cc'; channel: number; controller: number; value: number }

const TRANSPORT_BY_CC = new Map<number, NanokontrolTransportButton>(
  (Object.entries(NANOKONTROL_TRANSPORT_CCS) as [NanokontrolTransportButton, number][]).map(
    ([button, cc]) => [cc, button],
  ),
)

const KNOB_BY_CC = new Map<number, number>(NANOKONTROL_KNOB_CCS.map((cc, i) => [cc, i]))
const FADER_BY_CC = new Map<number, number>([
  ...NANOKONTROL_FADER_CCS.map((cc, i) => [cc, i] as const),
  ...NANOKONTROL_FACTORY_FADER_CCS.map((cc, i) => [cc, i] as const),
])
const MUTE_BY_CC = new Map<number, number>(NANOKONTROL_MUTE_CCS.map((cc, i) => [cc, i]))
const SOLO_BY_CC = new Map<number, number>(NANOKONTROL_SOLO_CCS.map((cc, i) => [cc, i]))
const REC_BY_CC = new Map<number, number>(NANOKONTROL_REC_CCS.map((cc, i) => [cc, i]))
const SELECT_BY_CC = new Map<number, number>(NANOKONTROL_SELECT_CCS.map((cc, i) => [cc, i]))

// Minimal Web MIDI port interfaces so tests can pass in-memory stand-ins.
export interface NanokontrolMidiInputLike {
  readonly id: string
  readonly name?: string | null
  readonly state: string
  onmidimessage: ((event: { data: Uint8Array | ArrayLike<number> | null }) => void) | null
}

export interface NanokontrolMidiOutputLike {
  readonly id: string
  readonly name?: string | null
  readonly state: string
  send(data: number[] | Uint8Array): void
}

export interface NanokontrolMidiAccessLike {
  readonly inputs: { values(): IterableIterator<NanokontrolMidiInputLike> }
  readonly outputs: { values(): IterableIterator<NanokontrolMidiOutputLike> }
}

export interface NanokontrolPorts {
  input: NanokontrolMidiInputLike
  output: NanokontrolMidiOutputLike | null
  name: string
}

const NANOKONTROL_PORT_PATTERN = /nanokontrol\s*studio/i
const INPUT_PREFERRED_PATTERN = /slider\s*\/\s*knob/i
const OUTPUT_PREFERRED_PATTERN = /\bctrl\b/i

/** True when a MIDI port name belongs to a KORG nanoKONTROL Studio (USB or Bluetooth). */
export function isNanokontrolPort(name: string): boolean {
  return NANOKONTROL_PORT_PATTERN.test(name)
}

/** Find connected KORG nanoKONTROL Studio input (and matching output for LED feedback, when present). */
export function findNanokontrolPorts(access: NanokontrolMidiAccessLike): NanokontrolPorts | null {
  const inputs = Array.from(access.inputs.values()).filter(
    (port) => port.state === 'connected' && isNanokontrolPort(port.name ?? ''),
  )
  if (inputs.length === 0) return null
  const input = inputs.find((port) => INPUT_PREFERRED_PATTERN.test(port.name ?? '')) ?? inputs[0]

  const outputs = Array.from(access.outputs.values()).filter(
    (port) => port.state === 'connected' && isNanokontrolPort(port.name ?? ''),
  )
  const output = outputs.find((port) => OUTPUT_PREFERRED_PATTERN.test(port.name ?? '')) ?? outputs[0] ?? null

  return { input, output, name: input.name || output?.name || 'nanoKONTROL Studio' }
}

/**
 * Parse a KORG nanoKONTROL Studio Scene-change SysEx message:
 * `F0 42 4x 00 01 37 02 00 00 4F 0s F7`
 * where `x` is the global MIDI channel (0–15) and `s` is the scene index (0–4).
 */
export function parseSceneSysex(bytes: ArrayLike<number>): NanokontrolScene | null {
  if (bytes.length !== 12) return null
  if (
    bytes[0] !== 0xf0 ||
    bytes[1] !== 0x42 ||
    (bytes[2] & 0xf0) !== 0x40 ||
    bytes[3] !== 0x00 ||
    bytes[4] !== 0x01 ||
    bytes[5] !== 0x37 ||
    bytes[6] !== 0x02 ||
    bytes[7] !== 0x00 ||
    bytes[8] !== 0x00 ||
    bytes[9] !== 0x4f ||
    bytes[11] !== 0xf7
  ) {
    return null
  }
  const index = bytes[10]
  if (index < 0 || index > 4) return null
  return (index + 1) as NanokontrolScene
}

/** Build a KORG nanoKONTROL Studio Scene-change SysEx packet (mainly for tests and stand-ins). */
export function sceneSysex(scene: NanokontrolScene, globalChannel = 0): Uint8Array {
  return new Uint8Array([
    0xf0,
    0x42,
    0x40 | (globalChannel & 0x0f),
    0x00,
    0x01,
    0x37,
    0x02,
    0x00,
    0x00,
    0x4f,
    scene - 1,
    0xf7,
  ])
}

/** Parse one raw MIDI message from a KORG nanoKONTROL Studio. */
export function parseNanokontrolMessage(bytes: ArrayLike<number>): NanokontrolEvent | null {
  if (bytes.length === 0) return null
  const status = bytes[0]
  if (status === 0xf0) {
    const scene = parseSceneSysex(bytes)
    return scene === null ? null : { type: 'scene', scene }
  }
  // Control Change: 0xBn cc value
  if ((status & 0xf0) !== 0xb0 || bytes.length < 3) return null
  const channel = status & 0x0f
  const controller = bytes[1] & 0x7f
  const value = bytes[2] & 0x7f

  const transport = TRANSPORT_BY_CC.get(controller)
  if (transport !== undefined) {
    return { type: 'transport', button: transport, channel, value, controller }
  }
  if (controller === NANOKONTROL_JOG_CW_CC) {
    return { type: 'jog', direction: 1, steps: value, channel, controller }
  }
  if (controller === NANOKONTROL_JOG_CCW_CC) {
    return { type: 'jog', direction: -1, steps: value, channel, controller }
  }

  const knob = KNOB_BY_CC.get(controller)
  if (knob !== undefined) return { type: 'knob', channel, strip: knob, value, controller }

  const fader = FADER_BY_CC.get(controller)
  if (fader !== undefined) return { type: 'fader', channel, strip: fader, value, controller }

  const mute = MUTE_BY_CC.get(controller)
  if (mute !== undefined) return { type: 'stripButton', kind: 'mute', channel, strip: mute, value, controller }

  const solo = SOLO_BY_CC.get(controller)
  if (solo !== undefined) return { type: 'stripButton', kind: 'solo', channel, strip: solo, value, controller }

  const rec = REC_BY_CC.get(controller)
  if (rec !== undefined) return { type: 'stripButton', kind: 'rec', channel, strip: rec, value, controller }

  const select = SELECT_BY_CC.get(controller)
  if (select !== undefined) return { type: 'stripButton', kind: 'select', channel, strip: select, value, controller }

  return { type: 'cc', channel, controller, value }
}

export interface NanokontrolDeviceOptions {
  input: NanokontrolMidiInputLike
  output: NanokontrolMidiOutputLike | null
  sysexAvailable?: boolean
}

/**
 * Thin wrapper around a KORG nanoKONTROL Studio MIDI port pair: parses
 * incoming messages and deduplicates outgoing LED CC updates.
 */
export class NanokontrolDevice {
  readonly input: NanokontrolMidiInputLike
  readonly output: NanokontrolMidiOutputLike | null
  readonly sysexAvailable: boolean
  private readonly listeners = new Set<(event: NanokontrolEvent) => void>()
  private readonly leds = new Map<number, boolean>()
  private opened = false

  constructor(options: NanokontrolDeviceOptions) {
    this.input = options.input
    this.output = options.output
    this.sysexAvailable = options.sysexAvailable ?? false
  }

  open(): void {
    if (this.opened) return
    this.opened = true
    this.input.onmidimessage = (message) => {
      if (!message.data) return
      const parsed = parseNanokontrolMessage(message.data)
      if (!parsed) return
      for (const listener of this.listeners) listener(parsed)
    }
  }

  on(listener: (event: NanokontrolEvent) => void): () => void {
    this.listeners.add(listener)
    return () => {
      this.listeners.delete(listener)
    }
  }

  setLed(channel: number, cc: number, on: boolean): void {
    if (!this.output) return
    const ch = channel & 0x0f
    const controller = cc & 0x7f
    const key = (ch << 7) | controller
    if (this.leds.get(key) === on) return
    this.leds.set(key, on)
    this.output.send([0xb0 | ch, controller, on ? 127 : 0])
  }

  clearLeds(): void {
    if (!this.output) {
      this.leds.clear()
      return
    }
    for (const [key, wasOn] of this.leds) {
      if (!wasOn) continue
      const ch = key >> 7
      const controller = key & 0x7f
      this.output.send([0xb0 | ch, controller, 0])
    }
    this.leds.clear()
  }

  close(): void {
    if (!this.opened) return
    this.opened = false
    this.clearLeds()
    this.input.onmidimessage = null
    this.listeners.clear()
  }
}
