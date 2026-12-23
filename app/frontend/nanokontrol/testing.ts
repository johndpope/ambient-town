// In-memory KORG nanoKONTROL Studio stand-in and test rigs for unit, tool,
// and component tests.

import { memoryStorage } from '@/agent/testing'
import { createAudioTestHost, type AudioTestHost } from '@/agent/testing-engine'

import { NanokontrolConnection, type NanokontrolMidiAccess } from './connection'
import type { NanokontrolScene, NanokontrolSettings } from './model'
import {
  NANOKONTROL_FADER_CCS,
  NANOKONTROL_JOG_CCW_CC,
  NANOKONTROL_JOG_CW_CC,
  NANOKONTROL_KNOB_CCS,
  NANOKONTROL_MUTE_CCS,
  NANOKONTROL_REC_CCS,
  NANOKONTROL_SELECT_CCS,
  NANOKONTROL_SOLO_CCS,
  NANOKONTROL_TRANSPORT_CCS,
  NanokontrolDevice,
  findNanokontrolPorts,
  sceneSysex,
  type NanokontrolMidiInputLike,
  type NanokontrolMidiOutputLike,
  type NanokontrolTransportButton,
} from './protocol'
import { NanokontrolScript } from './script'

export interface VirtualNanokontrolOptions {
  inputName?: string
  outputName?: string
  plugged?: boolean
  sysex?: boolean
}

export class VirtualNanokontrol {
  private plugged: boolean
  private readonly inputName: string
  private readonly outputName: string
  private readonly listeners = new Set<(event: unknown) => void>()
  private readonly ledStates = new Map<number, boolean>()
  private readonly toggleStates = new Map<number, boolean>()
  readonly sent: number[][] = []

  readonly input: NanokontrolMidiInputLike & { state: string }
  readonly output: NanokontrolMidiOutputLike & { state: string }

  constructor(options: VirtualNanokontrolOptions = {}) {
    this.plugged = options.plugged ?? true
    this.inputName = options.inputName ?? 'nanoKONTROL Studio SLIDER/KNOB'
    this.outputName = options.outputName ?? 'nanoKONTROL Studio CTRL'

    const self = this
    this.input = {
      id: 'nk-in',
      name: this.inputName,
      get state() {
        return self.plugged ? 'connected' : 'disconnected'
      },
      onmidimessage: null,
    }
    this.output = {
      id: 'nk-out',
      name: this.outputName,
      get state() {
        return self.plugged ? 'connected' : 'disconnected'
      },
      send(data: number[] | Uint8Array) {
        const bytes = Array.from(data)
        self.sent.push(bytes)
        if (bytes.length >= 3 && (bytes[0] & 0xf0) === 0xb0) {
          const channel = bytes[0] & 0x0f
          const cc = bytes[1] & 0x7f
          const value = bytes[2] & 0x7f
          self.ledStates.set((channel << 7) | cc, value >= 64)
        }
      },
    }
  }

  private emit(data: number[] | Uint8Array): void {
    this.input.onmidimessage?.({ data: data instanceof Uint8Array ? data : new Uint8Array(data) })
  }

  scene(scene: NanokontrolScene, globalChannel = 0): void {
    this.emit(sceneSysex(scene, globalChannel))
  }

  fader(strip: number, value: number, channel = 0): void {
    this.emit([0xb0 | channel, NANOKONTROL_FADER_CCS[strip], value])
  }

  knob(strip: number, value: number, channel = 0): void {
    this.emit([0xb0 | channel, NANOKONTROL_KNOB_CCS[strip], value])
  }

  mute(strip: number, value = 127, channel = 0): void {
    this.emit([0xb0 | channel, NANOKONTROL_MUTE_CCS[strip], value])
  }

  solo(strip: number, value = 127, channel = 0): void {
    this.emit([0xb0 | channel, NANOKONTROL_SOLO_CCS[strip], value])
  }

  rec(strip: number, value = 127, channel = 0): void {
    this.emit([0xb0 | channel, NANOKONTROL_REC_CCS[strip], value])
  }

  select(strip: number, value = 127, channel = 0): void {
    this.emit([0xb0 | channel, NANOKONTROL_SELECT_CCS[strip], value])
  }

  transport(button: NanokontrolTransportButton, value = 127, channel = 0): void {
    this.emit([0xb0 | channel, NANOKONTROL_TRANSPORT_CCS[button], value])
  }

