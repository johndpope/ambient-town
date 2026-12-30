import { Head, router } from '@inertiajs/react'
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type CSSProperties,
} from 'react'
import { createPortal } from 'react-dom'

import {
  AGENT_AUTHOR,
  controlTargetKey,
  encodeWav,
  seededRandom,
  type Author,
  type PatchDevice,
  type PerformCue,
  type PlanarAudio,
  type Score,
  type StorageLike,
} from '@kieranklaassen/live-mix'
import { isKitInstrument, tuneKey } from '@kieranklaassen/live-mix/dsp'
import { nativeDeviceId } from '@kieranklaassen/live-mix/native'
import {
  LiveMixProvider,
  Meter,
  PlateLookProvider,
  infoProps,
  infoText,
  themes,
  useStudioLook,
  type PlateLook,
} from '@kieranklaassen/live-mix/react'
import { visualLabel } from '@kieranklaassen/live-mix/visuals'

import { findDesktopAgent } from '@/agent/desktop'
import { generateAndKeep } from '@/agent/tools/generating'
import { fillSketchWith } from '@/agent/tools/sketches'
import { analyzeAudioBufferColorwave } from '@/audio/colorwave'
import { GENERATED_KIND_LABELS, factoryShift } from '@/audio/generated-sounds'
import {
  BEATS_PER_BAR,
  BEAT_SEC,
  TAP_GAP_MS,
  barBeatsOf,
  beatSecAt,
  clampBpm,
  gridStepped,
  loopLengthAt,
  onFieldTempo,
  onFieldTime,
  setFieldGrid,
  tappedTempo,
  type FieldGrid,
  type TimeBase,
  type TimeSignature,
  roundBeat,
} from '@/audio/tempo'
import CommandPalette from './command-palette'
import { palettePlaces, type PaletteAsk } from './palette'
import { usePaletteCommands } from './use-palette-commands'
import { usePassingLine } from './use-passing-line'
import type { AgentHost, AgentLinkState, AgentPageState, SoundEntry } from '@/agent/host'
import { findRoute, keymapRoute } from '@/agent/station-routes'
import { isArrangementScore, soundStripOwner } from '@/audio/arrangement-score'
import { unknownInfo, unknownLine, unknownParts, unknownShortLine } from '@/audio/unknown-devices'
import { clampFadeSec } from '@/audio/bounce'
import { clampFadeInSec } from '@/audio/fade-in'
import { newPieceScore } from '@/audio/piece-start'
import { timelineSeconds } from '@/audio/chord-player'
import { chordKeyName, chordNames } from '@/audio/chords'
import {
  anotherSeed,
  clampChance,
  clampExportPasses,
  readStoredExportPasses,
  soundPasses,
  storeExportPasses,
} from '@/audio/passes'
import { chainById, describeFactoryDevice, presetById } from '@/audio/factory'
import { loadPackChains, loadPacks } from '@/audio/factory-packs'
import {
  clampVaryAmounts,
  factorySample,
  heldDurationSec,
  isVariantSampleId,
  keepsTime,
  laidDurationSec,
  loadSoundPacks,
  soundPacksArrived,
  subscribeSoundPacks,
  type VaryAmounts,
} from '@/audio/factory-sounds'
import { madeJob, soundJob } from '@/audio/render-jobs'
import { madeKeyTuning } from '@/audio/made-render'
import { isWayTakeSampleId, strokeAudio, wayTakeUrlOf } from '@/audio/way-takes'
import { VOICE_MAP_STORAGE_KEY, markGone, voiceCanMove, voiceShare, withVoiceSemantics, type VoiceSource } from '@/audio/voice-map'
import {
  VOWEL_FILTER_CLOSED,
  VOWEL_FILTER_LABEL,
  VOWEL_FILTER_OPEN,
  VOWEL_FILTER_REFUSALS,
  addVowelFilter,
  vowelFilterAmong,
} from '@/audio/vowel-filter'
import { auditionSeconds } from '@/audio/instrument'
import {
  KEY_MAP_STORAGE_KEY,
  clampLiveControl,
  createLiveControlSurface,
  followMapOfOtherTabs,
  followMovedDevices,
  STRIP_LEVEL_MAX,
  liveControl,
  type LiveControlId,
} from '@/audio/live-controls'
import {
  BUILT_IN_INSTRUMENT,
  type LiveEngine,
  type LiveEngineDeviceOptions,
  type LoadedSample,
} from '@/audio/live-engine'
import {
  PerformanceMonitor,
  browserHeapBytes,
  desktopMetricsSource,
  watchBrowserPressure,
} from '@/audio/performance'
import { EQUAL_TUNING, NoteRouter, TUNED_NOTE_BASE, keysTuning, pieceTuning } from '@/audio/play-tools'
import { hzToMidi } from '@/audio/pitch'
import { isLinkInputId, linkInputId } from '@/audio/link-receive'
import { NO_LINK_CHANNELS } from '@/audio/link-sync'
import { onDesktopClose } from '@/audio/plugin-host'
import AgentLine from './agent-line'
import { createTheoryHostHandlers } from '@/agent/theory-host'
import AgentWindow from './agent-window'
import TheoryNavPane from './theory-nav-pane'
import TheoryStrip from './theory-strip'
import { useTheory } from './use-theory'
import { AppUpdateNote, useAppUpdateNote } from './app-update-note'
import MakeRow from './make-row'
import type { TakeSummary } from '@/audio/take-store'
import { isTakeSampleId } from '@/audio/takes'
import DeviceStrip, { type ActiveSound } from './device-strip'
import { exportedFile, saveBlob, saveCover, summarizeExport, type ExportResult } from './export-file'
import ExportPanel, { type ExportPage } from './export-panel'
import { KeepingLines, KeptPage } from './kept-exports/kept-panel'
import { railsKeptExportsServer } from './kept-exports/server'
import { useKeptExports } from './kept-exports/use-kept-exports'
import { railsLibraryServer, useAccountLibrary } from './account-library'
import {
  passesToComeRound,
  readStoredExportChoices,
  storeExportChoices,
  type ExportSettings,
} from './export-settings'
import { ChainBrowser, FACTORY_SAMPLE_ITEMS, PresetBrowser } from './factory-browser'
import {
  chordPickDegree,
  isChordPick,
  isMixerMute,
  isTextEntryTarget,
  isTypingTarget,
  mixerMuteIndex,
  shortcutLabel,
  type ShortcutAction,
} from './keymap'
import { lanePlayheads } from './lane-playheads'
import { InvitationNote } from './invitation-note'
import { LinkOfferNote, useLinkOffers } from './link-offer-note'
import { LoopOffers, answerLoopOffer } from './loop-offer'
import { LOOP_WHOLE_HOW, loopMove, loopNote, loopsAround, selectionSpan } from './loop-selection'
import { LoopOfferWindow } from './loop-offer-window'
import { playedDocumentOf } from './played-piece'
import { type LiveInputState } from './live-input-controls'
import { linkInputsHere } from './live-input-settings'
import { isLocalFileOf, type LocalFileName } from './local-folder'
import { NO_TAGS, sameTags, tagsBySound, type TagsById } from './file-tags'
import {
  MEMOS_FOLDER_ID,
  awaitedFolders,
  folderSamples,
  foldersBySound,
  listedSounds,
  sameFolderSamples,
  type LocalFolderView,
  type LocalFoldersPane,
} from './local-folders'
import type { InstrumentFormat } from '@/audio/instrument-files'
import { instrumentPatchId, instrumentStamp, renderInstrumentPreview } from '@/audio/instrument-preview'
import { ZONE_INSTRUMENT } from '@/audio/made-instruments'
import { MadeLibrary, followOtherTabs, madeSampleItem } from './made-library'
import { madeInstrumentLine, useMadeInstrument } from './use-made-instrument'
import { followHeldActions, type HeldAction } from './map-holds'
import MapOverlay from './map-overlay'
import MapPanel from './map-panel'
import {
  FREEZE_HOLD_ACTION,
  MAP_SKIP,
  MARKER_NEXT_ACTION,
  MARKER_PREVIOUS_ACTION,
  MARKER_SET_ACTION,
  findMapSpots,
  markerJumpNumber,
  markerMapTargets,
  PERFORM_CUE_ACTION,
  PERFORM_RESET_ACTION,
  PERFORM_SCENE_ACTION,
  performActionPlace,
  performMapTargets,
  recordMapTargets,
  uiAction,
  uiChordSwap,
  uiRecordMode,
  uiSoundWindow,
} from './map-targets'
import {
  addMarker,
  markerAt,
  markerByNumber,
  markerPlaceFor,
  moveMarker,
  nextMarker,
  previousMarker,
  removeMarker,
  renameMarker,
  type Marker,
} from './markers'
import type { MixChannel } from './mixer'
import { type PaintTool, type StrokeHover } from './paint-tools'
import { pickPrefs } from './pick-prefs'
import { createPickTurns, type PickTurns } from './pick-turns'
import PaintToolbar from './paint-toolbar'
import { usePlayheadSelector } from './playhead-store'
import { Proposals, proposalsPastEnd, type Proposal, type ProposalAnswerer } from './proposals'
import type { SketchBlank } from './sketch-stroke'
import { Sketches, sketchKind, sketchOnField, type Sketch } from './sketches'
import type { RealignLane } from './realign-field'
import PaneSplitter from './pane-splitter'
import PerformanceMeter from './performance-meter'
import { MASTER_SETTING_TARGETS, masterSettingsFrom, type MasterSettings } from './master-controls'
import { adoptMade } from './adopt-made'
import { backUpArrangement } from './arrangement-storage'
import type { FingerTapAction } from './finger-taps'
import { HAND_KINDS, Hand, brushSlot, type HandPick, type HandSound } from './focus-hand'
import { lastOf, scatterHand, scatterLine } from './focus-scatter'
import FocusStrip, { FocusCell, type HandSlot } from './focus-strip'
import HistoryControls from './history-controls'
import { historyLine } from './history-line'
import { keyLine } from './info-keys'
import HintedStatusBar from './hinted-status-bar'
import { installNumberDrag } from './number-drag'
import InfoPane from './info-pane'
import KeyControl from './key-control'
import { OtherKnobMenu } from './knob-lfo-menu'
import SampleBrowser, { initialBrowserView, type BrowserView } from './sample-browser'
import { SavedEffectPresetsProvider, fittedEffectPreset, moveOffShippedNames, moveStar } from './saved-effect-presets'
import { railsSessionServer, type Account } from './saved-sessions'
import { desktopSend, findDesktopAccount, useDesktopAccount } from './session-account'
import SessionControls, {
  ShareEndedNote,
  SignInCell,
  SilentSoundsNote,
  sessionFailure,
  useShareEndedPanel,
  useSilentSoundsPanel,
  type SessionPanel,
} from './session-controls'
import { findSessionFiles, onDesktopFileRequest, type DesktopFileRequest } from './session-files'
import { SharedNote, useSharedNote } from './shared-note'
import { BrowserCell, MenuCell } from './shell-cells'
import { droppedStroke, noRoomAcross, strokeAcross, type DraggedSample, type SampleDragPayload } from './sample-drag'
import { NO_FAULTS, withoutFaults, type SampleFaults } from './sample-faults'
import type { SampleItem } from './sample-library'
import ShortcutOverlay from './shortcut-overlay'
import { PublishNote } from './publish/publish-panel'
import { railsPublishServer } from './publish/server'
import { usePublish } from './publish/use-publish'
import { railsSoundcloudServer } from './soundcloud/server'
import PublishPage, { SoundcloudNote } from './soundcloud/soundcloud-panel'
import { isRunning as isUploading, useSoundcloud } from './soundcloud/use-soundcloud'
import { useDestination } from './upload-destination'
import { channelsCarriedOver } from './channels-carried-over'
import { afterPluginState, channelChoice, type KeptChain } from './channel-merge'
import { readStoredComputerKeys, storeComputerKeys } from './computer-keys'
import { readStoredPencil, storePencil, usePenSeen } from './pen-input'
import { toggleStrip } from './mix-keys'
import { usePeaksOfPiece } from './peak-holds'
import { readStoredPreviewMode, storePreviewMode } from './preview-mode'
import { clampPreviewVolume, previewVolumeGain, readStoredPreviewVolume, storePreviewVolume } from './preview-volume'
import { useDisplaySize } from './display-size'
import Grit from './grit'
import { plateLookDrawn, readStoredPlateLook, storePlateLook } from './plate-look'
import { readStoredScheme, storeScheme, type Scheme } from './scheme-switch'
import {
  ZOOM_MIN,
  clampZoom,
  readStoredFollow,
  readStoredZoom,
  stepZoom,
  storeFollow,
  storeZoom,
  type FollowState,
} from './timeline-view'
import SettingsMenu, { type SettingsSection } from './settings-menu'
import { ladderOf, playOnceRead, soundTrack, trackSound, type MoveOptions } from './perform'
import PerformDeck, { type CueLook } from './perform-deck'
import { cueSampleId } from './perform-view'
import PerformStrip, { FOCUS_PERFORM_STORAGE_KEY, FocusBarTab, type FocusBar } from './perform-strip'
import { SILENT_READING } from './signal-flow'
import { type Brush, type SampleInfo } from './timeline'
import ZoomedTimeline from './zoomed-timeline'
import {
  duplicateClip,
  effectiveFades,
  fadesCarriedOver,
  type ClipFades,
  eraseSpan,
  moveClip,
  quantizeClip,
  reverseClip,
  setClipGain,
  setFadeIn,
  setFadeOut,
} from './timeline-clips'
import {
  DEFAULT_STROKE_ROWS,
  LOOP_LENGTH_SEC,
  ROOM_ROWS,
  SNAP_SEC,
  clampRow,
  clampRows,
  snapSec,
  steppedInsideSec,
  steppedSec,
  type SampleRegion,
} from './timeline-model'
import Transport, { FollowCell, ZoomCells, useTransportRoom, type LinkMenu, type TransportState } from './transport'
import { agentOut, useAgent, type AgentServer } from './use-agent'
import { railsAccountKeyServer, useAccountKey, type ServedAgent } from './use-account-key'
import { railsAccountNameServer, useAccountName } from './use-account-name'
import { railsInvitationServer, useInvitations } from './use-invitations'
import { useAgentKey } from './use-agent-key'
import { useAppPrivacy } from './use-app-privacy'
import { useAppUpdate } from './use-app-update'
import { useArrangement } from './use-arrangement'
import { useVisuals } from './use-visuals'
import VisualPedalLayer, { type PedalMoves } from './visual-pedal-layer'
import { SCREEN_PICTURE, screenPage } from './visual-screen'
import { readStoredClick, readStoredGrid, storeClick, storeGrid } from './field-grid'
import { TimeCells, type PieceTimeControls } from './time-controls'
import { useAudioOutput } from './use-audio-output'
import { usePerform } from './use-perform'
import { useAudioStart, type AudioStatus } from './use-audio-start'
import { SeedControl } from './seed-control'
import { StartNote } from './start-note'
import StationCell, { StationMark } from './station-cell'
import StationOffer, { StationNoteLine, SwitchedOffLine } from './station-offer'
import { remoteDot } from './station-words'
import { useChords } from './use-chords'
import { useNanokontrol } from './use-nanokontrol'
import { usePush } from './use-push'
import { useClipTransport } from './use-clip-transport'
import { plainStroke } from './remote-sounds'
import {
  useRemoteBrush,
  useRemoteHand,
  useRemotePresses,
  useRemoteSounds,
  useRemoteTransport,
  useSeenStation,
  useTempoArrived,
} from './use-remote-presses'
import { useTape } from './use-tape'
import { useLink } from './use-link'
import { useExport } from './use-export'
import { useShownChannel } from './use-shown-channel'
import { useFactory } from './use-factory'
import EffectBrowser from './effect-browser'
import { pressSwapCell } from './effect-picker'
import { effectPresetPatch } from './effect-presets'
import { devicePresetPatch } from './instrument-presets'
import { useSampleLoader, type SampleLoading } from './use-sample-loader'
import { useWarmIntent } from './use-warm-intent'
import { warmDevice, warmDevicesAtLeisure } from './warm-devices'
import { useGenerate } from './use-generate'
import { useMake, type MadeThing } from './use-make'
import { useVisualLooks } from './use-visual-looks'
import { behindShown } from './visual-behind'
import VisualBehindPicture, { BEHIND_WIDTH, BehindPicture } from './visual-behind-picture'
import PieceBrowser from './piece-browser'
import type { PieceFileItem } from './piece-folders'
import VisualBrowser from './visual-browser'
import type { VisualDragPayload } from './visual-drag'
import VisualPicture from './visual-picture'
import { withWorn } from './visual-presets'
import VisualSyncStrip from './visual-sync-strip'
import type { TimelineVisuals } from './visuals-control'
import { useSketchFill } from './use-sketch-fill'
import { useFindAsk } from './use-find-ask'
import { modeInputRefusal, recordRefusal, singRefusal } from './live-input-settings'
import { useLiveInput } from './use-live-input'
import { useSecondInput } from './use-second-input'
import type { SecondInputSource } from './second-input-controls'
import { useKeep, type KeepChannel } from './use-keep'
import { RECORD_MODES, readRecordMode, storeRecordMode, type RecordModeId } from './record-modes'
import { singGridSec, useSing, voiceTakes } from './use-sing'
import { useFreeze } from './use-freeze'
import CleanWindow from './clean-window'
import InstrumentEditorWindow from './instrument-editor'
import PullWindow from './pull-window'
import { usePullInstrument } from './use-pull-instrument'
import { useClean } from './use-clean'
import { useGrains } from './use-grains'
import { useOpenWindow } from './use-open-window'
import { useSampleInstrument } from './use-sample-instrument'
import { useInstrumentEditor } from './use-instrument-editor'
import { useInstrumentFiles } from './use-instrument-files'
import { InstrumentActions, InstrumentFileRow, InstrumentNote, instrumentDeleted, instrumentInUse } from './your-instruments'
import { useWalk, useWalkInbox } from './use-walk'
import { useAnswer } from './use-answer'
import { usePrompt } from './use-prompt'
import { useReel } from './use-reel'
import { createMarksStore } from './record-marks'
import { useLiveRecording } from './use-live-recording'
import { usePluginHost } from './use-plugin-host'
import { decodeSoundFile } from './session-audio-files'
import { useOpeningStart } from './use-opening-start'
import { useStartPlugins } from './use-start-plugins'
import { useSavedSessions } from './use-saved-sessions'
import { desktopLine, pageLine, useStation, useStationSwitches, type LineOpener } from './use-station'
import { useStationAgent } from './use-station-agent'
import { SwitchedOffContext, useStationNotes, useSwitchedOff } from './use-station-notes'
import { createValueStore, useValue } from './value-store'
import { resetFocusedControl, useLiveShortcuts } from './use-live-shortcuts'
import MacAppLink, { macAppDownload, type DesktopApp } from './mac-app-link'
import { useMapping } from './use-mapping'
import { useVoiceMap } from './use-voice-map'
import { useOutsideAgent } from './use-outside-agent'
import { useRenderCount } from './use-render-count'
import { againLine, keepVary, nextVariant, soundsAhead, storedVary, strokesVariedAgain, variantToLay } from './stroke-variants'
import {
  chordNameOf,
  chordStepWords,
  chordTurnOnPass,
  chordsLine,
  chordsRefusal,
  randomChords,
  sameChords,
  strokeAudioIds,
  strokesGivenChords,
  withChords,
  type StrokeChords,
} from './stroke-chords'
import { roundOnPass, strokeRound, type StrokePass, type StrokeRound } from './stroke-pass-marks'
import StrokeMenu, { type StrokeMenuWay } from './stroke-menu'
import { keptOn, keptPlays, playsAsWhenAsked, soundsAsWhenAsked, stayLine, stayOf, stayRefusal, strokeOnPass, strokeSoundsNow, strokesGivenStay, withStay } from './stroke-passes'
import {
  sameWay,
  strokesGivenWay,
  strokesRecounted,
  wayAnswerWhy,
  wayAskArgs,
  wayAudioIds,
  wayChordsRefusal,
  wayTurnsRefusal,
  wayLine,
  wayName,
  wayPassOnPass,
  wayShown,
  withWay,
  type WayAsk,
  type WaySounds,
} from './stroke-ways'
import { WayPassKeeper } from './way-pass-keeper'
import { strokeListPictures, strokeWayPictures } from './way-pictures'
import {
  carriedNote,
  carryLifted,
  carveRange,
  changeRange,
  copyRange,
  copyStrokes,
  cropRange,
  cutsInto,
  duplicateRange,
  endsWithLoop,
  liftRange,
  partLength,
  partNote,
  partWords,
  pasteCopied as layCopied,
  rangeOf,
  rangeOfSelection,
  rangeRefusal,
  rangeStamp,
  removeRange,
  resizeRange,
  roomAfter,
  wholeRange,
  CROP_NEEDS_PART,
  MERGE_PART_NEEDS_TWO,
  type CopiedStrokes,
  type StrokeRange,
} from './stroke-range'
import { selectionAfterSplit, splitNote, splitPlaceSec, splitRefusal, splitStrokesAt, type SplitPlace, type StrokeMenuPlace } from './stroke-split'
import { SampleMenu, type RandomizeTools } from './randomize'
import { SOUND_UNREADABLE, SOUND_WAITS, type SoundTools } from './sound-rows'
import { MERGE_NEEDS_TWO } from './stroke-merge'
import {
  NO_SELECTION,
  isSelected,
  leadId,
  pickLast,
  selectAll,
  selectOnly,
  selectedStrokes,
  toggleSelected,
  type StrokeSelection,
} from './stroke-selection'
import { useStrokeMerge, type StrokeMergeOutcome } from './use-stroke-merge'
import type { MenuAt } from './context-menu'
import { useStrokeAge } from './use-stroke-age'
import { takesNamed, useTakes } from './use-takes'
import { useFocusMode } from './use-focus-mode'
import { useMixerKey } from './use-mixer-key'
import { useLocalFolders } from './use-local-folders'
import { usePieceFolders } from './use-piece-folders'
import { useWatchedFolder } from './use-watched-folder'
import { EverySignIn } from './every-sign-in'
import { LONG_RECORDING_BYTES, sameSamples, watchedIds, watchedSamples, type WatchedFile } from './watched-folder'
import { useWorkstationPanes } from './use-workstation-panes'
import { WORKSTATION_CELL, barIsNarrow, FOLDED_HEAD_ROWS, LOW_BROWSER_ROWS, paneVars, readStoredSwitch, storeSwitch } from './workstation-layout'

interface LiveProps {
  samples: SampleItem[]
  /** The model behind the agent window, as the Rails app has it; absent in the static build, which has no server. */
  agent?: ServedAgent
  /** Who is signed in to the Rails app; null when nobody is, and absent in the static build. */
  account?: Account | null
  /** Where the Rails app's Mac app is downloaded; null when it has none, and absent in the static build and the desktop app. */
  desktopApp?: DesktopApp | null
  /** Whether the Rails app offers Sign in with Every; absent in the static build and the desktop app. */
  everySignIn?: boolean
}

function browserStorage(): StorageLike | null {
  try {
    return typeof window !== 'undefined' ? window.localStorage : null
  } catch {
    // Storage access can throw in sandboxed frames; the map then lives for the session only.
    return null
  }
}

/** What the header's status dot says when it is pointed at. A station with no engine of its own says it in `remoteDot`. */
const AUDIO_STATUS_TITLES: Record<Exclude<AudioStatus, 'remote'>, string> = {
  starting: 'Audio starting',
  held: 'Audio is waiting for a click or a key',
  live: 'Audio live',
  failed: 'Audio off',
}

/** What the info view says about the status square, by where the audio stands. */
const AUDIO_STATUS_INFO: Record<Exclude<AudioStatus, 'remote'>, string> = {
  starting: 'The audio engine is starting. The square before the name lights up once the page can sound.',
  held: 'Waiting: the audio engine is built, but the browser holds sound back until the page is used. A click or a key anywhere starts it.',
  live: 'The square before the name is lit: the audio engine runs and the page can sound.',
  failed: 'The audio engine did not start, so nothing can sound. The reason is further along this bar, with Retry to start it again.',
}

/** How many brush colours the kit's themes carry; a seventh sample starts over at the first. */
const BRUSH_COLOURS = 6
/** No program in the Link session has a name: the one list every such state shares. */
const NO_LINK_NAMES: readonly string[] = []
const NO_FADES: ReadonlyMap<string, ClipFades> = new Map()
/** What the Publish page is told an export wrote while there is none. */
const NO_KINDS: readonly ('wav' | 'mp3')[] = []
/** What a browser, or the desktop app before it has answered, has of a watched folder. */
const NO_WATCHED_FILES: readonly WatchedFile[] = []
/** The sounds of the folders added under Local, by folder, before any is listed. */
const NO_ADDED_SOUNDS: ReadonlyMap<string, readonly SampleItem[]> = new Map()
/** How long the bar under the field in focus mode says what a press did. */
const HAND_SAY_MS = 4500
/** How long the line that says what a tap of two or three fingers did stays. */
const TAP_NOTE_MS = 2500
/** How long the line that says what Again did stays: it is a sentence, where a tap's is two words. */
const AGAIN_NOTE_MS = 4000
/** What a line that passes is about: it stands where that has its place, under that name (`sayInPassing`). */
type PassingLine = 'tap' | 'again' | 'chords' | 'way' | 'stay' | 'merge' | 'split' | 'part' | 'loop'

/** What a sketch left without words gets in focus mode: the hand answers it. */
const HAND_ANSWERS: SketchBlank = {
  label: 'Hand',
  placeholder: 'Say what it is, or leave it to the hand',
  says: 'Left empty, the hand answers: the shape you drew names a kind (short and loud at once a hit, wavering a phrase, long and level a drone, anything else a pad), and the hand\'s sound of that kind fills the sketch at once.',
}

/** What the info view says the header's meter measures. */
const OUTPUT_LEVEL_INFO =
  'The peak level of the master output: everything you hear, after the master fader. It stays empty until the audio has started.'

/** Master peak off the provided engine; an empty bar until audio has started, and on a remote, which has none. */
function OutputMeter({ live }: { live: boolean }) {
  const off = useSwitchedOff('meters')
  const info = off ? off.info : OUTPUT_LEVEL_INFO
  const shared = {
    orientation: 'horizontal',
    bars: ['peak'],
    showReadout: false,
    label: 'Output level',
    info,
    'data-testid': 'output-meter',
  } as const
  return (
    <div className="al-topbar__meter w-20 px-1.5" title={off?.text} {...infoProps('Output level', info)}>
      {live ? <Meter {...shared} /> : <Meter {...shared} reading={SILENT_READING} />}
    </div>
  )
}

/** What the top bar's Info text ends on in a piece read by time, which has the tempo on the page nowhere. */
const NO_TEMPO_CELL = ' The tempo has no cell: Find sets it, typed as "tempo 96", and so does the agent.'

export default function Live({ samples: servedSamples, agent: agentServer, account: servedAccount, desktopApp, everySignIn }: LiveProps) {
  const engineRef = useRef<LiveEngine | null>(null)
  // The Rails app is behind the page: there is somewhere to sign in and save. The static build has none.
  const [sessionServer] = useState(() => (agentServer !== undefined ? railsSessionServer() : null))
  // The desktop app is no page of that site: it reaches the same account through its shell, once it has signed in there.
  const [desktopAccountShell] = useState(findDesktopAccount)
  const desktopAccount = useDesktopAccount(desktopAccountShell)
  // The page is the Rails app's own: its sessions are the account's first, and its top bar has a cell for each of New, Open and Save.
  const hosted = sessionServer !== null
  // The account's library of sounds: the Rails app lists it with the page, the desktop app asks through its shell once signed in.
  const [libraryServer] = useState(() =>
    agentServer !== undefined ? railsLibraryServer() : desktopAccountShell ? railsLibraryServer(desktopSend(desktopAccountShell)) : null,
  )
  // Who is signed in follows the saved sessions below, which take a sign-in on this page as it happens.
  const [librarySignedIn, setLibrarySignedIn] = useState(
    () => (hosted ? (servedAccount ?? null) : desktopAccount.account) !== null,
  )
  const accountLibrary = useAccountLibrary({
    served: servedSamples,
    server: libraryServer,
    signedIn: librarySignedIn,
    hosted,
  })
  const samples = accountLibrary.samples
  const refreshLibrary = accountLibrary.refresh
  // And the exports the account keeps, asked the same two ways. A kept file is fetched at its own address in both.
  const [keptExportsServer] = useState(() =>
    agentServer !== undefined
      ? railsKeptExportsServer()
      : desktopAccountShell
        ? railsKeptExportsServer(desktopSend(desktopAccountShell))
        : null,
  )
  // A session also goes to a file on disk: through the desktop app's shell, or the browser's own dialogs.
  const [sessionFiles] = useState(findSessionFiles)
  // It also holds the SoundCloud sign-in and sends a piece there.
  const [soundcloudServer] = useState(() => (agentServer !== undefined ? railsSoundcloudServer() : null))
  // And it keeps the pieces the account has published on the site's own public place.
  const [publishServer] = useState(() => (agentServer !== undefined ? railsPublishServer() : null))
  // The desktop app asks both of the account's server, through its shell, which adds the sign-in.
  const [desktopPublishing] = useState(() => {
    if (!desktopAccountShell) return null
    const send = desktopSend(desktopAccountShell)
    return { soundcloud: railsSoundcloudServer(send), publish: railsPublishServer(send) }
  })
  // One surface for the page's life: it holds the stored mapping table (U27's
  // format-1 table included) before audio starts and binds to the engine once
  // there is one; every edit saves.
  // What a mapped key or pad does when it is an action of the page (a marker
  // to jump to, a button to press): set on every render, so it acts on the
  // page as it is now.
  const mapActionRef = useRef<(id: string) => (() => void) | undefined>(() => undefined)
  // The actions among them that are held down, not pressed: what each does as its key, pad or pedal goes
  // down and as it comes up. Set on every render too.
  const heldActionRef = useRef<(id: string) => HeldAction | undefined>(() => undefined)
  const [surface] = useState(() =>
    createLiveControlSurface(() => engineRef.current, {
      storage: browserStorage(),
      action: (id) => mapActionRef.current(id),
    }),
  )
  // The computer's keys have a table of their own: a control can
  // have a key and a controller both.
  const [keySurface] = useState(() =>
    createLiveControlSurface(() => engineRef.current, {
      storage: browserStorage(),
      key: KEY_MAP_STORAGE_KEY,
      action: (id) => mapActionRef.current(id),
    }),
  )
  // The voice has a third: the knobs that how loud it is and the vowel it shapes move, as Sing hears them
  // (`audio/voice-map.ts`). It moves knobs and faders only, so it has no actions; and where it puts a knob
  // is no step for undo, or a sung line would fill the history and push the edits made by hand out of it.
  const [voiceSurface] = useState(() =>
    createLiveControlSurface(() => engineRef.current, {
      storage: browserStorage(),
      key: VOICE_MAP_STORAGE_KEY,
      semantics: withVoiceSemantics,
      history: false,
    }),
  )
  // Another tab of the app keeps the same tables: what is mapped there is taken up here as it happens.
  useEffect(() => followMapOfOtherTabs(surface, window, { storage: browserStorage() }), [surface])
  useEffect(
    () => followMapOfOtherTabs(keySurface, window, { storage: browserStorage(), key: KEY_MAP_STORAGE_KEY }),
    [keySurface],
  )
  useEffect(
    () =>
      followMapOfOtherTabs(voiceSurface, window, {
        storage: browserStorage(),
        key: VOICE_MAP_STORAGE_KEY,
        semantics: withVoiceSemantics,
      }),
    [voiceSurface],
  )
  // Set when the saved arrangement could not be played and the engine started on an empty one.
  const [unplayableNote, setUnplayableNote] = useState<string | null>(null)
  const [playingSampleId, setPlayingSampleId] = useState<number | null>(null)
  // The timer that clears that mark when the sample has played out.
  const auditionEndRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  useEffect(() => clearAuditionEnd, [])
  // What the page's station turns for the hooks made before it: the autosave and the saved sessions hold
  // still while the field holds a main station's piece, and the engine is switched off with them.
  // A station comes only where an account's server is behind the page and someone is signed in to it.
  const stationSwitches = useStationSwitches({
    account: hosted ? (servedAccount ?? null) !== null : desktopAccountShell !== null,
  })
  // What a station says in passing when a press did not do what it was pressed for.
  const stationSay = usePassingLine()
  // Every stroke lives in the arrangement's score document: the engine plays
  // it, the browser saves it, and undo walks back through it.
  const {
    arrangement,
    strokes: regions,
    sounds,
    loopEnabled,
    brace,
    key: scale,
    chords: chordSetup,
    theory: theoryState,
    depth,
    realign,
    meetsEverySec,
    seed,
    age,
    markers,
    visuals: visualSet,
    bpm,
    bars,
    time: pieceTime,
    tuning,
    maker: noteMaker,
    vibe,
    start,
    perform: performSet,
    instrument: namedInstrument,
    controls,
    canUndo,
    canRedo,
    saveState,
    saveNow,
    setStoredMark,
    drawnAtOpen,
  } = useArrangement(browserStorage(), stationSwitches.arrangement)
  // The piece as its loop brace has it, which is what the engine plays: the one document for the life of the page.
  const playedDocument = useMemo(() => playedDocumentOf(arrangement), [arrangement])
  // The passes of ways whose audio was asked for here, let go of once no stroke names them (way-pass-keeper.ts).
  const [wayPasses] = useState(() => new WayPassKeeper({ strokes: () => arrangement.strokes, forget: (id) => engineRef.current?.forgetSample(id) }))
  // What is pressed on a remote and is no edit of the piece is the main station's to do: the handlers
  // below ask this first, and do it here where the station plays (`use-remote-presses.ts`).
  // Read by tempo, the page says bars and beats and the field has a grid; read by time it says seconds, as it always did.
  const byTempo = pieceTime.by === 'bpm'
  const remotePresses = useRemotePresses({ follows: stationSwitches.arrangement.follows, say: stationSay.say, arrangement })
  // The workstation's own knobs and faders are the arrangement's: turned, they are saved and undone with it.
  const controlsRef = useRef(controls)
  controlsRef.current = controls
  const settings = useMemo(() => masterSettingsFrom(controls), [controls])
  // What has been made in the app (by the agent's tools): sounds, presets and
  // chains, kept as recipes beside the arrangement and listed in the browser.
  const [made] = useState(() => {
    const library = new MadeLibrary(browserStorage())
    // A preset the person saved under a name its effect has taken since keeps its settings, under a free name.
    moveOffShippedNames(library, describeFactoryDevice, moveStar)
    return library
  })
  // Another tab of the app keeps the same list: what it saves and deletes is taken up here as it happens.
  useEffect(() => followOtherTabs(made, window), [made])
  const madeLibrary = useSyncExternalStore(
    useCallback((listener: () => void) => made.onChange(listener), [made]),
    () => made.snapshot,
  )
  const visualLooks = useVisualLooks(made)
  const madeSamples = useMemo(() => madeLibrary.sounds.map(madeSampleItem), [madeLibrary.sounds])
  const [browserView, setBrowserView] = useState<BrowserView>(() =>
    initialBrowserView(samples, FACTORY_SAMPLE_ITEMS),
  )
  // What an agent has proposed and the person has not answered: ghosts on the
  // field, beside the arrangement and not in it, so they neither sound nor save.
  const [proposals] = useState(() => new Proposals())
  const proposed = useSyncExternalStore(
    useCallback((listener: () => void) => proposals.onChange(listener), [proposals]),
    () => proposals.snapshot,
  ).waiting
  // The ghost under the pointer: the toolbar's hint line is about it.
  const [proposalHover] = useState(() => createValueStore<Proposal | null>(null))
  // A sound dropped on a loop it is longer than: a window in the middle of the page asks whether to make the loop as long (`loop-offer.ts`).
  // The offer is up for one stroke, held beside the arrangement like the ghosts, and worked out from the stroke as
  // it stands now, so it goes by itself when the stroke is moved, trimmed or erased, or the piece is made longer.
  const [loopOffers] = useState(() => new LoopOffers())
  const loopOfferId = useSyncExternalStore(
    useCallback((listener: () => void) => loopOffers.onChange(listener), [loopOffers]),
    () => loopOffers.strokeId,
  )
  const pieceSpan = useMemo(
    () => ({ bars, bpm, barBeats: barBeatsOf(pieceTime.signature) }),
    [bars, bpm, pieceTime.signature],
  )
  const loopOffer = useMemo(
    () => (loopOfferId === null ? null : loopOffers.standing(regions, pieceSpan)),
    [loopOffers, loopOfferId, regions, pieceSpan],
  )
  // A stroke given its length by hand is not asked about again, should it come to end at the loop's end later.
  useEffect(() => loopOffers.settle(regions, pieceSpan), [loopOffers, loopOfferId, regions, pieceSpan])
  /** A click of the brush laid a whole sound: asked about as a drop is. A stroke the brush was dragged over is as long as it was drawn. */
  const askLoopOffer = useCallback((id: string) => loopOffers.ask(id), [loopOffers])
  /** Extend the loop, or Keep the loop: the window's two presses, and what an agent's answer calls. */
  const answerLoop = useCallback(
    (extend: boolean) => void answerLoopOffer(loopOffers, arrangement, extend),
    [arrangement, loopOffers],
  )
  // What has been recorded from the live input, kept in this browser. The
  // takes the piece, its cues and the made sounds name hold their numbers, audio or not.
  const namedTakes = useMemo(
    () => [...new Set([...takesNamed(sounds, madeLibrary.sounds, performSet.cues), ...madeLibrary.instruments.map((instrument) => instrument.take)])],
    [sounds, madeLibrary.sounds, madeLibrary.instruments, performSet.cues],
  )
  const takes = useTakes(namedTakes)
  // Signing in, and the sessions saved to the account: the one on the field
  // is still kept in this browser, as it is with nobody signed in.
  const saved = useSavedSessions({
    server: sessionServer ?? desktopAccount.server,
    reachable: hosted || desktopAccount.reachable,
    files: sessionFiles,
    account: hosted ? (servedAccount ?? null) : desktopAccount.account,
    arrangement,
    made,
    takes,
    storage: browserStorage(),
    swap: swapArrangement,
    // What each plug-in holds besides its knobs is read into the arrangement first.
    beforeSave: async () => void (await engineRef.current?.capturePluginState()),
    // The library and the agent are the account's: the server hands the page its props again.
    // The desktop app asks its shell who is signed in now.
    onAccountChange: () => (hosted ? router.reload() : desktopAccount.look()),
    // A session file carries the audio files of its Local and Library sounds: each is read from where the
    // browser lists it now, and one a file brings is decoded where every sample is, on the engine.
    soundFiles: {
      listed: (sampleId) => library.get(sampleId) ?? null,
      decode: (bytes) => decodeSoundFile(bytes, engineRef.current?.context),
    },
    station: stationSwitches.sessions,
    // The piece the browser keeps is marked as the one a link to someone else's piece goes with.
    setStoredMark,
  })
  const [sessionPanel, setSessionPanel] = useState<SessionPanel | null>(null)
  const [sessionError, setSessionError] = useState<string | null>(null)
  // A session file about to be opened over changes that were not saved: the Open panel asks first.
  // `path` is absent for a file still to be picked.
  const [fileAsk, setFileAsk] = useState<{ path?: string } | null>(null)
  useEffect(() => {
    if (sessionPanel !== 'open') setFileAsk(null)
  }, [sessionPanel])
  // The account has a newer save of the session on the field than the one it started from: the panel asks which stays.
  const newerSaveId = saved.newer ? `${saved.newer.theirs.id}:${saved.newer.theirs.revision}` : null
  useEffect(() => {
    if (newerSaveId !== null) setSessionPanel('newer')
    else setSessionPanel((panel) => (panel === 'newer' ? null : panel))
  }, [newerSaveId])
  // The session just opened carries sounds that could not be read here: the panel says which and why.
  useSilentSoundsPanel(saved.silent, setSessionPanel)
  // The piece on the field is no longer shared with the account: Save asks under what name it is kept.
  useShareEndedPanel(saved.ended, setSessionPanel)
  // A piece someone shared with the account that it has not opened yet: said once, in the top bar.
  const sharedNote = useSharedNote(saved.unopened)
  // Back at the window after a while away: the session may have been saved from another machine meanwhile.
  // Nothing is opened by itself while the app is in use; a newer save is asked about.
  const syncSession = saved.sync
  useEffect(() => {
    let last = 0
    const look = () => {
      if (document.visibilityState !== 'visible' || Date.now() - last < 30_000) return
      last = Date.now()
      if (!hosted) desktopAccount.look()
      void syncSession()
      // A sound added to the library on another machine is listed here now.
      refreshLibrary()
    }
    window.addEventListener('focus', look)
    document.addEventListener('visibilitychange', look)
    return () => {
      window.removeEventListener('focus', look)
      document.removeEventListener('visibilitychange', look)
    }
  }, [syncSession, hosted, desktopAccount.look, refreshLibrary])
  // The agent's model is reached through the account: signed out, the window says so.
  const signedIn = saved.account !== null
  useEffect(() => setLibrarySignedIn(signedIn), [signedIn])
  // The desktop app has no server: its shell asks the model, with a key it found on this machine.
  // Signed in to the account there, the shell can give the account that key to keep.
  const agentKey = useAgentKey(findDesktopAgent, signedIn)
  // The Rails app asks with the key the account keeps, or else the server's: signed in, a person gives the account theirs here.
  const [accountKeyServer] = useState(() => (agentServer !== undefined ? railsAccountKeyServer() : null))
  const accountKey = useAccountKey({ served: agentServer, server: accountKeyServer, signedIn })
  const servedAgent = accountKey.agent
  // The account's name and, for the site's owner, the invitations: a page of the site asks the Rails app itself, the desktop app through its shell.
  const [accountServers] = useState(() => {
    if (hosted) return { name: railsAccountNameServer(), invitations: railsInvitationServer() }
    if (!desktopAccountShell) return null
    const send = desktopSend(desktopAccountShell)
    return { name: railsAccountNameServer(send), invitations: railsInvitationServer(send) }
  })
  const accountName = useAccountName({
    account: saved.account,
    server: accountServers?.name ?? null,
    // The page's props, or the shell, are told the name too.
    onSaved: () => (hosted ? router.reload({ only: ['account'] }) : desktopAccount.look()),
  })
  const invitations = useInvitations({ account: saved.account, server: accountServers?.invitations ?? null })
  const agentAccess = useMemo<AgentServer | null>(
    () =>
      servedAgent
        ? {
            available: servedAgent.available && signedIn,
            model: servedAgent.model,
            signedOut: !signedIn,
            ...(accountKey.key ? { ownKey: accountKey.key } : {}),
          }
        : agentKey.server,
    [servedAgent, accountKey.key, agentKey.server, signedIn],
  )
  const agent = useAgent({ server: agentAccess, storage: browserStorage(), send: agentKey.send })
  // The browser's Make row: a few words, and the agent makes a sample, an instrument preset or an effect preset.
  const [madeInWords, setMadeInWords] = useState<MadeThing | null>(null)
  const make = useMake({ agent: agent.window, mode: browserView.mode, onMade: setMadeInWords })
  // One row, at the head of whichever list shows: it makes what that list keeps.
  const makeRow = <MakeRow make={make} />
  // Its list picks what was made once: on another list it is let go, so coming back picks nothing.
  useEffect(() => setMadeInWords(null), [browserView.mode])
  // Sketches: sounds drawn on the field before they exist. Held beside the
  // arrangement as the proposals are, until a sound fills one and it is a stroke.
  const [sketches] = useState(() => new Sketches())
  const sketchFill = useSketchFill({ sketches, agent: agent.window, host: agent.host, loopSec: LOOP_LENGTH_SEC })
  // Find's way to the agent: what is typed there and is no command's name goes to it, whether its
  // window shows or not, and the status bar says what came of it.
  const findAsk = useFindAsk({ agent: agent.window, editMark: arrangement.editMark })
  // New sounds from the browser's Generate row, and the key of the piece as
  // the key its generated and factory sounds are in.
  // Sounds are loaded and rendered through here; it is set up further down, so it is reached through a ref.
  const sampleLoadingRef = useRef<SampleLoading | null>(null)
  const generate = useGenerate(
    scale,
    madeLibrary.sounds,
    agent.host,
    (sound, shift, signal, tempo, keyTuning) =>
      // A factory sound that follows the key, the tempo or the tuning is rendered where every other is: off the page's thread, and kept.
      sampleLoadingRef.current
        ?.renders()
        ?.audio(soundJob(sound, shift, tempo, keyTuning), 'now', signal),
    bpm,
    tuning,
  )
  const factoryItems = generate.factoryItems
  const bankItems = generate.bankItems
  // On a remote the sounds are what the main station can play, in place of this page's own lists. Null where the station plays.
  const remoteSounds = useRemoteSounds({ presses: remotePresses, say: stationSay.say, arrangement, factory: factoryItems, library: samples })
  // An agent that is not in the app at all comes in over the local bridge.
  const outsideAgent = useOutsideAgent({ host: agent.host, storage: browserStorage() })
  // Where the sound goes out and the buffer its device is asked for: this machine's, not the piece's.
  const audioOutput = useAudioOutput({ engineRef, storage: browserStorage() })
  // The engine starts with the page; `started` flips once it exists.
  const {
    started,
    status: audioStatus,
    error: startError,
    retry: retryAudio,
  } = useAudioStart({
    engineRef,
    document: arrangement.document,
    played: playedDocument,
    devices: pluginDevices,
    output: audioOutput.open,
    onEngine: adoptAudio,
    onEngineGone: releaseAudio,
    // Off while this station is a remote, and on a browser remembered as one until it knows what it is.
    on: useValue(stationSwitches.engine),
  })
  const [shortcutsOpen, setShortcutsOpen] = useState(false)
  // Find: the list of everything the app does, over the field.
  const [paletteOpen, setPaletteOpen] = useState(false)
  const [settingsOpen, setSettingsOpen] = useState(false)
  /** The section the settings were last asked to open at; a new object each time, so the same one can be asked for again. */
  const [settingsAt, setSettingsAt] = useState<{ section: SettingsSection } | null>(null)
  // What the header's CPU and memory cell reads; the agent's tool reads the same figures.
  const [performanceOpen, setPerformanceOpen] = useState(false)
  const [performanceMonitor] = useState(
    () =>
      new PerformanceMonitor({
        engine: () => {
          const live = engineRef.current
          return live && { stats: live.engine.stats, samples: live.engine.samples, context: live.context }
        },
        desktop: desktopMetricsSource(),
        heapBytes: browserHeapBytes,
        watchPressure: watchBrowserPressure,
      }),
  )
  // The Local sounds: the files of the folders added under Local (local-folders.ts), and in the
  // desktop app those of the folder it watches for voice memos (watched-folder.ts), which come first.
  const localFolders = useLocalFolders()
  const pieceFolders = usePieceFolders()
  const [activePieceKey, setActivePieceKey] = useState<string | null>(null)
  const [addedSounds, setAddedSounds] = useState<ReadonlyMap<string, readonly SampleItem[]>>(NO_ADDED_SOUNDS)
  // Those of the folders listed now: a folder taken off the list takes its sounds with it in the same render.
  const openedSamples = useMemo(() => listedSounds(localFolders.folders, addedSounds), [localFolders.folders, addedSounds])
  const [localTags, setLocalTags] = useState<TagsById>(NO_TAGS)
  const watchedFolder = useWatchedFolder()
  const [watchedSounds, setWatchedSounds] = useState<SampleItem[]>([])
  // The id each file of those folders has here, by its key, and which of the recordings are long.
  const watchedIdsRef = useRef<ReadonlyMap<string, number>>(new Map())
  // The name of the folder added that each of those sounds is a file of, by its id: none for a recording or a file picked by itself.
  const localFolderOfRef = useRef<ReadonlyMap<number, string>>(new Map())
  const longRecordingsRef = useRef<ReadonlySet<number>>(new Set())
  const localSamples = useMemo(() => [...watchedSounds, ...openedSamples], [watchedSounds, openedSamples])
  // In a desktop app that has an updater: which copy this is and whether the site has a newer one (app-update.ts).
  const appUpdate = useAppUpdate()
  // What the Mac allows the app, in the Mac app: the microphone, and the folders a Mac keeps apps out of.
  const appPrivacy = useAppPrivacy()
  const [sampleInfo, setSampleInfo] = useState<ReadonlyMap<number, SampleInfo>>(new Map())
  // What is drawn of each sound. On a remote nothing is decoded here: it is what the main station says its sounds look like.
  const shownInfo = remoteSounds ? remoteSounds.looks : sampleInfo
  // Why each sound that could not be read has no audio: its row in the browser says so.
  const [sampleFaults, setSampleFaults] = useState<SampleFaults>(NO_FAULTS)
  // Focus mode: the field alone, with the hand under it. On where the screen is touched, until it is switched by hand.
  const focus = useFocusMode(browserStorage())
  // Which of its two bars focus mode has under the field: the hand to draw with, or the perform bar.
  const [focusBar, setFocusBar] = useState<FocusBar>(() =>
    readStoredSwitch(browserStorage(), FOCUS_PERFORM_STORAGE_KEY) ? 'perform' : 'hand',
  )
  // It is where the drawing is done: the page that opens in it opens with the brush.
  const [tool, setTool] = useState<PaintTool>(() => (focus.on ? 'paint' : 'select'))
  // What the pointer is over on the field, for the status bar's hint line. Kept outside the page's state: a pointer that
  // crosses the field goes over many strokes, and only that line has anything to say of it.
  const [strokeHover] = useState(() => createValueStore<StrokeHover | null>(null))
  // Every sound there is to paint with, by id, as it is listed now.
  const ownLibrary = useMemo(
    () =>
      new Map(
        [...factoryItems, ...madeSamples, ...samples, ...localSamples, ...takes.takes].map((sample) => [
          sample.id,
          sample,
        ]),
      ),
    [factoryItems, madeSamples, samples, localSamples, takes.takes],
  )
  // On a remote, the sounds a remote lists: there a number of this browser's own made sounds, takes and files names another sound, one of the piece.
  const library: ReadonlyMap<number, SampleItem> = useMemo(
    () => (remoteSounds ? new Map(remoteSounds.listed.map((sample) => [sample.id, sample])) : ownLibrary),
    [remoteSounds, ownLibrary],
  )
  const [brushPick, setBrushSample] = useState<SampleItem | null>(null)
  // The brush as its sound is now: one that was made again in another key goes by its new name.
  const brushSample = useMemo(
    () => (brushPick ? (library.get(brushPick.id) ?? brushPick) : null),
    [brushPick, library],
  )
  const [brushRows, setBrushRows] = useState(DEFAULT_STROKE_ROWS)
  // A brush the other side does not have is put down as the station enters control mode, and as it leaves.
  useRemoteBrush(remoteSounds, (stays) => setBrushSample((brush) => (brush && !stays(brush.id) ? null : brush)))
  // The hand: five sounds to draw with in focus mode, dealt by lot from the
  // sounds the page makes itself and has ready: the bank's and the made ones.
  // Every other sound is listed with no kind: it is never dealt, and stays in
  // a slot an agent put it in. The packs' sounds are among those, since one
  // is rendered only when it is asked for and a deal should play at once.
  const ownHandSounds: readonly HandSound[] = useMemo(
    () => [
      ...[...bankItems, ...madeSamples].map(({ id, name, url, kind, durationSec, description }) => ({
        id,
        name,
        url,
        kind,
        durationSec,
        description,
      })),
      ...[...factoryItems.slice(bankItems.length), ...samples, ...localSamples, ...takes.takes].map(
        ({ id, name, url }) => ({ id, name, url, kind: null }),
      ),
    ],
    [bankItems, factoryItems, madeSamples, samples, localSamples, takes.takes],
  )
  // On a remote the hand is dealt from what the main station can play.
  const handSounds = remoteSounds?.hand ?? ownHandSounds
  const [ownHand] = useState(() => {
    const dealt = new Hand(browserStorage())
    dealt.setSounds(handSounds)
    return dealt
  })
  // On a remote the hand is one of that stay: the station's own with the slots the main station cannot play
  // dealt again. The station's own is kept as it is, and is the hand again when it plays.
  const hand = useRemoteHand(ownHand, remoteSounds)
  const handState = useSyncExternalStore(
    useCallback((listener: () => void) => hand.onChange(listener), [hand]),
    () => hand.snapshot,
  )
  useEffect(() => hand.setSounds(handSounds), [hand, handSounds])
  // A sound keeps the colour it was first given: the arrangement remembers
  // the ones it uses, and a brush picked but not yet painted holds its own here.
  const [pickedColours, setPickedColours] = useState<ReadonlyMap<number, number>>(new Map())
  const brushColours: ReadonlyMap<number, number> = useMemo(() => {
    const colours = new Map(pickedColours)
    for (const sound of sounds) if (sound.colour !== null) colours.set(sound.sampleId, sound.colour)
    return colours
  }, [pickedColours, sounds])
  const brushColoursRef = useRef(brushColours)
  brushColoursRef.current = brushColours
  // Performing: scenes, the sounds that are in, three dials and cues, played
  // on top of the piece and never written to it (`perform.ts`).
  const kindOfSound = useCallback(
    (sampleId: number) => shownInfo.get(sampleId)?.analysis?.kind ?? null,
    [shownInfo],
  )
  const mapSurfaces = useMemo(() => [surface, keySurface, voiceSurface], [surface, keySurface, voiceSurface])
  // A merge or a split of two channels gives the effects that change strip ids of their own: what a key or a
  // controller was mapped to on one of them follows it there, and back on an undo.
  useEffect(() => followMovedDevices(arrangement.document, mapSurfaces), [arrangement, mapSurfaces])
  // A button that works while it is held (Freeze) is let go when the key, the pad or the pedal it was given
  // comes up: the surfaces only tell of the press.
  useEffect(() => {
    const holds = followHeldActions(mapSurfaces, (id) => heldActionRef.current(id))
    // A key that is down when the window stops hearing the keys never says that it came up.
    const blurred = () => holds.liftAll(keySurface)
    window.addEventListener('blur', blurred)
    return () => {
      window.removeEventListener('blur', blurred)
      holds.stop()
    }
  }, [mapSurfaces, keySurface])
  const perform = usePerform({
    arrangement,
    engineRef,
    started,
    sounds,
    colours: brushColours,
    kindOf: kindOfSound,
    surfaces: mapSurfaces,
    main: remotePresses.rig,
  })
  // The sounds nothing is heard of in the performance: their strokes are drawn faint.
  const silentSounds = useMemo(
    () => new Set(perform.silent.split(' ').map(trackSound).filter((id) => id !== null)),
    [perform.silent],
  )
  // What is selected on the field: one stroke, or with Shift several (`stroke-selection.ts`). The one picked last
  // is the stroke the toolbar, the handles and the Strokes channel are about.
  const [selection, setSelection] = useState<StrokeSelection>(NO_SELECTION)
  // Every stroke of the selection that is on the field, in the order picked: what Merge, Delete, Mute, Reverse and Quantize work on.
  const chosen = useMemo(() => selectedStrokes(selection, regions), [selection, regions])
  // The last of them: where the stroke picked last has left the field and others have not, the one picked before it.
  const selectedId = leadId(selection, chosen)
  /** One stroke selected by itself, or none: a plain press, a paste, a stroke just laid. The others selected with it are let go. */
  const setSelectedId = useCallback((next: string | null | ((previous: string | null) => string | null)) => {
    setSelection((previous) => {
      const id = typeof next === 'function' ? next(previous.id) : next
      return id === previous.id && previous.also.length === 0 ? previous : selectOnly(id)
    })
  }, [])
  // A part of strokes that is selected (`stroke-range.ts`): the time between two places, on the strokes it was
  // dragged across. Its strokes are the selection, and any other selection lets
  // go of it. What works on a stroke then works on the part of it.
  // It is held with where its strokes lay when it was made (`rangeStamp`): an undo, or an edit by an agent or
  // another station, that moves or trims one of them lets go of it, so it never lies over other audio.
  const [rangeHeld, setRangeHeld] = useState<{ range: StrokeRange; stamp: string } | null>(null)
  const range = useMemo(
    () => (rangeHeld && rangeStamp(rangeHeld.range, regions) === rangeHeld.stamp ? rangeOfSelection(rangeHeld.range, chosen, regions) : null),
    [rangeHeld, chosen, regions],
  )
  useEffect(() => {
    // What is held and is no part any more is let go of: only that one, never a part selected since.
    if (rangeHeld !== null && range === null) setRangeHeld((held) => (held === rangeHeld ? null : held))
  }, [rangeHeld, range])
  /** A part is selected, on these strokes, which are then the selection. With null the part is let go of and the strokes stay selected. */
  const holdRange = useCallback(
    (next: StrokeRange | null) => {
      setRangeHeld(next && { range: next, stamp: rangeStamp(next, arrangement.strokes) })
      if (next) setSelection(selectAll(next.ids))
    },
    [arrangement],
  )
  // The marker picked in its lane: the arrows, Delete and Rename are about it while it is.
  const [pickedMarkerId, setPickedMarkerId] = useState<string | null>(null)
  const [renamingMarkerId, setRenamingMarkerId] = useState<string | null>(null)
  const [scheme, setScheme] = useState<Scheme>(() => readStoredScheme(browserStorage()))
  // How the effects and the instruments are drawn: as boxes photographed from above (Studio), or flat.
  const [plateLook, setPlateLook] = useState<PlateLook>(() => readStoredPlateLook(browserStorage()))
  // What they are really drawn in: flat where Studio is picked and this browser has no WebGL to draw it with.
  // The kit is only asked whether it can while Studio is picked, so Flat never builds a shader.
  const platesDrawn = plateLookDrawn(plateLook, useStudioLook(plateLook))
  // How large a touch screen draws the page: a phone starts a quarter larger, for a finger.
  const displaySize = useDisplaySize(browserStorage())
  // How far the timeline is zoomed in, and whether it follows the playhead.
  // The zoom is kept outside the page's state: a step of the wheel renders the field and the cells that say it, and not the page.
  const [zoom] = useState(() => createValueStore(readStoredZoom(browserStorage())))
  // The grid of a piece read by tempo: this browser's, like the zoom. The field reads it from `audio/tempo.ts`, which is told here.
  const [grid, setGrid] = useState<FieldGrid>(() => {
    const kept = readStoredGrid(browserStorage())
    setFieldGrid(kept)
    return kept
  })
  // The click, kept the same way.
  const [click, setClick] = useState(() => readStoredClick(browserStorage()))
  const [follow, setFollow] = useState(() => readStoredFollow(browserStorage()))
  // Following waits once the view is scrolled by hand or a stroke is edited while it plays.
  const [followHeld, setFollowHeld] = useState(false)
  // Whether a click on a row of the browser plays it as well as picking it.
  const [previewMode, setPreviewMode] = useState(() => readStoredPreviewMode(browserStorage()))
  // How loud the browser's previews are, in dB: the fader at the foot of its pane.
  const [previewVolume, setPreviewVolume] = useState(() => readStoredPreviewVolume(browserStorage()))
  // Whether the computer's letter keys play notes or are shortcuts (on N, as M is the mixer).
  const [computerKeys, setComputerKeys] = useState(() => readStoredComputerKeys(browserStorage()))
  // The pencil: on, a pen paints whatever tool is picked and a finger selects, once a pen has been seen.
  const [pencil, setPencil] = useState(() => readStoredPencil(browserStorage()))
  const penSeen = usePenSeen()
  // How far each new stroke of a factory sound is from the sound, in per cent (stroke-variants.ts).
  const [vary, setVary] = useState(() => storedVary(browserStorage()))
  const [instrumentId, setInstrumentId] = useState(BUILT_IN_INSTRUMENT)
  const [instrumentLoadingId, setInstrumentLoadingId] = useState<string | null>(null)
  const [instrumentError, setInstrumentError] = useState<string | null>(null)
  // What the last delete of an instrument of the person's own, or the last opening of its sounds, had to say: the line under the preset list.
  const [instrumentNotice, setInstrumentNotice] = useState<string | null>(null)
  // Every instrument pick takes a turn, so an older one it took over from leaves the state alone.
  const instrumentPicksRef = useRef<PickTurns | null>(null)
  instrumentPicksRef.current ??= createPickTurns()
  const instrumentPicks = instrumentPicksRef.current
  const [exportOpen, setExportOpen] = useState(false)
  // What the account's kept exports do with an export that was just written; set where they are, further down.
  const keepExportRef = useRef<(result: ExportResult) => void>(() => {})
  const forgetKeptRef = useRef<() => void>(() => {})
  // How many passes of the loop an export holds.
  const [keptExportPasses, setExportPasses] = useState(() => readStoredExportPasses(browserStorage()))
  // A long piece has room for fewer passes in one export: the panel shows what an export would hold.
  const exportPasses = clampExportPasses(keptExportPasses)
  // The kind of file an export writes, its shape and its fade; with the passes, what the panel is set to.
  const [exportChoices, setExportChoices] = useState(() => readStoredExportChoices(browserStorage()))
  // The desktop app's plug-in host; null in a browser tab.
  const { host: pluginHost, state: pluginState } = usePluginHost(browserStorage())
  // The way to the Mac app, for a browser tab only: the app itself, known by its plug-in host or its bridge, offers none.
  const macApp = macAppDownload(desktopApp, pluginHost !== null || outsideAgent.desktop)
  // What the CPU panel calls a kind of device: the engine lists them by id.
  const pluginList = pluginState?.plugins
  const deviceName = useCallback(
    (deviceId: string) =>
      describeFactoryDevice(deviceId)?.name ??
      pluginList?.find((plugin) => nativeDeviceId(plugin.id) === deviceId)?.name ??
      deviceId,
    [pluginList],
  )
  // The hosted reverbs a new piece can start in: none in a browser tab.
  const startPlugins = useStartPlugins(pluginList, started ? engineRef.current : null, browserStorage())
  // The piece the app opened on was drawn before the host had said which
  // plug-ins are here: once it has, it can still land on a hosted reverb.
  const hostListIn = pluginState ? pluginState.status === 'ready' || pluginState.status === 'scanning' : false
  useOpeningStart({ arrangement, drawnAtOpen, hostListIn, startPlugins })
  // Every key and MIDI note reaches the instrument through this router, which
  // snaps it to the scale lock and holds it while the latch is on. A null
  // gain becomes the level the instrument under the keys wants, or a chord
  // note's share of it. It is told which instrument that is: a new one takes
  // notes before the graph has caught up and the page hands over to it.
  // Grains takes a key for its pitch while its grains sound: such a key does not play the instrument.
  const grainKey = useRef<((note: number, tuned: number) => boolean) | null>(null)
  const grainKeysDown = useRef(new Set<number>())
  // Answer hears what is played while its answer has the floor; the keys that are down, by the note each plays.
  const answerHeard = useRef<((note: number, down: boolean) => void) | null>(null)
  const keysDown = useRef(new Map<number, number>())
  // The visuals see a note played on the keys (`use-visuals.ts`, made further down).
  const visualNote = useRef<(gain: number) => void>(() => {})
  const [noteRouter] = useState(
    () =>
      new NoteRouter({
        noteOn: (noteId, frequency, gain, share) => {
          // A key is the key it is, wherever its tuning puts it; a sung note is the key nearest where it was sung.
          const exact = hzToMidi(frequency)
          const played = noteId < TUNED_NOTE_BASE ? noteId : Math.round(exact)
          if (grainKey.current?.(played, exact)) {
            grainKeysDown.current.add(noteId)
            return
          }
          answerHeard.current?.(played, true)
          keysDown.current.set(noteId, played)
          visualNote.current(gain ?? 0.7)
          // On a remote the key goes down on the main station, at that instrument's own level unless it came with one.
          // A sung note has a name no key has: there it is the key nearest to where it was sung.
          if (remotePresses.noteOn(noteId >= TUNED_NOTE_BASE ? played : noteId, gain)) return
          const engine = engineRef.current
          engine?.noteOn(noteId, frequency, gain ?? engine.keyGain * share)
        },
        noteOff: (noteId) => {
          // A key that set the pitch of the grains played nothing: there is nothing to let go.
          if (grainKeysDown.current.delete(noteId)) return
          const played = keysDown.current.get(noteId)
          if (played !== undefined) {
            keysDown.current.delete(noteId)
            answerHeard.current?.(played, false)
          }
          // A key that went down on the main station comes up there.
          const there = noteId >= TUNED_NOTE_BASE && played !== undefined ? played : noteId
          if (!remotePresses.noteOff(there)) engineRef.current?.noteOff(noteId)
        },
        instrument: () => engineRef.current?.synth.device ?? null,
      }),
  )
  const [latch, setLatch] = useState(false)
  // The key itself is the arrangement's: saved with it, and the chords are in it.
  const [scaleOn, setScaleOn] = useState(false)
  const [latched, setLatched] = useState<readonly number[]>([])
  useEffect(
    () => noteRouter.onLatchedChange(() => setLatched(noteRouter.latched)),
    [noteRouter],
  )
  useEffect(() => {
    // A kit's keys are drums, not pitches: snapped to a scale, the drums on the keys outside it could not be played.
    noteRouter.lock = scaleOn && !isKitInstrument(instrumentId) ? scale : null
  }, [noteRouter, scaleOn, scale, instrumentId])
  useEffect(() => {
    noteRouter.latch = latch
  }, [noteRouter, latch])
  // Each voice is tuned as it starts, against the chord the loop plays at that moment. Assigned as the
  // render happens, so a key pressed right after a change of tuning hears it.
  const chordRootRef = useRef<() => number | null>(() => null)
  noteRouter.tuning = () => keysTuning(instrumentId, tuning, scale.root, chordRootRef.current())
  // Generated chords play the same instrument through the same router, in the
  // scale bar's key, and in time with the timeline while it runs. The loop is
  // the arrangement's, so a chord swapped is saved and undone like a stroke.
  const chords = useChords({
    setup: chordSetup,
    scale,
    seed,
    onSetupChange: (next, label) => arrangement.setChords(next, label),
    canPlay: () => engineRef.current !== null,
    now: () => engineRef.current?.context.currentTime ?? 0,
    timeline: (clock) => {
      const engine = engineRef.current
      return engine ? timelineSeconds(engine.engine.transport, clock) : null
    },
    speed: () => engineRef.current?.speed ?? 1,
    noteOn: (note, share, again) => noteRouter.start(note, share, note, 'app', again),
    noteOff: (note) => noteRouter.stop(note),
    main: remotePresses.chords,
  })
  chordRootRef.current = chords.chordRoot
  const theory = useTheory({
    arrangement,
    theory: theoryState,
    sounds,
    chords: chordSetup,
    chordsPlaying: chords.tools.playing,
    onSetChordsPlaying: chords.tools.onPlayingChange,
    seed,
    performRig: perform.rig,
    proposals,
    getAvailableSounds: () =>
      sounds.map((s) => ({
        id: s.sampleId,
        name: s.name,
        url: s.url,
        source: 'local' as const,
      })),
  })
  // An Ableton Push 2 or 3 plays and turns the page through the same
  // functions the agent's tools use, read off the page as it stands.
  const push = usePush({
    pageRef: agent.pageRef,
    chords: chords.tools,
    // The person's own hand: the page's pickers, not the agent's (which load in its name).
    hands: {
      changeInstrument: (id) => void changeInstrument(id),
      loadPreset: (preset) => void factory.loadPreset(preset),
      loadChain: (chain) => void factory.loadChain(chain),
    },
    storage: browserStorage(),
  })
  const nanokontrol = useNanokontrol({
    pageRef: agent.pageRef,
    storage: browserStorage(),
  })

  const {
    shellRef,
    barRef,
    layout,
    footSparePx,
    stripView,
    barView,
    setStripView,
    setPanes,
    agentPane,
    agentCols,
    setAgentPane,
    agentFits,
    infoView,
    setInfoView,
    setBrowserShown,
    barOpen,
    setBarOpen,
    randomizeOpen,
    setRandomizeOpen,
    focusMixer,
    setFocusMixer,
    menuOpen,
    setMenuOpen,
    dragging,
    startBrowserDrag,
    moveBrowserDrag,
    startDeviceDrag,
    moveDeviceDrag,
    startAgentDrag,
    moveAgentDrag,
    endDrag,
  } = useWorkstationPanes(browserStorage(), agent.window.open, focus.on)
  // The names of the transport's groups and the words on its buttons go before the top bar would take a row more.
  const transportWords = useTransportRoom(barRef, layout.menuBar, !layout.menuBar && !layout.focus)

  const fadesDrawnRef = useRef<ReadonlyMap<string, ClipFades>>(NO_FADES)
  const clipFades = useMemo(() => fadesCarriedOver(fadesDrawnRef.current, effectiveFades(regions)), [regions])
  fadesDrawnRef.current = clipFades
  // A marker an undo took away is no longer the one selected.
  const selectedMarker = useMemo(
    () => markers.find((marker) => marker.id === pickedMarkerId) ?? null,
    [markers, pickedMarkerId],
  )
  // One thing is selected at a time: picking a stroke lets go of the marker.
  useEffect(() => {
    if (selectedId !== null) setPickedMarkerId(null)
  }, [selectedId])
  const selected = useMemo(
    () => regions.find((region) => region.id === selectedId) ?? null,
    [regions, selectedId],
  )
  // The ones selected beside the stroke picked last: the field draws them selected too.
  const alsoSelected = useMemo(
    () => new Set(chosen.filter((stroke) => stroke.id !== selectedId).map((stroke) => stroke.id)),
    [chosen, selectedId],
  )
  const brush: Brush | null = useMemo(
    () =>
      brushSample
        ? { sampleId: brushSample.id, name: brushSample.name, url: brushSample.url, rows: brushRows }
        : null,
    [brushSample, brushRows],
  )

  // The channel the device strip shows; the browser's chains load onto it. `showChain` brings one
  // up in the bottom bar from anywhere else on the page, and `showInput` the Input tab.
  const {
    channel: deviceChannel,
    setChannel: setDeviceChannel,
    asked: chainAsked,
    showChain,
    showInput,
    showSettings,
  } = useShownChannel({ setStripView, setBarOpen, setRandomizeOpen })

  // The sound the strip's Sound channel edits: the selected stroke's, else the brush's. A sound merged into
  // another's channel has that one's strip and chain, so there it is the sound the channel is named after.
  const activeSound: ActiveSound | null = useMemo(() => {
    const sampleId = selected?.sampleId ?? brushSample?.id
    if (sampleId == null) return null
    const channel = sounds.find((sound) => sound.sampleId === sampleId)?.channel ?? sampleId
    const carrier = channel === sampleId ? null : sounds.find((sound) => sound.sampleId === channel)
    if (carrier) return { sampleId: channel, name: carrier.name, colour: brushColours.get(channel) ?? null }
    return {
      sampleId,
      name: selected?.name ?? brushSample?.name ?? `Sample ${sampleId}`,
      colour: brushColours.get(sampleId) ?? null,
    }
  }, [selected, brushSample, brushColours, sounds])

  // A preset's load is a pick like any other: it takes its own turn, and
  // once a later pick has taken over, its end leaves what that pick says is
  // loading alone.
  function presetInstrumentLoading(deviceId: string) {
    const latest = instrumentPicks.take()
    setInstrumentLoadingId(deviceId)
    return () => {
      if (latest()) setInstrumentLoadingId(null)
    }
  }

  // Presets and chains from the browser: loaded onto the engine, or heard first beside it.
  const factory = useFactory({
    engineRef,
    started,
    channel: deviceChannel,
    onChannelChange: setDeviceChannel,
    sound: activeSound,
    onSoundNeeded: needSound,
    brushSampleId: brushSample?.id ?? null,
    instrumentBusy: instrumentLoadingId !== null,
    onInstrumentLoading: presetInstrumentLoading,
    onPresetLoaded: () => setInstrumentError(null),
    onPreviewStart: stopSample,
    // Previews render where sounds do; the loader is set up further down, so it is reached through a ref.
    renders: () => sampleLoadingRef.current?.renders() ?? null,
    audioKey: (sampleId) => sampleLoadingRef.current?.audioKey(sampleId) ?? null,
  })

  // An effect picked in the browser's Effects list goes after the effects of
  // the channel shown, and the bottom bar turns to that chain to show it: once
  // it is there, so an effect that was refused or could not be made leaves the
  // bar as it was. The chain brings it into view however long it took to make
  // (`useRevealAdded` goes by the piece's own word that an effect was added).
  async function addBrowserEffect(effect: PatchDevice) {
    if (await factory.addEffect(effect)) showChain(deviceChannel)
  }

  const failedLoadsRef = useRef(new Set<string>())
  const localSamplesRef = useRef(localSamples)
  localSamplesRef.current = localSamples
  // The two lists apart: a recording is a sound of the piece by the watched folder's own rule, a file of an added folder by
  // its name, or by the bare name a file input gave it before folders were a tree.
  const addedNamesRef = useRef<readonly LocalFileName[]>([])
  const localListsRef = useRef({ opened: addedNamesRef.current, watched: watchedSounds })
  localListsRef.current = { opened: addedNamesRef.current, watched: watchedSounds }

  // The variants the piece's strokes play (stroke-variants.ts), each with where its audio comes from.
  const pieceVariants = useMemo(() => {
    const urls = new Map<number, string>()
    for (const stroke of regions) {
      // The variant it plays, for a stroke that takes chords in turn (stroke-chords.ts) the one of each chord, and for
      // one played a way (stroke-ways.ts) each pass of the way, in the order of their first places.
      for (const id of strokeAudioIds(stroke)) {
        const audio = id === stroke.sampleId || urls.has(id) ? null : strokeAudio(stroke, id)
        if (audio) urls.set(id, audio.url)
      }
    }
    return urls
  }, [regions])
  const pieceVariantsRef = useRef(pieceVariants)
  pieceVariantsRef.current = pieceVariants
  // The variant made ready for the next stroke of a sound, by the sound's sample id.
  const preparedVariantsRef = useRef(new Map<number, number>())
  const varyRef = useRef(vary)
  varyRef.current = vary

  // Where a sound's audio comes from now: the library as it is today, else
  // where it was first fetched from. A local file has no address until its
  // folder is opened again.
  const sampleUrl = useCallback(
    (sampleId: number): string | null =>
      library.get(sampleId)?.url ||
      sounds.find((sound) => sound.sampleId === sampleId)?.url ||
      // A variant a stroke plays is in no list: its id says which sound it is a variant of. Nor is a pass of a way,
      // whose url is kept beside its id.
      (isVariantSampleId(sampleId) ? factorySample(sampleId)?.url : isWayTakeSampleId(sampleId) ? wayTakeUrlOf(sampleId) : undefined) ||
      null,
    [library, sounds],
  )
  // Local sounds the arrangement uses: a file of the same name takes its place when its folder is listed,
  // and where the piece says which folder the sound is from, a file of that folder.
  const knownLocalSounds = useMemo(
    () =>
      sounds
        .filter((sound) => sound.local)
        .map((sound) => ({ id: sound.sampleId, name: sound.name, folder: sound.folder ?? null })),
    [sounds],
  )

  // What is in the folders under Local becomes Local sounds: the recordings of the folder the
  // desktop app watches, then the files of each folder added. They are given their ids together,
  // so no two files share one: when a folder is listed, when a file arrives, goes or is written
  // again, and when a piece that knows one of them by name is opened.
  const watchedFiles = watchedFolder?.status?.files ?? NO_WATCHED_FILES
  const addedFolders = localFolders.folders
  useEffect(() => {
    const ids = watchedIds(
      [...watchedFiles, ...addedFolders.flatMap((folder) => folder.files)],
      watchedIdsRef.current,
      [],
      knownLocalSounds,
      // A sound waits for its own folder's file while nothing is known of that folder yet.
      awaitedFolders(addedFolders),
    )
    watchedIdsRef.current = ids
    localFolderOfRef.current = foldersBySound(addedFolders, ids)
    longRecordingsRef.current = new Set(
      watchedFiles.filter((file) => file.size >= LONG_RECORDING_BYTES).map((file) => ids.get(file.key) as number),
    )
    addedNamesRef.current = addedFolders.flatMap((folder) =>
      folder.files.flatMap((file) => (ids.has(file.key) ? [{ id: ids.get(file.key) as number, name: file.name, former: file.former }] : [])),
    )
    localListsRef.current = { ...localListsRef.current, opened: addedNamesRef.current }
    const recordings = watchedSamples(watchedFiles, ids)
    const added = new Map(addedFolders.map((folder) => [folder.id, folderSamples(folder.files, ids)]))
    if (!sameSamples(recordings, watchedSounds) || !sameFolderSamples(added, addedSounds)) changeLocalSounds(recordings, added)
    // The colour tags the Mac keeps on those files, where the shell reads them: by the sound each file is.
    const tags = tagsBySound([...watchedFiles, ...addedFolders.flatMap((folder) => folder.files)], ids)
    setLocalTags((held) => (sameTags(held, tags) ? held : tags))
  }, [watchedFiles, addedFolders, knownLocalSounds])
  // Those folders as the pane draws them: the one for voice memos, which the desktop app always has, then the ones added.
  const localFolderViews = useMemo(() => {
    const views: LocalFolderView[] = []
    if (watchedFolder) {
      const { status } = watchedFolder
      views.push({
        id: MEMOS_FOLDER_ID,
        kind: 'memos',
        name: status?.folder?.name ?? null,
        path: status?.folder?.path ?? null,
        samples: watchedSounds,
        error: watchedFolder.note ?? status?.error ?? null,
        more: status?.more ?? 0,
        asks: false,
        reading: status === null,
        again: false,
      })
    }
    for (const { id, name, path, error, more, asks, reading, again } of addedFolders) {
      views.push({ id, kind: 'added', name, path, samples: addedSounds.get(id) ?? [], error, more, asks, reading, again })
    }
    return views
  }, [watchedFolder, watchedSounds, addedFolders, addedSounds])
  const localFoldersPane = useMemo<LocalFoldersPane>(
    () => ({
      folders: localFolderViews,
      way: localFolders.way,
      kept: localFolders.kept,
      busy: localFolders.busy,
      note: localFolders.note,
      add: localFolders.add,
      addFiles: localFolders.addFiles,
      remove: (id) => void localFolders.remove(id),
      allow: (id) => void localFolders.allow(id),
      look: (id) => void localFolders.look(id),
      chooseMemos: watchedFolder ? () => void watchedFolder.choose() : undefined,
      tags: localTags,
    }),
    [localFolderViews, localFolders, watchedFolder, localTags],
  )

  // Ableton Link, in the desktop app: the plug-in host is the peer, and the
  // field follows the session it is in. What Link asks of the page it asks
  // through these two, which are filled in further down.
  const changeTempoRef = useRef<(bpm: number, from: 'here' | 'session') => number>(() => arrangement.bpm)
  const changeTransportRef = useRef<(next: TransportState) => void>(() => {})
  const {
    link,
    ref: linkRef,
    state: linkPresence,
  } = useLink({
    host: pluginHost,
    hostState: pluginState,
    storage: browserStorage(),
    field: {
      engine: () => {
        const engine = engineRef.current
        return engine
          ? {
              transport: engine.engine.transport,
              context: engine.context,
              master: engine.engine.master,
              masterLatencySec: () => engine.masterLatencySec(),
            }
          : null
      },
      bpm: () => arrangement.bpm,
      setTempo: (next) => void changeTempoRef.current(next, 'session'),
      setPlaying: (playing) => changeTransportRef.current(playing ? 'playing' : 'stopped'),
    },
    // The piece on a remote's field is the main station's: a Link session of this machine sets neither its tempo nor its timeline.
    remote: () => stationSwitches.arrangement.follows.get(),
  })

  // The live input's capture: its device, its channels and the latency around
  // it. A channel another program sends over Link is a device too, so this
  // comes after Link: where the plug-in host can receive, its channels are on offer.
  const linkCanReceive = linkPresence?.canReceive ?? false
  const linkChannels = linkCanReceive && linkPresence ? linkPresence.channels : NO_LINK_CHANNELS
  const input = useLiveInput({
    engineRef,
    started,
    storage: browserStorage(),
    outputId: audioOutput.activeId,
    link: { sync: link, channels: linkChannels, hosted: pluginHost !== null },
  })
  // A second device beside the first, opened and closed with it: two captures on the one Mic channel.
  const secondInput = useSecondInput({
    engineRef,
    storage: browserStorage(),
    first: { enabled: input.capture.enabled, deviceId: input.capture.deviceId },
    devices: input.devices,
    refreshDevices: input.refreshDevices,
  })
  // A channel that appears on Link is said in the top bar too, with a press that takes it as the input.
  const linkOffers = useLinkOffers(linkChannels, input.capture.kind === 'link' ? input.capture.deviceId : null)
  const linkOfferIds = useMemo(() => linkOffers.showing.map(linkInputId), [linkOffers.showing])
  // The context says where it plays once it runs, and a browser names its devices once the microphone is allowed.
  const refreshOutputs = audioOutput.refresh
  const inputOpen = input.capture.enabled
  useEffect(() => {
    if (started) void refreshOutputs()
  }, [started, inputOpen, refreshOutputs])

  const {
    transport,
    transportRef,
    playhead,
    playheadNow,
    pass,
    startSec,
    resetSchedule,
    adoptEngine,
    releaseEngine,
    retime,
    retimeSaid,
    // What is pressed on this station's own timeline: Play, a place for the playhead, the pass, the tape.
    ...ownTimeline
  } = useClipTransport({
    engineRef,
    started,
    loopEnabled,
    bars,
    barBeats: barBeatsOf(pieceTime.signature),
    playedFromSec: loopEnabled && brace ? brace.startSec : null,
    playedToSec: loopEnabled && brace ? brace.endSec : null,
    onPlay: stopAuditions,
    linkRef,
    remote: remotePresses.remote?.status ?? null,
  })
  // On a remote the timeline is the main station's, and those presses go there.
  const { changeTransport, locate, setPass, playFromStart, setTapeSpeed } = useRemoteTransport(remotePresses, ownTimeline)
  changeTransportRef.current = changeTransport
  // Play, held, is a hand on the tape: dragged, it pushes and pulls the timeline's speed.
  const { tape, hold: holdTape } = useTape({
    transportRef,
    changeTransport,
    setSpeed: setTapeSpeed,
    locked: () => engineRef.current?.speedHeld ?? false,
  })

  // Strokes left alone sink through the room and fade, a step each time the loop comes round.
  useStrokeAge({ engineRef, started, arrangement, playing: transport === 'playing' })

  // The visuals: pictures that follow the music, kept in the piece (live-mix's `./visuals`). The picture is worked
  // out here once a frame, from the strokes at the playhead, what the master sounds like, the dials and the keys.
  const onsetsOfSound = useCallback((sampleId: number) => shownInfo.get(sampleId)?.analysis?.onsetsSec, [shownInfo])
  // The sounds a performance can take out, in the order the Energy dial brings them in: what the picture thins out by.
  const performLadder = useMemo(() => ladderOf(sounds), [sounds])
  const visuals = useVisuals({
    arrangement,
    set: visualSet,
    strokes: regions,
    engineRef,
    started,
    playheadNow,
    transportRef,
    perform: perform.rig,
    kindOf: kindOfSound,
    onsetsOf: onsetsOfSound,
    brushColours,
    scheme,
    silentSounds,
    inputOpen,
    storage: browserStorage(),
    screenPage: screenPage(agentServer !== undefined),
    sounds,
    ladder: performLadder,
  })
  visualNote.current = visuals.note
  const visualControl = visuals.control
  // The Sync view reads each picture as it is painted: the two this page paints say so, and the one in the Screen
  // window is found there (`standalone/screen.html`).
  const visualSync = visuals.sync
  // The picture behind the strokes is a copy of the tab's while that is painted (`visual-behind-picture.tsx`).
  const [behindPicture] = useState(() => new BehindPicture())
  const paintedTab = useCallback(
    (canvas: HTMLCanvasElement) => {
      visualSync.painted('tab', canvas)
      behindPicture.copy(canvas)
    },
    [visualSync, behindPicture],
  )
  const visualsTab = layout.browser !== 'hidden' && browserView.mode === 'visuals'
  const behindHere = behindShown(visualControl.behind, {
    tab: visualsTab,
    some: visualSet.list.length > 0 || visualControl.tried !== null,
    drawn: visualControl.drawn,
  })
  const paintedFull = useCallback((canvas: HTMLCanvasElement) => visualSync.painted('full', canvas), [visualSync])
  const screenLayer = visuals.screen.layer
  const screenPicture = useCallback(() => {
    // Of that window, so no `instanceof` of this one's holds for it.
    const found = screenLayer?.ownerDocument.getElementById(SCREEN_PICTURE) ?? null
    return found?.tagName === 'CANVAS' ? (found as HTMLCanvasElement) : null
  }, [screenLayer])
  // A pedal on the picture is moved by dragging it there, one step a drag, and picked by a press.
  const pedalMoves = useMemo(
    (): PedalMoves => ({
      begin: visualControl.beginGesture,
      move: visualControl.movePedal,
      end: visualControl.endGesture,
      pick: visualControl.pickPedal,
    }),
    [visualControl.beginGesture, visualControl.movePedal, visualControl.endGesture, visualControl.pickPedal],
  )
  // A visual on its way from the browser: the drawer steps aside for it as it does for a sound.
  const [visualDrag, setVisualDrag] = useState<VisualDragPayload | null>(null)
  useEffect(() => {
    if (!visualDrag) return
    const ended = () => setVisualDrag(null)
    // On the way down: the Visuals section keeps its drop to itself, and a row that a drop takes off the page (the
    // browser turns to Piece) never says its drag ended.
    window.addEventListener('dragend', ended, true)
    window.addEventListener('drop', ended, true)
    return () => {
      window.removeEventListener('dragend', ended, true)
      window.removeEventListener('drop', ended, true)
    }
  }, [visualDrag])
  // The picture fills the window until Escape: nothing else hears that key meanwhile.
  const visualFull = visualControl.full
  const setVisualFull = visualControl.setFull
  useEffect(() => {
    if (!visualFull) return
    const leave = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return
      event.preventDefault()
      event.stopPropagation()
      setVisualFull(false)
    }
    window.addEventListener('keydown', leave, true)
    return () => window.removeEventListener('keydown', leave, true)
  }, [visualFull, setVisualFull])
  const timelineVisuals = useMemo((): TimelineVisuals => {
    const names = new Map<string, string>()
    for (const visual of visualSet.list) {
      if (visual.stroke === null) continue
      const before = names.get(visual.stroke)
      names.set(visual.stroke, before ? `${before}, ${visualLabel(visual)}` : visualLabel(visual))
    }
    return {
      control: visualControl,
      snapBeat: (beat) => roundBeat(snapSec(beat * BEAT_SEC) / BEAT_SEC),
      linked: names,
      onDrop: (payload, strokeId) => {
        if ('visualId' in payload) {
          // One the piece has: onto a stroke it is linked there; on the open field it stays as it is.
          if (strokeId !== null) visualControl.link(payload.visualId, strokeId)
          visualControl.select(payload.visualId)
          return
        }
        withWorn(payload, (preset) => {
          const made = visualControl.add(payload.kind, strokeId === null ? {} : { stroke: strokeId }, payload.variation, preset)
          if (made) visualControl.select(made.id)
        })
      },
      behind: behindHere
        ? (top) => (
            <VisualBehindPicture picture={behindPicture} frameAt={visuals.frameAt} strength={visualControl.behind.strength} top={top} still={visualControl.full} />
          )
        : null,
    }
  }, [visualSet, visualControl, behindHere, behindPicture, visuals.frameAt])

  // Loops that never line up: where each sound that loops at a length of its
  // own is, and the lanes the Realign readout lists. (Where they are moves
  // with the playhead, so the timeline asks for it as the playhead moves.)
  const laneHeads = useCallback(
    // Under a loop brace every sound comes round with the brace: no lane is anywhere of its own.
    (elapsedSec: number) => (loopEnabled && brace ? [] : lanePlayheads(sounds, brushColours, elapsedSec)),
    [sounds, brushColours, loopEnabled, brace],
  )
  const ownLanes: readonly RealignLane[] = useMemo(
    () =>
      sounds
        .filter((sound) => sound.strokes > 0 && sound.laneSec !== LOOP_LENGTH_SEC)
        .map((sound) => ({ name: sound.name, lengthSec: sound.laneSec })),
    [sounds],
  )
  /**
   * A change of tempo, carried through: `change` writes it to the piece, and
   * the playhead, what sounds, the ghosts and the sketches stay on their
   * beats. One made here is the session's too in a Link session; one the
   * session made is not sent back to it.
   */
  const carryTempo = useCallback(
    (before: number, wanted: number, change: () => void, from: 'here' | 'session') => {
      const ratio = before / wanted
      const engine = engineRef.current
      if (engine) engine.retime(ratio, change)
      else change()
      // Nothing was there to change after all: nothing else moves.
      if (arrangement.bpm !== wanted) return
      retime(ratio)
      proposals.tempoChanged(before, wanted)
      sketches.tempoChanged(before, wanted)
      if (from === 'here') linkRef.current?.tempoChanged(wanted)
    },
    [arrangement, linkRef, proposals, retime, sketches],
  )
  /**
   * The field's tempo. Every stroke stays on its beat, and so do the playhead
   * and what sounds; in a Link session a tempo set here is the session's.
   * Set here it is an undo step; the session's is not. A control under a hand
   * says how far apart two tempos of its one run may be (`runMs`: an encoder's
   * clicks, a tempo's taps), and the run is the one step. Returns the tempo
   * the field now has.
   */
  const changeTempo = useCallback(
    (next: number, from: 'here' | 'session' = 'here', runMs = 0): number => {
      const before = arrangement.bpm
      const wanted = clampBpm(next)
      if (wanted === before) {
        // Nothing to change, and the run it is part of goes on.
        if (runMs > 0 && !remotePresses.remotely()) arrangement.setTempo(wanted, from, runMs)
        return before
      }
      if (remotePresses.remotely()) {
        // On a remote the tempo is the main station's to set, which moves its clock with it: the change
        // comes back as an edit of the piece.
        remotePresses.send('set_tempo', { bpm: wanted })
        return before
      }
      carryTempo(before, wanted, () => void arrangement.setTempo(wanted, from, runMs), from)
      return wanted
    },
    [arrangement, carryTempo, remotePresses.remotely, remotePresses.send],
  )
  // A tempo that an undo or a redo brings back is carried the same way, whoever asked for the step
  // (the keys, a controller, the agent): it was set here, so in a Link session it is the session's again.
  useEffect(() => {
    arrangement.onTempoReplayed((before, after, change) => carryTempo(before, after, change, 'here'))
    return () => arrangement.onTempoReplayed(null)
  }, [arrangement, carryTempo])
  changeTempoRef.current = changeTempo
  // On a remote a tempo comes as an edit of the piece: what the page holds in seconds moves with the beats then, as `changeTempo` moves it here.
  const tempoSeen = useTempoArrived({
    remote: remotePresses.remote !== null,
    bpm,
    moved: (before, after) => {
      retimeSaid(before / after)
      proposals.tempoChanged(before, after)
      sketches.tempoChanged(before, after)
    },
  })

  // Link names no peer; a program that sends a channel names itself there. The same list while the channels are the same.
  const linkSenders = linkPresence?.channels ?? NO_LINK_CHANNELS
  const linkNamed = useMemo(
    () => (linkSenders.length === 0 ? NO_LINK_NAMES : [...new Set(linkSenders.map((channel) => channel.peerName))]),
    [linkSenders],
  )
  // What the header's Link cell, the settings and the agent are shown.
  const linkState: AgentLinkState = useMemo(() => {
    if (!linkPresence) {
      return {
        // A browser tab has no plug-in host to be the Link peer; the desktop app's can be missing.
        status: pluginHost ? 'unavailable' : 'absent',
        peers: 0,
        waiting: false,
        unfollowedBpm: null,
        offsetBeats: 0,
        sessionBpm: bpm,
        startStopSync: false,
        audio: 'off',
        audioError: null,
        named: NO_LINK_NAMES,
      }
    }
    const { bpm: sessionBpm, ...rest } = linkPresence
    return { ...rest, sessionBpm, named: linkNamed }
  }, [linkPresence, linkNamed, pluginHost, bpm])
  const changeLink = useCallback(
    async (change: { enabled?: boolean; startStopSync?: boolean; audio?: boolean }) => {
      if (!link) return
      if (change.startStopSync !== undefined) await link.setStartStopSync(change.startStopSync)
      if (change.enabled !== undefined) await link.setEnabled(change.enabled)
      if (change.audio !== undefined) await link.setAudio(change.audio)
    },
    [link],
  )
  // What the arrow beside the Link cell opens.
  const linkMenu: LinkMenu | undefined = useMemo(
    () =>
      link
        ? {
            startStopSync: linkState.startStopSync,
            audio: linkState.audio,
            audioError: linkState.audioError,
            named: linkState.named,
            onStartStopSyncChange: (on) => void changeLink({ startStopSync: on }),
            onAudioChange: (on) => void changeLink({ audio: on }),
            onConfigure: () => {
              setSettingsAt({ section: 'link' })
              setSettingsOpen(true)
            },
          }
        : undefined,
    [link, linkState.startStopSync, linkState.audio, linkState.audioError, linkState.named, changeLink],
  )

  // Play picks the view up again: following that was waiting follows from here.
  useEffect(() => {
    if (transport === 'playing') setFollowHeld(false)
  }, [transport])

  /** Puts the playhead somewhere, by a click or a key; a view that follows goes with it. */
  const placePlayhead = useCallback(
    (timeSec: number) => {
      setFollowHeld(false)
      locate(timeSec)
    },
    [locate],
  )

  // Markers ---------------------------------------------------------------------

  /** Picks a marker, or none; the keys go to the field with it, as with a stroke. */
  const selectMarker = useCallback((markerId: string | null) => {
    setPickedMarkerId(markerId)
    if (markerId === null) return
    setSelectedId(null)
    const focused = document.activeElement
    if (focused instanceof HTMLElement && focused !== document.body) focused.blur()
  }, [])

  /** Sets a marker at a place and picks it; where one stands already, that one is picked. */
  const setMarkerAt = useCallback(
    (sec: number, name?: string): Marker | null => {
      const edit = addMarker(arrangement.snapshot.markers, sec, name === undefined ? {} : { name })
      if (!edit.marker) return null
      arrangement.setMarkers(edit.markers, 'Set marker')
      selectMarker(edit.marker.id)
      return edit.marker
    },
    [arrangement, selectMarker],
  )

  const removeMarkerById = useCallback(
    (markerId: string) => {
      arrangement.setMarkers(removeMarker(arrangement.snapshot.markers, markerId), 'Remove marker')
      setPickedMarkerId((picked) => (picked === markerId ? null : picked))
      setRenamingMarkerId((renaming) => (renaming === markerId ? null : renaming))
    },
    [arrangement],
  )

  // Stopped, the playhead can stand on a marker; playing, it only passes them.
  const markerAtPlayhead = usePlayheadSelector(playhead, (sec) =>
    transport === 'playing' ? null : markerAt(markers, sec),
  )

  /** Set: a marker where the playhead is, or the one it stands on taken away. */
  function toggleMarkerAtPlayhead() {
    const playing = transportRef.current === 'playing'
    const there = playing ? null : markerAt(arrangement.snapshot.markers, playhead.get())
    if (there) removeMarkerById(there.id)
    else setMarkerAt(markerPlaceFor(playhead.get(), playing))
  }

  const jumpToMarker = useCallback((marker: Marker) => placePlayhead(marker.sec), [placePlayhead])

  /** The marker before the playhead, or the next one. Before the first one is the start. */
  function stepMarker(direction: 1 | -1) {
    const list = arrangement.snapshot.markers
    if (direction > 0) {
      const next = nextMarker(list, playhead.get())
      if (next) placePlayhead(next.sec)
      return
    }
    const previous = previousMarker(list, playhead.get(), transportRef.current === 'playing')
    placePlayhead(previous?.sec ?? 0)
  }

  /**
   * Goes to a scene of the set on the next line. A piece that stands still
   * starts playing.
   */
  function goToScene(sceneId: string, options: MoveOptions = {}): boolean {
    if (!perform.rig.go(sceneId, options)) return false
    // On a remote the main station starts its own timeline for the scene it was sent.
    if (remotePresses.remotely()) return true
    if (transportRef.current === 'stopped') playFromStart()
    else if (transportRef.current === 'paused') changeTransport('playing')
    return true
  }

  /** Plays a cue of the set on the next beat, reading its sound first where that is still to be done. */
  async function playCue(cue: PerformCue): Promise<number | null> {
    const sampleId = cueSampleId(cue)
    const url = sampleId === null ? null : sampleUrl(sampleId)
    if (sampleId === null || url === null) return null
    return playOnceRead(arrangement, () => ensureSampleLoaded(sampleId, url), () => perform.rig.cue(cue.id))
  }

  /** Plays any sound the page lists once, on the cue grid: a sound of the hand on the perform bar of focus mode. */
  async function fireSound(sampleId: number): Promise<number | null> {
    const url = sampleUrl(sampleId)
    if (url === null) return null
    return playOnceRead(arrangement, () => ensureSampleLoaded(sampleId, url), () => perform.rig.fire(sampleId))
  }

  /** What a cue's pad shows of its sound, and whether the page can play it. */
  function cueLook(cue: PerformCue): CueLook {
    const sampleId = cueSampleId(cue)
    return {
      name: (sampleId === null ? undefined : library.get(sampleId)?.name) ?? cue.name,
      kind: sampleId === null ? null : kindOfSound(sampleId),
      known: sampleId !== null && sampleUrl(sampleId) !== null,
    }
  }

  // The mixer on one key (M): the bottom bar open on the mix, or in focus mode brought up under the field.
  const { shown: mixerShown, show: showMixer } = useMixerKey({
    layout,
    stripView,
    barView,
    setStripView,
    barOpen,
    setBarOpen,
    focusMixer,
    setFocusMixer,
  })

  /** Perform in the bottom bar, or the chain or the mix it showed before; in focus mode, the perform bar or the hand. */
  function togglePerform() {
    if (layout.focus) {
      changeFocusBar(focusBar === 'perform' ? 'hand' : 'perform')
      return
    }
    if (stripView === 'perform') {
      setStripView(barView)
      return
    }
    setStripView('perform')
    setBarOpen(true)
  }

  /** Marker `number`, counted from the left from 1: what a key or a pad mapped to it does. */
  function jumpToMarkerNumber(number: number) {
    const marker = markerByNumber(arrangement.snapshot.markers, number)
    if (marker) placePlayhead(marker.sec)
  }

  const changeExportPasses = useCallback((next: number) => {
    const kept = clampExportPasses(next)
    setExportPasses(kept)
    storeExportPasses(browserStorage(), kept)
  }, [])

  const exportSettings: ExportSettings = { ...exportChoices, passes: exportPasses }
  // The export itself: one render at a time, how far it is, the files it left and the line about them.
  const {
    exporting,
    running: exportRunning,
    progress: exportProgress,
    startedAt: exportStartedAt,
    result: exportResult,
    note: exportNote,
    exportAudio,
    writeMp3,
    writingMp3,
    previewLoop,
    forget: forgetExport,
  } = useExport({
    engineRef,
    settings: exportSettings,
    notes: () => ({ held: noteRouter.latchedNotes, chords: chords.playingPlan, tuning: noteRouter.tuning() }),
    faults: sampleFaults,
    // A variant a stroke plays may still be on its way where the piece was just opened: the export waits for it.
    loading: (sampleId) => sampleLoadingRef.current?.isLoading(sampleId) ?? false,
    // The sounds that keep time have been rendered at the tempo the piece has now.
    ready: generate.followed,
    // The account keeps an export that was made signed in (`keptExports`, further down): it hears of each here.
    exported: (result) => keepExportRef.current(result),
  })
  // With Realign on, how many passes it takes the sounds to be back together: a loop of that length closes as the piece does.
  const exportComesRound = useMemo(
    () => passesToComeRound(sounds.filter((sound) => sound.strokes > 0).map((sound) => sound.laneSec)),
    // The tempo is named because the field's length, which the lanes are held against, follows it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [sounds, bpm],
  )
  const exportSummary = useMemo(
    () => (exportResult ? summarizeExport(exportResult) : null),
    [exportResult],
  )

  /** Sets what the export panel is set to; what is left out stays. */
  function changeExportSettings(next: Partial<ExportSettings>) {
    if (next.passes !== undefined) changeExportPasses(next.passes)
    const { passes: _passes, ...chosen } = next
    if (Object.values(chosen).every((value) => value === undefined)) return
    const choices = {
      format: next.format ?? exportChoices.format,
      shape: next.shape ?? exportChoices.shape,
      fadeSec: next.fadeSec === undefined ? exportChoices.fadeSec : clampFadeSec(next.fadeSec),
      fadeIn: next.fadeIn ?? exportChoices.fadeIn,
      fadeInSec:
        next.fadeInSec === undefined ? exportChoices.fadeInSec : clampFadeInSec(next.fadeInSec),
    }
    setExportChoices(choices)
    storeExportChoices(browserStorage(), choices)
  }

  // The strokes left to chance that sit this pass out: drawn faint, as the
  // scheduler leaves them silent. Both ask the same question of the seed, and
  // both ask it of the pass the stroke's own lane is on. The passes are kept
  // as text, so the set is only made again when one of them moves on.
  const lanePasses = usePlayheadSelector(playhead, (_sec, elapsedSec) =>
    [...soundPasses(sounds, pass, elapsedSec)].join(' '),
  )
  // The counted pass each sound's lane is on, by its sample id: what a stroke's chance, its chord and its passes are read on.
  const lanePassOf = useMemo(
    () =>
      new Map(
        lanePasses.split(' ').map((entry): [number, number] => {
          const [sampleId, on] = entry.split(',')
          return [Number(sampleId), Number(on)]
        }),
      ),
    [lanePasses],
  )
  const sittingOut = useMemo(() => {
    const out = new Set<string>()
    for (const region of regions) {
      // Out of the performance: drawn as faint as one that sits a pass out.
      if (silentSounds.has(region.sampleId)) {
        out.add(region.id)
        continue
      }
      // A stroke that stays (stroke-passes.ts) sounds on every pass, whatever its chance.
      if (!strokeSoundsNow(region, lanePassOf.get(region.sampleId) ?? pass, seed)) out.add(region.id)
    }
    return out
  }, [regions, lanePassOf, pass, seed, silentSounds])
  // How far the factory sounds are moved to sit in the piece's key: a chord is named in that key.
  const keyShift = factoryShift(scale)
  // The chord each stroke that takes chords in turn is on, on the pass its lane is in (stroke-chords.ts): the
  // stroke says it, with which of its turns that is. The engine reads the same pass for the audio it plays.
  // A stroke that stays on a pass (stroke-passes.ts) says so in the same place: the chord it stays on, or that it stays.
  const chordTags = useMemo(() => {
    const tags = new Map<string, string>()
    if (!regions.some((region) => region.chords || region.stay !== undefined)) return tags
    for (const region of regions) {
      const kept = keptPlays(region)
      if (kept) {
        const on = keptOn(kept, region.sampleId, keyShift)
        tags.set(region.id, on === null ? 'stays' : `${on} stays`)
        continue
      }
      if (!region.chords) continue
      const turn = chordTurnOnPass(region.chords, lanePassOf.get(region.sampleId) ?? pass)
      const step = region.chords.steps[turn]
      const name = chordNameOf(region.sampleId, step, keyShift) ?? chordStepWords(step)
      tags.set(region.id, region.chords.steps.length > 1 ? `${name} ${turn + 1}/${region.chords.steps.length}` : name)
    }
    return tags
  }, [regions, lanePassOf, pass, keyShift])
  // What each stroke shows of its passes (stroke-pass-marks.ts): how many different ones it has, which sounds and
  // which comes next. The round of a stroke is worked out when the strokes change or the packs' sounds arrive,
  // whose notes say which turns are the same; what it shows is read off it when a lane's pass moves on.
  const packsIn = useSyncExternalStore(subscribeSoundPacks, soundPacksArrived, soundPacksArrived)
  const strokeRounds = useMemo(() => {
    const rounds = new Map<string, StrokeRound>()
    for (const region of regions) {
      const round = strokeRound(region)
      if (round) rounds.set(region.id, round)
    }
    return rounds
    // The packs are asked for by `strokeRound`, not read here: their arrival is when it answers anew.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [regions, packsIn])
  const strokePasses = useMemo(() => {
    const shown = new Map<string, StrokePass>()
    if (strokeRounds.size === 0) return shown
    for (const region of regions) {
      const round = strokeRounds.get(region.id)
      if (round) shown.set(region.id, roundOnPass(region, round, lanePassOf.get(region.sampleId) ?? pass))
    }
    return shown
  }, [regions, strokeRounds, lanePassOf, pass])

  const changeZoom = useCallback((next: number) => {
    const kept = clampZoom(next)
    zoom.set(kept)
    storeZoom(browserStorage(), kept)
  }, [zoom])

  /** The field's grid: its step, triplets and the snap. Kept in this browser; no undo step, as the zoom is none. */
  const changeGrid = useCallback((next: FieldGrid) => {
    setFieldGrid(next)
    setGrid(next)
    storeGrid(browserStorage(), next)
  }, [])

  /** The click on or off: this browser's own, and heard only while a piece read by tempo plays. */
  const changeClick = useCallback((on: boolean) => {
    setClick(on)
    storeClick(browserStorage(), on)
  }, [])

  // The click sounds in a piece read by tempo, once there is audio. A new tempo or signature moves its ticks; the transport moves them itself.
  useEffect(() => {
    const engine = started ? engineRef.current : null
    if (!engine) return
    const on = click && byTempo
    engine.setClick(on)
    if (!on) return
    const again = () => engine.clickAgain()
    const stopTempo = onFieldTempo(again)
    const stopTime = onFieldTime(again)
    return () => {
      stopTempo()
      stopTime()
    }
  }, [started, click, byTempo])

  // The taps of a tempo tapped in, by the clock of the page.
  const taps = useRef<number[]>([])
  const tapTempo = useCallback(() => {
    const next = tappedTempo(taps.current, performance.now())
    taps.current = next.taps
    // The taps of one tempo are one undo step, however slowly they come.
    if (next.bpm !== null) changeTempo(next.bpm, 'here', TAP_GAP_MS)
  }, [changeTempo])

  /** How the piece is read: by time, in seconds, or by tempo, in bars and beats on a grid. One undo step; nothing that sounds changes. */
  const changeTimeBase = useCallback((by: TimeBase) => void arrangement.setTimeBase(by), [arrangement])

  /** The piece's time signature; set from where the piece is read by time (Find), it is read by tempo from then on. One undo step. */
  const changeSignature = useCallback((signature: TimeSignature) => void arrangement.setSignature(signature, 'bpm'), [arrangement])

  const changeFollow = useCallback((next: boolean) => {
    setFollow(next)
    setFollowHeld(false)
    storeFollow(browserStorage(), next)
  }, [])

  /** The follow button: waiting, it follows again; otherwise it turns on or off. */
  const toggleFollow = useCallback(() => {
    changeFollow(followHeld ? true : !follow)
  }, [changeFollow, follow, followHeld])

  const holdFollow = useCallback(
    (reason: 'scroll' | 'edit') => {
      // Stopped, an edit moves nothing out from under the pointer: only a scroll makes it wait.
      if (reason === 'edit' && transportRef.current !== 'playing') return
      setFollowHeld(true)
    },
    [transportRef],
  )
  /** The press that made following wait was taken back before it moved anything: it follows on from the playhead. */
  const resumeFollow = useCallback(() => setFollowHeld(false), [])
  const followState: FollowState = !follow ? 'off' : followHeld ? 'held' : 'on'
  const rendered = useRenderCount(started ? engineRef.current : null)

  // The desktop app's window waits for this before it closes: what each
  // plug-in holds besides its knobs is read into the arrangement one last
  // time, and the arrangement is saved.
  useEffect(
    () =>
      onDesktopClose(async () => {
        await engineRef.current?.capturePluginState()
        saveNow()
      }),
    [saveNow],
  )

  // What the keys play is the arrangement's: a pick, a preset, an undo, a
  // redo or an agent's edit can each put another instrument on the track, and
  // the graph says when it is there. The keys' holds belong to the instrument
  // that left, and what the latch holds starts again on the new one.
  const playingRef = useRef<unknown>(null)
  useEffect(() => {
    const engine = started ? engineRef.current : null
    // (While there is no engine the instrument that last played is still remembered: an engine built
    // later brings another, and what the latch held starts again on that one.)
    if (!engine) return
    const playing = engine.synth.device
    setInstrumentId(engine.instrumentId)
    if (playingRef.current !== null && playingRef.current !== playing) noteRouter.handOver()
    playingRef.current = playing
  }, [rendered, started, noteRouter])

  // The made instrument the piece names: found in the library, read from its take and handed to the
  // Zone Sampler. One that is not here leaves the piece open and the keys on the device's own tones.
  const madeInstrument = useMadeInstrument({
    engineRef,
    started,
    rendered,
    instrumentId,
    named: namedInstrument,
    instruments: madeLibrary.instruments,
    takeAudio: takes.audio,
  })

  // The highest peak each channel has reached is this piece's: another piece on the field starts from nothing.
  usePeaksOfPiece(arrangement.piece)
  // The mix has a strip for each sound with strokes on the field. Their tracks
  // are made from the document, so a strip shows once the engine has caught up.
  // A sound merged into another's channel has no strip: it is listed on that one's.
  const mixChannelsRef = useRef<MixChannel[]>([])
  const mixChannels: MixChannel[] = useMemo(() => {
    const live = started ? engineRef.current : null
    if (!live) return []
    const channels: MixChannel[] = []
    for (const sound of sounds) {
      if (sound.carries === 0) continue
      const channel = live.channelStrip(sound.sampleId)
      if (!channel) continue
      channels.push({
        sampleId: sound.sampleId,
        name: sound.name,
        colour: brushColours.get(sound.sampleId) ?? 1,
        kind: sampleInfo.get(sound.sampleId)?.analysis?.kind ?? null,
        strokes: sound.carries,
        strip: channel.strip,
        pinned: channel.pinned,
        behind: channel.owner !== soundStripOwner(live.arbiter.score, sound.sampleId),
        merged: sounds
          .filter((other) => other.channel === sound.sampleId && other.sampleId !== sound.sampleId)
          .map((other) => ({
            sampleId: other.sampleId,
            name: other.name,
            colour: brushColours.get(other.sampleId) ?? 1,
            strokes: other.strokes,
          })),
      })
    }
    // A channel that reads as it did is the object it was, so its strip is not drawn again.
    mixChannelsRef.current = channelsCarriedOver(mixChannelsRef.current, channels)
    return mixChannelsRef.current
    // `rendered` stands for the engine's graph, which the ref does not show React.
  }, [started, sounds, brushColours, sampleInfo, rendered])

  /** Gives a sample its colour the first time it is used; the colour then stays. */
  const colourSample = useCallback((sampleId: number): number => {
    const known = brushColoursRef.current.get(sampleId)
    if (known != null) return known
    const colour = (brushColoursRef.current.size % BRUSH_COLOURS) + 1
    brushColoursRef.current = new Map(brushColoursRef.current).set(sampleId, colour)
    setPickedColours((previous) => new Map(previous).set(sampleId, colour))
    return colour
  }, [])

  /** Gives a sound its track in the arrangement, with what the field knows about it. */
  const ensureSound = useCallback(
    (sampleId: number, name: string, url: string) => {
      arrangement.ensureSound({
        sampleId,
        name,
        url,
        colour: colourSample(sampleId),
        durationSec: heldDurationSec(arrangement.bpm, sampleId, engineRef.current?.sample(sampleId)?.durationSec),
      })
    },
    [arrangement, colourSample],
  )

  /** Gives the sound the strip's Sound channel shows its track, so effects can go on before a stroke does. */
  function needSound(sound: ActiveSound) {
    ensureSound(sound.sampleId, sound.name, sampleUrl(sound.sampleId) ?? '')
  }

  /**
   * The brush's size. In select mode the size buttons resize the selected
   * stroke; while painting they only set the next stroke's size. A stroke
   * grown at the back wall comes up to stay whole inside the room.
   */
  function changeBrushRows(rows: number) {
    const brush = clampRows(rows)
    setBrushRows(brush)
    if (selected && tool === 'select') {
      changeClip({ ...selected, row: clampRow(selected.row, brush), rows: brush })
    }
  }

  function changeScheme(next: Scheme) {
    setScheme(next)
    storeScheme(browserStorage(), next)
  }

  function changePlateLook(next: PlateLook) {
    setPlateLook(next)
    storePlateLook(browserStorage(), next)
  }

  function changeComputerKeys(on: boolean) {
    setComputerKeys(on)
    storeComputerKeys(browserStorage(), on)
  }

  function changePencil(on: boolean) {
    setPencil(on)
    storePencil(browserStorage(), on)
  }

  /** Sets how far a new stroke is from its sound: the kinds that are given, the others as they are. */
  function changeVary(amounts: Partial<VaryAmounts>) {
    const next = clampVaryAmounts({ ...varyRef.current, ...amounts })
    setVary(next)
    keepVary(browserStorage(), next)
  }

  function changePreviewMode(on: boolean) {
    setPreviewMode(on)
    storePreviewMode(browserStorage(), on)
  }

  function changePreviewVolume(db: number) {
    const next = clampPreviewVolume(db)
    setPreviewVolume(next)
    storePreviewVolume(browserStorage(), next)
    // Told at once, not after the page is drawn: what is sounding follows the fader as it moves.
    engineRef.current?.setPreviewLevel(previewVolumeGain(next))
  }
  // An engine that has just come up is told where the fader stands.
  useEffect(() => {
    if (started) engineRef.current?.setPreviewLevel(previewVolumeGain(previewVolume))
  }, [started, previewVolume])

  /**
   * The plug-ins the host knows have to be in the registry before the
   * arrangement is read, or the ones it uses would be taken for missing.
   * This waits for the connection, not for a scan.
   */
  async function pluginDevices(): Promise<LiveEngineDeviceOptions> {
    await pluginHost?.open()
    return pluginHost ? { register: pluginHost.register } : {}
  }

  /** The engine has just been built: the page takes it up before `started` turns true. */
  function adoptAudio(engine: LiveEngine) {
    if (engine.unplayable !== null) {
      backUpArrangement(browserStorage(), engine.unplayable)
      setUnplayableNote('The saved arrangement could not be played here. A copy was kept.')
    }
    // A sound whose load was dropped with the engine before this one (the page was switched off) is asked for again.
    failedLoadsRef.current.clear()
    adoptEngine(engine)
    // Chords that were playing when the engine before this one went play on.
    if (chordsHeldRef.current) {
      chordsHeldRef.current = false
      chords.tools.onPlayingChange(true)
    }
    // Link Audio that was waiting for an engine has one now.
    linkRef.current?.engineStarted()
  }

  // Chords were playing when the engine went with the page left up; they start again on the next one.
  const chordsHeldRef = useRef(false)
  /**
   * The engine is about to be closed with the page left up (`useAudioStart`, switched off). Everything
   * that follows `started` has let go already; what holds something of the engine without following
   * `started` lets go here, while the engine still stands.
   */
  function releaseAudio(engine: LiveEngine) {
    // What the browser was auditioning ends with the engine: its rows go back to Play.
    stopAuditions()
    // A take being recorded goes down with the engine's recorder: Record is free again.
    recording.engineGone()
    // The chords' clock ticks two hundred times a second for an instrument that is not there: it rests until one is.
    if (chords.tools.playing) {
      chordsHeldRef.current = true
      chords.tools.onPlayingChange(false)
    }
    // The live input is the engine's: its device is let go, and the Input tab says it is off.
    if (input.captureRef.current.enabled || input.captureRef.current.busy) input.disable()
    // Link Audio sends this engine's master and plays into its context: both go with it.
    linkRef.current?.engineStopped()
    // The playhead goes on from where the engine had it, on the wall clock, as before audio had started.
    releaseEngine(engine)
  }

  useEffect(
    () => () => {
      void engineRef.current?.close()
      engineRef.current = null
    },
    [],
  )

  // A sample instrument (granular synth, sampler) plays the brush.
  useEffect(() => {
    if (started) engineRef.current?.setInstrumentSample(brushSample?.id ?? null)
  }, [started, brushSample])

  /** `author` is who picks it when that is not the person at the screen (an agent). */
  async function changeInstrument(id: string, author?: Author, params?: Readonly<Record<string, number>>) {
    const engine = engineRef.current
    if (!engine) return
    // A pick made while one is loading takes over, as the engine's last pick
    // is the one that lands: only that pick says what is loading or went wrong.
    const latest = instrumentPicks.take()
    factory.preview.stop()
    setInstrumentLoadingId(id)
    setInstrumentError(null)
    try {
      // Picking the instrument already playing changes nothing.
      if (await engine.setInstrument(id, params, undefined, author)) factory.clearPreset()
    } catch (error) {
      if (latest()) {
        setInstrumentError(error instanceof Error ? error.message : String(error))
      }
    } finally {
      if (latest()) setInstrumentLoadingId(null)
    }
  }

  /**
   * Puts a made instrument of the library under the keys: one undo step. Answers what went
   * wrong in a sentence, or null when it plays.
   */
  async function loadMadeInstrument(id: string, author?: Author): Promise<string | null> {
    const engine = engineRef.current
    if (!engine) return 'Audio has not started yet: click anywhere on the page once, then try again.'
    const instrument = made.instrument(id)
    if (!instrument) return 'That instrument is not in the library.'
    const latest = instrumentPicks.take()
    factory.preview.stop()
    setInstrumentLoadingId(ZONE_INSTRUMENT)
    setInstrumentError(null)
    try {
      // Envelope times an imported file set for the whole instrument are where its Attack and Release start.
      const params: Record<string, number> = {}
      if (instrument.attackSec !== undefined) params.attack = Math.min(8, Math.max(0.001, instrument.attackSec))
      if (instrument.releaseSec !== undefined) params.release = Math.min(12, Math.max(0.01, instrument.releaseSec))
      if (await engine.playMadeInstrument({ id: instrument.id, name: instrument.name }, params, author)) factory.clearPreset()
      return null
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error)
      if (latest()) setInstrumentError(reason)
      return reason
    } finally {
      if (latest()) setInstrumentLoadingId(null)
    }
  }

  /**
   * Deletes a made instrument from the library; its take stays under Takes. The one this piece plays is not
   * deleted. Either way the line under the preset list says what happened. Answers why it cannot go, or null.
   */
  function deleteMadeInstrument(id: string): string | null {
    const instrument = made.instrument(id)
    if (namedInstrument?.id === id) {
      sayOfInstrument(instrumentInUse(instrument?.name ?? namedInstrument.name))
      return 'This piece plays it: pick another instrument first, then delete it.'
    }
    if (!instrument || !made.removeInstrument(id)) return 'That instrument is not in the library.'
    if (factory.preview.previewingId === instrumentPatchId(id) || factory.preview.renderingId === instrumentPatchId(id)) factory.preview.stop()
    sayOfInstrument(instrumentDeleted(instrument.name))
    return null
  }

  /**
   * Opens a made instrument's sounds in Edit sounds; why it could not is the line under the preset list.
   * A preview that is sounding stops: in the window one sound is heard at a time, as it is edited.
   */
  async function openInstrumentEditor(id: string, sound?: string): Promise<string | null> {
    const refused = await instrumentEditor.open(id, sound)
    if (refused === null) stopAuditions()
    sayOfInstrument(refused)
    return refused
  }

  /**
   * The line under the preset list about a delete or an edit. An older line about a file gives way to it,
   * so one press puts the line away; one that waits on Load less stays under it, since it holds a file.
   */
  function sayOfInstrument(line: string | null) {
    if (line !== null && !instrumentFiles.canThin) instrumentFiles.dismiss()
    setInstrumentNotice(line)
  }

  // A file opened or written says its own under the list: the line about a delete before it gives way.
  function importInstrumentFiles(files: File[]) {
    setInstrumentNotice(null)
    return instrumentFiles.importFiles(files)
  }
  function exportMadeInstrument(id: string, format: InstrumentFormat) {
    setInstrumentNotice(null)
    return instrumentFiles.exportInstrument(id, format)
  }

  /**
   * Plays a made instrument beside the piece without loading it: its sampled keys one after the other, lowest
   * first, through the Zone Sampler the keys would play it through, with its sounds as they are edited now.
   * Answers why it could not be heard, or null.
   */
  async function previewMadeInstrument(id: string): Promise<string | null> {
    if (!engineRef.current) return 'Audio has not started yet: click anywhere on the page once, then try again.'
    const instrument = made.instrument(id)
    if (!instrument) return 'That instrument is not in the library.'
    let failed: string | null = null
    await factory.preview.play({
      id: instrumentPatchId(id),
      cacheKey: `instrument:${instrumentStamp(instrument)}`,
      render: async ({ sampleRate, signal }) => {
        try {
          const take = await takes.audio(instrument.take).catch(() => null)
          if (!take) throw new Error(`The recording that holds the sounds of “${instrument.name}” is not in this browser, so it cannot be heard.`)
          return await renderInstrumentPreview(instrument, take, { sampleRate, signal })
        } catch (failure) {
          // Stopped, or replaced by another preview: that is no failure, and nothing is said of it.
          if (!signal?.aborted) failed = failure instanceof Error ? failure.message : String(failure)
          throw failure
        }
      },
    })
    return failed
  }

  // Every sound with a stroke on the field gets decoded once there is an
  // engine and somewhere to fetch it from: strokes restored from a save,
  // dropped before audio started, or whose local folder was just opened again.
  useEffect(() => {
    if (!started) return
    for (const sound of sounds) {
      if (sound.strokes > 0) void loadSound(sound.sampleId)
    }
    // A ghost shows its sound's wave too, and is listened to with a click.
    for (const sampleId of new Set(proposed.map((proposal) => proposal.stroke.sampleId))) {
      void loadSound(sampleId)
    }
  }, [started, sounds, library, proposed])

  const noteOn = useCallback((noteId: number) => noteRouter.press('keys', noteId, null), [noteRouter])
  const noteOff = useCallback((noteId: number) => noteRouter.release('keys', noteId), [noteRouter])
  const midiNoteOn = useCallback(
    (noteId: number, _frequency: number, gain: number) => noteRouter.press('midi', noteId, gain),
    [noteRouter],
  )
  const midiNoteOff = useCallback(
    // A key whose keyboard was pulled ends now; no pedal holds it.
    (noteId: number, gone = false) =>
      gone ? noteRouter.cut('midi', noteId) : noteRouter.release('midi', noteId),
    [noteRouter],
  )
  // The pedal holds whatever the keys play, on screen and off.
  const midiSustain = useCallback((down: boolean) => noteRouter.pedal('midi', down), [noteRouter])

  /**
   * The one path every on-screen control takes, knobs and faders: an edit of
   * the arrangement, which the engine follows. A controller or a mapped key
   * writes the same edit through its surface.
   */
  const changeControl = useCallback(
    (id: LiveControlId, value: number) => {
      arrangement.setControl(id, clampLiveControl(liveControl(id), value))
    },
    [arrangement],
  )

  function changeSetting(field: keyof MasterSettings, value: number) {
    changeControl(MASTER_SETTING_TARGETS[field], value)
  }

  // Live input -----------------------------------------------------------------

  const liveInput: LiveInputState = useMemo(
    () => ({
      enabled: input.capture.enabled,
      busy: input.capture.busy,
      error: input.capture.error,
      deviceLabel: input.capture.deviceLabel,
      trackLatencySec: input.capture.trackLatencySec,
      // What the input is set to, on or off: a Link channel says so before it is switched on.
      kind: input.capture.kind === 'link' || isLinkInputId(input.deviceId) ? 'link' : 'device',
      waiting: input.capture.waiting,
      notice: input.capture.notice,
      linkDelaySec: input.capture.linkDelaySec,
      monitor: controls['input.monitor'] >= 0.5,
      level: controls['input.level'],
      pan: controls['input.pan'],
    }),
    [input.capture, input.deviceId, controls],
  )

  // The second device, as its panel in the Mic tab and its row in the settings take it.
  const secondSource: SecondInputSource = {
    on: secondInput.on,
    onOnChange: secondInput.setOn,
    devices: input.devices,
    deviceId: secondInput.deviceId,
    onDeviceChange: secondInput.setDevice,
    firstDeviceId: input.capture.deviceId,
    mode: secondInput.mode,
    onModeChange: secondInput.setMode,
    gain: secondInput.gain,
    onGainChange: secondInput.setGain,
    voiceOver: secondInput.voiceOver,
    onVoiceOverChange: secondInput.setVoiceOver,
    capture: secondInput.capture,
    readLevel: () => engineRef.current?.secondInputLevel() ?? 0,
  }

  // Recording the live input ---------------------------------------------------

  // Sing is set up further down: how long after it was sung a note the voice plays is heard reaches a take through a ref.
  const singLag = useRef<() => number>(() => 0)
  const recording = useLiveRecording({
    engineRef,
    arrangement,
    remote: () => stationSwitches.arrangement.follows.get(),
    ensureInput: async () => {
      if (input.captureRef.current.enabled) return true
      // Record opens the input: show it, so its level and monitor are in reach.
      setDeviceChannel('input')
      const on = await input.ensure()
      // A second device is opened with the first: the take waits for it, so it does not begin on one of the two.
      if (on) await secondInput.whenIn()
      return on
    },
    inputRefusal: () => recordRefusal(input.refusal()),
    // A take of what the voice plays (Voice, in the Play block) lands where it was sung: its notes sounded a moment after.
    latencySec: () => (engineRef.current?.takeSource === 'keys' ? singLag.current() : input.compensationRef.current.sec),
    layerFadeDb: input.layerFadeNow,
    transportRef,
    changeTransport,
    loopStarting: () => linkRef.current?.state.waiting ?? false,
    takeIds: takes.ids,
    takesReady: takes.ready,
    colourSample,
    ensureSound,
    onTake: keepTake,
  })

  // The input is on after all (picked on the Input tab, allowed in the browser): the refusal is old news.
  const clearInputFault = recording.clearInputFault
  const inputOn = input.capture.enabled
  useEffect(() => {
    if (inputOn) clearInputFault()
  }, [inputOn, clearInputFault])

  // The page's station among the others of the account: one that plays, or a remote of the main
  // station, in control mode. The Rails page opens the line of its own server once someone is signed
  // in. The desktop app asks its shell, which knows who is signed in before the page does and is
  // asked again when that changes. The static build has neither, and opens nothing.
  const signedInAs = saved.account?.email ?? null
  const stationLine = useMemo<LineOpener | null>(() => {
    if (hosted) return signedInAs !== null ? pageLine() : null
    return desktopAccountShell ? desktopLine(desktopAccountShell) : null
  }, [hosted, desktopAccountShell, signedInAs])
  const lookAtDesktopAccount = desktopAccount.look
  const pageStation = useStation(stationSwitches, {
    line: stationLine,
    arrangement,
    host: agent.host,
    looks: sampleInfo,
    sessions: saved,
    saveNow,
    stopRecording: recording.stop,
    changeField: (place) => changeField(place, false),
    restore: swapArrangement,
    started,
    library: samples.length > 0,
    transport: () => {
      // The engine's own transport while there is one: its clock runs where the page is not drawn.
      const live = engineRef.current?.engine.transport
      return live
        ? { state: live.state, elapsedSec: live.elapsed(), pass: live.pass(), rate: live.rate, loop: live.loop.enabled }
        : { state: transportRef.current, elapsedSec: playhead.elapsed(), pass, rate: tape.speed, loop: loopEnabled }
    },
    // The server turned the socket away: the page asks who is signed in now, and shows it.
    onRefused: async () => {
      if (hosted) await saved.refresh().catch(() => {})
      else lookAtDesktopAccount()
    },
  })
  // The handlers made above send what is pressed on a remote through this station.
  useSeenStation(remotePresses, pageStation)

  // What the page shows of its station: the note that holds, the cell, and what is switched off on a remote.
  const stationNotes = useStationNotes({ station: pageStation, passing: stationSay, updater: appUpdate !== null })
  // A newer build of the app is said once, among the top bar's notes, after any of them that asks something.
  const appUpdateNote = useAppUpdateNote(
    appUpdate?.status ?? null,
    browserStorage(),
    linkOffers.showing.length > 0 ||
      (invitations?.made ?? null) !== null ||
      sharedNote.showing.length > 0 ||
      stationNotes.role === 'offered',
  )
  /** What the status square says: of this page's engine, or on a station with none, where what is pressed is heard. */
  const audioDot =
    audioStatus === 'remote'
      ? // A browser remembered as a remote has no audio while it still looks for a main station.
        remoteDot(stationNotes.main, stationNotes.audio?.status ?? null, (pageStation.snapshot?.role ?? 'looking') === 'looking')
      : { label: AUDIO_STATUS_TITLES[audioStatus], info: AUDIO_STATUS_INFO[audioStatus] }

  // Keep: what the keys just played, cut out of a buffer that is always
  // listening, and laid on the field where it was played.
  const singEarlier = useRef<(from: KeepChannel) => number>(() => 0)
  const keep = useKeep({
    engineRef,
    started,
    arrangement,
    storage: browserStorage(),
    inputLatencySec: () => input.compensationRef.current.sec,
    inputOn: input.capture.enabled,
    // Only once a take is really being recorded: a Record press that is still
    // opening the input, or that fails, keeps nothing and takes nothing away.
    recording: recording.state === 'recording' || recording.state === 'finishing',
    takeIds: takes.ids,
    takesReady: takes.ready,
    nextColour: (brushColours.size % BRUSH_COLOURS) + 1,
    ensureSound,
    onTake: keepTake,
    pickBrush,
    // Notes a sung line played were struck a moment after they were sung: they land where they were sung.
    earlierSec: (from) => singEarlier.current(from),
  })
  // The voice's knobs are set up further down, with the maps: what Sing hears reaches them through a ref.
  const voiceSend = useRef<(source: VoiceSource, value: number) => void>(() => {})
  // Sing: what is hummed into the live input plays the instrument, or becomes percussion cut from the voice.
  const sing = useSing({
    engineRef,
    started,
    storage: browserStorage(),
    scale,
    inputOn: input.capture.enabled,
    ensureInput: async () => {
      if (input.captureRef.current.enabled) return true
      return input.ensure()
    },
    inputRefusal: () => singRefusal(input.refusal()),
    inputLatencySec: () => input.compensationRef.current.sec,
    // As written: Sing has pulled them to the key itself, and the latch is for hands. A note on a key is
    // played under the key's own name and shares its voice with a key or a chord holding it; one between
    // two keys has a name of its own. They are Sing's: a chord that moves on does not end a sung note.
    noteOn: (id, share, pitch) => noteRouter.start(id, share, pitch, 'sing'),
    noteOff: (id) => noteRouter.stop(id, 'sing'),
    // How loud the voice is and the vowel it shapes move the knobs they were given.
    onExpression: (source, value) => voiceSend.current(source, value),
    keep,
  })
  singEarlier.current = sing.earlierSec
  singLag.current = sing.lagSec
  // What Keep and Record take while the voice plays the Keys: the Play block, the record button and the agent say it.
  const singTakes = voiceTakes(sing.voice, { enabled: secondInput.capture.enabled, voiceOver: secondInput.voiceOver })
  // Freeze: a hold keeps the sound of this moment sounding, on a voice of the engine's own.
  const freeze = useFreeze({ engineRef, started, storage: browserStorage(), keep })
  // Grains: a sound opened as a wave and played from a spot of it, on a voice of the engine's own.
  const grains = useGrains({
    engineRef,
    started,
    storage: browserStorage(),
    load: async (soundId) => {
      const url = sampleUrl(soundId)
      return url ? ((await ensureSampleLoaded(soundId, url)) ?? null) : null
    },
    asInstrument: async (sound, params) => {
      // The Grain instrument plays the sound in hand: the open sound becomes it.
      setBrushSample(library.get(sound.soundId) ?? { id: sound.soundId, name: sound.name, url: sampleUrl(sound.soundId) ?? '' })
      engineRef.current?.setInstrumentSample(sound.soundId)
      await changeInstrument('grain-synth', undefined, params)
    },
    keep,
  })
  grainKey.current = grains.key
  // Clean: a sound opened in a window with its sudden loud parts found, to cut and keep as a copy.
  const clean = useClean({
    engineRef,
    started,
    storage: browserStorage(),
    load: async (soundId) => {
      const url = sampleUrl(soundId)
      return url ? ((await ensureSampleLoaded(soundId, url)) ?? null) : null
    },
    keep,
  })
  const keepCleaned = async () => {
    const outcome = await clean.keepCleaned()
    // Kept: the window has done what it was opened for.
    if (outcome.kept) clean.close()
    return outcome
  }
  // What Open would open: the selected stroke's sound, with the spot where the stroke begins in it, else the sound in hand.
  const grainsOpenable = useMemo(() => {
    if (selected) {
      const whole = selected.sourceDurationSec
      const into = whole && whole > 0 ? Math.min(1, Math.max(0, (selected.offsetSec + (selected.phaseSec ?? 0)) / whole)) : 0
      return { soundId: selected.sampleId, name: selected.name, at: selected.reversed ? 1 - into : into }
    }
    return brushSample ? { soundId: brushSample.id, name: brushSample.name, at: undefined } : null
  }, [selected, brushSample])
  // What the ways of recording mark on the field: the room for an answer, notes to play.
  const [recordMarks] = useState(createMarksStore)
  const [promptMarks] = useState(createMarksStore)
  const fieldMarks = useMemo(() => [recordMarks, promptMarks], [recordMarks, promptMarks])
  // Answer the piece: a call sounds, then as long again is left for an answer.
  const answerChord = chords.tools.playing && chords.tools.step >= 0 ? chords.tools.step : chords.tools.hold
  const answer = useAnswer({
    engineRef,
    started,
    storage: browserStorage(),
    scale: () => scale,
    chord: () => (answerChord === null ? null : (chordSetup.degrees[answerChord] ?? null)),
    tuning: () => noteRouter.tuning(),
    stroke: () =>
      selected
        ? { sampleId: selected.sampleId, name: selected.name, offsetSec: selected.offsetSec + (selected.phaseSec ?? 0), durationSec: selected.durationSec }
        : null,
    load: async (soundId) => {
      const url = sampleUrl(soundId)
      return url ? ((await ensureSampleLoaded(soundId, url)) ?? null) : null
    },
    marks: recordMarks,
    keep,
  })
  answerHeard.current = answer.heard
  // The Record panel shows one way of recording at a time; which one is remembered in the browser.
  const [recordModeId, setRecordModeId] = useState<RecordModeId>(() => readRecordMode(browserStorage()))
  // It opens as the list of its ways. Going into one shows that way's controls until Record, at their head, comes back; this visit only.
  const [recordInside, setRecordInside] = useState(false)
  const showRecordMode = useCallback((mode: RecordModeId) => {
    setRecordModeId(mode)
    setRecordInside(true)
    storeRecordMode(browserStorage(), mode)
  }, [])
  const showRecordList = useCallback(() => setRecordInside(false), [])
  /** Brings up Sing, in the Record panel of the Mic: where the voice that plays the Keys is set up, and where it says what it could not do. */
  const showSing = useCallback(() => {
    showChain('input')
    showRecordMode('sing')
  }, [showChain, showRecordMode])
  const promptShown = recordInside && recordModeId === 'play'
  // Play this: a chord, a pattern or a phrase to play, shown while its controls are the ones open.
  const prompt = usePrompt({
    engineRef,
    storage: browserStorage(),
    scale,
    chord: () => (answerChord === null ? null : (chordSetup.degrees[answerChord] ?? null)),
    shown: promptShown,
    marks: promptMarks,
  })
  // Tape: a reel recorded from the input, the keys or the piece, played at a speed the hand moves; and Shadow inside it.
  const reel = useReel({
    engineRef,
    started,
    storage: browserStorage(),
    ensureInput: async () => {
      if (input.captureRef.current.enabled) return true
      return input.ensure()
    },
    inputRefusal: (needs, again) => modeInputRefusal(needs, again, input.refusal()),
    keep,
  })
  // The open window: the live input left listening, of which only what stood out from the room is kept.
  const openWindow = useOpenWindow({
    engineRef,
    started,
    storage: browserStorage(),
    ensureInput: async () => {
      if (input.captureRef.current.enabled) return true
      return input.ensure()
    },
    inputRefusal: (needs, again) => modeInputRefusal(needs, again, input.refusal()),
    keep,
    toGrains: (soundId, name) => {
      // The Record panel, with Grains shown: the Mic chain has it.
      showChain('input')
      showRecordMode('grains')
      void grains.open(soundId, name)
    },
  })
  // Instrument: notes played into the live input are caught and laid over the keys, and Stop makes an instrument of them.
  const sampling = useSampleInstrument({
    engineRef,
    started,
    storage: browserStorage(),
    ensureInput: async () => {
      if (input.captureRef.current.enabled) return true
      return input.ensure()
    },
    inputRefusal: (needs, again) => modeInputRefusal(needs, again, input.refusal()),
    keep,
    made,
    loadMadeInstrument: (id) => loadMadeInstrument(id),
  })
  // Pull instrument: a recording opened in a window with its notes and hits found, to keep some and make an instrument of them.
  const pull = usePullInstrument({
    engineRef,
    started,
    load: async (soundId) => {
      const url = sampleUrl(soundId)
      return url ? ((await ensureSampleLoaded(soundId, url)) ?? null) : null
    },
    keep,
    made,
    loadMadeInstrument: (id) => loadMadeInstrument(id),
  })
  // Instruments in and out as files: an .sfz or .dspreset with its samples.
  const instrumentFiles = useInstrumentFiles({
    engineRef,
    keep,
    made,
    loadMadeInstrument: (id) => loadMadeInstrument(id),
    takeAudio: (sampleId) => takes.audio(sampleId),
    encodeWav,
    save: saveBlob,
  })
  // Edit sounds: the sounds of a made instrument in a window, each as a wave, to set where it starts and stops and how it fades.
  // While the piece plays the instrument an edit stays in the piece; the library's is changed only by a save to it.
  const instrumentEditor = useInstrumentEditor({
    engineRef,
    made,
    instruments: madeLibrary.instruments,
    playing: namedInstrument,
    playingNow: () => arrangement.snapshot.instrument,
    // Through the engine once it runs, so a tool is held off the sounds a person has just edited; before that the piece is written as it is.
    namePlaying: (instrument, label, author) => {
      const engine = engineRef.current
      return engine ? engine.nameMadeInstrument(instrument, label, author) : arrangement.nameMadeInstrument(instrument, label)
    },
    takeAudio: (sampleId) => takes.audio(sampleId),
    onHear: stopAuditions,
  })
  // Walk. On a remote, Catch records from this station's own microphone and sends the file to the main station;
  // on the main station each part is taken, and the whole catch kept as a take.
  const walkRemote = remotePresses.remote
  const walkCall = useMemo(() => (walkRemote ? (tool: string, args: unknown) => walkRemote.commands.call(tool, args) : null), [walkRemote])
  const walk = useWalk({ call: walkCall, mainName: remotePresses.mainName, storage: browserStorage() })
  const walkInbox = useWalkInbox({ engineRef, keep })
  // The ways that are at work now, shown or not.
  const recordRunning = useMemo(() => {
    const running: RecordModeId[] = []
    if (sing.on) running.push('sing')
    if (freeze.held) running.push('freeze')
    if (grains.sounding) running.push('grains')
    if (answer.on) running.push('answer')
    if (reel.recording || reel.playing || reel.shadow) running.push('tape')
    if (sampling.recording) running.push('instrument')
    return running
  }, [sing.on, freeze.held, grains.sounding, answer.on, reel.recording, reel.playing, reel.shadow, sampling.recording])
  const keepNow = keep.keep
  const midiKeep = useCallback(() => void keepNow(), [keepNow])
  // A ghost on the field was pressed: that section is the one to keep.
  const keepGhost = useCallback((section: number, from: KeepChannel) => void keepNow(section, from), [keepNow])

  /** A take has just been recorded: list it, keep it, and show its waveform. */
  function keepTake(summary: TakeSummary, audio: PlanarAudio, loaded: LoadedSample) {
    void takes.add(summary, audio)
    setSampleInfo((previous) =>
      new Map(previous).set(summary.id, {
        peaks: loaded.peaks,
        analysis: loaded.analysis,
        durationSec: loaded.durationSec,
        colorwave: analyzeAudioBufferColorwave(loaded.buffer),
      }),
    )
  }

  // Takes that cannot be deleted now: on the field, what a made sound is made from, or the sounds of a made instrument.
  const takesInUse = useMemo(() => {
    const used = new Set<number>()
    for (const sound of sounds) if (sound.strokes > 0 && isTakeSampleId(sound.sampleId)) used.add(sound.sampleId)
    for (const sound of madeLibrary.sounds) {
      if (sound.source !== null && isTakeSampleId(sound.source)) used.add(sound.source)
    }
    for (const instrument of madeLibrary.instruments) used.add(instrument.take)
    return used
  }, [sounds, madeLibrary.sounds, madeLibrary.instruments])

  function deleteTake(take: SampleItem) {
    if (takesInUse.has(take.id)) return
    if (playingSampleId === take.id) stopSample()
    engineRef.current?.forgetSample(take.id)
    setSampleInfo((previous) => {
      const next = new Map(previous)
      next.delete(take.id)
      return next
    })
    if (brushSample?.id === take.id) setBrushSample(null)
    proposals.dropSound(take.id)
    void takes.remove(take.id)
  }

  /** Hands a take to the browser as a WAV file, as it was recorded; false when its audio is gone. */
  async function saveTake(take: SampleItem): Promise<boolean> {
    const audio = await takes.audio(take.id)
    if (!audio) return false
    saveBlob(new Blob([encodeWav(audio)], { type: 'audio/wav' }), `${take.name}.wav`)
    return true
  }

  // The stroke the brush is laying, until its gesture ends: the length and level it is
  // given on the way are part of painting it, and the step is named for that.
  const paintingRef = useRef<string | null>(null)
  const changeClip = useCallback(
    (clip: SampleRegion) => {
      arrangement.commit(
        // The field may hand back the stroke as it laid it, before it heard which variant it plays: that stays.
        arrangement.strokes.map((item) =>
          item.id !== clip.id
            ? item
            : clip.variant === undefined && item.variant !== undefined && item.sampleId === clip.sampleId
              ? { ...clip, variant: item.variant }
              : clip,
        ),
        paintingRef.current === clip.id ? 'Paint stroke' : 'Edit stroke',
      )
    },
    [arrangement],
  )

  // A piece saved before a pan took one channel as it takes two listens for its sounds
  // (audio/one-channel.ts). A folder added under Local is listed whatever piece is open, and may list
  // another file under the number of one of its Local sounds: that file says nothing of the piece's sound.
  const isPieceAudio = useCallback(
    (sampleId: number): boolean => {
      const sound = arrangement.snapshot.sounds.find((entry) => entry.sampleId === sampleId)
      if (!sound?.local) return true
      const { opened, watched } = localListsRef.current
      return isLocalFileOf({ id: sampleId, name: sound.name }, opened, watched)
    },
    [arrangement],
  )
  // A piece that comes in asks whether the audio of its sounds is here already: what is in the engine is not loaded again.
  useEffect(() => {
    arrangement.listenWith((sampleId) =>
      isPieceAudio(sampleId) ? engineRef.current?.sample(sampleId)?.buffer.numberOfChannels : undefined,
    )
    return () => arrangement.listenWith(null)
  }, [arrangement, isPieceAudio])
  // A local sound first painted with is asked which folder added its file is in: the piece keeps the folder's name beside
  // the sound's, and two files of one name in two folders are told apart when they are listed again (`watchedIds`).
  useEffect(() => {
    arrangement.placeWith((sampleId) => localFolderOfRef.current.get(sampleId))
    return () => arrangement.placeWith(null)
  }, [arrangement])
  // Sounds get into the engine through here, when asked for and ahead of it (see use-sample-loader.ts).
  const sampleLoading = useSampleLoader({
    engineRef,
    started,
    made: (sampleId) => made.sound(sampleId),
    sampleUrl,
    takeAudio: (sampleId) => takes.audio(sampleId),
    inUse: (sampleId) =>
      brushSample?.id === sampleId ||
      sounds.some((sound) => sound.sampleId === sampleId) ||
      pieceVariantsRef.current.has(sampleId),
    setSampleInfo,
    setSampleFaults,
    // Strokes of a sound were skipped while it had no audio; queue them now.
    onAudio: resetSchedule,
    // The audio of one of the piece's sounds is here: one still to be heard is carried over now.
    onHeard: (sampleId, channels) => {
      if (isPieceAudio(sampleId)) arrangement.heard(sampleId, channels)
    },
    // Factory sounds are rendered in the key of the piece, and follow it (use-generate.ts).
    factoryShift: generate.shift(),
    factoryShiftOf: generate.renderedShift,
    factoryRendered: generate.noteFactoryRender,
    // The ones that keep time are rendered at the tempo of the piece, and follow that too.
    factoryTempo: generate.tempo,
    factoryTempoOf: generate.renderedTempo,
    // They and the made sounds that play notes are rendered in the piece's tuning, on its root, and follow that as well.
    tuning: { tuning, root: scale.root },
    factoryTuningOf: generate.renderedTuning,
  })
  sampleLoadingRef.current = sampleLoading
  const { ensureSampleLoaded, preloadSample, retryFailed: retryPreloads } = sampleLoading

  // The ghosts that wait count as the strokes do wherever a variant is chosen: one of a factory sound came with
  // its variant (agent/tools/proposals.ts), a stroke laid before it is kept should not be the same one while the
  // piece has room, and one laid once the piece is full can share a ghost's, as it can a stroke's.
  const offeredStrokes = () => proposals.snapshot.waiting.map((proposal) => proposal.stroke)

  // Every stroke of a factory sound plays a variant of it (stroke-variants.ts).
  // The next one of a sound is made ready ahead, so its audio is there as the
  // stroke is laid: for the brush, in focus mode for every sound of the hand, since a
  // throw lays strokes of any of them, for a sound being dragged, and after each stroke.
  function prepareVariant(sampleId: number) {
    const sample = isVariantSampleId(sampleId) ? undefined : factorySample(sampleId)
    if (!sample) return
    const next = nextVariant([...arrangement.strokes, ...offeredStrokes()], sample.sound, arrangement.snapshot.seed, varyRef.current)
    const audio = next === null || next === sampleId ? null : strokeAudio({ sampleId, url: sample.url }, next)
    if (next === null || !audio) {
      preparedVariantsRef.current.delete(sampleId)
      return
    }
    preparedVariantsRef.current.set(sampleId, next)
    preloadSample(next, audio.url, 'near')
  }

  /**
   * The variant a stroke of this sound laid now plays: the next of its sound at the amounts Vary is at, or one the
   * piece has once it holds as many as it may. Made ready ahead, its audio is here; laid sooner, the stroke has it a
   * moment later (the piece's variants are loaded below), as a stroke of a sound still being read does.
   */
  function takeVariant(sampleId: number, among: readonly SampleRegion[] = arrangement.strokes): number | undefined {
    return variantToLay([...among, ...offeredStrokes()], sampleId, arrangement.snapshot.seed, varyRef.current, (variant) => {
      // One whose audio could not be made is not given to another stroke.
      for (const attempt of failedLoadsRef.current) if (attempt.startsWith(`${variant} `)) return true
      return false
    })
  }

  /** A new stroke as it is laid: with its variant, unless it came with one. */
  function varied(stroke: SampleRegion, among: readonly SampleRegion[] = arrangement.strokes): SampleRegion {
    // On a remote a new stroke is of its sound as it is listed: which variant comes next is the main station's to say.
    if (remotePresses.remotely()) return plainStroke(stroke)
    if (stroke.variant !== undefined) return stroke
    const variant = takeVariant(stroke.sampleId, among)
    return variant === undefined ? stroke : { ...stroke, variant }
  }

  // In focus mode the whole hand is about to be laid, not the brush alone: Scatter throws all of it at once, and Any takes its sounds in turn.
  // Outside it the hand is out of sight and costs nothing until it is dealt or thrown from Find, by a key or by an agent.
  const [handUsed, setHandUsed] = useState(false)
  const handAhead = focus.on || handUsed ? handState.ids.filter((id) => id !== null).join(' ') : ''
  const aheadNow = () => soundsAhead(brushSample?.id ?? null, handAhead === '' ? [] : handAhead.split(' ').map(Number))
  useEffect(() => {
    if (!started) return
    preparedVariantsRef.current.clear()
    for (const sampleId of aheadNow()) prepareVariant(sampleId)
    // The seed and the amounts decide which variant is next; the strokes are read when it is asked for.
    // The count of the factory sounds stands for the packs arriving: a pack's sound is no recipe until then.
    // Nothing makes one the brush or keeps it in the hand before that today (no list has it yet, and the hand
    // lets go of a sound it cannot find); should one be ahead by then, it is made ready when they arrive.
  }, [started, brushSample?.id, vary, seed, handAhead, factoryItems.length])

  // The variants a piece's strokes play are loaded as its sounds are: a saved piece, an undo, a paste.
  const pieceVariantIds = [...pieceVariants.keys()].join(' ')
  const ghostVariantIds = proposed.flatMap((proposal) => proposal.stroke.variant ?? []).join(' ')
  // Which variant is next follows from the ones the strokes and the ghosts play. When those change by another way
  // than a stroke laid here (an undo, strokes removed, another piece opened, a ghost proposed or dropped), what was
  // made ready is looked at again, so the next stroke takes what the piece as it stands would, and a piece that is
  // full takes none.
  useEffect(() => {
    if (!started) return
    // The brush and the hand too: a piece that was full made nothing ready, and may have room again.
    for (const sampleId of new Set([...aheadNow(), ...preparedVariantsRef.current.keys()])) prepareVariant(sampleId)
  }, [started, pieceVariantIds, ghostVariantIds])
  useEffect(() => {
    if (!started) return
    for (const [variant, url] of pieceVariantsRef.current) {
      // A pass of a way the piece names is kept until no stroke names it (way-pass-keeper.ts).
      const pass = isWayTakeSampleId(variant)
      if (pass) wayPasses.hold(variant)
      const attempt = `${variant} ${url}`
      if (failedLoadsRef.current.has(attempt) || engineRef.current?.sample(variant)) continue
      const load = ensureSampleLoaded(variant, url)
      if (pass) wayPasses.hold(variant, load)
      void load.catch(() => {
        // Its strokes stay silent, as a sound's do that cannot be reached.
        failedLoadsRef.current.add(attempt)
      })
    }
  }, [started, pieceVariantIds])
  // And a pass of a way that the piece's strokes name no longer (another way set, an undo, a stroke removed) is let go of.
  useEffect(() => {
    wayPasses.letGo()
  }, [pieceVariantIds])

  // The packs' presets, their chains and their sounds are scripts of their own
  // (factory-packs.ts, factory-sounds.ts): fetched once the page is up, so the
  // Presets list, the Chains list and the Factory tab have them before they
  // are opened.
  useEffect(() => {
    const fetch = () => {
      void loadPacks().catch(() => undefined)
      void loadPackChains().catch(() => undefined)
      void loadSoundPacks().catch(() => undefined)
    }
    if (typeof requestIdleCallback === 'function') {
      const id = requestIdleCallback(fetch, { timeout: 2000 })
      return () => cancelIdleCallback(id)
    }
    const timer = setTimeout(fetch, 300)
    return () => clearTimeout(timer)
  }, [])

  // What is likely to be asked for next is made ready before it is: the row
  // the pointer is on or heading for, the rows an arrow key is walking
  // towards, and at leisure whatever a list shows (see warm-intent.ts).
  useWarmIntent(
    {
      sample: (key, urgency) => {
        const sample = library.get(Number(key))
        // A pack's sound is made ready when the pointer or the arrow keys reach it, not for being on
        // screen: there are thousands, and every one made ready is rendered and kept.
        if (!sample || (urgency === 'idle' && factorySample(sample.id)?.sound.pack !== undefined)) return
        // Nor is a long recording of the watched folder: decoded, a few minutes are hundreds of megabytes.
        if (urgency === 'idle' && longRecordingsRef.current.has(sample.id)) return
        preloadSample(sample.id, sample.url, urgency)
      },
      preset: (key, urgency) => {
        const preset = presetById(key) ?? madeLibrary.presets.find((made) => made.id === key)
        if (preset) factory.warmPreset(preset, urgency)
      },
      chain: (key, urgency) => {
        const chain = chainById(key) ?? madeLibrary.chains.find((made) => made.id === key)
        if (chain) factory.warmChain(chain, urgency)
      },
      // An instrument on one of its own presets, as the instrument picker lists it: "<device>:<preset>".
      'device-preset': (key, urgency) => {
        const at = key.indexOf(':')
        const device = describeFactoryDevice(key.slice(0, at))
        if (at > 0 && device) factory.warmPreset(devicePresetPatch(device, key.slice(at + 1)), urgency)
      },
      // An effect on one of its presets, as its preset list has it: "<device>:<preset>". One the person saved goes by its knob values.
      'effect-preset': (key, urgency) => {
        const at = key.indexOf(':')
        const device = describeFactoryDevice(key.slice(0, at))
        if (at <= 0 || !device) return
        const name = key.slice(at + 1)
        const own = made.effectPreset(device.id, name)
        factory.warmChain(effectPresetPatch(device, name, own && fittedEffectPreset(own).params), urgency)
      },
      device: (key) => warmDevice(key),
    },
    // Said again when there is something new to prepare with or for.
    `${started} ${brushSample?.id ?? ''} ${openedSamples.length} ${watchedSounds.length} ${samples.length} ${madeSamples.length} ${scale.root} ${scale.scale}`,
  )

  // Every device's module is fetched and compiled once audio runs, while the page has nothing else to do: picking an instrument or adding an effect then only has to start it.
  useEffect(() => {
    if (started) return warmDevicesAtLeisure()
  }, [started])

  // The audition asked for last: a row landed on while another is still being read takes its place.
  const auditionAskRef = useRef(0)
  // The sample asked for and not yet heard: its row shows stop, without the line that runs with the sound.
  const [readingSampleId, setReadingSampleId] = useState<number | null>(null)
  // Where in its sound the sample that sounds was started, in seconds, a count that goes up at each start,
  // and whether it is a row this station's engine plays, which says where its play stands.
  const [playingFrom, setPlayingFrom] = useState({ sec: 0, turn: 0, here: false })

  /**
   * On a remote a sound is heard on the main station. Its row shows it as asked for until that station
   * has it playing, and then for as long as the sound is known to be. False where this station plays.
   */
  function auditionOnMain(sampleId: number): boolean {
    const heard = remotePresses.audition(sampleId)
    if (!heard) return false
    const ask = ++auditionAskRef.current
    clearAuditionEnd()
    setPlayingSampleId(null)
    setReadingSampleId(sampleId)
    void heard.then((took) => {
      if (ask !== auditionAskRef.current) return
      setReadingSampleId(null)
      if (!took) return
      const knownSec = shownInfo.get(sampleId)?.durationSec ?? soundEntries.find((entry) => entry.id === sampleId)?.durationSec
      // The main station plays a row whole, however long it is.
      markSamplePlaying(sampleId)
      if (knownSec) endSampleMarkIn(sampleId, knownSec)
    })
    return true
  }

  /**
   * Plays a sound as its row in the browser does: once, at the preview volume, from `fromSec` into
   * it. The start of the sound unless the preview position at the foot of the browser put it elsewhere.
   */
  async function playSample(sample: SampleItem, fromSec = 0) {
    if (auditionOnMain(sample.id)) return
    const engine = engineRef.current
    if (!engine) return
    const ask = ++auditionAskRef.current
    // It is the sound that sounds, put somewhere else in itself: it goes on from there at once. A drag
    // along the preview position asks many times a second, and none of them waits to be read.
    if (engine.heardPosition()?.sampleId === sample.id) {
      setReadingSampleId(null)
      hearSample(engine, sample.id, fromSec)
      return
    }
    // One thing is auditioned at a time: what sounded stops now, and the row
    // asked for is marked as being read, so Space stops it even before it is heard.
    factory.preview.stop()
    engine.stopSample()
    clearAuditionEnd()
    setPlayingSampleId(null)
    setReadingSampleId(sample.id)
    try {
      await ensureSampleLoaded(sample.id, sample.url)
      // Walking the list with the arrows asks for row after row: only the last one sounds.
      if (ask !== auditionAskRef.current) return
      // A sound whose audio is not here (a pack's sound while the packs cannot be fetched) plays nothing,
      // and has no length to end the mark on: its row is not marked as playing.
      if (!engine.sample(sample.id)) return
      hearSample(engine, sample.id, fromSec)
    } catch {
      if (ask === auditionAskRef.current) setPlayingSampleId(null)
    } finally {
      if (ask === auditionAskRef.current) setReadingSampleId(null)
    }
  }

  /** Has the engine play a row whose audio is here, and marks it for as long as it sounds: the engine says when it has played out. */
  function hearSample(engine: LiveEngine, sampleId: number, fromSec: number) {
    engine.playSample(sampleId, {
      atPreviewVolume: true,
      fromSec,
      onEnded: () => setPlayingSampleId((current) => (current === sampleId ? null : current)),
    })
    markSamplePlaying(sampleId, engine.heardPosition()?.atSec ?? fromSec, true)
  }

  function stopSample() {
    // A sample still being read is not to start once it has been.
    auditionAskRef.current += 1
    setReadingSampleId(null)
    // What this station set sounding on its main station stops there.
    remotePresses.stopAudition()
    engineRef.current?.stopSample()
    clearAuditionEnd()
    setPlayingSampleId(null)
  }

  function clearAuditionEnd() {
    if (auditionEndRef.current !== null) clearTimeout(auditionEndRef.current)
    auditionEndRef.current = null
  }

  /**
   * Marks the sample that just started to sound, `fromSec` into it: its row shows stop, and the
   * line along the row runs from there. A row the engine plays (`here`) says where its play stands
   * and when it has played out; what does not say so (the main station of a remote, the brush heard
   * while painting) has its mark ended by `endSampleMarkIn`, and the preview position stays at rest.
   */
  function markSamplePlaying(sampleId: number, fromSec = 0, here = false) {
    clearAuditionEnd()
    setPlayingSampleId(sampleId)
    setPlayingFrom((before) => ({ sec: fromSec, turn: before.turn + 1, here }))
  }

  /** Ends a sample's mark when it has sounded for `sec` seconds: for what plays it and does not say when it is done. */
  function endSampleMarkIn(sampleId: number, sec: number) {
    clearAuditionEnd()
    auditionEndRef.current = setTimeout(() => {
      auditionEndRef.current = null
      setPlayingSampleId((current) => (current === sampleId ? null : current))
    }, sec * 1000)
  }

  /** How far into its sound the row being heard is, in seconds: read each frame by the preview position. Null where this station does not play it. */
  const previewPosition = useCallback(() => engineRef.current?.heardPosition()?.atSec ?? null, [])

  /** Whatever the browser is auditioning stops: a sample, a preset or a chain. The loop and a stroke being painted are heard on their own. */
  function stopAuditions() {
    stopSample()
    factory.preview.stop()
  }

  function forgetSampleInfo(sampleId: number) {
    setSampleInfo((previous) => {
      if (!previous.has(sampleId)) return previous
      const next = new Map(previous)
      next.delete(sampleId)
      return next
    })
  }

  /** Takes audio rendered in the page as a made sound's audio; `replacing` swaps what its strokes play. */
  function adoptMadeSample(
    sampleId: number,
    audio: PlanarAudio,
    replacing: boolean,
  ): Promise<LoadedSample | null> {
    return adoptMade(
      {
        engine: engineRef.current,
        playingSampleId,
        stopSample,
        brushSampleId: brushSample?.id ?? null,
        resetSchedule,
        setSampleInfo,
        setSampleFaults,
        sourceLoaded: (id, durationSec) => arrangement.sourceLoaded(id, heldDurationSec(arrangement.bpm, id, durationSec) ?? durationSec),
      },
      sampleId,
      audio,
      replacing,
    )
  }

  /** Made sounds that cannot be deleted now: on the timeline, or what another made sound is made from. */
  const madeInUse = useMemo(() => {
    const used = new Set<number>()
    for (const sound of sounds) if (sound.strokes > 0) used.add(sound.sampleId)
    for (const sound of madeLibrary.sounds) if (sound.source !== null) used.add(sound.source)
    return used
  }, [sounds, madeLibrary.sounds])

  /** The samples with a stroke on the field: the browser's "In this piece". */
  const samplesInPiece = useMemo(() => {
    const used = new Set<number>()
    for (const sound of sounds) if (sound.strokes > 0) used.add(sound.sampleId)
    return used
  }, [sounds])

  function removeMadeSound(sampleId: number) {
    if (playingSampleId === sampleId) stopSample()
    if (!made.removeSound(sampleId)) return
    engineRef.current?.forgetSample(sampleId)
    resetSchedule()
    forgetSampleInfo(sampleId)
    if (brushSample?.id === sampleId) setBrushSample(null)
    proposals.dropSound(sampleId)
  }

  /**
   * Local sounds whose audio is no longer theirs: `gone` went away, and the
   * rest of `ids` are another file under the same name now. What was read of
   * them is let go. The strokes of a sound that went away stay in the
   * arrangement and fall silent; a file of the same name brings them back.
   */
  function letLocalSoundsGo(ids: ReadonlySet<number>, gone: ReadonlySet<number> = ids) {
    if (ids.size === 0) return
    if (playingSampleId != null && ids.has(playingSampleId)) {
      stopSample()
    }
    for (const id of ids) {
      engineRef.current?.forgetSample(id)
    }
    resetSchedule()
    setSampleInfo((previous) => {
      const next = new Map(previous)
      for (const id of ids) next.delete(id)
      return next
    })
    if (brushSample && gone.has(brushSample.id)) setBrushSample(null)
  }

  /**
   * The files of the folders under Local changed: a folder was added, read or
   * taken off the list, the app answered, a file arrived or went, or one was
   * written again, which gives it another address under the id it had. So
   * does a file that is another sound's by now: an id is one file's at a time.
   */
  function changeLocalSounds(recordings: SampleItem[], added: ReadonlyMap<string, readonly SampleItem[]>) {
    // Every sound kept until now, also of a folder that is off the list by this render and no longer among those listed.
    const before = [...watchedSounds, ...[...addedSounds.values()].flat()]
    const now = new Map([...recordings, ...[...added.values()].flat()].map((sample) => [sample.id, sample.url]))
    const gone = new Set(before.filter((sample) => !now.has(sample.id)).map((sample) => sample.id))
    const rewritten = before.filter((sample) => now.has(sample.id) && now.get(sample.id) !== sample.url)
    const stale = new Set([...gone, ...rewritten.map((sample) => sample.id)])
    letLocalSoundsGo(stale, gone)
    if (stale.size > 0) {
      // Only what changed is tried afresh: a file that cannot be read still says so on its row.
      failedLoadsRef.current.clear()
      retryPreloads()
      setSampleFaults((faults) => withoutFaults(faults, [...stale]))
    }
    setWatchedSounds(recordings)
    setAddedSounds(added)
  }

  /** Sends audio to the account's library, as the Library tab's Upload does with a file. */
  function uploadSample(name: string, wav: ArrayBuffer): Promise<void> {
    return accountLibrary.add(name, new File([wav], `${name}.wav`, { type: 'audio/wav' }))
  }

  function deleteLibrarySample(sampleId: number): Promise<void> {
    return accountLibrary.remove(sampleId)
  }

  /** Decodes a sound and tells the arrangement its real length; its strokes then take it. */
  async function loadSound(sampleId: number) {
    const url = sampleUrl(sampleId)
    if (!engineRef.current || !url) return
    const attempt = `${sampleId} ${url}`
    if (failedLoadsRef.current.has(attempt)) return
    try {
      const loaded = await ensureSampleLoaded(sampleId, url)
      if (loaded) {
        // What came back may be the render of the tempo before, still in the engine until the new one lands.
        const durationSec = heldDurationSec(arrangement.bpm, sampleId, loaded.durationSec) ?? loaded.durationSec
        arrangement.sourceLoaded(sampleId, durationSec)
        proposals.sourceLoaded(sampleId, durationSec)
      }
    } catch {
      // Unreachable sample: its strokes stay on the field, silent, at the length they have.
      failedLoadsRef.current.add(attempt)
    }
  }

  /** Makes a sample the brush and switches to painting; decoding it tells the field its length and kind. */
  function pickBrush(sample: SampleItem) {
    // On a remote a stroke is the main station's to play: a sound it does not have is no brush.
    if (remoteSounds && !remoteSounds.mayPaint(sample.id)) return
    setBrushSample(sample)
    colourSample(sample.id)
    setSelectedId(null)
    setTool('paint')
    void ensureSampleLoaded(sample.id, sample.url).catch(() => {
      // Unreachable sample: it can still be painted, at a placeholder length.
    })
  }

  // Painting is playing: the brush sounds while it is held, unless the loop is
  // already running and will play the stroke itself.
  function startPaintAudition(sampleId: number) {
    stopAuditions()
    if (remotePresses.remotely()) {
      // On a remote the brush is heard on the main station, unless its loop runs and will play the stroke itself.
      if (transportRef.current !== 'playing') auditionOnMain(sampleId)
      return
    }
    const engine = engineRef.current
    const buffer = engine?.sample(sampleId)?.buffer
    if (!engine || transportRef.current === 'playing' || !buffer) return
    engine.playSample(sampleId)
    markSamplePlaying(sampleId)
    // The audition voice plays as much of the sound as it holds, and does not say when it is done.
    endSampleMarkIn(sampleId, auditionSeconds(buffer))
  }

  // A line that says what a press with little to show for it did, and goes after a moment. Fingers tapped the
  // field: two undo and three redo, as in a drawing app, with no key seen pressed and the cell for it maybe put
  // away. And Again: the stroke it varied stands where it stood. Again's line is a sentence, so it stands where
  // the status bar has its hint, and among the top bar's notes only where there is no status bar.
  // So is what a stroke's chords were set to (stroke-chords.ts): the stroke shows one chord of them at a time.
  // And what a split cut (stroke-split.ts): the pieces lie where the stroke lay, with only a seam to show for it.
  // And what an edit of a part of a stroke did (stroke-range.ts): it is cut at the two ends of the part, as a split cuts.
  const [tapNote, setTapNote] = useState<{ says: string; of: PassingLine } | null>(null)
  const tapNoteTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  function sayInPassing(says: string, of: PassingLine) {
    if (tapNoteTimer.current !== null) clearTimeout(tapNoteTimer.current)
    setTapNote({ says, of })
    tapNoteTimer.current = setTimeout(
      () => {
        tapNoteTimer.current = null
        setTapNote(null)
      },
      of === 'tap' ? TAP_NOTE_MS : AGAIN_NOTE_MS,
    )
  }
  /**
   * Undo and Redo as they are pressed. On a remote the history is the main station's: the press goes
   * there, and a line says so in passing when it could not.
   */
  const undoStep = () => remotePresses.send('undo', {}) || arrangement.undo()
  const redoStep = () => remotePresses.send('redo', {}) || arrangement.redo()

  function fingerTap(action: FingerTapAction) {
    const label = action === 'redo' ? arrangement.redoLabel : arrangement.undoLabel
    const done = action === 'redo' ? redoStep() : undoStep()
    sayInPassing(historyLine(action, label, done), 'tap')
  }
  useEffect(
    () => () => {
      if (tapNoteTimer.current !== null) clearTimeout(tapNoteTimer.current)
    },
    [],
  )

  // The stroke the brush laid last, and the undo steps there were before it: see `takeBackPaint`.
  const lastPaintRef = useRef<{ clipId: string; before: readonly number[] } | null>(null)
  // The stroke Any last moved on for (focus mode): taken back, the round moves back with it.
  const turnedForRef = useRef<string | null>(null)

  // The strokes the last gesture laid (the brush, a drop, a throw of the hand, a sketch filled): what Again varies with no stroke selected.
  const lastLaidRef = useRef<readonly string[]>([])

  /** The strokes Again is about: the selected one, or with none selected the ones just laid that are still on the field. */
  function strokesToVary(): SampleRegion[] {
    if (selected) return [selected]
    const laid = new Set(lastLaidRef.current)
    return arrangement.strokes.filter((stroke) => laid.has(stroke.id))
  }
  /** The variant Again would give each of these strokes now (`variantAgain`). */
  function variedAgain(strokes: readonly SampleRegion[]) {
    return strokesVariedAgain(
      arrangement.strokes,
      strokes.map((stroke) => stroke.id),
      arrangement.snapshot.seed,
      varyRef.current,
      offeredStrokes(),
      (variant) => {
        // One whose audio could not be made is not given to a stroke.
        for (const attempt of failedLoadsRef.current) if (attempt.startsWith(`${variant} `)) return true
        return false
      },
    )
  }
  // The variant Again would give the selected stroke is made ready as the stroke is selected and after each press, as
  // the brush's next one is, so a press is heard at once. Not for the strokes just laid with none selected: a throw
  // of the hand is five of them, and they wait the moment a render takes.
  useEffect(() => {
    if (!started || !selected || remotePresses.remotely()) return
    for (const change of variedAgain([selected])) {
      const audio = change.variant === selected.sampleId ? null : strokeAudio(selected, change.variant)
      if (audio) preloadSample(change.variant, audio.url, 'near')
    }
    // Which one it is follows from the stroke, the variant it plays, the amounts and the seed; the other strokes are read as it is asked for.
  }, [started, selected?.id, selected?.variant, vary, seed])
  // Again takes a moment for a long sound that was not made ready: a second press meanwhile is let go, so each one is the next after the one before.
  const varyingRef = useRef(false)

  /**
   * Every audio a stroke plays, rendered and in the engine: its variant, each of its chords (stroke-chords.ts) or the
   * one it stays on, and each pass of its way (stroke-ways.ts).
   */
  async function strokeAudioReady(stroke: Pick<SampleRegion, 'sampleId' | 'variant' | 'chords' | 'stay' | 'way' | 'url'>): Promise<void> {
    await Promise.all(
      strokeAudioIds(stroke).map((id) => {
        const audio = id === stroke.sampleId ? null : strokeAudio(stroke, id)
        return audio ? passLoaded(id, audio.url) : null
      }),
    )
  }
  /** A sound's audio in the engine, as `ensureSampleLoaded` brings it; a pass of a way is kept from here (way-pass-keeper.ts). */
  function passLoaded(id: number, url: string): ReturnType<typeof ensureSampleLoaded> {
    const load = ensureSampleLoaded(id, url)
    if (isWayTakeSampleId(id)) wayPasses.hold(id, load)
    return load
  }

  /**
   * Again: the selected stroke, or the strokes just laid, take another variant of their sounds
   * (`variantAgain`), in one undo step. The audio is rendered first, so a stroke that is sounding plays what
   * it had until the other is there. A line says what it plays now, or why nothing was varied.
   */
  async function varyAgain() {
    const asked = strokesToVary()
    // On a remote which variant comes next is the main station's to say: the press goes there, by the strokes' ids.
    if (asked.length > 0 && remotePresses.send('vary_strokes', { strokeIds: asked.map((stroke) => stroke.id) })) return
    if (varyingRef.current) return
    const piece = arrangement.piece
    const varied = variedAgain(asked)
    if (varied.length === 0) {
      sayInPassing(againLine(asked, varied), 'again')
      return
    }
    // A stroke played a way (stroke-ways.ts) keeps it, with its passes counted anew on the notes of the new variant:
    // the way is taken off where fewer than two different passes are left, and the stroke is left as it is where the
    // piece has no room for the new passes.
    const given = new Map(varied.map((change) => [change.id, change]))
    const recounted = strokesRecounted(
      arrangement.strokes,
      asked.flatMap((stroke) => {
        const change = given.get(stroke.id)
        return change ? [{ ...stroke, variant: change.variant }] : []
      }),
    )
    if (recounted.given.length === 0) {
      sayInPassing(recounted.refused[0]?.why ?? againLine(asked, []), 'again')
      return
    }
    // A long sound takes a second or so to render where it was not made ready: a line says it is on its way.
    if (recounted.given.some((stroke) => stroke.variant !== undefined && !engineRef.current?.sample(stroke.variant))) {
      sayInPassing(asked.length === 1 ? `Again: another "${asked[0].name}" is being made.` : 'Again: other variants are being made.', 'again')
    }
    varyingRef.current = true
    const passesDone = wayPasses.making(recounted.given)
    try {
      const rendered = await Promise.all(
        recounted.given.map(async (to) => {
          const audio = to.variant !== undefined && to.variant !== to.sampleId ? strokeAudio(to, to.variant) : null
          if (!audio) return null
          try {
            // A stroke that takes chords in turn plays the variant on each of them, and one played a way each pass of
            // the way on it: all of that is made first.
            await strokeAudioReady(to)
            return to
          } catch {
            // One whose audio could not be made is not given to a stroke.
            failedLoadsRef.current.add(`${to.variant} ${audio.url}`)
            return null
          }
        }),
      )
      // The strokes may have changed while the audio was made: only one that still plays what it played takes the
      // other, on the chords and the way the audio was made for. One given other chords or another way meanwhile is
      // left: the variant on those was never made.
      if (arrangement.piece !== piece) return
      const taking = new Map(rendered.flatMap((to) => (to ? [[to.id, to] as const] : [])))
      const madeFor = new Map(asked.map((stroke) => [stroke.id, stroke]))
      const took: typeof varied = []
      const next = arrangement.strokes.map((stroke) => {
        const change = given.get(stroke.id)
        const to = taking.get(stroke.id)
        const from = madeFor.get(stroke.id)
        if (!change || !to || !from || stroke.variant !== change.was || !sameChords(stroke.chords, from.chords) || !sameWay(stroke.way, from.way)) return stroke
        took.push(change)
        return withWay({ ...stroke, variant: change.variant }, to.way)
      })
      if (took.length > 0) arrangement.commit(next, 'Vary again')
      // A way that the new notes took off says so, in the same step; a stroke the piece had no room for says that.
      const off = recounted.off.find((each) => took.some((change) => change.id === each.strokeId))
      const full = took.length === 0 && rendered.every((to) => to !== null) ? recounted.refused[0] : undefined
      sayInPassing(off?.says ?? full?.why ?? againLine(asked, took), 'again')
    } finally {
      varyingRef.current = false
      passesDone()
    }
  }

  // The chords of strokes (stroke-chords.ts) -----------------------------------------------------------------------

  // The newest ask for each stroke: one asked again while its audio was being made is let go for the newer.
  const chordAsksRef = useRef({ count: 0, of: new Map<string, number>() })
  // How many asks for each stroke's chords have ended, taken or not: the stroke's menu reads its own (stroke-menu.tsx).
  const [chordAsksEnded, setChordAsksEnded] = useState<ReadonlyMap<string, number>>(new Map())

  /**
   * Gives strokes chords, each its own (undefined takes a stroke's off), in one undo step. The audio of every
   * chord is rendered first, so a stroke that is sounding plays what it had until the others are there. A line
   * says what the stroke plays now, or why it took none.
   */
  async function giveChords(asked: readonly { id: string; chords: StrokeChords | undefined }[]) {
    if (asked.length === 0) return
    // On a remote the audio is the main station's to make: the ask goes there, a stroke at a time, by its id.
    if (remotePresses.remotely()) {
      for (const { id, chords } of asked) {
        remotePresses.send('set_stroke_chords', { strokeIds: [id], steps: [...(chords?.steps ?? [])], ...(chords ? { every: chords.every } : {}) })
      }
      return
    }
    const piece = arrangement.piece
    const asks = chordAsksRef.current
    const ask = (asks.count += 1)
    for (const { id } of asked) asks.of.set(id, ask)
    const madeFrom = new Map(arrangement.strokes.map((stroke) => [stroke.id, stroke]))
    // A stroke played a way (stroke-ways.ts) has a way or chords in turn: it is put on one chord, and given no more.
    const ofWay = asked.flatMap(({ id, chords }) => {
      const stroke = madeFrom.get(id)
      const why = stroke ? wayChordsRefusal(stroke, chords) : null
      return why ? [{ strokeId: id, why }] : []
    })
    const chorded = strokesGivenChords(
      arrangement.strokes,
      asked.filter(({ id }) => !ofWay.some((each) => each.strokeId === id)),
      keyShift,
    )
    // On another chord a stroke's way is counted anew: taken off under two different passes, kept to the piece's room.
    const recounted = strokesRecounted(arrangement.strokes, chorded.given)
    const { given } = recounted
    const refused = [...ofWay, ...chorded.refused, ...recounted.refused]
    const passesDone = wayPasses.making(given)
    const rendered = await Promise.all(
      given.map(async (stroke) => {
        try {
          await strokeAudioReady(stroke)
          return stroke
        } catch {
          // Chords whose audio could not be made are not given to a stroke.
          return null
        }
      }),
    )
    const newest = (id: string) => asks.of.get(id) === ask
    const taking = new Map(rendered.flatMap((stroke) => (stroke && newest(stroke.id) ? [[stroke.id, stroke] as const] : [])))
    // The asks this one was the last word on: each ends here, with the stroke on those chords or not.
    const ended = asked.filter(({ id }) => newest(id)).map(({ id }) => id)
    for (const id of ended) asks.of.delete(id)
    // The strokes may have changed while the audio was made: only one still of that sound, variant, chords and way takes them.
    if (arrangement.piece !== piece) {
      passesDone()
      return
    }
    const took: SampleRegion[] = []
    const next = arrangement.strokes.map((stroke) => {
      const to = taking.get(stroke.id)
      const from = madeFrom.get(stroke.id)
      if (!to || !from || stroke.sampleId !== to.sampleId || stroke.variant !== to.variant || !sameChords(stroke.chords, from.chords) || !sameWay(stroke.way, from.way)) return stroke
      const now = withWay(withChords(stroke, to.chords), to.way)
      took.push(now)
      return now
    })
    if (took.length > 0) arrangement.commit(next, took.some((stroke) => stroke.chords) ? 'Set chords' : 'Take chords off')
    passesDone()
    // The stroke's menu, where it is open, goes back to what the stroke has, taken as asked or not.
    if (ended.length > 0) {
      setChordAsksEnded((counts) => new Map([...counts, ...ended.map((id) => [id, (counts.get(id) ?? 0) + 1] as const)]))
    }
    if (taking.size === 0 && given.length > 0 && rendered.every((stroke) => stroke !== null)) return
    // A stroke that changed while the audio was made (an undo, another hand) stays as it now is, and nothing is said of it.
    // A way that the new chord took off says so, in the same step.
    const off = recounted.off.find((each) => took.some((stroke) => stroke.id === each.strokeId))
    const said = off
      ? off.says
      : took.length === 1
        ? `"${took[0].name}": ${chordsLine(took[0], keyShift)}.`
        : took.length > 1
          ? `${took.length} strokes were given their chords.`
          : (refused[0]?.why ?? (rendered.some((stroke) => stroke === null) ? 'The audio of these chords could not be made.' : null))
    if (said) sayInPassing(said, 'chords')
  }

  // How many times Random was pressed for a stroke: each press draws other chords, the same ones for the same piece.
  const randomChordsRef = useRef(new Map<string, number>())
  /** Random: chords nobody chose for a stroke, drawn from the piece's seed (`randomChords`). What it drew, or undefined for a sound with too few. */
  function giveRandomChords(stroke: SampleRegion): StrokeChords | undefined {
    // Random draws chords to take in turn, which a stroke played a way has no place for.
    const ofWay = wayTurnsRefusal(stroke)
    if (ofWay) {
      sayInPassing(ofWay, 'chords')
      return undefined
    }
    const press = randomChordsRef.current.get(stroke.id) ?? 0
    randomChordsRef.current.set(stroke.id, press + 1)
    const drawn = randomChords(stroke.sampleId, seededRandom(arrangement.snapshot.seed, 'chords', stroke.id, press))
    if (drawn) void giveChords([{ id: stroke.id, chords: drawn }])
    else sayInPassing(chordsRefusal(stroke) ?? `"${stroke.name}" has one chord it can be put on.`, 'chords')
    return drawn
  }

  // The way a stroke is played (stroke-ways.ts) -------------------------------------------------------------------

  /** What the model reads of this station's sounds: on a remote the made sounds are the main station's, and so are their notes. */
  const waySounds = (): WaySounds =>
    remotePresses.remotely()
      ? { seed: arrangement.snapshot.seed }
      : { seed: arrangement.snapshot.seed, made: (sampleId) => made.sound(sampleId) }
  // The newest ask for each stroke: one asked again while its passes were being made is let go for the newer.
  const wayAsksRef = useRef({ count: 0, of: new Map<string, number>() })
  // How many asks for each stroke's way have ended, taken or not: the stroke's menu reads its own (stroke-menu.tsx).
  const [wayAsksEnded, setWayAsksEnded] = useState<ReadonlyMap<string, number>>(new Map())

  /**
   * Sets, changes or takes off the way a stroke is played, in one undo step. The audio of every different pass is
   * rendered first, so a stroke that is sounding plays what it had until the passes are there. A newer ask for the
   * same stroke takes the place of an older one, which then leaves no step. A line says how the stroke is played
   * now, or why nothing was set.
   */
  async function giveWay(id: string, ask: WayAsk) {
    const was = arrangement.strokes.find((stroke) => stroke.id === id)
    if (!was) return
    const piece = arrangement.piece
    const asks = wayAsksRef.current
    const mine = (asks.count += 1)
    asks.of.set(id, mine)
    const newest = () => asks.of.get(id) === mine
    // The ask ends here, taken or not: the stroke's menu, where it is open, goes back to what the stroke has.
    const end = () => {
      if (!newest()) return false
      asks.of.delete(id)
      setWayAsksEnded((counts) => new Map([...counts, [id, (counts.get(id) ?? 0) + 1]]))
      return true
    }
    const { given, refused } = strokesGivenWay(arrangement.strokes, [id], ask, waySounds())
    const to = given[0]
    if (!to) {
      end()
      // None, on a stroke with no way, only takes back what was asked a moment ago: there is nothing to say of it.
      const nothing = ask.way === null && !was.way
      if (!nothing && refused[0]) sayInPassing(refused[0].why, 'way')
      return
    }
    // On a remote the audio is the main station's to make: the ask goes there, and its answer says what became of it.
    // One ask of a stroke at a time: a newer one waits for the answer to the one on its way and takes the place of any that waited.
    const sent = remotePresses.answer('set_stroke_way', wayAskArgs(id, ask), { latest: `way ${id}` })
    if (sent) {
      const answer = await sent
      if (!end()) return
      const why = wayAnswerWhy(answer, id)
      if (why) sayInPassing(why, 'way')
      return
    }
    // Several passes of a long sound take a moment to render: a line says they are on their way.
    const engine = engineRef.current
    if (engine && to.way && (wayAudioIds(to) ?? []).some((audio) => audio !== to.sampleId && !engine.sample(audio))) {
      sayInPassing(`The different passes of "${to.name}" are being made.`, 'way')
    }
    const passesDone = wayPasses.making([to])
    let failed = false
    try {
      await strokeAudioReady(to)
    } catch {
      failed = true
    }
    try {
      // A newer ask took this one's place: it leaves no step, and says nothing.
      if (!end()) return
      if (failed) {
        const of = to.way ? `${wayName(to.way.id)} on "${to.name}"` : `"${to.name}" without its way`
        sayInPassing(`The audio of ${of} could not be made: its way is as it was.`, 'way')
        return
      }
      if (arrangement.piece !== piece) return
      // The stroke may have changed while its passes were made: they were counted on the notes it had.
      const now = arrangement.strokes.find((stroke) => stroke.id === id)
      if (!now) return
      // And a stroke that stays was rendered on the pass it then stayed on.
      if (!soundsAsWhenAsked(now, was)) {
        sayInPassing(`"${was.name}" was changed while its passes were made: its way is as it was.`, 'way')
        return
      }
      arrangement.commit(
        arrangement.strokes.map((stroke) => (stroke.id === id ? withWay(stroke, to.way) : stroke)),
        to.way ? 'Set way' : 'Take way off',
      )
      sayInPassing(`"${to.name}": ${wayLine(to)}.`, 'way')
    } finally {
      passesDone()
    }
  }

  // The passes of a stroke, and Stay (stroke-passes.ts) ---------------------------------------------------------------

  /**
   * Plays what a stroke plays on a counted pass of its lane, once, beside the piece: the audio of that pass at the
   * preview volume, from where the stroke enters its sound. A pass the stroke sits out has nothing to hear.
   */
  function hearStrokePass(stroke: SampleRegion, on: number) {
    const plays = strokeOnPass(stroke, on, arrangement.snapshot.seed)
    if (!plays.sounds) {
      sayInPassing(`"${stroke.name}" sits pass ${on + 1} out: there is nothing to hear.`, 'stay')
      return
    }
    // On a remote the audio is the main station's, and so is the hearing of it: what stops an audition stops it there.
    if (remotePresses.auditionPass(stroke.id, on + 1)) return
    void playSample(
      { id: plays.audio, name: stroke.name, url: strokeAudio(stroke, plays.audio)?.url ?? stroke.url },
      // A stroke that plays backwards is heard forwards here, from the top of its sound.
      stroke.reversed ? 0 : stroke.offsetSec,
    )
  }

  // The newest ask for each stroke: one asked again while its audio was being made is let go for the newer.
  const stayAsksRef = useRef({ count: 0, of: new Map<string, number>() })

  /**
   * Stay: keeps strokes each on a counted pass of its own lane, or with null lets one move again, in one undo step.
   * The audio a stroke then plays is rendered first (the one chord it stays on, or every chord it takes in turn
   * again), so a stroke that is sounding plays what it had until that is there. A line says what the stroke does
   * now, or why nothing changed.
   */
  async function giveStay(asked: readonly { id: string; pass: number | null }[]) {
    if (asked.length === 0) return
    // On a remote the audio is the main station's to make: the ask goes there, a stroke at a time, by its id.
    if (remotePresses.remotely()) {
      // A pass the stroke cannot be kept on is said here, as where the station plays: the main station would only leave it be.
      let why: string | null = null
      for (const { id, pass: on } of asked) {
        const stroke = on === null ? undefined : arrangement.strokes.find((each) => each.id === id)
        const refused = stroke && on !== null ? stayRefusal(stroke, on, arrangement.snapshot.seed) : null
        if (refused) {
          why ??= refused
          continue
        }
        remotePresses.send('set_stroke_stay', on === null ? { strokeIds: [id], stay: false } : { strokeIds: [id], pass: on + 1 })
      }
      if (why) sayInPassing(why, 'stay')
      return
    }
    const piece = arrangement.piece
    const pieceSeed = arrangement.snapshot.seed
    const asks = stayAsksRef.current
    const ask = (asks.count += 1)
    for (const { id } of asked) asks.of.set(id, ask)
    const madeFrom = new Map(arrangement.strokes.map((stroke) => [stroke.id, stroke]))
    const { given, refused } = strokesGivenStay(arrangement.strokes, asked, pieceSeed)
    const rendered = await Promise.all(
      given.map(async (stroke) => {
        try {
          await strokeAudioReady(stroke)
          return stroke
        } catch {
          // A stroke whose audio could not be made stays as it is.
          return null
        }
      }),
    )
    const newest = (id: string) => asks.of.get(id) === ask
    const taking = new Map(rendered.flatMap((stroke) => (stroke && newest(stroke.id) ? [[stroke.id, stroke] as const] : [])))
    for (const { id } of asked) if (newest(id)) asks.of.delete(id)
    // The strokes may have changed while the audio was made: only one that still plays what it played takes the stay.
    if (arrangement.piece !== piece) return
    const took: SampleRegion[] = []
    const next = arrangement.strokes.map((stroke) => {
      const to = taking.get(stroke.id)
      const was = madeFrom.get(stroke.id)
      if (!to || !was || !playsAsWhenAsked(stroke, was)) return stroke
      const now = withStay(stroke, to.stay)
      took.push(now)
      return now
    })
    if (took.length > 0) arrangement.commit(next, took.some((stroke) => stroke.stay !== undefined) ? 'Stay' : 'Let it move')
    if (taking.size === 0 && given.length > 0 && rendered.every((stroke) => stroke !== null)) return
    // A stroke that changed while the audio was made (an undo, another hand) stays as it now is, and nothing is said of it.
    const said =
      took.length === 1
        ? `"${took[0].name}" ${stayLine(took[0], keyShift)}.`
        : took.length > 1
          ? took.every((stroke) => stroke.stay !== undefined)
            ? `${took.length} strokes stay, each on its pass.`
            : `${took.length} strokes move again from pass to pass.`
          : (refused[0]?.why ?? (rendered.some((stroke) => stroke === null) ? 'The audio of that pass could not be made.' : null))
    if (said) sayInPassing(said, 'stay')
  }

  /** Stay from Find: the selected stroke is kept on the pass its lane is on, or let move again where it stays. */
  function staySelected() {
    if (!selected) {
      sayInPassing('Stay is a stroke\'s: select one first.', 'stay')
      return
    }
    void giveStay([{ id: selected.id, pass: stayOf(selected) === undefined ? (lanePassOf.get(selected.sampleId) ?? pass) : null }])
  }

  // The stroke's menu: a right-click on it, Chords on its row, or the command (stroke-menu.tsx).
  // `on` is the place on the timeline it was asked for at, where a pointer asked: Split here cuts there.
  // `part` is the part of it Find asked for: the menu then opens there.
  const [strokeMenu, setStrokeMenu] = useState<{ id: string; at: MenuAt; on?: StrokeMenuPlace; part?: 'way' } | null>(null)
  const menuStroke = strokeMenu ? (regions.find((stroke) => stroke.id === strokeMenu.id) ?? null) : null
  // The menu of a stroke that is one of several selected is about all of them, where a row can be.
  const menuSeveral = menuStroke !== null && chosen.length > 1 && chosen.some((stroke) => stroke.id === menuStroke.id)
  // And the menu of a stroke with a part of it selected is about the part (`stroke-range.ts`).
  const menuPart = menuStroke !== null && range !== null && range.ids.includes(menuStroke.id) ? range : null
  const openStrokeMenu = useCallback((id: string, at: MenuAt, on?: StrokeMenuPlace) => {
    // A stroke that is one of several selected keeps them, and is then the one picked last: its menu has Merge for
    // them all, and Again, Mute and the rest of the page go by the stroke that was pressed.
    setSelection((previous) => (isSelected(previous, id) ? pickLast(previous, id) : selectOnly(id)))
    setStrokeMenu({ id, at, on })
  }, [])
  // The rest that asked for it was a palm's (timeline.tsx): that stroke's menu is shut, if it is the one open.
  const takeBackStrokeMenu = useCallback((id: string) => {
    setStrokeMenu((menu) => (menu?.id === id ? null : menu))
  }, [])
  // The menu of a sample in the list: a right-click on its row, or under a finger the ⋯ cell on it (`SampleMenu` in randomize.tsx).
  const [sampleMenu, setSampleMenu] = useState<{ sample: SampleItem; at: MenuAt } | null>(null)
  const openSampleMenu = useCallback((sample: SampleItem, at: MenuAt) => setSampleMenu({ sample, at }), [])
  // Clean audio and Pull instrument, as the menu of a sample and of a stroke have them (`sound-rows.tsx`): neither on a
  // remote, where both are the main station's to work, and both held until audio runs and at a sound that cannot be read.
  const soundTools = (soundId: number, name: string): SoundTools | undefined =>
    remoteSounds
      ? undefined
      : {
          onClean: () => void clean.open(soundId, name),
          onPull: () => void pull.open(soundId, name),
          held: !started ? SOUND_WAITS : sampleFaults.has(soundId) ? SOUND_UNREADABLE : undefined,
        }
  // Either window for the sound in hand, the selected stroke's or else the brush's: what Find's two commands do.
  function openSoundInHand(which: 'clean' | 'pull') {
    if (!grainsOpenable) return
    void (which === 'clean' ? clean : pull).open(grainsOpenable.soundId, grainsOpenable.name)
  }
  /**
   * The menu of the selected stroke, opened without a pointer: under the stroke's top left corner, where it is on
   * screen. With `part` it opens on that part of it: the Way part, with the keyboard on its lit cell.
   */
  function openSelectedStrokeMenu(under?: Element | null, part?: 'way') {
    if (!selected) {
      if (part === 'way') sayInPassing('A way is a stroke\'s: select one first.', 'way')
      else sayInPassing('Chords are a stroke\'s: select one first.', 'chords')
      return
    }
    const box = (under ?? document.querySelector(`[data-region="${CSS.escape(selected.id)}"]`))?.getBoundingClientRect()
    setStrokeMenu({ id: selected.id, at: box ? { x: box.left, y: box.bottom } : { x: 120, y: 120 }, ...(part ? { part } : {}) })
  }
  // What the menu shows of its stroke's way (stroke-ways.ts): the model's answer for that stroke, on the sounds this
  // station has. It is read again when the stroke, the seed or the made sounds change, and when a pack's sounds arrive.
  const onRemote = remoteSounds !== null
  const menuWayShown = useMemo(() => {
    if (!menuStroke) return null
    const sounds: WaySounds = onRemote ? { seed } : { seed, made: (sampleId) => made.sound(sampleId) }
    return wayShown(menuStroke, sounds)
  }, [menuStroke, seed, onRemote, made, madeLibrary.sounds, factoryItems.length])
  // An ask that ended changes nothing of what the model answers: only the count the menu reads.
  const menuWayAsksEnded = menuStroke ? (wayAsksEnded.get(menuStroke.id) ?? 0) : 0
  const menuWay = useMemo<StrokeMenuWay | null>(
    () => (menuWayShown ? { ...menuWayShown, asksEnded: menuWayAsksEnded } : null),
    [menuWayShown, menuWayAsksEnded],
  )
  // The same of the selected stroke, for the Way part of Randomize in the bottom bar (randomize-way.tsx), with its
  // own way drawn on its own notes: a picture for each of its different passes, as its pips stand.
  // Read from what a way reads of a stroke alone, so that a stroke being moved or drawn out draws nothing anew.
  const selectedPlayed = useMemo(
    () => (selected ? { sampleId: selected.sampleId, name: selected.name, url: selected.url, variant: selected.variant, chords: selected.chords, way: selected.way } : null),
    [selected?.sampleId, selected?.name, selected?.url, selected?.variant, selected?.chords, selected?.way],
  )
  const selectedWayShown = useMemo(() => {
    if (!selectedPlayed) return null
    const sounds: WaySounds = onRemote ? { seed } : { seed, made: (sampleId) => made.sound(sampleId) }
    return { shown: wayShown(selectedPlayed, sounds), passes: strokeWayPictures(selectedPlayed, sounds), here: strokeListPictures(selectedPlayed, sounds) }
  }, [selectedPlayed, seed, onRemote, made, madeLibrary.sounds, factoryItems.length])
  const selectedWayAsksEnded = selected ? (wayAsksEnded.get(selected.id) ?? 0) : 0
  const selectedWay = useMemo(
    () => (selectedWayShown ? { shown: { ...selectedWayShown.shown, asksEnded: selectedWayAsksEnded }, passes: selectedWayShown.passes, here: selectedWayShown.here } : null),
    [selectedWayShown, selectedWayAsksEnded],
  )

  function addClip(clip: SampleRegion) {
    lastPaintRef.current = { clipId: clip.id, before: arrangement.undoSteps }
    lastLaidRef.current = [clip.id]
    paintingRef.current = clip.id
    ensureSound(clip.sampleId, clip.name, clip.url)
    arrangement.commit([...arrangement.strokes, varied(clip)], 'Paint stroke')
    prepareVariant(clip.sampleId)
  }

  /**
   * A click of the brush turned out to be the first of a double-click on the
   * stroke under it: what it laid goes again. When that click is still the
   * last thing done it is undone, so it leaves no step of its own on the
   * history; after anything else, the stroke is deleted like any other.
   */
  function takeBackPaint(clipId: string) {
    const laid = lastPaintRef.current
    lastPaintRef.current = null
    // On a remote the step is the main station's to take back, which it does while that step is still
    // its last (`retract`): never a plain undo there, which would take back whatever that station did last.
    const taking = laid?.clipId === clipId ? remotePresses.takeBack(laid.before) : null
    if (taking) {
      void taking.then((taken) => {
        if (!taken && arrangement.strokes.some((item) => item.id === clipId)) removeClip(clipId)
      })
    } else {
      if (laid?.clipId === clipId) arrangement.undoSince(laid.before)
      if (arrangement.strokes.some((item) => item.id === clipId)) removeClip(clipId)
    }
    // In focus mode Any moved on for that stroke: it was none, so the same sound is next again.
    if (turnedForRef.current === clipId) hand.turn(-1)
    turnedForRef.current = null
  }

  /**
   * The copy a drag with the copy key carries, laid beside the stroke it was
   * taken from. It is part of the drag's gesture, so the copy and where it is
   * carried to are one undo step. Its sound is on the field already. The
   * stroke it was taken from is in hand too, though it does not change: it
   * sits out the age the drag holds up, as the copy does.
   */
  const copyClip = useCallback(
    (copy: SampleRegion, of: SampleRegion) => {
      arrangement.commit([...arrangement.strokes, copy], 'Duplicate stroke')
      arrangement.hold(of.id)
    },
    [arrangement],
  )

  const removeClip = useCallback(
    (clipId: string) => {
      arrangement.commit(
        arrangement.strokes.filter((item) => item.id !== clipId),
        'Delete stroke',
      )
      // One of several selected leaves the others selected.
      setSelection((previous) => (isSelected(previous, clipId) ? toggleSelected(previous, clipId) : previous))
    },
    [arrangement],
  )

  const eraseClip = useCallback(
    (clipId: string, fromSec: number, toSec: number) => {
      arrangement.commit(
        arrangement.strokes.flatMap((item) =>
          item.id === clipId ? eraseSpan(item, fromSec, toSec) : [item],
        ),
        'Erase',
      )
    },
    [arrangement],
  )

  /**
   * Proposed strokes become strokes: what painting over the ghosts does, and
   * Keep all. However many are kept at once, they are one undo step. A ghost
   * of a factory sound has had its variant since it was proposed, and its
   * audio with it: it is laid as it is. One proposed while Vary was at 0 has
   * none, and takes its own now, as a painted stroke does. A piece made
   * shorter since keeps only the ghosts that start on it: one past the end
   * waits (`Proposals.keep`).
   */
  const keepProposals = useCallback(
    (ids: readonly string[], by: ProposalAnswerer = 'person') => {
      const kept = proposals.keep(ids, by, LOOP_LENGTH_SEC)
      if (kept.length === 0) return
      for (const { stroke } of kept) ensureSound(stroke.sampleId, stroke.name, stroke.url)
      // The ones kept before it in the same answer count, so two of one sound do not both take the same one.
      const laid = kept.reduce<SampleRegion[]>(
        (strokes, proposal) => [...strokes, varied(proposal.stroke, strokes)],
        [...arrangement.strokes],
      )
      arrangement.commit(laid, kept.length === 1 ? 'Keep proposed stroke' : 'Keep proposed strokes')
      lastLaidRef.current = kept.map((proposal) => proposal.stroke.id)
    },
    [arrangement, ensureSound, proposals],
  )

  const dropProposals = useCallback(
    (ids: readonly string[], by: ProposalAnswerer = 'person') => {
      proposals.answer(ids, 'dropped', by)
    },
    [proposals],
  )

  /**
   * A sketch is filled: it goes, and the stroke of its new sound stands where
   * it was drawn, selected. One undo step; the sketch itself was none. Whoever
   * fills it says which variant of a factory sound it plays (`fillSketchWith`);
   * a stroke that comes without one takes its own, as a painted one does.
   */
  const fillSketch = useCallback(
    (sketchId: string, stroke: SampleRegion) => {
      if (sketches.take([sketchId]).length === 0) return
      ensureSound(stroke.sampleId, stroke.name, stroke.url)
      arrangement.commit([...arrangement.strokes, varied(stroke)], 'Fill sketch')
      lastLaidRef.current = [stroke.id]
      setSelectedId(stroke.id)
    },
    [arrangement, ensureSound, sketches],
  )

  /** A click on a ghost with the select tool: its sound is heard, as from the browser. */
  function hearProposal(proposal: Proposal) {
    const { sampleId, name, url } = proposal.stroke
    if (playingSampleId === sampleId) stopSample()
    else void playSample(library.get(sampleId) ?? { id: sampleId, name, url })
  }

  /** Whether Quantize would move none of these strokes: each stands on the grid as it is. */
  function onGridAlready(strokes: readonly SampleRegion[]): boolean {
    return strokes.every((stroke) => quantizeClip(stroke, SNAP_SEC, LOOP_LENGTH_SEC) === stroke)
  }

  /** Quantize: strokes onto the grid as they stand, in a piece read by tempo. One undo step. */
  function quantizeStrokes(strokes: readonly SampleRegion[]) {
    // The step of the grid whether or not the snap is on: this is asked for by name.
    const moved = new Map<string, SampleRegion>()
    for (const stroke of strokes) {
      const next = quantizeClip(stroke, SNAP_SEC, LOOP_LENGTH_SEC)
      if (next !== stroke) moved.set(stroke.id, next)
    }
    if (moved.size === 0) return
    arrangement.commit(
      arrangement.strokes.map((entry) => moved.get(entry.id) ?? entry),
      // Named by how many were asked for, as a change to several is: some of them may have stood on the grid.
      strokes.length === 1 ? 'Quantize stroke' : 'Quantize strokes',
    )
  }

  function quantizeStroke(stroke: SampleRegion) {
    quantizeStrokes([stroke])
  }

  /** Quantize: every selected stroke goes onto the grid. */
  function quantizeSelected() {
    quantizeStrokes(chosen)
  }

  /** The selected strokes in the order of the field: what is copied, cut or carried together lies as it lay. */
  function strokesPicked(): SampleRegion[] {
    const ids = new Set(chosen.map((stroke) => stroke.id))
    return arrangement.strokes.filter((stroke) => ids.has(stroke.id))
  }

  /** Why an edit of the selected part did nothing, said in passing. */
  function refusePart(part: StrokeRange) {
    sayInPassing(rangeRefusal(carveRange(arrangement.strokes, part)), 'part')
  }

  /**
   * Duplicate. A part goes down again right after itself, in place of what its sound had there, and is then the
   * part selected: pressed again, it goes on. Several strokes go down again together after the last of them.
   */
  function duplicateSelected() {
    if (range) {
      const laid = duplicateRange(arrangement.strokes, range, LOOP_LENGTH_SEC)
      if (!laid) {
        if (endsWithLoop(range, LOOP_LENGTH_SEC)) sayInPassing('The part ends where the piece does: there is no room after it for another.', 'part')
        else refusePart(range)
        return
      }
      arrangement.commit(laid.strokes, 'Duplicate part')
      holdRange({ fromSec: laid.fromSec, toSec: laid.toSec, ids: laid.laid.map((stroke) => stroke.id) })
      return
    }
    if (chosen.length > 1) {
      const taken = copyStrokes(strokesPicked())
      if (!taken) return
      // Right after the last of them, or back at the start when there is no room: as one stroke is duplicated.
      const atSec = roomAfter(taken.toSec, taken.toSec - taken.fromSec, LOOP_LENGTH_SEC) ? taken.toSec : 0
      const laid = layCopied(arrangement.strokes, taken, atSec, LOOP_LENGTH_SEC)
      arrangement.commit(laid.strokes, 'Duplicate strokes')
      setSelection(selectAll(laid.laid.map((stroke) => stroke.id)))
      return
    }
    if (!selected) return
    const copy = duplicateClip(selected)
    arrangement.commit([...arrangement.strokes, copy], 'Duplicate stroke')
    setSelectedId(copy.id)
  }

  /** A change to every selected stroke, as one undo step: one stroke is edited as ever, several under `label`. */
  function changeChosen(change: (stroke: SampleRegion) => SampleRegion, label: string) {
    if (chosen.length === 0) return
    if (chosen.length === 1) {
      changeClip(change(chosen[0]))
      return
    }
    const ids = new Set(chosen.map((stroke) => stroke.id))
    arrangement.commit(
      arrangement.strokes.map((item) => (ids.has(item.id) ? change(item) : item)),
      label,
    )
  }

  /**
   * A change to the selected part alone, as one undo step: its strokes are cut at its two ends and each piece
   * between them is changed. The pieces are then the part selected. A line that passes says what was done.
   */
  function changePart(part: StrokeRange, change: (piece: SampleRegion) => SampleRegion, label: string, did: string) {
    const { strokes, changed, carved } = changeRange(arrangement.strokes, part, change)
    if (changed.length === 0) {
      refusePart(part)
      return
    }
    arrangement.commit(strokes, label)
    holdRange({ fromSec: part.fromSec, toSec: part.toSec, ids: changed.map((piece) => piece.id) })
    sayInPassing(partNote(did, carved, part.fromSec, part.toSec), 'part')
  }

  /** Mute: the stroke picked last is muted or unmuted, and the others selected with it go the same way. With a part selected, the part alone. */
  function muteSelected() {
    if (range) {
      const { inside } = carveRange(arrangement.strokes, range)
      const muted = !(inside[inside.length - 1]?.muted ?? false)
      changePart(range, (piece) => ({ ...piece, muted }), muted ? 'Mute part' : 'Unmute part', muted ? 'Muted' : 'Unmuted')
      return
    }
    const lead = chosen[chosen.length - 1]
    if (!lead) return
    const muted = !lead.muted
    changeChosen((stroke) => ({ ...stroke, muted }), muted ? 'Mute strokes' : 'Unmute strokes')
  }

  /** Reverse: every selected stroke is turned round. With a part selected, the part alone plays the other way. */
  function reverseSelected() {
    if (range) {
      changePart(range, reverseClip, 'Reverse part', 'Reversed')
      return
    }
    changeChosen(reverseClip, 'Reverse strokes')
  }

  /** Delete: every selected stroke goes, as one undo step. With a part selected the part goes, and leaves a gap in its strokes. */
  function deleteSelected() {
    if (range) {
      const { strokes, carved } = removeRange(arrangement.strokes, range)
      if (carved.inside.length === 0) {
        refusePart(range)
        return
      }
      arrangement.commit(strokes, 'Delete part')
      setRangeHeld(null)
      setSelection(NO_SELECTION)
      return
    }
    if (chosen.length === 0) return
    if (chosen.length === 1) {
      removeClip(chosen[0].id)
      return
    }
    const gone = new Set(chosen.map((stroke) => stroke.id))
    arrangement.commit(
      arrangement.strokes.filter((item) => !gone.has(item.id)),
      'Delete strokes',
    )
    setSelection(NO_SELECTION)
  }

  /** Crop: the selected part stays and the rest of its strokes goes. One undo step. */
  function cropSelected() {
    if (!range) {
      sayInPassing(CROP_NEEDS_PART, 'part')
      return
    }
    const { strokes, carved, kept } = cropRange(arrangement.strokes, range)
    if (carved.cut.length === 0) {
      if (kept.length > 0) sayInPassing('The part is all of its strokes already: there is nothing to crop away.', 'part')
      else refusePart(range)
      return
    }
    arrangement.commit(strokes, 'Crop')
    holdRange({ fromSec: range.fromSec, toSec: range.toSec, ids: kept.map((stroke) => stroke.id) })
    sayInPassing(partNote('Cropped to', carved, range.fromSec, range.toSec), 'part')
  }

  /**
   * A part is dragged out on the field: from one second to another, on these strokes. They are then the
   * selection, and stopped the playhead goes to where the part starts. Over whole
   * strokes only it is those strokes that are selected, as a box drawn round clips selects them. Null when no
   * stroke named lies there.
   */
  function selectPart(fromSec: number, toSec: number, ids: readonly string[]): StrokeRange | null {
    const next = rangeOf(arrangement.strokes, fromSec, toSec, ids)
    if (!next) return null
    const cuts = cutsInto(next, arrangement.strokes)
    setPickedMarkerId(null)
    // Over whole strokes only, the strokes are selected and there is no part.
    if (cuts) holdRange(next)
    else {
      setRangeHeld(null)
      setSelection(selectAll(next.ids))
    }
    if (cuts && transportRef.current !== 'playing') placePlayhead(next.fromSec)
    return next
  }

  /** The same, by a drag on the field: the field takes the keys with it, as on any press there. */
  function selectPartOnField(fromSec: number, toSec: number, ids: readonly string[]) {
    if (!selectPart(fromSec, toSec, ids)) return
    const focused = document.activeElement
    if (focused instanceof HTMLElement && focused !== document.body) focused.blur()
  }

  /** Shift and a click while a part is selected: its nearer end goes there, and a stroke that was clicked joins it. */
  function reachPart(sec: number, clipId: string | null) {
    if (!range) return
    let { fromSec, toSec } = range
    if (sec < fromSec || (sec < toSec && sec - fromSec < toSec - sec)) fromSec = sec
    else toSec = sec
    const grown = resizeRange(range, arrangement.strokes, fromSec, toSec)
    const next = rangeOf(arrangement.strokes, fromSec, toSec, [...(grown?.ids ?? []), ...(clipId === null ? [] : [clipId])])
    if (next) holdRange(next)
  }

  /** Shift and an arrow: the end of the selected part moves a step. */
  function stretchPart(direction: 1 | -1) {
    if (!range) return
    const toSec = Math.min(LOOP_LENGTH_SEC, steppedSec(range.toSec, direction))
    // Never back past its start: a part has some length.
    const next = toSec > range.fromSec ? resizeRange(range, arrangement.strokes, range.fromSec, toSec) : null
    if (next) holdRange(next)
  }

  /**
   * What is selected is carried somewhere and let go: the part, which comes out of its strokes and takes the
   * place of what its sound had where it lands; or with no part selected the selected strokes, together. With
   * `copy` a copy goes and what was there stays whole. One undo
   * step. False when nothing went anywhere.
   */
  function carrySelected(deltaSec: number, deltaRows: number, copy: boolean): boolean {
    const of = range ?? wholeRange(strokesPicked())
    if (!of) return false
    const lifted = liftRange(arrangement.strokes, of, range !== null)
    if (!lifted) {
      if (range) refusePart(range)
      return false
    }
    const carried = carryLifted(lifted, deltaSec, deltaRows, copy, LOOP_LENGTH_SEC, ROOM_ROWS)
    if (carried.deltaSec === 0 && carried.deltaRows === 0) return false
    const what = range ? 'part' : carried.moved.length === 1 ? 'stroke' : 'strokes'
    arrangement.commit(carried.strokes, `${copy ? 'Copy' : 'Move'} ${what}`)
    if (range) {
      holdRange(carried.range)
      sayInPassing(carriedNote(copy ? 'Copied' : 'Moved', lifted, carried), 'part')
    } else setSelection(selectAll(carried.moved.map((stroke) => stroke.id)))
    return true
  }

  /** Shift and a press on a stroke: it joins the selection or leaves it. The field takes the keys, as on any press there. */
  const toggleOnField = useCallback((clipId: string) => {
    setRangeHeld(null)
    setSelection((previous) => toggleSelected(previous, clipId))
    setPickedMarkerId(null)
    const focused = document.activeElement
    if (focused instanceof HTMLElement && focused !== document.body) focused.blur()
  }, [])

  /** Select All: every stroke on the field, the last to start picked last. */
  function selectEveryStroke() {
    setRangeHeld(null)
    setSelection(selectAll([...arrangement.strokes].sort((a, b) => a.startSec - b.startSec).map((stroke) => stroke.id)))
    setPickedMarkerId(null)
  }

  // Merge: the selected strokes rendered to one take, and one stroke of it where they were (`stroke-merge.ts`).
  const strokeMerge = useStrokeMerge({
    engineRef,
    arrangement,
    takeIds: takes.ids,
    takesReady: takes.ready,
    ensureSound,
    onTake: keepTake,
  })
  const mergeNow = strokeMerge.merge
  /** Merges the strokes with these ids into one, which is then the one selected. */
  async function mergeStrokes(ids: readonly string[]): Promise<StrokeMergeOutcome> {
    const outcome = await mergeNow(ids)
    if (outcome.merged) setSelection(selectOnly(outcome.stroke.id))
    return outcome
  }
  /** Merge, as its key, its row of the stroke's menu and Find ask for it: the selection, and a line that says what came of it. */
  function mergeSelected() {
    // A remote has no engine to render on: it says where a merge is made.
    if (stationNotes.refused(keymapRoute('stroke.merge'))) return
    // With a part selected it is the part that is merged: its strokes are cut at its ends first, and the pieces
    // between them made one. Two steps of undo: the cut, then the merge.
    if (range && cutsInto(range, arrangement.strokes)) {
      const carved = carveRange(arrangement.strokes, range)
      if (carved.inside.filter((piece) => !piece.muted).length < 2) {
        sayInPassing(carved.inside.length === 0 ? rangeRefusal(carved) : MERGE_PART_NEEDS_TWO, 'merge')
        return
      }
      arrangement.commit(carved.strokes, carved.cut.length === 1 ? 'Split stroke' : 'Split strokes')
      holdRange({ fromSec: range.fromSec, toSec: range.toSec, ids: carved.inside.map((piece) => piece.id) })
      sayInPassing(`Merging ${partWords(carved.of, range.fromSec, range.toSec)}…`, 'merge')
      void mergeStrokes(carved.inside.map((piece) => piece.id)).then((outcome) =>
        sayInPassing(outcome.merged ? outcome.note : outcome.reason, 'merge'),
      )
      return
    }
    if (chosen.length < 2) {
      sayInPassing(MERGE_NEEDS_TWO, 'merge')
      return
    }
    // The render is a wait: the line says it is under way, and then what came of it.
    sayInPassing(`Merging ${chosen.length} strokes…`, 'merge')
    void mergeStrokes(chosen.map((stroke) => stroke.id)).then((outcome) =>
      sayInPassing(outcome.merged ? outcome.note : outcome.reason, 'merge'),
    )
  }

  /**
   * Split (`stroke-split.ts`): the strokes at `atSec` are cut there, each into pieces that play what it
   * played. `only` names the strokes it is about, null for every stroke on the field. One undo step. A
   * selected stroke that was cut gives its place in the selection to the part after the cut, and a line
   * that passes says what was cut, or why nothing was.
   */
  function splitStrokes(atSec: number, only: ReadonlySet<string> | null, place: SplitPlace) {
    const outcome = splitStrokesAt(arrangement.strokes, atSec, only)
    const { strokes, cut } = outcome
    if (cut.length === 0) {
      sayInPassing(splitRefusal(arrangement.strokes, atSec, only, place), 'split')
      return
    }
    arrangement.commit(strokes, cut.length === 1 ? 'Split stroke' : 'Split strokes')
    setSelection((previous) => selectionAfterSplit(previous, cut))
    sayInPassing(splitNote(outcome, place), 'split')
  }

  /** Split, as its key and Find ask for it: at the playhead, the strokes selected, or with none every stroke it lies on. */
  function splitAtPlayhead() {
    // With a part selected the cuts are at its two ends.
    if (range) {
      const carved = carveRange(arrangement.strokes, range)
      if (carved.cut.length === 0) {
        if (carved.inside.length > 0) sayInPassing('The part ends where its strokes do: there is nothing to cut.', 'part')
        else refusePart(range)
        return
      }
      arrangement.commit(carved.strokes, carved.cut.length === 1 ? 'Split stroke' : 'Split strokes')
      holdRange({ fromSec: range.fromSec, toSec: range.toSec, ids: carved.inside.map((piece) => piece.id) })
      sayInPassing(partNote('Split at the ends of', carved, range.fromSec, range.toSec), 'part')
      return
    }
    splitStrokes(playhead.get(), chosen.length > 0 ? new Set(chosen.map((stroke) => stroke.id)) : null, 'the playhead')
  }

  /** What Loop Selection would be about now (`loop-selection.ts`): the selected part, or the selected strokes; null with nothing selected. */
  const loopSpan = selectionSpan(range, chosen)

  /** The loop brace goes around what is selected, with the loop on: the stroke's menu, and the key where it does not switch the loop. One undo step. */
  function loopAroundSelected() {
    if (!loopSpan) return
    sayInPassing(loopNote(loopSpan, arrangement.loopAround(loopSpan.fromSec, loopSpan.toSec)), 'loop')
  }

  /**
   * Loop Selection, as its key and Find ask for it: the brace goes around the selected part, or
   * the selected strokes. With nothing selected, and with the loop on around that already, it is the loop's
   * switch, as it was before there was a brace to move.
   */
  function loopSelected() {
    if (loopMove(loopSpan, { brace, loopEnabled }, LOOP_LENGTH_SEC).kind === 'around') loopAroundSelected()
    else arrangement.setLoopEnabled(!loopEnabled)
  }

  /** The loop is the whole piece again: a double-click on the brace, and Find. One undo step. */
  function loopWholePiece() {
    if (arrangement.loopWhole()) sayInPassing('The loop is the whole piece again.', 'loop')
  }

  // What Copy or Cut took, strokes or a part of strokes: the app's own clipboard, kept while the page is open.
  const copiedStrokes = useRef<CopiedStrokes | null>(null)

  /** Copy: the selected part, or with none every selected stroke. False when there was nothing to take. */
  function copySelected(): boolean {
    if (range) {
      const taken = copyRange(arrangement.strokes, range)
      if (!taken) {
        refusePart(range)
        return false
      }
      copiedStrokes.current = taken
      sayInPassing(`Copied ${partWords(carveRange(arrangement.strokes, range).of, range.fromSec, range.toSec)}.`, 'part')
      return true
    }
    const taken = copyStrokes(strokesPicked())
    if (taken) copiedStrokes.current = taken
    return taken !== null
  }

  /** Cut: Copy, and what was copied goes from the field. A part leaves a gap in its strokes. */
  function cutSelected() {
    if (range) {
      if (!copySelected()) return
      const { strokes } = removeRange(arrangement.strokes, range)
      arrangement.commit(strokes, 'Cut part')
      setRangeHeld(null)
      setSelection(NO_SELECTION)
      return
    }
    if (!copySelected()) return
    const gone = new Set(chosen.map((stroke) => stroke.id))
    arrangement.commit(
      arrangement.strokes.filter((item) => !gone.has(item.id)),
      gone.size === 1 ? 'Cut stroke' : 'Cut strokes',
    )
    setSelection(NO_SELECTION)
  }

  /**
   * Lays what was copied down at the playhead, on the rows it came from:
   * one undo step. Several strokes lie as
   * far from each other as they did, and a part takes the place of what its
   * sound had there. Stopped, the playhead goes to the end of what was
   * pasted, so the next paste lands after it and not on top of it.
   */
  function pasteCopied() {
    const taken = copiedStrokes.current
    if (!taken) return
    const { strokes, laid, fromSec, toSec } = layCopied(arrangement.strokes, taken, snapSec(playhead.get()), LOOP_LENGTH_SEC)
    if (laid.length === 0) return
    // A sound of it may have left the field since it was copied.
    for (const stroke of laid) ensureSound(stroke.sampleId, stroke.name, stroke.url)
    arrangement.commit(strokes, taken.part ? 'Paste part' : laid.length === 1 ? 'Paste stroke' : 'Paste strokes')
    if (taken.part) holdRange({ fromSec, toSec, ids: laid.map((stroke) => stroke.id) })
    else {
      setRangeHeld(null)
      setSelection(selectAll(laid.map((stroke) => stroke.id)))
    }
    if (transportRef.current !== 'playing' && toSec < LOOP_LENGTH_SEC) placePlayhead(toSec)
  }

  /**
   * How long the piece is, in bars: the end of the brace on the ruler, and
   * Length above it, which is typed in seconds. The selection is left alone: a stroke a nearer end cuts off
   * is not on the field, so nothing is selected while it is gone, and a drag
   * back out, or an undo, brings it back selected as it was.
   */
  function changeBars(next: number) {
    arrangement.setBars(next)
  }

  /** Twice the piece, with everything painted again in the second half. */
  function duplicateLoop() {
    arrangement.duplicateBars()
  }

  function clearField() {
    arrangement.commit([], 'Clear field')
    setSelectedId(null)
  }

  /**
   * Puts another arrangement in place of the one on the field: a saved
   * session that was opened, or an empty one (null) for a new session. The
   * engine goes on running and plays the new one; undo does not reach back
   * past this. Throws what to tell the person when it cannot be done, and
   * then nothing has changed.
   */
  function swapArrangement(score: Score | null) {
    if (recording.state !== 'idle') {
      throw new Error('A take is being recorded. Stop recording first.')
    }
    const engine = engineRef.current
    // A new session starts somewhere of its own: another space, key and seed (`audio/piece-start.ts`).
    const next = score ?? newPieceScore({ plugins: startPlugins })
    // Before audio has started the engine checks it when it is built, like one read from storage.
    const playable = engine ? engine.playable(next) : isArrangementScore(next) ? next : null
    if (!playable) {
      throw new Error('This saved session cannot be played here. What was on the field is still there.')
    }
    changeField(() => arrangement.replace(playable), true)
  }

  /**
   * Another piece takes the field: what sounds is stopped, `place` puts the
   * piece there, and what the page kept of the piece before is let go. A
   * session that is opened goes through here (`swapArrangement`), and so does
   * the piece of a main station as this station goes into control mode and
   * each one that station sends whole after that (`use-station.ts`): then
   * `place` also takes the engine down, and `own` is false, the piece being
   * another station's.
   */
  function changeField(place: () => void, own: boolean) {
    // What is sounding belongs to the session that is leaving. It is this page's own that is stopped,
    // on a remote too: the main station stops what sounds there when its own field changes.
    const pressesBack = remotePresses.here()
    stopAuditions()
    chords.tools.onPlayingChange(false)
    // And so does the round a chord was edited in under Drift: a piece with the very same chords starts on its own.
    chords.forget()
    noteRouter.releaseLatched()
    changeTransport('stopped')
    placePlayhead(0)
    const tempoBefore = arrangement.bpm
    // So does what was being performed: the new piece starts as it was composed.
    perform.rig.reset(0)
    pressesBack()
    place()
    // The field is as long as the new one's tempo makes it.
    if (arrangement.bpm !== tempoBefore) retime(tempoBefore / arrangement.bpm)
    // Another piece is no change of tempo: nothing more moves when the page is drawn with it.
    tempoSeen(arrangement.bpm)
    // The piece that left may have had a loop brace, and its start was then the start of that: this one starts
    // at the start of its own loop.
    placePlayhead(0)
    // In a Link session with others in it, the session's tempo is the one that stays. A main
    // station's piece keeps the tempo it has there: a remote does not set it.
    if (own) linkRef.current?.fieldReplaced()
    resetSchedule()
    // What an agent proposed was for the session that is leaving.
    proposals.answer(
      proposals.snapshot.waiting.map((proposal) => proposal.id),
      'dropped',
      'person',
    )
    // And what Find's line says, the agent said of the piece that is leaving.
    findAsk.dismiss()
    // What was sketched was drawn on the piece that is leaving.
    sketchFill.drop(sketches.snapshot.open.map((sketch) => sketch.id))
    // And so was what was played and not kept: the ghosts go, and a Keep that waits keeps nothing.
    keep.clear()
    // A recording is over by now, and its last layer may still be on its way to the field: it is not laid on this one.
    recording.clear()
    // The hand's last throw was onto the piece that is leaving. Undo steps are numbered from the start again
    // in the new one, so Scatter would take a step of this piece for that throw and take it back.
    lastThrowRef.current = null
    setSelectedId(null)
    setPickedMarkerId(null)
    setRenamingMarkerId(null)
    setUnplayableNote(null)
    forgetExport()
    forgetKeptRef.current()
    setSessionError(null)
    // A sound that could not be fetched for the last session may be there for this one.
    failedLoadsRef.current.clear()
    factory.clearPreset()
  }

  // A share that ended is said by its own line, with whose piece it was.
  const sessionFailed = (error: unknown) => setSessionError(sessionFailure(error, saved.current))

  /**
   * Mod+S, and the Save cell: over the session's file, or over its saved
   * session in the account. One that has never been saved is asked where to
   * (the desktop app) or under what name (the account). The app keeps the
   * session by itself either way.
   */
  function saveSession() {
    saveNow()
    const { current, files } = saved
    if (current && current.file !== null) return saveSessionFile(false)
    if (saved.available && saved.account && current && current.id !== null) {
      setSessionError(null)
      saved.save().catch(sessionFailed)
      return
    }
    if (files?.keepsPaths) return saveSessionFile(true)
    if (saved.available) return setSessionPanel('save')
    // A browser with no account: the file is handed over, to keep.
    if (files) saveSessionFile(true)
  }

  /** To a file: over the session's own, or where the person picks (`as`, and a session that has no file yet). */
  function saveSessionFile(as: boolean, account = false) {
    if (saved.busy !== null) return
    saveNow()
    setSessionError(null)
    saved
      .saveFile({ as, account })
      // The file was written; the account could not be given the save, and why is worth a line.
      .then((file) => file?.note && setSessionError(file.note))
      .catch(sessionFailed)
  }

  /**
   * Save to account, under File in the desktop app: a session on a file goes
   * to the account as it is saved to that file, from this save on; one that
   * has no file is asked for the name it is kept under there.
   */
  function saveSessionToAccount() {
    const { current } = saved
    if (current && current.file !== null) return saveSessionFile(false, true)
    if (current && current.id !== null) return saveSession()
    setSessionPanel('save')
  }

  /** Mod+Shift+S: to a file the person picks. In the Rails app, where a session has a name instead, the panel that renames or copies it. */
  function saveSessionAs() {
    if (saved.files && (saved.files.keepsPaths || !saved.available)) saveSessionFile(true)
    else if (saved.available) setSessionPanel('save')
  }

  /** Mod+O, and the Open cell: the account's sessions where there is an account to list, else a file to pick. */
  function openSession() {
    if (hosted && saved.available) setSessionPanel('open')
    else pickSessionFile()
  }

  /** A session file to open: the one at `path`, or one the person picks. Asks first when something would be lost. */
  function pickSessionFile(path?: string) {
    if (!saved.files || saved.busy !== null) return
    if (saved.unsaved) {
      setFileAsk(path === undefined ? {} : { path })
      setSessionPanel('open')
      return
    }
    openSessionFile(path)
  }

  function openSessionFile(path?: string) {
    setSessionPanel(null)
    setSessionError(null)
    setActivePieceKey(null)
    saved.openFile(path).catch(sessionFailed)
  }

  async function openBrowsedPiece(piece: PieceFileItem) {
    setSessionPanel(null)
    setSessionError(null)
    const read = await piece.read()
    await saved.openFileBytes(read)
    setActivePieceKey(piece.key)
  }

  // The desktop app's File menu, and a file handed to the app, do what the cells and keys do.
  const fileRequestRef = useRef<(request: DesktopFileRequest) => void>(() => {})
  fileRequestRef.current = (request) => {
    // Check for Updates…, in the app's menu: the settings open where the update's rows are, and the site is asked now.
    // The app's own on any station, so a remote does it too.
    if (request.action === 'updates') {
      if (!appUpdate) return
      setSettingsAt({ section: 'general' })
      setSettingsOpen(true)
      return void appUpdate.check()
    }
    // On a remote the session's items say the session controls' line, as their keys do, and do nothing.
    const account = request.action === 'sign-in' || request.action === 'sign-out'
    if (!account && stationNotes.refused(keymapRoute('session.save'))) return
    switch (request.action) {
      case 'new':
        return setSessionPanel('new')
      case 'open':
        return openSession()
      case 'save':
        return saveSession()
      case 'save-as':
        return saveSessionAs()
      case 'open-file':
        return pickSessionFile(request.path)
      // The account's items do what the File cell's lines do, while the cell would have the line.
      case 'sign-in':
        if (saved.available && !saved.account) setSessionPanel('sign-in')
        return
      case 'open-account':
        if (saved.available && saved.account && saved.busy === null) setSessionPanel('account')
        return
      case 'save-account':
        if (!saved.available || !saved.account || saved.busy === 'saving') return
        if (saved.newer) return setSessionPanel('newer')
        return saved.current !== null && saved.current.id !== null ? saveSession() : saveSessionToAccount()
      case 'sign-out':
        // A remote leaves control mode first, so its own piece is what stays on this station.
        return void pageStation.signOut(() => saved.signOut()).catch(() => {})
    }
  }
  useEffect(() => onDesktopFileRequest((request) => fileRequestRef.current(request)), [])

  // Audio is running and there is something to render: a stroke, a held note or the chords.
  const canExport =
    started && (regions.some((region) => !region.muted) || latched.length > 0 || chords.tools.playing)

  // SoundCloud: the connection, the text and the cover of the piece on the
  // field, and its upload, in one place for the panel and the agent's tools.
  // The chords are the piece's own, not where Drift has taken them this round.
  const chordLabels = useMemo(
    () => (chords.tools.playing ? chordNames(chordSetup, scale).map((name) => name.label) : []),
    [chords.tools.playing, chordSetup, scale],
  )
  // Naming the chords voices them, which takes longer than the rest of a render: only when they change.
  const chordToAnswer = answerChord !== null
  const namesToAnswer = useMemo(
    () => (chordToAnswer ? chordNames(chordSetup, scale) : []),
    [chordToAnswer, chordSetup, scale],
  )
  const coverPiece = useMemo(
    () => ({
      strokes: regions.map(({ sampleId, startSec, durationSec, row, rows, gainDb, muted }) => ({
        startSec,
        durationSec,
        row,
        rows,
        gainDb,
        muted,
        brush: brushColours.get(sampleId) ?? 1,
      })),
      chords: chordLabels,
      seed,
    }),
    [regions, brushColours, chordLabels, seed],
  )
  const coverPalette = useMemo(() => {
    const theme = themes[scheme]
    const brushes = ['brush-1', 'brush-2', 'brush-3', 'brush-4', 'brush-5', 'brush-6'] as const
    // The ground is the paint field's own.
    return { background: theme.sunken, ink: theme.text, brushes: brushes.map((brush) => theme[brush]) }
  }, [scheme])
  const loadedPreset = factory.presetId
  // The desktop app uploads and publishes through the account once its server has answered: until then it
  // names the site its account is on, where a piece saved here opens. SoundCloud is connected on that site.
  const { serverName, serverAddress } = desktopAccount
  const publishingThroughAccount = desktopAccount.reachable ? desktopPublishing : null
  const uploadSite = useMemo(
    () => (serverName !== null && serverAddress !== null ? { name: serverName, url: serverAddress } : undefined),
    [serverName, serverAddress],
  )
  // What is uploaded or published is a file of the last export of this piece, never a render made for it.
  // Where the export wrote both kinds, the WAV goes to SoundCloud unless the MP3 was chosen there:
  // SoundCloud makes its own smaller copies.
  const [uploadKind, setUploadKind] = useState<'wav' | 'mp3'>('wav')
  // An export that is rendering is about to replace the last one's files: until it has, there is nothing
  // to send, so the file that goes up is never the one from before the settings were changed.
  const sendable = exporting && !writingMp3 ? null : exportResult
  const uploadFile = useMemo(
    () =>
      sendable === null
        ? null
        : (exportedFile(sendable, uploadKind) ?? exportedFile(sendable, uploadKind === 'wav' ? 'mp3' : 'wav')),
    [sendable, uploadKind],
  )
  // A published piece is an MP3: the export's own, or one written from its WAV at the press.
  const writeMp3Ref = useRef(writeMp3)
  writeMp3Ref.current = writeMp3
  const publishSource = useMemo(
    () =>
      sendable === null
        ? null
        : {
            mp3: exportedFile(sendable, 'mp3'),
            durationSec: sendable.durationSec,
            writeMp3: () => writeMp3Ref.current(),
          },
    [sendable],
  )
  // The piece as its text is written from it: the same for an upload and for a publish.
  const uploadPiece = {
    sessionName: saved.current?.name ?? null,
    key: scale,
    chords: chordLabels,
    instrument: deviceName(instrumentId),
    preset:
      loadedPreset === null
        ? null
        : (presetById(loadedPreset)?.name ??
          madeLibrary.presets.find((preset) => preset.id === loadedPreset)?.name ??
          null),
    sounds,
    bars,
    bpm,
    // The length the text gives is the exported file's, once there is one.
    passes: exportResult?.settings.passes ?? exportPasses,
    seed,
    date: new Date(),
  }
  // The list of saved sessions is asked for: refused as this was, it shows the page signed out.
  const uploadSignedOut = () => void saved.refresh().catch(() => {})
  const soundcloud = useSoundcloud({
    server: soundcloudServer ?? publishingThroughAccount?.soundcloud ?? null,
    site: uploadSite,
    desktop: desktopAccountShell !== null,
    signedIn,
    onSignedOut: uploadSignedOut,
    file: uploadFile,
    piece: uploadPiece,
    cover: coverPiece,
    palette: coverPalette,
    storage: browserStorage(),
  })
  // The Export panel's second page, where the exported file is published; the header's notes about an
  // upload and a publish show while it is not on screen.
  const [exportPage, setExportPage] = useState<ExportPage>('export')
  const publishShown = exportOpen && exportPage === 'publish'
  // The exports the account keeps: an export made signed in is sent there as well as saved, and the
  // panel's Kept page lists them all, whichever machine made them.
  const keptExports = useKeptExports({
    server: keptExportsServer,
    signedIn,
    madeOn: desktopAccountShell ? 'Mac app' : 'Website',
    shown: exportOpen && exportPage === 'kept',
    storage: browserStorage(),
    // The list of saved sessions is asked for: refused as this was, it shows the page signed out.
    onSignedOut: () => void saved.refresh().catch(() => {}),
  })
  const sessionNameRef = useRef<string | null>(null)
  sessionNameRef.current = saved.current?.name ?? null
  const keepExport = keptExports.exported
  keepExportRef.current = (result) => keepExport(result, sessionNameRef.current)
  forgetKeptRef.current = keptExports.forget
  // Which of its two destinations that page is turned to: SoundCloud, or the site's public place.
  const [uploadTo, chooseUploadTo] = useDestination(browserStorage(), soundcloud.connection !== null)
  // A playable piece is the piece itself, as a save to a file writes it: put together at the press, from
  // the piece as it then stands. Which piece is on the field and its change mark say whether a file put
  // together earlier is still the piece: the mark moves with every change, aging and length included.
  const packPieceRef = useRef(saved.pieceFile)
  packPieceRef.current = saved.pieceFile
  const pieceOnField = arrangement.piece
  const pieceMark = arrangement.changeMark
  const playablePiece = useMemo(
    () => ({
      field: pieceOnField,
      mark: pieceMark,
      passSec: loopLengthAt(bpm, bars),
      pack: () => packPieceRef.current(),
    }),
    [pieceOnField, pieceMark, bpm, bars],
  )
  // Publishing on that place: what the account holds there, and the publish of the piece, as its exported
  // audio or as itself, for the page's other side and the agent's tools. It takes the text and the cover
  // from the SoundCloud state, which describe the piece and not where it goes. While it writes an MP3,
  // puts the piece together or sends, leaving the page asks first, as it does for an upload: each of the
  // two hooks sees to its own.
  const publish = usePublish({
    server: publishServer ?? publishingThroughAccount?.publish ?? null,
    site: uploadSite,
    desktop: desktopAccountShell !== null,
    signedIn,
    // The name as Settings has it, the moment the server has kept one: the list is read again for it.
    accountName: accountName?.name ?? null,
    onSignedOut: uploadSignedOut,
    shown: publishShown && uploadTo === 'place',
    exported: publishSource,
    piece: playablePiece,
    soundcloud,
  })
  // An exported file is on its way somewhere: the Export cell says so, and the panel opens on Publish.
  const sending = isUploading(soundcloud.stage) || publish.running
  // What the Publish page would send is an exported file, unless it is turned to the place with the piece
  // itself chosen: a playable piece waits for no export.
  const publishNeedsExport = !(uploadTo === 'place' && publish.kind === 'playable')

  /**
   * The Export panel shown or put away. Asked for no page, it opens on the one it was left on; on Publish
   * while a file is on its way, and on the export while nothing is exported and the Publish page waits for
   * an export, which is then the step that comes first.
   */
  function showExport(open: boolean, page?: ExportPage) {
    if (open) {
      setExportPage(page ?? (sending ? 'publish' : exportResult === null && publishNeedsExport ? 'export' : exportPage))
    }
    setExportOpen(open)
  }

  /**
   * A press on the field takes the keys with it. The field keeps a press from
   * moving the focus, so a knob touched earlier would go on taking the arrow
   * keys meant for the stroke just picked.
   */
  const selectOnField = useCallback((clipId: string | null) => {
    // A press on the field lets go of a selected part.
    setRangeHeld(null)
    setSelectedId(clipId)
    setPickedMarkerId(null)
    const focused = document.activeElement
    if (focused instanceof HTMLElement && focused !== document.body) focused.blur()
  }, [])

  const beginGesture = useCallback(() => arrangement.beginGesture(), [arrangement])
  const endGesture = useCallback(() => arrangement.endGesture(), [arrangement])

  // A figure typed into a field of the selected stroke is one undo step from its first key until the field is left.
  // On a remote a figure given up with Escape is taken back by the main station, while it is still that station's last step.
  const takeBackTyped = remotePresses.takeBack
  const typing = useMemo(
    () => ({
      begin: () => arrangement.beginTyping(),
      end: (kept: boolean) => {
        const before = arrangement.endTyping(kept)
        if (before) void takeBackTyped(before, { tell: true })
      },
    }),
    [arrangement, takeBackTyped],
  )

  // Every number field is dragged up and down, and a drag is one undo step.
  useEffect(
    () => installNumberDrag(document, { begin: beginGesture, end: endGesture }),
    [beginGesture, endGesture],
  )

  /** The arrow keys: the selected stroke moves a grid step, and with none selected the playhead does. */
  function nudge(direction: 1 | -1) {
    if (selectedMarker) {
      arrangement.setMarkers(
        moveMarker(markers, selectedMarker.id, steppedSec(selectedMarker.sec, direction)),
        'Move marker',
      )
      return
    }
    // A selected part, or several strokes, go a step together: by where the first of it starts.
    const together = range ?? (chosen.length > 1 ? wholeRange(strokesPicked()) : null)
    if (together) {
      carrySelected(steppedSec(together.fromSec, direction) - together.fromSec, 0, false)
      return
    }
    if (selected) {
      const moved = moveClip(selected, steppedSec(selected.startSec, direction) - selected.startSec)
      if (moved !== selected) changeClip(moved)
      return
    }
    placePlayhead(steppedInsideSec(playhead.get(), direction))
  }

  /** F1 to F8: the mixer's strips in the order it draws them, every painted sound, then the keys, then the mic. */
  function toggleStripMute(index: number) {
    const engine = engineRef.current
    if (!engine) return
    if (index < mixChannels.length) {
      const { strip, sampleId } = mixChannels[index]
      toggleStrip(engine, strip, 'mute', soundStripOwner(engine.arbiter.score, sampleId))
    } else if (index === mixChannels.length) {
      toggleStrip(engine, engine.synth.strip, 'mute')
    } else if (index === mixChannels.length + 1) {
      // The mic's mute is its monitor switch, turned round.
      changeControl('input.monitor', controlsRef.current['input.monitor'] < 0.5 ? 1 : 0)
    }
  }

  /** S: solo on the strip of the sound that is selected, or that the brush holds. */
  function toggleActiveSolo() {
    const engine = engineRef.current
    const strip = activeSound && engine?.channelStrip(activeSound.sampleId)?.strip
    if (!engine || !strip) return
    toggleStrip(engine, strip, 'solo', soundStripOwner(engine.arbiter.score, activeSound.sampleId))
  }

  // Merging two channels of the mix (`channel-merge.ts`). A merge that has to ask which chain of effects
  // to keep waits here, and the mix asks over the strip that stays.
  const [mergeAsk, setMergeAsk] = useState<{ from: number; into: number } | null>(null)

  /**
   * Merges the channel one sound plays through into the channel of another: at once where only one of them
   * has effects (that chain is kept), and after asking where both have. False when there is nothing to merge.
   */
  function requestMerge(from: number, into: number): boolean {
    const choice = channelChoice(arrangement.score, from, into)
    if (!choice) return false
    if (!choice.ask) {
      setMergeAsk(null)
      withPluginState([choice.from.sampleId, choice.into.sampleId], () =>
        arrangement.mergeChannel(choice.from.sampleId, choice.into.sampleId, choice.keep),
      )
      return true
    }
    // The question is asked in the mix, over the strip that stays: the mixer comes up for it, in focus mode too.
    showMixer(true)
    setMergeAsk({ from: choice.from.sampleId, into: choice.into.sampleId })
    return true
  }

  // The question is the mix's to ask: with the mix off the screen it is dropped, not kept to come up later.
  useEffect(() => {
    if (mergeAsk !== null && !mixerShown) setMergeAsk(null)
  }, [mergeAsk, mixerShown])

  function mergeChannels(from: number, into: number, keep: KeptChain) {
    setMergeAsk(null)
    withPluginState([from, into], () => arrangement.mergeChannel(from, into, keep))
  }

  function splitChannel(sampleId: number) {
    withPluginState([sampleId], () => arrangement.splitChannel(sampleId))
  }

  /**
   * A merge or a split of these sounds' channels. A chain that changes strip is made again from what the
   * arrangement holds of it, so what a hosted plug-in in it holds besides its knobs is read in first.
   */
  function withPluginState(sampleIds: number[], edit: () => void) {
    // The wait is for the piece that was on the field (`afterPluginState`), and for a station that plays: with
    // this station a remote by then, whose mix is worked on the main station, nothing is merged.
    const remote = () => stationSwitches.arrangement.follows.get()
    const asked = remote()
    afterPluginState(arrangement, engineRef.current, sampleIds, () => {
      if (asked || !remote()) edit()
    })
  }

  // A sheet, a menu or a header panel is open over the page: keys and map clicks are for it.
  const overlayOpen = shortcutsOpen || paletteOpen || settingsOpen || sessionPanel !== null || publishShown || clean.sound !== null || pull.sound !== null || instrumentEditor.instrument !== null || loopOffer !== null

  // Key Map and MIDI Map: in either mode a click picks a control, and the
  // next key or controller move is given to it.
  const mapping = useMapping({
    keys: keySurface,
    midi: surface,
    storage: browserStorage(),
    blocked: overlayOpen,
  })
  const addingFilter = useRef(false)
  // The knobs the voice moves: picked as a control is in a map mode, one knob at a time.
  const voiceMap = useVoiceMap({ surface: voiceSurface, labelFor: mapping.labelFor, remember: mapping.remember })
  voiceSend.current = voiceMap.send
  // One thing is picked at a time: a map mode puts the voice's picking away, and the voice's picking a map mode.
  const mapMode = mapping.mode
  const pickVoiceKnob = voiceMap.pick
  useEffect(() => {
    if (mapMode !== null) pickVoiceKnob(null)
  }, [mapMode, pickVoiceKnob])
  const leaveMapMode = mapping.leave
  const pickForVoice = useCallback(
    (source: VoiceSource | null) => {
      if (source !== null) leaveMapMode()
      pickVoiceKnob(source)
    },
    [leaveMapMode, pickVoiceKnob],
  )
  // Pick a knob pressed by hand: a field that had the keys lets go of them, so that Esc leaves the picking
  // (a press on a button does not take the keys from a field in every browser). An agent that starts the
  // picking leaves a field alone: someone may be typing in it.
  const pickForVoiceByHand = useCallback(
    (source: VoiceSource | null) => {
      const focused = document.activeElement
      if (source !== null && focused instanceof HTMLElement && isTextEntryTarget(focused)) focused.blur()
      pickForVoice(source)
    },
    [pickForVoice],
  )
  // A sheet opened over the page ends the picking: its clicks are its own.
  useEffect(() => {
    if (overlayOpen) pickVoiceKnob(null)
  }, [overlayOpen, pickVoiceKnob])
  /**
   * A filter on the Keys with its frequency given to the vowel: closed to a
   * dark sound at the first vowel, open at the second. The quick way to what
   * Sing's Moves are for; the filter is an effect like any other after it.
   */
  async function addFilterForVowel(): Promise<string | null> {
    const engine = engineRef.current
    if (!engine) return VOWEL_FILTER_REFUSALS.silent
    // Pressed twice, or asked for by an agent while it is added: one filter.
    if (addingFilter.current) return VOWEL_FILTER_REFUSALS.busy
    const vowels = voiceMap.moves.filter((move) => move.source === 'vowel')
    if (vowelFilterAmong(engine, vowels.map((move) => move.target))) return VOWEL_FILTER_REFUSALS.there
    addingFilter.current = true
    try {
      const target = await addVowelFilter(engine, (effect) => factory.addEffect(effect, { channel: 'instrument', sound: null }))
      if (!target) return VOWEL_FILTER_REFUSALS.failed
      const standing = voiceSurface.read(target)
      voiceMap.map(
        'vowel',
        { target, label: VOWEL_FILTER_LABEL },
        { from: standing === null ? VOWEL_FILTER_CLOSED : voiceShare(target, standing), to: VOWEL_FILTER_OPEN },
      )
      return null
    } finally {
      addingFilter.current = false
    }
  }
  // The knobs the voice moves, as they are listed: one whose knob is gone (its effect was removed) waits
  // for it to come back and is listed as gone, to be taken off. Before audio has started nothing can be
  // asked, and none is said to be gone.
  const voiceMovesShown = engineRef.current ? markGone(voiceMap.moves, voiceSurface) : voiceMap.moves
  // Freeze under a key, a pad or a sustain pedal is the cell under the pointer: down and up, Latch as it is set.
  heldActionRef.current = (id) =>
    id === FREEZE_HOLD_ACTION ? { press: () => freeze.press(true), release: () => freeze.press(false) } : undefined
  mapActionRef.current = (id) => {
    const held = heldActionRef.current(id)
    if (held) return held.press
    const marker = markerJumpNumber(id)
    if (marker !== null) return () => jumpToMarkerNumber(marker)
    // A scene or a cue by its place in the set: it works whatever the bottom bar shows.
    const scene = performActionPlace(id, PERFORM_SCENE_ACTION)
    if (scene !== null) {
      return () => {
        const found = performSet.scenes[scene - 1]
        if (found) goToScene(found.id)
      }
    }
    const cue = performActionPlace(id, PERFORM_CUE_ACTION)
    if (cue !== null) {
      return () => {
        const found = performSet.cues[cue - 1]
        if (found) void playCue(found)
      }
    }
    if (id === PERFORM_RESET_ACTION) return () => perform.rig.reset()
    switch (id) {
      case MARKER_SET_ACTION:
        return toggleMarkerAtPlayhead
      case MARKER_PREVIOUS_ACTION:
        return () => stepMarker(-1)
      case MARKER_NEXT_ACTION:
        return () => stepMarker(1)
    }
    const press = uiAction(id)
    if (press) return press
    // Two kinds of button are on the page only some of the time, and a key or pad given to one goes on working
    // by name while the block it is in shows: a way of recording from inside another, a swap for a chord that is not picked.
    const way = RECORD_MODES.find((one) => one.id === uiRecordMode(id))
    if (way && document.querySelector('[data-testid="record-back"]')) return () => showRecordMode(way.id)
    const swap = uiChordSwap(id)
    if (swap && document.querySelector('[data-testid="chords-ring"]')) return () => chords.tools.onSwap(swap.degree, swap.slot)
    // Clean and Pull instrument were cells on a sound's row and are rows of its menu now: given a key or a pad
    // while they were cells, they open their window for the sound in hand. A remote had no such cells.
    const soundWindow = uiSoundWindow(id)
    if (soundWindow && grainsOpenable && !remoteSounds) return () => openSoundInHand(soundWindow)
    return undefined
  }

  function handleShortcut(action: ShortcutAction) {
    // On a remote a key that is switched off there says its line and does nothing.
    if (stationNotes.refused(keymapRoute(action, chosen.length > 0 || selectedMarker !== null))) return
    if (isChordPick(action)) {
      chords.tools.onSwap(chordPickDegree(action))
      return
    }
    if (isMixerMute(action)) {
      toggleStripMute(mixerMuteIndex(action))
      return
    }
    switch (action) {
      case 'transport.spaceStop':
        // Space: play starts where the playhead was last put, and stop returns to it.
        if (transportRef.current === 'playing') {
          changeTransport('stopped')
          return
        }
        playFromStart()
        return
      case 'transport.continue':
        // Shift+Space: pause/resume without relocating the playhead.
        changeTransport(transportRef.current === 'playing' ? 'paused' : 'playing')
        return
      case 'transport.home':
        placePlayhead(0)
        return
      case 'view.follow':
        toggleFollow()
        return
      case 'view.fullScreen':
        // Once is full screen; twice quickly is focus mode.
        focus.pressKey()
        return
      case 'view.zoomIn':
        changeZoom(stepZoom(zoom.get(), 1))
        return
      case 'view.zoomOut':
        changeZoom(stepZoom(zoom.get(), -1))
        return
      case 'view.zoomAll':
        changeZoom(ZOOM_MIN)
        return
      // The grid's keys are keys only while the piece is read by tempo; Find's rows for them are switched off otherwise.
      case 'grid.narrow':
        if (byTempo) changeGrid(gridStepped(grid, 1))
        return
      case 'grid.widen':
        if (byTempo) changeGrid(gridStepped(grid, -1))
        return
      case 'grid.triplet':
        if (byTempo) changeGrid({ ...grid, triplet: !grid.triplet })
        return
      case 'grid.snap':
        if (byTempo) changeGrid({ ...grid, snap: !grid.snap })
        return
      case 'view.mixer':
        showMixer(!mixerShown)
        return
      case 'view.perform':
        togglePerform()
        return
      case 'view.theory':
        theory.togglePane()
        return
      case 'view.settings':
        setSettingsOpen(true)
        return
      case 'view.midiMap':
        mapping.toggle('midi')
        return
      case 'view.keyMap':
        mapping.toggle('key')
        return
      case 'view.info':
        setInfoView(!infoView)
        return
      case 'view.browser':
        setBrowserShown(layout.browser === 'hidden')
        return
      case 'view.detail':
        // In focus mode the bar has no folded row: there is only the mixer to put away.
        if (layout.focus) setFocusMixer(false)
        else setBarOpen(!barOpen)
        return
      case 'transport.record':
        recording.toggle()
        return
      case 'transport.keep':
        void keep.keep()
        return
      case 'loop.toggle':
        loopSelected()
        return
      case 'history.undo':
        undoStep()
        return
      case 'history.redo':
        redoStep()
        return
      case 'session.new':
        setSessionPanel('new')
        return
      case 'session.open':
        openSession()
        return
      case 'session.save':
        saveSession()
        return
      case 'session.saveAs':
        saveSessionAs()
        return
      case 'session.export':
        // The first press opens the panel on the export; a second press, with the panel open on the export, exports.
        if (!exportOpen || exportPage !== 'export') showExport(true, 'export')
        else if (canExport) void exportAudio()
        return
      case 'browser.focusFilter': {
        const focusFilter = () =>
          document
            .querySelector<HTMLInputElement>(
              '[data-testid="sample-filter"], [data-testid="patch-filter"]',
            )
            ?.focus()
        // A browser put away comes back first: its search is not on screen, so it cannot take the typing yet.
        if (layout.browser === 'hidden') {
          setBrowserShown(true)
          requestAnimationFrame(focusFilter)
        } else focusFilter()
        return
      }
      case 'keyboard.toggle':
        changeComputerKeys(!computerKeys)
        return
      case 'keyboard.octaveDown':
      case 'keyboard.octaveUp':
        // Keyboard owns the octave offset; keymap still resolves these so the
        // cheat sheet and preventDefault stay centralized.
        return
      case 'overlay.shortcuts':
        setShortcutsOpen(true)
        return
      case 'overlay.palette':
        setPaletteOpen(true)
        return
      case 'tool.select':
        setTool('select')
        return
      case 'tool.paint':
        setTool('paint')
        return
      case 'tool.erase':
        setTool('erase')
        return
      case 'tool.sketch':
        setTool('sketch')
        return
      case 'tool.automate':
        setTool('automate')
        return
      case 'tool.drawMode':
        // B: into the pencil, and out of it again.
        setTool(tool === 'paint' ? 'select' : 'paint')
        return
      case 'tool.automationMode':
        setTool(tool === 'automate' ? 'select' : 'automate')
        return
      case 'stroke.delete':
        // What is selected goes: a marker, or a stroke.
        if (selectedMarker) removeMarkerById(selectedMarker.id)
        else deleteSelected()
        return
      case 'marker.set':
        toggleMarkerAtPlayhead()
        return
      case 'marker.previous':
        stepMarker(-1)
        return
      case 'marker.next':
        stepMarker(1)
        return
      case 'marker.rename':
        if (selectedMarker) setRenamingMarkerId(selectedMarker.id)
        return
      case 'stroke.mute':
        muteSelected()
        return
      case 'stroke.reverse':
        reverseSelected()
        return
      case 'stroke.merge':
        mergeSelected()
        return
      case 'stroke.split':
        splitAtPlayhead()
        return
      case 'stroke.crop':
        cropSelected()
        return
      case 'range.shorter':
        stretchPart(-1)
        return
      case 'range.longer':
        stretchPart(1)
        return
      case 'stroke.selectAll':
        selectEveryStroke()
        return
      case 'stroke.quantize':
        // Onto the grid, which only a piece read by tempo has: Find's row for it is switched off otherwise.
        if (byTempo) quantizeSelected()
        return
      case 'stroke.vary':
        void varyAgain()
        return
      case 'stroke.duplicate':
        // With no stroke to duplicate, the loop is what is duplicated.
        if (selected) duplicateSelected()
        else duplicateLoop()
        return
      case 'stroke.copy':
        copySelected()
        return
      case 'stroke.cut':
        cutSelected()
        return
      case 'stroke.paste':
        pasteCopied()
        return
      case 'loop.duplicate':
        duplicateLoop()
        return
      case 'nudge.left':
        nudge(-1)
        return
      case 'nudge.right':
        nudge(1)
        return
      case 'mixer.solo':
        toggleActiveSolo()
        return
      case 'control.reset':
        resetFocusedControl()
        return
      case 'device.swap':
        // With no chain in sight the key brings the chain up first, and then is about its last effect.
        if (!pressSwapCell() && !layout.focus && (!barOpen || stripView !== 'chain')) {
          showChain(deviceChannel)
          requestAnimationFrame(() => pressSwapCell())
        }
        return
      case 'chord.nudgeDown':
        chords.tools.onNudge(-1)
        return
      case 'chord.nudgeUp':
        chords.tools.onNudge(1)
        return
      case 'overlay.dismiss':
        if (paletteOpen) {
          setPaletteOpen(false)
          return
        }
        // The window that asks about the loop: Esc is Keep the loop.
        if (loopOffer !== null) {
          answerLoop(false)
          return
        }
        if (clean.sound !== null) {
          clean.close()
          return
        }
        if (pull.sound !== null) {
          pull.close()
          return
        }
        if (instrumentEditor.instrument !== null) {
          instrumentEditor.close()
          return
        }
        if (sessionPanel !== null) {
          setSessionPanel(null)
          return
        }
        if (settingsOpen) {
          setSettingsOpen(false)
          return
        }
        // The sheet of keys opens over the performance and the export panel, so it is the first of the three to go.
        if (shortcutsOpen) {
          setShortcutsOpen(false)
          return
        }
        if (performanceOpen) {
          setPerformanceOpen(false)
          return
        }
        if (exportOpen) {
          setExportOpen(false)
          return
        }
        if (menuOpen) {
          setMenuOpen(false)
          return
        }
        if (layout.browser === 'drawer') {
          setBrowserShown(false)
          return
        }
        // A selected part is let go of, and its strokes stay selected: as Esc lets go of a selection of time.
        if (range && !isTypingTarget(document.activeElement)) {
          setRangeHeld(null)
          return
        }
        // A field being typed in is left first; with none, Esc puts focus mode's mixer away, and then is the way out of the mode.
        if (focus.on && !isTypingTarget(document.activeElement)) {
          if (focusMixer) setFocusMixer(false)
          else setFocusMode(false)
          return
        }
        if (document.activeElement instanceof HTMLElement) {
          document.activeElement.blur()
        }
        return
      default: {
        const _exhaustive: never = action
        return _exhaustive
      }
    }
  }

  useLiveShortcuts({
    onAction: handleShortcut,
    overlayOpen,
    computerKeys,
    markerSelected: selectedMarker !== null,
    strokeSelected: chosen.length > 0,
    strokeCopied: () => copiedStrokes.current !== null,
    rangeSelected: range !== null,
    gridShown: byTempo,
    takeKey: mapping.takeKey,
    liftKey: mapping.liftKey,
  })

  // What Find can do with one press: every shortcut, and the settings that are a choice among a few.
  const paletteCommands = usePaletteCommands({
    onShortcut: handleShortcut,
    onScheme: changeScheme,
    onPlateLook: changePlateLook,
    onVibe: (id) => arrangement.setVibe({ id }),
    onAge: (rows) => arrangement.setAge(rows),
    onRealign: (next) => arrangement.setRealign(next),
    onBrushRows: changeBrushRows,
    onReseed: () => arrangement.setSeed(anotherSeed(seed)),
    onExportPanel: () => showExport(!exportOpen),
    onUploadPanel: () => showExport(!publishShown, 'publish'),
    onPublishPanel: () => {
      chooseUploadTo('place')
      showExport(true, 'publish')
    },
    onAgent: toggleAgent,
    onStopAgent: agent.window.stop,
    onStripView: setStripView,
    onFocus: () => setFocusMode(!focus.on),
    onDeal: dealHand,
    onScatter: () => void scatterTheHand(),
    onNewInHand: () => void newHandSound(),
    onStrokeChords: () => openSelectedStrokeMenu(),
    onStrokeWay: () => openSelectedStrokeMenu(null, 'way'),
    onStrokeStay: () => staySelected(),
    soundInHand: grainsOpenable?.name ?? null,
    onSoundWindow: openSoundInHand,
    bpm,
    onTempo: (next) => void changeTempo(next, 'here'),
    time: { by: pieceTime.by, signature: pieceTime.signature, grid },
    onTimeBase: changeTimeBase,
    onSignature: changeSignature,
    onGrid: changeGrid,
    click,
    onClick: () => changeClick(!click),
    loopEnabled,
    braced: brace !== null,
    onLoopWhole: loopWholePiece,
    strokeSelected: chosen.length > 0,
    oneStrokeSelected: chosen.length === 1,
    partSelected: range !== null,
    agentBusy: agent.window.busy,
    // Control mode and Play here, where the page has a station; and what Find's own commands do on a remote.
    onStation: pageStation.station ? stationNotes.choose : undefined,
    refused: (id) => stationNotes.refused(findRoute(id)),
    // A remote has no mix of its own to merge in, so Find has no rows for it there.
    channels: stationNotes.off
      ? undefined
      : mixChannels.map((channel) => ({
          sampleId: channel.sampleId,
          name: channel.name,
          merged: channel.merged ?? [],
        })),
    activeChannel: activeSound?.sampleId ?? null,
    onMergeChannels: (from, into) => void requestMerge(from, into),
    onSplitChannel: splitChannel,
  })

  // A sample being dragged out of the browser: the field draws it as the stroke it will be.
  const [sampleDrag, setSampleDrag] = useState<DraggedSample | null>(null)
  // A drag takes a moment: long enough to have a variant of its sound ready for where it lands.
  const draggedSampleId = sampleDrag?.sampleId ?? null
  useEffect(() => {
    if (started && draggedSampleId !== null) prepareVariant(draggedSampleId)
  }, [started, draggedSampleId])
  // A drawer steps aside while a sample is carried out of it, and is shut once the sample has landed.
  const drawerDrag = useRef(false)
  useEffect(() => {
    if (sampleDrag) {
      drawerDrag.current = layout.browser === 'drawer'
      return
    }
    if (drawerDrag.current) {
      drawerDrag.current = false
      setBrowserShown(false)
    }
  }, [sampleDrag, layout.browser, setBrowserShown])

  // The open menu of a one-row top bar closes on a press anywhere but in it, or in a panel or a menu one of its cells opened.
  useEffect(() => {
    if (!menuOpen) return
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target instanceof Element ? event.target : null
      if (target?.closest('[data-menu], [role="dialog"], [data-of-cell]')) return
      setMenuOpen(false)
    }
    document.addEventListener('pointerdown', onPointerDown, true)
    return () => document.removeEventListener('pointerdown', onPointerDown, true)
  }, [menuOpen, setMenuOpen])

  /** A browser row was pressed: its sound is read now, so a drag that follows carries its waveform. */
  function grabSample(sample: SampleItem) {
    void ensureSampleLoaded(sample.id, sample.url).catch(() => {
      // Unreachable sample: it can still be dragged, at the length known for it.
    })
  }

  function changeSampleDrag(dragged: { sample: SampleItem; durationSec: number | null } | null) {
    if (!dragged) {
      setSampleDrag(null)
      return
    }
    const { sample, durationSec } = dragged
    grabSample(sample)
    setSampleDrag({
      sampleId: sample.id,
      name: sample.name,
      url: sample.url,
      durationSec,
      rows: brushRows,
      // The colour is the sound's from here on, as when it is picked as the brush.
      colour: colourSample(sample.id),
    })
  }

  // A drag can end where the row that started it never hears of it (the list
  // changed under it, the drop landed in another window): the page's own end.
  useEffect(() => {
    if (!sampleDrag) return
    const end = () => setSampleDrag(null)
    window.addEventListener('dragend', end)
    window.addEventListener('drop', end)
    return () => {
      window.removeEventListener('dragend', end)
      window.removeEventListener('drop', end)
    }
  }, [sampleDrag])

  /** How long the audio of a sound is, for a stroke laid by it (`laidDurationSec`). */
  function laidSec(soundId: number): number | null {
    const loaded = shownInfo.get(soundId)?.durationSec
    if (!keepsTime(soundId)) return loaded ?? null
    return laidDurationSec(soundId, loaded, soundEntries.find((entry) => entry.id === soundId)?.durationSec)
  }

  function handleDropSample(sample: SampleDragPayload, startSec: number, row: number) {
    if (remoteSounds && !remoteSounds.mayPaint(sample.sampleId)) {
      setSampleDrag(null)
      return
    }
    // A sample decoded earlier lands at its real length straight away, and one
    // whose length is known from its recipe or its recording at that length.
    const region = droppedStroke(
      sample,
      { startSec, row, rows: sampleDrag?.sampleId === sample.sampleId ? sampleDrag.rows : brushRows },
      {
        decodedSec: laidSec(sample.sampleId),
        knownSec: soundEntries.find((entry) => entry.id === sample.sampleId)?.durationSec ?? null,
      },
    )
    ensureSound(sample.sampleId, sample.name, sample.url)
    arrangement.commit([...arrangement.strokes, varied(region)], 'Drop sample')
    // A sound longer than the loop lands cut at its end: the window in the middle of the page asks whether to make the loop as long.
    loopOffers.ask(region.id)
    prepareVariant(sample.sampleId)
    lastLaidRef.current = [region.id]
    setSelectedId(region.id)
    setSampleDrag(null)
  }

  // Why the last Return in the browser laid nothing: said under the list until the field or the brush changes.
  // Taken back as the page is drawn, not in an effect after it: the brush changes with every key held in the
  // Samples list, and a state set after each of those keeps one more drawing waiting behind every key. And only
  // where there is one to take back: anything else set as the page is drawn draws all of it a second time.
  const layNoteUnder = [regions, brushSample?.id, brushRows] as const
  const layNoteUnderRef = useRef(layNoteUnder)
  layNoteUnderRef.current = layNoteUnder
  const [laidNote, setLaidNote] = useState<{ says: string; under: typeof layNoteUnder } | null>(null)
  if (laidNote?.under.some((was, at) => was !== layNoteUnder[at])) setLaidNote(null)

  /**
   * Return on a row of the browser: its sound as one stroke across the whole
   * piece, on the first rows free from the start to the end, at the brush's
   * size. One undo step. With the loop running it sounds from where the
   * playhead is. With no such rows free it lays nothing and says so: it is
   * never put on top of a stroke that is there.
   */
  function layAcross(sample: SampleItem) {
    if (remoteSounds && !remoteSounds.mayPaint(sample.id)) return
    const region = strokeAcross(
      { sampleId: sample.id, name: sample.name, url: sample.url },
      arrangement.strokes,
      brushRows,
      laidSec(sample.id),
    )
    if (!region) {
      setLaidNote({ says: noRoomAcross(brushRows), under: layNoteUnderRef.current })
      return
    }
    // Laying a stroke is painting one: what the browser was auditioning stops,
    // so the preview is not heard on top of the stroke.
    stopAuditions()
    if (brushSample?.id !== sample.id) pickBrush(sample)
    ensureSound(sample.id, sample.name, sample.url)
    arrangement.commit([...arrangement.strokes, varied(region)], 'Lay across the piece')
    // Laid across a piece it is longer than, the sound is cut at the end: asked about as a drop is.
    loopOffers.ask(region.id)
    prepareVariant(sample.id)
    lastLaidRef.current = [region.id]
    setSelectedId(region.id)
  }

  // Focus mode --------------------------------------------------------------------
  //
  // The field alone, with the hand under it (`focus-strip.tsx`). What the
  // bar's cells do is here, and an agent's tools call the same functions.

  // What the bar has to say about the last press, over the field's edge; it goes by itself.
  const [handSay, setHandSay] = useState<string | null>(null)
  const handSayTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  // The undo step of the throw the line speaks of, while it speaks of one: see below.
  const saidThrowRef = useRef<number | null>(null)
  function sayOfHand(line: string | null) {
    if (handSayTimer.current !== null) clearTimeout(handSayTimer.current)
    saidThrowRef.current = null
    setHandSay(line)
    handSayTimer.current =
      line === null
        ? null
        : setTimeout(() => {
            handSayTimer.current = null
            saidThrowRef.current = null
            setHandSay(null)
          }, HAND_SAY_MS)
  }
  useEffect(
    () => () => {
      if (handSayTimer.current !== null) clearTimeout(handSayTimer.current)
    },
    [],
  )
  // A throw that was undone is on the field no longer, whoever undid it: the line that said it was scattered goes with it.
  useEffect(
    () =>
      arrangement.onChange(() => {
        const step = saidThrowRef.current
        if (step !== null && !arrangement.undoSteps.includes(step)) sayOfHand(null)
      }),
    [arrangement],
  )

  // In focus mode the brush is the hand's: the picked slot's sound, or the one Any has come to.
  // (Read off the store, which `handState` keeps this render in step with.)
  const handBrush = focus.on && handState ? hand.brush() : null
  const handBrushId = handBrush?.id ?? null
  function takeHandBrush(sound: HandSound) {
    if (brushPick?.id === sound.id) return
    setBrushSample(sound)
    colourSample(sound.id)
    void ensureSampleLoaded(sound.id, sound.url).catch(() => {
      // Unreachable sample: it can still be painted, at a placeholder length.
    })
  }
  useEffect(() => {
    if (handBrush) takeHandBrush(handBrush)
    // Only the hand moving on changes the brush: one picked some other way meanwhile stays, until the hand is pressed.
  }, [handBrushId])

  // Entering it is picking up the brush: the page that was selecting is now drawing.
  const focusWas = useRef(focus.on)
  useEffect(() => {
    if (focus.on === focusWas.current) return
    focusWas.current = focus.on
    setMenuOpen(false)
    if (!focus.on) {
      // Left by its key too, which does not come through setFocusMode: a sound of the hand that is heard stops.
      stopSample()
      return
    }
    setTool('paint')
    setSelectedId(null)
  }, [focus.on, setMenuOpen])

  /** A slot of the hand was pressed, or Any: it is the brush. A slot's sound is heard, or stopped if it was sounding. */
  function pickHand(pick: HandPick, hear = true) {
    lastThrowRef.current = null
    if (pick === 'any') {
      // Pressed again, Any skips the sound it had come to.
      if (hand.snapshot.pick === 'any') hand.turn()
      else hand.pick('any')
      stopSample()
      setTool('paint')
      setSelectedId(null)
      const next = hand.brush()
      // The press makes it the brush, also where the hand's own sound has not changed and the brush was taken elsewhere.
      if (next) takeHandBrush(next)
      sayOfHand(next ? `Any: each stroke is the next sound of the hand. Next, ${next.name}` : 'The hand is empty')
      return
    }
    const sound = hand.sound(pick)
    if (!sound) return
    hand.pick(pick)
    takeHandBrush(sound)
    setTool('paint')
    setSelectedId(null)
    if (playingSampleId === sound.id || readingSampleId === sound.id) stopSample()
    else if (hear) void playSample(sound)
    sayOfHand(`${GENERATED_KIND_LABELS[HAND_KINDS[pick]]}: ${sound.name}${sound.description ? `. ${sound.description}` : ''}`)
  }

  function holdHand(slot: number, held: boolean) {
    const sound = hand.sound(slot)
    if (!sound) return
    lastThrowRef.current = null
    hand.hold(slot, held)
    sayOfHand(held ? `${sound.name} is held: Deal leaves it where it is` : `${sound.name} is let go: Deal changes it again`)
  }

  /** A slot's sound was carried off it: the field draws it as the stroke it will be, and takes it where it is let go. */
  function carryHand(slot: number, pointerId: number) {
    const sound = hand.sound(slot)
    if (!sound) return
    stopSample()
    grabSample(sound)
    setSampleDrag({
      sampleId: sound.id,
      name: sound.name,
      url: sound.url,
      durationSec: sound.durationSec ?? null,
      rows: brushRows,
      colour: colourSample(sound.id),
      byPointer: true,
      pointerId,
    })
  }

  /** Deal: every slot that is not held gets the next sound of its kind. */
  function dealHand() {
    hand.deal()
    setHandUsed(true)
    stopSample()
    lastThrowRef.current = null
    const names = hand.hand().flatMap((sound) => (sound ? [sound.name] : []))
    sayOfHand(names.length > 0 ? `Dealt: ${names.join(', ')}` : 'Nothing to deal: no sounds are listed yet')
  }

  // The last throw of the hand: its own undo step, and the steps there were before it. Pressed again while
  // that step is still the last thing done, Scatter takes it back and throws another way. A throw that was
  // undone is no longer there to take back, whatever was done in its place.
  const lastThrowRef = useRef<{ step: number; before: readonly number[]; nth: number; laid: readonly string[] } | null>(null)
  // Each throw falls another way; a visit starts somewhere of its own.
  const throwsRef = useRef(Math.floor(Math.random() * 1_000_000))

  /**
   * Scatter: the hand thrown onto the field (`focus-scatter.ts`), one undo
   * step, and the loop starts if it was stopped. `nth` names the throw, for
   * whoever wants the same one again; left out, each throw is a new one.
   * Pressed again straight away the bar's cell throws the last one another
   * way; an agent says whether it wants that (`takeBack`).
   */
  function scatterTheHand(nth?: number, takeBack = true) {
    const last = lastThrowRef.current
    const toTakeBack = takeBack && last !== null && lastOf(arrangement.undoSteps) === last.step ? last : null
    // On a remote the history is the main station's. The last throw is taken back there, while it is still
    // that station's last step (`retract`), and the hand is thrown again once that throw has gone from the
    // field. When that station has done something since, the throw stays and a line says so.
    const taking =
      toTakeBack &&
      remotePresses.takeBack(toTakeBack.before, {
        tell: true,
        gone: () => !arrangement.strokes.some((stroke) => toTakeBack.laid.includes(stroke.id)),
      })
    if (taking) {
      // Pressed once more before the answer, it is no throw to take back twice.
      lastThrowRef.current = null
      // An agent that asked waits for the throw that follows (`scatter_hand`); the bar's cell does not.
      const later = taking.then((taken) => (taken ? throwHand(nth, true) : null))
      return { laid: [], again: false, throw: nth ?? throwsRef.current + 1, later }
    }
    return throwHand(nth, toTakeBack !== null && arrangement.undoSince(toTakeBack.before))
  }

  /** One throw of the hand onto the field. `again`: the throw before it was taken back first. */
  function throwHand(nth: number | undefined, again: boolean) {
    const throwNumber = nth ?? (throwsRef.current += 1)
    const before = arrangement.undoSteps
    const laid = scatterHand({
      sounds: hand.hand(),
      strokes: arrangement.strokes,
      seed: hand.snapshot.seed,
      throw: throwNumber,
      loopSec: loopLengthAt(bpm, bars),
      beatSec: beatSecAt(bpm),
      decodedSec: laidSec,
    })
    sayOfHand(scatterLine(laid, again))
    if (laid.length === 0) {
      lastThrowRef.current = null
      return { laid, again, throw: throwNumber }
    }
    stopAuditions()
    for (const stroke of laid) ensureSound(stroke.sampleId, stroke.name, stroke.url)
    // Each takes a variant with the ones before it counted: the one made ready goes to one stroke, and two of one sound share what the piece has.
    const thrown = laid.reduce<SampleRegion[]>(
      (strokes, stroke) => [...strokes, varied(stroke, strokes)],
      [...arrangement.strokes],
    )
    arrangement.commit(thrown, 'Scatter the hand')
    lastLaidRef.current = laid.map((stroke) => stroke.id)
    setHandUsed(true)
    // What was made ready went to the throw: the next stroke of each sound thrown gets another, as after any stroke.
    for (const sampleId of new Set(laid.map((stroke) => stroke.sampleId))) prepareVariant(sampleId)
    const step = lastOf(arrangement.undoSteps)
    lastThrowRef.current =
      step === undefined || before.includes(step) ? null : { step, before, nth: throwNumber, laid: laid.map((stroke) => stroke.id) }
    saidThrowRef.current = lastThrowRef.current?.step ?? null
    setSelectedId(null)
    if (transportRef.current !== 'playing') playFromStart()
    return { laid, again, throw: throwNumber }
  }

  // New: a sound nobody has heard, made in the place of the one that is the brush.
  const [makingHandSound, setMakingHandSound] = useState(false)
  async function newHandSound(slot: number = brushSlot(hand.snapshot) ?? 0) {
    const host = agent.host()
    if (!host || makingHandSound) return null
    const kind = HAND_KINDS[slot]
    setMakingHandSound(true)
    lastThrowRef.current = null
    sayOfHand(`Making a new ${GENERATED_KIND_LABELS[kind].toLowerCase()}`)
    try {
      // The browser is put away, and stays on what it showed: the new sound is shown in the hand.
      const made = await generateAndKeep(host, { kind, audition: true, show: false })
      // The page lists what was made a render later: the hand hears of it then.
      if (!hand.put(slot, made.soundId)) {
        await agent.settle()
        hand.put(slot, made.soundId)
      }
      sayOfHand(`New ${GENERATED_KIND_LABELS[kind].toLowerCase()}: ${made.name}`)
      return made
    } catch (failure) {
      sayOfHand(`No new sound: ${failure instanceof Error ? failure.message : String(failure)}`)
      return null
    } finally {
      setMakingHandSound(false)
    }
  }

  /**
   * A sketch's question was answered. In focus mode one left without words is
   * the hand's: the shape that was drawn names a kind, and the hand's sound of
   * that kind fills it at once, with the line as its level. With words, or
   * with no sound of that kind in the hand, it is made as any sketch is.
   */
  // The sketches the hand is filling now: Stop on one calls its fill off before it lands.
  const handFillsRef = useRef(new Map<string, { stopped: boolean }>())
  function stopSketch(id: string) {
    const fill = handFillsRef.current.get(id)
    if (fill) {
      fill.stopped = true
      handFillsRef.current.delete(id)
    }
    sketchFill.stop(id)
  }
  function askSketch(id: string, words: string) {
    // As the field shows it: a piece made shorter since cuts a sketch at its end, and the kind is read from what is left.
    const drawn = sketches.find(id)
    const sketch = drawn ? sketchOnField(drawn, LOOP_LENGTH_SEC) : null
    const host = agent.host()
    if (focus.on && words.trim() === '' && sketch && host) {
      const kind = sketchKind('', sketch, bpm)
      const sound = hand.sound(HAND_KINDS.indexOf(kind))
      if (sound) {
        // Asked twice while the sound is read: the first is filling it.
        if (handFillsRef.current.has(id)) return
        const label = GENERATED_KIND_LABELS[kind].toLowerCase()
        const fill = { stopped: false }
        handFillsRef.current.set(id, fill)
        sketches.making(id, 'Reading')
        fillSketchWith(host, id, sound.id, () => fill.stopped)
          .then(
            (filled) => {
              if (filled) sayOfHand(`Sketch: ${sound.name}, the ${label} of the hand`)
            },
            (failure: unknown) => {
              if (!fill.stopped) sketches.failed(id, failure instanceof Error ? failure.message : String(failure))
            },
          )
          .finally(() => {
            if (handFillsRef.current.get(id) === fill) handFillsRef.current.delete(id)
          })
        return
      }
    }
    // What is left makes a new sound, which a remote does not: it says so, over the bar in focus mode.
    const refused = stationNotes.sketchRefused(focus.on)
    if (refused !== null) return focus.on ? sayOfHand(refused) : stationSay.say(refused)
    sketchFill.ask(id, words)
  }

  // A sketch that was given words and has its sound: in focus mode that sound joins the hand, in the slot
  // of its kind, so there is more to draw of what was asked for. A held slot keeps what it holds.
  const sketchesSeen = useRef<ReadonlyMap<string, Sketch>>(new Map())
  useEffect(() => {
    const before = sketchesSeen.current
    sketchesSeen.current = new Map(sketchFill.open.map((sketch) => [sketch.id, sketch]))
    if (!focus.on) return
    for (const [id, sketch] of before) {
      if (sketchesSeen.current.has(id) || sketch.words === '') continue
      const stroke = arrangement.strokes.find((entry) => entry.id === id)
      const sound = stroke && handSounds.find((entry) => entry.id === stroke.sampleId)
      const slot = sound?.kind ? (HAND_KINDS as readonly string[]).indexOf(sound.kind) : -1
      if (!sound || slot < 0 || hand.snapshot.held[slot] || hand.snapshot.ids.includes(sound.id)) continue
      if (hand.put(slot, sound.id)) {
        sayOfHand(`${sound.name} is the ${GENERATED_KIND_LABELS[HAND_KINDS[slot]].toLowerCase()} of the hand now`)
      }
    }
    // Only a sketch coming or going: the hand and the piece are read as they are then.
  }, [sketchFill.open])

  // A docked agent is put away with the other panes. Asked for in focus mode (from Find), it comes as a
  // window over the field for as long as the mode lasts, and docks again where it was after.
  const [agentSummoned, setAgentSummoned] = useState(false)
  useEffect(() => {
    if (!focus.on) setAgentSummoned(false)
  }, [focus.on])
  // Whether summoning it had to open it: sent away again, a pane that was open before stays open for after.
  const summonOpenedRef = useRef(false)
  function toggleAgent() {
    if (!layout.focus || agentPane !== 'docked') {
      agent.window.setOpen(!agent.window.open)
      return
    }
    if (agent.window.open && agentSummoned) {
      setAgentSummoned(false)
      if (summonOpenedRef.current) agent.window.setOpen(false)
      summonOpenedRef.current = false
      return
    }
    summonOpenedRef.current = !agent.window.open
    setAgentSummoned(true)
    if (!agent.window.open) agent.window.setOpen(true)
  }

  // Find hands what no command does to the agent. Out of reach for want of a key, Enter on its row goes
  // to the settings, where one is given; in focus mode they are put away, and the row only says so.
  const askOut = agentOut(agentAccess)
  const paletteAsk: PaletteAsk = {
    held: findAsk.held,
    send: findAsk.send,
    way:
      (askOut === 'no-key-here' || askOut === 'no-own-key') && !layout.focus
        ? { label: 'Enter opens the settings', run: () => handleShortcut('view.settings') }
        : undefined,
  }
  // What the agent is doing with those words: where the status bar has its hint, and among the top
  // bar's notes where there is no status bar (a small screen, focus mode). A press on it shows the pane.
  const agentShows = agent.window.open && !(layout.focus && agentPane === 'docked' && !agentSummoned)
  const agentLine = findAsk.line && (
    <AgentLine
      line={findAsk.line}
      onStop={findAsk.stop}
      onUndo={findAsk.undo}
      onDismiss={findAsk.dismiss}
      onOpenAgent={() => {
        if (!agentShows) toggleAgent()
      }}
      agentOpen={agentShows}
      className={layout.statusRows > 0 ? '' : 'al-agent-line--note'}
    />
  )

  /** Focus mode on or off, by a control or an agent. */
  function setFocusMode(on: boolean) {
    focus.set(on)
    if (!on) stopSample()
  }

  /** Focus mode's bar: the hand to draw with, or the perform bar. Kept for the next visit. */
  function changeFocusBar(bar: FocusBar) {
    setFocusBar(bar)
    storeSwitch(browserStorage(), FOCUS_PERFORM_STORAGE_KEY, bar === 'perform')
    if (bar === 'perform') stopSample()
  }

  // With Any, the stroke just drawn was one sound of the round: the next stroke is the next.
  // A paint that was taken back (a double-click, a pen that turned out to be rubbing) is no stroke.
  const paintEndedRef = useRef<string | null>(null)
  function endPaint() {
    stopSample()
    paintEndedRef.current = lastPaintRef.current?.clipId ?? null
  }
  function endFieldGesture() {
    endGesture()
    paintingRef.current = null
    const painted = paintEndedRef.current
    paintEndedRef.current = null
    turnedForRef.current = null
    if (painted === null || !focus.on || hand.snapshot.pick !== 'any') return
    if (!arrangement.strokes.some((stroke) => stroke.id === painted)) return
    hand.turn()
    turnedForRef.current = painted
  }

  // The hand as the bar draws it: each slot's sound, whether it is held, and the colour its strokes have.
  const handSlots: HandSlot[] = HAND_KINDS.map((_, slot) => {
    const sound = handState.ids[slot] === null ? null : hand.sound(slot)
    return { sound, held: handState.held[slot], colour: sound ? (brushColours.get(sound.id) ?? null) : null }
  })

  // The ref does not re-render; `started` flips once the engine exists.
  const live = started ? engineRef.current : null
  // A note a maker writes is tuned as a key is, at the moment it sounds.
  useEffect(() => {
    if (live) live.keysTuning = () => noteRouter.tuning()
  }, [live, noteRouter])
  // What the piece holds that this build does not have (an instrument, an effect, a preset or a setting of a
  // later build): kept as it came, and said for as long as it is there. Read again each time the graph has
  // caught up with the piece.
  // The line shown leads with the names, since a laptop's window gives it under 150px; the whole sentence is its
  // title, and the info view names every part.
  const unknownNote = useMemo(() => {
    const parts = live ? unknownParts(arrangement.document.score, live.engine.devices) : []
    const short = unknownShortLine(parts)
    return short ? { short, whole: unknownLine(parts) ?? short, info: unknownInfo(parts) } : null
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [live, arrangement, rendered])

  // The agent ---------------------------------------------------------------------
  //
  // What an agent's tools see and reach: the state on screen and the same
  // functions the controls below call. Set on every render, so a tool always
  // acts on the page as it is now.

  const ownSoundEntries: readonly SoundEntry[] = useMemo(
    () => [
      ...factoryItems.map((sample) => ({ ...sample, source: 'factory' as const })),
      ...madeSamples.map((sample) => ({ ...sample, source: 'made' as const })),
      ...samples.map((sample) => ({ ...sample, source: 'library' as const })),
      ...localSamples.map((sample) => ({ ...sample, source: 'local' as const })),
      ...takes.takes.map((sample) => ({ ...sample, source: 'take' as const })),
    ],
    [factoryItems, madeSamples, samples, localSamples, takes.takes],
  )
  // On a remote, the sounds a remote lists.
  const soundEntries = remoteSounds?.entries ?? ownSoundEntries

  // The page's station as the agent's tools have it.
  const stationAgent = useStationAgent(pageStation, { arrangement, factory: factoryItems, library: samples, settle: agent.settle })
  const pageState: AgentPageState = {
    audio: { started, status: audioStatus, error: startError },
    scheme,
    plateLook,
    plateLookDrawn: platesDrawn,
    previewMode,
    previewVolumeDb: previewVolume,
    computerKeys,
    // The rows of the bar's view: across a narrow shell the bar's side is a row of its own over them.
    panes: { browserCols: layout.browserCols, deviceRows: layout.deviceRows - layout.barSideRows },
    stripView,
    mixer: mixerShown,
    agentPane,
    agentCols,
    agentOpen: agent.window.open,
    infoView,
    browserShown: layout.browser !== 'hidden',
    barOpen,
    randomizeOpen,
    focus: { on: focus.on, fullScreen: focus.fullScreen, canFullScreen: focus.canFullScreen, bar: focusBar },
    displaySize: { size: displaySize.size, applies: displaySize.applies, restarts: displaySize.restarts },
    shortcutsOpen,
    browser: browserView,
    transport,
    // Read as they are asked for: the playhead moves on without the page being rendered again.
    get playheadSec() {
      return playhead.get()
    },
    get elapsedSec() {
      return playhead.elapsed()
    },
    startSec,
    pass,
    tapeSpeed: tape.speed,
    get zoom() {
      return zoom.get()
    },
    grid,
    click,
    follow: followState,
    link: linkState,
    saveState,
    session: {
      available: saved.available,
      account: saved.account?.email ?? null,
      accountName: accountName?.name ?? null,
      current: saved.current,
      unsaved: saved.unsaved,
      newer: saved.newer,
      note: saved.note,
      saved: saved.sessions,
      shared: saved.shared,
      whose: saved.whose,
      ended: saved.ended,
      files: saved.files,
      recentFiles: saved.recentFiles,
    },
    unplayable: unplayableNote,
    tool,
    pencil: { on: pencil, penSeen },
    brush: brushSample,
    brushRows,
    vary,
    // (The stroke that is selected and on the field: an id whose stroke is gone names nothing.)
    selectedId: selected?.id ?? null,
    // Every selected stroke that is on the field, in the order picked: the one above is the last of them.
    selectedIds: chosen.map((stroke) => stroke.id),
    // The part of them that is selected, where one is: any other selection lets go of it.
    selectedPart: range,
    selectedMarkerId: selectedMarker?.id ?? null,
    visuals: {
      section: visualControl.sectionShown,
      full: visualControl.full,
      screen: visualControl.screen,
      sync: visualControl.syncShown,
      perform: visualControl.perform,
      behind: visualControl.behind,
      selectedId: visualControl.selectedId,
      pedal: visualControl.pickedPedal,
      drawn: visualControl.drawn,
    },
    map: { mode: mapping.mode, picked: mapping.selected?.key ?? null, waiting: mapping.waiting },
    deviceChannel,
    activeSound,
    instrumentId,
    instrumentLoadingId,
    instrumentError,
    madeInstrument,
    // Read off the arrangement, so a tool that has just turned one sees where it now stands.
    get controls() {
      return arrangement.snapshot.controls
    },
    latch,
    scaleOn,
    scale,
    latched,
    // As they sound: with Drift on, where the seed has taken them from the ones the piece keeps.
    chords: chords.tools.setup,
    chordsPlaying: chords.tools.playing,
    chordStep: chords.tools.step,
    chordHold: chords.tools.hold,
    chordTarget: chords.tools.target,
    chordDrift: chords.tools.drift,
    input: {
      enabled: input.capture.enabled,
      busy: input.capture.busy,
      error: input.capture.error,
      deviceLabel: input.capture.deviceLabel,
      deviceId: input.deviceId,
      devices: input.devices,
      mode: input.mode,
      channelCount: input.capture.channelCount,
      recordWet: input.recordWet,
      layerFadeDb: input.layerFadeDb,
      takeLatency: input.compensation,
      kind: input.capture.kind,
      waiting: input.capture.waiting,
      notice: input.capture.notice,
      linkDelaySec: input.capture.linkDelaySec,
      // A browser tab has no plug-in host to hear Link through; the desktop app's may not be able to receive.
      linkInputs: linkInputsHere(pluginHost !== null, linkPresence),
      linkOffers: linkOfferIds,
      second: {
        on: secondInput.on,
        deviceId: secondInput.deviceId,
        mode: secondInput.mode,
        gain: secondInput.gain,
        voiceOver: secondInput.voiceOver,
        enabled: secondInput.capture.enabled,
        busy: secondInput.capture.busy,
        error: secondInput.capture.error,
        notice: secondInput.capture.notice,
        deviceLabel: secondInput.capture.deviceLabel,
        firstDeviceId: input.capture.deviceId,
      },
    },
    output: {
      supported: audioOutput.supported,
      devices: audioOutput.devices,
      systemLabel: audioOutput.systemLabel,
      deviceId: audioOutput.deviceId,
      activeId: audioOutput.activeId,
      activeLabel: audioOutput.activeLabel,
      missing: audioOutput.missing,
      buffer: audioOutput.buffer,
      runningBuffer: audioOutput.runningBuffer,
      resampledFromHz: audioOutput.resampledFromHz,
      error: audioOutput.error,
    },
    recording: { state: recording.state, error: recording.error },
    keep: {
      state: keep.state,
      source: keep.source,
      // Read as they are asked for, as the playhead is: the buffer counts on without the page being rendered again.
      get heldSec() {
        return keep.heldSec.get()
      },
      get sections() {
        return keep.sections()
      },
    },
    sing: {
      on: sing.on,
      busy: sing.busy,
      plays: sing.plays,
      takes: singTakes,
      mode: sing.mode,
      snap: sing.snap,
      pitch: sing.pitch,
      pull: sing.pull,
      grid: sing.grid,
      hitGrid: sing.hitGrid,
      tight: sing.tight,
      feel: sing.feel,
      dynamics: sing.dynamics,
      notes: sing.notes,
      voice: sing.voice,
      vowelFrom: sing.vowelFrom,
      vowelTo: sing.vowelTo,
      learning: sing.learning,
      moves: voiceMovesShown,
      picking: voiceMap.picking,
      gridSec: singGridSec(),
      note: sing.note,
      // Read as it is asked for: the listener counts on without the page being rendered again.
      get heard() {
        return sing.heard()
      },
    },
    record: { mode: recordModeId, inside: recordInside, running: recordRunning },
    freeze: {
      held: freeze.held,
      latch: freeze.latch,
      note: freeze.note,
      // Read as it is asked for: the capture counts on without the page being rendered again.
      get heldSec() {
        return freeze.heldSec()
      },
    },
    prompt: {
      shown: promptShown,
      kind: prompt.kind,
      name: prompt.prompt.name,
      words: prompt.prompt.words,
      notes: prompt.prompt.notes.map((one) => ({ note: one.note, atSec: one.atBeat * BEAT_SEC, durationSec: one.beats * BEAT_SEC })),
      lengthSec: prompt.prompt.beats * BEAT_SEC,
      degree: prompt.degree,
      atSec: prompt.atSec,
    },
    answer: {
      on: answer.on,
      phase: answer.phase,
      round: answer.round,
      from: answer.from,
      beats: answer.beats,
      lengthSec: answer.lengthSec,
      lead: answer.lead,
      note: answer.note,
    },
    grains: {
      sound: grains.sound ? { soundId: grains.sound.soundId, name: grains.sound.name, durationSec: grains.sound.durationSec } : null,
      openable: grainsOpenable ? { soundId: grainsOpenable.soundId, name: grainsOpenable.name } : null,
      sounding: grains.sounding,
      hold: grains.hold,
      scrub: grains.scrub,
      get scrubSec() {
        return grains.now().scrubSec
      },
      size: grains.size,
      spray: grains.spray,
      density: grains.density,
      pitch: grains.pitch,
      note: grains.note,
      // Read as they are asked for: the spot moves and the capture counts on without the page being rendered again.
      get spot() {
        return grains.now().spot
      },
      get heldSec() {
        return grains.now().heldSec
      },
    },
    tape: {
      recording: reel.recording,
      playing: reel.playing,
      reel: reel.reel,
      from: reel.from,
      fast: reel.fast,
      wobble: reel.wobble,
      shadow: reel.shadow,
      after: reel.after,
      kind: reel.kind,
      keeps: reel.keeps,
      note: reel.note,
      // Read as they are asked for: the speed moves under a hand and the captures count on without the page being rendered again.
      get speed() {
        return reel.speed.get()
      },
      get passSec() {
        return reel.now().passSec
      },
      get lineSec() {
        return reel.now().lineSec
      },
    },
    clean: {
      sound: clean.sound ? { soundId: clean.sound.soundId, name: clean.sound.name, durationSec: clean.sound.durationSec } : null,
      parts: clean.parts,
      join: clean.join,
      fade: clean.fade,
      afterSec: clean.afterSec,
      hearing: clean.hearing,
      note: clean.note,
    },
    sampling: {
      recording: sampling.recording,
      again: sampling.again,
      name: sampling.name,
      keys: sampling.keys,
      last: sampling.last,
      asked: sampling.asked,
      usedBytes: sampling.usedBytes,
      budgetBytes: sampling.budgetBytes,
      skipped: sampling.skipped,
      note: sampling.note,
    },
    pull: {
      sound: pull.sound ? { soundId: pull.sound.soundId, name: pull.sound.name, durationSec: pull.sound.durationSec } : null,
      moments: pull.moments,
      hitsFrom: pull.hitsFrom,
      hearing: pull.hearing,
      name: pull.name,
      usedBytes: pull.usedBytes,
      budgetBytes: pull.budgetBytes,
      note: pull.note,
    },
    instrumentFiles: { note: instrumentFiles.note, waiting: instrumentFiles.canThin },
    walk: { remote: walk.remote, phase: walk.phase, seconds: walk.seconds, sent: walk.sent, autoPlace: walk.autoPlace, allowed: walk.allowed, last: walk.last, note: walk.note?.text ?? null },
    openWindow: {
      listening: openWindow.listening,
      sinceMs: openWindow.sinceMs,
      moments: openWindow.moments,
      standOut: openWindow.standOut,
      hearing: openWindow.hearing,
      note: openWindow.note,
      get heardSec() {
        return openWindow.heardSec()
      },
    },
    takesInUse,
    takesPersistent: takes.persistent,
    latency: input.latency,
    measurement: input.measurement,
    measureError: input.measureError,
    playingSampleId,
    // Read as it is asked for: the play moves on between two draws of the page.
    get auditionAt() {
      const heard = engineRef.current?.heardPosition()
      return heard ? { sec: heard.atSec, lengthSec: heard.durationSec } : null
    },
    previewingId: factory.preview.previewingId ?? factory.preview.renderingId,
    // Read as it is asked for: the rest is the page as last drawn, and an export begins between two
    // draws. A second one asked for in the same tick is told that one is rendering.
    get exporting() {
      return exporting || exportRunning()
    },
    exportNote,
    lastExport: exportSummary,
    library: accountLibrary.state,
    exportPasses,
    exportMeetsAfterPasses: exportComesRound,
    exportFormat: exportChoices.format,
    exportShape: exportChoices.shape,
    exportFadeSec: exportChoices.fadeSec,
    exportFadeIn: exportChoices.fadeIn,
    exportFadeInSec: exportChoices.fadeInSec,
    sounds: soundEntries,
    localFolders: { folders: localFolderViews, way: localFolders.way, kept: localFolders.kept, tags: localTags },
    pieceFolders: {
      folders: pieceFolders.folders.map((folder) => ({
        id: folder.id,
        name: folder.name,
        path: folder.path,
        error: folder.error,
        more: folder.more,
        asks: folder.asks,
        reading: folder.reading,
        files: folder.files.map((file) => ({
          key: file.key,
          name: file.name,
          displayName: file.displayName,
          path: file.path,
          size: file.size,
          modified: file.modified,
        })),
      })),
      way: pieceFolders.way,
      kept: pieceFolders.kept,
    },
    watchedFolder: watchedFolder ? (watchedFolder.status ?? 'asking') : null,
    appUpdate: appUpdate ? (appUpdate.status ?? 'asking') : null,
    appPermissions: appPrivacy ? (appPrivacy.status ?? 'asking') : null,
    sampleInfo,
    sampleFaults,
    brushColours,
    patchError: factory.error ?? factory.preview.error,
    outsideAgent: {
      on: outsideAgent.on,
      status: outsideAgent.status,
      agents: outsideAgent.agents,
      commands: outsideAgent.commands,
      desktop: outsideAgent.desktop,
    },
    agentKey: agentKey.key ? (agentKey.key.status ?? 'looking') : null,
    accountKey: accountKey.key?.status ?? null,
    desktopApp: macApp,
    station: stationAgent.state,
  }
  // The press is not handed over with the rest of the publish hook, so no tool can call it: publishing is the person's.
  const { publish: _press, ...agentPublish } = publish
  const page: AgentHost = {
    server: agentServer !== undefined,
    libraryServer: libraryServer !== null,
    arrangement,
    made,
    proposals,
    loopOffers,
    surface,
    keySurface,
    noteRouter,
    plugins: pluginHost,
    startPlugins: () => startPlugins,
    picks: pickPrefs(),
    push: push.connection,
    nanokontrol: nanokontrol.connection,
    soundcloud,
    publish: agentPublish,
    keptExports,
    station: stationAgent.station,
    accountName,
    // Not the invitation that was made: its address ends in the token that opens it, and is the note's alone to show.
    // Of it the tools have only whom it was made for, which opens nothing: a note that is up is then not replaced unseen.
    invitations: invitations && {
      look: invitations.look,
      make: invitations.make,
      cancel: invitations.cancel,
      note: invitations.note,
      shownFor: invitations.made?.email ?? null,
    },
    engine: () => engineRef.current,
    state: () => stationAgent.read(pageState),
    settle: stationAgent.settle,
    renderContext: () => ({ sampleRate: engineRef.current?.context.sampleRate ?? 48_000 }),
    renderMade: (recipe, source) => {
      const renders = sampleLoading.renders()
      if (!renders) return null
      // What it is made from is named by the audio now loaded, so the render is kept under what it really played.
      const from = source && recipe.source !== null ? { key: sampleLoading.audioKey(recipe.source), audio: source } : null
      // In the piece's tuning as it is now, as the loader renders it, so the two are one render.
      const piece = { tuning: arrangement.snapshot.tuning, root: arrangement.snapshot.key.root }
      return renders.audio(madeJob(recipe, piece, from ?? undefined), 'now')
    },
    renderTrial: (patch, feed) => {
      const renders = sampleLoading.renders()
      if (!renders) return null
      const from = feed ? { key: sampleLoading.audioKey(feed.soundId), audio: feed.audio } : null
      return renders.audio({ kind: 'trial', patch, ...(from ? { feed: from } : {}) }, 'now')
    },
    performance: () => performanceMonitor.read(),
    startAudio: retryAudio,
    setScheme: changeScheme,
    setPlateLook: changePlateLook,
    setPreviewMode: changePreviewMode,
    setPreviewVolume: changePreviewVolume,
    setComputerKeys: changeComputerKeys,
    setPencil: changePencil,
    setPanes,
    setStripView,
    showMixer,
    setAgentPane,
    setInfoView,
    setBrowserShown,
    setBarOpen,
    setRandomizeOpen,
    setFocusBar: changeFocusBar,
    setFocus: async (on) => {
      setFocusMode(on)
      await focus.settled()
    },
    setFullScreen: focus.setFullScreen,
    setDisplaySize: displaySize.setSize,
    setShortcutsOpen,
    setOutsideAgent: outsideAgent.setOn,
    lookForAgentKey: async (automatic) =>
      automatic === undefined ? agentKey.key?.lookAgain() : agentKey.key?.setAutomatic(automatic),
    setAgentModel: async (id) => agentKey.key?.setModel(id),
    showBrowser: (view) => setBrowserView((previous) => ({ ...previous, ...view })),
    selectVisual: visualControl.select,
    selectPedal: visualControl.pickPedal,
    showVisuals: (show) => {
      if (show.section !== undefined) visualControl.setSectionShown(show.section)
      if (show.full !== undefined) visualControl.setFull(show.full)
      if (show.sync !== undefined) visualControl.setSyncShown(show.sync)
      if (show.perform !== undefined) visualControl.setPerform(show.perform)
      if (show.behind !== undefined) visualControl.setBehind(show.behind)
    },
    visualSync: () => visuals.sync.report(),
    showVisualScreen: (shown) => {
      if (shown) return visualControl.openScreen()
      visualControl.closeScreen()
      return true
    },
    saveNow,
    newSession: saved.startNew,
    listSessions: saved.refresh,
    saveSession: (name, copy) => saved.save(name, { copy }),
    openSession: saved.open,
    deleteSession: saved.remove,
    saveSessionFile: (as, account) => saved.saveFile({ as, account }),
    syncSession: () => saved.sync(),
    settleNewerSave: saved.settle,
    sessionShares: saved.shares,
    shareSession: saved.share,
    endShare: saved.endShare,
    leaveSharedSession: saved.leaveShared,
    copySharedSession: saved.copyShared,
    openSessionFile: saved.openFile,
    removePieceFolder: (id) => pieceFolders.remove(id),
    lookAtPieceFolders: async (id) => {
      await pieceFolders.look(id)
      await agent.settle()
    },
    openPieceFile: async (key) => {
      const piece = pieceFolders.findPiece(key)
      if (!piece) throw new Error('That piece is no longer listed. Refresh its folder and try again.')
      const read = await piece.read()
      const opened = await saved.openFileBytes(read)
      setActivePieceKey(piece.key)
      return opened
    },
    setTransport: changeTransport,
    seek: placePlayhead,
    playFromStart,
    setPass,
    holdTape,
    setZoom: changeZoom,
    setGrid: changeGrid,
    setClick: changeClick,
    setFollow: changeFollow,
    setTempo: (next, runMs) => changeTempo(next, 'here', runMs),
    tempoFollowed: generate.followed,
    setLink: changeLink,
    loadSample: passLoaded,
    makingPasses: (strokes) => wayPasses.making(strokes),
    adoptSample: adoptMadeSample,
    removeMadeSound,
    playSample,
    stopSample,
    clearLocalSamples: () => localFolders.removeAll(),
    removeLocalFolder: (id) => localFolders.remove(id),
    lookAtLocalFolders: async (id) => {
      await localFolders.look(id)
      // A folder's files are its sounds one render after the folder is read: the ids are given once it is listed.
      // This waits for the first, and the tool that asked waits for the next, so it counts what was just read.
      await agent.settle()
    },
    lookAtWatchedFolder: async () => watchedFolder?.look(),
    stopWatchingFolder: async () => watchedFolder?.forget(),
    // Restarting with a newer build is not handed over: no tool quits the app under someone who is playing.
    checkForAppUpdate: async () => appUpdate?.check(),
    setAppUpdateAutomatic: async (on) => appUpdate?.setAutomatic(on),
    lookAtAppPermissions: async () => appPrivacy?.look(),
    askAppPermission: async (permission) => appPrivacy?.ask(permission),
    uploadSample,
    deleteLibrarySample,
    pickBrush,
    setBrushRows: (rows) => setBrushRows(clampRows(rows)),
    setVary: changeVary,
    setTool,
    select: (strokeId, add) => {
      // A stroke picked by itself, or added, is another selection: a part is let go of.
      setRangeHeld(null)
      if (add && strokeId !== null) setSelection((previous) => pickLast(previous, strokeId))
      else setSelectedId(strokeId)
    },
    selectPart,
    mergeStrokes,
    selectMarker,
    ensureSound,
    keepProposals,
    dropProposals,
    sketches,
    fillSketch,
    dropSketches: sketchFill.drop,
    hand,
    perform: perform.rig,
    goToScene,
    playCue: async (cueId) => {
      const cue = arrangement.snapshot.perform.cues.find((candidate) => candidate.id === cueId)
      return cue ? playCue(cue) : null
    },
    fireSound,
    dealHand,
    scatterHand: (options = {}) => scatterTheHand(options.throw, options.again === true),
    // A channel is shown as a chain: the mix gives way to it, and a folded bar opens.
    showChannel: showChain,
    changeInstrument: (id) => changeInstrument(id, AGENT_AUTHOR),
    loadMadeInstrument: (id) => loadMadeInstrument(id, AGENT_AUTHOR),
    deleteMadeInstrument,
    previewMadeInstrument,
    instrumentSounds: instrumentEditor.sounds,
    editInstrumentSounds: (id, sound, change, where) => instrumentEditor.editInSeconds(id, sound, change, where, AGENT_AUTHOR),
    hearInstrumentSound: instrumentEditor.hearSound,
    saveInstrumentSounds: (id, to, name) => (to === 'new' ? instrumentEditor.saveAsNew(id, name, AGENT_AUTHOR) : instrumentEditor.saveToInstrument(id)),
    revertInstrumentSounds: (id) => instrumentEditor.revertSounds(id, AGENT_AUTHOR),
    loadPreset: (preset) => factory.loadPreset(preset, AGENT_AUTHOR),
    loadChain: (chain, channel, sound) => factory.loadChain(chain, { channel, sound }, AGENT_AUTHOR),
    previewPreset: factory.previewPreset,
    previewChain: factory.previewChain,
    stopPreview: () => {
      factory.preview.stop()
      // A sound heard from Edit sounds plays through the same voice.
      instrumentEditor.hear(null)
    },
    setControl: changeControl,
    setMapMode: (mode) => (mode === null ? mapping.leave() : mapping.enter(mode)),
    pickMapTarget: mapping.select,
    mapTargets: () => {
      const onPage = findMapSpots(shellRef.current ?? document, engineRef.current)
      const there = new Set(onPage.map((spot) => spot.key))
      return [
        ...onPage.map(({ target, label }) => ({ target, label })),
        ...markerMapTargets().filter((item) => !there.has(controlTargetKey(item.target))),
        // A scene, a cue, Reset and the dials can be given a key or a knob while the deck is put away.
        ...performMapTargets().filter((item) => !there.has(controlTargetKey(item.target))),
        // Freeze can be given a pedal while the Record panel shows another way of recording, or is not showing.
        ...recordMapTargets().filter((item) => !there.has(controlTargetKey(item.target))),
      ]
    },
    mapLabel: mapping.labelFor,
    mapControl: mapping.map,
    unmapControl: mapping.unmap,
    clearMap: mapping.clear,
    setLatch,
    setScaleOn,
    setScale: (next) => arrangement.setKey(next),
    setTuning: (next, key) => arrangement.setTuning(next, key),
    setNoteMaker: (maker, label) => arrangement.setMaker(maker, label),
    keyTuning: () => noteRouter.tuning(),
    soundTuning: (sampleId) => {
      const piece = pieceTuning(tuning, scale.root, chordRootRef.current())
      if (sampleId === undefined) return piece
      const plain = { tuning, root: scale.root }
      const recipe = made.sound(sampleId)
      if (recipe) return madeKeyTuning(recipe, plain) ?? plain
      return factorySample(sampleId) ? (generate.renderedTuning(sampleId) ?? EQUAL_TUNING) : plain
    },
    setChords: chords.commit,
    setChordsPlaying: chords.tools.onPlayingChange,
    pickChord: chords.tools.onPick,
    setChordHold: chords.tools.onHoldChange,
    setChordDrift: chords.tools.onDriftChange,
    enableLiveInput: async () => void (await input.enable()),
    disableLiveInput: input.disable,
    measureLatency: input.measure,
    setInputDevice: input.setDevice,
    setOutputDevice: audioOutput.setDevice,
    setOutputBuffer: audioOutput.storeBuffer,
    setInputMode: input.setMode,
    setSecondInput: (change) => {
      if (change.deviceId !== undefined) secondInput.setDevice(change.deviceId)
      if (change.mode !== undefined) secondInput.setMode(change.mode)
      if (change.gain !== undefined) secondInput.setGain(change.gain)
      if (change.voiceOver !== undefined) secondInput.setVoiceOver(change.voiceOver)
      if (change.on !== undefined) secondInput.setOn(change.on)
    },
    setRecordWet: input.setRecordWet,
    setLayerFade: input.setLayerFadeDb,
    startRecording: recording.start,
    stopRecording: recording.stop,
    keepPlayed: keep.keepAt,
    setKeepSource: keep.setSource,
    setSing: async ({ on, ...change }) => {
      sing.change(change)
      if (on !== undefined) {
        // On opens the input: its chain is brought up, so its level and what Sing hears are in reach.
        if (on) showChain('input')
        await sing.setOn(on)
      }
    },
    keepSung: sing.keepSung,
    learnVowels: sing.learn,
    stopLearningVowels: sing.cancelLearn,
    mapVoice: voiceMap.map,
    setVoiceRange: voiceMap.setRange,
    unmapVoice: voiceMap.unmap,
    clearVoice: voiceMap.clear,
    pickVoiceKnob: pickForVoice,
    addVowelFilter: addFilterForVowel,
    setRecordMode: (mode) => {
      showChain('input')
      showRecordMode(mode)
    },
    setFreeze: async (change) => {
      if (change.latch !== undefined) freeze.setLatch(change.latch)
      if (change.hold !== undefined) {
        if (change.hold) {
          showChain('input')
          showRecordMode('freeze')
        }
        await freeze.hold(change.hold)
      }
    },
    keepFrozen: freeze.keepFrozen,
    openGrains: async (what) => {
      const soundId = what.soundId ?? grainsOpenable?.soundId
      if (soundId === undefined) return false
      showChain('input')
      showRecordMode('grains')
      const name =
        library.get(soundId)?.name ?? sounds.find((sound) => sound.sampleId === soundId)?.name ?? `Sound ${soundId}`
      const at = what.at ?? (what.soundId === undefined || what.soundId === grainsOpenable?.soundId ? grainsOpenable?.at : undefined)
      return grains.open(soundId, name, at)
    },
    playGrains: async (change) => {
      if (change.hold !== undefined) grains.setHold(change.hold)
      for (const name of ['size', 'spray', 'density'] as const) {
        const value = change[name]
        if (value !== undefined) grains.set(name, value)
      }
      if (change.pitch !== undefined) grains.key(change.pitch, tuneKey(change.pitch, noteRouter.tuning()))
      if (change.on === false) grains.stop()
      else if (change.on === true || (change.at !== undefined && grains.sounding)) {
        showChain('input')
        showRecordMode('grains')
        grains.press(change.at ?? grains.now().spot ?? 0.5)
      }
    },
    scrubGrains: async (change) => {
      if (change.on !== undefined) grains.setScrub(change.on)
      if (change.from === undefined || change.to === undefined) return true
      showRecordMode('grains')
      return grains.scrubAcross(change.from, change.to, change.seconds ?? 2)
    },
    keepGrains: grains.keepGrains,
    setAnswer: async (change) => {
      const { on, ...rest } = change
      const set = Object.fromEntries(Object.entries(rest).filter(([, value]) => value !== undefined))
      if (Object.keys(set).length > 0) answer.set(set)
      if (on !== undefined) {
        if (on) {
          showChain('input')
          showRecordMode('answer')
        }
        answer.setOn(on)
      }
    },
    keepAnswer: answer.keepAnswer,
    setPrompt: (change) => {
      showChain('input')
      showRecordMode('play')
      if (change.shape !== undefined) return prompt.pick(change.shape, change.kind)
      if (change.kind !== undefined) prompt.setKind(change.kind)
      if (change.another) prompt.another()
      return true
    },
    grainsAsInstrument: grains.makeInstrument,
    setTape: async (change) => {
      if (change.from !== undefined) reel.setFrom(change.from)
      if (change.fast !== undefined) reel.setFast(change.fast)
      if (change.wobble !== undefined) reel.setWobble(change.wobble)
      if (change.keeps !== undefined) reel.setKeeps(change.keeps)
      if (change.speed !== undefined) reel.setSpeed(change.speed)
      if (change.record === true || change.play === true) {
        showChain('input')
        showRecordMode('tape')
      }
      if (change.record !== undefined) await reel.record(change.record)
      if (change.play !== undefined) await reel.play(change.play)
    },
    setShadow: async (change) => {
      if (change.after !== undefined) reel.setAfter(change.after)
      if (change.kind !== undefined) reel.setKind(change.kind)
      if (change.on !== undefined) {
        if (change.on) {
          showChain('input')
          showRecordMode('tape')
        }
        await reel.setShadow(change.on)
      }
    },
    keepTape: reel.keepTape,
    openPull: async (soundId) => pull.open(soundId, library.get(soundId)?.name ?? `Sound ${soundId}`),
    closePull: pull.close,
    setPull: async (change) => {
      let done = true
      if (change.hitsFrom !== undefined) pull.setHitsFrom(change.hitsFrom)
      if (change.name !== undefined) pull.setName(change.name)
      if (change.keepAllNotes) pull.keepAll(true)
      if (change.keepNone) pull.keepAll(false)
      for (const id of change.keep ?? []) done = pull.keepMoment(id, true) && done
      for (const id of change.letGo ?? []) done = pull.keepMoment(id, false) && done
      if (change.hear !== undefined) done = pull.hear(change.hear) && done
      return done
    },
    makePulled: pull.make,
    walkCatch: async (change) => {
      if (change.autoPlace !== undefined) walk.setAutoPlace(change.autoPlace)
      if (change.on === true) return walk.start('agent')
      if (change.on === false) return walk.stop()
      return { ok: true, kept: null }
    },
    takeCatch: walkInbox.take,
    thinInstrument: instrumentFiles.thin,
    dismissInstrumentNote: instrumentFiles.dismiss,
    exportInstrument: instrumentFiles.exportInstrument,
    sampleInstrument: async (change) => {
      let done = true
      let madeNow: Awaited<ReturnType<typeof sampling.stop>> | null = null
      let asked: number | null = null
      if (change.again !== undefined) sampling.setAgain(change.again)
      if (change.name !== undefined) sampling.setName(change.name)
      if (change.on === true) {
        showChain('input')
        showRecordMode('instrument')
        // An agent listens only to an input the person has already opened: it does not open the microphone.
        done = (await sampling.record(false)) && done
      }
      if (change.dropLast) done = sampling.drop() && done
      if (change.dropKey !== undefined) done = sampling.drop(change.dropKey) && done
      if (change.next) asked = sampling.ringNext()
      if (change.on === false) {
        madeNow = await sampling.stop()
        done = madeNow.made && done
      }
      return { done, made: madeNow, asked }
    },
    setOpenWindow: async (change) => {
      let done = true
      if (change.standOut !== undefined) openWindow.setStandOut(change.standOut)
      // An agent listens only to an input the person has already opened: it does not open the microphone.
      if (change.on === true) done = (await openWindow.setListening(true, false)) && done
      if (change.on === false) await openWindow.setListening(false)
      if (change.drop !== undefined) done = openWindow.drop(change.drop) && done
      if (change.clear) openWindow.clear()
      if (change.hear !== undefined) done = openWindow.hear(change.hear) && done
      return done
    },
    keepMoment: (what) => (what.toGrains ? openWindow.allToGrains() : openWindow.keepMoment(what.id ?? -1)),
    openClean: async (what) => {
      const soundId = what.soundId ?? grainsOpenable?.soundId
      if (soundId === undefined) return false
      const name = library.get(soundId)?.name ?? (soundId === grainsOpenable?.soundId ? grainsOpenable.name : `Sound ${soundId}`)
      return clean.open(soundId, name)
    },
    closeClean: clean.close,
    setClean: async (change) => {
      let done = true
      for (const id of change.cut ?? []) done = clean.setCut(id, true) && done
      for (const id of change.restore ?? []) done = clean.setCut(id, false) && done
      if (change.edges) done = clean.setEdges(change.edges.id, change.edges.fromSec, change.edges.toSec) && done
      if (change.add) done = clean.add(change.add.fromSec, change.add.toSec) !== null && done
      if (change.join !== undefined) clean.setJoin(change.join)
      if (change.fade !== undefined) clean.setFade(change.fade)
      if (change.hear !== undefined) done = clean.hear(change.hear === 'stop' ? null : change.hear) && done
      return done
    },
    keepCleaned,
    deleteTake: (sampleId) => {
      const take = takes.takes.find((item) => item.id === sampleId)
      if (take) deleteTake(take)
    },
    saveTake: async (sampleId) => {
      const take = takes.takes.find((item) => item.id === sampleId)
      return take ? saveTake(take) : false
    },
    setExportSettings: changeExportSettings,
    renderLoop: previewLoop,
    exportAudio: async (settings = {}) => {
      changeExportSettings(settings)
      await exportAudio({
        ...exportSettings,
        ...settings,
        ...(settings.fadeSec === undefined ? {} : { fadeSec: clampFadeSec(settings.fadeSec) }),
        ...(settings.fadeInSec === undefined
          ? {}
          : { fadeInSec: clampFadeInSec(settings.fadeInSec) }),
      })
    },
    saveCover: () => saveCover(soundcloud.coverJpeg),
    pickUploadFile: (format) => {
      if (!exportResult?.files.some((each) => each.format === format)) return false
      setUploadKind(format)
      return true
    },
    ...createTheoryHostHandlers({
      arrangement,
      performRig: perform.rig,
      getPaneOpen: () => theory.paneOpen,
      setPaneOpen: theory.setPaneOpen,
      proposals,
      getAvailableSounds: () =>
        sounds.map((s) => ({
          id: s.sampleId,
          name: s.name,
          url: s.url,
          source: 'local' as const,
        })),
    }),
  }
  agent.pageRef.current = page

  // The stations' offer stands among the top bar's notes. Under a one-row bar those lie over the tool row,
  // and a press meant for a tool is not to answer a question the browser remembers the answer to: there the
  // offer stands on the field's foot, as it does in focus mode.
  const stationOffer = <StationOffer station={stationNotes} overField={layout.focus || layout.menuBar} />
  const offerOnField = layout.menuBar && !layout.focus && stationNotes.role === 'offered'
  // What the piece holds that this build lacks is said for as long as it holds it. Under a one-row bar the
  // notes lie over the tool row, where a line that stays would hide the tools for good: there it stands on
  // the field's foot, with the offer.
  const unknownNoteLine = unknownNote && (
    <p
      className="truncate px-1.5 text-[10px] text-al-muted"
      title={unknownNote.whole}
      role="status"
      data-testid="unknown-note"
      {...infoProps('Not in this build', unknownNote.info)}
    >
      {unknownNote.short}
    </p>
  )
  const noteOnField = layout.menuBar && !layout.focus && unknownNote !== null

  // What the top bar has to say: the audio waiting or failing, a take, Keep, an export, an upload,
  // and a channel that has appeared on Link.
  const topBarNotes = (
    <>
      {layout.statusRows === 0 && agentLine}
      <LinkOfferNote
        showing={linkOffers.showing}
        onUse={(deviceId) => {
          // The channel becomes the input: show it, so its level and monitor are in reach.
          setDeviceChannel('input')
          void input.openDevice(deviceId)
        }}
        onDismiss={linkOffers.dismiss}
      />
      <InvitationNote invitations={invitations} />
      <AppUpdateNote
        showing={appUpdateNote.showing}
        onShow={() => {
          setSettingsAt({ section: 'general' })
          setSettingsOpen(true)
        }}
        onDismiss={appUpdateNote.dismiss}
      />
      {/* Sessions are opened on the main station: a remote has no list to show. */}
      {!stationNotes.session && (
        <SharedNote
          showing={sharedNote.showing}
          waits={sessionError !== null || saved.ended !== null}
          onShow={() => setSessionPanel(hosted ? 'open' : 'account')}
          onDismiss={sharedNote.dismiss}
        />
      )}
      {/* The offer, and the one station note that holds: a line that passes, or the lasting one (`useStationNotes`). */}
      {!offerOnField && stationOffer}
      <StationNoteLine station={stationNotes} />
      {tapNote && (tapNote.of === 'tap' || layout.statusRows === 0) && (
        <p
          className="truncate px-1.5 text-[10px] text-al-muted"
          role="status"
          title={tapNote.says}
          data-testid={`${tapNote.of}-note`}
          {...(tapNote.of === 'loop'
            ? infoProps(
                'Loop selection',
                infoText(
                  'The loop brace was put around what is selected, or back around the whole piece. This line says how much of the piece the loop now comes round on, and goes after a moment. Nothing is taken off the field: what lies outside the brace is not heard while the loop is on.',
                  keyLine('loop.toggle'),
                  `${LOOP_WHOLE_HOW}.`,
                ),
              )
            : tapNote.of === 'part'
            ? infoProps(
                'Part of a stroke',
                infoText(
                  'An edit was made to a selected part: a stroke is cut at the two ends of the part, and the edit is made to what lies between. This line says what was done to how much of which strokes and what of it changes the sound past the cuts, or why nothing was done, and goes after a moment.',
                  'A drag from the open field across strokes selects a part, and so does Shift and a drag along a stroke.',
                ),
              )
            : tapNote.of === 'split'
            ? infoProps(
                'Split',
                infoText(
                  'Split cut strokes in pieces that lie end to end, each with the part of the sound it had. This line says which were cut and what of it changes the sound, or why none was, and goes after a moment.',
                  keyLine('stroke.split'),
                ),
              )
            : tapNote.of === 'merge'
            ? infoProps(
                'Merge',
                infoText(
                  'Merge made one stroke of the selected ones. This line says how many, what the new sound is called and what of them is in its audio, or why nothing was merged, and goes after a moment.',
                  keyLine('stroke.merge'),
                ),
              )
            : tapNote.of === 'chords'
            ? infoProps(
                'Chords',
                'The chords of a stroke were set. This line says which chords it now takes in turn and how many passes each lasts, or why it took none, and goes after a moment.',
              )
            : tapNote.of === 'way'
            ? infoProps(
                'Way',
                'The way a stroke is played was set, or taken off. This line says which way the stroke is now played, with how many different passes, in what order and how long each lasts, or why nothing changed, and goes after a moment.',
              )
            : tapNote.of === 'stay'
            ? infoProps(
                'Stay',
                'Stay in a stroke\'s menu kept the stroke on one of its passes, or let it move again. This line says what the stroke now plays on every pass, or that it moves from pass to pass again, or why nothing changed, and goes after a moment.',
              )
            : tapNote.of === 'again'
            ? infoProps(
                'Again',
                infoText(
                  'Again gave a stroke another variant of its sound. This line says what the stroke plays now, or why nothing was varied, and goes after a moment.',
                  keyLine('stroke.vary'),
                ),
              )
            : infoProps(
                'Undo by tap',
                'On a touch screen two fingers tapped together on the field undo, and three redo. This line says what the tap took back or brought again, and goes after a moment.',
              ))}
        >
          {tapNote.says}
        </p>
      )}
      {audioStatus === 'held' && (
        <p
          className="truncate px-1.5 text-[10px] text-al-muted"
          role="status"
          data-testid="audio-held"
          {...infoProps(
            'Sound is waiting',
            'Browsers do not let a page sound before it is used. A click anywhere, or any key, turns the sound on, and this note goes away.',
          )}
        >
          Click anywhere to turn sound on
        </p>
      )}
      {startError && (
        <p
          className="truncate px-1.5 text-[10px] text-al-danger"
          title={startError}
          role="alert"
          data-testid="audio-error"
          {...infoProps(
            'Audio error',
            layout.menuBar
              ? 'Why the audio engine did not start. Retry, in the Menu, tries again.'
              : 'Why the audio engine did not start. Retry, to the right of this note, tries again.',
          )}
        >
          Audio did not start: {startError}
        </p>
      )}
      {/* Said once: with no recording running the note under the record button has it, and this line does not repeat it. */}
      {recording.error && recording.state !== 'idle' && (
        <p
          className="truncate px-1.5 text-[10px] text-al-danger"
          title={recording.error}
          role="alert"
          data-testid="record-error"
          {...infoProps(
            'Recording error',
            'What went wrong with the recording that is running: a take that could not be laid on the field. Once the recording has ended the note under the record button says it, and shutting that note lets it go.',
          )}
        >
          {recording.error}
        </p>
      )}
      {keep.note && (
        <p
          className={`truncate px-1.5 text-[10px] ${keep.note.error ? 'text-al-danger' : 'text-al-muted'}`}
          title={keep.note.text}
          role="status"
          data-testid="keep-note"
          {...infoProps(
            'Keep',
            infoText(
              keep.note.text,
              keep.note.error
                ? 'Keep could not take what was played. Nothing on the field changed.'
                : 'What Keep last did, or why it kept nothing. The line goes after a moment.',
            ),
          )}
        >
          {keep.note.text}
        </p>
      )}
      {unplayableNote && (
        <p
          className="truncate px-1.5 text-[10px] text-al-danger"
          title={unplayableNote}
          {...infoProps(
            'Arrangement set aside',
            'The arrangement saved in this browser could not be played by this version of the page, so the page started on an empty one. A copy of the saved one is kept in the browser.',
          )}
        >
          {unplayableNote}
        </p>
      )}
      {!noteOnField && unknownNoteLine}
      {outsideAgent.note && (
        // An agent from outside has no window to speak in: what it does is said here.
        <p
          className="truncate px-1.5 text-[10px] text-al-muted"
          title={outsideAgent.note}
          role="status"
          data-testid="outside-agent-note"
          {...infoProps(
            'Outside agent',
            'What an agent outside the app did a moment ago, by its name: it has no window of its own to say it in. The line goes after a few seconds; the step stays in the agent window.',
          )}
        >
          {outsideAgent.note}
        </p>
      )}
      {sessionError && (
        <p
          className="truncate px-1.5 text-[10px] text-al-danger"
          title={sessionError}
          role="alert"
          data-testid="session-error"
          {...infoProps(
            'Account',
            'What went wrong saving or opening the session, or signing out. The app still has the session on the field, and the same press tries again.',
          )}
        >
          {sessionError}
        </p>
      )}
      {!sessionError &&
        (saved.ended ? (
          <ShareEndedNote ended={saved.ended} />
        ) : (
          <SilentSoundsNote sessions={saved} onShow={() => setSessionPanel('silent')} />
        ))}
      {exportNote && !exportOpen && (
        <p
          className={`truncate px-1.5 text-[10px] ${exportNote.kind === 'error' ? 'text-al-danger' : 'text-al-muted'}`}
          title={exportNote.text}
          role="status"
          data-testid="export-note"
          {...infoProps(
            'Export',
            exportNote.kind === 'error'
              ? 'Why the last export stopped. No file was written.'
              : 'The file the last export wrote, and how long it is. If it says the file clips, lower the master and export again.',
          )}
        >
          {exportNote.text}
        </p>
      )}
      {/* Each note is about one side of the Publish page, and goes while the panel shows that side. */}
      <SoundcloudNote soundcloud={soundcloud} panelOpen={publishShown && uploadTo === 'soundcloud'} />
      <PublishNote publish={publish} panelOpen={publishShown && uploadTo === 'place'} />
    </>
  )

  // What Again just did stands in the status bar's line while it passes.
  const againSays = tapNote && tapNote.of !== 'tap' ? tapNote.says : null

  // What is left to chance about a stroke, for the block at the head of a sound's chain
  // (randomize.tsx): Vary, Again, and how often the selected stroke sounds.
  const inHandSample = selected ? { id: selected.sampleId, name: selected.name } : brushSample
  const randomize: RandomizeTools = {
    amounts: vary,
    onChange: changeVary,
    onAgain: () => void varyAgain(),
    sound: inHandSample ? { name: inHandSample.name, varies: factorySample(inHandSample.id) !== undefined } : null,
    stroke: selected ? { name: selected.name, varies: factorySample(selected.sampleId) !== undefined, chance: selected.chance } : null,
    onChance: (chance) => selected && changeClip({ ...selected, chance: clampChance(chance) }),
    way:
      selected && selectedWay
        ? {
            stroke: selected,
            shown: selectedWay.shown,
            seed,
            passes: selectedWay.passes,
            here: selectedWay.here,
            // A stroke that stays plays the pass it stays on; one that moves, the pass its lane is on.
            sounding: wayPassOnPass(selected, stayOf(selected) ?? lanePassOf.get(selected.sampleId) ?? pass),
            onWay: (ask) => void giveWay(selected.id, ask),
          }
        : null,
    open: randomizeOpen,
    onOpenChange: setRandomizeOpen,
  }

  // A cell with two places: with the piece's seed in the row over the field and,
  // on a small screen, in the top bar's menu.
  const seedCell = (
    <SeedControl
      seed={seed}
      onSeedChange={(next) => arrangement.setSeed(next)}
      onNewSeed={() => arrangement.setSeed(anotherSeed(seed))}
    />
  )
  // The right end of the top bar, in this order: the computer
  // keyboard's switch, Key and MIDI map, then the load. On a small screen they wait in the menu.
  const perfCell = (
    <PerformanceMeter
      monitor={performanceMonitor}
      open={performanceOpen}
      onOpenChange={setPerformanceOpen}
      deviceName={deviceName}
      bare={!layout.menuBar}
    />
  )
  const mapCells = (
    // The rule that starts the group is the first cell's own, so the group is four cells wide to the pixel.
    <div className="flex items-stretch" role="group" aria-label="Computer keyboard and mapping">
      <button
        type="button"
        onClick={() => changeComputerKeys(!computerKeys)}
        aria-pressed={computerKeys}
        aria-label="Computer keys"
        title={
          computerKeys
            ? `The computer keyboard plays notes: A to L and the row above, Z and X for the octave (${shortcutLabel('keyboard.toggle')}). Off, those letters are shortcuts.`
            : `The computer keyboard is off: A is the automate tool, S solos the picked sound, W shows the whole loop (${shortcutLabel('keyboard.toggle')}). On, the letters play notes.`
        }
        className={`al-cell al-gap w-5 border-l px-0 pl-1 in-data-menu:w-[30px] in-data-menu:pl-0 ${computerKeys ? 'al-cell--on' : ''}`}
        data-testid="computer-keys-toggle"
        {...infoProps(
          'Computer keys',
          infoText(
            computerKeys
              ? 'On: the letters A to L and the row above them play the instrument, and Z and X move the octave. Turn it off and those letters are shortcuts: A the automate tool, S solo, W the whole loop.'
              : 'Off: the letters are shortcuts (A the automate tool, S solo, W the whole loop) and play no notes. Turn it on to play the instrument from the computer keyboard.',
            keyLine('keyboard.toggle'),
          ),
        )}
      >
        {/* A few keys of a piano. */}
        <svg viewBox="0 0 13 10" className="h-2.5 w-[13px]" aria-hidden="true" fill="none" stroke="currentColor">
          <path d="M0.5 0.5 H12.5 V9.5 H0.5 Z M4.5 5.5 V9.5 M8.5 5.5 V9.5" />
          <path d="M3 1 H6 V5.5 H3 Z M7 1 H10 V5.5 H7 Z" fill="currentColor" stroke="none" />
        </svg>
      </button>
      <div className="flex items-stretch" role="group" aria-label="Mapping" {...{ [MAP_SKIP]: '' }}>
      <button
        type="button"
        onClick={() => mapping.toggle('key')}
        aria-pressed={mapping.mode === 'key'}
        title={`Key Map: give a control or a marker a key of the computer keyboard (${shortcutLabel('view.keyMap')})`}
        className={`al-cell w-[30px] px-0 ${mapping.mode === 'key' ? 'al-cell--on' : ''}`}
        data-testid="key-map-toggle"
        data-mappings={mapping.keyTable.length}
        {...infoProps(
          'Key Map',
          infoText(
            mapping.mode === 'key'
              ? 'Key Map is on: click a boxed control or a marker, then press the key it should have. Press again, or Esc, to leave.'
              : 'Gives keys of the computer keyboard to buttons, markers and knobs: every control that can take one is boxed, a click picks one, and the next key pressed is its key. A mapped key is no longer a shortcut or a note.',
            keyLine('view.keyMap'),
          ),
        )}
      >
        Key
      </button>
      <button
        type="button"
        onClick={() => mapping.toggle('midi')}
        aria-pressed={mapping.mode === 'midi'}
        title={`MIDI Map: give a control or a marker a knob, fader or pad of a controller (${shortcutLabel('view.midiMap')})`}
        className={`al-cell w-[30px] border-r-0 px-0 ${mapping.mode === 'midi' ? 'al-cell--on' : ''}`}
        data-testid="midi-map-toggle"
        data-mappings={mapping.midiTable.length}
        {...infoProps(
          'MIDI Map',
          infoText(
            mapping.mode === 'midi'
              ? 'MIDI Map is on: click a boxed control or a marker, then move a knob or fader or hit a pad on the controller. Press again, or Esc, to leave.'
              : 'Gives the knobs, faders, pads and pedals of a MIDI controller to buttons, markers and knobs: a click picks a boxed control, and the next thing moved on the controller is its. MIDI has to be connected first: Connect MIDI, in the sheet What plays the Keys, which Set up inputs in the Play block of the Keys opens.',
            keyLine('view.midiMap'),
          ),
        )}
      >
        MIDI
      </button>
      </div>
    </div>
  )
  // Undo and redo: in the status bar at the foot, where the top bar's right end
  // took their room; on a small screen, which has no status bar, in the top bar and its menu.
  const historyCells = (
    <HistoryControls
      canUndo={canUndo}
      canRedo={canRedo}
      onUndo={undoStep}
      onRedo={redoStep}
    />
  )
  // The Export panel's Publish page: where the exported file goes, with the cover and the text of the piece.
  const publishPage = (
    <PublishPage
      soundcloud={soundcloud}
      publish={publish}
      destination={uploadTo}
      onDestination={chooseUploadTo}
      sessions={saved}
      kinds={exportResult?.files.map((file) => file.format) ?? NO_KINDS}
      onKind={setUploadKind}
      encodeProgress={exportProgress?.phase === 'encoding' ? exportProgress.fraction : null}
    />
  )
  const infoCell = (
    <button
      type="button"
      onClick={() => setInfoView(!infoView)}
      aria-pressed={infoView}
      className={`al-cell al-gap w-10 border-l border-r-0 ${infoView ? 'al-cell--on' : ''}`}
      data-testid="info-toggle"
      {...infoProps(
        'Info',
        infoText(
          infoView
            ? 'Hides the box in the bottom left corner that says what the control under the pointer does. The bottom bar takes its room.'
            : 'Shows a box in the bottom left corner that says what the control under the pointer does.',
          keyLine('view.info'),
        ),
      )}
    >
      Info
    </button>
  )
  // On a small screen the status bar's Perform cell waits in the menu, as Info does.
  const performCell = (
    <button
      type="button"
      onClick={() => {
        togglePerform()
        setMenuOpen(false)
      }}
      aria-pressed={stripView === 'perform'}
      className={`al-cell gap-1.5 px-2 border-l border-r-0 ${stripView === 'perform' ? 'al-cell--on' : ''}`}
      data-testid="perform-toggle"
      data-performing={perform.performing ? '' : undefined}
      {...infoProps(
        'Perform',
        infoText(
          stripView === 'perform'
            ? 'The bottom bar shows the perform deck: scenes to go to, the sounds that are in, three dials and the cues. Turned off, it shows the chain or the mix again, and what is being performed goes on.'
            : 'Shows the perform deck in the bottom bar: scenes to go to, the sounds that are in, three dials and the cues. What is played there rides on top of the piece and is not written to it.',
          perform.performing &&
            'The dot says something is being performed now: a sound is out, a dial is off its rest, or a scene is in play. Reset, in the deck, gives the piece back as composed.',
          keyLine('view.perform'),
        ),
      )}
    >
      {perform.performing && <span aria-hidden="true" className="al-perform-dot" />}
      Perform
    </button>
  )
  // The piece's time and what sets it, for the settings, the top bar and the status bar alike.
  const timeControls: PieceTimeControls = {
    by: pieceTime.by,
    onByChange: changeTimeBase,
    bpm,
    onTempoChange: (next) => void changeTempo(next, 'here'),
    signature: pieceTime.signature,
    onSignatureChange: changeSignature,
    grid,
    onGridChange: changeGrid,
    click,
    onClickChange: changeClick,
    onTap: tapTempo,
    // Focus mode puts both bars away, and the group is not drawn: no text says it is anywhere but the settings.
    cellsAt: layout.focus ? undefined : layout.statusRows > 0 ? 'foot' : 'menu',
  }
  // The way to the Mac app in plain sight, beside the settings, which have it as a row: in the status
  // bar, where the hint gives it the room, since the top bar would take a row more for it in a window
  // 1366 to 1512 wide; on a small screen in the top bar's menu, after the settings.
  const macAppCell = macApp && (
    <MacAppLink
      url={macApp.url}
      className="al-cell min-w-0 shrink border-l border-r-0 px-2"
      title="Download Ambient Town for the Mac (opens in a new tab)"
      onClick={() => setMenuOpen(false)}
      testId="mac-app-cell"
    />
  )
  const settingsCell = (
    <SettingsMenu
      open={settingsOpen}
      onOpenChange={setSettingsOpen}
      openAt={settingsAt}
      scheme={scheme}
      onSchemeChange={changeScheme}
      plates={{ look: plateLook, drawn: platesDrawn, onChange: changePlateLook }}
      onShortcuts={() => setShortcutsOpen(true)}
      time={timeControls}
      desktopApp={macApp}
      outsideAgent={outsideAgent}
      agentKey={agentKey.key ?? undefined}
      accountKey={accountKey.key ?? undefined}
      accountName={accountName ?? undefined}
      invitations={invitations ?? undefined}
      watchedFolder={watchedFolder ?? undefined}
      appUpdate={appUpdate ?? undefined}
      appPrivacy={appPrivacy ?? undefined}
      canClear={regions.length > 0}
      onClear={clearField}
      account={saved.account?.email ?? null}
      audio={{
        output: {
          supported: audioOutput.supported,
          devices: audioOutput.devices,
          systemLabel: audioOutput.systemLabel,
          deviceId: audioOutput.deviceId,
          deviceLabel: audioOutput.deviceLabel,
          missing: audioOutput.missing,
          activeLabel: audioOutput.activeLabel,
          namesHidden: audioOutput.namesHidden,
          resampledFromHz: audioOutput.resampledFromHz,
          error: audioOutput.error,
          onDeviceChange: (deviceId) => void audioOutput.setDevice(deviceId),
          onShowNames: () => void audioOutput.showNames().then(input.refreshDevices),
        },
        input: {
          devices: input.devices,
          deviceId: input.deviceId,
          onDeviceChange: input.setDevice,
          second: {
            on: secondInput.on,
            deviceId: secondInput.deviceId,
            firstDeviceId: input.capture.deviceId,
            onChange: (choice) => {
              if (choice.on) secondInput.setDevice(choice.deviceId)
              secondInput.setOn(choice.on)
            },
          },
        },
        buffer: audioOutput.buffer,
        runningBuffer: audioOutput.runningBuffer,
        onBufferChange: audioOutput.setBuffer,
        latency: input.latency,
        onRestart: audioOutput.restart,
      }}
      displaySize={
        displaySize.applies
          ? { size: displaySize.size, onChange: displaySize.setSize, restarts: displaySize.restarts }
          : undefined
      }
      onSignOut={() => {
        // A remote leaves control mode first, so its own piece is what stays on this station.
        pageStation.signOut(() => saved.signOut()).catch((error: unknown) => {
          setSessionError(error instanceof Error ? error.message : String(error))
        })
      }}
      link={
        link && linkState.status !== 'unavailable'
          ? {
              on: linkState.status === 'on',
              startStopSync: linkState.startStopSync,
              onStartStopSyncChange: (on) => void changeLink({ startStopSync: on }),
              audio: linkState.audio,
              audioError: linkState.audioError,
              onAudioChange: (on) => void changeLink({ audio: on }),
              canReceive: linkCanReceive,
            }
          : undefined
      }
    />
  )

  // In focus mode a docked agent is put away with the other panes, and is back as it was on leaving;
  // one that floats is a window of the person's own placing, and stays.
  const agentAway = layout.focus && agentPane === 'docked' && !agentSummoned
  // The perform deck stands in the bottom bar's place, and has no rows of its own to be put away with.
  const deckShows = stripView === 'perform' && !layout.focus
  const bottomBarShows = deckShows || layout.deviceRows > 0

  return (
    // With the arbiter the kit's faders, mutes and effect chains write to the
    // arrangement's document too, so they are saved and undone with the strokes.
    <LiveMixProvider engine={live?.engine ?? null} arbiter={live?.arbiter ?? null}>
      {/* How every effect and instrument under it is drawn: Studio, or flat where that is picked or cannot be drawn. */}
      <PlateLookProvider look={plateLook}>
      {/* The presets saved from single effects, for every place that lists an effect's presets. */}
      <SavedEffectPresetsProvider made={made}>
      {/* Set on a remote: every pane and control that is switched off there says so from it. */}
      <SwitchedOffContext value={stationNotes.off}>
      {/* Whether the sign-in panels offer Sign in with Every: the Rails app's page, where the server has it set up. */}
      <EverySignIn value={everySignIn === true}>
      <main
        ref={shellRef}
        className={`workstation-shell lm-dense sg-grid sg-compact antialiased${dragging ? ' sg-guides-rhythm' : ''}`}
        style={{ '--al-row-count': layout.rowCount, '--al-shell-spare': `${footSparePx}px` } as CSSProperties}
        data-lm-theme={scheme}
        data-bottom-bar={bottomBarShows ? '' : undefined}
      >
        <Head title="Ambient Town" />
        {/* A right-click on a knob that is not an effect's: a menu with one note that says where LFOs go. */}
        <OtherKnobMenu />
        <PullWindow
          enabled={started}
          pull={{
            sound: pull.sound,
            moments: pull.moments,
            hitsFrom: pull.hitsFrom,
            armed: pull.armed,
            hearing: pull.hearing,
            name: pull.name,
            making: pull.making,
            usedBytes: pull.usedBytes,
            budgetBytes: pull.budgetBytes,
            note: pull.note,
            onPress: pull.press,
            onKeepAll: (kept) => void pull.keepAll(kept),
            onHitsFromChange: pull.setHitsFrom,
            onNameChange: pull.setName,
            onMake: () => void pull.make(),
            onClose: pull.close,
          }}
        />
        <InstrumentEditorWindow
          enabled={started}
          editor={{
            instrument: instrumentEditor.instrument,
            take: instrumentEditor.take,
            sound: instrumentEditor.sound,
            hearing: instrumentEditor.hearing,
            note: instrumentEditor.note,
            where: instrumentEditor.where,
            own: instrumentEditor.own,
            differs: instrumentEditor.differs,
            onPick: instrumentEditor.pick,
            onEdit: instrumentEditor.edit,
            onSave: instrumentEditor.save,
            onSaveAs: instrumentEditor.saveNew,
            onRevert: instrumentEditor.revert,
            onHear: instrumentEditor.hear,
            onClose: instrumentEditor.close,
          }}
        />
        <CleanWindow
          enabled={started}
          clean={{
            sound: clean.sound,
            parts: clean.parts,
            join: clean.join,
            fade: clean.fade,
            afterSec: clean.afterSec,
            hearing: clean.hearing,
            keeping: clean.keeping,
            note: clean.note,
            onToggle: clean.toggle,
            onEdges: clean.setEdges,
            onAdd: (sec) => void clean.add(sec),
            onJoinChange: clean.setJoin,
            onFadeChange: clean.setFade,
            onHear: (what) => void clean.hear(what),
            onKeep: () => void keepCleaned(),
            onClose: clean.close,
          }}
        />
        {/* After the windows a sound is worked on in: it asks about a sound that was just laid, over whatever is open. */}
        <LoopOfferWindow offer={loopOffer} byTempo={byTempo} bpm={bpm} onAnswer={answerLoop} />
        {visualFull && (
          // Over the whole window: a click anywhere on it, or Escape, brings the page back.
          <div className="fixed inset-0 z-[400] cursor-pointer bg-black" onClick={() => setVisualFull(false)} data-testid="visual-full-picture" data-map-skip="">
            <VisualPicture
              frameAt={visuals.pieceFrameAt}
              label="The picture of the visuals, filling the window"
              fps={60}
              always
              onPaint={paintedFull}
              className="relative h-full w-full"
              info={infoProps('Picture', 'The picture of the visuals, filling the window. A click on it, or Escape, brings the page back. A pedal that lies on it is dragged to where it should lie.')}
            >
              <VisualPedalLayer live={live} pedals={visualControl.laid} picked={visualControl.pickedPedal} moves={pedalMoves} testId="visual-full-pedals" />
              {visualControl.syncShown && <VisualSyncStrip sync={visuals.sync} where="full" over testId="visual-full-sync" />}
            </VisualPicture>
          </div>
        )}
        {/* The window on a second screen is this page's to draw the pedals into: the real effects, with that window's frames. */}
        {visuals.screen.layer &&
          createPortal(
            <VisualPedalLayer live={live} pedals={visualControl.laid} frame={visuals.screen.frame} theme={scheme} testId="visual-screen-pedals" />,
            visuals.screen.layer,
          )}
        {/* And the Sync view: that window paints its own picture, so the strip reads it there, on that window's frames. */}
        {visuals.screen.layer &&
          visualControl.syncShown &&
          createPortal(
            <VisualSyncStrip sync={visuals.sync} where="screen" over frame={visuals.screen.frame} picture={screenPicture} testId="visual-screen-sync" />,
            visuals.screen.layer,
          )}
        <ShortcutOverlay
          open={shortcutsOpen}
          onClose={() => setShortcutsOpen(false)}
          computerKeys={computerKeys}
        />
        <CommandPalette
          open={paletteOpen}
          onClose={() => setPaletteOpen(false)}
          commands={paletteCommands}
          places={palettePlaces()}
          ask={paletteAsk}
        />
        <AgentWindow
          model={agent.window}
          storage={browserStorage()}
          docked={layout.agentCols > 0 || agentAway}
          away={agentAway}
          canDock={agentFits && !layout.focus}
          onDockedChange={(docked) => setAgentPane(docked ? 'docked' : 'floating')}
          style={paneVars({
            col: layout.timelineCol + layout.timelineCols,
            row: layout.contentStart,
            rows: layout.contentRows,
          })}
        >
          <PaneSplitter
            orientation="vertical"
            edge="left"
            label="Resize agent"
            info="Drag left or right to set how wide the agent pane is. The field takes the room that is left."
            testId="pane-splitter-agent"
            onPointerDown={startAgentDrag}
            onPointerMove={moveAgentDrag}
            onPointerUp={endDrag}
          />
        </AgentWindow>
        <header
          // In focus mode it is put away, not taken down: every cell keeps what it holds.
          className={`workstation-region lm-pane al-top sg-col-1 sg-span-edge sg-row-1 sg-rows-1 bg-al-panel text-[11px]${layout.focus ? ' hidden' : ''}`}
          style={paneVars({ row: 1, rows: Math.max(1, layout.headerRows) })}
          data-rows={layout.headerRows}
          data-menu={layout.menuBar ? (menuOpen ? 'open' : 'closed') : undefined}
          data-testid="top-bar"
          {...infoProps(
            'Top bar',
            layout.menuBar
              ? `Playing, recording, undo and redo, in one row on a screen this small. Menu, at its left, opens the rest under it: saving, Link, ${byTempo ? 'the tempo, the time signature and the grid, ' : ''}the key, the seed, export and publish, the computer keyboard, the mapping modes, the info view, the agent${macApp ? ', the settings and the way to the Mac app' : ' and the settings'}. Notes about the audio show under the row.${byTempo ? '' : NO_TEMPO_CELL}`
              : `From the left: the browser switch, the session and its file, then playing and recording, where the playhead is, Link and the key. On the right: the output level, export with publish and the agent, and at the end the computer keyboard, the Key and MIDI mapping modes and the load of the audio engine. Notes about the audio, exports and uploads show in between. In a window too narrow for one row the right half goes onto a second row, so nothing is cut off.${byTempo ? ' The tempo, the time signature and the grid are at the foot of the page, beside undo.' : NO_TEMPO_CELL}`,
          )}
        >
         {/* Under a one-row bar the notes have no cell to stand in: they show below it, over the field's edge. */}
         {layout.menuBar && !layout.focus && <div className="al-toasts">{topBarNotes}</div>}
         {/* The cells wrap where the window is too narrow for one row; the bar takes the rows they need. */}
         <div ref={barRef} id="top-bar-cells" className="al-bar al-topbar">
          {layout.menuBar && <MenuCell open={menuOpen} onOpenChange={setMenuOpen} />}
          <BrowserCell place={layout.browser} narrow={layout.narrow} onShownChange={setBrowserShown} />
          <div
            className={`al-topbar__name flex shrink-0 items-center gap-1.5 border-r border-al-border px-1 ${layout.menuBar ? 'w-5 justify-center' : 'w-[90px]'}`}
            data-lead="first"
            {...infoProps('Audio', audioDot.info)}
          >
            <span
              className={`size-1.5 shrink-0 ${audioStatus === 'live' ? 'bg-al-accent' : 'bg-al-dim'}`}
              data-testid={audioStatus === 'live' ? 'audio-started' : undefined}
              data-audio-status={audioStatus}
              title={audioDot.label}
            />
            <h1
              className={layout.menuBar ? 'sr-only' : 'truncate text-[11px] font-normal text-al-text'}
              {...infoProps(
                'Ambient Town',
                'An instrument in the browser: paint sounds onto a looping field, play keys and chords through instruments and effects, mix, and record a live input.',
              )}
            >
              Ambient Town
            </h1>
          </div>
          <SessionControls
            sessions={saved}
            saveState={saveState}
            panel={sessionPanel}
            onPanelChange={setSessionPanel}
            onSave={saveSession}
            onSaveFile={() => saveSessionFile(true)}
            onOpen={openSession}
            onPickFile={pickSessionFile}
            onOpenFile={openSessionFile}
            fileAsk={fileAsk}
            menu={!hosted}
            serverName={desktopAccount.serverName}
            onSaveToAccount={saveSessionToAccount}
            remote={stationNotes.session}
          />
          {layout.statusRows === 0 && historyCells}
          <Transport
            transport={transport}
            playhead={playhead}
            loopEnabled={loopEnabled}
            onTransportChange={changeTransport}
            onLoopEnabledChange={(enabled) => arrangement.setLoopEnabled(enabled)}
            recording={recording.state}
            recordEnabled={started}
            recordsKeys={sing.plays && singTakes === 'keys'}
            onRecordToggle={recording.toggle}
            recordError={recording.error}
            recordFault={recording.fault}
            onRecordErrorDismiss={recording.clearError}
            onShowInput={showInput}
            keep={{ state: keep.state, source: keep.source, heldSec: keep.heldSec }}
            keepEnabled={started}
            openWindow={
              remoteSounds
                ? undefined
                : {
                    listening: openWindow.listening,
                    sinceMs: openWindow.sinceMs,
                    moments: openWindow.moments,
                    standOut: openWindow.standOut,
                    hearing: openWindow.hearing,
                    busy: openWindow.busy,
                    keeping: keep.state === 'keeping',
                    note: openWindow.note,
                    onListeningChange: (on) => void openWindow.setListening(on),
                    onStandOutChange: openWindow.setStandOut,
                    onHear: (id) => void openWindow.hear(id),
                    onKeep: (id) => void openWindow.keepMoment(id),
                    onDrop: (id) => void openWindow.drop(id),
                    onToGrains: () => void openWindow.allToGrains(),
                    onClear: openWindow.clear,
                  }
            }
            onKeep={() => void keep.keep()}
            onKeepSourceChange={keep.setSource}
            // Follow and the zoom close the row over the field; in a small screen's menu they stay with the transport.
            follow={layout.menuBar ? followState : undefined}
            onFollowToggle={toggleFollow}
            zoom={layout.menuBar ? zoom : undefined}
            onZoomChange={changeZoom}
            pass={pass}
            onPassChange={setPass}
            tape={tape}
            markers={{
              count: markers.length,
              onPrevious: () => stepMarker(-1),
              onNext: () => stepMarker(1),
            }}
            bpm={bpm}
            bars={bars}
            signature={byTempo ? pieceTime.signature : undefined}
            link={linkState}
            onLinkToggle={() => void changeLink({ enabled: linkState.status !== 'on' })}
            linkMenu={linkMenu}
            room={transportWords}
          />
          {/* Where there is no status bar to hold them, the tempo and the grid of a piece read by tempo: in the bar's menu, after the transport (which ends on Link and the zoom) and before the key. Not in focus mode, which puts this bar away: a menu the group had open would be left over the field. */}
          {layout.statusRows === 0 && !layout.focus && byTempo && <TimeCells time={timeControls} />}
          <KeyControl
            scale={scale}
            onScaleChange={(next) => arrangement.setKey(next)}
            tuning={tuning}
            onTuningChange={(next) => arrangement.setTuning(next)}
          />
          {!layout.menuBar && !layout.focus && <div className="al-topbar__notes">{topBarNotes}</div>}
          {audioStatus === 'failed' && (
            <button
              type="button"
              onClick={() => void retryAudio()}
              className="al-cell w-10 border-l border-r-0"
              data-testid="audio-retry"
              title="Try starting the audio engine again"
              {...infoProps(
                'Retry',
                'Tries to start the audio engine again after it failed. The note beside it says what went wrong.',
              )}
            >
              Retry
            </button>
          )}
          {/* The right half stays together: it goes onto the next row as one. */}
          <div className="al-topbar__end">
          {layout.menuBar && seedCell}
          <div className="flex items-center border-l border-al-border">
            <OutputMeter live={started} />
          </div>
          <ExportPanel
            open={exportOpen}
            onOpenChange={showExport}
            enabled={canExport}
            settings={exportSettings}
            onSettingsChange={changeExportSettings}
            progress={exportProgress}
            startedAt={exportStartedAt}
            result={exportResult}
            error={exportNote?.kind === 'error' ? exportNote.text : null}
            onExport={() => void exportAudio()}
            onSave={(file) => saveBlob(file.blob, file.name)}
            sampleRate={started ? (engineRef.current?.context.sampleRate ?? null) : null}
            outputDeviceId={audioOutput.activeId}
            comesRound={exportComesRound}
            page={exportPage}
            onPageChange={setExportPage}
            publish={publishPage}
            // A playable piece is the piece as it stands: the Publish page asks for no export for it.
            publishNeedsExport={publishNeedsExport}
            keeping={<KeepingLines kept={keptExports} />}
            kept={keptExports.state === 'no-server' ? undefined : <KeptPage kept={keptExports} shown={exportOpen && exportPage === 'kept'} outputDeviceId={audioOutput.activeId} />}
            sending={sending}
            writingMp3={writingMp3}
          />
          {layout.menuBar && perfCell}
          {layout.menuBar && mapCells}
          {layout.menuBar && infoCell}
          {layout.menuBar && performCell}
          <button
            type="button"
            onClick={toggleAgent}
            aria-pressed={agent.window.open}
            title="The agent: ask for sounds and changes in words"
            className={`al-cell w-[60px] border-l border-r-0 ${agent.window.open ? 'al-cell--on' : ''}`}
            data-testid="agent-toggle"
            {...infoProps(
              'Agent',
              agent.window.open
                ? 'Hides the agent. Its conversation is kept, and work in hand carries on.'
                : 'Opens the agent: ask in words for sounds and changes, and it makes them with the same controls you use.',
            )}
          >
            Agent
          </button>
          {/* There when more than one station is open or this one does not play: what this station is, and the list. */}
          <StationCell station={stationNotes} walk={walk} />
          {/* The Rails app's own cell: the desktop app signs in under File, since its top bar has no room for one. */}
          {hosted && <SignInCell sessions={saved} panel={sessionPanel} onPanelChange={setSessionPanel} />}
          {/* Where there is no status bar to hold it: a small screen, and focus mode, where its key still opens the panel. */}
          {layout.statusRows === 0 && settingsCell}
          {layout.statusRows === 0 && macAppCell}
          {/* At the right end: the computer keyboard, Key, MIDI, then the load. */}
          {!layout.menuBar && mapCells}
          {!layout.menuBar && perfCell}
          </div>
         </div>
        </header>

        {layout.browser === 'drawer' && !sampleDrag && !visualDrag && (
          // Beside the drawer the field shows through: a press there closes the drawer and paints nothing.
          <button
            type="button"
            aria-label="Close the browser"
            onClick={() => setBrowserShown(false)}
            className="al-scrim sg-col-1 sg-span-edge sg-row-1 sg-rows-1"
            style={paneVars({ col: 1, row: layout.contentStart, rows: layout.contentRows + layout.infoRows })}
            data-testid="browser-scrim"
            {...infoProps('Close the browser', 'The field, under the open browser. A press here closes the browser, and the field is yours to paint on again.')}
          />
        )}
        <SampleBrowser
          // Put away it stays as it is, its list and its search kept, and is back at once.
          className={`relative sg-col-1 sg-span-1 sg-row-1 sg-rows-1 ${
            layout.browser === 'hidden' ? 'hidden' : layout.browser === 'drawer' ? `al-drawer ${sampleDrag || visualDrag ? 'al-drawer--away' : ''}` : ''
          }${layout.browser !== 'hidden' && layout.browserRows < FOLDED_HEAD_ROWS ? ' al-browser--folds' : ''}${
            layout.browser === 'pane' && layout.browserRows < LOW_BROWSER_ROWS ? ' al-browser--low' : ''
          }`}
          style={paneVars({
            col: 1,
            span: layout.browserCols,
            row: layout.contentStart,
            // Beside the field, and on down beside the bar to the info view where that stands under it.
            rows: layout.browser === 'pane' ? layout.browserRows : layout.contentRows,
          })}
          // On a remote the lists are the main station's sounds, and nothing is made, uploaded or deleted from here.
          remote={remoteSounds ? { main: remotePresses.mainName, library: remoteSounds.offer.library } : null}
          samples={remoteSounds?.lists.library ?? samples}
          library={accountLibrary}
          factorySamples={remoteSounds?.lists.factory ?? factoryItems}
          madeSamples={remoteSounds?.lists.made ?? madeSamples}
          generate={remoteSounds ? undefined : generate.controls}
          make={remoteSounds ? undefined : makeRow}
          makeReady={make.unavailable === null}
          madeInUse={madeInUse}
          onDeleteMade={remoteSounds ? undefined : (sample) => removeMadeSound(sample.id)}
          view={browserView}
          onViewChange={setBrowserView}
          previewMode={previewMode}
          onPreviewModeChange={changePreviewMode}
          previewVolume={previewVolume}
          onPreviewVolumeChange={changePreviewVolume}
          takes={remoteSounds?.lists.takes ?? takes.takes}
          takesInUse={takesInUse}
          takesPersistent={takes.persistent}
          onDeleteTake={remoteSounds ? undefined : deleteTake}
          onSaveTake={remoteSounds ? undefined : (take) => void saveTake(take)}
          presets={
            <PresetBrowser
              enabled={started}
              canLoad={instrumentLoadingId === null}
              loadedId={factory.presetId}
              instrumentId={instrumentId}
              loadingId={factory.presetLoadingId}
              preview={factory.preview}
              error={factory.error}
              onLoad={(preset) => void factory.loadPreset(preset)}
              onPreview={factory.previewPreset}
              made={madeLibrary.presets}
              onDelete={(preset) => made.removePatch(preset.id)}
              reveal={madeInWords?.kind === 'instrument' ? String(madeInWords.id) : null}
              instruments={madeLibrary.instruments}
              playingInstrumentId={madeInstrument.named?.id ?? null}
              onLoadInstrument={(id) => void loadMadeInstrument(id)}
              onPreviewInstrument={(id) => void previewMadeInstrument(id)}
              onDeleteInstrument={remoteSounds ? undefined : (id) => void deleteMadeInstrument(id)}
              instrumentActions={(instrument) => (
                <InstrumentActions
                  key={instrument.id}
                  instrument={instrument}
                  enabled={started}
                  onEdit={remoteSounds ? undefined : (id) => void openInstrumentEditor(id)}
                  onRename={(id, name) => void made.renameInstrument(id, name)}
                  onExport={remoteSounds ? undefined : (id, format) => void exportMadeInstrument(id, format)}
                />
              )}
              note={
                <InstrumentNote
                  note={instrumentNotice ?? instrumentFiles.note}
                  onThin={instrumentNotice === null && instrumentFiles.canThin ? () => void instrumentFiles.thin() : null}
                  onDismiss={() => {
                    // The line about a delete or an edit goes first; a file waiting on Load less under it stays until it is put away too.
                    if (instrumentNotice !== null) setInstrumentNotice(null)
                    else instrumentFiles.dismiss()
                  }}
                />
              }
              make={
                stationNotes.off ? (
                  <SwitchedOffLine what="chain" />
                ) : (
                  <>
                    {makeRow}
                    {!remoteSounds && <InstrumentFileRow enabled={started} onImport={(files) => void importInstrumentFiles(files)} />}
                  </>
                )
              }
              previewMode={previewMode}
              onPreviewModeChange={changePreviewMode}
            />
          }
          chains={
            <ChainBrowser
              enabled={started}
              channel={deviceChannel}
              onChannelChange={setDeviceChannel}
              sound={activeSound}
              loadedOn={factory.chainsOn}
              loadingId={factory.chainLoadingId}
              preview={factory.preview}
              error={factory.error}
              onLoad={(chain) => void factory.loadChain(chain)}
              onPreview={factory.previewChain}
              made={madeLibrary.chains}
              onDelete={(chain) => made.removePatch(chain.id)}
              reveal={madeInWords?.kind === 'effect' ? String(madeInWords.id) : null}
              make={stationNotes.off ? <SwitchedOffLine what="chain" /> : makeRow}
              previewMode={previewMode}
              onPreviewModeChange={changePreviewMode}
            />
          }
          effects={
            <EffectBrowser
              enabled={started}
              registry={started ? (engineRef.current?.engine.devices ?? null) : null}
              channel={deviceChannel}
              onChannelChange={setDeviceChannel}
              sound={activeSound}
              onChannel={factory.effectsOn[deviceChannel]}
              preview={factory.preview}
              error={factory.error}
              onAdd={(effect) => void addBrowserEffect(effect)}
              // A chain that is folded away or under the mix cannot be dropped on: it comes up as the row is carried off.
              // A frame later, so the drag has begun before the page is laid out anew.
              onCarry={() => {
                if (!layout.focus && (!barOpen || stripView !== 'chain')) {
                  requestAnimationFrame(() => showChain(deviceChannel))
                }
              }}
              onPreview={factory.previewChain}
              previewMode={previewMode}
              onPreviewModeChange={changePreviewMode}
            />
          }
          visuals={
            <VisualBrowser
              control={visualControl}
              looks={visualLooks}
              picture={
                <VisualPicture
                  frameAt={visuals.frameAt}
                  label="The picture of the visuals"
                  still={visualFull}
                  onPaint={paintedTab}
                  leastWidth={behindHere ? BEHIND_WIDTH : 0}
                  className="relative h-full w-full"
                  testId="visual-picture"
                  info={infoProps(
                    'Picture',
                    infoText(
                      'The picture the visuals of this piece make, as it follows the music: the strokes at the playhead, what the master sounds like, the dials of the perform deck, the keys and the live input.',
                      'While a style is picked under Styles it shows that style alone. Full fills the window with it. A pedal that lies on it is dragged to where it should lie.',
                    ),
                  )}
                >
                  <VisualPedalLayer live={live} pedals={visualControl.laid} picked={visualControl.pickedPedal} moves={pedalMoves} />
                </VisualPicture>
              }
              sync={<VisualSyncStrip sync={visuals.sync} where="tab" />}
              strokeName={(strokeId) => regions.find((region) => region.id === strokeId)?.name ?? null}
              selectedStrokeId={selected?.id ?? null}
              beatsPerBar={BEATS_PER_BAR}
              onDragChange={setVisualDrag}
            />
          }
          localSamples={remoteSounds?.lists.local ?? localSamples}
          pieces={
            <PieceBrowser
              sessions={saved}
              pieceFolders={pieceFolders}
              activePieceKey={activePieceKey}
              onOpenPiece={openBrowsedPiece}
              onOpenRecent={(path) => openSessionFile(path)}
              onOpenSaved={(id) => {
                setSessionPanel(null)
                setSessionError(null)
                setActivePieceKey(null)
                saved.open(id).catch(sessionFailed)
              }}
              onOpenFileDialog={() => pickSessionFile()}
              remote={remoteSounds ? { main: remotePresses.mainName } : null}
            />
          }
          // On a remote the Local list is the main station's, and the folders of this one are not what fills it.
          localFolders={remoteSounds ? undefined : localFoldersPane}
          // A remote has no audio of its own to start: what is played from the list is heard on the main station.
          enabled={started || remoteSounds !== null}
          playingSampleId={playingSampleId}
          readingSampleId={readingSampleId}
          playingFrom={playingFrom}
          onPlay={(sample) => void playSample(sample)}
          onPlayFrom={(sample, fromSec) => void playSample(sample, fromSec)}
          previewPosition={previewPosition}
          onStop={stopSample}
          brushSampleId={brushSample?.id ?? null}
          onPickBrush={pickBrush}
          onOpenChain={(sample) => {
            if (brushSample?.id !== sample.id) pickBrush(sample)
            showSettings()
          }}
          onRowMenu={openSampleMenu}
          onLayAcross={layAcross}
          layNote={laidNote?.says ?? null}
          onGrab={grabSample}
          onDragChange={changeSampleDrag}
          brushColours={brushColours}
          inPiece={samplesInPiece}
          sampleInfo={shownInfo}
          sampleFaults={sampleFaults}
          agentHost={agent.host}
        >
          <PaneSplitter
            orientation="vertical"
            label="Resize browser"
            info={
              layout.browser === 'drawer'
                ? 'Drag left or right to set how wide the browser is. It lies over the field here, and a strip of the field always shows beside it.'
                : 'Drag left or right to set how wide the browser is. The field takes the room that is left.'
            }
            testId="pane-splitter-browser"
            onPointerDown={startBrowserDrag}
            onPointerMove={moveBrowserDrag}
            onPointerUp={endDrag}
          />
        </SampleBrowser>
        {mapping.mode !== null && (
          <>
            {/*
              In the browser's place, over it: the browser keeps its list and its search underneath. Over a browser that
              is a drawer the panel is a drawer too: the two stand at one height, and the later one lies on top.
            */}
            {layout.browser !== 'hidden' && (
              <MapPanel
                model={mapping}
                kind={mapping.mode}
                className={`relative sg-col-1 sg-span-1 sg-row-1 sg-rows-1 ${layout.browser === 'drawer' ? 'al-drawer' : 'z-20'}`}
                style={paneVars({
                  col: 1,
                  span: layout.browserCols,
                  row: layout.contentStart,
                  // As tall as the browser it lies over, which beside the bar is taller than the field.
                  rows: layout.browser === 'pane' ? layout.browserRows : layout.contentRows,
                })}
              />
            )}
            {/* The boxes over the controls are the page's own: they stay whether the browser is there or not. */}
            <MapOverlay
              kind={mapping.mode}
              table={mapping.table(mapping.mode)}
              selectedKey={mapping.selected?.key ?? null}
              waiting={mapping.waiting}
              live={live}
              onSelect={mapping.select}
            />
          </>
        )}
        {mapping.mode === null && voiceMap.picking !== null && (
          <>
            {/* The voice is being given a knob: every knob and fader it could move is boxed, and the next one clicked is its. */}
            <MapOverlay
              kind="voice"
              only={voiceCanMove}
              table={voiceMap.table}
              selectedKey={null}
              waiting={false}
              live={live}
              onSelect={voiceMap.choose}
            />
            <p className="al-map-says" role="status" data-testid="voice-pick-says" {...{ [MAP_SKIP]: '' }}>
              <span>
                Click a knob or a fader for {voiceMap.picking === 'vowel' ? 'your vowel' : 'how loud you sing'} to move.
              </span>
              <button
                type="button"
                onClick={() => pickForVoice(null)}
                data-testid="voice-pick-leave"
                {...infoProps(
                  'Leave',
                  'Stops picking a knob for your voice: the boxes go and every knob works under the pointer again. Esc does the same.',
                )}
              >
                Leave <kbd>Esc</kbd>
              </button>
            </p>
          </>
        )}
        <ZoomedTimeline
          // In focus mode the mark on its corner is placed against the pane.
          className={`sg-col-1 ${layout.agentCols > 0 ? 'sg-span-1' : 'sg-span-edge'} sg-row-1 sg-rows-1${layout.focus ? ' relative' : ''}`}
          style={paneVars({
            col: layout.timelineCol,
            // Up to the agent pane while it is docked; to the shell's edge otherwise.
            ...(layout.agentCols > 0 ? { span: layout.timelineCols } : {}),
            row: layout.contentStart,
            rows: layout.contentRows,
          })}
          regions={regions}
          sittingOut={sittingOut}
          chordTags={chordTags}
          strokePasses={strokePasses}
          onStrokeMenu={openStrokeMenu}
          onStrokeMenuTakeBack={takeBackStrokeMenu}
          clipFades={clipFades}
          sampleInfo={shownInfo}
          brushColours={brushColours}
          tool={tool}
          pencil={pencil}
          brush={brush}
          selectedId={selectedId}
          alsoSelected={alsoSelected}
          onSelectToggle={toggleOnField}
          range={range}
          onRangeSelect={selectPartOnField}
          onRangeReach={reachPart}
          onRangeCarry={carrySelected}
          depth={depth}
          playhead={playhead}
          startSec={startSec}
          lanePlayheads={laneHeads}
          bars={bars}
          time={pieceTime}
          grid={grid}
          loopEnabled={loopEnabled}
          brace={brace}
          onLoopWhole={loopWholePiece}
          onBarsChange={changeBars}
          onSeek={placePlayhead}
          zoom={zoom}
          onZoomChange={changeZoom}
          follow={followState === 'on'}
          playing={transport === 'playing'}
          onFollowHold={holdFollow}
          onFollowResume={resumeFollow}
          onDropSample={handleDropSample}
          dragged={sampleDrag}
          onDragEnd={() => setSampleDrag(null)}
          onClipAdd={addClip}
          onClipChange={changeClip}
          onClipRemove={removeClip}
          onClipCopy={copyClip}
          // The stroke is selected by then, so the Strokes channel is its sound's.
          onOpenChain={showSettings}
          onPaintTakeBack={takeBackPaint}
          onFingerTap={fingerTap}
          onErase={eraseClip}
          onGestureStart={beginGesture}
          onGestureEnd={endFieldGesture}
          onSelect={selectOnField}
          onHoverChange={strokeHover.set}
          onPaintStart={startPaintAudition}
          onPaintEnd={endPaint}
          onLaidWhole={askLoopOffer}
          recording={recording.strokes}
          played={keep.ghosts}
          marks={fieldMarks}
          onKeepPlayed={keepGhost}
          proposals={proposed}
          onProposalKeep={(id) => keepProposals([id])}
          onProposalDrop={(id) => dropProposals([id])}
          onProposalPress={hearProposal}
          onProposalHover={proposalHover.set}
          focus={layout.focus}
          // With the mixer up under it in focus mode, the bar is the shell's last pane, not the field.
          fillsFoot={layout.focus && layout.deviceRows === 0}
          emptyLine={
            layout.focus
              ? brush
                ? 'Draw anywhere. Each stroke is a sound of the hand'
                : 'The hand is empty: Leave, and pick a sample as your brush'
              : undefined
          }
          onPerformPress={
            layout.focus && focusBar === 'perform'
              ? (clip) => perform.rig.toggle(soundTrack(clip.sampleId))
              : undefined
          }
          footer={
            layout.focus &&
            (focusBar === 'perform' ? (
              <PerformStrip
                rig={perform.rig}
                sounds={perform.sounds}
                hand={handSlots.map((slot) => slot.sound)}
                playing={transport === 'playing'}
                holding={freeze.held}
                onPlay={() => handleShortcut('transport.spaceStop')}
                onGo={(scene) => void goToScene(scene)}
                onFire={(sound) => void fireSound(sound.id)}
                onCapture={perform.capture}
                onLeave={() => {
                  // The whole app comes back on what was being played.
                  setStripView('perform')
                  setFocusMode(false)
                }}
                notes={topBarNotes}
                tab={<FocusBarTab bar={focusBar} onChange={changeFocusBar} />}
                compact={layout.narrow}
              />
            ) : (
              <FocusStrip
                slots={handSlots}
                pick={handState.pick}
                next={brushSlot(handState)}
                onPick={pickHand}
                onHold={holdHand}
                onCarry={carryHand}
                onCarryEnd={() => setSampleDrag((drag) => (drag?.byPointer ? null : drag))}
                soundingId={playingSampleId}
                readingId={readingSampleId}
                playing={transport === 'playing'}
                onPlay={() => handleShortcut('transport.spaceStop')}
                onDeal={dealHand}
                onScatter={() => void scatterTheHand()}
                onNew={() => void newHandSound()}
                making={makingHandSound}
                onSay={sayOfHand}
                tool={tool}
                onToolChange={setTool}
                canUndo={canUndo}
                canRedo={canRedo}
                onUndo={() => handleShortcut('history.undo')}
                onRedo={() => handleShortcut('history.redo')}
                onLeave={() => setFocusMode(false)}
                say={handSay}
                notes={topBarNotes}
                tab={<FocusBarTab bar={focusBar} onChange={changeFocusBar} />}
                compact={layout.narrow}
              />
            ))
          }
          sketches={sketchFill.open}
          onSketchDraw={(drawn) => void sketches.add(drawn)}
          onSketchAsk={askSketch}
          sketchBlank={layout.focus ? stationNotes.sketchBlank(HAND_ANSWERS) : null}
          onSketchDrop={(id) => sketchFill.drop([id])}
          onSketchStop={stopSketch}
          sketchHeld={sketchFill.held}
          emptyNote={
            <StartNote
              start={start}
              pressable={brush === null}
              onAnother={() => arrangement.anotherStart({ plugins: startPlugins })}
              onPlain={() => arrangement.plainStart()}
            />
          }
          visuals={timelineVisuals}
          markers={{
            list: markers,
            selectedId: selectedMarker?.id ?? null,
            renamingId: renamingMarkerId,
            atPlayhead: markerAtPlayhead,
            onToggleAtPlayhead: toggleMarkerAtPlayhead,
            onAdd: (sec) => void setMarkerAt(sec),
            onJump: jumpToMarker,
            onPlay: (marker) => {
              placePlayhead(marker.sec)
              if (transportRef.current !== 'playing') changeTransport('playing')
            },
            onSelect: selectMarker,
            onMove: (markerId, sec) =>
              arrangement.setMarkers(moveMarker(arrangement.snapshot.markers, markerId, sec), 'Move marker'),
            onMoveStart: beginGesture,
            onMoveEnd: endGesture,
            onRename: (markerId, name) => {
              setRenamingMarkerId(null)
              if (name !== null) {
                arrangement.setMarkers(
                  renameMarker(arrangement.snapshot.markers, markerId, name),
                  'Name marker',
                )
              }
            },
            sectionContext: {
              agentHost: agent.host,
              agentWindow: agent.window,
              outsideAgent: { status: outsideAgent.status, agents: outsideAgent.agents },
            },
          }}
          toolbar={
            // In focus mode the field has no tool row: the bar under it holds the tools it needs. What stands
            // here then is the mark on the field's corner, which opens the station list while the top bar is away.
            layout.focus ? <StationMark station={stationNotes} walk={walk} /> : (
            <>
            {(offerOnField || noteOnField) && (
              <div className="al-field-offer">
                {offerOnField && stationOffer}
                {noteOnField && unknownNoteLine}
              </div>
            )}
            <PaintToolbar
              tool={tool}
              onToolChange={setTool}
              pencil={{ seen: penSeen, on: pencil, onChange: changePencil }}
              brushName={brushSample?.name ?? null}
              brushColour={brushSample ? (brushColours.get(brushSample.id) ?? null) : null}
              brushKind={
                brushSample ? (shownInfo.get(brushSample.id)?.analysis?.kind ?? null) : null
              }
              brushSampleId={brushSample?.id ?? null}
              brushRows={brushRows}
              onBrushRowsChange={changeBrushRows}
              selected={selected}
              selectedCount={chosen.length}
              onMuteSelected={muteSelected}
              onReverseSelected={reverseSelected}
              onDuplicateSelected={duplicateSelected}
              onCleanSelected={remoteSounds ? undefined : () => selected && void clean.open(selected.sampleId, selected.name)}
              onDeleteSelected={deleteSelected}
              onClearAutomation={() => selected && changeClip({ ...selected, automation: [] })}
              onFadeInSelected={(sec) => selected && changeClip(setFadeIn(selected, sec))}
              onFadeOutSelected={(sec) => selected && changeClip(setFadeOut(selected, sec))}
              onLevelSelected={(db) => selected && changeClip(setClipGain(selected, db))}
              typing={typing}
              onChanceSelected={(chance) =>
                selected && changeClip({ ...selected, chance: clampChance(chance) })
              }
              onAutomateSelected={() => setTool('automate')}
              depth={depth}
              onDepthChange={(amount) => arrangement.setDepth(amount)}
              onChordsSelected={(cell) => openSelectedStrokeMenu(cell)}
              selectedChords={selected?.chords ? `${chordsLine(selected, keyShift)}${stayOf(selected) === undefined ? '' : `; it ${stayLine(selected, keyShift)}`}` : null}
              vary={{
                amounts: vary,
                onChange: changeVary,
                onAgain: () => void varyAgain(),
                selectedVaries: selected !== null && factorySample(selected.sampleId) !== undefined,
              }}
              age={age}
              onAgeChange={(rows) => arrangement.setAge(rows)}
              realign={{
                value: realign,
                onChange: (next) => arrangement.setRealign(next),
                loopEnabled,
                braced: brace !== null,
                playhead,
                meetsEverySec,
                lanes: ownLanes,
              }}
              length={{ bars, bpm, byTempo, onChange: changeBars, onDuplicate: duplicateLoop }}
              vibe={vibe}
              onVibeChange={(change) => arrangement.setVibe(change)}
              proposed={proposed.length}
              proposedPastEnd={proposalsPastEnd(proposed, LOOP_LENGTH_SEC)}
              onKeepProposed={() => keepProposals(proposed.map((proposal) => proposal.id))}
              onDropProposed={() => dropProposals(proposed.map((proposal) => proposal.id))}
              compact={layout.menuBar}
              seed={layout.menuBar ? undefined : seedCell}
              view={
                layout.menuBar ? (
                  <FocusCell on={focus.on} onChange={setFocusMode} className="border-l border-r-0" />
                ) : (
                  // What of the piece is in view is one group: where the row wraps it goes onto the next as one.
                  <div className="flex shrink-0 items-stretch">
                    {/* The row is full at 1280 px: the way into focus mode is in the status bar, and here only where there is none. */}
                    {layout.statusRows === 0 && <FocusCell on={focus.on} onChange={setFocusMode} className="al-gap" />}
                    <FollowCell follow={followState} onToggle={toggleFollow} className={layout.statusRows === 0 ? '' : 'al-gap'} />
                    <ZoomCells zoom={zoom} onZoomChange={changeZoom} bars={bars} lead={false} />
                  </div>
                )
              }
            />
            </>
            )
          }
        />
        {layout.infoRows > 0 && (
          // In a narrow shell the corner has no room: the info view is a strip above the bottom bar.
          <InfoPane
            root={shellRef}
            onHide={() => setInfoView(false)}
            className="sg-col-1 sg-span-edge sg-row-1 sg-rows-1"
            style={paneVars({ col: 1, row: layout.deviceStart - layout.infoRows, rows: layout.infoRows })}
          />
        )}
        {layout.infoCols > 0 && (
          <InfoPane
            root={shellRef}
            onHide={() => setInfoView(false)}
            className="sg-col-1 sg-span-1 sg-row-1 sg-rows-1"
            style={paneVars({
              col: 1,
              span: layout.infoCols,
              row: layout.deviceStart + layout.deviceRows - layout.infoCornerRows,
              rows: layout.infoCornerRows,
            })}
            fillsFoot={layout.statusRows === 0}
          >
            {/* Its top edge is the bar's only while it is as tall as the bar: under a browser that comes down to meet it, the bar's own edge resizes. */}
            {layout.infoCornerRows === layout.deviceRows && (
              <PaneSplitter
                orientation="horizontal"
                label="Resize devices"
                info="Drag up or down to set how tall the info view and the bottom bar beside it are. The field takes the room that is left."
                testId="pane-splitter-info"
                onPointerDown={startDeviceDrag}
                onPointerMove={moveDeviceDrag}
                onPointerUp={endDrag}
              />
            )}
          </InfoPane>
        )}
        {deckShows && (
          <PerformDeck
            className="relative sg-col-1 sg-span-edge sg-row-1 sg-rows-1"
            style={paneVars({ col: layout.infoCols + 1, row: layout.deviceStart, rows: layout.deviceRows })}
            fillsFoot={layout.statusRows === 0}
            open={barOpen}
            onOpenChange={setBarOpen}
            // By the bar's own width, not the shell's: the info view beside it takes from it.
            narrow={barIsNarrow(layout)}
            // A bar taller than ten rows has larger pads, and more of them (`perform-size.ts`).
            rows={layout.deviceRows}
            cols={layout.colCount - layout.infoCols}
            rig={perform.rig}
            sounds={perform.sounds}
            onSetChange={perform.change}
            onCapture={perform.capture}
            onGo={(scene) => void goToScene(scene)}
            onCue={(cue) => void playCue(cue)}
            cueLook={cueLook}
            brush={brushSample ? { id: brushSample.id, name: brushSample.name } : null}
            playing={transport === 'playing'}
            holding={freeze.held}
            onLeave={() => setStripView('mix')}
          >
            <PaneSplitter
              orientation="horizontal"
              label="Resize the perform deck"
              info="Drag up or down to set how tall the perform deck is. The deck keeps a height of its own, the chain and the mix share theirs, and the field takes the room that is left."
              testId="pane-splitter-perform"
              onPointerDown={startDeviceDrag}
              onPointerMove={moveDeviceDrag}
              onPointerUp={endDrag}
            />
          </PerformDeck>
        )}
        <DeviceStrip
          // Put away in focus mode (until M brings the mixer up) and under the perform deck, and still there: what plays through it goes on playing.
          className={`relative sg-col-1 sg-span-edge sg-row-1 sg-rows-1${
            layout.deviceRows === 0 || deckShows ? ' hidden' : ''
          }`}
          style={paneVars({
            // After the info view while it shows; from the shell's left edge otherwise.
            col: layout.infoCols + 1,
            row: layout.deviceStart,
            rows: layout.deviceRows,
          })}
          rows={layout.deviceRows}
          fillsFoot={layout.statusRows === 0}
          open={barOpen}
          // In focus mode there is no folded row to leave: the bar goes away whole.
          onOpenChange={layout.focus ? (open) => setFocusMixer(open) : setBarOpen}
          foldsAway={layout.focus}
          mixShown={mixerShown}
          narrow={layout.narrow}
          enabled={started}
          // On a remote the keys, a MIDI keyboard and the chords play the main station's instrument.
          playable={started || remotePresses.remote !== null}
          live={live}
          onSoundNeeded={needSound}
          randomize={randomize}
          instrumentId={instrumentId}
          instrumentLoadingId={instrumentLoadingId}
          instrumentError={instrumentError}
          madeInstrument={madeInstrument.named ? { line: madeInstrumentLine(madeInstrument) ?? '', missing: madeInstrument.missing !== null } : null}
          onInstrumentChange={(id, params) => void changeInstrument(id, undefined, params)}
          presetPreview={{
            playingId: factory.preview.previewingId,
            renderingId: factory.preview.renderingId,
            play: factory.previewPreset,
            stop: factory.preview.stop,
          }}
          effectPreview={{
            playingId: factory.preview.previewingId,
            renderingId: factory.preview.renderingId,
            play: factory.previewChain,
            stop: factory.preview.stop,
          }}
          plugins={
            pluginHost && pluginState
              ? {
                  state: pluginState,
                  onScan: (fresh) => void pluginHost.scan(fresh),
                  onRetry: (file) => void pluginHost.retry([file]),
                  onStop: () => void pluginHost.stop(),
                  onBufferChange: (buffer) => pluginHost.setBuffer(buffer),
                }
              : null
          }
          sound={activeSound}
          channel={deviceChannel}
          onChannelChange={setDeviceChannel}
          chainAsked={chainAsked}
          view={barView}
          onViewChange={setStripView}
          mix={{
            channels: mixChannels,
            activeSampleId: activeSound?.sampleId ?? null,
            onSelect: (sampleId) => {
              const sample = library.get(sampleId)
              if (sample) {
                pickBrush(sample)
                return
              }
              // A strip can stand for a sound no list holds any more (deleted, and a stroke of it brought back
              // by an undo; a file whose folder is not open). One of its strokes shows it then, as the agent's
              // show_channel does: the chain that opens is this sound's, not the one of whatever is in the brush.
              // A channel whose own sound has no stroke left is shown by a stroke of a sound merged into it.
              const stroke =
                arrangement.strokes.find((entry) => entry.sampleId === sampleId) ??
                arrangement.strokes.find(
                  (entry) => sounds.find((sound) => sound.sampleId === entry.sampleId)?.channel === sampleId,
                )
              if (stroke) setSelectedId(stroke.id)
            },
            merging: {
              ask: mergeAsk,
              onRequest: requestMerge,
              onKeep: mergeChannels,
              onCancel: () => setMergeAsk(null),
              onSplit: splitChannel,
            },
            keys: {
              level: controls['synth.level'],
              pan: controls['synth.pan'],
              onLevelChange: (value) => changeControl('synth.level', value),
              onPanChange: (value) => changeControl('synth.pan', value),
            },
            maxLevel: STRIP_LEVEL_MAX,
          }}
          // In focus mode there is no browser to show.
          samples={
            layout.focus
              ? undefined
              : {
                  beside: layout.browser === 'pane',
                  onShow: () => {
                    setBrowserShown(true)
                    setBrowserView((previous) => ({ ...previous, mode: 'samples' }))
                  },
                }
          }
          settings={settings}
          onChange={changeSetting}
          onNoteOn={noteOn}
          onMidiNoteOn={midiNoteOn}
          onNoteOff={noteOff}
          onMidiNoteOff={midiNoteOff}
          onMidiSustain={midiSustain}
          onMidiKeep={midiKeep}
          storage={browserStorage()}
          play={{
            latch,
            onLatchChange: setLatch,
            scaleOn,
            onScaleOnChange: setScaleOn,
            unlocked: isKitInstrument(instrumentId),
            scale,
            onScaleChange: (next) => arrangement.setKey(next),
            tuning,
            onTuningChange: (next) => arrangement.setTuning(next),
            latched,
            computerKeys,
            shown: promptShown ? prompt.keys : undefined,
            // The microphone is the main station's: a remote has none to sing into.
            voice:
              audioStatus === 'remote'
                ? undefined
                : {
                    on: sing.plays,
                    busy: sing.busy,
                    disabled: !started,
                    takes: singTakes,
                    onChange: (on) =>
                      void sing.play(on).then((plays) => {
                        // It did not come on: Sing says why beside its own switch, which is brought up.
                        if (on && !plays) showSing()
                      }),
                    onSetUp: showSing,
                  },
          }}
          chords={chords.tools}
          notes={{
            maker: noteMaker,
            scale,
            kit: isKitInstrument(instrumentId),
            onChange: (next, label, drag) => arrangement.setMaker(next, label, drag),
          }}
          surface={surface}
          midiMap={{ count: mapping.midiTable.length, on: mapping.mode === 'midi', onToggle: () => mapping.toggle('midi') }}
          push={push}
          nanokontrol={nanokontrol}
          liveInput={{
            input: liveInput,
            latency: input.latency,
            measurement: input.measurement,
            measuring: input.measuring,
            measureError: input.measureError,
            onInputEnabledChange: (enabled) => {
              if (enabled) void input.enable()
              else input.disable()
            },
            onMonitorChange: (monitor) => changeControl('input.monitor', monitor ? 1 : 0),
            onLevelChange: (value) => changeControl('input.level', value),
            onPanChange: (value) => changeControl('input.pan', value),
            onMeasure: () => void input.measure(),
            source: {
              devices: input.devices,
              deviceId: input.deviceId,
              onDeviceChange: input.setDevice,
              mode: input.mode,
              onModeChange: input.setMode,
              channelCount: input.capture.channelCount,
              recordWet: input.recordWet,
              onRecordWetChange: input.setRecordWet,
              layerFadeDb: input.layerFadeDb,
              onLayerFadeChange: input.setLayerFadeDb,
              compensation: input.compensation,
              readLevel: () => engineRef.current?.liveInputLevel() ?? 0,
            },
            second: secondSource,
          }}
          record={{
            mode: recordModeId,
            inside: recordInside,
            onModeChange: showRecordMode,
            onList: showRecordList,
            running: recordRunning,
            sing: {
            on: sing.on,
            busy: sing.busy,
            second: secondInput.capture.enabled,
            mode: sing.mode,
            pitch: sing.pitch,
            pull: sing.pull,
            grid: sing.grid,
            hitGrid: sing.hitGrid,
            tight: sing.tight,
            feel: sing.feel,
            dynamics: sing.dynamics,
            notes: sing.notes,
            voice: sing.voice,
            vowelFrom: sing.vowelFrom,
            vowelTo: sing.vowelTo,
            learning: sing.learning,
            moves: voiceMovesShown,
            picking: voiceMap.picking,
            note: sing.note,
            keeping: keep.state === 'keeping',
            keyName: chordKeyName(scale),
            view: sing.view,
            onChange: (on) => void sing.setOn(on),
            onSet: sing.change,
            onKeep: () => void sing.keepSung(),
            onNoteDismiss: sing.clearNote,
            onLearn: () => void sing.learn(),
            onLearnCancel: sing.cancelLearn,
            onPick: pickForVoiceByHand,
            onRange: (move, range) => voiceMap.setRange(move.target, range),
            onUnmove: voiceMap.clear,
            // Pressed again while the filter is added: that press does nothing, and says nothing.
            onFilter: () =>
              void addFilterForVowel().then((why) => {
                if (why !== null && why !== VOWEL_FILTER_REFUSALS.busy) sing.say(why)
              }),
            },
            freeze: {
              held: freeze.held,
              latch: freeze.latch,
              note: freeze.note,
              keeping: keep.state === 'keeping',
              inputOn: input.capture.enabled,
              view: freeze.view,
              onPress: freeze.press,
              onLatchChange: freeze.setLatch,
              onKeep: () => void freeze.keepFrozen(),
              onNoteDismiss: freeze.clearNote,
            },
            play: {
              prompt: prompt.prompt,
              keyName: chordKeyName(scale),
              chordName: answerChord === null ? null : (namesToAnswer.find((_, slot) => chordSetup.degrees[slot] === prompt.degree)?.label ?? null),
              keeping: keep.state === 'keeping',
              onKindChange: prompt.setKind,
              onAnother: prompt.another,
              onKeep: () => void keepNow(),
            },
            answer: {
              on: answer.on,
              phase: answer.phase,
              round: answer.round,
              from: answer.from,
              beats: answer.beats,
              lead: answer.lead,
              note: answer.note,
              keeping: keep.state === 'keeping',
              keyName: chordKeyName(scale),
              chordName: answerChord === null ? null : (namesToAnswer[answerChord]?.label ?? null),
              strokeName: selected?.name ?? null,
              view: answer.view,
              onChange: answer.setOn,
              onFromChange: (from) => answer.set({ from }),
              onBeatsChange: (beats) => answer.set({ beats }),
              onLeadChange: (lead) => answer.set({ lead }),
              onKeep: () => void answer.keepAnswer(),
              onNoteDismiss: answer.clearNote,
            },
            instrument: {
              recording: sampling.recording,
              busy: sampling.busy,
              again: sampling.again,
              name: sampling.name,
              keys: sampling.keys,
              last: sampling.last,
              asked: sampling.asked,
              usedBytes: sampling.usedBytes,
              budgetBytes: sampling.budgetBytes,
              skipped: sampling.skipped,
              note: sampling.note,
              onRecord: () => void sampling.record(),
              onStop: () => void sampling.stop(),
              onAgainChange: sampling.setAgain,
              onNameChange: sampling.setName,
              onNext: () => void sampling.ringNext(),
              onDropLast: () => void sampling.drop(),
              onNoteDismiss: sampling.clearNote,
            },
            tape: {
              recording: reel.recording,
              playing: reel.playing,
              reel: reel.reel,
              busy: reel.busy,
              from: reel.from,
              fast: reel.fast,
              speed: reel.speed,
              wobble: reel.wobble,
              shadow: reel.shadow,
              after: reel.after,
              kind: reel.kind,
              keeps: reel.keeps,
              note: reel.note,
              keeping: keep.state === 'keeping',
              view: reel.view,
              onRecord: (on) => void reel.record(on),
              onPlay: (on) => void reel.play(on),
              onSpeed: reel.setSpeed,
              onPace: reel.setPace,
              onReverse: reel.reverse,
              onWobble: reel.setWobble,
              onFromChange: reel.setFrom,
              onFastChange: reel.setFast,
              onShadowChange: (on) => void reel.setShadow(on),
              onAfterChange: reel.setAfter,
              onKindChange: reel.setKind,
              onKeepsChange: reel.setKeeps,
              onKeep: () => void reel.keepTape(),
              onNoteDismiss: reel.clearNote,
            },
            grains: {
              sound: grains.sound,
              openable: grainsOpenable?.name ?? null,
              busy: grains.busy,
              sounding: grains.sounding,
              pitch: grains.pitch,
              size: grains.size,
              spray: grains.spray,
              density: grains.density,
              hold: grains.hold,
              scrub: grains.scrub,
              note: grains.note,
              keeping: keep.state === 'keeping',
              view: grains.view,
              onOpen: () => {
                if (grainsOpenable) void grains.open(grainsOpenable.soundId, grainsOpenable.name, grainsOpenable.at)
              },
              onPress: grains.press,
              onMove: grains.move,
              onRelease: grains.release,
              onHoldChange: grains.setHold,
              onScrubChange: grains.setScrub,
              onSet: grains.set,
              onKeep: () => void grains.keepGrains(),
              onInstrument: () => void grains.makeInstrument(),
              onNoteDismiss: grains.clearNote,
            },
          }}
        >
          <PaneSplitter
            orientation="horizontal"
            label="Resize devices"
            info="Drag up or down to set how tall the bottom bar is. The mix and every chain are this tall, so the bar stays as it is from one to the other, and the field takes the room that is left."
            testId="pane-splitter-devices"
            onPointerDown={startDeviceDrag}
            onPointerMove={moveDeviceDrag}
            onPointerUp={endDrag}
          />
        </DeviceStrip>
        {layout.statusRows > 0 && (
          <HintedStatusBar
            className="sg-col-1 sg-span-edge sg-row-1 sg-rows-1"
            style={paneVars({ col: 1, row: layout.statusStart, rows: layout.statusRows })}
            infoView={infoView}
            onInfoViewChange={setInfoView}
            onFind={() => setPaletteOpen(true)}
            says={againSays}
            tool={tool}
            strokeHover={strokeHover}
            proposalHover={proposalHover}
            hasBrush={brushSample !== null}
            pencil={pencil && penSeen}
            agentLine={agentLine ?? undefined}
            mixShown={mixerShown}
            onMixShownChange={showMixer}
            performShown={stripView === 'perform'}
            performing={perform.performing}
            onPerformShownChange={togglePerform}
            view={<FocusCell on={focus.on} onChange={setFocusMode} className="al-gap" />}
            macApp={macApp !== null}
          >
            {byTempo && <TimeCells time={timeControls} />}
            {historyCells}
            <button
              type="button"
              onClick={theory.togglePane}
              aria-pressed={theory.paneOpen}
              className={`al-cell px-2 ${theory.paneOpen ? 'al-cell--on' : ''}`}
              data-testid="theory-toggle"
              {...infoProps(
                'Theory',
                infoText(
                  theory.paneOpen
                    ? 'Hides the right-hand Theory push-pop navigation pane.'
                    : 'Opens the right-hand Theory push-pop navigation pane: Astra album directions, 7 role layers, intent commands, and legal mutations.',
                  keyLine('view.theory'),
                ),
              )}
            >
              Theory
            </button>
            {macAppCell}
            {settingsCell}
          </HintedStatusBar>
        )}
        {strokeMenu && menuStroke && menuWay && (
          <StrokeMenu
            // Another stroke, or the same one asked for again, is a menu of its own: what it shows starts from that stroke.
            key={`${strokeMenu.id} ${strokeMenu.at.x} ${strokeMenu.at.y} ${strokeMenu.part ?? ''}`}
            way={menuWay}
            onWay={(ask) => void giveWay(menuStroke.id, ask)}
            startsOnWay={strokeMenu.part === 'way'}
            onEveryWay={() => {
              // The chain is the selected stroke's sound's, and the Way part of Randomize is about the selected stroke.
              setSelectedId(menuStroke.id)
              showSettings()
            }}
            at={strokeMenu.at}
            stroke={menuStroke}
            shift={keyShift}
            seed={seed}
            pass={lanePassOf.get(menuStroke.sampleId) ?? pass}
            onHearPass={(on) => hearStrokePass(menuStroke, on)}
            onStay={(on) => void giveStay([{ id: menuStroke.id, pass: on }])}
            asksEnded={chordAsksEnded.get(menuStroke.id) ?? 0}
            againHeld={factorySample(menuStroke.sampleId) === undefined ? 'This stroke plays as it is: only factory sounds vary.' : undefined}
            several={menuSeveral ? chosen.length : 1}
            part={
              menuPart
                ? {
                    length: partLength(menuPart.fromSec, menuPart.toSec),
                    onCrop: cropSelected,
                    onDuplicate: duplicateSelected,
                    onCopy: () => void copySelected(),
                    onCut: cutSelected,
                  }
                : undefined
            }
            onAgain={() => void varyAgain()}
            vary={vary}
            onVary={changeVary}
            onChance={(chance) => changeClip({ ...menuStroke, chance: clampChance(chance) })}
            // A small screen keeps Vary and Sounds in its bar: its menu is as short as it was.
            brief={layout.menuBar}
            onReverse={() => (menuPart || menuSeveral ? reverseSelected() : changeClip(reverseClip(menuStroke)))}
            onQuantize={() => (menuSeveral ? quantizeSelected() : quantizeStroke(menuStroke))}
            quantizeHeld={byTempo && onGridAlready(menuSeveral ? chosen : [menuStroke]) ? (menuSeveral ? 'These strokes are on the grid already.' : 'This stroke is on the grid already.') : undefined}
            byTempo={byTempo}
            onMute={() => (menuPart || menuSeveral ? muteSelected() : changeClip({ ...menuStroke, muted: !menuStroke.muted }))}
            onDelete={() => (menuPart || menuSeveral ? deleteSelected() : removeClip(menuStroke.id))}
            onMerge={mergeSelected}
            onLoop={loopAroundSelected}
            loopHeld={loopsAround(loopSpan, { brace, loopEnabled }, LOOP_LENGTH_SEC) ? 'The loop is around this already.' : undefined}
            splitHere={strokeMenu.on !== undefined}
            onSplit={() => {
              // With a part selected the cuts are at its two ends, wherever the menu was asked for.
              if (menuPart) {
                splitAtPlayhead()
                return
              }
              // The stroke that was pressed, and where it is one of several selected, each of them the place lies on.
              const only = new Set(menuSeveral ? chosen.map((stroke) => stroke.id) : [menuStroke.id])
              const on = strokeMenu.on
              if (on) splitStrokes(splitPlaceSec(menuStroke, on.sec, on.stepSec), only, 'that place')
              else splitStrokes(playhead.get(), only, 'the playhead')
            }}
            onChords={(chords) => void giveChords([{ id: menuStroke.id, chords }])}
            onRandom={() => giveRandomChords(menuStroke)}
            sound={soundTools(menuStroke.sampleId, menuStroke.name)}
            onClose={() => setStrokeMenu(null)}
          />
        )}
        {sampleMenu && (
          <SampleMenu
            key={`${sampleMenu.sample.id} ${sampleMenu.at.x} ${sampleMenu.at.y}`}
            at={sampleMenu.at}
            sample={{ name: sampleMenu.sample.name, varies: factorySample(sampleMenu.sample.id) !== undefined }}
            amounts={vary}
            onChange={changeVary}
            onPaint={() => pickBrush(sampleMenu.sample)}
            onOpenChain={() => {
              // As a double-click on the row, whose first click makes it the brush: with a stroke of another sound selected, the chain would be that sound's.
              pickBrush(sampleMenu.sample)
              showSettings()
            }}
            sound={soundTools(sampleMenu.sample.id, sampleMenu.sample.name)}
            onClose={() => setSampleMenu(null)}
          />
        )}
        {theoryState && !layout.focus && (
          <div
            style={{
              position: 'fixed',
              top: `${Math.max(1, layout.headerRows) * WORKSTATION_CELL}px`,
              left: `${Math.max(0, layout.timelineCol - 1) * WORKSTATION_CELL}px`,
              right: theory.paneOpen ? 'min(340px, 100vw)' : '0px',
              zIndex: 25,
            }}
          >
            <TheoryStrip
              state={theoryState}
              paneOpen={theory.paneOpen}
              chordsPlaying={theory.chordsPlaying}
              onToggleChordsPlaying={theory.toggleChordsPlaying}
              onTogglePane={theory.togglePane}
              onSelectMode={theory.selectMode}
              onCyclePedal={theory.cyclePedal}
              onApplyIntent={(intent) => void theory.applyIntent(intent)}
              onMutateAccept={() => void theory.mutateAcceptTop()}
            />
          </div>
        )}
        <div
          style={
            {
              '--al-theory-top': `${Math.max(1, layout.headerRows) * WORKSTATION_CELL}px`,
              '--al-theory-bottom': `${Math.max(0, layout.statusRows) * WORKSTATION_CELL}px`,
            } as CSSProperties
          }
        >
          <TheoryNavPane
            open={theory.paneOpen && !layout.focus}
            state={theoryState}
            seed={seed}
            bpm={bpm}
            dials={theory.dials}
            chordsPlaying={theory.chordsPlaying}
            sounds={theory.mappedSounds}
            roleActive={theory.roleActive}
            onClose={() => theory.setPaneOpen(false)}
            onStartDemo={theory.startDemo}
            onToggleChordsPlaying={theory.toggleChordsPlaying}
            onResetMix={theory.resetMix}
            onLoadPreset={theory.loadPreset}
            onFitPieceKey={theory.fitPieceKey}
            onRestoreAlbumKey={theory.restoreAlbumKey}
            onImportDirection={theory.importDirection}
            onClearDirection={theory.clearDirection}
            onSelectMode={theory.selectMode}
            onSelectPedal={theory.selectPedal}
            onToggleSoftConstraint={theory.toggleSoftConstraint}
            onToggleRoleActive={theory.toggleRoleActive}
            onIsolateRole={theory.isolateRole}
            onAssignSoundRole={theory.assignSoundRole}
            onUpdateRoleSetting={theory.updateRoleSetting}
            onApplyIntent={(intent) => void theory.applyIntent(intent)}
            onAcceptMutation={theory.acceptMutation}
            onRejectMutation={theory.rejectMutation}
            onNextMutation={theory.nextMutation}
            onApplyProgression={theory.applyProgression}
            onProposeRoleGhost={(role) => void theory.proposeRoleGhost(role)}
          />
        </div>
        <Grit scheme={scheme} />
      </main>
      </EverySignIn>
      </SwitchedOffContext>
      </SavedEffectPresetsProvider>
      </PlateLookProvider>
    </LiveMixProvider>
  )
}
