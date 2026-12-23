import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'

import {
  MidiInput,
  controlEventsFromMidi,
  isMapped,
  isWebMidiSupported,
  type ControlSurface,
  type MidiAccessLike,
  type MidiMessage,
  type MidiPortInfo,
  type StorageLike,
} from '@kieranklaassen/live-mix'
import { infoProps, infoText } from '@kieranklaassen/live-mix/react'

import { midiToFrequency, velocityToGain } from '@/audio/midi'

interface MidiControlsProps {
  enabled: boolean
  /** Takes every control event from the selected port; a note it maps or learns never reaches the synth. */
  surface: ControlSurface
  onNoteOn: (noteId: number, frequency: number, gain: number) => void
  /** `gone`: the key's keyboard is no longer listened to, so its note ends now, whatever a pedal holds. */
  onNoteOff: (noteId: number, gone?: boolean) => void
  /** The sustain pedal (controller 64) went down or came up; one mapped to a control is that control instead. */
  onSustain?: (down: boolean) => void
  /**
   * The middle or the left pedal (controllers 66 and 67) was pressed: Keep,
   * under the foot. One mapped to a control is that control instead.
   */
  onKeep?: () => void
  /**
   * Where the choice is kept: with it, MIDI comes back by itself on the next
   * visit, once the browser no longer has to ask.
   */
  storage?: StorageLike | null
  /**
   * Ports left out of the picker, by name: a device something else on the
   * page has taken (a connected Push plays through its own script, and would
   * sound every pad twice from here).
   */
  hidePort?: (name: string) => boolean
  /** How many keyboards and controllers play now: none until MIDI is connected. What the Play block says of MIDI. */
  onInputsChange?: (count: number) => void
  /** Rendered under the input picker once MIDI is connected (the mapping table). */
  children?: ReactNode
}

type MidiStatus =
  | { kind: 'idle' }
  | { kind: 'unsupported' }
  | { kind: 'connecting' }
  | { kind: 'denied'; message: string }
  | { kind: 'ready' }

interface MidiInputOption {
  id: string
  name: string
}

/** What the library listens on (one port, or every one there is), and how to let go of it. */
interface AttachedPort {
  selection: string
  ids: readonly string[]
  detach: () => void
}

/** What one port holds: the keys that are down on it, and which of its pedals are. */
interface PortHolds {
  notes: Set<number>
  pedal: boolean
  /** The pedals that keep (controllers 66 and 67) that are down, so one press keeps once. */
  keeping: Set<number>
}

/** The picker's choice for every connected input at once: whatever is plugged in plays. */
export const ALL_INPUTS = '*'
/** The sustain pedal's controller number. */
const SUSTAIN_CONTROLLER = 64
/** The sostenuto and the soft pedal: the instruments here do nothing with them, so a press of either is Keep. */
export const KEEP_CONTROLLERS: readonly number[] = [66, 67]

/**
 * Whether a message from a pedal that keeps is a press of it. Going down is
 * the press; a pedal that sends its travel says so many times, and counts
 * once until it has come up. `down` holds the pedals that are down.
 */
export function keepPedalPressed(down: Set<number>, controller: number, value: number): boolean {
  if (value < 64) {
    down.delete(controller)
    return false
  }
  if (down.has(controller)) return false
  down.add(controller)
  return true
}

export const MIDI_STORAGE_KEY = 'ambient-live:midi'

/** What is kept between visits: that MIDI was connected, and the input by name (ids differ between browsers). */
interface StoredMidi {
  connected: boolean
  /** `ALL_INPUTS`, a port's name, or '' for none. */
  input: string
}

function readStored(storage: StorageLike | null | undefined): StoredMidi {
  try {
    const parsed = JSON.parse(storage?.getItem(MIDI_STORAGE_KEY) ?? 'null') as Partial<StoredMidi> | null
    return {
      connected: parsed?.connected === true,
      input: typeof parsed?.input === 'string' ? parsed.input : ALL_INPUTS,
    }
  } catch {
    return { connected: false, input: ALL_INPUTS }
  }
}

/** True when the browser will hand over MIDI without asking the person again. */
async function midiAllowed(): Promise<boolean> {
  try {
    const status = await navigator.permissions.query({ name: 'midi' } as PermissionDescriptor)
    return status.state === 'granted'
  } catch {
    return false
  }
}

