import { afterEach, describe, expect, it } from 'vitest'

import { NANOKONTROL_STORAGE_KEY, NO_NANOKONTROL_FOUND } from './connection'
import { createNanokontrolConnectionRig, type NanokontrolConnectionRig } from './testing'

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

describe('NanokontrolConnection', () => {
  it('connects, lights LEDs on tick, persists settings, and disconnects', async () => {
    const r = await rig()
    await r.connection.connect()
    expect(r.connection.status().midi).toBe('on')
    expect(r.connection.status().sysexAvailable).toBe(true)
    expect(r.asked).toEqual([{ sysex: true }])

    r.connection.set({ mode: 'perform', bank: 2 })
    expect(r.connection.status().settings).toMatchObject({ mode: 'perform', bank: 2 })
    expect(JSON.parse(r.storage.getItem(NANOKONTROL_STORAGE_KEY) ?? '{}')).toMatchObject({
      wanted: true,
      settings: { mode: 'perform', bank: 2 },
    })

    r.host.setTransport('playing')
    r.tick()
    expect(r.nk.transportLed('play')).toBe(true)

    await r.connection.disconnect()
    expect(r.connection.status().midi).toBe('off')
    expect(r.nk.transportLed('play')).toBe(false)
    expect(JSON.parse(r.storage.getItem(NANOKONTROL_STORAGE_KEY) ?? '{}')).toMatchObject({ wanted: false })
  })

  it('reports when no device is plugged in', async () => {
    const r = await rig({ plugged: false })
    await r.connection.connect()
    expect(r.connection.status().midi).toBe('off')
    expect(r.connection.status().error).toBe(NO_NANOKONTROL_FOUND)
  })

  it('falls back to non-sysex MIDI and infers scenes from channels 1–5', async () => {
    const r = await rig({ sysex: false })
    await r.connection.connect()
    expect(r.connection.status().midi).toBe('on')
    expect(r.connection.status().sysexAvailable).toBe(false)
    expect(r.asked).toEqual([{ sysex: true }, { sysex: false }])

    r.nk.fader(0, 64, 2)
    expect(r.connection.status().settings.scene).toBe(3)
  })

  it('reconnects after unplug and replug, and resumes when permitted', async () => {
    const r = await rig()
    await r.connection.connect()
    expect(r.connection.status().midi).toBe('on')

    r.nk.unplug()
    await Promise.resolve()
    expect(r.connection.status().midi).toBe('off')
    expect(r.connection.status().error).toMatch(/unplugged/)

    r.nk.replug()
    await new Promise((resolve) => setTimeout(resolve, 10))
    expect(r.connection.status().midi).toBe('on')

    await r.connection.dispose()
    expect(r.connection.status().midi).toBe('off')
    await r.connection.resume()
    expect(r.connection.status().midi).toBe('on')
  })
})
