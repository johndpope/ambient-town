// What the live page hands the agent's tools: the state the person sees and
// the functions their controls call. A tool never reaches past this, so an
// agent's edit takes the path a click takes: it shows on screen, it is saved
// with the arrangement, and what is on the timeline can be undone.
//
// The page rebuilds the host on every render, so `state()` is what is on
// screen now. A tool that changes something waits for `settle()` before it
// reads the state back.

import type { PlayedAgain } from '@/audio/instrument-zones'
import type { PullMoment } from '@/pages/live/use-pull-instrument'
import type { LastNote, MadeOutcome, SampledKey } from '@/pages/live/use-sample-instrument'
import type { InstrumentFormat } from '@/audio/instrument-files'
import type { EditScope, SaveOutcome, Seen, SoundEditSec, SoundsOutcome } from '@/pages/live/use-instrument-editor'
import type { ExportOutcome, ImportOutcome } from '@/pages/live/use-instrument-files'
import type { WalkPart } from '@/audio/walk-catch'
import type { WalkKept, WalkOutcome, WalkPhase, WalkTakeOutcome } from '@/pages/live/use-walk'
import type {
  ControlSource,
  ControlSurface,
  ControlTarget,
  LoadedSample,
  Patch,
  PlanarAudio,
  SoundKind,
  PatchMaker,
} from '@kieranklaassen/live-mix'
import type { KeyTuning, KeyTuningId } from '@kieranklaassen/live-mix/dsp'

import type { ChordSetup } from '@/audio/chords'
import type { ChainPatch, FactoryRenderContext, PresetPatch } from '@/audio/factory'
import type { VaryAmounts } from '@/audio/factory-sounds'
import type { InputMode } from '@/audio/input-format'
import type { BufferChoice, OutputDevice } from '@/audio/audio-output'
import type { ContextLatency } from '@/audio/latency'
import type { RoundTripMeasurement } from '@/audio/latency-probe'
import type { LiveControlId, LiveControlValues } from '@/audio/live-controls'
import type { LinkAudioState } from '@/audio/link-sync'
import type { LiveEngine } from '@/audio/live-engine'
import type { MadeSound } from '@/audio/made-sounds'
import type { PerformanceReading } from '@/audio/performance'
import type { StartPlugin } from '@/audio/piece-start'
import type { FieldGrid } from '@/audio/tempo'
import type { NoteRouter, ScaleId, ScaleLock } from '@/audio/play-tools'
import type { PluginHost } from '@/audio/plugin-host'
import type { TheoryRole } from '@/audio/theory-direction'
import type { MutationKind, TheoryIntent } from '@/audio/theory-engine'
import type { AgentKeyStatus } from './desktop'
import type { Arrangement } from '@/pages/live/arrangement'
import type { SaveState } from '@/pages/live/arrangement-storage'
import type { ActiveSound, DeviceChannel } from '@/pages/live/device-strip'
import type { ExportNote, ExportSummary } from '@/pages/live/export-file'
import type { ExportSettings } from '@/pages/live/export-settings'
import type { Hand } from '@/pages/live/focus-hand'
import type { MoveOptions, PerformRig } from '@/pages/live/perform'
import type { RemotePaint } from '@/pages/live/remote-sounds'
import type { FocusBar } from '@/pages/live/perform-strip'
import type { LayerFadeDb } from '@/pages/live/layer-fade'
import type { TakeLatency } from '@/pages/live/live-input-settings'
import type { MadeLibrary } from '@/pages/live/made-library'
import type { MapKind, MapTarget } from '@/pages/live/map-targets'
import type { PaintTool } from '@/pages/live/paint-tools'
import type { StrokeRange } from '@/pages/live/stroke-range'
import type { PickPrefs } from '@/pages/live/pick-prefs'
import type { LoopOffers } from '@/pages/live/loop-offer'
import type { ProposalAnswerer, Proposals } from '@/pages/live/proposals'
import type { Sketches } from '@/pages/live/sketches'
import type { SampleRegion } from '@/pages/live/timeline-model'
import type { BrowserView } from '@/pages/live/sample-browser'
import type { SampleItem } from '@/pages/live/sample-library'
import type { PieceCopy, PieceShare, SavedSummary, SessionLink, SharedSummary } from '@/pages/live/saved-sessions'
import type { RecentFile } from '@/pages/live/session-files'
import type { AccountName } from '@/pages/live/use-account-name'
import type { Invitations } from '@/pages/live/use-invitations'
import type { NewerSave, OpenedSession, SessionFile } from '@/pages/live/use-saved-sessions'
import type { TagsById } from '@/pages/live/file-tags'
import type { LocalFolderView, LocalFoldersWay } from '@/pages/live/local-folders'
import type { WatchedFolderStatus } from '@/pages/live/watched-folder'
import type { AppPermission, AppPrivacyStatus } from '@/pages/live/app-privacy'
import type { AppUpdateStatus } from '@/pages/live/app-update'
import type { DisplaySize } from '@/pages/live/display-size'
import type { LibraryState } from '@/pages/live/account-library'
import type { KeptExports } from '@/pages/live/kept-exports/use-kept-exports'
import type { Publish } from '@/pages/live/publish/use-publish'
import type { Scheme } from '@/pages/live/scheme-switch'
import type { PlateLook } from '@kieranklaassen/live-mix/react'
import type { Soundcloud } from '@/pages/live/soundcloud/use-soundcloud'
import type { SampleFaults } from '@/pages/live/sample-faults'
import type { SampleInfo } from '@/pages/live/timeline'
import type { FollowState } from '@/pages/live/timeline-view'
import type { LinkCell, TransportState } from '@/pages/live/transport'
import type { AgentPane, StripView } from '@/pages/live/workstation-layout'
import type { AccountKeyStatus } from '@/pages/live/use-account-key'
import type { AudioStatus } from '@/pages/live/use-audio-start'
import type { NanokontrolControl } from '@/nanokontrol/connection'
import type { PushControl } from '@/push/connection'
import type { InputDevice } from '@/pages/live/use-live-input'
import type { KeepChannel, KeepOutcome, KeepSection, KeepSource, KeepState } from '@/pages/live/use-keep'
import type { StrokeMergeOutcome } from '@/pages/live/use-stroke-merge'
import type { RecordModeId } from '@/pages/live/record-modes'
import type { ModeSource } from '@/audio/live-engine'
import type { CleanJoin } from '@/audio/clean'
import type { MadeInstrumentState } from '@/pages/live/use-made-instrument'
import type { ShadowKind } from '@/audio/shadow'
import type { TapeKeeps } from '@/pages/live/use-reel'
import type { BehindSettings } from '@/pages/live/visual-behind'
import type { SyncReport } from '@/pages/live/visual-sync'
import type { SingChange, SingFeel, SingHeard, SingLearning, SingMode, SingPitch, VoiceTakes } from '@/pages/live/use-sing'
import type { VoiceMoveShown } from '@/pages/live/use-voice-map'
import type { VoiceRange, VoiceSource } from '@/audio/voice-map'
import type { VowelEnd } from '@/audio/vowel'
import type { RecordingState } from '@/pages/live/use-live-recording'
import type { ChooseResult, StationRole } from '@/station/roster'
import type { StationSnapshot } from '@/station/station'
import type { StationChoice } from '@/station/station-storage'

import type { BridgeState } from './bridge'

/** Where a sound in the browser comes from. */
export type SoundSource = 'factory' | 'made' | 'library' | 'local' | 'take'

/** One row of the browser's sample lists, whichever tab it is under. */
export interface SoundEntry extends SampleItem {
  source: SoundSource
  /** Known before the sound is decoded for a factory or made sound. */
  kind?: SoundKind
  durationSec?: number
  description?: string
  /** The pack a factory sound is from, by its id; left out for the bank's own. */
  pack?: string
}

/** Ableton Link as the page shows it: in the desktop app only, `absent` in a browser tab. */
export interface AgentLinkState extends LinkCell {
  /** The session's tempo. */
  sessionBpm: number
  /** Play and Stop are shared with peers that share theirs. */
  startStopSync: boolean
  /** The master as a Link Audio channel. */
  audio: LinkAudioState
  audioError: string | null
  /** The programs in the session that have a name: the ones that send a channel, each once. Link names no other. */
  named: readonly string[]
}

/** Link in a browser tab, where it cannot run. */
export const ABSENT_LINK: AgentLinkState = {
  status: 'absent',
  peers: 0,
  waiting: false,
  unfollowedBpm: null,
  offsetBeats: 0,
  sessionBpm: 120,
  startStopSync: false,
  audio: 'off',
  audioError: null,
  named: [],
}

/**
 * This page among the stations of the account, the open copies of the app
 * signed in to it, as the page last drew it. One of them plays and is the
 * main station; a station in control mode, a remote, is silent, shows the
 * main station's piece and sends what is pressed on it there.
 */
export interface AgentStationState {
  /** What this station is among them (`station/roster.ts`). */
  role: StationRole
  /** This station's name, as the stations list it ("iPhone"). */
  name: string
  /** The main station's name: the one a remote follows, and for a station that plays the one that has played longest, which may be itself. Null while none plays. */
  main: string | null
  /** Where what is done on this station is heard: here, on the main station, or nowhere while a remote's main station is gone. */
  heard: 'here' | 'main' | 'nowhere'
  /** How many stations are open, this one counted. */
  open: number
  /** Another station plays, and whether this one is to be its remote has not been answered: the offer stands. */
  offered: boolean
  /** The names of the stations in control mode on this one. */
  remotes: readonly string[]
}

