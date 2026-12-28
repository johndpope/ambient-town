// A KORG nanoKONTROL Studio on the page: whether one is connected, its active
// scene, mode and bank, what each of its eight strips controls right now, and
// what its transport and select buttons do and whether they are lit.

import {
  NANOKONTROL_BANK_MAX,
  NANOKONTROL_BANK_MIN,
  NANOKONTROL_MODES,
  type NanokontrolSettings,
} from '@/nanokontrol/model'

import type { AgentHost } from '../host'
import { NO_ARGUMENTS, boolean, choice, fail, integer, object, type AgentTool } from '../tool'

function describeNanokontrol(host: AgentHost) {
  const status = host.nanokontrol.status()
  const connected = status.midi === 'on'
  if (connected) host.nanokontrol.frame()
  return {
    supported: { midi: status.midiSupported },
    connected,
    portName: status.portName,
    sysexAvailable: connected ? status.sysexAvailable : null,
    error: status.error,
    mode: status.settings.mode,
    scene: status.settings.scene,
    bank: status.settings.bank,
    autoShowMixer: status.settings.autoShowMixer,
    unityCap: status.settings.unityCap,
    toggleButtons: status.settings.toggleButtons,
    beatLight: status.settings.beat,
    strips: connected ? host.nanokontrol.strips() : [],
    buttons: connected ? host.nanokontrol.buttons() : [],
  }
}

interface SetNanokontrolArguments extends Partial<NanokontrolSettings> {
  connected?: boolean
}

export const nanokontrolTools: AgentTool[] = [
  {
    name: 'get_nanokontrol',
    title: 'Read the nanoKONTROL Studio',
    description:
      'A KORG nanoKONTROL Studio as the sheet of what plays the Keys shows it: whether this browser has Web MIDI, whether one is connected, its active scene (1–5), Scene 1 mode (mixer, perform, device, or theory), active bank (0–7), whether SysEx scene switching is available, its hardware options (autoShowMixer, unityCap, toggleButtons, beatLight), what each of the eight channel strips currently controls, and the transport/select buttons with whether each LED is lit. docs/nanokontrol-studio.md has the full control map.',
    area: 'input',
    input: NO_ARGUMENTS,
    readOnly: true,
    run: (_args, host) => describeNanokontrol(host),
  },
  {
    name: 'set_nanokontrol',
    title: 'Connect and set up the nanoKONTROL Studio',
    description:
      'Connects or disconnects a KORG nanoKONTROL Studio and updates its settings; give only what should change. connected: true looks for a nanoKONTROL Studio over USB or Bluetooth MIDI (the first time the browser asks the person for MIDI). mode sets what Scene 1 controls: "mixer" (Banks 0–6 painted stems 1–56, Bank 7 Main), "perform" (sound rides, dials, scenes, cues), or "device" (shown channel devices and parameters). Transport stays global; Track ‹/› steps stem banks, Marker ‹/› steps scenes in Perform mode (markers otherwise), Marker Set captures a scene in Perform mode (tap tempo otherwise), and Cycle + Rewind reverses the selected stroke or active stem. scene selects 1–5 (Scenes 2–5 forward to MIDI Map). bank selects 0–7. autoShowMixer opens the Mix view when moving a fader or knob in Mixer mode; unityCap caps faders at 0 dB (unity) instead of +3.5 dB; toggleButtons treats alternating 127/0 button messages as presses (matching AftaKNKSFLStudio.nktrl_st_set); beat blinks Marker Set on every beat while playing.',
    area: 'input',
    input: object({
      connected: boolean('Connect the nanoKONTROL Studio (true) or disconnect it (false).'),
      mode: choice('What Scene 1 controls.', NANOKONTROL_MODES),
      scene: integer('The active scene (1–5). Scene 1 uses mode; Scenes 2–5 forward to MIDI Map.', {
        minimum: 1,
        maximum: 5,
      }),
      bank: integer('The active bank (0–7).', {
        minimum: NANOKONTROL_BANK_MIN,
        maximum: NANOKONTROL_BANK_MAX,
      }),
      autoShowMixer: boolean('Open the Mix view when moving a fader or knob in Mixer mode.'),
      unityCap: boolean('Cap fader maximum at 0 dB (unity) instead of +3.5 dB.'),
      toggleButtons: boolean('Treat alternating 127/0 button messages as presses (Toggle mode).'),
      beat: boolean('Blink the Marker Set LED on every beat while playing. Nothing is heard.'),
    }),
    run: async (args: SetNanokontrolArguments, host) => {
      const { connected, ...settings } = args
      if (connected === undefined && Object.keys(settings).length === 0) {
        fail('Give connected, mode, scene, bank, autoShowMixer, unityCap, toggleButtons or beat.')
      }
      if (connected === false) await host.nanokontrol.disconnect()
      if (connected === true) {
        await host.nanokontrol.connect()
        const status = host.nanokontrol.status()
        if (status.midi !== 'on') fail(status.error ?? 'The KORG nanoKONTROL Studio did not connect.')
      }
      if (Object.keys(settings).length > 0) host.nanokontrol.set(settings)
      await host.settle()
      return describeNanokontrol(host)
    },
  },
]
