import { afterEach, describe, expect, it } from 'vitest'

import { NO_NANOKONTROL_FOUND } from '@/nanokontrol/connection'
import { createNanokontrolConnectionRig, type NanokontrolConnectionRig } from '@/nanokontrol/testing'

import type { AgentHost } from '../host'
import { runTool } from '../run'
import { createTestHost } from '../testing'

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Result = Record<string, any>

async function ok(host: AgentHost, name: string, args: unknown = {}): Promise<Result> {
  const outcome = await runTool(host, name, args, 'script')
  if (!outcome.ok) throw new Error(`${name} was refused: ${outcome.error}`)
  return outcome.result as Result
}

async function refused(host: AgentHost, name: string, args: unknown = {}): Promise<string> {
  const outcome = await runTool(host, name, args, 'script')
  if (outcome.ok) throw new Error(`${name} was not refused: ${JSON.stringify(outcome.result)}`)
  return outcome.error
}

const rigs: NanokontrolConnectionRig[] = []

async function rig(options: Parameters<typeof createNanokontrolConnectionRig>[0] = {}): Promise<NanokontrolConnectionRig> {
  const made = await createNanokontrolConnectionRig(options)
  rigs.push(made)
  return made
}

afterEach(async () => {
  for (const r of rigs.splice(0)) {
    await r.connection.dispose()
    await r.engine.close()
  }
})

describe('nanoKONTROL Studio agent tools', () => {
  it('describes state before connecting and refuses unsupported browsers', async () => {
    const { host } = await rig()
    expect(await ok(host, 'get_nanokontrol')).toEqual({
      supported: { midi: true },
      connected: false,
      portName: null,
      sysexAvailable: null,
      error: null,
      mode: 'mixer',
      scene: 1,
      bank: 0,
      autoShowMixer: true,
      unityCap: true,
      toggleButtons: true,
      beatLight: false,
      strips: [],
      buttons: [],
    })

    const plain = createTestHost()
    expect((await ok(plain, 'get_nanokontrol')).supported).toEqual({ midi: false })
    expect(await refused(plain, 'set_nanokontrol', { connected: true })).toMatch(/no Web MIDI/)
  })

  it('connects, updates settings, reports strips and buttons, and disconnects', async () => {
    const { host } = await rig()
    expect(await refused(host, 'set_nanokontrol', {})).toMatch(/Give connected/)

    const connected = await ok(host, 'set_nanokontrol', { connected: true })
    expect(connected.connected).toBe(true)
    expect(connected.strips).toHaveLength(8)
    expect(connected.buttons.length).toBeGreaterThan(12)

    const updated = await ok(host, 'set_nanokontrol', {
      mode: 'perform',
      scene: 2,
      bank: 3,
      autoShowMixer: false,
      unityCap: false,
      toggleButtons: false,
      beat: true,
    })
    expect(updated).toMatchObject({
      mode: 'perform',
      scene: 2,
      bank: 3,
      autoShowMixer: false,
      unityCap: false,
      toggleButtons: false,
      beatLight: true,
    })

    const off = await ok(host, 'set_nanokontrol', { connected: false })
    expect(off).toMatchObject({ connected: false, strips: [], buttons: [] })
  })

  it('refuses when no device is found', async () => {
    const { host } = await rig({ plugged: false })
    expect(await refused(host, 'set_nanokontrol', { connected: true })).toBe(NO_NANOKONTROL_FOUND)
  })
})