export interface AgentPageState {
  /**
   * `started` once the engine exists. `status` adds what the header's dot
   * shows: `held` is an engine the browser keeps silent until the page is used.
   */
  audio: { started: boolean; status: AudioStatus; error: string | null }
  scheme: Scheme
  /** How the effects and the instruments are drawn: `studio`, boxes photographed from above, or `flat`. */
  plateLook: PlateLook
  /** The look they are really drawn in: `flat` where `studio` is picked and this browser cannot draw it (no WebGL). */
  plateLookDrawn: PlateLook
  /** Whether a click on a row of the browser plays it as well as picking it. */
  previewMode: boolean
  /** How loud the browser's previews are, in dB: the fader at the foot of its pane. */
  previewVolumeDb: number
  /** Whether the computer's letter keys play notes (true) or are shortcuts. */
  computerKeys: boolean
  /** `deviceRows` is the height of the bottom bar's view that shows; the chain and the mix share one, the perform deck keeps its own. */
  panes: { browserCols: number; deviceRows: number }
  /** What the bottom bar shows: one channel as a signal chain, or the mixer. */
  stripView: StripView
  /**
   * Whether the mixer is on screen: the bottom bar open on the mix, or in
   * focus mode brought up under the field. What the M key switches.
   */
  mixer: boolean
  /** Where the agent sits while it is open: docked at the right of the field, or floating over the page. */
  agentPane: AgentPane
  /** The docked agent pane's width in cells: what it has now, or what it comes back to. */
  agentCols: number
  /** Whether the agent shows at all; opening and closing it is the person's. */
  agentOpen: boolean
  /** Whether the info view shows in the bottom left corner: what the control under the pointer does. */
  infoView: boolean
  /** Whether the browser shows: a pane at the left of the field, or on a narrow screen a drawer over it. */
  browserShown: boolean
  /** Whether the bottom bar is open; folded, it is one row. */
  barOpen: boolean
  /** Whether Randomize, the first block of a painted sound's chain, is open; folded, it is a spine at the head of the chain. */
  randomizeOpen: boolean
  /**
   * Focus mode: the field alone, with the hand under it. And the whole
   * screen: whether the page has it, and whether it can here at all (not
   * inside another page's frame, nor in a phone's browser).
   */
  focus: {
    on: boolean
    fullScreen: boolean
    canFullScreen: boolean
    /** Which bar focus mode has under the field: the hand to draw with, or the perform bar. */
    bar: FocusBar
  }
  /**
   * How large the page is drawn, in percent, and whether that can be changed here: only on a touch screen, in a page
   * that is the whole tab or one the static build scales itself. `restarts`: a size above 100 starts the page again.
   */
  displaySize: { size: DisplaySize; applies: boolean; restarts?: boolean }
  shortcutsOpen: boolean
  browser: BrowserView
  transport: TransportState
  playheadSec: number
  /** How long the timeline has run since Stop, every pass of the loop counted in: what places each sound's lane. */
  elapsedSec: number
  /** Where the playhead was last put: where play-from-there starts and Stop returns to. */
  startSec: number
  /** The counted pass of the loop: 0 the first time through since Stop (the screen says "Pass 1"). */
  pass: number
  /** How fast the tape runs against its own speed: 1 unless a hand is pushing or pulling it. */
  tapeSpeed: number
  /** How far the timeline is zoomed in: 1 shows the whole loop. */
  zoom: number
  /** The field's grid, drawn and landed on while the piece is read by tempo: this browser's, like the zoom. */
  grid: FieldGrid
  /** Whether the click is on: a tick on every count of the bar while a piece read by tempo plays. This browser's own. */
  click: boolean
  /** Whether the timeline keeps the playhead in view; `held` is on but waiting after a scroll or an edit. */
  follow: FollowState
  /** Ableton Link: the header's Link cell, and what the settings show under it. */
  link: AgentLinkState
  saveState: SaveState
  /** Where the session is saved: the account and the sessions in it (empty in the static build and while signed out), and files on disk. */
  session: {
    /** There is an account to sign in to here: the Rails app, or the desktop app once its server has answered. */
    available: boolean
    /** The email signed in with, or null. */
    account: string | null
    /** The name other people are shown the account under, in place of its address; null for an account that has given none, and while nobody is signed in. */
    accountName: string | null
    /** Where the session on the field is saved, in the account, a file or both, and whether it has changed since; null for one never saved. */
    current: SessionLink | null
    /** Something on the field would be lost by opening another session or starting a new one. */
    unsaved: boolean
    /** The account's copy of the session on the field was saved from somewhere else since it was opened or saved here; null while they are in step. */
    newer: NewerSave | null
    /** Which of the sounds the session opened last carries could not be read here, and why; null when all could. */
    note: string | null
    /** The account's saved sessions as the page last read them, latest first. */
    saved: readonly SavedSummary[]
    /** The pieces other people share with the account as the page last read them, latest first; null where the server shares none, while signed out and until it has listed them. */
    shared: readonly SharedSummary[] | null
    /** The name of the person whose piece is on the field, where it is someone else's; null for one of the account's own and for one saved nowhere. */
    whose: string | null
    /** The piece on the field was someone else's and is no longer shared with the account: whose it was and what it was called. Null once it is saved, or another piece has the field. */
    ended: { by: string; name: string } | null
    /** A session can be saved to a file and opened from one; `keepsPaths` in the desktop app, where a session stays on its file. Null where it cannot. */
    files: { keepsPaths: boolean } | null
    /** The session files saved or opened lately in the desktop app, latest first. */
    recentFiles: readonly RecentFile[]
  }
  /** Set when the saved arrangement could not be played here and the engine started on an empty one. */
  unplayable: string | null
  tool: PaintTool
  /**
   * The pencil switch, and whether a pen has touched the screen this visit.
   * With both, a pen paints whatever tool is picked and a finger selects.
   */
  pencil: { on: boolean; penSeen: boolean }
  brush: SampleItem | null
  brushRows: number
  /** How far a new stroke of a factory sound is from the sound as listed, kind by kind in whole per cent; at 0 in all it is the sound itself (`pages/live/stroke-variants.ts`). */
  vary: VaryAmounts
  selectedId: string | null
  /**
   * Every selected stroke that is on the field, in the order picked: Shift and a click adds one
   * (`pages/live/stroke-selection.ts`). `selectedId` is the last of them, the one the toolbar shows.
   */
  selectedIds: readonly string[]
  /**
   * The part of strokes that is selected (`pages/live/stroke-range.ts`): from one second to another, on these
   * strokes, which are the selection. Null with no part selected, which is nearly always.
   */
  selectedPart: StrokeRange | null
  /** The marker picked in its lane, by id; picking a stroke lets go of it. */
  selectedMarkerId: string | null
  /**
   * What the page shows of the visuals (live-mix's `./visuals`; the piece's own are `arrangement.snapshot.visuals`):
   * the Visuals section of the timeline, the picture filling the window, the picture in a window of its own
   * (`pages/live/visual-screen.ts`), the visual that is picked, by id, the pedal on the picture that is picked, by
   * the id the piece knows its effect by (`pages/live/visual-pedals.ts`), and whether this browser can draw the
   * picture at all (it needs WebGL 2). `perform` is whether the picture follows the performance
   * (`pages/live/perform-picture.ts`): the Follow cell. `behind` is the picture behind the strokes
   * (`pages/live/visual-behind.ts`): the Behind cell, with how strong it is and Stay.
   */
  visuals: { section: boolean; full: boolean; screen: boolean; sync: boolean; perform: boolean; behind: BehindSettings; selectedId: string | null; pedal: string | null; drawn: boolean }
  /** Key Map or MIDI Map mode, while one is on, and the control picked in it (its target key). */
  map: { mode: MapKind | null; picked: string | null; waiting: boolean }
  /** The channel the device strip shows, and the sound its Sound channel edits. */
  deviceChannel: DeviceChannel
  activeSound: ActiveSound | null
  instrumentId: string
  instrumentLoadingId: string | null
  instrumentError: string | null
  /**
   * The made instrument the piece plays through the Zone Sampler
   * (`use-made-instrument.ts`): which one it names, why it does not play here
   * when it does not, how much of the sampler's memory it takes, and what was
   * left out to make it fit. The library's instruments are `made.snapshot.instruments`.
   */
  madeInstrument: MadeInstrumentState
  controls: LiveControlValues
  latch: boolean
  scaleOn: boolean
  scale: ScaleLock
  latched: readonly number[]
  chords: ChordSetup
  chordsPlaying: boolean
  /** Which of the four chords sounds; -1 when none does. */
  chordStep: number
  /** The chord the loop stays on; null while it runs. */
  chordHold: number | null
  /** The chord that edits with no place named go to. */
  chordTarget: number
  /** One chord moves on by itself each time the loop comes round, drawn from the piece's seed. */
  chordDrift: boolean
  input: {
    enabled: boolean
    busy: boolean
    error: string | null
    deviceLabel: string | null
    /** The device asked for; null takes whatever the browser offers first. */
    deviceId: string | null
    /** The inputs the browser lists; their names are blank until the microphone has been allowed. */
    devices: readonly InputDevice[]
    /** Which of the device's channels are used, and where they sit. */
    mode: InputMode
    /** How many channels the open device hands over; null while it is off. */
    channelCount: number | null
    /** Takes are recorded after the input's effects and level. */
    recordWet: boolean
    /** How many dB the earlier layers of a recording drop each time the loop lays down a new one. */
    layerFadeDb: LayerFadeDb
    /** How far a take is moved earlier to sit where it was played. */
    takeLatency: TakeLatency
    /** What is coming in: a device the browser opened, or a Link Audio channel another program sends. */
    kind: 'device' | 'link'
    /** A Link channel is switched on as the input and is not playing in: it attaches by itself when it can. */
    waiting: boolean
    /** What it is waiting for, in plain words. */
    notice: string | null
    /** How far behind its sender a Link channel plays, in seconds; null until its first audio has settled it. */
    linkDelaySec: number | null
    /**
     * Whether a Link Audio channel can be the input here: `absent` in a
     * browser tab, `unsupported` where the desktop app's plug-in host cannot
     * receive Link Audio (it is missing, or was built before it could).
     */
    linkInputs: 'absent' | 'unsupported' | 'available'
    /**
     * The input ids of the Link channels the top bar is saying have appeared,
     * the newest first: each has a note there with a press that makes it the
     * input, until it is taken, put away or gone.
     */
    linkOffers: readonly string[]
    /**
     * A second device playing in beside the first, on the same channel. It
     * is this machine's, kept in the browser: not part of the piece, and no
     * undo step.
     */
    second: {
      /** Switched on: it plays in whenever the input is on. */
      on: boolean
      /** The device asked for; null takes the first other one there is. */
      deviceId: string | null
      mode: InputMode
      /** Its own level, 0 to `SECOND_INPUT_GAIN_MAX`. */
      gain: number
      /** A voice over: past the Mic channel's effects and the master's, into the master's limiter alone. */
      voiceOver: boolean
      /** Its sound is coming in. */
      enabled: boolean
      busy: boolean
      /** Why it could not be opened. */
      error: string | null
      /** Why it is on and not playing, when nothing was refused. */
      notice: string | null
      deviceLabel: string | null
      /** The device the first input is on, as the browser names it: never the second's. */
      firstDeviceId: string | null
    }
  }
  /**
   * Where the sound goes out and the buffer its device is asked for. They are
   * this machine's, kept in the browser: not part of the piece, and no undo step.
   */
  output: {
    /** False where the browser plays to the system's output and nothing else. */
    supported: boolean
    /** The outputs the browser lists; their names are blank until the microphone has been allowed. */
    devices: readonly OutputDevice[]
    /** What the system's own output is called now, where the browser says. */
    systemLabel: string | null
    /** The device chosen; null for the system's own. */
    deviceId: string | null
    /** The device the sound goes to now; null for the system's own. */
    activeId: string | null
    activeLabel: string | null
    /** The chosen device is not there: the sound goes to the system's output until it is back. */
    missing: boolean
    buffer: BufferChoice
    /** The buffer audio was started with; another one waits for the app to start again. */
    runningBuffer: BufferChoice
    /** The rate of the device played to, while the app runs at another and is resampled. */
    resampledFromHz: number | null
    error: string | null
  }
  /** Recording the live input onto the field: where it stands, and what last went wrong. */
  recording: { state: RecordingState; error: string | null }
  /**
   * Keep: the channel its buffer listens to, whether a section is being kept,
   * how many seconds the Keep button would keep now, and the sections drawn
   * on the field (one entry per stroke each would lay).
   */
  keep: { state: KeepState; source: KeepSource; heldSec: number; sections: readonly KeepSection[] }
  /**
   * Sing, in the Record panel beside Input: whether it listens, to what
   * (`voice`: sung notes that play the instrument; `hits`: mouth percussion),
   * what a sung note is pulled to and how far, the step a note waits for and
   * a kept hit is moved to (steps in a beat, 0 for none) and how far, how
   * readily a turn of the voice is a new note, how much its loudness counts,
   * whether notes play at all, whether Keep takes the voice too, the two
   * vowels the voice is placed between and whether they are being learned,
   * the knobs the voice moves and the source that is being given one, the
   * step of the grid a hit snaps to as it comes, why it last did nothing,
   * and what it has heard lately. `snap` is the one switch the snap once was.
   * `plays` says the voice plays the Keys (it listens for a voice, with its
   * notes on: Voice, in the Play block of the Keys), and `takes` what Keep
   * and Record take while it does: the Keys alone, the first input without
   * the voice on a second device, or with the voice asked for too the
   * microphone as ever.
   */
  sing: {
    on: boolean
    busy: boolean
    plays: boolean
    takes: VoiceTakes
    mode: SingMode
    snap: boolean
    pitch: SingPitch
    pull: number
    grid: number
    hitGrid: number
    tight: number
    feel: SingFeel
    dynamics: number
    notes: boolean
    voice: boolean
    vowelFrom: VowelEnd
    vowelTo: VowelEnd
    learning: SingLearning
    moves: readonly VoiceMoveShown[]
    picking: VoiceSource | null
    gridSec: number
    note: string | null
    heard: SingHeard
  }
  /**
   * The Record panel beside Input: the way of recording that was gone into
   * last, whether its controls are shown now (else the list of the ways is),
   * and the ways that are at work now, shown or not.
   */
  record: { mode: RecordModeId; inside: boolean; running: readonly RecordModeId[] }
  /**
   * Freeze, in the Record panel: whether a moment is held now, whether a
   * press latches, how many seconds of the last moment are in hand for Keep,
   * and why it last did nothing.
   */
  freeze: { held: boolean; latch: boolean; heldSec: number; note: string | null }
  /**
   * Play this, in the Record panel: whether it is the way shown (its notes
   * are then on the field and on the keys), the kind and the shape by name,
   * its line of words, its notes with where each lies in seconds, its
   * length, the chord it was made on as a degree of the key, and where on
   * the loop its ghost notes begin.
   */
  prompt: {
    shown: boolean
    kind: 'chord' | 'pattern' | 'phrase'
    name: string
    words: string
    notes: readonly { note: number; atSec: number; durationSec: number }[]
    lengthSec: number
    degree: number
    atSec: number
  }
  /**
   * Answer, in the Record panel: whether it runs, which half of the round it
   * is in (null while off), the round from 1, where the call comes from, its
   * length in beats and in seconds, whether the answer leads, and why it
   * last did nothing.
   */
  answer: {
    on: boolean
    phase: 'call' | 'answer' | null
    round: number
    from: 'key' | 'stroke'
    beats: number
    lengthSec: number
    lead: boolean
    note: string | null
  }
  /**
   * Grains, in the Record panel: the sound that is open as the wave, what
   * Open would open now, whether grains sound, the settings, the pitch the
   * keys last set (a note number), the spot (0 to 1 through the sound; null
   * before one is pressed), how many seconds are in hand for Keep, and why
   * it last did nothing. With `scrub` the wave is dragged and heard under
   * the hand in place of grains, and `scrubSec` is the drag in hand.
   */
  grains: {
    sound: { soundId: number; name: string; durationSec: number } | null
    openable: { soundId: number; name: string } | null
    sounding: boolean
    hold: boolean
    size: number
    spray: number
    density: number
    pitch: number
    spot: number | null
    heldSec: number
    scrub: boolean
    scrubSec: number
    note: string | null
  }
  /**
   * Tape, in the Record panel: whether the reel records or plays, the reel
   * (its length at normal speed in seconds, and whether it was recorded
   * fast; null while empty), what it records from, the speed the hand asks
   * for (below 0 is backwards), Wobble, and Shadow inside it: whether it is
   * on, After in seconds and how it comes back. keeps is what its Keep
   * keeps; passSec and lineSec are how many seconds of the reel's pass and
   * of the line under the shadow are in hand for it.
   */
  tape: {
    recording: boolean
    playing: boolean
    reel: { durationSec: number; fast: boolean } | null
    from: ModeSource
    fast: boolean
    speed: number
    wobble: number
    shadow: boolean
    after: number
    kind: ShadowKind
    keeps: TapeKeeps
    passSec: number
    lineSec: number
    note: string | null
  }
  /**
   * Clean, the window a sound is opened in to have its sudden loud parts
   * cut: the sound that is open (null with the window shut), its parts in
   * order (found or made by hand, cut or left in), how the cuts are joined,
   * the crossfade in milliseconds, how long the copy would be, what is
   * being heard, and why it last did nothing.
   */
  clean: {
    sound: { soundId: number; name: string; durationSec: number } | null
    parts: readonly { id: number; fromSec: number; toSec: number; cut: boolean; found: boolean }[]
    join: CleanJoin
    fade: number
    afterSec: number
    hearing: 'before' | 'after' | null
    note: string | null
  }
  /**
   * The open window beside Keep: whether the live input is being listened
   * to, since when by the clock (milliseconds since 1970), how long it has
   * listened, how far a sound must stand out in decibels, the moments that
   * stood out (oldest first, each with when it happened), the one being
   * heard, and why it last did nothing.
   */
  openWindow: {
    listening: boolean
    sinceMs: number | null
    heardSec: number
    standOut: number
    moments: readonly { id: number; atMs: number; durationSec: number; byDb: number }[]
    hearing: number | null
    note: string | null
  }
  /**
   * Pull instrument: the sound that is open in its window (null when it is
   * shut), the notes and hits found in it in the order they sound (a hit has
   * no key), which are kept and the key each kept one lands on, the key hits
   * start from, the moment being heard, the name the instrument will have,
   * the sample memory what is kept takes, and why it last did nothing.
   */
  pull: {
    sound: { soundId: number; name: string; durationSec: number } | null
    moments: readonly PullMoment[]
    hitsFrom: number
    hearing: number | null
    name: string
    usedBytes: number
    budgetBytes: number
    note: string | null
  }
  /**
   * Instrument in the Record panel: whether the live input is being listened
   * to for notes, what a key played again does, the name the instrument will
   * have, the keys sampled so far with how far each reaches, the last note
   * caught, the key Next key asked for, the sample memory used and to be had,
   * the sounds without a pitch that were let go, and why it last did nothing.
   */
  sampling: {
    recording: boolean
    again: PlayedAgain
    name: string
    keys: readonly SampledKey[]
    last: LastNote | null
    asked: number | null
    usedBytes: number
    budgetBytes: number
    skipped: number
    note: string | null
  }
  /**
   * Walk: whether this station is a remote (Catch is a remote's), what its
   * catch is doing, the whole seconds recorded so far, the parts sent of how
   * many, Auto place, whether the person has opened the microphone here
   * themselves, the last catch the main station kept, and why it last did
   * nothing.
   */
  walk: {
    remote: boolean
    phase: WalkPhase
    seconds: number
    sent: { have: number; of: number } | null
    autoPlace: boolean
    allowed: boolean
    last: WalkKept | null
    note: string | null
  }
  /**
   * Instrument files: what the last opening or writing of one said, in plain
   * sentences a line each (null when there is nothing to say), and whether an
   * instrument that was read did not fit the memory and waits for Load less.
   */
  instrumentFiles: { note: string | null; waiting: boolean }
  /** Takes with strokes on the field, or that a made sound is made from: those cannot be deleted. */
  takesInUse: ReadonlySet<number>
  /** False when this browser keeps takes only until the page closes. */
  takesPersistent: boolean
  latency: ContextLatency | null
  measurement: RoundTripMeasurement | null
  measureError: string | null
  /** The sample sounding from the browser's Play, if one is. */
  playingSampleId: number | null
  /**
   * Where the play stands in that sample: how far into it, and how long it is, in seconds. Null with
   * none sounding, and where this station does not play it or it is the brush heard while painting.
   */
  auditionAt: { sec: number; lengthSec: number } | null
  /** The preset or chain sounding from its Play, if one is. */
  previewingId: string | null
  exporting: boolean
  exportNote: ExportNote | null
  /** The last export's files and what was measured of them; null before the first and after a failed one. */
  lastExport: ExportSummary | null
  /** How many passes of the loop an export renders, as the export panel's Length says. */
  exportPasses: number
  /**
   * With Realign on and sounds on lanes of their own: the fewest passes after
   * which they are all back at their starts, null when an export cannot hold
   * that many. Absent when every lane is the field's length.
   */
  exportMeetsAfterPasses?: number | null
  /** The files an export writes, as the panel's Format says. */
  exportFormat: ExportSettings['format']
  /** A file to play once, with its tail, one to play round and round, or one that fades out, as the panel's Shape says. */
  exportShape: ExportSettings['shape']
  /** How many seconds a fade-out's fade takes, as the panel's Fade says; kept while another shape is chosen. */
  exportFadeSec: number
  /** How an export comes in, as the panel's Fade in says: as the piece is, on one fade, or layer by layer. A loop has none. */
  exportFadeIn: ExportSettings['fadeIn']
  /** How many seconds coming in takes; kept while the fade in is off. */
  exportFadeInSec: number
  /** Every sound the browser lists, across its tabs. */
  sounds: readonly SoundEntry[]
  /** Whether the account's library can be added to: it can, nobody is signed in, or the page has no server to ask. */
  library: LibraryState
  /**
   * The folders under Local, as its tree has them: in the desktop app the one
   * for voice memos first, then the ones the person added. `way` is how one is
   * added here, and `kept` whether one added is listed again on the next visit.
   * `tags` are the colour tags the Mac keeps on their files, by sound: none
   * anywhere but in the desktop app on a Mac.
   */
  localFolders: { folders: readonly LocalFolderView[]; way: LocalFoldersWay; kept: boolean; tags?: TagsById }
  /** Folders of `.ambient` session files added under Pieces, with their listed files. */
  pieceFolders: {
    folders: readonly {
      id: string
      name: string
      path: string | null
      error: string | null
      more: number
      asks: boolean
      reading: boolean
      files: readonly { key: string; name: string; displayName: string; path: string | null; size: number; modified: number }[]
    }[]
    way: LocalFoldersWay
    kept: boolean
  }
  /**
   * The folder the desktop app watches, whose audio files are among the local
   * sounds by themselves: which it is, what it lists and what stands in the
   * way. `asking` until the app has answered; null anywhere but the desktop app.
   */
  watchedFolder: WatchedFolderStatus | 'asking' | null
  /**
   * How the desktop app's update stands: which copy this is, whether the site
   * has a newer build and where that is in being put in. `asking` until the
   * app has answered; null in a browser, and in an app that has no updater.
   */
  appUpdate: AppUpdateStatus | 'asking' | null
  /**
   * What the Mac allows the desktop app: the microphone, and the folders a
   * Mac keeps apps out of, which is Full Disk Access. `asking` until the app
   * has answered; null in a browser, and in the app anywhere but on a Mac.
   */
  appPermissions: AppPrivacyStatus | 'asking' | null
  /** Kind, tempo and length of the samples decoded so far. */
  sampleInfo: ReadonlyMap<number, SampleInfo>
  /** Why each sound that could not be read has no audio, as its row in the browser says. */
  sampleFaults: SampleFaults
  brushColours: ReadonlyMap<number, number>
  /** The last error the preset and chain lists showed. */
  patchError: string | null
  /**
   * The way in for an agent outside the app: whether the page is looking for
   * the local bridge, whether it found it, and who has come over it.
   * `desktop` is the desktop app, which runs the bridge itself.
   */
  outsideAgent: BridgeState & { on: boolean; desktop: boolean }
  /**
   * The API key the desktop app's agent window asks its model with: where the
   * app found it, never the key, and with it the model asked and the ones
   * there are to pick from. `looking` until the app has looked; null
   * anywhere but the desktop app, where the key is the server's or there is no chat.
   */
  agentKey: AgentKeyStatus | 'looking' | null
  /**
   * Whose API key the agent on the site asks its model with, for the person
   * signed in: their account's own, kept encrypted on the server, or the
   * server's. How the account's own ends, never the key. Null with nobody
   * signed in, where no server is behind the page, and where the server's
   * model takes no key of a person's own.
   */
  accountKey: AccountKeyStatus | null
  /**
   * Where the Mac app is downloaded: the address of the site's page for it,
   * as the site gave it. Null where the site has no app to download, in the
   * static build, and in the desktop app, which is that app already.
   */
  desktopApp: { url: string } | null
  /** This page among the account's stations. Null where it has no station: the static build, with nobody signed in, and until its line has been asked for. */
  station: AgentStationState | null
}

