import { infoProps, Tick } from '@kieranklaassen/live-mix/react'

import type { NanokontrolConnection, NanokontrolStatus } from '@/nanokontrol/connection'
import {
  NANOKONTROL_BANKS,
  NANOKONTROL_MODES,
  type NanokontrolMode,
} from '@/nanokontrol/model'

interface NanokontrolPanelProps {
  enabled: boolean
  connection: NanokontrolConnection
  status: NanokontrolStatus
}

const MODE_LABELS: Record<NanokontrolMode, string> = {
  mixer: 'Mixer',
  perform: 'Perform',
  device: 'Device',
  theory: 'Theory',
}

const MODE_INFO: Record<NanokontrolMode, string> = {
  mixer:
    'Scene 1 controls the mixer: Banks 1–7 are painted stems 1–56 (starting on Stems 1–8) and Bank 8 is Main (Master, Keys, Strokes, Mic, Reverb, Energy, Space, Tone). Select buttons and Track ‹/› switch banks.',
  perform:
    'Scene 1 controls the performance: faders ride sounds, Mute toggles sounds in and out, knobs 1–3 turn Energy, Space and Tone, Select launches scenes, Rec fires cues, Solo 1 resets, and Solo 2 captures a scene.',
  device:
    'Scene 1 controls the shown channel\'s devices: Select picks a device, Mute toggles bypass, faders turn parameters 1–8 and knobs turn 9–16. Cycle with Track ‹/› switches channel.',
  theory:
    'Scene 1 controls the 7 Theory role layers (bed, keys, pluck, lead, bass, perc, atmosphere) on strips 1–7: fader gain trim, knob pass chance, Mute out, Solo isolate, Select propose ghost stroke. Strip 8 is Theory Master (Energy, Tone, Live Chords, Density, Mood, Mutate).',
}

function bankLabel(bank: number): string {
  if (bank === 7) return 'Main'
  const from = bank * 8 + 1
  return `Stems ${from}–${from + 7}`
}

function statusSummary(status: NanokontrolStatus): string {
  const { scene, mode, bank } = status.settings
  if (scene > 1) return `nanoKONTROL Studio · Scene ${scene} (MIDI Map)`
  if (mode === 'mixer') return `nanoKONTROL Studio · Scene 1 · ${bankLabel(bank)}`
  return `nanoKONTROL Studio · Scene 1 · ${MODE_LABELS[mode]}`
}

/**
 * A KORG nanoKONTROL Studio control surface over Web MIDI (USB or Bluetooth):
 * connect it, pick what Scene 1 controls, switch banks, and match hardware
 * button/fader behaviour. Scenes 2–5 forward to MIDI Map.
 */
