// The KORG nanoKONTROL Studio as the page holds it: found among the MIDI
// ports, opened, given the script, and kept lit by a timer. Nothing here is
// React, so the panel and the agent's tools share one object and tests run
// against a stand-in device.

import { isWebMidiSupported, type StorageLike } from '@kieranklaassen/live-mix'

import {
  DEFAULT_NANOKONTROL_SETTINGS,
  nanokontrolSettingsFrom,
  type NanokontrolButtonReading,
  type NanokontrolSettings,
  type NanokontrolStripReading,
} from './model'
import {
  NanokontrolDevice,
  findNanokontrolPorts,
  type NanokontrolMidiAccessLike,
  type NanokontrolPorts,
} from './protocol'
import { NanokontrolScript, type NanokontrolScriptHost } from './script'

export type NanokontrolLink = 'off' | 'connecting' | 'on'

export interface NanokontrolStatus {
  midiSupported: boolean
  midi: NanokontrolLink
  portName: string | null
  sysexAvailable: boolean
  error: string | null
  settings: NanokontrolSettings
}

export interface NanokontrolControl {
  status(): NanokontrolStatus
  connect(): Promise<void>
  disconnect(): Promise<void>
  set(patch: Partial<NanokontrolSettings>): void
  strips(): NanokontrolStripReading[]
  buttons(): NanokontrolButtonReading[]
  frame(): void
}

export interface NanokontrolMidiAccess extends NanokontrolMidiAccessLike {
  addEventListener(type: 'statechange', listener: (event: unknown) => void): void
  removeEventListener(type: 'statechange', listener: (event: unknown) => void): void
}

export interface NanokontrolConnectionOptions {
  host: NanokontrolScriptHost
  storage?: StorageLike | null
  requestMidiAccess?: (options: { sysex: boolean }) => Promise<NanokontrolMidiAccess>
  midiAllowed?: () => Promise<boolean>
  setInterval?: (handler: () => void, ms: number) => unknown
  clearInterval?: (handle: unknown) => void
  now?: () => number
}

export const NANOKONTROL_STORAGE_KEY = 'ambient-live:nanokontrol'
export const NANOKONTROL_FRAME_MS = 40

export const NO_NANOKONTROL_FOUND =
  'No KORG nanoKONTROL Studio among the MIDI devices. Plug it in over USB or pair over Bluetooth; it connects when it shows up.'

const UNPLUGGED = 'The KORG nanoKONTROL Studio was unplugged. It connects again when it is back.'

interface Stored {
  settings: NanokontrolSettings
  wanted: boolean
}

function readStored(storage: StorageLike | null): Stored {
  try {
    const raw = storage?.getItem(NANOKONTROL_STORAGE_KEY)
    if (!raw) return { settings: { ...DEFAULT_NANOKONTROL_SETTINGS }, wanted: false }
    const parsed = JSON.parse(raw) as { settings?: unknown; wanted?: unknown }
    return { settings: nanokontrolSettingsFrom(parsed.settings), wanted: parsed.wanted === true }
  } catch {
    return { settings: { ...DEFAULT_NANOKONTROL_SETTINGS }, wanted: false }
  }
}

async function browserMidiAllowed(): Promise<boolean> {
  try {
    const status = await navigator.permissions.query({ name: 'midi', sysex: true } as PermissionDescriptor)
    return status.state === 'granted'
  } catch {
    try {
      const status = await navigator.permissions.query({ name: 'midi' } as PermissionDescriptor)
      return status.state === 'granted'
    } catch {
      return false
    }
  }
}