/**
 * The page's station as the tools reach it (`station/station.ts`): the
 * stations as they stand, the switch between control mode and playing here,
 * and on a remote what it has of its main station (`snapshot().remote`: the
 * calls it sends there, the status it is told, the follower of the piece).
 */
export interface AgentStation {
  /** The stations as this one has them now, read off the station itself and not off the last render: a tool that switches waits on it. */
  snapshot(): StationSnapshot
  /** Control mode or Play here, as the switch in the station cell does it: the browser keeps the answer. */
  choose(choice: StationChoice): ChooseResult
  /** Something was done on this station, as a press on its page says it: a browser remembered as a remote is then asked before its piece is put aside. */
  pressed(): void
  /** Whether a remote may paint with a sound: one the piece has or the main station can play (`pages/live/remote-sounds.ts`). */
  mayPaint(soundId: number): RemotePaint
}

/**
 * SoundCloud as the Export panel's Publish page has it: the account, the text
 * and the cover of the piece, the exported file that goes up, and its upload.
 * Disconnecting is left out, since only the person lets go of their account,
 * and so is what only the page's canvas and its own effects use.
 */
export type AgentSoundcloud = Omit<Soundcloud, 'disconnect' | 'refresh' | 'scene' | 'another' | 'coverJpeg'>