export default function NanokontrolPanel({ enabled, connection, status }: NanokontrolPanelProps) {
  const on = status.midi === 'on'

  if (!status.midiSupported) {
    return (
      <p
        className="p-1.5 text-[10px] text-al-dim"
        data-testid="nanokontrol-status"
        {...infoProps(
          'No nanoKONTROL Studio here',
          'A KORG nanoKONTROL Studio is reached over Web MIDI, which this browser does not have. Open the page in Chrome, Edge or Firefox, or use the desktop app.',
        )}
      >
        No MIDI in this browser, so no nanoKONTROL Studio. Chrome, Edge, Firefox and the desktop app have it.
      </p>
    )
  }

  if (!on) {
    return (
      <div className="space-y-1 p-1.5" data-testid="nanokontrol-controls">
        <button
          type="button"
          disabled={!enabled || status.midi === 'connecting'}
          onClick={() => void connection.connect()}
          className="lm-button lm-button--neutral"
          data-testid="nanokontrol-connect"
          {...infoProps(
            'Connect nanoKONTROL',
            status.midi === 'connecting'
              ? 'Looking for a KORG nanoKONTROL Studio among the MIDI devices. If the browser asks for MIDI, allow it.'
              : !enabled
                ? 'Waits for the audio engine. Once it runs, this looks for a KORG nanoKONTROL Studio over USB or Bluetooth.'
                : 'Looks for a KORG nanoKONTROL Studio over USB or Bluetooth and takes it up. The browser asks for MIDI the first time; after that it comes back by itself.',
          )}
        >
          {status.midi === 'connecting' ? 'Connecting…' : 'Connect nanoKONTROL'}
        </button>
        {status.error ? (
          <p
            className="text-[10px] text-al-danger"
            data-testid="nanokontrol-status"
            {...infoProps(
              'nanoKONTROL Studio not connected',
              'Why the KORG nanoKONTROL Studio could not be connected, or why it was let go of. Connect nanoKONTROL tries again.',
            )}
          >
            {status.error}
          </p>
        ) : (
          <p
            className="text-[10px] text-al-dim"
            {...infoProps(
              'Before connecting',
              'Plug in over USB or pair over Bluetooth. Matches AftaKNKSFLStudio.nktrl_st_set (knksflstudio) and also accepts factory fader CCs 2–9. Scenes 2–5 stay free for MIDI Map.',
            )}
          >
            USB or Bluetooth. Matches AftaKNKSFLStudio.nktrl_st_set (and factory fader CCs 2–9); Scenes 2–5 forward to MIDI Map.
          </p>
        )}
      </div>
    )
  }

  const { mode, scene, bank, autoShowMixer, unityCap, toggleButtons } = status.settings

  return (
    <div className="space-y-1.5 p-1.5" data-testid="nanokontrol-controls">
      <div className="flex items-center gap-1.5 text-[10px] text-al-dim">
        <span
          className="min-w-0 flex-1 truncate text-al-text"
          data-testid="nanokontrol-status"
          {...infoProps(
            'Connected nanoKONTROL Studio',
            'The active scene and mode. While connected, its MIDI ports are left out of the MIDI keyboard list above so faders and buttons are not handled twice.',
          )}
        >
          {statusSummary(status)}
        </span>
        <button
          type="button"
          onClick={() => void connection.disconnect()}
          className="lm-button lm-button--neutral"
          data-testid="nanokontrol-disconnect"
          {...infoProps(
            'Disconnect',
            'Lets go of the KORG nanoKONTROL Studio, turns off its LEDs, and stops it reconnecting by itself. Its ports return to the MIDI list above.',
          )}
        >
          Disconnect
        </button>
      </div>

      <div className="flex h-5 border border-al-border" role="group" aria-label="Scene 1 mode">
        {NANOKONTROL_MODES.map((entry) => (
          <button
            key={entry}
            type="button"
            aria-pressed={mode === entry}
            onClick={() => connection.set({ mode: entry })}
            className={`al-cell flex-1 last:border-r-0 ${mode === entry ? 'al-cell--on' : ''}`}
            data-testid={`nanokontrol-mode-${entry}`}
            {...infoProps(`Mode: ${MODE_LABELS[entry]}`, MODE_INFO[entry])}
          >
            {MODE_LABELS[entry]}
          </button>
        ))}
      </div>

      {scene === 1 && mode === 'mixer' && (
        <div className="space-y-0.5">
          <div className="flex h-5 border border-al-border" role="group" aria-label="Mixer bank">
            {Array.from({ length: NANOKONTROL_BANKS }, (_, index) => (
              <button
                key={index}
                type="button"
                aria-pressed={bank === index}
                onClick={() => connection.set({ bank: index })}
                className={`al-cell flex-1 last:border-r-0 ${bank === index ? 'al-cell--on' : ''}`}
                data-testid={`nanokontrol-bank-${index}`}
                {...infoProps(
                  `Bank ${index + 1}: ${bankLabel(index)}`,
                  index === 7
                    ? 'Bank 8 (Main): Master, Keys, Strokes, Mic, Reverb, Energy, Space, and Tone.'
                    : `Bank ${index + 1} (${bankLabel(index)}): levels, pans, mute, solo, and brush selection for painted stems ${index * 8 + 1} to ${index * 8 + 8}.`,
                )}
              >
                {index + 1}
              </button>
            ))}
          </div>
        </div>
      )}

      <div className="flex flex-wrap gap-2">
        <Tick
          on={autoShowMixer}
          onChange={(next) => connection.set({ autoShowMixer: next })}
          data-testid="nanokontrol-auto-mixer"
          {...infoProps(
            'Show mixer on move',
            'When on, moving a fader or knob in Scene 1 Mixer mode opens the Mix view in the bottom bar.',
          )}
        >
          Show mixer on move
        </Tick>
        <Tick
          on={unityCap}
          onChange={(next) => connection.set({ unityCap: next })}
          data-testid="nanokontrol-unity-cap"
          {...infoProps(
            '0 dB fader cap',
            'When on, pushing a fader all the way up lands at 0 dB (unity). Off, it reaches +3.5 dB like the on-screen mixer faders.',
          )}
        >
          0 dB fader cap
        </Tick>
        <Tick
          on={toggleButtons}
          onChange={(next) => connection.set({ toggleButtons: next })}
          data-testid="nanokontrol-toggle-buttons"
          {...infoProps(
            'Toggle buttons',
            'On for hardware configured as Toggle (as in AftaKNKSFLStudio.nktrl_st_set), where alternating presses send 127 and 0 and both act. Turn off for Momentary buttons so only presses (127) act.',
          )}
        >
          Toggle buttons
        </Tick>
      </div>

      {!status.sysexAvailable && (
        <p
          className="text-[10px] text-al-dim"
          {...infoProps(
            'Scene detection without SysEx',
            'The browser gave MIDI without SysEx, so Scene button presses are not announced directly. Switching scenes still works as soon as a strip control is moved on MIDI channels 1–5.',
          )}
        >
          No SysEx: scenes follow MIDI channels 1–5 when you move a control.
        </p>
      )}
    </div>
  )
}