function message(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

export class NanokontrolConnection implements NanokontrolControl {
  private readonly host: NanokontrolScriptHost
  private readonly storage: StorageLike | null
  private readonly requestMidiAccess: (options: { sysex: boolean }) => Promise<NanokontrolMidiAccess>
  private readonly midiAllowed: () => Promise<boolean>
  private readonly startTimer: (handler: () => void, ms: number) => unknown
  private readonly stopTimer: (handle: unknown) => void
  private readonly now: (() => number) | undefined
  private readonly listeners = new Set<() => void>()
  private current: NanokontrolStatus
  private wanted: boolean
  private access: NanokontrolMidiAccess | null = null
  private ports: NanokontrolPorts | null = null
  private device: NanokontrolDevice | null = null
  private script: NanokontrolScript | null = null
  private timer: unknown = null
  private attempt = 0
  private connecting: Promise<void> | null = null
  private readonly onStateChange = (event: unknown): void => this.portsChanged(event)

  constructor(options: NanokontrolConnectionOptions) {
    this.host = options.host
    this.storage = options.storage ?? null
    this.requestMidiAccess =
      options.requestMidiAccess ??
      ((request) => navigator.requestMIDIAccess(request) as unknown as Promise<NanokontrolMidiAccess>)
    this.midiAllowed = options.midiAllowed ?? browserMidiAllowed
    this.startTimer = options.setInterval ?? ((handler, ms) => setInterval(handler, ms))
    this.stopTimer =
      options.clearInterval ?? ((handle) => clearInterval(handle as ReturnType<typeof setInterval>))
    this.now = options.now
    const stored = readStored(this.storage)
    this.wanted = stored.wanted
    this.current = {
      midiSupported: options.requestMidiAccess !== undefined || isWebMidiSupported(),
      midi: 'off',
      portName: null,
      sysexAvailable: false,
      error: null,
      settings: stored.settings,
    }
  }

  readonly status = (): NanokontrolStatus => this.current

  readonly onChange = (listener: () => void): (() => void) => {
    this.listeners.add(listener)
    return () => {
      this.listeners.delete(listener)
    }
  }

  private update(patch: Partial<NanokontrolStatus>): void {
    this.current = { ...this.current, ...patch }
    for (const listener of this.listeners) listener()
  }

  private store(): void {
    try {
      this.storage?.setItem(
        NANOKONTROL_STORAGE_KEY,
        JSON.stringify({ settings: this.current.settings, wanted: this.wanted }),
      )
    } catch {
      // A full or closed store: the choice lasts for this visit.
    }
  }

  async resume(): Promise<void> {
    if (!this.wanted || !this.current.midiSupported || this.current.midi !== 'off') return
    const attempt = this.attempt
    const allowed = await this.midiAllowed()
    if (allowed && attempt === this.attempt) await this.connect()
  }

  async connect(): Promise<void> {
    if (!this.current.midiSupported) {
      this.update({ error: 'This browser has no Web MIDI. Chrome, Edge, Firefox and the desktop app have it.' })
      return
    }
    if (this.current.midi === 'connecting' && this.connecting) return this.connecting
    if (this.current.midi !== 'off') return
    const connecting = this.takeUp(this.connecting)
    this.connecting = connecting
    try {
      await connecting
    } finally {
      if (this.connecting === connecting) this.connecting = null
    }
  }

  private async takeUp(before: Promise<void> | null): Promise<void> {
    const attempt = (this.attempt += 1)
    this.wanted = true
    this.store()
    this.update({ midi: 'connecting', error: null })
    if (before) {
      await before.catch(() => undefined)
      if (attempt !== this.attempt) return
    }
    let sysexAvailable = false
    try {
      if (!this.access) {
        let access: NanokontrolMidiAccess
        try {
          access = await this.requestMidiAccess({ sysex: true })
          sysexAvailable = true
        } catch {
          // Without sysex, scenes still switch automatically when MIDI channels 1–5 arrive.
          access = await this.requestMidiAccess({ sysex: false })
          sysexAvailable = false
        }
        if (attempt !== this.attempt) return
        this.access = access
        access.addEventListener('statechange', this.onStateChange)
      } else {
        sysexAvailable = this.current.sysexAvailable
      }
      const ports = findNanokontrolPorts(this.access)
      if (!ports) {
        this.update({ midi: 'off', sysexAvailable, error: NO_NANOKONTROL_FOUND })
        return
      }
      if (ports.input.state === 'disconnected') {
        this.update({ midi: 'off', sysexAvailable, error: UNPLUGGED })
        return
      }
      const device = new NanokontrolDevice({
        input: ports.input,
        output: ports.output,
        sysexAvailable,
      })
      device.open()
      this.ports = ports
      this.device = device
      this.script = new NanokontrolScript(device, this.host, {
        settings: this.current.settings,
        now: this.now,
        onSettingsChange: (settings) => {
          this.update({ settings })
          this.store()
        },
      })
      this.update({
        midi: 'on',
        portName: ports.name,
        sysexAvailable,
        error: null,
      })
      this.start()
    } catch (error) {
      if (attempt !== this.attempt) return
      await this.release(`The KORG nanoKONTROL Studio did not connect: ${message(error)}`)
    }
  }

  async disconnect(): Promise<void> {
    this.wanted = false
    this.store()
    await this.release(null)
  }

  private async release(error: string | null): Promise<void> {
    this.attempt += 1
    this.stop()
    this.script?.dispose()
    this.script = null
    this.device?.close()
    this.device = null
    this.ports = null
    this.update({ midi: 'off', portName: null, error })
  }

  private portsChanged(event: unknown): void {
    const access = this.access
    if (!access) return
    if (this.ports) {
      if (this.ports.input.state === 'disconnected') {
        void this.release(UNPLUGGED)
      }
      return
    }
    const port = (event as { port?: { state?: string } } | null | undefined)?.port
    if (port?.state === 'disconnected') return
    if (this.wanted && this.current.midi === 'off' && findNanokontrolPorts(access)) {
      void this.connect()
    }
  }

  set(patch: Partial<NanokontrolSettings>): void {
    if (this.script) {
      this.script.set(patch)
      return
    }
    const settings = nanokontrolSettingsFrom({ ...this.current.settings, ...patch })
    this.update({ settings })
    this.store()
  }

  strips(): NanokontrolStripReading[] {
    return this.script?.strips() ?? []
  }

  buttons(): NanokontrolButtonReading[] {
    return this.script?.buttons() ?? []
  }

  private start(): void {
    if (this.timer !== null) return
    this.timer = this.startTimer(() => this.frame(), NANOKONTROL_FRAME_MS)
    this.frame()
  }

  private stop(): void {
    if (this.timer !== null) this.stopTimer(this.timer)
    this.timer = null
  }

  frame(): void {
    this.script?.render()
  }

  async dispose(): Promise<void> {
    this.access?.removeEventListener('statechange', this.onStateChange)
    this.access = null
    await this.release(null)
  }
}