/**
 * Publishing on the site's public place as the Publish page's other side has
 * it: what the account has published there and may hold, where a publish is,
 * and a piece taken down. The press that publishes is left out: a published
 * piece is public under the account's name, so it is the person's alone, and
 * no tool can call what the host does not hand over.
 */
export type AgentPublish = Omit<Publish, 'publish'>

/**
 * The exports the account keeps, as the Export panel has them: whether an
 * export is sent there, where the files of the last one stand, and the list
 * to save from and delete from. What the page itself does when an export is
 * written, and when another piece takes the field, is left out.
 */
export type AgentKeptExports = Omit<KeptExports, 'exported' | 'forget'>

/** One throw of the hand: the strokes it laid, whether the throw before was taken back first, and which throw it was. */
export interface HandThrow {
  laid: readonly SampleRegion[]
  again: boolean
  throw: number
}

export interface AgentHost {
  /** True in the Rails app: there is a server behind the library and uploads. False in the static build. */
  readonly server: boolean
  /** True where the account's library can be asked: the Rails app, and the desktop app, which reaches the same account through its shell. */
  readonly libraryServer: boolean
  readonly arrangement: Arrangement
  readonly made: MadeLibrary
  /** Strokes an agent has proposed and nobody has answered: the ghosts on the field. */
  readonly proposals: Proposals
  /** The stroke the page offers to extend the loop for: a sound dropped on a loop it is longer than (`pages/live/loop-offer.ts`). */
  readonly loopOffers: LoopOffers
  /** Sounds drawn on the field before they exist: each waits for a sound to fill it. */
  readonly sketches: Sketches
  /** The hand: the five sounds focus mode draws with. Read after `settle()`, it knows the sounds as the page lists them. */
  readonly hand: Hand
  /**
   * The performance: scenes, the sounds that are in, three dials and cues,
   * played on top of the piece and never written to it. The set it plays is
   * the arrangement's (`arrangement.snapshot.perform`, `arrangement.setPerform`).
   */
  readonly perform: PerformRig
  /** Where MIDI control events land; its table is the MIDI map. */
  readonly surface: ControlSurface
  /** Where the computer's mapped keys land; its table is the key map. */
  readonly keySurface: ControlSurface
  /** Every key and MIDI note reaches the instrument through this, and so does the agent's. */
  readonly noteRouter: NoteRouter
  /** The desktop app's plug-in host; null in a browser tab. */
  readonly plugins: PluginHost | null
  /** The hosted reverbs a start can land on right now (`audio/start-plugins.ts`); none in a browser tab. */
  startPlugins(): readonly StartPlugin[]
  /** What the person starred and what they picked lately, for the pickers' Starred and Recent. */
  readonly picks: PickPrefs
  /** An Ableton Push 2 or 3: whether one is connected, and what its pads and display are set to. */
  push: PushControl
  /** A KORG nanoKONTROL Studio: whether one is connected, its active scene, mode, bank, and strip readings. */
  nanokontrol: NanokontrolControl
  /** The Publish page's SoundCloud state. It is the page's as last rendered, so a tool reads it again after `settle()`. */
  readonly soundcloud: AgentSoundcloud
  /** The Publish page's other side, the site's public place. It is the page's as last rendered, so a tool reads it again after `settle()`. */
  readonly publish: AgentPublish
  /** The exports the account keeps. It is the page's as last rendered, so a tool reads it again after `settle()`. */
  readonly keptExports: AgentKeptExports
  /** The page's station among the account's; null where it has none (`AgentPageState.station`). */
  readonly station: AgentStation | null
  /** Gives the account a name, as Your name in Settings does: resolves null once the server has kept it, or with why it did not. Null where there is no account to name. */
  readonly accountName: Pick<AccountName, 'save'> | null
  /**
   * The site's invitations, as its owner has them under Invitations in
   * Settings; null for every other account. The address of one that was made
   * ends in the token that opens it and is the page's to show: it is not here.
   */
  readonly invitations:
    | (Pick<Invitations, 'look' | 'make' | 'cancel' | 'note'> & {
        /**
         * For whom a note with an invitation's address is on the screen: the
         * email address that invitation was made for, which is not the
         * invitation's own address and opens nothing. Null while no note is
         * up. The screen holds one such note, and the next invitation made
         * takes its place. It is never put in an answer except as a hint.
         */
        readonly shownFor: string | null
      })
    | null
  /** Null until audio has started. */
  engine(): LiveEngine | null
  state(): AgentPageState
  /** Resolves once the page shows what was just changed. On a remote it also waits, for up to three seconds, until the main station has answered the edits made here. */
  settle(): Promise<void>
  /** How to render a preview or a made sound here: at the engine's rate once there is one. */
  renderContext(): FactoryRenderContext
  /**
   * A made sound rendered off the page's own thread and kept between visits
   * (the page's render workers, docs/preloading.md). Null where that cannot
   * be had (audio has not started), and absent on a host with no workers:
   * the caller then renders it itself with `renderContext`.
   */
  renderMade?(recipe: MadeSound, source?: PlanarAudio): Promise<PlanarAudio> | null
  /**
   * Twelve seconds of a patch as it leaves the patch, to be measured
   * (patch-meter.ts), rendered off the page's own thread and kept like a made
   * sound. `feed` is the sound a sample instrument plays, or the one a chain
   * is fed in place of the dry electric piano. Null and absent as for
   * `renderMade`.
   */
  renderTrial?(patch: Patch, feed?: { soundId: number; audio: PlanarAudio }): Promise<PlanarAudio> | null
  /** What the header's CPU and memory meter reads, as it is now. */
  performance(): PerformanceReading

