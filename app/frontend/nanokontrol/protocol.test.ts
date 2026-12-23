import { describe, expect, it } from 'vitest'

import {
  NANOKONTROL_FADER_CCS,
  NANOKONTROL_FACTORY_FADER_CCS,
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
  isNanokontrolPort,
  parseNanokontrolMessage,
  parseSceneSysex,
  sceneSysex,
} from './protocol'
import { VirtualNanokontrol } from './testing'

describe('port discovery', () => {
  it('matches USB, Bluetooth, Windows, and Linux port names and ignores others', () => {
    expect(isNanokontrolPort('nanoKONTROL Studio SLIDER/KNOB')).toBe(true)
    expect(isNanokontrolPort('nanoKONTROL Studio CTRL')).toBe(true)
    expect(isNanokontrolPort('nanoKONTROL Studio Bluetooth')).toBe(true)
    expect(isNanokontrolPort('nanoKONTROL Studio 1 CTRL')).toBe(true)
    expect(isNanokontrolPort('nanoKONTROL Studio MIDI 1')).toBe(true)
    expect(isNanokontrolPort('NANOKONTROLSTUDIO')).toBe(true)

    expect(isNanokontrolPort('Ableton Push 3 Live Port')).toBe(false)
    expect(isNanokontrolPort('nanoKONTROL2')).toBe(false)
    expect(isNanokontrolPort('Keystep 37')).toBe(false)
  })

  it('prefers SLIDER/KNOB for input and CTRL for output', () => {
    const otherIn = { id: '1', name: 'nanoKONTROL Studio CTRL', state: 'connected', onmidimessage: null }
    const prefIn = { id: '2', name: 'nanoKONTROL Studio SLIDER/KNOB', state: 'connected', onmidimessage: null }
    const otherOut = { id: '3', name: 'nanoKONTROL Studio SLIDER/KNOB', state: 'connected', send: () => {} }
    const prefOut = { id: '4', name: 'nanoKONTROL Studio CTRL', state: 'connected', send: () => {} }

    const found = findNanokontrolPorts({
      inputs: { values: () => [otherIn, prefIn].values() },
      outputs: { values: () => [otherOut, prefOut].values() },
    })
    expect(found?.input).toBe(prefIn)
    expect(found?.output).toBe(prefOut)
  })

  it('returns null when disconnected or absent', () => {
    const nk = new VirtualNanokontrol({ plugged: false })
    expect(findNanokontrolPorts(nk.midiAccess())).toBeNull()
  })
})

describe('message parsing', () => {
  it('parses knobs, preset faders, and factory faders', () => {
    NANOKONTROL_KNOB_CCS.forEach((cc, strip) => {
      expect(parseNanokontrolMessage([0xb0, cc, 64])).toEqual({
        type: 'knob',
        channel: 0,
        strip,
        value: 64,
        controller: cc,
      })
    })
    NANOKONTROL_FADER_CCS.forEach((cc, strip) => {
      expect(parseNanokontrolMessage([0xb2, cc, 100])).toEqual({
        type: 'fader',
        channel: 2,
        strip,
        value: 100,
        controller: cc,
      })
    })
    NANOKONTROL_FACTORY_FADER_CCS.forEach((cc, strip) => {
      expect(parseNanokontrolMessage([0xb0, cc, 127])).toEqual({
        type: 'fader',
        channel: 0,
        strip,
        value: 127,
        controller: cc,
      })
    })
  })

  it('parses strip buttons and skips CC 32 in Solo', () => {
    expect(NANOKONTROL_SOLO_CCS).toEqual([29, 30, 31, 33, 34, 35, 36, 37])
    expect(parseNanokontrolMessage([0xb0, 32, 127])).toEqual({
      type: 'cc',
      channel: 0,
      controller: 32,
      value: 127,
    })

    NANOKONTROL_MUTE_CCS.forEach((cc, strip) => {
      expect(parseNanokontrolMessage([0xb0, cc, 127])).toMatchObject({ type: 'stripButton', kind: 'mute', strip })
    })
    NANOKONTROL_SOLO_CCS.forEach((cc, strip) => {
      expect(parseNanokontrolMessage([0xb0, cc, 127])).toMatchObject({ type: 'stripButton', kind: 'solo', strip })
    })
    NANOKONTROL_REC_CCS.forEach((cc, strip) => {
      expect(parseNanokontrolMessage([0xb0, cc, 127])).toMatchObject({ type: 'stripButton', kind: 'rec', strip })
    })
    NANOKONTROL_SELECT_CCS.forEach((cc, strip) => {
      expect(parseNanokontrolMessage([0xb0, cc, 127])).toMatchObject({ type: 'stripButton', kind: 'select', strip })
    })
  })

  it('parses transport buttons and jog wheel', () => {
    for (const [button, cc] of Object.entries(NANOKONTROL_TRANSPORT_CCS)) {
      expect(parseNanokontrolMessage([0xb0, cc, 127])).toEqual({
        type: 'transport',
        button,
        channel: 0,
        value: 127,
        controller: cc,
      })
    }
    expect(parseNanokontrolMessage([0xb0, NANOKONTROL_JOG_CW_CC, 3])).toEqual({
      type: 'jog',
      direction: 1,
      steps: 3,
      channel: 0,
      controller: NANOKONTROL_JOG_CW_CC,
    })
    expect(parseNanokontrolMessage([0xb0, NANOKONTROL_JOG_CCW_CC, 2])).toEqual({
      type: 'jog',
      direction: -1,
      steps: 2,
      channel: 0,
      controller: NANOKONTROL_JOG_CCW_CC,
    })
  })

  it('parses Scene SysEx for all 5 scenes and any global channel', () => {
    for (const scene of [1, 2, 3, 4, 5] as const) {
      const msg = sceneSysex(scene, 7)
      expect(parseSceneSysex(msg)).toBe(scene)
      expect(parseNanokontrolMessage(msg)).toEqual({ type: 'scene', scene })
    }
    expect(parseSceneSysex([0xf0, 0x42, 0x40, 0x00, 0x01, 0x37, 0x02, 0x00, 0x00, 0x4f, 0x05, 0xf7])).toBeNull()
    expect(parseSceneSysex([0xf0, 0x42, 0x30, 0x00, 0x01, 0x37, 0x02, 0x00, 0x00, 0x4f, 0x00, 0xf7])).toBeNull()
  })

  it('ignores non-CC / malformed messages', () => {
    expect(parseNanokontrolMessage([])).toBeNull()
    expect(parseNanokontrolMessage([0x90, 60, 100])).toBeNull()
    expect(parseNanokontrolMessage([0xb0, 13])).toBeNull()
  })
})

describe('NanokontrolDevice', () => {
  it('deduplicates LED writes and clears lit LEDs on close', () => {
    const nk = new VirtualNanokontrol()
    const device = new NanokontrolDevice({ input: nk.input, output: nk.output })
    device.open()

    device.setLed(0, 80, true)
    device.setLed(0, 80, true)
    expect(nk.sent).toEqual([[0xb0, 80, 127]])
    expect(nk.led(80)).toBe(true)

    device.setLed(0, 80, false)
    device.setLed(0, 80, false)
    expect(nk.sent).toEqual([
      [0xb0, 80, 127],
      [0xb0, 80, 0],
    ])

    device.setLed(0, 81, true)
    device.close()
    expect(nk.led(81)).toBe(false)
    expect(nk.input.onmidimessage).toBeNull()
  })
})