function listInputs(access: MIDIAccess, hidePort?: (name: string) => boolean): MidiInputOption[] {
  return Array.from(access.inputs.values())
    .filter((input) => input.state === 'connected' && !hidePort?.(input.name ?? ''))
    .map((input) => ({
      id: input.id,
      name: input.name || input.id,
    }))
}

/**
 * The access as the library sees it. `MidiInput` owns `onstatechange` on the
 * object it is given, so the picker keeps the real one and forwards. The
 * library reads only `id`, `name`, `manufacturer`, `state` and
 * `onmidimessage` from a port, which the browser's objects provide.
 */
function bridgeAccess(access: MIDIAccess, onStateChange: () => void): MidiAccessLike {
  const bridge: MidiAccessLike = {
    inputs: access.inputs as unknown as MidiAccessLike['inputs'],
    onstatechange: null,
  }
  access.onstatechange = () => {
    onStateChange()
    bridge.onstatechange?.({})
  }
  return bridge
}

export default function MidiControls({
  enabled,
  surface,
  onNoteOn,
  onNoteOff,
  onSustain,
  onKeep,
  storage = null,
  hidePort,
  onInputsChange,
  children,
}: MidiControlsProps) {
  const [status, setStatus] = useState<MidiStatus>(() =>
    isWebMidiSupported() ? { kind: 'idle' } : { kind: 'unsupported' },
  )
  const [inputs, setInputs] = useState<MidiInputOption[]>([])
  const [selectedId, setSelectedId] = useState('')
  const accessRef = useRef<MIDIAccess | null>(null)
  const bridgeRef = useRef<MidiAccessLike | null>(null)
  const portRef = useRef<AttachedPort | null>(null)
  /** Per port, so two keyboards on one pitch, or with a pedal each, do not end each other's. */
  const holdsRef = useRef<Map<string, PortHolds>>(new Map())
  const surfaceRef = useRef(surface)
  const onNoteOnRef = useRef(onNoteOn)
  const onNoteOffRef = useRef(onNoteOff)
  const onSustainRef = useRef(onSustain)
  const onKeepRef = useRef(onKeep)
  /** The choice as the handlers below read it; `selectedId` is the same value for the picker. */
  const selectionRef = useRef('')
  /** The picked port's name, and the name of one that was picked and went away, to take it up when it is back. */
  const selectedNameRef = useRef('')
  const awayRef = useRef<string | null>(null)
  const mountedRef = useRef(true)
  const refreshInputsRef = useRef<(access: MIDIAccess) => void>(() => {})
  /** What is hidden now: the browser can take a while to hand MIDI over, and a Push can be connected meanwhile. */
  const hidePortRef = useRef(hidePort)

  useEffect(() => {
    surfaceRef.current = surface
    onNoteOnRef.current = onNoteOn
    onNoteOffRef.current = onNoteOff
    onSustainRef.current = onSustain
    onKeepRef.current = onKeep
  }, [surface, onNoteOn, onNoteOff, onSustain, onKeep])

  // Those that are listened to: every one with All inputs, the picked one while it is there, none with None.
  const playing =
    status.kind !== 'ready'
      ? 0
      : selectedId === ALL_INPUTS
        ? inputs.length
        : inputs.some((input) => input.id === selectedId)
          ? 1
          : 0
  useEffect(() => {
    onInputsChange?.(playing)
  }, [onInputsChange, playing])

  const pedalDown = useCallback(() => [...holdsRef.current.values()].some((held) => held.pedal), [])

  /** Ends what the ports hold, but for those in `keep`: a port that is still listened to keeps its keys and pedal. */
  const releaseHeld = useCallback(
    (keep: readonly string[] = []) => {
      const pedalWas = pedalDown()
      for (const [id, held] of holdsRef.current) {
        if (keep.includes(id)) continue
        // Nobody can lift these keys any more: they end, even under another keyboard's pedal.
        for (const note of held.notes) onNoteOffRef.current(note, true)
        holdsRef.current.delete(id)
      }
      // A pedal that was down when its keyboard went holds nothing any more.
      if (pedalWas && !pedalDown()) onSustainRef.current?.(false)
    },
    [pedalDown],
  )

  const select = useCallback(
    (selection: string, name: string = selection) => {
      selectionRef.current = selection
      selectedNameRef.current = name
      awayRef.current = null
      setSelectedId(selection)
      try {
        storage?.setItem(MIDI_STORAGE_KEY, JSON.stringify({ connected: true, input: name }))
      } catch {
        // A full or closed store: the choice lasts for this visit.
      }
    },
    [storage],
  )

  // Notes for the synth. Control events reach the surface through
  // `surface.connect`, which fires after this for the same message.
  const handleMessage = useCallback(
    (message: MidiMessage, port: MidiPortInfo | null) => {
      const id = port?.id ?? ''
      const holds = (): PortHolds => {
        let held = holdsRef.current.get(id)
        if (!held) {
          held = { notes: new Set(), pedal: false, keeping: new Set() }
          holdsRef.current.set(id, held)
        }
        return held
      }
      switch (message.type) {
        case 'note-on': {
          // A mapped note — or one an armed learn is about to bind — is a control, not a key.
          const current = surfaceRef.current
          const taken =
            current.learning !== null ||
            controlEventsFromMidi(message).some((event) => isMapped(current.table, event))
          if (taken) return
          // A note-on for a key this port already holds is no second press.
          const held = holds()
          if (held.notes.has(message.note)) return
          held.notes.add(message.note)
          onNoteOnRef.current(
            message.note,
            midiToFrequency(message.note),
            velocityToGain(message.velocity),
          )
          return
        }
        case 'note-off':
          // A sounding note always releases, even if it was mapped mid-hold; only
          // release notes this port actually started (avoid silencing another's holds).
          if (holdsRef.current.get(id)?.notes.delete(message.note)) onNoteOffRef.current(message.note)
          return
        case 'cc': {
          const keeps = KEEP_CONTROLLERS.includes(message.controller)
          if (message.controller !== SUSTAIN_CONTROLLER && !keeps) return
          // A pedal mapped to a control, or about to be, is that control and not the sustain.
          const current = surfaceRef.current
          const taken =
            current.learning !== null ||
            controlEventsFromMidi(message).some((event) => isMapped(current.table, event))
          if (taken) {
            // A sustain that was down when it became a control's no longer says when it comes up: it lets go now.
            const held = holdsRef.current.get(id)
            if (held?.pedal && !keeps) {
              held.pedal = false
              if (!pedalDown()) onSustainRef.current?.(false)
            }
            // Nor does a pedal that keeps: it counts as up, so its next press as a pedal is one.
            if (keeps) held?.keeping.delete(message.controller)
            return
          }
          if (keeps) {
            if (keepPedalPressed(holds().keeping, message.controller, message.value)) onKeepRef.current?.()
            return
          }
          // The sustain is down while any keyboard's pedal is.
          const was = pedalDown()
          holds().pedal = message.value >= 64
          const now = pedalDown()
          if (now !== was) onSustainRef.current?.(now)
          return
        }
        case 'pitchbend':
        case 'aftertouch':
        case 'program':
          return
        default: {
          const _exhaustive: never = message
          return _exhaustive
        }
      }
    },
    [pedalDown],
  )

  const detachInput = useCallback(
    (keep: readonly string[] = []) => {
      portRef.current?.detach()
      portRef.current = null
      releaseHeld(keep)
    },
    [releaseHeld],
  )

  const attachInput = useCallback(
    (access: MIDIAccess, bridge: MidiAccessLike, selection: string, ids: readonly string[]): boolean => {
      const there =
        selection === ALL_INPUTS || (selection !== '' && access.inputs.get(selection)?.state === 'connected')
      // A port that is listened to before and after keeps what it holds: a
      // second keyboard plugged in does not cut the first one's notes.
      detachInput(there ? ids : [])
      if (!there) return false
      if (ids.length === 0) {
        // Every input, and there is none yet: the first one plugged in is taken up.
        portRef.current = { selection, ids, detach: () => {} }
        return true
      }
      const input = new MidiInput({ requestAccess: () => Promise.resolve(bridge), ports: ids })
      const disconnect = surfaceRef.current.connect(input)
      const unsubscribe = input.onMessage(handleMessage)
      let ready = false
      const opened = input.open().then(() => {
        ready = true
      })
      portRef.current = {
        selection,
        ids,
        detach: () => {
          unsubscribe()
          disconnect()
          // Closing lets go of the ports' handlers, so it has to come before the
          // next input takes the same ports: at once when this one has opened,
          // else right after it does (`open` settles in a microtask).
          if (ready) input.close()
          else void opened.then(() => input.close())
        },
      }
      return true
    },
    [detachInput, handleMessage],
  )

  /** Listens to what `selection` names among the inputs there are; false when that one port is not there. */
  const listenTo = useCallback(
    (access: MIDIAccess, selection: string, listed: readonly MidiInputOption[]): boolean => {
      const bridge = bridgeRef.current
      if (!bridge) return false
      const ids = selection === ALL_INPUTS ? listed.map((entry) => entry.id) : [selection]
      return attachInput(access, bridge, selection, ids)
    },
    [attachInput],
  )

  const refreshInputs = useCallback(
    (access: MIDIAccess) => {
      const next = listInputs(access, hidePort)
      setInputs(next)
      const selection = selectionRef.current
      if (selection === ALL_INPUTS) {
        // A keyboard was plugged in or pulled: listen to what is there now.
        const ids = next.map((entry) => entry.id)
        const attached = portRef.current?.ids ?? []
        if (ids.length !== attached.length || ids.some((id) => !attached.includes(id))) {
          listenTo(access, ALL_INPUTS, next)
        }
        return
      }
      if (selection && !next.some((entry) => entry.id === selection)) {
        // The one port that was picked is gone. The stored choice stays, and
        // its name is kept here, for when it is back.
        detachInput()
        awayRef.current = selectedNameRef.current
        selectionRef.current = ''
        setSelectedId('')
        return
      }
      if (!selection && awayRef.current !== null) {
        // The picked port is back (its cable, or a Push that let go of it): listen to it again.
        const back = next.find((entry) => entry.name === awayRef.current)
        if (back && listenTo(access, back.id, next)) {
          awayRef.current = null
          selectionRef.current = back.id
          setSelectedId(back.id)
        }
      }
    },
    [detachInput, hidePort, listenTo],
  )

  useEffect(() => {
    refreshInputsRef.current = refreshInputs
    hidePortRef.current = hidePort
    // What is hidden changed: a port that went is let go of, one that came back is offered.
    if (accessRef.current) refreshInputs(accessRef.current)
  }, [refreshInputs, hidePort])

  useEffect(() => {
    mountedRef.current = true
    return () => {
      mountedRef.current = false
      const access = accessRef.current
      if (access) access.onstatechange = null
      detachInput()
      accessRef.current = null
      bridgeRef.current = null
    }
  }, [detachInput])

  async function connectMidi() {
    if (!enabled || status.kind === 'unsupported' || status.kind === 'connecting') return
    if (!isWebMidiSupported()) {
      setStatus({ kind: 'unsupported' })
      return
    }

    setStatus({ kind: 'connecting' })
    try {
      const access = await navigator.requestMIDIAccess({ sysex: false })
      if (!mountedRef.current) return
      accessRef.current = access
      bridgeRef.current = bridgeAccess(access, () => {
        if (!mountedRef.current || accessRef.current !== access) return
        refreshInputsRef.current(access)
      })
      // Not the ones this press was made with: what is hidden may have changed while the browser was asked.
      refreshInputsRef.current(access)
      setStatus({ kind: 'ready' })
      const listed = listInputs(access, hidePortRef.current)
      const wanted = readStored(storage).input
      const named = listed.find((entry) => entry.name === wanted)
      if (wanted === '') {
        select('', '')
      } else if (named && listenTo(access, named.id, listed)) {
        select(named.id, named.name)
      } else if (listenTo(access, ALL_INPUTS, listed)) {
        // Every input: the choice to begin with, and what plays while the one
        // picked on an earlier visit is not plugged in (its name stays kept).
        select(ALL_INPUTS, wanted)
      }
    } catch (error) {
      if (!mountedRef.current) return
      const message = error instanceof Error ? error.message : String(error)
      setStatus({ kind: 'denied', message })
    }
  }

  function selectInput(id: string) {
    const access = accessRef.current
    if (!access || !bridgeRef.current) return
    if (!id) {
      detachInput()
      select('', '')
      return
    }
    if (!listenTo(access, id, inputs)) {
      selectionRef.current = ''
      awayRef.current = null
      setSelectedId('')
      return
    }
    select(id, id === ALL_INPUTS ? ALL_INPUTS : (inputs.find((entry) => entry.id === id)?.name ?? id))
  }

  // MIDI that was connected on an earlier visit comes back once audio runs,
  // as long as the browser hands it over without asking.
  const connectRef = useRef(connectMidi)
  useEffect(() => {
    connectRef.current = connectMidi
  })
  useEffect(() => {
    if (!enabled || !readStored(storage).connected) return
    let cancelled = false
    void midiAllowed().then((allowed) => {
      if (allowed && !cancelled && mountedRef.current && !accessRef.current) void connectRef.current()
    })
    return () => {
      cancelled = true
    }
  }, [enabled, storage])

  if (status.kind === 'unsupported') {
    return (
      <p
        className="p-1.5 text-[10px] text-al-dim"
        data-testid="midi-status"
        {...infoProps(
          'No MIDI',
          'Web MIDI is missing from this browser, so a MIDI keyboard cannot play here. Chrome, Edge, Firefox and the desktop app have it. The on-screen keys and the computer keyboard play all the same.',
        )}
      >
        No MIDI in this browser.
      </p>
    )
  }

  // The picker's entry in the info view, on the field and on its label alike.
  const inputInfo = infoProps(
    'MIDI input',
    infoText(
      'Which keyboard plays the instrument. All inputs listens to whatever is plugged in, now or later; one name listens to that keyboard alone; None to nothing. The choice is kept for the next visit.',
      hidePort && 'A Push or nanoKONTROL Studio connected in its own part of this sheet is left out of this list, so it is not handled twice.',
    ),
  )

  return (
    <div className="space-y-1 p-1.5" data-testid="midi-controls">
      {status.kind !== 'ready' && (
        <button
          type="button"
          disabled={!enabled || status.kind === 'connecting'}
          onClick={() => void connectMidi()}
          className="lm-button lm-button--neutral"
          {...infoProps(
            'Connect MIDI',
            status.kind === 'connecting'
              ? 'Waiting for the browser to hand over its MIDI devices. If it asks for permission, allow it.'
              : !enabled
                ? 'Waits for the audio engine. Once it runs, this asks the browser for its MIDI devices, so a keyboard can play the instrument.'
                : 'Asks the browser for its MIDI devices, once. From then on every keyboard that is plugged in plays the instrument, and MIDI comes back by itself on later visits where the browser allows it.',
          )}
        >
          {status.kind === 'connecting' ? 'Connecting…' : 'Connect MIDI'}
        </button>
      )}

      {status.kind === 'denied' && (
        <p
          className="text-[10px] text-al-danger"
          data-testid="midi-status"
          {...infoProps(
            'MIDI refused',
            'The browser did not hand over MIDI; the message gives its reason. Allow MIDI for this page in the site settings of the browser, then press Connect MIDI again.',
          )}
        >
          MIDI permission denied — {status.message}. Pointer and computer keys still work.
        </p>
      )}

      {status.kind === 'ready' && (
        <label className="flex flex-col gap-1 text-[10px] text-al-dim" {...inputInfo}>
          MIDI input
          <select
            value={selectedId}
            disabled={!enabled}
            onChange={(event) => selectInput(event.target.value)}
            className="al-field al-field--boxed disabled:opacity-40"
            data-testid="midi-input-select"
            {...inputInfo}
          >
            <option value={ALL_INPUTS}>All inputs</option>
            {inputs.map((input) => (
              <option key={input.id} value={input.id}>
                {input.name}
              </option>
            ))}
            <option value="">None</option>
          </select>
          {inputs.length === 0 && (
            <span>None found. A keyboard plays as soon as it is plugged in.</span>
          )}
        </label>
      )}

      {status.kind === 'ready' && children}
    </div>
  )
}