  // Session ---------------------------------------------------------------------
  /** Audio starts with the page; this tries again after a start that failed. */
  startAudio(): Promise<void>
  setScheme(scheme: Scheme): void
  /** Picks how the effects and the instruments are drawn; kept in the browser, like the scheme. */
  setPlateLook(look: PlateLook): void
  setPreviewMode(on: boolean): void
  /** Moves the browser's preview volume, in dB; it is kept across visits, and not saved with a piece. */
  setPreviewVolume(db: number): void
  setComputerKeys(on: boolean): void
  setPencil(on: boolean): void
  setPanes(panes: { browserCols?: number; deviceRows?: number; agentCols?: number }): void
  setStripView(view: StripView): void
  /**
   * The mixer along the bottom, as the M key and the status bar's Mix cell
   * have it: shown, the bar opens on the mix (in focus mode it comes up
   * under the field); put away, the bar is as it was before the mixer was
   * asked for (its chain, the perform deck, or folded), a mixer that was
   * there all along is folded away, and focus mode is the field alone again.
   */
  showMixer(shown: boolean): void
  setAgentPane(pane: AgentPane): void
  setInfoView(shown: boolean): void
  setBrowserShown(shown: boolean): void
  setBarOpen(open: boolean): void
  /** Opens Randomize at the head of a painted sound's chain, or folds it to its spine: what its fold cell and its spine do. */
  setRandomizeOpen(open: boolean): void
  /**
   * Focus mode on or off: what the Focus cell (status bar, or the tool row on a small screen) and Leave
   * do. Leaving a mode the key entered gives the window back too, and the
   * promise waits for that.
   */
  setFocus(on: boolean): void | Promise<void>
  /** Which bar focus mode has under the field: Draw and Perform on the bar's top edge. Kept for when the mode is next on. */
  setFocusBar(bar: FocusBar): void
  /**
   * Asks for the whole screen, or gives it back. False where the browser
   * refuses: it gives the screen only on a press of the person's own.
   */
  setFullScreen(on: boolean): Promise<boolean>
  setDisplaySize(size: DisplaySize): void
  setShortcutsOpen(open: boolean): void
  /** Looks for the local bridge an outside agent comes in over, or stops looking. */
  setOutsideAgent(on: boolean): void
  /**
   * Has the desktop app look for the agent window's API key on this computer again, first switching that
   * looking on or off when `automatic` is given. Resolves once it has looked; nothing happens outside the desktop app.
   */
  lookForAgentKey(automatic?: boolean): Promise<void>
  /** Picks the model the desktop app's agent asks, by its id. Resolves once the app has kept it; nothing happens outside the desktop app. */
  setAgentModel(id: string): Promise<void>
  showBrowser(view: Partial<BrowserView>): void
  saveNow(): void
  /** An empty session in place of the one on the field: what New does once the person has said yes. Throws when it cannot right now. */
  newSession(): void
  /** Reads the account's saved sessions again, and with them the pieces that are shared with it (`session.shared`); answers its own. Rejects when nobody is signed in or there is no server. */
  listSessions(): Promise<readonly SavedSummary[]>
  /** Saves the session to the account: over the one on the field, or as a new one (no name yet, or `copy`). */
  saveSession(name?: string, copy?: boolean): Promise<SavedSummary>
  /** Puts a saved session on the field in place of what is there: one of the account's own, or one that is shared with it. */
  openSession(id: number): Promise<OpenedSession>
  deleteSession(id: number): Promise<void>
  /**
   * Writes the session to its file, or to one the person picks (`as`, or no
   * file yet); null when they cancel. A session that is in the account too
   * goes there with it, and `account` puts one there that is not yet.
   */
  saveSessionFile(as: boolean, account?: boolean): Promise<SessionFile | null>
  /** Looks at the account's copy of the session on the field: gives it a save it lacks, or says a newer one is there (`session.newer`). */
  syncSession(): Promise<'pulled' | 'pushed' | 'newer' | null>
  /** Answers `session.newer`: `theirs` opens the account's copy in place of this one, `mine` saves this one over it. */
  settleNewerSave(keep: 'theirs' | 'mine'): Promise<void>
  /** Who a session of the account's own is shared with, the first share first. */
  sessionShares(id: number): Promise<PieceShare[]>
  /** Shares a session of the account's own with an address. Answers with what the server says of it, which is the same whoever has the address. */
  shareSession(id: number, email: string): Promise<string>
  /** Ends one share of a session of the account's own. */
  endShare(id: number, share: number): Promise<void>
  /** Takes a piece that is shared with the account off its list, which ends that share. Where it is the one on the field, the field stays as it is. */
  leaveSharedSession(id: number): Promise<void>
  /** Copies a piece that is shared with the account as a session of its own, as it was last saved. The field stays as it is. */
  copySharedSession(id: number): Promise<PieceCopy>
  /** Opens a session from the file at `path` (one saved or opened here before) or from one the person picks; null when they cancel. */
  openSessionFile(path?: string): Promise<SessionFile | null>
  /** Removes an added `.ambient` piece folder from Pieces without touching disk files. */
  removePieceFolder(id: string): Promise<void>
  /** Refreshes all added `.ambient` piece folders, or the one matching `id`. */
  lookAtPieceFolders(id?: string): Promise<void>
  /** Opens a listed `.ambient` piece file by its key from `pieceFolders`. */
  openPieceFile(key: string): Promise<SessionFile | null>

