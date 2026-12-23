import { useContext, useEffect, useEffectEvent, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react'

import { parsePushPortName, type ControlSurface, type StorageLike } from '@kieranklaassen/live-mix'
import { DeviceFrame, infoProps, infoText, KeptSheet, LiveMixContext, LiveMixProvider, type MeterSource, PlainAction, SheetPart, Tick } from '@kieranklaassen/live-mix/react'

import { isNanokontrolPort } from '@/nanokontrol/protocol'
import { soundStripOwner } from '@/audio/arrangement-score'
import type { PluginBuffer, PluginHostState } from '@/audio/plugin-host'
import { BRUSH_PINNED_INSERTS, type LiveEngine } from '@/audio/live-engine'
import ChordsPanel, { type ChordTools } from './chords-panel'
import { useChainFit, useChainReach } from './chain-fit'
import { useRevealAdded } from './chain-reveal'

import BarPlaces, { inputPlaceNote, type BarPlace } from './bar-places'
import { useEdgeScroll } from './effect-drag'
import EffectChain from './effect-picker'
import type { EffectPreview } from './effect-presets'
import { keysLine } from './info-keys'
import type { PresetPreview } from './instrument-picker'
import InstrumentRack, { CHAIN_PANEL, instrumentChoices } from './instrument-rack'
import Keyboard from './keyboard'
import LiveInputControls, { type LiveInputPanelProps } from './live-input-controls'
import SecondInputControls from './second-input-controls'
import MidiControls from './midi-controls'
import MidiMapCell, { type MidiMapLink } from './midi-map-cell'
import MixView, { MixSide, type MixProps } from './mixer'
import { PeakWatch } from './peak-holds'
import NotesBlock, { type NoteMakerTools } from './notes-block'
import PlayToolsBar, { type PlayTools, VOICE_TAKES, voiceInfo } from './play-tools-bar'
import PluginsPanel from './plugins-panel'
import NanokontrolPanel from './nanokontrol-panel'
import PushPanel from './push-panel'
import type { RandomizeTools } from './randomize'
import RandomizeBlock from './randomize-block'
import RecordPanel, { type RecordTools } from './record-panel'
import MasterControls, { type MasterSettings } from './master-controls'
import { BarFoldCell } from './shell-cells'
import { Hint, InBlock, OutBlock, useStripLevel } from './signal-flow'
import SoundPick, { type SoundPickSamples } from './sound-pick'
import { UprightPlates, plateZoom, standsUpright } from './upright-plates'
import type { NanokontrolHandle } from './use-nanokontrol'
import type { PushHandle } from './use-push'
import { useRenderCount } from './use-render-count'
import { SwitchedOffLine } from './station-offer'
import { DEFAULT_STRIP_VIEW, type StripView } from './workstation-layout'

export type { LiveInputPanelProps }

/**
 * The channels whose devices the strip can show, in signal order: three that
 * make sound and the Master they all run into. The ids are what the rest of
 * the app calls them; the labels say what each one is to the person playing.
 */
export const DEVICE_CHANNELS = [
  { id: 'instrument', label: 'Keys' },
  { id: 'sound', label: 'Strokes' },
  { id: 'input', label: 'Mic' },
  { id: 'master', label: 'Master' },
] as const

/** Each channel's label by its id, for the words of a picker opened on it. */
const CHANNEL_LABELS = Object.fromEntries(
  DEVICE_CHANNELS.map((channel) => [channel.id, channel.label]),
) as Record<(typeof DEVICE_CHANNELS)[number]['id'], string>

/** What arrives at the Master: every channel in front of it. */
const MASTER_SOURCES = DEVICE_CHANNELS.filter((channel) => channel.id !== 'master')

/** The two views of the bar, as the switch above the channel list names them. */
/** The desktop app's extra tab: what its plug-in host found. Not a channel, so it sits last. */
export const PLUGINS_TAB = { id: 'plugins', label: 'Plug-ins' } as const

export type DeviceChannel = (typeof DEVICE_CHANNELS)[number]['id']

/** What the info view says about the row that names the chain: whose it is, and how to show another. */
const HERE_INFO: Record<DeviceChannel | typeof PLUGINS_TAB.id, { title: string; text: string }> = {
  instrument: {
    title: 'Keys chain',
    text: 'You are in the chain of the Keys: the on-screen keys, a MIDI keyboard, a Push and the chords, through the instrument and its effects. Under this row is its strip from the Mix. The list opens the chain of another channel.',
  },
  sound: {
    title: 'Sound chain',
    text: 'You are in the chain of one painted sound: every stroke of it runs through these effects. It is the sound of the selected stroke, else of the brush. Under this row is its strip from the Mix. The list opens the chain of another sound or channel.',
  },
  input: {
    title: 'Mic chain',
    text: 'You are in the chain of the live input: a microphone or an instrument on the audio input of the computer. Under this row is its strip from the Mix. The list opens the chain of another channel.',
  },
  master: {
    title: 'Master chain',
    text: 'You are in the chain of the Master: every channel added together, through the reverb, on the way to the speakers. Under this row is its strip from the Mix. The list opens the chain of another channel.',
  },
  plugins: {
    title: 'Plug-ins',
    text: 'Not a channel: the VST3 and Audio Unit plug-ins the desktop app found, which the instrument list and every Add effect list offer. The list opens the chain of a channel.',
  },
}

/** The plug-in host as the strip shows it; absent in a browser tab. */
export interface PluginsProps {
  state: PluginHostState
  onScan: (fresh: boolean) => void
  /** Give one plug-in a scan could not load, or left out, another go. */
  onRetry: (file: string) => void
  /** End the scan that is running, keeping what it found. */
  onStop: () => void
  onBufferChange: (buffer: PluginBuffer) => void
}

/** The painted sound the Sound channel edits: the selected stroke's, else the brush's. */
export interface ActiveSound {
  sampleId: number
  name: string
  /** Brush colour index, once the sound has one. */
  colour: number | null
}

interface DeviceStripProps {
  enabled: boolean
  /**
   * Whether the keys, a MIDI keyboard and the chords have an instrument to play. Left out, as
   * `enabled`: there is one once audio has started. A remote has no audio of its own and plays the
   * main station's instrument, so the page sets it there.
   */
  playable?: boolean
  /** Null until audio has started. */
  live: LiveEngine | null
  settings: MasterSettings
  onChange: (field: keyof MasterSettings, value: number) => void
  onNoteOn: (noteId: number, frequency: number) => void
  onMidiNoteOn: (noteId: number, frequency: number, gain: number) => void
  onNoteOff: (noteId: number) => void
  /** `gone`: the key's keyboard went away with the key down. */
  onMidiNoteOff: (noteId: number, gone?: boolean) => void
  /** A MIDI keyboard's sustain pedal went down or came up. */
  onMidiSustain?: (down: boolean) => void
  /** The middle or the left pedal of a MIDI keyboard was pressed: Keep. */
  onMidiKeep?: () => void
  /** Where the MIDI block keeps its choice, so a keyboard is back on the next visit. */
  storage?: StorageLike | null
  /** Latch and scale lock: the Play block, between the keys and MIDI and the chords. */
  play: PlayTools
  /** Generated chords, a note source in front of the instrument. */
  chords: ChordTools
  /** The note maker between the chords and the instrument; left out, the chain has no Notes block. */
  notes?: NoteMakerTools
  /** Where MIDI control events land; the map panel edits its table. */
  surface: ControlSurface
  /** MIDI Map mode, where a controller is given to a control; left out, the MIDI block has no way into it. */
  midiMap?: MidiMapLink
  /** An Ableton Push as a note source and control surface; left out, the strip has no Push block. */
  push?: PushHandle | null
  /** A KORG nanoKONTROL Studio control surface; left out, the strip has no nanoKONTROL Studio block. */
  nanokontrol?: NanokontrolHandle | null
  liveInput: LiveInputPanelProps
  /** Record, beside Input in the chain of the live input: its mode cells and each mode's tools. Left out, the chain has no such block. */
  record?: RecordTools
  instrumentId: string
  instrumentLoadingId: string | null
  instrumentError: string | null
  /** The made instrument the piece plays: what to say of it under the instrument, and whether it is missing here. Null where it plays none. */
  madeInstrument?: { line: string; missing: boolean } | null
  onInstrumentChange: (id: string, params?: Readonly<Record<string, number>>) => void
  /** Hearing an instrument's preset before it is loaded, from the instrument picker. */
  presetPreview?: PresetPreview | null
  /** Hearing an effect on one of its own presets before it is loaded, from the effect's preset list. */
  effectPreview?: EffectPreview | null
  sound: ActiveSound | null
  /**
   * The Sound channel is showing a sound that has no track yet (a brush not
   * painted with so far): give it one, so effects can be set up first.
   */
  onSoundNeeded?: (sound: ActiveSound) => void
  /**
   * What is left to chance about a stroke: the first block of a painted sound's chain, left of its
   * effects. Left out, the chain starts at its effects.
   */
  randomize?: RandomizeTools
  /**
   * The channel whose devices show, when the page keeps it (the browser's
   * chains load onto it); left out, the strip keeps its own.
   */
  channel?: DeviceChannel
  onChannelChange?: (channel: DeviceChannel) => void
  /**
   * Counts the times the page itself asked for a channel's chain (a stroke
   * double-clicked, an agent's show_channel). The Plug-ins tab is the strip's
   * own and the page cannot see it: at each one it gives way to the channel.
   */
  chainAsked?: number
  /**
   * What the bar shows: one channel as a signal chain, or every channel as a
   * mixer strip. The page keeps it (and a height for each); left out, the
   * strip keeps its own.
   */
  view?: StripView
  onViewChange?: (view: StripView) => void
  /** The painted sounds and the keys' level and pan, for the Mix view. */
  mix: MixProps
  /**
   * The browser's Samples list, which the Sound place points to while no sound is in hand; left out
   * where there is no browser to show, the place only says where sounds come from.
   */
  samples?: SoundPickSamples
  /** The desktop app's plug-in host; with it the strip gains a Plug-ins tab. */
  plugins?: PluginsProps | null
  /** The strip's height in cells of the shell's module, title row included. */
  rows: number
  /**
   * Whether the bar is open. Folded, it is one row that names what it holds
   * and opens it again; everything in it stays as it is and goes on playing.
   * Left out, the bar is open and has no way to fold.
   */
  open?: boolean
  onOpenChange?: (open: boolean) => void
  /**
   * Focus mode, where the bar is the mixer brought up under the field: its
   * fold cell puts it away whole, with no row left behind.
   */
  foldsAway?: boolean
  /**
   * Whether the Mix is on screen, where the page knows better than the strip: the bar is put away
   * under the perform deck and in focus mode, on the view it showed last. Left out, it is on screen
   * whenever the bar is open on it.
   */
  mixShown?: boolean
  /**
   * A narrow shell: what stands at the left of the bar (where you are, the
   * way back, the mix's counts) lies across its first row, and the strips or
   * the chain have the whole width under it. A chain's own strip is left to the Mix.
   */
  narrow?: boolean
  className?: string
  style?: CSSProperties
  /** The strip takes what is left under its last whole row: so wherever no status bar lies under it. */
  fillsFoot?: boolean
  children?: ReactNode
}

/** A connected Push plays through its own script: its ports leave the MIDI picker. */
const isPushPort = (name: string): boolean => parsePushPortName(name) !== null
/** Both dedicated control surfaces leave the generic MIDI picker while connected. */
const isPushOrNanokontrolPort = (name: string): boolean => isPushPort(name) || isNanokontrolPort(name)

/** The first row of the left column: the bar's title in the Mix, the channel the chain belongs to in a chain. */
const SWITCH_ROWS = 1
/** A strip on its side: pan, mute and solo, its tools, the level and the meter (the Master: two readings). */
const SIDE_ROWS = 5
/** Whose chain a sound's is, said under its strip: three lines of a name that wraps. */
const SOUND_NOTE_ROWS = 3
/** From this many rows the strip at a chain's left stands its fader up, as in the Mix: the Master's, with the most rows over it, keeps four for the well. */
const UPRIGHT_SIDE_ROWS = 13
/**
 * From this many rows of chain the Live input block stands in its tall form, two columns that fit a phone's width.
 * Under it the block lies low in three: the tall form is not whole in fewer rows. The CSS turns at the same height
 * (`@container input (max-height: 269px)`).
 */
export const TALL_INPUT_ROWS = 15
/** How wide the Live input block is standing tall, as on a phone, and lying low, where its three columns need the room. */
const TALL_INPUT_PX = 380
const LOW_INPUT_PX = 480
/**
 * The page width under which Record gives way to its narrow form, so that the chain of the live input fits the bar
 * with the browser open: the places, the strip, the input, Record, the Add effect place and Out, at 1440 wide and
 * up. Lying low the input is wider, and Record gives way sooner.
 */
const RECORD_TIGHT_UNDER = { tall: 1480, low: 1576 } as const

/**
 * From this many rows of chain Randomize stands its knobs two by two, with Again and Sounds each on a line under
 * them, and is about half as wide. Under it the block has its four across: in thirteen rows the square form has
 * nothing to spare with a stroke selected, and with none the line that says to select one does not fit.
 */
export const SQUARE_RANDOMIZE_ROWS = 14

/** A sound in the chain's channel picker: the sound's id behind this. */
const SOUND_KEY = 'sound:'
const soundKey = (sampleId: number): string => `${SOUND_KEY}${sampleId}`
/** The painted sounds' channel in the picker while no sound is in hand: its chain asks for one. */
const STROKES_LABEL = DEVICE_CHANNELS.find((channel) => channel.id === 'sound')?.label ?? 'Strokes'

/** A knob cell is three rows of the module; the title bar and the strip's top rule come off first. */
export function knobRows(stripRows: number): number {
  return Math.max(1, Math.floor((stripRows - 1) / 3))
}

/** Every stroke of one sound runs through this chain, after the stroke's own level. */
function SoundChain({
  live,
  sound,
  onSoundNeeded,
  randomize,
  squareRandomize,
  channelLabel,
  preview,
  out,
}: {
  live: LiveEngine
  sound: ActiveSound
  onSoundNeeded?: (sound: ActiveSound) => void
  /** What is left to chance about the sound's strokes: the block the chain starts with. */
  randomize?: RandomizeTools
  /** The bar has the rows for that block's square form. */
  squareRandomize: boolean
  /** The channel as the person knows it. */
  channelLabel: string
  /** Hearing an effect on one of its presets before it is loaded. */
  preview: EffectPreview | null
  /** The block the chain ends in. */
  out: ReactNode
}) {
  // The track exists from the first stroke. Before that the arrangement is
  // asked for one, and the chain shows once the engine has made it.
  useRenderCount(live)
  const track = live.brushTrack(sound.sampleId)?.track ?? null
  // A merged channel's effects are on the bus its sounds share, with no trim in front of them.
  const bus = track ? live.channelBus(sound.sampleId) : null
  // Right after a merge or a split the engine still has the chain where it was: an effect added to it now
  // would go on a strip the arrangement no longer counts as this channel's, so it waits for the engine.
  const behind = track !== null && (bus ?? track).strip.name !== soundStripOwner(live.arbiter.score, sound.sampleId)
  const askForTrack = useEffectEvent(() => onSoundNeeded?.(sound))
  useEffect(() => {
    if (!track) askForTrack()
  }, [track, sound.sampleId])
  return (
    <>
      {randomize && <RandomizeBlock {...randomize} square={squareRandomize} />}
      {track && (
        <EffectChain
          key={`${sound.sampleId}:${bus ? 'bus' : 'track'}`}
          strip={bus ?? track}
          live={live}
          preview={preview}
          channel="sound"
          channelLabel={channelLabel}
          pinned={bus ? 0 : BRUSH_PINNED_INSERTS}
          panelProps={CHAIN_PANEL}
          inert={behind}
          data-testid="sound-chain"
        />
      )}
      {out}
    </>
  )
}

/**
 * Scrolls the bar until a control the keys put the focus on stands whole in
 * it. Only for the keys: a control pressed with the pointer stays where the
 * pointer found it, cut or not.
 */
export function bringIntoBar(bar: HTMLElement, control: HTMLElement): void {
  let byKeys = false
  try {
    byKeys = control.matches(':focus-visible')
  } catch {
    // A browser without the selector scrolls for no focus: the bar stays as it is.
  }
  if (!byKeys || typeof control.scrollIntoView !== 'function') return
  const edge = bar.getBoundingClientRect()
  const box = control.getBoundingClientRect()
  if (box.width === 0 || (box.left >= edge.left && box.right <= edge.right)) return
  control.scrollIntoView({ block: 'nearest', inline: 'nearest' })
}

/**
 * The kit's context with the master as its effects alone (`master-stages.ts`), its plate one of them:
 * the kit tells the master's chain by the engine's own master, so the chain is handed that one. The
 * rest of the context around it (its frames, its versions) goes on as it was.
 */
function MasterEffectsContext({ live, children }: { live: LiveEngine; children: ReactNode }) {
  const around = useContext(LiveMixContext)
  return (
    <LiveMixProvider engine={live.effectsEngine} arbiter={live.arbiter} frame={around?.frame} versions={around?.versions}>
      {children}
    </LiveMixProvider>
  )
}

export default function DeviceStrip({
  enabled,
  playable = enabled,
  live,
  settings,
  onChange,
  onNoteOn,
  onMidiNoteOn,
  onNoteOff,
  onMidiNoteOff,
  onMidiSustain,
  onMidiKeep,
  storage = null,
  play,
  chords,
  notes,
  surface,
  midiMap,
  push = null,
  nanokontrol = null,
  liveInput,
  record,
  instrumentId,
  instrumentLoadingId,
  instrumentError,
  madeInstrument = null,
  onInstrumentChange,
  presetPreview = null,
  effectPreview = null,
  sound,
  onSoundNeeded,
  randomize,
  channel: shownChannel,
  onChannelChange,
  chainAsked = 0,
  view: shownView,
  onViewChange,
  mix,
  samples,
  plugins = null,
  rows,
  open: barOpen = true,
  onOpenChange,
  foldsAway = false,
  mixShown,
  narrow = false,
  className = '',
  style,
  fillsFoot = true,
  children,
}: DeviceStripProps) {
  const [ownChannel, setOwnChannel] = useState<DeviceChannel>('instrument')
  const channel = shownChannel ?? ownChannel
  const setChannel = (next: DeviceChannel) => {
    setOwnChannel(next)
    onChannelChange?.(next)
  }
  // The Plug-ins tab is the strip's own: the page's channel stays the one a
  // chain from the browser loads onto.
  const [pluginsShown, setPluginsShown] = useState(false)
  /** The sheet of what plays the Keys is open, and how many MIDI inputs play, as its MIDI part reports. */
  const [inputsOpen, setInputsOpen] = useState(false)
  const [midiInputs, setMidiInputs] = useState(0)
  useEffect(() => setPluginsShown(false), [chainAsked])
  const shown = plugins && pluginsShown ? PLUGINS_TAB.id : channel
  const tabs = plugins ? [...DEVICE_CHANNELS, PLUGINS_TAB] : DEVICE_CHANNELS
  const show = (id: (typeof tabs)[number]['id']) => {
    setPluginsShown(id === PLUGINS_TAB.id)
    if (id !== PLUGINS_TAB.id) setChannel(id)
  }
  const [ownView, setOwnView] = useState<StripView>(DEFAULT_STRIP_VIEW)
  // An effect carried from the browser to the bar's edge scrolls the chain, so a place out of sight can be dropped on.
  const chainBar = useRef<HTMLDivElement>(null)
  useEdgeScroll(chainBar)
  // An effect that joins the chain, or is moved along it, is brought into the bar.
  useRevealAdded(chainBar, live?.document ?? null)
  // The chain the bar's sideways scroll belongs to: another one coming up starts from its left.
  const scrolledChain = useRef<string | null>(null)
  const view = shownView ?? ownView
  const setView = (next: StripView) => {
    setOwnView(next)
    onViewChange?.(next)
  }
  // Across the top the side takes a row from what is under it.
  const bodyRows = narrow ? rows - SWITCH_ROWS : rows
  // Upright plates are drawn no wider than lets the whole chain stand in the bar.
  useChainFit(chainBar, view === 'chain' && standsUpright(bodyRows))
  // No scroll bar is drawn in a chain: the wheel moves one wider than its bar, and its cut end fades.
  useChainReach(chainBar)
  const foldClass = `border-b border-l border-r-0 border-al-border ${narrow ? 'order-last' : ''}`
  // The rows left under the channel's name and its strip, for the sound's note.
  // Where the strip's fader stands the room under the strip is the fader's: the note has none.
  const sideUpright = !narrow && rows >= UPRIGHT_SIDE_ROWS && shown !== PLUGINS_TAB.id
  const spareRows = sideUpright ? 0 : rows - SWITCH_ROWS - (shown === PLUGINS_TAB.id ? 0 : SIDE_ROWS)
  // What the chain draws; nothing while the mix shows in its place.
  const open = view === 'chain' ? shown : null
  const keys = open === 'instrument'
  // What the chain belongs to, by the name its strip has in the mix.
  const shownLabel =
    shown === 'sound' && sound ? sound.name : (tabs.find((tab) => tab.id === shown)?.label ?? '')
  // The Keys strip of the mix is named after what the keys play.
  const registry = live?.engine.devices ?? null
  const pluginCount = plugins?.state.plugins.length ?? 0
  // What a voice of a note maker can be given: the instrument list as it stands.
  const noteInstruments = useMemo(() => instrumentChoices(registry ? registry.list() : undefined), [registry, pluginCount])
  const instrumentName = useMemo(
    () =>
      instrumentChoices(registry ? registry.list() : undefined).find(
        (choice) => choice.id === instrumentId,
      )?.name ??
      // A plug-in that is not here is not in the list; the registry still has its name, as the rack shows it.
      registry?.get(instrumentId)?.name ??
      'Instrument',
    // A scan changes what the registry offers.
    [registry, instrumentId, pluginCount],
  )

  // What each channel sends on: a tap on its strip's output, read by the
  // meters in the channel list and in the Out block. A sound's track comes a
  // moment after the sound is picked, so the strip follows the engine's renders.
  useRenderCount(live)
  const soundStrip = live && sound ? (live.channelStrip(sound.sampleId)?.strip ?? null) : null
  const levels: Record<DeviceChannel, MeterSource | null> = {
    instrument: useStripLevel(live?.synth.strip ?? null),
    sound: useStripLevel(soundStrip),
    input: useStripLevel(live?.input.strip ?? null),
    master: live?.engine.master ?? null,
  }
  // The Mic strip's switch was pressed for on, and what came of it is not known yet.
  const micAsked = useRef(false)
  // The input could not be opened from the mix: its chain says why (the microphone refused, none found)
  // and what to do about it, so the bar turns to it. Not where the person has gone elsewhere meanwhile:
  // to a chain, to the perform deck, or with the bar folded or put away.
  const showRefusal = useEffectEvent(() => {
    if (!(mixShown ?? (view === 'mix' && barOpen))) return
    show('input')
    setView('chain')
  })
  useEffect(() => {
    const { enabled: on, busy, waiting, error } = liveInput.input
    if (!micAsked.current || busy) return
    micAsked.current = false
    if (!on && !waiting && error) showRefusal()
  }, [liveInput.input])
  // What the mix draws its strips from; the chain draws one of them on its side.
  const mixView = {
    live,
    ...mix,
    instrument: instrumentName,
    mic: {
      on: liveInput.input.enabled,
      busy: liveInput.input.busy,
      waiting: liveInput.input.waiting === true,
      link: liveInput.input.kind === 'link',
      error: liveInput.input.error,
      onOnChange: (on: boolean) => {
        micAsked.current = on
        liveInput.onInputEnabledChange(on)
      },
      monitor: liveInput.input.monitor,
      level: liveInput.input.level,
      pan: liveInput.input.pan,
      onMonitorChange: liveInput.onMonitorChange,
      onLevelChange: liveInput.onLevelChange,
      onPanChange: liveInput.onPanChange,
    },
    master: {
      level: settings.masterGain,
      onLevelChange: (level: number) => onChange('masterGain', level),
    },
    meters: { keys: levels.instrument, mic: levels.input },
    onOpenChain: (id: DeviceChannel) => {
      show(id)
      setView('chain')
    },
  }
  // The four places at the bar's left edge: the one that shows is lit, and a press on another goes there.
  const place: BarPlace | null =
    view === 'mix' ? 'mix' : shown === 'sound' || shown === 'instrument' || shown === 'input' ? shown : null
  const sounds = mix.channels.length
  const places = (
    <BarPlaces
      here={place}
      notes={{
        mix: sounds === 0 ? 'No sounds yet' : sounds === 1 ? '1 sound' : `${sounds} sounds`,
        // With none in hand a press shows the sounds of the piece to pick from, so none is named here.
        sound: sound?.name ?? (mix.channels.length > 0 ? 'None picked' : 'None yet'),
        instrument: instrumentName,
        input: inputPlaceNote(liveInput.input.enabled, record?.running ?? []),
      }}
      atWork={(record?.running.length ?? 0) > 0}
      levels={{ sound: levels.sound, instrument: levels.instrument, input: levels.input }}
      sound={sound?.name}
      onShow={(next) => {
        if (next === 'mix') return setView('mix')
        show(next)
        setView('chain')
      }}
      across={narrow}
    />
  )
  // The channel whose chain shows, as the picker in the side's first row names it.
  const here = shown === 'sound' && sound ? soundKey(sound.sampleId) : shown
  const pick = (value: string) => {
    if (value.startsWith(SOUND_KEY)) {
      mix.onSelect(Number(value.slice(SOUND_KEY.length)))
      show('sound')
    } else show(value as (typeof tabs)[number]['id'])
  }
  // A place pressed, a tool showing a channel, another sound picked: that chain starts from its left, where its
  // sound starts. The same chain back from under the Mix stays where it was, and so does one an effect joins.
  useLayoutEffect(() => {
    if (view !== 'chain' || scrolledChain.current === here) return
    if (scrolledChain.current !== null && chainBar.current) chainBar.current.scrollLeft = 0
    scrolledChain.current = here
  }, [view, here])
  const tallInput = bodyRows >= TALL_INPUT_ROWS
  const squareRandomize = bodyRows >= SQUARE_RANDOMIZE_ROWS
  const out = (id: DeviceChannel) => {
    const { label } = DEVICE_CHANNELS.find((entry) => entry.id === id)!
    return (
      <OutBlock
        channel={id}
        name={label}
        level={levels[id]}
        sends={id === 'sound' ? 'this sound' : undefined}
        onShowMaster={id === 'master' ? undefined : () => show('master')}
      />
    )
  }

  return (
    <section
      className={`workstation-region lm-pane al-bottom border-t border-al-rule bg-al-panel ${className}`}
      style={style}
      data-testid="device-strip"
      data-fill-block-end={fillsFoot ? '' : undefined}
      // A sheet lies over the whole page, and the bar it is in comes to the front with it.
      data-sheet={inputsOpen ? '' : undefined}
      aria-label="Devices"
      {...infoProps(
        'Bottom bar',
        view === 'mix'
          ? 'In the Mix now, where the bar starts: every channel as a mixer strip. The four places at the left edge go to the chain of the sound in hand, of the Keys or of the Mic, and Chain at the foot of a strip goes into that channel\'s.'
          : `In the chain of ${shownLabel} now: one channel from left to right, from where its sound starts to where it goes, with its strip from the Mix at the left. Mix, the first of the four places at the left edge, goes back to every channel.`,
      )}
    >
      {children}
      {!barOpen && (
        <div className="al-bar flex h-5 items-stretch" data-testid="device-folded">
          <button
            type="button"
            onClick={() => onOpenChange?.(true)}
            title="Open the bottom bar"
            className="al-door min-w-0 flex-1 border-b-0"
            data-testid="bar-open"
            {...infoProps(
              'Bottom bar',
              view === 'mix'
                ? 'The bottom bar, folded to this row to leave the field the room. A press opens it on the Mix: every channel as a strip.'
                : `The bottom bar, folded to this row to leave the field the room. A press opens it on the chain of ${shownLabel}.`,
            )}
          >
            <span className="min-w-0 flex-1 truncate">{view === 'mix' ? 'Mix' : `${shownLabel} chain`}</span>
          </button>
          {onOpenChange && <BarFoldCell open={false} onOpenChange={onOpenChange} className="border-l border-r-0" />}
        </div>
      )}
      {/* The peak each channel has reached is kept whether the Mix shows or not. */}
      <PeakWatch sounds={mix.channels} keys={levels.instrument} mic={levels.input} master={levels.master} />
      {/* Folded, the body stays mounted under the row: the note sources and the chain go on playing. */}
      <div
        id="device-body"
        className={barOpen ? `flex h-full min-h-0 ${narrow ? 'flex-col' : ''}` : 'hidden'}
        hidden={!barOpen}
      >
        {!narrow && places}
        <div
          className={
            narrow
              ? 'al-bar al-bar-side flex h-5 shrink-0 items-stretch'
              : 'al-mix-side flex w-[120px] shrink-0 flex-col border-r border-al-border'
          }
          data-testid="strip-side"
        >
          {view === 'mix' ? (
            <>
              <div className={narrow ? 'contents' : 'flex h-5 shrink-0 items-stretch'}>
                {narrow ? (
                  places
                ) : (
                  <h2
                    className="al-here al-here--head min-w-0 flex-1"
                    data-testid="strip-view-title"
                    {...infoProps(
                      'Mix',
                      'Where the bottom bar starts: every channel as a mixer strip, side by side. Chain, at the foot of a strip, goes into the chain of that channel, and Mix, the first of the four places at the left edge, comes back here.',
                    )}
                  >
                    Mix
                  </h2>
                )}
                {onOpenChange && <BarFoldCell open onOpenChange={onOpenChange} away={foldsAway} className={foldClass} />}
              </div>
              {plugins && (
                <button
                  type="button"
                  title="Open the list of plug-ins the desktop app found"
                  onClick={() => {
                    show(PLUGINS_TAB.id)
                    setView('chain')
                  }}
                  className={narrow ? 'al-door flex-[0_0_100px] border-l' : 'al-door'}
                  data-testid="mix-open-plugins"
                  {...infoProps(
                    'Plug-ins',
                    'Opens the list of VST3 and Audio Unit plug-ins the desktop app found on this computer, with the scan and the buffer choice. The number is how many it found. Mix, at the left edge, comes back here.',
                  )}
                >
                  <span className="min-w-0 flex-1 truncate">{PLUGINS_TAB.label}</span>
                  <span className="al-strip__count">{pluginCount}</span>
                  <span aria-hidden="true" className="al-arrow" />
                </button>
              )}
              <MixSide live={live} channels={mix.channels} rows={rows - SWITCH_ROWS - (plugins ? 1 : 0)} across={narrow} />
            </>
          ) : (
            <>
              <div className={narrow ? 'contents' : 'flex h-5 shrink-0 items-stretch'}>
                {narrow && places}
                <label
                  className={narrow ? 'al-here flex-[1_1_0]' : 'al-here min-w-0 flex-1'}
                  // A long name is cut by the cell: the whole of it is here.
                  title={`${shownLabel}: the channel whose chain shows`}
                  {...infoProps(
                    HERE_INFO[shown].title,
                    // A sound is named whole first: the cell cuts a long name. The strip has no room on a phone: it is in the Mix.
                    (shown === 'sound' && sound ? `${sound.name}. ` : '') +
                      (narrow ? HERE_INFO[shown].text.replace(/ Under this row is its strip from the Mix\./, '') : HERE_INFO[shown].text),
                  )}
                >
                  {shown === 'sound' && sound?.colour ? (
                    <span
                      aria-hidden="true"
                      className="size-2 shrink-0 rounded-full border border-current"
                      style={{ background: `var(--lm-brush-${sound.colour})` }}
                    />
                  ) : null}
                  <select
                    aria-label="Channel whose chain shows"
                    value={here}
                    onChange={(event) => pick(event.target.value)}
                    data-testid="device-channel"
                  >
                    {mix.channels.map((entry) => (
                      <option key={entry.sampleId} value={soundKey(entry.sampleId)}>
                        {entry.name}
                      </option>
                    ))}
                    {sound && !mix.channels.some((entry) => entry.sampleId === sound.sampleId) && (
                      <option value={soundKey(sound.sampleId)}>{sound.name}</option>
                    )}
                    {!sound && <option value="sound">{STROKES_LABEL}</option>}
                    {tabs
                      .filter((tab) => tab.id !== 'sound')
                      .map((tab) => (
                        <option key={tab.id} value={tab.id}>
                          {tab.label}
                        </option>
                      ))}
                  </select>
                </label>
                {onOpenChange && <BarFoldCell open onOpenChange={onOpenChange} away={foldsAway} className={foldClass} />}
              </div>
              {!narrow && (
                <div className="flex min-h-0 flex-1 flex-col overflow-y-auto" data-testid="chain-side">
                  {shown !== PLUGINS_TAB.id && (
                    <MixView {...mixView} side={{ channel: shown, sampleId: sound?.sampleId ?? null, upright: sideUpright }} />
                  )}
                  {shown === 'sound' && sound && spareRows >= SOUND_NOTE_ROWS && (
                    // The chain starts at the strip's own edge: what it is the chain of is said here, in room nothing else had.
                    <p
                      className="al-side-note"
                      data-testid="device-sound"
                      {...infoProps(
                        sound.name,
                        'The painted sound whose chain this is: that of the selected stroke, else of the brush. Every stroke of it on the field runs through the effects to the right, after the stroke\'s own level.',
                      )}
                    >
                      Effects on every stroke of <b>{sound.name}</b>.
                    </p>
                  )}
                </div>
              )}
            </>
          )}
        </div>
        {view === 'mix' && (
          <MixView {...mixView} />
        )}
        {/* The chain stays mounted under the mix: its note sources go on playing. */}
        <div
          role="region"
          id="device-chain"
          aria-label={shown === PLUGINS_TAB.id ? PLUGINS_TAB.label : `${shownLabel} chain`}
          ref={chainBar}
          hidden={view !== 'chain'}
          className={`al-chain min-w-0 flex-1 overflow-x-auto ${view === 'chain' ? 'flex' : 'hidden'}`}
          // An upright plate is as tall as the view's rows: the stylesheet draws it that much larger.
          style={{ '--lm-rack-rows': knobRows(bodyRows), '--al-plate-zoom': plateZoom(bodyRows) } as CSSProperties}
          data-testid="device-chain"
          // The effects stand upright where the bar has the rows for them.
          data-upright={standsUpright(bodyRows) || undefined}
          data-channel={shown}
          // Tab can put the focus on a control the bar's edge cuts, and a browser does not scroll sideways
          // for one that is partly in view: the next key would turn a knob nobody sees.
          onFocus={(event) => bringIntoBar(event.currentTarget, event.target)}
          // Whose chain it is, the sound told from the next: what joins it is told from another chain coming up.
          data-chain={here}
          {...infoProps(
            shown === PLUGINS_TAB.id ? PLUGINS_TAB.label : `${shownLabel} chain`,
            shown === PLUGINS_TAB.id
              ? 'What the plug-in host of the desktop app found: the plug-ins the instrument list and every Add effect list offer.'
              : `The ${shownLabel} channel as a signal chain: it starts on the left, passes each block in turn and ends in Out. Notes run as far as the instrument, audio from there on.`,
          )}
        >
          <UprightPlates value={standsUpright(bodyRows)}>
          {/* On a remote: where instruments and effects are chosen. Nothing on a station that plays. */}
          <SwitchedOffLine what="chain" className="w-60 shrink-0" />
          {keys && (
            <>
              <DeviceFrame
                title="Play"
                info="Where the Keys channel starts: what is played on the computer's keys, MIDI or a Push comes in here, and with Voice ticked what you sing. Latch holds it, and the scale lock snaps it to the key and scale chosen here, which is also the key the chords are in. Set up inputs opens the sheet of what plays."
                className="w-[212px] shrink-0"
                data-testid="device-play"
              >
                <PlayToolsBar
                  {...play}
                  from={{
                    midi: midiInputs > 0,
                    push: push ? push.status.midi === 'on' : undefined,
                    nanokontrol: nanokontrol ? nanokontrol.status.midi === 'on' : undefined,
                    open: inputsOpen,
                    onSetUp: () => setInputsOpen(true),
                  }}
                />
              </DeviceFrame>
              <ChordsPanel enabled={playable} {...chords} />
              {notes && <NotesBlock {...notes} instruments={noteInstruments} />}
              <InstrumentRack
                live={live}
                instrumentId={instrumentId}
                loadingId={instrumentLoadingId}
                error={instrumentError}
                made={madeInstrument}
                onInstrumentChange={onInstrumentChange}
                // A scan changes what the registry offers; the list is read again.
                pluginCount={pluginCount}
                channelLabel={CHANNEL_LABELS.instrument}
                preview={presetPreview}
                effectPreview={effectPreview}
              />
              {out('instrument')}
            </>
          )}
          {/* Where no engine runs, as on a remote, a sound has no chain to show: what is left to chance about its strokes still stands here. */}
          {open === 'sound' && !live && sound && randomize && <RandomizeBlock {...randomize} square={squareRandomize} />}
          {open === 'sound' &&
            (live && sound ? (
              <SoundChain
                live={live}
                sound={sound}
                onSoundNeeded={onSoundNeeded}
                randomize={randomize}
                squareRandomize={squareRandomize}
                channelLabel={CHANNEL_LABELS.sound}
                preview={effectPreview}
                out={out('sound')}
              />
            ) : live ? (
              // No sound in hand: the sounds of the piece to pick from. A card opens a chain as Chain at the foot of a strip in the Mix does.
              <SoundPick
                live={live}
                channels={mix.channels}
                onOpen={(sampleId) => {
                  mix.onSelect(sampleId)
                  mixView.onOpenChain('sound')
                }}
                samples={samples}
              />
            ) : (
              <Hint
                infoTitle="No sound picked"
                info="The Strokes channel shows the chain of one painted sound at a time: that of the selected stroke, else of the brush. It appears once a sound is picked and the audio engine runs."
              >
                Pick a sound to give it its own effects.
              </Hint>
            ))}
          {open === 'input' && (
            <>
              {/* Standing tall the block is two columns, as wide as a phone; lying low it needs its three. Where the screen is narrower than the block (a phone at its larger size) the chain scrolls: pressed into less, its groups lay over each other. */}
              <div className="shrink-0 [&>*]:h-full" style={{ width: tallInput ? TALL_INPUT_PX : LOW_INPUT_PX }}>
                <LiveInputControls enabled={enabled} {...liveInput} />
              </div>
              {liveInput.second?.on && (
                // Beside the first: the two play in side by side and meet before the effects.
                <div className="w-[300px] max-w-full shrink-0 [&>*]:h-full">
                  <SecondInputControls enabled={enabled} second={liveInput.second} />
                </div>
              )}
              {record && (
                <RecordPanel
                  enabled={enabled}
                  instrument={instrumentName}
                  narrow={narrow}
                  tightUnder={tallInput ? RECORD_TIGHT_UNDER.tall : RECORD_TIGHT_UNDER.low}
                  record={record}
                />
              )}
              {live && (
                <EffectChain
                  strip={live.input}
                  live={live}
                  preview={effectPreview}
                  channel="input"
                  channelLabel={CHANNEL_LABELS.input}
                  panelProps={CHAIN_PANEL}
                  data-testid="input-chain"
                />
              )}
              {out('input')}
            </>
          )}
          {open === 'master' && (
            <>
              <InBlock sources={MASTER_SOURCES} onShow={show} />
              <div className="w-40 shrink-0 [&>*]:h-full">
                <MasterControls enabled={enabled} settings={settings} onChange={onChange} />
              </div>
              {live && (
                <MasterEffectsContext live={live}>
                  <EffectChain
                    strip={live.masterEffects}
                    live={live}
                    preview={effectPreview}
                    channel="master"
                    channelLabel={CHANNEL_LABELS.master}
                    panelProps={CHAIN_PANEL}
                    data-testid="master-chain"
                  />
                </MasterEffectsContext>
              )}
              {out('master')}
            </>
          )}
          {open === 'plugins' && plugins && <PluginsPanel {...plugins} />}
          </UprightPlates>
        </div>
      </div>
      {/*
        What plays the Keys, in a sheet of its own and no longer at the head of the chain. It stays
        mounted while it is closed and while another channel shows: the computer keys are bound by the
        keyboard and the MIDI port is held by its picker, and both go on playing the instrument.
      */}
      <KeptSheet
        open={inputsOpen}
        onClose={() => setInputsOpen(false)}
        title="What plays the Keys"
        foot="Opened from Set up inputs in the Play block. All of it goes on playing with this closed."
        className="al-inputs"
        data-testid="inputs-sheet"
        closeProps={{
          'data-testid': 'inputs-close',
          ...infoProps('Close', 'Closes the sheet. What is set up here goes on playing the Keys.'),
        }}
      >
        <div className="contents" data-testid="note-sources">
          <SheetPart
            name="Keyboard"
            state={play.computerKeys ? 'Computer keys on' : 'Computer keys off'}
            on={play.computerKeys}
            line={
              play.computerKeys
                ? 'Press a key with the pointer or a finger, or play the letter on it.'
                : 'Press a key with the pointer or a finger. The switch that lets the letters play is in the top bar.'
            }
            data-testid="device-keyboard"
            {...infoProps(
              'Keyboard',
              infoText(
                'A note source of the Keys channel: an octave of keys to press with the pointer or with fingers, several at once, or to play from the computer keyboard by the letter on each key. Two more keys move the row an octave down or up.',
                keysLine('Z / X'),
              ),
            )}
          >
            <div className="al-inputs__keys">
              <Keyboard
                enabled={playable}
                onNoteOn={onNoteOn}
                onNoteOff={onNoteOff}
                compact
                computerKeys={play.computerKeys}
                lock={play.scaleOn && !play.unlocked ? play.scale : null}
                latched={play.latched}
                shown={play.shown}
              />
            </div>
          </SheetPart>
          <SheetPart
            name="MIDI"
            state={midiInputs > 0 ? (midiInputs === 1 ? '1 connected' : `${midiInputs} connected`) : 'None connected'}
            on={midiInputs > 0}
            line="Every MIDI keyboard that is plugged in plays the instrument, and its sustain pedal holds notes. Map gives its knobs, faders and pads to controls of the page."
            data-testid="device-midi"
            {...infoProps(
              'MIDI',
              'A note source of the Keys channel: every MIDI keyboard that is plugged in plays the instrument, louder the harder a key is hit, and its sustain pedal holds notes. Under Map its knobs, faders, pads and pedals drive controls of the page: a sustain pedal given to Freeze holds the moment under the foot.',
            )}
          >
            <div className="al-inputs__list">
              <MidiControls
                enabled={playable}
                surface={surface}
                onNoteOn={onMidiNoteOn}
                onNoteOff={onMidiNoteOff}
                onSustain={onMidiSustain}
                onKeep={onMidiKeep}
                storage={storage}
                hidePort={
                  push?.status.midi === 'on' && nanokontrol?.status.midi === 'on'
                    ? isPushOrNanokontrolPort
                    : push?.status.midi === 'on'
                      ? isPushPort
                      : nanokontrol?.status.midi === 'on'
                        ? isNanokontrolPort
                        : undefined
                }
                onInputsChange={setMidiInputs}
              >
                {/* Map mode is worked on the page itself: the sheet gets out of its way. */}
                {midiMap && (
                  <MidiMapCell
                    {...midiMap}
                    onToggle={() => {
                      midiMap.onToggle()
                      setInputsOpen(false)
                    }}
                  />
                )}
              </MidiControls>
            </div>
          </SheetPart>
          {push && (
            <SheetPart
              name="Push"
              state={push.status.midi === 'on' ? 'Connected' : 'Not connected'}
              on={push.status.midi === 'on'}
              line="An Ableton Push 2 or 3 over USB. Its pads play the instrument or pick the chords, and its encoders and buttons work the page as its display shows."
              data-testid="device-push"
              {...infoProps(
                'Push',
                'A note source of the Keys channel and a control surface: an Ableton Push 2 or 3 over USB. Its pads play the instrument or pick the chords, and its encoders and buttons work the page as its display shows.',
              )}
            >
              <div className="al-inputs__list">
                <PushPanel enabled={enabled} connection={push.connection} status={push.status} />
              </div>
            </SheetPart>
          )}
          {nanokontrol && (
            <SheetPart
              name="nanoKONTROL Studio"
              state={nanokontrol.status.midi === 'on' ? 'Connected' : 'Not connected'}
              on={nanokontrol.status.midi === 'on'}
              line="A KORG nanoKONTROL Studio over USB or Bluetooth. Its faders, knobs, transport, and jog wheel control the mixer, performance, or devices; Scenes 2–5 forward to MIDI Map."
              data-testid="device-nanokontrol"
              {...infoProps(
                'nanoKONTROL Studio',
                'A control surface over USB or Bluetooth MIDI: eight faders, eight knobs, Mute/Solo/Rec/Select buttons, transport, and a jog wheel. Scene 1 runs Mixer, Perform, or Device mode; Scenes 2–5 forward to MIDI Map.',
              )}
            >
              <div className="al-inputs__list">
                <NanokontrolPanel enabled={enabled} connection={nanokontrol.connection} status={nanokontrol.status} />
              </div>
            </SheetPart>
          )}
          {play.voice && (
            <SheetPart
              name="Voice"
              state={play.voice.on ? 'Playing the Keys' : 'Off'}
              on={play.voice.on}
              line={`Hum, sing or whistle into the microphone and each note plays the instrument. ${VOICE_TAKES[play.voice.takes]}`}
              data-testid="device-voice"
              {...infoProps('Voice', voiceInfo(play.voice))}
            >
              <div className="al-inputs__row">
                <Tick
                  on={play.voice.on}
                  onChange={play.voice.onChange}
                  disabled={play.voice.disabled || play.voice.busy}
                  aria-busy={play.voice.busy || undefined}
                  data-testid="device-voice-on"
                  {...infoProps('Voice', voiceInfo(play.voice))}
                >
                  Play with my voice
                </Tick>
                {/* Sing's panel is under this sheet: the sheet gets out of its way. */}
                <PlainAction
                  onClick={() => {
                    play.voice?.onSetUp()
                    setInputsOpen(false)
                  }}
                  data-testid="device-voice-set-up"
                  {...infoProps(
                    'Set up Sing',
                    'Closes this sheet and shows Sing in the Record panel of the Mic: how sung notes are pulled to the key, their timing and loudness, what your vowel moves, and whether your voice is kept too.',
                  )}
                >
                  Set up Sing
                </PlainAction>
              </div>
            </SheetPart>
          )}
        </div>
      </KeptSheet>
    </section>
  )
}