  /** Simulates pressing a hardware toggle button (alternates 127 and 0). */
  toggleTransport(button: NanokontrolTransportButton, channel = 0): number {
    const cc = NANOKONTROL_TRANSPORT_CCS[button]
    const key = (channel << 7) | cc
    const next = !this.toggleStates.get(key)
    this.toggleStates.set(key, next)
    const value = next ? 127 : 0
    this.emit([0xb0 | channel, cc, value])
    return value
  }

  jog(direction: 1 | -1, steps = 1, channel = 0): void {
    const cc = direction === 1 ? NANOKONTROL_JOG_CW_CC : NANOKONTROL_JOG_CCW_CC
    this.emit([0xb0 | channel, cc, steps])
  }

  raw(bytes: number[]): void {
    this.emit(bytes)
  }

  led(cc: number, channel = 0): boolean {
    return this.ledStates.get(((channel & 0x0f) << 7) | (cc & 0x7f)) ?? false
  }

  transportLed(button: NanokontrolTransportButton, channel = 0): boolean {
    return this.led(NANOKONTROL_TRANSPORT_CCS[button], channel)
  }

  unplug(): void {
    this.plugged = false
    for (const listener of this.listeners) listener({ port: this.input })
  }

  replug(): void {
    this.plugged = true
    for (const listener of this.listeners) listener({ port: this.input })
  }

  midiAccess(): NanokontrolMidiAccess {
    const self = this
    return {
      inputs: {
        values: () => (self.plugged ? [self.input] : []).values(),
      },
      outputs: {
        values: () => (self.plugged ? [self.output] : []).values(),
      },
      addEventListener(_type, listener) {
        self.listeners.add(listener)
      },
      removeEventListener(_type, listener) {
        self.listeners.delete(listener)
      },
    }
  }
}

export interface NanokontrolRig extends AudioTestHost {
  nk: VirtualNanokontrol
  device: NanokontrolDevice
  script: NanokontrolScript
  stored: NanokontrolSettings[]
  clock: { ms: number }
}

export async function createNanokontrolRig(
  options: { settings?: NanokontrolSettings; sysex?: boolean } & Parameters<typeof createAudioTestHost>[0] = {},
): Promise<NanokontrolRig> {
  const { settings, sysex = true, ...hostOptions } = options
  const audio = await createAudioTestHost(hostOptions)
  const nk = new VirtualNanokontrol({ sysex })
  const ports = findNanokontrolPorts(nk.midiAccess())
  if (!ports) throw new Error('no nanoKONTROL Studio among the ports')
  const device = new NanokontrolDevice({
    input: ports.input,
    output: ports.output,
    sysexAvailable: sysex,
  })
  device.open()
  const stored: NanokontrolSettings[] = []
  const clock = { ms: 0 }
  const script = new NanokontrolScript(
    device,
    { page: () => audio.host },
    { settings, onSettingsChange: (next) => stored.push(next), now: () => clock.ms },
  )
  return { ...audio, nk, device, script, stored, clock }
}

export interface NanokontrolConnectionRig extends AudioTestHost {
  nk: VirtualNanokontrol
  connection: NanokontrolConnection
  storage: ReturnType<typeof memoryStorage>
  asked: { sysex: boolean }[]
  clock: { ms: number }
  tick(): void
}

export async function createNanokontrolConnectionRig(
  options: {
    nk?: VirtualNanokontrolOptions
    plugged?: boolean
    allowed?: boolean
    sysex?: boolean
  } & Parameters<typeof createAudioTestHost>[0] = {},
): Promise<NanokontrolConnectionRig> {
  const { nk: nkOptions, plugged = true, allowed = true, sysex = true, ...hostOptions } = options
  const audio = await createAudioTestHost(hostOptions)
  const nk = new VirtualNanokontrol({ ...nkOptions, plugged })
  const storage = memoryStorage()
  const asked: { sysex: boolean }[] = []
  const clock = { ms: 0 }
  let timer: (() => void) | null = null
  const connection = new NanokontrolConnection({
    host: { page: () => audio.host },
    storage,
    now: () => clock.ms,
    requestMidiAccess: async (request) => {
      asked.push(request)
      if (request.sysex && !sysex) throw new Error('sysex denied')
      return nk.midiAccess()
    },
    midiAllowed: async () => allowed,
    setInterval: (handler) => {
      timer = handler
      return handler
    },
    clearInterval: (handle) => {
      if (timer === handle) timer = null
    },
  })
  audio.host.nanokontrol = connection
  return {
    ...audio,
    nk,
    connection,
    storage,
    asked,
    clock,
    tick: () => timer?.(),
  }
}