  // Transport ---------------------------------------------------------------------
  setTransport(next: TransportState): void
  /** Puts the playhead at a time and keeps it there: what a click in the ruler does. */
  seek(sec: number): void
  /** Plays from where the playhead was last put, wherever it has run to since: what Space does. */
  playFromStart(): void
  /** Goes to a counted pass (0 is the first), where the playhead is: the pass − and + of the transport. */
  setPass(pass: number): void
  /**
   * Holds the tape at a speed, as a hand kept on Play and dragged does: it
   * glides there and stays until told 1. False when the tape has to stay at
   * its own speed for now (a take is being recorded).
   */
  holdTape(speed: number): boolean
  setZoom(zoom: number): void
  /** The field's grid: its step, triplets and the snap. No undo step, as the zoom is none. */
  setGrid(grid: FieldGrid): void
  /** The click on or off. No undo step. */
  setClick(on: boolean): void
  setFollow(follow: boolean): void
  /**
   * The field's tempo: strokes keep their beats. An undo step of its own. A
   * control under a hand gives `runMs`, how far apart two tempos of its one
   * run may be (an encoder's clicks, a tempo's taps): the run is one step.
   * Returns the tempo it now has.
   */
  setTempo(bpm: number, runMs?: number): number
  /**
   * Resolves once the tempo the piece has now has been followed by the sounds
   * that keep time (drum loops, pulses, bass lines, fills, rises): each one in use has been rendered at
   * it and is under its strokes. At once where nothing had to follow.
   */
  tempoFollowed(): Promise<void>
  /** Ableton Link: joins or leaves the session, and its two switches. Nothing in a browser tab. */
  setLink(change: { enabled?: boolean; startStopSync?: boolean; audio?: boolean }): Promise<void>

  // Sounds ------------------------------------------------------------------------
  /** Decodes (or renders) a sound and keeps it; null before audio has started. */
  loadSample(sampleId: number, url: string): Promise<LoadedSample | null>
  /**
   * The passes of these strokes' ways (pages/live/stroke-ways.ts) are being made, until what it returns is called:
   * the page keeps their audio meanwhile, and then lets go of every pass no stroke names. Left out where no audio is kept.
   */
  makingPasses?(strokes: readonly (Pick<SampleRegion, 'sampleId' | 'variant' | 'chords' | 'way'> & { url?: string })[]): () => void
  /** Takes audio rendered here as a sound's audio; `replacing` swaps what its strokes play. Null before audio has started. */
  adoptSample(sampleId: number, audio: PlanarAudio, replacing: boolean): Promise<LoadedSample | null>
  /** Takes a made sound out of the Made tab and drops its audio. */
  removeMadeSound(sampleId: number): void
  /** Plays a sound once as its row in the browser does, from `fromSec` into it: its start when left out. */
  playSample(sample: SampleItem, fromSec?: number): Promise<void>
  stopSample(): void
  /** Takes every folder the person added off the Local list. Nothing in them is touched; the voice memos folder stays. */
  clearLocalSamples(): Promise<void>
  /** Takes one added folder off the Local list, by its id. Nothing in it is touched. */
  removeLocalFolder(id: string): Promise<void>
  /** Reads the added folders again now, or the one of an id. In the desktop app they are watched, so this is seldom needed there. */
  lookAtLocalFolders(id?: string): Promise<void>
  /** Has the desktop app read the folder it watches again. Resolves once it has; nothing happens outside the desktop app. */
  lookAtWatchedFolder(): Promise<void>
  /** Has the desktop app stop watching its folder. Nothing in the folder is touched; nothing happens outside the desktop app. */
  stopWatchingFolder(): Promise<void>
  /**
   * Has the desktop app ask the site now whether it has a newer build. Resolves once the site has answered; nothing
   * happens where there is no updater. Restarting with a newer build is not here: that press is the person's alone.
   */
  checkForAppUpdate(): Promise<void>
  /** Whether the desktop app looks for a newer build by itself. Nothing happens where there is no updater. */
  setAppUpdateAutomatic(on: boolean): Promise<void>
  /** Has the Mac app read again what the Mac allows it. Resolves once the app has answered; nothing happens anywhere else. */
  lookAtAppPermissions(): Promise<void>
  /**
   * Does what the press in Settings does for one of them: the Mac asks the person for a microphone it has not asked for
   * yet, in its own dialog, and System Settings opens where anything else is switched on. Resolves once the app has
   * answered. Reopening the app is not here: that press is the person's alone.
   */
  askAppPermission(permission: AppPermission): Promise<void>
  /** Sends audio to the account's library; rejects with the server's sentence when it is refused (nobody is signed in), and where there is no server. */
  uploadSample(name: string, wav: ArrayBuffer): Promise<void>
  deleteLibrarySample(sampleId: number): Promise<void>

  // Painting ----------------------------------------------------------------------
  pickBrush(sample: SampleItem): void
  setBrushRows(rows: number): void
  /** Sets how far a new stroke varies from its sound, 0 to 100 for each kind given, the others as they are; kept in the browser, not in the piece. */
  setVary(amounts: Partial<VaryAmounts>): void
  setTool(tool: PaintTool): void
  /** Selects a stroke by itself, or with null nothing. With `add` it joins what is selected, as Shift and a click does, and is the one picked last. */
  select(strokeId: string | null, add?: boolean): void
  /**
   * Selects the part of these strokes between two seconds, as a drag from the open field across them does: the
   * strokes are then the selection. Over whole strokes only it is those strokes that are selected, and no part.
   * What was asked for, as the field has it, or null when none of the strokes lies there.
   */
  selectPart(fromSec: number, toSec: number, strokeIds: readonly string[]): StrokeRange | null
  /**
   * Merge: the strokes with these ids become one stroke of one new take, rendered to audio
   * (`pages/live/stroke-merge.ts`), which is then the one selected. One undo step.
   */
  mergeStrokes(strokeIds: readonly string[]): Promise<StrokeMergeOutcome>
  /** Picks a marker in its lane, or none. */
  selectMarker(markerId: string | null): void
  /** Picks a visual, by its id, or none: the Visuals tab of the browser then shows its knobs. */
  selectVisual(visualId: string | null): void
  /** Picks a pedal on the picture, by the id the piece knows its effect by, or none: the Pedals part of the Visuals tab then shows its knobs. */
  selectPedal(device: string | null): void
  /**
   * Shows or puts away what the page shows of the visuals: the Visuals section of the timeline, the picture
   * filling the window, the Sync view that measures the picture against the sound, whether the picture
   * follows the performance, and the picture behind the strokes. What is left out stays as it is. None is part of the piece, and none is an undo step.
   */
  showVisuals(show: { section?: boolean; full?: boolean; sync?: boolean; perform?: boolean; behind?: Partial<BehindSettings> }): void
  /** How far the picture is behind the sound, as the Sync view measures it now (`pages/live/visual-sync.ts`). */
  visualSync(): SyncReport
  /**
   * Opens the picture in a window of its own, or brings the one that is open forward (true); closes the one this
   * page opened (false). Answers false where the browser did not let a window open: it does that only on a press
   * of the person's own, which the Screen cell is.
   */
  showVisualScreen(shown: boolean): boolean
  /** Gives a sound its track in the arrangement, so strokes and effects have somewhere to go. */
  ensureSound(sampleId: number, name: string, url: string): void
  /** Makes proposed strokes strokes, in one undo step: what painting over the ghosts does. */
  keepProposals(ids: readonly string[], by: ProposalAnswerer): void
  /** Takes proposed strokes off the field: what the eraser on the ghosts does. */
  dropProposals(ids: readonly string[], by: ProposalAnswerer): void
  /** Fills a sketch: it goes, and this stroke stands where it was drawn, selected. One undo step. */
  fillSketch(sketchId: string, stroke: SampleRegion): void
  /** Takes sketches off the field; one whose sound is being made stops being made. */
  dropSketches(ids: readonly string[]): void
  /**
   * Goes to a scene of the set as a press on its pad does: on the next line,
   * and a piece that stands still starts playing. False for a scene the set
   * does not have.
   */
  goToScene(sceneId: string, options?: MoveOptions): boolean
  /**
   * Plays a cue of the set as a press on its pad does, reading its sound
   * first where that is still to be done. Answers the time on the audio clock
   * it starts, or null when it could not: the sound is off, the set has no
   * such cue, or its sound cannot be read.
   */
  playCue(cueId: string): Promise<number | null>
  /** Plays any sound the page lists once, on the cue grid: what a press on a sound of the hand does on the perform bar of focus mode. */
  fireSound(soundId: number): Promise<number | null>
  /** Deal: every slot of the hand that is not held gets the next sound of its kind. */
  dealHand(): void
  /**
   * Scatter: the hand thrown onto the field, in one undo step, and the loop
   * starts if it was stopped. `again` first takes back the throw before it,
   * where that is still the last thing done; `throw` names the throw, for the
   * same one again. Answers with the strokes it laid.
   */
  scatterHand(options?: { throw?: number; again?: boolean }): HandThrow & {
    /**
     * On a remote, where the throw before is the main station's to take back:
     * the throw that follows once it has, or null when that station has done
     * something since and the throw before stays. Nothing is laid until then.
     */
    later?: Promise<HandThrow | null>
  }

  // Devices -----------------------------------------------------------------------
  showChannel(channel: DeviceChannel): void
  // These three are the agent's own edits of the arrangement: the page makes them in the agent's name.
  changeInstrument(deviceId: string): Promise<void>
  /** Puts a made instrument of the library under the keys, in the agent's name. Answers why it could not, or null. */
  loadMadeInstrument(id: string): Promise<string | null>
  /** Deletes a made instrument from the library; its take stays. Answers why it cannot go, or null. */
  deleteMadeInstrument(id: string): string | null
  /** Plays a made instrument's sampled keys beside the piece without loading it: the play cell on its row. Answers why it could not be heard, or null. */
  previewMadeInstrument(id: string): Promise<string | null>
  /**
   * A made instrument's sounds as they are edited now, with the rate of the recording that holds them: as
   * the open piece plays them where it plays the instrument, else as the library has them. `where` asks for
   * one of the two.
   */
  instrumentSounds(id: string, where?: EditScope): Promise<SoundsOutcome>
  /**
   * Edit sounds: where a sound of a made instrument starts and stops, its fades and its level, in seconds
   * from the start of the sound as it was made. `sound` null is every sound; `change` null puts back as made.
   * The edit stays in the open piece where it plays the instrument (in the agent's name, one undo step), and
   * goes to the library's instrument otherwise; `where` asks for one of the two.
   */
  editInstrumentSounds(id: string, sound: string | null, change: SoundEditSec | null, where?: EditScope): Promise<SoundsOutcome>
  /** Plays one sound of a made instrument as it is edited now, beside the piece. Answers why it could not be heard, or null. */
  hearInstrumentSound(id: string, sound: string, where?: EditScope): Promise<string | null>
  /**
   * Saves the open piece's own edits of an instrument's sounds: to the instrument in the library, or as a
   * new instrument of the library under `name`, which the piece then plays.
   */
  saveInstrumentSounds(id: string, to: 'instrument' | 'new', name?: string): SaveOutcome
  /** Lets go of the open piece's own edits of an instrument's sounds: it plays it as the library has it again. */
  revertInstrumentSounds(id: string): Seen
  loadPreset(preset: PresetPatch): Promise<void>
  /** False when the load did not start: the page loads one chain at a time, and another is still loading. */
  loadChain(chain: ChainPatch, channel: DeviceChannel, sound: ActiveSound | null): Promise<boolean>
  previewPreset(preset: PresetPatch): void
  previewChain(chain: ChainPatch): void
  stopPreview(): void
  setControl(id: LiveControlId, value: number): void

  // Key Map and MIDI Map ----------------------------------------------------------
  /** Into Key Map or MIDI Map mode, or out of it (null). */
  setMapMode(mode: MapKind | null): void
  /** Picks a control in the mode that is on: the next key or controller move is given to it. */
  pickMapTarget(target: MapTarget | null): void
  /** Everything that can be mapped now: what is on the page, and the markers. */
  mapTargets(): readonly MapTarget[]
  /** What a mapped control is called in the list. */
  mapLabel(target: ControlTarget): string
  /** Gives a key or a controller message to a control outright. */
  mapControl(kind: MapKind, source: ControlSource, target: MapTarget): void
  unmapControl(kind: MapKind, target: ControlTarget): void
  clearMap(kind: MapKind): void

  // Playing -----------------------------------------------------------------------
  setLatch(on: boolean): void
  setScaleOn(on: boolean): void
  /** The key of the scale bar and of the chords: an undo step. */
  setScale(scale: ScaleLock): void
  /**
   * The tuning the keys play in (`arrangement.snapshot.tuning`), as the
   * picker beside the key sets it: an undo step. Slendro, Pelog, Rast and
   * Bayati set the key's scale in the same step; a key given beside it is
   * set in that step instead.
   */
  setTuning(tuning: KeyTuningId, key?: ScaleLock): void
  /** The note maker in front of the Keys' instrument, or none (`arrangement.snapshot.maker`), as the Notes block sets it: an undo step. */
  setNoteMaker(maker: PatchMaker | null, label: string): void
  /**
   * What a key is tuned against now, as the note router has it: the piece's
   * tuning on its root, against the root of the chord the loop plays; Equal
   * while a kit is under the keys. What listening to the keys judges pitch by.
   */
  keyTuning(): KeyTuning
  /**
   * What the rest of what sounds is judged by. With no sound, the piece's
   * tuning on its root against the chord the loop plays, whatever is under
   * the keys. For one sound, the tuning its audio was rendered in: a factory
   * sound under By ear against its own chord, a generated one against the
   * chord it was generated on, one never rendered (an upload, a take, a
   * factory sound still in Equal) as it is.
   */
  soundTuning(sampleId?: number): KeyTuning
  /**
   * The chord loop, as an undo step named `label`. `state().chords` is the
   * loop as it sounds: with Drift on, where it has drifted to. An edit is
   * made to that, and the drift goes on from it.
   */
  setChords(setup: ChordSetup, label: string): void
  setChordsPlaying(playing: boolean): void
  /** A click on one of the four: edits go to it, and a held loop moves to it. */
  pickChord(slot: number): void
  /** Keeps the loop on the chord edits go to, or lets it run again. */
  setChordHold(hold: boolean): void
  setChordDrift(drift: boolean): void

  // Input and output ----------------------------------------------------------------
  enableLiveInput(): Promise<void>
  disableLiveInput(): void
  measureLatency(): Promise<void>
  /** Opens this device instead (null: the browser's first); the choice is kept for the next visit. */
  setInputDevice(deviceId: string | null): void
  setInputMode(mode: InputMode): void
  /** A second device beside the first: on or off, which (null: the first other one there is), its channels, its own level, and whether it is a voice over past the effects. Kept for the next visit. */
  setSecondInput(change: {
    on?: boolean
    deviceId?: string | null
    mode?: InputMode
    gain?: number
    voiceOver?: boolean
  }): void
  /** Moves the sound to this output (null: the system's own); false when the browser would not. Kept for the next visit. */
  setOutputDevice(deviceId: string | null): Promise<boolean>
  /** Keeps a buffer for the next time the app starts. It does not start the app again: that ends the agent's turn. */
  setOutputBuffer(buffer: BufferChoice): void
  setRecordWet(wet: boolean): void
  setLayerFade(db: LayerFadeDb): void
  /** The record button: opens the input if it is off, runs the loop, records from the playhead. */
  startRecording(): Promise<void>
  /** Ends the take where the playhead is; the loop plays on. */
  stopRecording(): Promise<void>
  /**
   * Keep: cuts a section of what was just played out of the buffer and lays
   * it on the field, or makes it a brush. The newest section, or the one
   * drawn at `atSec` on the loop: what pressing its ghost does.
   */
  keepPlayed(atSec?: number, from?: KeepChannel): Promise<KeepOutcome>
  /** Points the keep buffer at another channel; what it held of the last one is let go. */
  setKeepSource(source: KeepSource): void
  /** Shows a way of recording in the Record panel, and brings the panel up. Nothing starts or stops by it. */
  setRecordMode(mode: RecordModeId): void
  /** Freeze: holds the sound of this moment (hold true) or lets it go, and sets the latch. */
  setFreeze(change: { hold?: boolean; latch?: boolean }): Promise<void>
  /** Keep in the Record panel, Freeze: the last moment held, as a take with its stroke. */
  keepFrozen(): Promise<KeepOutcome>
  /**
   * Grains: opens a sound as the wave (the one Open would open when none is
   * named), with the spot at `at` (0 to 1) when given. Answers whether it is open.
   */
  openGrains(what: { soundId?: number; at?: number }): Promise<boolean>
  /** Grains: plays from a spot (on true) or lets go (on false), moves the spot, and sets Hold, the settings and the pitch. */
  playGrains(change: {
    on?: boolean
    at?: number
    hold?: boolean
    size?: number
    spray?: number
    density?: number
    pitch?: number
  }): Promise<void>
  /**
   * Scrub in the Record panel, Grains: switches it (on), and with `from` and
   * `to` (0 to 1 through the open sound) makes one drag across the wave in
   * `seconds`, heard as it goes. Answers once the drag is over, with whether
   * what was asked was done.
   */
  scrubGrains(change: { on?: boolean; from?: number; to?: number; seconds?: number }): Promise<boolean>
  /** Keep in the Record panel, Grains: what the grains played, or with Scrub the last drag, as a take with its stroke. */
  keepGrains(): Promise<KeepOutcome>
  /** Instrument in the Record panel, Grains: the open sound under the keys as the Grain instrument. Answers whether it was done. */
  grainsAsInstrument(): Promise<boolean>
  /**
   * Play this: shows it, and picks a kind, another shape of the kind by lot,
   * or a shape by name. Answers false when no shape has that name.
   */
  setPrompt(change: { kind?: 'chord' | 'pattern' | 'phrase'; another?: boolean; shape?: string }): boolean
  /** Answer: switches it on or off, and sets where the call comes from, its length in beats and whether the answer leads. */
  setAnswer(change: { on?: boolean; from?: 'key' | 'stroke'; beats?: 2 | 4 | 8; lead?: boolean }): Promise<void>
  /** Keep in the Record panel, Answer: what was played in answer, as takes with their strokes. */
  keepAnswer(): Promise<KeepOutcome>
  /**
   * Tape: records onto the reel or ends the recording, plays the reel or
   * stops it, and sets where it records from, Fast, the speed (below 0 is
   * backwards), Wobble and what Keep keeps.
   */
  setTape(change: {
    record?: boolean
    play?: boolean
    from?: ModeSource
    fast?: boolean
    speed?: number
    wobble?: number
    keeps?: TapeKeeps
  }): Promise<void>
  /** Shadow, inside Tape: switches it, and sets After (seconds) and how the shadow comes back. */
  setShadow(change: { on?: boolean; after?: number; kind?: ShadowKind }): Promise<void>
  /** Keep in the Record panel, Tape: the pass of the reel that was heard, or the line, its shadow or both. */
  keepTape(what?: TapeKeeps): Promise<KeepOutcome>
  /** Walk on a remote: sets Auto place, starts a catch (never opening the microphone unasked), or ends it and sends it to the main station. */
  walkCatch(change: { on?: boolean; autoPlace?: boolean }): Promise<WalkOutcome>
  /** Walk on the main station: takes one part of a catch, and keeps the catch as a take when its last part is in. */
  takeCatch(part: WalkPart): Promise<WalkTakeOutcome>
  /** Load less: the instrument file that was read and did not fit is loaded thinned until it does. */
  thinInstrument(): Promise<ImportOutcome>
  /** Puts the note of the last instrument file away, and lets an instrument that waits go. */
  dismissInstrumentNote(): void
  /** Writes a made instrument as an `.sfz` or `.dspreset` file with its samples, one zip in the person's downloads. */
  exportInstrument(id: string, format: InstrumentFormat): Promise<ExportOutcome>
  /** Pull instrument: opens a sound in its window and finds the notes and hits in it. Answers whether it is open. */
  openPull(soundId: number): Promise<boolean>
  /** Pull instrument: shuts the window; nothing is made. */
  closePull(): void
  /**
   * Pull instrument: keeps moments or lets them go (by id), keeps every
   * note or none, sets the key hits start from and the name, and hears a
   * moment (null stops). Answers false when a moment named is not there or
   * does not fit.
   */
  setPull(change: { keep?: readonly number[]; letGo?: readonly number[]; keepAllNotes?: boolean; keepNone?: boolean; hitsFrom?: number; name?: string; hear?: number | null }): Promise<boolean>
  /** Make instrument in the Pull window: what is kept becomes an instrument in the library and under the keys, and the window shuts. */
  makePulled(): Promise<MadeOutcome>
  /**
   * Instrument in the Record panel. `on` true listens for notes over a live
   * input that is already on (it never opens the microphone for an agent);
   * false stops and makes an instrument of what was caught. The rest set
   * what a key played again does and the name, ask for the next useful key
   * (which rings), and let the last note or every take of a key go.
   * `done` is false when what was asked could not be done; `made` is what
   * Stop made; `asked` the key that was asked for.
   */
  sampleInstrument(change: { on?: boolean; again?: PlayedAgain; name?: string; next?: boolean; dropLast?: boolean; dropKey?: number }): Promise<{ done: boolean; made: MadeOutcome | null; asked: number | null }>
  /**
   * The open window: opens it over a live input that is already on (it never
   * opens the microphone for an agent) or shuts it, sets how far a sound
   * must stand out, hears a moment (null stops), lets one go, or lets all go.
   * Answers false when what was asked could not be done.
   */
  setOpenWindow(change: { on?: boolean; standOut?: number; hear?: number | null; drop?: number; clear?: boolean }): Promise<boolean>
  /** The open window: keeps one moment as a take, or with `toGrains` joins them all into one take that Grains opens. */
  keepMoment(what: { id?: number; toGrains?: boolean }): Promise<KeepOutcome>
  /**
   * Clean: opens a sound in its window (the one Grains' Open would open when
   * none is named) and finds its sudden loud parts. Answers whether it is open.
   */
  openClean(what: { soundId?: number }): Promise<boolean>
  /** Clean: shuts the window; nothing is kept. */
  closeClean(): void
  /**
   * Clean: cuts parts or puts them back (by id), marks a part by hand, moves
   * a part's edges, sets how the cuts are joined and the crossfade, and
   * plays the sound before or after. Answers false when a part named is not there.
   */
  setClean(change: {
    cut?: readonly number[]
    restore?: readonly number[]
    add?: { fromSec: number; toSec: number }
    edges?: { id: number; fromSec: number; toSec: number }
    join?: CleanJoin
    fade?: number
    hear?: 'before' | 'after' | 'stop'
  }): Promise<boolean>
  /** Keep in the Clean window: the cleaned copy as a take of its own. The window shuts once it is kept. */
  keepCleaned(): Promise<KeepOutcome>
  /** Sing: switches it on or off (on opens the live input, as Record does), and sets what it listens for and how. */
  setSing(change: SingChange & { on?: boolean }): Promise<void>
  /** Learn in Sing: takes the two vowels from the voice as each is held. False when Sing is not listening for a voice. */
  learnVowels(): boolean
  stopLearningVowels(): void
  /**
   * Gives a knob or a fader to the voice: how loud it is, or the vowel it
   * shapes, moves it over `range` of its travel; with none said, from where
   * it stands to the top. A button is not taken.
   */
  mapVoice(source: VoiceSource, target: MapTarget, range?: VoiceRange): void
  /** The part of its travel a knob the voice moves is moved over. */
  setVoiceRange(target: ControlTarget, range: VoiceRange): void
  unmapVoice(target: ControlTarget): void
  /** Takes every knob off a source of the voice, or off both. */
  clearVoice(source?: VoiceSource): void
  /** Pick a knob, in Sing: the next knob or fader the person clicks is the source's. Null leaves the picking. */
  pickVoiceKnob(source: VoiceSource | null): void
  /** Add a filter, in Sing: a low-pass on the Keys with its frequency given to the vowel. Answers why it was not added, or null when it was. */
  addVowelFilter(): Promise<string | null>
  /** Keep in the Record panel: what was sung, as notes the instrument played or as slices of the voice. */
  keepSung(): Promise<KeepOutcome>
  /** Takes a recording out of the Takes tab and out of this browser; one with strokes on the field stays. */
  deleteTake(sampleId: number): void
  /** Hands a take to the person's browser as a WAV file; false when its audio is gone. */
  saveTake(sampleId: number): Promise<boolean>
  /** Exports as `settings` say, which the export panel then shows; what is left out is as the panel has it. */
  exportAudio(settings?: Partial<ExportSettings>): Promise<void>
  /** Sets what the export panel is set to and exports nothing: what its own cells do. What is left out stays. */
  setExportSettings(settings: Partial<ExportSettings>): void
  /**
   * The piece rendered as an export of the loop with the panel's passes
   * renders it, and handed back without anything saved, kept or shown: what
   * render_audio_preview cuts its stretch from. With `soundId`, that sound's
   * channel alone, as it reaches the master: no master effects, Master fader
   * or vibe, and no keys. Refused while an export renders. Left out where
   * nothing can render.
   */
  renderLoop?(options?: { soundId?: number }): Promise<{ audio: PlanarAudio; passes: number; autoGainDb: number | null; silent: readonly number[] }>
  /** Hands the cover as it stands to the person's browser as a JPEG file, and says what it is called: Download cover. */
  saveCover(): Promise<string>
  /**
   * Chooses the last export's file of that kind to go up to SoundCloud, as
   * its cell beside the file on the Publish page does. False when the last
   * export wrote no such file.
   */
  pickUploadFile(format: 'wav' | 'mp3'): boolean
  /** Current Astra album direction, modal gravity, 7-role mapping, avoid checks, and pending mutations. */
  getTheoryState(): unknown
  /** Load a bundled Newman preset, import a raw Astra direction_*.json object, clear theory state, or toggle the right push-pop pane. */
  setTheoryDirection(input: { preset?: string; direction?: unknown; clear?: boolean; openPane?: boolean }): unknown
  /** Update active mode, bass pedal, or soft constraint on the active theory state. */
  setTheoryGravity(input: { mode?: string; root?: number; scale?: ScaleId; pedal?: string | number; softConstraint?: boolean }): unknown
  /** Override (or clear with null) the role layer a sound belongs to. */
  assignTheoryRole(input: { soundId: number; role: TheoryRole | null }): unknown
  /** Resolve and apply a natural-language or structured intent atomically across the 7 roles. */
  applyTheoryIntent(input: TheoryIntent): unknown
  /** Propose, accept, reject, or cycle legal mutations from the active Astra direction. */
  mutateTheory(input: { action?: 'propose' | 'accept' | 'reject' | 'next'; moveId?: string; kind?: MutationKind }): unknown
  /** Place a ghost stroke proposal for a role layer onto the paint field using a matching local/loaded/factory sound. */
  proposeTheoryGhost(input: { role: TheoryRole; note?: string; startSec?: number }): unknown
}
