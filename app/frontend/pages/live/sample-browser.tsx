import { memo, useEffect, useMemo, useRef, useState, type CSSProperties, type DragEvent, type FormEvent, type ReactNode } from 'react'
import type { AgentHost } from '@/agent/host'
import { useHoverPlay } from './hover-play'
import { FooterNote, FooterTitle, GroupHeader, KindChips, ListFooter, LOADED_ROW, Matched, MoreRow, PlayCell, ProgressLine, SearchRow, StarCell, countOf, scopeInUse, scopeRows, scopeStateInfo, useDoublePress, useFolds, useListKeys, type ListScope, type PreviewModeProps, type ScopeChip } from './browser-list'
import { LIBRARY_UNAVAILABLE, type AccountLibrary } from './account-library'
import { holdDrawerFoot } from './drawer-foot'
import { familyHueClass, soundKindLabel } from './family-hue'
import { soundCanMove } from './stroke-pass-marks'
import { TAG_COLOUR_LABELS, coloursAmong, hasColour, tagDots, tagsInShort, tagsLine, type TagColour } from './file-tags'
import { addFolderInfo, folderInfo, folderLabel, folderLine, keepFolds, localTabInfo, localTree, storedFolds, type LocalFolderView, type LocalFoldersPane, type TreeRow } from './local-folders'
import NewmanMintDrawer from './newman-mint-drawer'
import { NO_FAULTS, type SampleFaults } from './sample-faults'
import { sampleKey } from './pick-prefs'
import { queryWords, searchRows } from './pick-search'
import PreviewScrub from './preview-scrub'
import PreviewVolumeFader, { type PreviewVolumeProps } from './preview-volume-fader'
import { DEFAULT_PREVIEW_VOLUME_DB } from './preview-volume'
import { hideDragImage, setSampleDragData } from './sample-drag'
import { ALL_SOUND_PACKS, SoundPackBar, inSoundPack, keepSoundPack, storedSoundPack, type SoundPackChoice } from './sound-pack-bar'
import { ROWS_AT_A_TIME } from './patch-browser'
import { RestRow, useDrawAhead, useDrawnRows } from './staged-rows'
import { usePickPrefs } from './use-pick-prefs'
import { TWO_PRESSES_INFO, useTwoPresses } from './use-two-presses'
import { warmTarget } from './warm-intent'
import { emptyRemoteList, switchedOffInfo, switchedOffLine } from './station-words'
import type { SoundKind } from '@kieranklaassen/live-mix'
import type { FactoryPack } from '@kieranklaassen/live-mix/dsp'
import {
  Chevron,
  Choice,
  type ChoiceOption,
  Dropdown,
  Group,
  Hint,
  infoProps,
  infoText,
  Offer,
  PlainAction,
  SOUND_KIND_LABELS,
  SoundIcon,
  Tally,
} from '@kieranklaassen/live-mix/react'

import { SOUND_FAMILY_INFO, SOUND_FAMILY_LABELS, soundFamily, type SoundFamily, type SoundGroup } from '@/audio/families'
import { SOUND_PACKS, endsInTime, loadSoundPacks, shownBpm } from '@/audio/factory-sounds'
import { GENERATED_KINDS, GENERATED_KIND_LABELS, type GeneratedKind } from '@/audio/generated-sounds'

import type { SampleItem } from './sample-library'
import type { SampleInfo } from './timeline'

/** What the pane lists: sounds to paint with, instrument presets, effect chains, the effects themselves, the visuals, or saved `.ambient` pieces. */
export type BrowserMode = 'samples' | 'presets' | 'chains' | 'effects' | 'visuals' | 'pieces'
/** Where the samples listed come from. */
export type BrowserTab = 'factory' | 'made' | 'library' | 'local' | 'takes'

/** What the pane shows: which list, and under Samples which tab. */
export interface BrowserView {
  mode: BrowserMode
  tab: BrowserTab
}

const BROWSER_MODES: { id: BrowserMode; label: string }[] = [
  { id: 'samples', label: 'Samples' },
  { id: 'presets', label: 'Presets' },
  { id: 'chains', label: 'Chains' },
  { id: 'effects', label: 'Effects' },
  { id: 'visuals', label: 'Visuals' },
  { id: 'pieces', label: 'Pieces' },
]

/** A factory sound in the list: it is rendered when first used, so its kind and length come from its recipe. */
export interface FactorySampleItem extends SampleItem {
  kind: SoundKind
  durationSec: number
  description: string
  /** The id of the pack it is from; left out for a sound of the bank itself and for a made sound. */
  pack?: string
}

/** A recorded take in the list: its length is known from the moment it was recorded. */
export interface TakeSampleItem extends SampleItem {
  durationSec: number
}

/** What an empty list says, by which list it is. The made list adds how to make one: `emptyMadeHint`. */
export const EMPTY_LIST_HINTS: Record<BrowserTab, string> = {
  factory: 'No factory sounds.',
  made: 'Nothing made yet.',
  library: 'No samples yet. Upload one above, or add a folder under Local.',
  local: 'Add a folder of audio files to browse them here.',
  takes: 'Nothing recorded yet. Turn the live input on and press Record (F9): what you play lands on the field and is kept here.',
}

/** What the info view says of each of the four lists: on its tab, and on the pane's open space while it shows. */
const MODE_INFO: Record<BrowserMode, { tab: string; pane: string }> = {
  samples: {
    tab: 'Shows the sounds you paint onto the field: the factory bank, what was made here, your library, the folders of this computer and your takes.',
    pane: 'Sounds to paint with, by where they come from. A click on a row makes it the brush; dragging a row onto the field lays one stroke there.',
  },
  presets: {
    tab: 'Shows the instrument presets. A preset puts an instrument, with its settings and its effects, on Keys.',
    pane: 'Instrument presets, by category. Pick a row to read what it is, hear it first, then load it onto Keys.',
  },
  chains: {
    tab: 'Shows the effect chains. A chain replaces the effects of one channel: Keys, Strokes, Mic or Master.',
    pane: 'Effect chains, by category. Pick a row to read what it is, hear it first, then load it onto the channel lit in Onto.',
  },
  effects: {
    tab: 'Shows every effect, each with its own presets under it. An effect is added to one channel, after the effects it has: Keys, Strokes, Mic or Master.',
    pane: 'Effects, by kind, each with its presets under it. Pick a row to read what it is, hear it first, then add it to the channel lit in Onto, or drag it onto the chain in the bottom bar.',
  },
  visuals: {
    tab: 'Shows the visuals: pictures that follow the music. A visual is drawn in the Visuals section of the timeline for a stretch of the piece, or linked to a stroke, and shows while that stroke sounds.',
    pane: 'The picture of the piece, the visuals it has with their knobs, and every style there is. Pick a style to see it alone, then add it, or drag it onto the Visuals section of the timeline or onto a stroke.',
  },
  pieces: {
    tab: 'Shows .ambient session files from added folders, recent files, and your account so you can browse, step through, and switch pieces.',
    pane: 'Browse and open .ambient session files from added folders, recent files, and your account.',
  },
}

/** What the info view says of each source of samples, on its tab. */
const TAB_INFO: Record<BrowserTab, string> = {
  factory: 'Lists the sounds that ship with the app, under their kind, with the basses, the drums and the glitches each in a group of their own: the factory bank and, where there are packs, a hundred more to each pack. Each is rendered in the page the first time it is used.',
  made: 'Lists the sounds made in the app, kept in this browser: the ones the agent made, from New sound or its own pane, and the ones generated with Make a new sound. They are painted with, played and deleted like any other.',
  library: 'Lists the samples of your library, kept in your account: the same list on the website and in the desktop app, read again when the window comes back to the front. The row under From uploads an audio file.',
  local: 'Lists the audio files of folders on this computer as a tree, read where they are and not uploaded: WAV, AIFF, MP3, M4A, FLAC, Ogg, Opus and CAF.',
  takes: 'Lists what you recorded from the live input, newest last, kept in this browser. A take is painted with like any sample and can be saved as a WAV file.',
}

/** What each source holds, in a line beside From while it is the one picked. */
const SOURCE_HOLDS: Record<BrowserTab, string> = {
  factory: 'The sounds that ship with the app',
  made: 'Sounds made here, kept in this browser',
  library: 'Your samples, kept in your account',
  local: 'Files in folders on this computer',
  takes: 'What you recorded from the live input',
}

/** What a row is called in the info view, by the list it is in. */
const ROW_TITLES: Record<BrowserTab, string> = {
  factory: 'Factory sound',
  made: 'Made sound',
  library: 'Sample',
  local: 'Local file',
  takes: 'Take',
}

/** The ways a sound gets made from the pane, as far as each can be used here and now. */
interface MadeWays {
  /** The Make row is there and the agent behind it can be asked. */
  make: boolean
  /** The row of kinds is there. */
  generate: boolean
}

/** What the empty Made list says: it points only at what can be used, so not at Make while Make is held. */
export function emptyMadeHint({ make, generate }: MadeWays): string {
  if (make && generate) return `${EMPTY_LIST_HINTS.made} Say what you want in New sound, above, or press a kind for a new sound in the key of the piece.`
  if (make) return `${EMPTY_LIST_HINTS.made} Say what you want in New sound, above.`
  if (generate) return `${EMPTY_LIST_HINTS.made} Press a kind above for a new sound in the key of the piece.`
  return EMPTY_LIST_HINTS.made
}

/** The same for the info view. */
/** The row a press is on: the row itself, not one of its cells, which keep their own presses. */
const sampleRowPressed = (target: Element) =>
  target.closest('button') ? null : (target.closest<HTMLElement>('[data-row-key]')?.dataset.rowKey ?? null)

function emptyMadeInfo({ make, generate }: MadeWays): string {
  const how =
    make && generate
      ? 'Say what you want in New sound, above, such as a slow glassy pad in D, or press a kind for a new one in the key of the piece. It is listed here to paint with.'
      : make
        ? 'Say what you want in New sound, above, such as a slow glassy pad in D. It is listed here to paint with.'
        : generate
          ? 'Press a kind in the row above for a new one in the key of the piece. It is listed here to paint with.'
          : 'What an agent makes is listed here to paint with.'
  return `No sound has been made here yet. ${how}`
}

/** What the info view says of an empty list, by which list it is. The made list's goes by `emptyMadeInfo`. */
const EMPTY_LIST_INFO: Record<Exclude<BrowserTab, 'made'>, string> = {
  factory: 'There are no factory sounds in this build. Sounds of your own go under Library or Local.',
  library: 'Your library is empty. Upload an audio file with the row above, or add a folder of files under Local.',
  local: 'No folder has been added. Add one with the button above and its audio files are listed here, without being uploaded.',
  takes: 'Nothing is recorded yet. Turn the live input on and press Record (F9): what you play lands on the field as strokes, and each take is kept here.',
}

/** What the info view says of each kind of the Generate row. */
const GENERATE_INFO: Record<GeneratedKind, string> = {
  drone: 'Generates a drone: one or two low notes held without end, on a chord of the key. Kept under Made, and picked as the brush.',
  pad: 'Generates a pad: a chord of the key, held and slowly moving. Kept under Made, and picked as the brush.',
  texture: 'Generates a texture: wind, rain, fire, crackle or a cloud of grains. Weather has no pitch, so it stays as it is when the key changes.',
  oneshot: 'Generates a single hit: a bell, a bowl, a piano or kalimba note of the key, ringing out. Kept under Made, and picked as the brush.',
  melodic: 'Generates a short phrase in free time on a chord of the key. Kept under Made, and picked as the brush.',
}

/** Generating sounds from the pane: Make a new sound, under Factory and Made, and Another on a generated row. */
export interface GenerateControls {
  /** The key new sounds are made in, as the row names it: "D minor". */
  keyName: string
  /** The seven chords of that key by name, the key's own first. */
  chords: readonly string[]
  /** What is being rendered now: a kind for a new sound, a sample id for another in its place. */
  busy: GeneratedKind | number | null
  /** Why the last one failed, when it did. */
  error: string | null
  /** A new sound of a kind, on a chord of the key (0 to 6) or on whichever the draw gives. */
  onGenerate: (kind: GeneratedKind, chord: number | null) => void
  /** The made sounds that were generated: their rows offer another. */
  generated: ReadonlySet<number>
  /** Another sound of the same kind on the same chord, in the place of this one. */
  onAnother: (sample: SampleItem) => void
}

interface SampleBrowserProps extends PreviewModeProps, PreviewVolumeProps {
  /**
   * Set while this station is a remote: the lists are what the main station can play and the piece's
   * own sounds, so nothing is made, uploaded or opened from here, and an empty tab says the piece has
   * no such sound. `main` names the main station, null until it is known; `library` is whether that
   * station can play the account's Library.
   */
  remote?: { main: string | null; library: boolean } | null
  samples: SampleItem[]
  /** The account's library, for the Library tab's Upload row and the × on its rows. Left out, there is no account here: Upload says so and no row has a ×. */
  library?: Pick<AccountLibrary, 'state' | 'busy' | 'error' | 'add' | 'remove'>
  /** The sounds that ship with the app; none hides the Factory tab. */
  factorySamples?: readonly FactorySampleItem[]
  /** The packs that have factory sounds, for the Factory tab's Pack bar: with none there is no bar. Left out, the ones the library has. */
  soundPacks?: readonly FactoryPack[]
  /** Fetches the packs' sounds, for a list that opens before they have arrived. Left out, the page's own fetch. */
  onFetchSoundPacks?: () => Promise<unknown>
  /** The sounds made in the app (by the agent); leaving it out hides the Made tab. On a remote one of the piece has no kind or length until the main station has said what it looks like. */
  madeSamples?: readonly (SampleItem & Partial<Pick<FactorySampleItem, 'kind' | 'durationSec' | 'description' | 'pack'>>)[]
  /** Left out, nothing is generated from the pane. */
  generate?: GenerateControls
  /** The Make row of the Made tab, where the sounds it makes are kept. The preset and chain lists are given theirs. */
  make?: ReactNode
  /** The Make row can be used now: the agent behind it is there. An empty Made list points at it only then. */
  makeReady?: boolean
  /** Deletes a made sound: the × on its row. */
  onDeleteMade?: (sample: SampleItem) => void
  /** Made sounds that cannot be deleted now: on the timeline, or the source of another made sound. */
  madeInUse?: ReadonlySet<number>
  /** The list and tab shown, when the page holds them (the agent can show the person a tab); the pane holds its own otherwise. */
  view?: BrowserView
  onViewChange?: (view: BrowserView) => void
  /** Recordings of the live input, newest last; left out, there is no Takes tab. On a remote the length of one of the piece is not known at first. */
  takes?: readonly (SampleItem & { durationSec?: number })[]
  /** Takes on the field, or that a made sound is made from: those stay until that is gone. */
  takesInUse?: ReadonlySet<number>
  onDeleteTake?: (take: SampleItem) => void
  onSaveTake?: (take: SampleItem) => void
  /** False when the browser keeps takes only until the page closes. */
  takesPersistent?: boolean
  /** The preset, chain and effect lists and the visuals, shown in place of the samples under their tabs. */
  presets?: ReactNode
  chains?: ReactNode
  effects?: ReactNode
  visuals?: ReactNode
  pieces?: ReactNode
  /** The Local sounds: in the desktop app those of the voice memos folder first, then those of each folder added. */
  localSamples: SampleItem[]
  /**
   * The folders those sounds are in, and what adds one and takes one off:
   * Local then lists them as a tree. Left out, on a remote, the list is flat
   * and nothing is added from here.
   */
  localFolders?: LocalFoldersPane
  enabled: boolean
  playingSampleId: number | null
  /** The sample asked for and still being read or rendered: its play cell shows stop before it sounds. */
  readingSampleId?: number | null
  onPlay: (sample: SampleItem) => void
  onStop: () => void
  /**
   * Where in its sound the row that sounds was started, in seconds, and a count that goes up at each start:
   * the line along the row runs from there. `here` is a row this station plays and can say the play of:
   * without it (a remote, the brush heard while painting) the preview position stays at rest.
   */
  playingFrom?: { sec: number; turn: number; here: boolean }
  /**
   * Plays a sound from that many seconds into it: the preview position at the foot of the pane, over
   * the preview volume, where the play is put anywhere in the sound being heard. Left out, the pane has none.
   */
  onPlayFrom?: (sample: SampleItem, fromSec: number) => void
  /** How far into its sound the row being heard is, in seconds, asked each frame while it sounds; null where that is not known. */
  previewPosition?: () => number | null
  /** The sample the paint tool lays down; clicking a row picks it and, with Play on click on, plays it. */
  brushSampleId: number | null
  onPickBrush: (sample: SampleItem) => void
  /** A row was double-clicked: the effects of that sound are asked for. It is the brush by then. */
  onOpenChain?: (sample: SampleItem) => void
  /**
   * A row's menu is asked for at a place (`SampleMenu` in `randomize.tsx`, where Clean audio and Pull instrument are):
   * a right-click on the row, the menu key on the picked one, or under a finger the ⋯ cell on the row.
   * Left out, a right-click is the browser's own and no row has the cell.
   */
  onRowMenu?: (sample: SampleItem, at: { x: number; y: number }) => void
  /** Return on the picked row: that sound is to lie across the whole piece. It is the brush by then. */
  onLayAcross?: (sample: SampleItem) => void
  /** Why the last Return laid nothing (the rows are full); said in the footer in place of the brush's description. */
  layNote?: string | null
  /** A row was pressed and may be dragged next: its sound is read now, if it has not been. */
  onGrab?: (sample: SampleItem) => void
  /**
   * A row is being dragged to the field, with its length where that is known
   * before it is read; null when the drag ends, dropped or not. With this the
   * page draws the stroke, so the browser's own picture of the row is hidden.
   */
  onDragChange?: (dragged: { sample: SampleItem; durationSec: number | null } | null) => void
  /** Brush colour per sample id, for the samples that have one. */
  brushColours: ReadonlyMap<number, number>
  /** The samples with a stroke in the open arrangement: the "In this piece" chip. Left out, there is no such chip. */
  inPiece?: ReadonlySet<number>
  /** Kind, tempo and length of the samples decoded so far. */
  sampleInfo: ReadonlyMap<number, SampleInfo>
  /** Why each sample that could not be read has no audio: its row says it cannot be read, and why. */
  sampleFaults?: SampleFaults
  className?: string
  /** Live in-page agent host getter so Auto-Arrange can load verified blueprints straight onto the timeline. */
  agentHost?: (() => AgentHost | null) | null
  style?: CSSProperties
  children?: ReactNode
}

/** Seconds as m:ss, the way a sample's length reads in the list. */
export function formatLength(sec: number): string {
  const whole = Math.max(0, Math.round(sec))
  return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, '0')}`
}

/** What each group of the factory sounds is called: the kinds as the library names them, and the families that have a group of their own. */
export const SOUND_GROUP_LABELS: Readonly<Record<SoundGroup, string>> = { ...SOUND_KIND_LABELS, ...SOUND_FAMILY_LABELS }

/**
 * The group a factory sound is listed under: Bass, Drums or Glitch for one
 * played on a bass or a kit (`audio/families.ts`), else its kind. A drum
 * loop is a beat loop by its kind, and so is a bass line and a pulse on a
 * marimba: under the kind alone the three were one group of a hundred.
 */
export function sampleGroupOf(sample: SampleItem, kind: SoundKind | undefined): SoundGroup | undefined {
  return soundFamily(sample.id) ?? kind
}

/** A stretch of the list under one header: the factory sounds of one kind, or of one family. */
export interface SampleGroup<T extends SampleItem> {
  kind: SoundGroup
  label: string
  rows: T[]
}

/** Sounds under their group, groups in the order the list first names them; a sound whose group is not known is left out. */
export function groupByKind<T extends SampleItem>(samples: readonly T[], kindOf: (sample: T) => SoundGroup | undefined): SampleGroup<T>[] {
  const groups = new Map<SoundGroup, SampleGroup<T>>()
  for (const sample of samples) {
    const kind = kindOf(sample)
    if (!kind) continue
    const group = groups.get(kind) ?? { kind, label: SOUND_GROUP_LABELS[kind], rows: [] }
    group.rows.push(sample)
    groups.set(kind, group)
  }
  return [...groups.values()]
}

/** How far a row of the Local tree stands in for each folder it is under. */
/** What the chips of the tag colours are called, where the chips of the kinds say "kind". */
const TAG_NOUN = {
  one: 'colour',
  every: 'Every colour',
  about: 'The colours are the tags given to the files on this Mac, in its own file window; the app reads them and changes none.',
}
/** What the pip beside a sound's kind says, in the row's info text: the mark a stroke shows its passes with. */
export const PASS_PIP_WORDS = 'a pip (a stroke of it can be played a way, so its passes differ: Way, under Randomize in the bottom bar)'
const TREE_STEP_PX = 12
/** Where a row's icon and name begin after its play cell (`px-1.5`): a row of the tree stands in from there. */
const ROW_INSET_PX = 6

/**
 * What a row's menu has beside what a click and a double-click on the row do, as the row and its ⋯ cell say it.
 * On a remote the two that open a sound in a window are the main station's to work, and the menu has Randomize alone.
 */
function rowMenuHolds(remote: boolean): string {
  const randomize = 'Randomize, how far the strokes it lays vary'
  return remote ? randomize : `Clean audio, which cuts its sudden loud parts out of a copy, Pull instrument, which makes an instrument of the notes and hits in it, and ${randomize}`
}

const NO_FACTORY_SAMPLES: readonly FactorySampleItem[] = []
const STARTED_AT_ITS_START = { sec: 0, turn: 0, here: true }
const NO_POSITION = () => null
const NO_TAKES_IN_USE: ReadonlySet<number> = new Set()
const NO_TAKES: readonly TakeSampleItem[] = []

/**
 * A row that is drawn again only when what it shows has changed: `shows`
 * says all of that in one string. A list of thousands is then not drawn
 * over for one row that started to play. What a row does when pressed
 * reaches the pane as it is at that moment through a ref, not through what
 * was there when the row was last drawn.
 */
const SteadyRow = memo(
  function SteadyRow({ draw }: { shows: string; draw: () => ReactNode }) {
    return draw()
  },
  (before, after) => before.shows === after.shows,
)

/** The tab the pane opens on: someone with no samples of their own starts on the ones that ship. */
export function initialBrowserView(samples: readonly SampleItem[], factorySamples: readonly SampleItem[]): BrowserView {
  return { mode: 'samples', tab: samples.length === 0 && factorySamples.length > 0 ? 'factory' : 'library' }
}

export default function SampleBrowser({ remote = null, samples, library, factorySamples = NO_FACTORY_SAMPLES, soundPacks = SOUND_PACKS, onFetchSoundPacks = loadSoundPacks, madeSamples, generate, make, makeReady = false, onDeleteMade, madeInUse, view, onViewChange, takes, takesInUse = NO_TAKES_IN_USE, onDeleteTake, onSaveTake, takesPersistent = true, presets, chains, effects, visuals, pieces, localSamples, localFolders, enabled, playingSampleId, readingSampleId = null, onPlay, onStop, playingFrom = STARTED_AT_ITS_START, onPlayFrom, previewPosition = NO_POSITION, brushSampleId, onPickBrush, onOpenChain, onRowMenu, onLayAcross, layNote = null, onGrab, onDragChange, brushColours, inPiece, sampleInfo, sampleFaults = NO_FAULTS, previewMode = false, onPreviewModeChange, previewVolume = DEFAULT_PREVIEW_VOLUME_DB, onPreviewVolumeChange, agentHost = null, className = '', style, children }: SampleBrowserProps) {
  const list = useRef<HTMLDivElement>(null)
  const madeWays = { make: make !== undefined && makeReady, generate: generate !== undefined }
  const fileInput = useRef<HTMLInputElement>(null)
  const [mintOpen, setMintOpen] = useState(false)
  const localFileInput = useRef<HTMLInputElement>(null)
  const [ownView, setOwnView] = useState<BrowserView>(() => initialBrowserView(samples, factorySamples))
  const { mode, tab } = view ?? ownView
  const show = (next: Partial<BrowserView>) => {
    const shown = { mode, tab, ...next }
    setOwnView(shown)
    onViewChange?.(shown)
  }
  const setMode = (next: BrowserMode) => show({ mode: next })
  const setTab = (next: BrowserTab) => show({ tab: next })
  const [filter, setFilter] = useState('')
  // The chord of the key the Generate row makes its next sound on; null leaves it to the draw.
  const [generateChord, setGenerateChord] = useState<number | null>(null)
  // Under Factory the list is thousands long, so where the head is folded the ways to make a sound wait behind a press on their frame.
  const [makeShown, setMakeShown] = useState(false)
  // What went wrong with the last one is said inside the frame, so it is open while that is said.
  const makeOpen = makeShown || Boolean(generate?.error)
  // The folds of the Local tree: the heads that were pressed shut and the folders inside them that were pressed open, kept in the browser.
  const [turned, setTurned] = useState(storedFolds)
  const turn = (key: string) =>
    setTurned((previous) => {
      const next = new Set(previous)
      if (!next.delete(key)) next.add(key)
      keepFolds(next)
      return next
    })
  // The Library tab's Upload row: the name, the file chosen, and why the last upload from this row was refused.
  const [data, setUpload] = useState<{ name: string; audio_file: File | null }>({ name: '', audio_file: null })
  const [uploadError, setUploadError] = useState<string | null>(null)
  const processing = library?.busy ?? false
  // The Factory tab's Pack bar: every factory sound, the bank's own, or one pack's.
  const [soundPack, setSoundPack] = useState<SoundPackChoice>(() => storedSoundPack(soundPacks))
  const chooseSoundPack = (choice: SoundPackChoice) => { setSoundPack(choice); keepSoundPack(choice) }
  const packNames = useMemo(() => new Map(soundPacks.map((pack) => [pack.id, pack.name])), [soundPacks])
  const bankCount = useMemo(() => factorySamples.reduce((count, sample) => count + (sample.pack === undefined ? 1 : 0), 0), [factorySamples])
  const packsWaiting = soundPacks.length > 0 && bankCount === factorySamples.length
  const packed = useMemo(() => (soundPacks.length === 0 ? factorySamples : inSoundPack(factorySamples, soundPack, (sample) => sample.pack)), [factorySamples, soundPack, soundPacks])
  const activeList: readonly SampleItem[] = tab === 'factory' ? packed : tab === 'made' ? (madeSamples ?? NO_FACTORY_SAMPLES) : tab === 'library' ? samples : tab === 'takes' ? (takes ?? NO_TAKES) : localSamples
  const takeById = useMemo(() => new Map((takes ?? NO_TAKES).map((take) => [take.id, take])), [takes])
  // Factory and made sounds are rendered when first used: until then their kind and length come from the recipe.
  const describedById = useMemo(() => new Map([...factorySamples, ...(madeSamples ?? [])].map((sample) => [sample.id, sample])), [factorySamples, madeSamples])
  // On a remote an empty tab is the piece's: it says so, and a Library the main station cannot play says that.
  const emptyOnRemote = remote ? emptyRemoteList(tab, remote) : null
  // The chip clicked last. Until one is, All is on: "In this piece" would close the list round the brush at the first stroke.
  const [chosen, setChosen] = useState<ListScope | null>(null)
  const [kind, setKind] = useState<SoundGroup | null>(null)
  // The colour the Local list is narrowed to: one of the tags the Mac keeps on the files, where the desktop app reads them.
  const [tagColour, setTagColour] = useState<TagColour | null>(null)
  const tags = tab === 'local' ? localFolders?.tags : undefined
  const { starred, recent, prefs } = usePickPrefs()
  // With a finger, a × that takes something away for good asks twice.
  const twoPresses = useTwoPresses()
  const { folded, toggle } = useFolds()
  const searching = queryWords(filter).length > 0
  // A sample is found by its name first, then by its kind and, for a factory or made sound, how it sounds.
  const found = useMemo(() => {
    const entries = activeList.map((sample) => {
      const described = describedById.get(sample.id)
      // The kind its row and its group show: what it was made as, before what is heard in it once it is read.
      const sampleKind = described?.kind ?? sampleInfo.get(sample.id)?.analysis?.kind
      // A drum loop is found by "drums" as well as by "beat": its family is searched with its kind.
      const family = tab === 'factory' ? soundFamily(sample.id) : undefined
      return { sample, name: sample.name, more: [sampleKind ? SOUND_KIND_LABELS[sampleKind] : '', family ? SOUND_FAMILY_LABELS[family] : '', described?.description ?? '', (described?.pack && packNames.get(described.pack)) ?? ''] }
    })
    return searchRows(entries, filter).map((entry) => entry.sample)
  }, [activeList, describedById, sampleInfo, filter, packNames, tab])
  const pieceApplies = useMemo(() => inPiece !== undefined && activeList.some((sample) => inPiece.has(sample.id)), [activeList, inPiece])
  const scope = scopeInUse(chosen, 'all', pieceApplies)
  const { counts, rows: scoped } = useMemo(
    () => scopeRows({ found, scope, keyOf: (sample: SampleItem) => sampleKey(sample.id, sample.name), starred, recent, inContext: (sample) => inPiece?.has(sample.id) ?? false, searching }),
    [found, scope, starred, recent, inPiece, searching],
  )
  // The factory sounds come by kind, known from their recipes, with the basses, the drums and the glitches each in a group of their own; the other lists fill in as files are read, so they stay flat.
  const kindOf = (sample: SampleItem) => sampleGroupOf(sample, describedById.get(sample.id)?.kind)
  const kinds = useMemo(() => (tab === 'factory' ? groupByKind(activeList, kindOf) : null), [tab, activeList, describedById])
  // How many of each kind the search and the chips leave: one walk through the list for all of them.
  const kindCounts = useMemo(() => {
    const counts = new Map<SoundGroup, number>()
    if (!kinds) return counts
    for (const sample of scoped) {
      const group = kindOf(sample)
      if (group) counts.set(group, (counts.get(group) ?? 0) + 1)
    }
    return counts
  }, [kinds, scoped, describedById])
  const narrowed = kinds && kind !== null && kinds.some((group) => group.kind === kind) ? kind : null
  // The colours any local file is tagged with, each with how many rows of it the search and the chips leave.
  const colours = useMemo(() => {
    if (!tags || tags.size === 0) return []
    const left = coloursAmong(tags, scoped.map((sample) => sample.id))
    return coloursAmong(tags, activeList.map((sample) => sample.id)).map(({ colour }) => ({ colour, count: left.find((entry) => entry.colour === colour)?.count ?? 0 }))
  }, [tags, activeList, scoped])
  // A colour no file has any more is no longer narrowed to.
  const coloured = tags && tagColour !== null && colours.some((entry) => entry.colour === tagColour) ? tagColour : null
  const passes = (sample: SampleItem) => (!narrowed || kindOf(sample) === narrowed) && (!coloured || hasColour(tags?.get(sample.id), coloured))
  const visible = narrowed || coloured ? scoped.filter(passes) : scoped
  // What "In this piece" leaves out of what was found: the last row offers it.
  const hidden = scope === 'context' ? found.filter((sample) => !inPiece?.has(sample.id) && passes(sample)).length : 0
  // A search is one list, best match first, and so is Recent, newest first.
  const groups = useMemo(() => (kinds && !searching && scope !== 'recent' ? groupByKind(visible, kindOf) : null), [kinds, searching, scope, visible, describedById])
  const chips: ScopeChip[] = [
    { id: 'all', label: 'All', count: counts.all, title: 'Every sample in this list', empty: false },
    ...(inPiece ? [{ id: 'context' as const, label: 'In this piece', count: counts.context, title: 'The samples with a stroke in the piece that is open', empty: !pieceApplies }] : []),
    { id: 'recent', label: 'Recent', count: counts.recent, title: 'The samples picked to paint with lately, newest first' },
    { id: 'starred', label: 'Starred', count: counts.starred, title: 'The samples you gave a star' },
  ]
  // Under Local the folders are a tree. A search is one list, best match first, and so is what a chip or a colour narrows to: a starred file is not to be looked for behind a folded folder.
  const tree = useMemo(() => (tab === 'local' && localFolders && localFolders.folders.length > 0 && !searching && scope === 'all' && !coloured ? localTree(localFolders.folders, turned) : null), [tab, localFolders, searching, scope, coloured, turned])
  // A list of thousands is searched and counted whole, but only what is being looked at is in the page: its first rows, and the rest as the view nears them.
  const { drawn, drawMore } = useDrawnRows([activeList, filter, scope, narrowed, coloured], searching)
  let room = drawn
  // What the kinds above hold back. A kind's header shows as soon as nothing before it waits, folded or open; one still out of reach keeps all it holds waiting.
  let held = 0
  const sections = groups?.map((group) => {
    const open = !folded.has(group.kind)
    const reached = held === 0
    const rows = open ? group.rows.slice(0, room) : []
    room -= rows.length
    if (open || !reached) held += group.rows.length - rows.length
    return { group, open, reached, rows }
  })
  // The same for the folders of the tree: a folder's head shows once nothing before it waits.
  const branches = tree?.map((branch) => {
    const reached = held === 0
    const rows = branch.rows.slice(0, room)
    room -= rows.length
    held += branch.rows.length - rows.length
    return { ...branch, reached, rows }
  })
  // The rows as they stand on screen, for the arrow keys: a folded kind's or folder's are passed over, and so is what is not drawn yet.
  const walkable = branches ? branches.flatMap((branch) => branch.rows.flatMap((entry) => (entry.kind === 'file' ? [entry.sample] : []))) : sections ? sections.flatMap((section) => section.rows) : visible.slice(0, drawn)
  const waiting = branches || sections ? held : visible.length - walkable.length
  const rest = useRef<HTMLButtonElement>(null)
  useDrawAhead(list, rest, waiting > 0, drawn, drawMore)
  // Another pack, tab, search, chip or kind is another list: it starts from its top.
  useEffect(() => {
    if (list.current) list.current.scrollTop = 0
  }, [soundPack, tab, filter, scope, narrowed])
  const listKeys = useListKeys({
    container: list,
    rows: walkable,
    keyOf: (sample: SampleItem) => String(sample.id),
    current: brushSampleId === null ? null : String(brushSampleId),
    // Walking the list is not picking each one to paint with: Recent is left alone.
    onMove: (sample) => { onPickBrush(sample); if (previewMode && enabled) onPlay(sample) },
    // End is the last row there is, drawn yet or not: what waits is drawn first, so the row is there to be shown.
    onEnd: () => { if (waiting > 0) drawMore(visible.length + held); const all = tree ? tree.flatMap((branch) => branch.rows.flatMap((entry) => (entry.kind === 'file' ? [entry.sample] : []))) : sections ? sections.flatMap(({ group, open }) => (open ? group.rows : [])) : visible; return all[all.length - 1] },
    // The walk never waits on the view to draw what comes next: near the last drawn row a whole lot more is drawn.
    onNearEnd: () => { if (waiting > 0) drawMore(ROWS_AT_A_TIME) },
    onToggle: (sample) => {
      if (!enabled) return
      // Whatever sounds is stopped, the brush or one started from its play cell; in silence the brush plays.
      if (playingSampleId !== null || readingSampleId !== null) return onStop()
      if (!sample) return
      if (brushSampleId !== sample.id) onPickBrush(sample)
      onPlay(sample)
    },
    // The row of the play cell the focus is on, else the brush: a play cell picks its row, so the brush is also the sound last heard.
    // One that could not be read has nothing to lay.
    onEnter: onLayAcross && ((sample) => {
      if (!sample || sampleFaults.has(sample.id)) return
      prefs.noteRecent(sampleKey(sample.id, sample.name))
      onLayAcross(sample)
    }),
  })
  // From the search field into the list: the keys are the list's, on the brush where the search left it in, else on the best match.
  function intoList() {
    listKeys.into()
    const first = walkable[0]
    if (first && !walkable.some((sample) => sample.id === brushSampleId)) { onPickBrush(first); if (previewMode && enabled) onPlay(first) }
  }
  // The row painting is done with, when this list has it: the footer says what it is.
  const brush = brushSampleId === null ? undefined : activeList.find((sample) => sample.id === brushSampleId)
  // The sound the preview position is of: the one that sounds or is being read, else the brush, whichever source lists it.
  const heardId = playingSampleId ?? readingSampleId ?? brushSampleId
  const heard = useMemo(() => {
    if (heardId === null) return undefined
    for (const listed of [activeList, factorySamples, madeSamples ?? NO_FACTORY_SAMPLES, samples, takes ?? NO_TAKES, localSamples]) {
      const found = listed.find((sample) => sample.id === heardId)
      if (found) return found
    }
    return undefined
  }, [heardId, activeList, factorySamples, madeSamples, samples, takes, localSamples])

  function upload(e: FormEvent) {
    e.preventDefault()
    const { name, audio_file: file } = data
    if (!file) return
    // No library, or one with no server behind it, which is what a page with no server is handed.
    if (!library || library.state === 'no-server') return setUploadError(LIBRARY_UNAVAILABLE['no-server'])
    setUploadError(null)
    // The library says why it refused a file (`library.error`); a file it took leaves the row empty for the next.
    void library.add(name.trim(), file).then(
      () => { setUpload({ name: '', audio_file: null }); if (fileInput.current) fileInput.current.value = '' },
      () => {},
    )
  }
  function onDragStart(event: DragEvent<HTMLLIElement>, sample: SampleItem) {
    setSampleDragData(event.dataTransfer, { sampleId: sample.id, name: sample.name, url: sample.url })
    if (!onDragChange) return
    hideDragImage(event.dataTransfer)
    onDragChange({ sample, durationSec: describe(sample).durationSec ?? null })
  }
  async function addLocalFolder() {
    if (!localFolders) return
    // Where a file input is the way, it is opened in the press itself: a browser opens one only then.
    if (localFolders.way === 'file-input') { localFileInput.current?.click(); return }
    // A folder picker that never appeared leaves the file input.
    if ((await localFolders.add()) === 'input') localFileInput.current?.click()
  }

  // What a row's presses do, as the pane is now: a row that was not drawn again (SteadyRow) still acts on this.
  // The second press of a double press opens the effects of the row the first was on: that press makes it the brush, and the foot then opens over the last rows in sight.
  const doublePress = useDoublePress<SampleItem>((sample) => String(sample.id), (sample) => onOpenChain?.(sample), sampleRowPressed)
  // The mouse resting on a sound's row plays it after a short wait, which a line along the row shows; a click or the mouse moving off calls it off.
  const hoverPlay = useHoverPlay({
    rowSelector: '[data-testid="sample-row"]',
    enabled: enabled && mode !== 'visuals',
    busy: (key) => key === String(playingSampleId) || key === String(readingSampleId) || [...sampleFaults.keys()].some((id) => String(id) === key),
    onPlay: (key) => {
      const sample = walkable.find((one) => String(one.id) === key)
      if (sample) act.current.onPlay(sample)
    },
  })
  const act = useRef({ onGrab, onDragStart, onDragChange, onPickBrush, onPlay, onStop, onOpenChain, onRowMenu, prefs, began: doublePress.began })
  act.current = { onGrab, onDragStart, onDragChange, onPickBrush, onPlay, onStop, onOpenChain, onRowMenu, prefs, began: doublePress.began }

  // The menu key, or Shift+F10, with the keys on the list: the focus is the list's own and not a row's, so the list
  // is asked for a menu. It is the picked row's, the brush's, at that row where it is drawn. A pointer's right-click
  // has its row (the handler there); one on the list's empty part is the browser's.
  const pickedRow = useRef({ walkable, brushSampleId })
  pickedRow.current = { walkable, brushSampleId }
  useEffect(() => {
    const pane = list.current
    if (!pane) return
    const onMenuKey = (event: MouseEvent) => {
      const { onRowMenu } = act.current
      if (!onRowMenu || event.button === 2 || (event as Partial<PointerEvent>).pointerType === 'touch') return
      if ((event.target as Element).closest('[data-testid="sample-row"]')) return
      const picked = pickedRow.current.walkable.find((sample) => sample.id === pickedRow.current.brushSampleId)
      if (!picked) return
      event.preventDefault()
      const box = (pane.querySelector(`[data-row-key="${picked.id}"]`) ?? pane).getBoundingClientRect()
      onRowMenu(picked, { x: box.left + 24, y: Math.min(box.bottom, box.top + 20) })
    }
    pane.addEventListener('contextmenu', onMenuKey)
    return () => pane.removeEventListener('contextmenu', onMenuKey)
    // The list is in the page only while the samples show.
  }, [mode])

  /** What is known of a sample now: decoded, or for a factory or made sound from its recipe. */
  function describe(sample: SampleItem) {
    const info = sampleInfo.get(sample.id)
    const described = tab === 'factory' || tab === 'made' ? describedById.get(sample.id) : undefined
    const take = tab === 'takes' ? takeById.get(sample.id) : undefined
    return {
      described,
      take,
      // What the sound was made as comes first, as its group has it: what is heard in it once it is read may be another kind.
      kind: described?.kind ?? info?.analysis?.kind,
      // The tempo found in it; a sound that keeps time has the piece's, and the row says none.
      bpm: shownBpm(sample.id, info?.analysis?.tempo),
      durationSec: info?.durationSec ?? described?.durationSec ?? take?.durationSec,
    }
  }

  /** A sample's row. In the tree it stands a step in for each folder it is under, and goes by its own name without theirs. */
  function row(sample: SampleItem, inTree?: Pick<TreeRow, 'depth' | 'label'>) {
    const playing = playingSampleId === sample.id
    const reading = readingSampleId === sample.id
    const isBrush = brushSampleId === sample.id
    // The dot is for the brush and for what is painted. A row only walked past
    // with the arrows was given a colour too, and keeps it, but does not show it.
    const colour = isBrush || !inPiece || inPiece.has(sample.id) ? brushColours.get(sample.id) : undefined
    const { described: factory, take, kind, bpm, durationSec } = describe(sample)
    const takeInUse = take !== undefined && takesInUse.has(sample.id)
    // Why it has no audio, when it was tried and could not be read.
    const fault = sampleFaults.get(sample.id)
    // What the row shows beside the name, in the order it shows it.
    // The colours its file is tagged with on the Mac, where the desktop app reads them.
    const tagged = tags?.get(sample.id)
    const dots = tagDots(tagged)
    // A stroke of it can be played a way (stroke-pass-marks.ts): the pip a stroke shows its passes with, beside its kind.
    const moves = soundCanMove(sample.id)
    const marks = [kind && `its kind (${soundKindLabel(kind, sample.id)})`, moves && PASS_PIP_WORDS, dots.length > 0 && `the tags its file has on this Mac (${tagsInShort(tagged)})`, bpm != null && 'its tempo in BPM', durationSec != null && 'its length', colour && 'a dot in its colour on the field'].filter(Boolean).join(', ')
    const heard = previewMode && enabled
    const click = isBrush
      ? `The brush now, marked by the bar at its left: the strokes you paint play it, and so does a granular synth or sampler on Keys.${heard ? ' Play on click is on, so a click plays it.' : ''}`
      : `Makes this sound the brush and switches to the paint tool, so the strokes you paint play it.${heard ? ' Play on click is on, so the click plays it too.' : ''}`
    return (
      <li
        key={`${tab}-${sample.id}`}
        draggable
        // A press on the row itself, not on one of its buttons, may become a drag.
        onPointerDown={(event) => { if (event.button === 0 && !(event.target as HTMLElement).closest('button')) act.current.onGrab?.(sample) }}
        onDragStart={(event) => act.current.onDragStart(event, sample)}
        onDragEnd={() => act.current.onDragChange?.(null)}
        onClick={(event) => { act.current.began(sample, event.detail); act.current.prefs.noteRecent(sampleKey(sample.id, sample.name)); act.current.onPickBrush(sample); if (previewMode && enabled) act.current.onPlay(sample) }}
        // On the row itself, not on one of its buttons: the click before it made the sound the brush.
        onDoubleClick={(event) => { if (!(event.target as HTMLElement).closest('button')) act.current.onOpenChain?.(sample) }}
        // A right-click on the row opens its menu where the pointer is; the menu key, which has no place, opens it at the row.
        // A finger that rests on a row is carrying it, so its long press is left as it was.
        onContextMenu={(event) => {
          const { onRowMenu } = act.current
          if (!onRowMenu || (event.nativeEvent as Partial<PointerEvent>).pointerType === 'touch') return
          event.preventDefault()
          const box = event.currentTarget.getBoundingClientRect()
          onRowMenu(sample, event.clientX === 0 && event.clientY === 0 ? { x: box.left + 24, y: box.bottom } : { x: event.clientX, y: event.clientY })
        }}
        aria-current={isBrush ? 'true' : undefined}
        title={fault ?? (factory ? `${factory.description} Click to paint with it, or drag it onto the field.`.trim() : 'Click to paint with this sample, or drag it onto the field')}
        className={`group relative flex h-5 cursor-pointer items-stretch border-b border-al-line text-[11px] text-al-text ${isBrush ? LOADED_ROW : 'hover:bg-al-raised'}`}
        data-testid="sample-row"
        data-row-key={sample.id}
        data-warm={warmTarget('sample', sample.id)}
        data-unreadable={fault ? '' : undefined}
        {...(fault
          ? infoProps('Cannot be read', infoText(fault, 'It stays listed so you can see why it is silent. Its play cell tries to read it again.'))
          : infoProps(ROW_TITLES[tab], infoText(`${click} Drag it onto the field to lay one stroke there: it shows as that stroke while you carry it. Let go just beside the field, it lands at the nearest place: left of the start is the start.${onLayAcross ? (endsInTime(sample.id) ? ' Return lays it once, from the start of the piece: it keeps time and ends, so no stroke plays it twice.' : ' Return lays it across the whole piece, on the first rows free the whole way; with none free it lays nothing.') : ''}${onOpenChain ? ' A double-click opens its effects in the bottom bar.' : ''}${onRowMenu ? ` A right-click opens its menu: ${rowMenuHolds(remote !== null)}.` : ''}`, marks && `On the row: ${marks}.`)))}
      >
        <PlayCell playing={playing} rendering={reading} disabled={!enabled} onClick={() => { if (playing || reading) act.current.onStop(); else { /* What is heard is what is picked: the arrows go on from this row. */ if (!isBrush) act.current.onPickBrush(sample); act.current.onPlay(sample) } }} label={playing || reading ? 'Stop' : 'Play'} testId="sample-play" info={!enabled ? 'Cannot play while sound is off or another sound is loading. Sound turns on with your first click on the page.' : fault && !reading ? 'Tries to read this sound again. It has no audio now, and the row says why.' : reading ? 'The sound is being read and plays as soon as it is there. A press calls it off.' : playing ? 'Stops this sound. The field plays on as it was.' : `Plays this sound once${isBrush ? '' : ' and picks its row, so it is the brush and the arrow keys go on from it'}. Anything else being auditioned stops.${onLayAcross ? ' Return then lays the sound you heard across the piece.' : ''}`} />
        <span className="flex min-w-0 flex-1 items-center gap-1.5 px-1.5" style={inTree && inTree.depth > 0 ? { paddingInlineStart: ROW_INSET_PX + inTree.depth * TREE_STEP_PX } : undefined}>
          {kind && <SoundIcon kind={kind} label={soundKindLabel(kind, sample.id)} className={`shrink-0 text-al-muted ${familyHueClass(sample.id)}`} />}
          {moves && <span aria-hidden="true" className="al-passpip" data-testid="sample-pass-pip" />}
          <span className={`min-w-0 flex-1 truncate ${fault ? 'text-al-dim' : ''}`} data-depth={inTree?.depth}><Matched text={inTree?.label ?? sample.name} query={filter} /></span>
          {dots.length > 0 && (
            <span className="al-filetags" role="img" aria-label={`Tagged ${tagsLine(tagged)}`} title={`Tagged on this Mac: ${tagsLine(tagged)}`} data-testid="sample-tags">
              {dots.map((dot) => <span key={dot} className="al-filetag" data-colour={dot} />)}
            </span>
          )}
          {fault && <span className="shrink-0 font-mono text-[9px] text-al-danger" data-testid="sample-unreadable">unreadable</span>}
          {bpm != null && <span className="al-list__aside al-list__aside--yields shrink-0 font-mono text-[9px] text-al-muted">{bpm}</span>}
          {durationSec != null && <span className={`al-list__aside shrink-0 font-mono text-[9px] ${isBrush ? 'text-al-muted' : 'text-al-dim'}`}>{formatLength(durationSec)}</span>}
          {/* The brush dot: its place is kept, and filled once the sound has a colour on the field. */}
          <span
            aria-hidden="true"
            className="size-2 shrink-0 rounded-full"
            style={colour ? { background: `var(--lm-brush-${colour})` } : undefined}
            data-testid={colour ? 'sample-dot' : undefined}
          />
        </span>
        <span className="al-bar flex h-full shrink-0">
          <StarCell on={starred.has(sampleKey(sample.id, sample.name))} onToggle={() => act.current.prefs.toggleStar(sampleKey(sample.id, sample.name))} name={sample.name} testId="sample-star" />
          {onRowMenu && (
            // A finger that rests on a row is carrying it and has no right-click: this cell is its way to the row's menu. A pointer has the right-click, and no cell.
            <button
              type="button"
              onClick={(event) => {
                event.stopPropagation()
                const box = event.currentTarget.getBoundingClientRect()
                act.current.onRowMenu?.(sample, { x: box.left, y: box.bottom })
              }}
              aria-haspopup="menu"
              aria-label={`Menu of ${sample.name}`}
              title="The menu of this sound"
              className="al-cell hidden w-5 border-l border-r-0 pointer-coarse:inline-flex"
              data-testid="sample-more"
              {...infoProps('Menu', `Opens the menu of this sound, as a right-click on its row does: Paint with it, Open its effects, ${rowMenuHolds(remote !== null)}.`)}
            >
              ⋯
            </button>
          )}
          {tab === 'made' && generate?.generated.has(sample.id) && (
            <button type="button" disabled={generate.busy !== null} title="Another: a new sound of this kind on the same chord, in its place. Its strokes play the new one." onClick={(event) => { event.stopPropagation(); generate.onAnother(sample) }} aria-label={`Another in place of ${sample.name}`} className={`al-cell w-5 border-l border-r-0 ${generate.busy === sample.id ? 'al-cell--on' : 'al-on-hover'}`} data-testid="made-another" {...infoProps('Another', generate.busy !== null ? 'Held while a sound is being made.' : 'Makes another sound of the same kind on the same chord, from a new seed, and puts it in the place of this one. Strokes painted with this one play the new one.')}>↻</button>
          )}
          {tab === 'made' && onDeleteMade && (
            <button type="button" disabled={madeInUse?.has(sample.id)} title={madeInUse?.has(sample.id) ? 'In use: remove its strokes, and any sound made from it, first' : 'Delete this sound'} onClick={(event) => { event.stopPropagation(); twoPresses.press(`made:${sample.id}`, () => onDeleteMade(sample)) }} aria-label={twoPresses.armed === `made:${sample.id}` ? `Delete ${sample.name}: press again` : `Delete ${sample.name}`} className={`al-cell w-5 border-l border-r-0 al-on-hover hover:text-al-danger ${twoPresses.armed === `made:${sample.id}` ? 'al-cell--armed' : ''}`} data-testid="made-delete" {...infoProps('Delete sound', madeInUse?.has(sample.id) ? 'Held while this sound is in use. Remove its strokes from the field, and delete any sound made from it, and it can go.' : infoText('Deletes this made sound and its recipe for good. Undo does not bring it back.', TWO_PRESSES_INFO))}>×</button>
          )}
          {tab === 'library' && library?.state === 'ready' && (
            <button type="button" disabled={library.busy} onClick={(event) => { event.stopPropagation(); twoPresses.press(`library:${sample.id}`, () => void library.remove(sample.id).catch(() => {})) }} aria-label={twoPresses.armed === `library:${sample.id}` ? `Delete ${sample.name}: press again` : `Delete ${sample.name}`} className={`al-cell w-5 border-l border-r-0 al-on-hover hover:text-al-danger ${twoPresses.armed === `library:${sample.id}` ? 'al-cell--armed' : ''}`} data-testid="library-delete" {...infoProps('Delete sample', infoText('Deletes this sample from your library for good, on the website and in the desktop app alike. Strokes painted with it stay on the field and fall silent.', TWO_PRESSES_INFO))}>×</button>
          )}
          {take && onSaveTake && (
            <button type="button" onClick={(event) => { event.stopPropagation(); onSaveTake(sample) }} aria-label={`Save ${sample.name} as a WAV file`} title="Save this take as a WAV file" className="al-cell w-5 border-l border-r-0 al-on-hover" data-testid="take-save" {...infoProps('Save take', 'Saves this take as a WAV file in your downloads, as it was recorded. Takes live in this browser only, so a file is how one leaves it.')}>↓</button>
          )}
          {take && onDeleteTake && (
            <button type="button" disabled={takeInUse} onClick={(event) => { event.stopPropagation(); twoPresses.press(`take:${sample.id}`, () => onDeleteTake(sample)) }} aria-label={twoPresses.armed === `take:${sample.id}` ? `Delete ${sample.name}: press again` : `Delete ${sample.name}`} title={takeInUse ? 'In use: remove its strokes, and any sound made from it, first' : 'Delete this take'} className={`al-cell w-5 border-l border-r-0 al-on-hover hover:text-al-danger ${twoPresses.armed === `take:${sample.id}` ? 'al-cell--armed' : ''}`} data-testid="take-delete" {...infoProps('Delete take', takeInUse ? 'Held while this take is in use. Remove its strokes from the field, and delete any sound made from it, and it can go.' : infoText('Deletes this take from this browser for good. Save it as a WAV file first to keep a copy.', TWO_PRESSES_INFO))}>×</button>
          )}
        </span>
        {playing && <ProgressLine key={playingFrom.turn} durationSec={durationSec} fromSec={playingFrom.sec} />}
      </li>
    )
  }

  /** A folder inside a folder, as a row of the tree: a press opens it and folds it. */
  function folderRow(entry: Extract<TreeRow, { kind: 'folder' }>) {
    return (
      <li key={entry.key} className="flex h-5 items-stretch text-[11px] text-al-muted hover:bg-al-raised" data-testid="local-subfolder" data-depth={entry.depth}>
        <button
          type="button"
          onClick={() => turn(entry.key)}
          aria-expanded={entry.open}
          className="flex min-w-0 flex-1 items-center text-left hover:text-al-text"
          style={entry.depth > 0 ? { paddingInlineStart: entry.depth * TREE_STEP_PX } : undefined}
          data-testid="local-subfolder-fold"
          {...infoProps('Folder', entry.open ? `Folds ${entry.label} away under its row. The number counts the audio files in it and in its folders.` : `Opens ${entry.label} to show the folders and audio files in it. The number counts the audio files in it and in its folders.`)}
        >
          <span className="flex w-5 shrink-0 items-center justify-center">
            <svg viewBox="0 0 8 8" width="7" height="7" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.2">
              <path d={entry.open ? 'M1 2.5L4 5.5L7 2.5' : 'M2.5 1L5.5 4L2.5 7'} />
            </svg>
          </span>
          <span className="min-w-0 flex-1 truncate pl-1.5 pr-1">{entry.label}</span>
          <span className="shrink-0 px-1.5 font-mono text-[9px] text-al-dim" data-testid="local-subfolder-count">{entry.count}</span>
        </button>
      </li>
    )
  }

  /** The head of a folder of the tree: its name, how much it holds, and what can be done with the folder itself. */
  function folderHead(folder: LocalFolderView, open: boolean, count: number) {
    if (!localFolders) return null
    const label = folderLabel(folder)
    const { way, kept } = localFolders
    // A folder that waits to be allowed is asked for by a press on its head: the head has nothing to fold yet.
    const asks = folder.asks
    return (
      <div className="group sticky top-0 z-10 flex h-5 items-stretch border-b border-al-border bg-al-panel text-[10px] text-al-muted" data-pinned-head="" data-testid="local-folder-head">
        <h3 className="flex min-w-0 flex-1 font-normal">
          <button
            type="button"
            onClick={() => (asks ? localFolders.allow(folder.id) : turn(folder.id))}
            aria-expanded={open}
            title={folder.path ?? undefined}
            className="flex min-w-0 flex-1 items-center gap-1.5 pl-1.5 text-left uppercase tracking-wide hover:text-al-text"
            data-testid="local-folder-fold"
            {...infoProps(label, infoText(asks ? 'Asks the browser to let the page read this folder again; the browser then asks you.' : open ? 'Folds this folder away under its head. The number counts its audio files, folded or not.' : 'Opens this folder again to show what is in it. The number counts its audio files, folded or not.', folderInfo(folder, way, kept)))}
          >
            <svg viewBox="0 0 8 8" width="7" height="7" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.2" className="shrink-0">
              <path d={open ? 'M1 2.5L4 5.5L7 2.5' : 'M2.5 1L5.5 4L2.5 7'} />
            </svg>
            <span className="truncate">{label}</span>
            {/* The voice memos folder goes by what it is for: the name of the folder picked for it stands beside that. */}
            {folder.kind === 'memos' && folder.name && <span className="min-w-0 truncate normal-case tracking-normal text-al-dim" data-testid="local-folder-name">{folder.name}</span>}
          </button>
        </h3>
        {folder.kind === 'memos' && folder.name === null && !folder.reading && localFolders.chooseMemos && (
          <button type="button" onClick={localFolders.chooseMemos} className="al-cell border-l border-r-0 px-1.5" title="Pick the folder your voice memos are recorded into" data-testid="local-folder-choose" {...infoProps('Choose folder', 'Shows the system’s folder panel. The folder you pick there is watched from then on, and its recordings are listed here, the newest first. On a Mac the panel starts in the folder Voice Memos records into, when it is there.')}>Choose…</button>
        )}
        {asks && (
          <button type="button" onClick={() => localFolders.allow(folder.id)} className="al-cell border-l border-r-0 px-1.5" title="Let the page read this folder again" data-testid="local-folder-allow" {...infoProps('Allow', 'Asks the browser to let the page read this folder again. The browser asks you, and where it offers to allow it on every visit, that is the last time it asks.')}>Allow</button>
        )}
        {folder.again && !asks && (
          <button type="button" onClick={() => localFolders.look(folder.id)} disabled={folder.reading} aria-label={`Read ${label} again`} title="Read this folder again" className="al-cell w-5 border-l border-r-0 al-on-hover" data-testid="local-folder-look" {...infoProps('Read again', 'Reads this folder again now, so files added to it since show up and files taken out of it leave the list. A browser is not told when a folder changes.')}>↻</button>
        )}
        {folder.kind === 'added' && (
          <button type="button" onClick={() => twoPresses.press(`folder:${folder.id}`, () => localFolders.remove(folder.id))} aria-label={twoPresses.armed === `folder:${folder.id}` ? `Take ${label} off the list: press again` : `Take ${label} off the list`} title="Take this folder off the list; nothing in it is touched" className={`al-cell w-5 border-l border-r-0 al-on-hover hover:text-al-danger ${twoPresses.armed === `folder:${folder.id}` ? 'al-cell--armed' : ''}`} data-testid="local-folder-remove" {...infoProps('Remove folder', 'Takes this folder off the list and forgets it. Nothing in the folder is touched and no file is deleted. Strokes painted with its files stay and fall silent until it is added again. On a touch screen it asks for a second press.')}>×</button>
        )}
        <span className="flex shrink-0 items-center px-1.5 font-mono text-[9px] text-al-dim" data-testid="group-count">{count}</span>
      </div>
    )
  }

  /**
   * A row of the list. A factory row is drawn again only when what it shows
   * has changed: there may be thousands, and one starting to play is not a
   * reason to draw them all. Everything `row` reads for one is named here.
   */
  function listed(sample: SampleItem) {
    if (tab !== 'factory') return row(sample)
    const { described, kind, bpm, durationSec } = describe(sample)
    const isBrush = brushSampleId === sample.id
    const colour = isBrush || !inPiece || inPiece.has(sample.id) ? brushColours.get(sample.id) : undefined
    // Where it was started is the row's to show only while it sounds: a jump in one sound draws no other row again.
    const shows = [sample.name, sample.url, playingSampleId === sample.id && `${playingFrom.turn} ${playingFrom.sec}`, readingSampleId === sample.id, isBrush, colour, kind, bpm, durationSec, described?.description, sampleFaults.get(sample.id), enabled, previewMode, filter, starred.has(sampleKey(sample.id, sample.name)), onLayAcross !== undefined, onOpenChain !== undefined, onRowMenu !== undefined, remote !== null].join('\u0001')
    return <SteadyRow key={sample.id} shows={shows} draw={() => row(sample)} />
  }

  const tabClass = (active: boolean) => `al-cell flex-1 ${active ? 'al-cell--on' : ''}`
  // Where the samples come from: the sources there are, in the order they are named.
  const sources: ChoiceOption<BrowserTab>[] = [
    ...(factorySamples.length > 0 ? [{ value: 'factory' as const, label: 'Factory', props: { 'data-testid': 'browser-tab-factory', ...infoProps('Factory', TAB_INFO.factory) } }] : []),
    ...(madeSamples ? [{ value: 'made' as const, label: 'Made', props: { 'data-testid': 'browser-tab-made', ...infoProps('Made', TAB_INFO.made) } }] : []),
    { value: 'library', label: 'Library', props: { 'data-testid': 'browser-tab-library', ...infoProps('Library', TAB_INFO.library) } },
    { value: 'local', label: 'Local', props: { 'data-testid': 'browser-tab-local', ...infoProps('Local', infoText(TAB_INFO.local, localFolders && localTabInfo(localFolders.way, localFolders.kept, localFolders.folders.some((folder) => folder.kind === 'memos')))) } },
    ...(takes ? [{ value: 'takes' as const, label: <>Takes{takes.length > 0 && <> <Tally>{takes.length}</Tally></>}</>, props: { title: 'What you recorded from the live input', 'data-testid': 'browser-tab-takes', ...infoProps('Takes', `${TAB_INFO.takes}${takes.length > 0 ? ' The number counts them.' : ''}`) } }] : []),
  ]

  return (
    <aside ref={holdDrawerFoot} className={`workstation-region lm-pane al-browser flex flex-col border-r border-al-border bg-al-panel ${className}`} style={style} data-testid="sample-browser" data-mode={mode} aria-label="Browser" {...infoProps('Browser', MODE_INFO[mode].pane)}>
      {(presets || chains || effects || visuals || pieces) && (
        <div className="al-bar flex h-5 shrink-0 border-b border-al-rule" role="tablist" aria-label="Browser">
          {BROWSER_MODES.filter(({ id }) => (id !== 'effects' || effects) && (id !== 'visuals' || visuals) && (id !== 'pieces' || pieces)).map(({ id, label }, index, modes) => (
            <button key={id} type="button" role="tab" aria-selected={mode === id} onClick={() => setMode(id)} className={`${tabClass(mode === id)} ${index === modes.length - 1 ? 'border-r-0' : ''}`} data-testid={`browser-mode-${id}`} {...infoProps(label, MODE_INFO[id].tab)}>{label}</button>
          ))}
        </div>
      )}
      {mode === 'presets' && presets}
      {mode === 'chains' && chains}
      {mode === 'effects' && effects}
      {mode === 'visuals' && visuals}
      {mode === 'pieces' && pieces}
      {mode === 'samples' && (<>
      <div className="al-head shrink-0" data-testid="sample-head">
        <SearchRow value={filter} onChange={setFilter} placeholder={`Search ${countOf(activeList.length, 'sample')}`} shown={visible.length} total={activeList.length} label="Search samples" testId="sample-filter" countTestId="sample-count" info="Finds samples in this list by a word of their name, their kind or what they are made of; a factory bass, drum loop or glitch loop by Bass, Drums or Glitch too. Folded groups open while something is typed." onInto={intoList} previewMode={previewMode} onPreviewModeChange={onPreviewModeChange} />
        <Group name="From" note={<span data-testid="source-holds">{SOURCE_HOLDS[tab]}</span>}>
          <Choice wrap label="Browser source" value={tab} onChange={setTab} options={sources} />
          {tab === 'factory' && soundPacks.length > 0 && <SoundPackBar packs={soundPacks} value={soundPack} onChange={chooseSoundPack} bankCount={bankCount} waiting={packsWaiting} onFetch={onFetchSoundPacks} />}
          {remote ? (
            // The rows that make, upload and open a sound are the main station's to work: one line says so in their place. Takes had none.
            tab === 'takes' ? null : (
              <Hint className="al-head__line" data-testid="sounds-on-main" {...infoProps('Sounds', switchedOffInfo('sounds', remote.main))}>{switchedOffLine('sounds', remote.main)}</Hint>
            )
          ) : tab === 'takes' ? (
            takesPersistent ? null : (
              <Hint className="al-head__line al-head__line--alarm" data-testid="takes-not-kept" {...infoProps('Takes not kept', 'The browser has refused the page its storage, or it is full, so takes are gone once the page closes. Save the ones you want as WAV files with the arrow on their rows.')}>This browser is not keeping takes: they last until the page closes.</Hint>
            )
          ) : tab === 'library' && library?.state === 'signed-out' ? (
            <Hint className="al-head__line" data-testid="library-signed-out" {...infoProps('Library', 'Your library is kept in your account, so it is the same list on the website and in the desktop app. Nobody is signed in here: sign in, and its sounds are listed and a file can be added.')}>{LIBRARY_UNAVAILABLE['signed-out']}</Hint>
          ) : tab === 'library' ? (
            <form onSubmit={upload} className="al-head__bar" data-testid="sample-upload-form" {...infoProps('Upload', 'Adds an audio file from this computer to your library, which is kept in your account: name it, choose the file, then press Upload. It is then in the desktop app and on the website alike. A red line under the row says why an upload or a delete was refused.')}>
              <div className="al-bar flex h-5">
                <input type="text" placeholder="Name" value={data.name} onChange={(e) => setUpload((upload) => ({ ...upload, name: e.target.value }))} className="al-field min-w-0 flex-1 border-r border-al-border" aria-label="Sample name" {...infoProps('Sample name', 'What the uploaded sample is called in your library. Left empty, it takes the name of the file.')} />
                <label className="al-cell w-10 cursor-pointer" title={data.audio_file?.name ?? 'Choose an audio file'} {...infoProps('File', data.audio_file ? `Chosen for upload: ${data.audio_file.name}. A click chooses another file.` : 'Chooses the audio file to upload: WAV, MP3, M4A, FLAC, OGG or AIFF, up to 50 MB.')}>
                  <span className="truncate">{data.audio_file ? data.audio_file.name : 'File'}</span>
                  <input ref={fileInput} type="file" accept="audio/*" onChange={(e) => { const file = e.target.files?.[0] ?? null; setUpload((upload) => ({ ...upload, audio_file: file })) }} className="sr-only" />
                </label>
                <button type="submit" disabled={processing || !data.audio_file} className={`al-cell w-[60px] border-r-0 ${data.audio_file ? 'al-cell--on' : ''}`} {...infoProps('Upload', processing ? 'Sending the file to your library now.' : data.audio_file ? 'Sends the chosen file to your library on the server. It is then listed below, ready to paint with.' : 'Waits for a file: choose one with File, and Upload sends it to your library on the server.')}>Upload</button>
              </div>
              {(uploadError ?? library?.error) && <p className="px-1.5 text-[10px] leading-5 text-al-danger" role="alert" data-testid="library-error">{uploadError ?? library?.error}</p>}
            </form>
          ) : tab === 'local' && localFolders ? (
            <div className="al-head__local" data-testid="local-folder-controls" {...infoProps('Local folders', 'Lists audio files straight from this computer, without uploading them. A red line under the row says why a folder could not be added; a folder that cannot be read says so under its head, and a file that cannot be decoded on its own row.')}>
              <div className="al-head__row">
                <PlainAction onClick={() => void addLocalFolder()} disabled={localFolders.busy} data-testid="add-local-folder" {...infoProps(localFolders.way === 'file-input' ? 'Add files' : 'Add folder', localFolders.busy ? 'A folder is being added. Its audio files are listed when it has been read.' : addFolderInfo(localFolders.way, localFolders.kept))}>
                  {localFolders.busy ? 'Adding…' : localFolders.way === 'file-input' ? 'Add files' : 'Add folder'}
                </PlainAction>
                <PlainAction onClick={() => setMintOpen((v) => !v)} data-testid="mint-stem-toggle" {...infoProps('Mint stem', 'Generates a copyright-clean ABC-Remixer + VSL Special Edition stem on the fly (with VSL room mixer perspective) and reloads this Local folder.')}>
                  {mintOpen ? 'Mint stem ▴' : 'Mint stem ▾'}
                </PlainAction>
                {!localFolders.kept && <Hint className="al-head__folder" data-testid="local-folders-kept" {...infoProps('Not kept', localFolders.way === 'file-input' ? 'This browser hands the page the files of a folder and not the folder, so there is nothing to keep: what is added here is listed until the page closes. The desktop app, and a browser with a folder picker, keep a folder listed.' : 'This browser has refused the page its storage, so a folder added here is listed until the page closes.')}>Listed until the page closes</Hint>}
              </div>
              {mintOpen && <NewmanMintDrawer open={mintOpen} agentHost={agentHost} onClose={() => setMintOpen(false)} onMinted={() => { for (const f of localFolders.folders) if (f.kind === 'added') localFolders.look(f.id) }} />}
              <input ref={localFileInput} type="file" accept="audio/*" multiple className="hidden" data-testid="local-file-input" {...infoProps('Add files', 'The file picker of this computer, which the button above opens.')} {...({ webkitdirectory: '', directory: '' } as Record<string, string>)} onChange={(e) => { if (e.target.files && e.target.files.length > 0) { localFolders.addFiles(Array.from(e.target.files)); setTab('local') } e.target.value = '' }} />
              {localFolders.note && <Hint className="al-head__line al-head__line--alarm" role="alert" data-testid="local-folders-note">{localFolders.note}</Hint>}
            </div>
          ) : null}
        </Group>
        <Group name="Show only" note={kinds && kinds.length > 1 ? 'Press a kind to see it alone' : colours.length > 0 ? 'Press a colour to see it alone' : undefined}>
          <Choice
            wrap
            label="Which samples show"
            value={scope}
            onChange={setChosen}
            data-testid="sample-scope"
            options={chips.map(({ id, label, count, title, empty }) => ({
              value: id,
              label: <>{label} <Tally data-testid="chip-count">{count}</Tally></>,
              disabled: scope !== id && (empty ?? count === 0),
              props: { title, 'data-testid': `sample-scope-${id}`, ...infoProps(label, infoText(`${title}.`, scopeStateInfo(scope === id, count, empty ?? count === 0))) },
            }))}
          />
          {kinds && kinds.length > 1 && (
            <KindChips
              kinds={kinds.map((group) => ({ key: group.kind, label: group.label, count: kindCounts.get(group.kind) ?? 0 }))}
              value={narrowed}
              onChange={(key) => setKind(key as SoundGroup | null)}
              label="Kinds of samples"
              testId="sample-kinds"
              chipTestId={(key) => `sample-kind-${key}`}
              swatch="var(--al-kind)"
            />
          )}
          {colours.length > 0 && (
            <KindChips
              kinds={colours.map(({ colour, count }) => ({ key: colour, label: TAG_COLOUR_LABELS[colour], count }))}
              value={coloured}
              onChange={(key) => setTagColour(key as TagColour | null)}
              label="Tag colours"
              testId="local-tags"
              chipTestId={(key) => `local-tag-${key}`}
              swatch="var(--al-filetag)"
              noun={TAG_NOUN}
            />
          )}
        </Group>
        {!remote && generate && (tab === 'factory' || tab === 'made') ? (
          <Offer
            name="Make a new sound"
            data-testid="generate"
            // Under Made the frame is always open: making is what that source is for.
            data-folds={tab !== 'factory' ? undefined : makeOpen ? 'open' : 'shut'}
            {...infoProps('Make a new sound', 'Makes a new sound in the key of the piece: press a kind. Each press draws a new seed, so each is another sound; it is kept under Made and becomes the brush. Under Factory, where the pane is not tall, the chord and the kinds wait behind a press on the frame, so the list has their rows.')}
            beside={
              <>
                <span className="al-head__on">
                  <span>on</span>
                  <Dropdown label="Chord of the key" title="The chord of the key a new sound sits on" value={generateChord ?? ''} onChange={(event) => setGenerateChord(event.target.value === '' ? null : Number(event.target.value))} data-testid="generate-chord" {...infoProps('Chord', 'Which chord of the key a new sound sits on. Any chord leaves it to the draw, which lands on the key\'s own chord most often.')}>
                    <option value="">Any chord</option>
                    {generate.chords.map((name, degree) => (
                      <option key={degree} value={degree}>{name}</option>
                    ))}
                  </Dropdown>
                </span>
                {tab === 'factory' && (
                  <button type="button" className="al-head__unfold" aria-expanded={makeOpen} aria-label={makeOpen ? 'Fold Make a new sound away' : 'Show the ways to make a new sound'} title={makeOpen ? 'Fold the chord and the kinds away' : 'Show the chord and the kinds'} onClick={() => setMakeShown(!makeOpen)} data-testid="generate-unfold" {...infoProps('Make a new sound', makeOpen ? 'Folds the chord and the kinds away again, so the list has their row.' : 'Shows the chord and the kinds a new sound is made from. They are folded away where the pane is not tall, so the list has their row.')}>
                    <Chevron />
                  </button>
                )}
              </>
            }
            line={
              <span title="A new sound from a seed, in the key of the piece. Change the key and the generated sounds are made again there." data-testid="generate-key" {...infoProps('Key of new sounds', 'The key of the piece, which new sounds are made in. Set it with Key in the header: generated sounds are made again in the new key, and factory sounds move to it.')}>
                Press a kind for a new one in {generate.keyName}, the key of the piece, kept under Made.
              </span>
            }
          >
            <div className="al-head__makes">
              {GENERATED_KINDS.map((kind) => (
                <PlainAction key={kind} disabled={generate.busy !== null} aria-busy={generate.busy === kind} title={`Generate a ${GENERATED_KIND_LABELS[kind].toLowerCase()}: a new sound each time, kept under Made`} onClick={() => generate.onGenerate(kind, generateChord)} data-testid={`generate-${kind}`} {...infoProps(GENERATED_KIND_LABELS[kind], generate.busy !== null ? 'Held while a sound is being made.' : GENERATE_INFO[kind])}>{GENERATED_KIND_LABELS[kind]}</PlainAction>
              ))}
            </div>
            {generate.error && <Hint className="al-head__line al-head__line--alarm" role="alert" data-testid="generate-error" {...infoProps('Not made', 'Why the last sound could not be made. Nothing was kept; press a kind to try again.')}>{generate.error}</Hint>}
            {/* In words is another way to the same thing, kept in the same place: it stands in the same frame. */}
            {tab === 'made' && make && <div className="al-head__bar">{make}</div>}
          </Offer>
        ) : (
          tab === 'made' && !remote && make && <div className="al-head__bar">{make}</div>
        )}
      </div>
      <div ref={list} {...listKeys.props} {...hoverPlay.props} onKeyDownCapture={hoverPlay.disarm} onClickCapture={(event) => { listKeys.props.onClickCapture(); doublePress.props.onClickCapture(event) }} onDoubleClickCapture={doublePress.props.onDoubleClickCapture} aria-label={`The samples: up and down pick, Space or Shift+Return plays and stops${onLayAcross ? ', Return lays the picked one across the piece' : ''}`} className="al-list min-h-0 flex-1 overflow-y-auto bg-al-sunken" data-testid="sample-keys" data-warm-list="" {...infoProps('Samples', `The samples the search, the chips and the kinds leave. A click on the list gives it the keys: up and down pick a row as the brush, Space or Shift+Return plays and stops it${onLayAcross ? ', Return lays it across the whole piece on the first free rows, or nothing when none are free' : ''}.`)}>
        {branches ? (
          <div data-testid="sample-list" data-tree="">
            {branches.map(({ folder, open, count, reached, rows }) => {
              // A folder the drawn rows have not reached yet waits with them.
              if (!reached) return null
              const line = open ? folderLine(folder) : null
              return (
                <section key={folder.id} aria-label={folderLabel(folder)} data-folder={folder.kind} data-testid="local-folder">
                  {folderHead(folder, open, count)}
                  {line && <p className={`px-1.5 py-1 text-[10px] leading-4 ${line.alarm ? 'text-al-danger' : 'text-al-dim'}`} role={line.alarm ? 'alert' : 'status'} data-testid="local-folder-line">{line.text}</p>}
                  {rows.length > 0 && <ul role="list">{rows.map((entry) => (entry.kind === 'folder' ? folderRow(entry) : row(entry.sample, entry)))}</ul>}
                </section>
              )
            })}
          </div>
        ) : visible.length === 0 ? (
          <p className="px-1.5 py-1 text-[10px] leading-4 text-al-dim" {...(activeList.length === 0 ? (emptyOnRemote ? infoProps(emptyOnRemote.heading, emptyOnRemote.info) : infoProps('Empty list', tab === 'made' ? emptyMadeInfo(madeWays) : tab === 'factory' && packsWaiting ? 'The sounds of this pack have not arrived yet: they are fetched once the page is up. The line under Pack says how that stands.' : EMPTY_LIST_INFO[tab])) : !searching && scope === 'starred' ? infoProps('Nothing starred', 'No sample of this list has a star yet. The star at the end of a row puts it here.') : !searching && scope === 'recent' ? infoProps('Nothing recent', 'No sample of this list has been picked to paint with lately. All shows every one.') : infoProps('No match', 'No sample here has what the search says, under the chip and the kind that are on. Empty the search, or switch to All.'))}>{activeList.length === 0 ? (emptyOnRemote ? emptyOnRemote.text : tab === 'made' ? emptyMadeHint(madeWays) : tab === 'factory' && packsWaiting ? 'Not here yet.' : EMPTY_LIST_HINTS[tab]) : !searching && scope === 'starred' ? 'Nothing starred yet.' : !searching && scope === 'recent' ? 'Nothing picked lately.' : 'No match.'}</p>
        ) : (
          <div data-testid="sample-list">
            {sections ? sections.map(({ group, open, reached, rows }) => {
              // A kind the drawn rows have not reached yet waits with them.
              if (!reached) return null
              return (
                <section key={group.kind} aria-label={group.label} data-group={group.kind}>
                  <GroupHeader label={group.label} count={group.rows.length} open={open} onToggle={() => toggle(group.kind)} testId="sample-group" info={SOUND_FAMILY_INFO[group.kind as SoundFamily] ?? `The factory sounds of one kind: ${group.label}.`} />
                  {open && <ul role="list">{rows.map(listed)}</ul>}
                </section>
              )
            }) : <ul role="list">{walkable.map(listed)}</ul>}
          </div>
        )}
        {waiting > 0 && <RestRow ref={rest} waiting={waiting} plural="samples" onDrawMore={() => drawMore(ROWS_AT_A_TIME)} testId="sample-rest" />}
        {hidden > 0 && <MoreRow count={hidden} where="not in this piece" onShowAll={() => setChosen('all')} testId="sample-more" />}
      </div>
      {brush && (() => {
        const { kind, durationSec, described } = describe(brush)
        // Inside one pack every row is from it: the foot need not say so.
        const from = soundPack === ALL_SOUND_PACKS && described?.pack ? packNames.get(described.pack) : undefined
        // What its group in the list is called: a drum loop's foot says Drums, as its header does.
        const group = tab === 'factory' ? sampleGroupOf(brush, kind) : kind
        const meta = [group && SOUND_GROUP_LABELS[group], durationSec != null && formatLength(durationSec), from].filter(Boolean).join(' · ')
        return (
          <ListFooter testId="sample-footer" press={doublePress.props} infoTitle="Brush" info={`The sound you paint with: its name, its kind (Bass, Drums or Glitch for a factory sound in one of those groups) and its length, and for a sound of a pack which pack. A factory or made sound adds a line on how it sounds, and one that cannot be read a line on why.${onLayAcross ? ' When Return finds no rows free across the whole piece it lays nothing, and the line says so until the field or the brush changes.' : ''}`}>
            <FooterTitle name={brush.name} meta={meta} />
            {layNote ? <p className="shrink-0 border-b border-al-line px-1.5 py-0.5 text-[10px] leading-4 text-al-danger" role="status" title={layNote} data-testid="sample-lay-note"><span className="line-clamp-2">{layNote}</span></p> : sampleFaults.has(brush.id) ? <FooterNote>{sampleFaults.get(brush.id)!}</FooterNote> : described?.description && <FooterNote>{described.description}</FooterNote>}
          </ListFooter>
        )
      })()}
      {onPlayFrom && (
        <PreviewScrub
          sound={heard ? { id: heard.id, name: heard.name, durationSec: sampleInfo.get(heard.id)?.durationSec ?? describedById.get(heard.id)?.durationSec ?? takeById.get(heard.id)?.durationSec ?? null, peaks: sampleInfo.get(heard.id)?.peaks ?? null } : null}
          playing={heard !== undefined && playingSampleId === heard.id && playingFrom.here}
          reading={heard !== undefined && readingSampleId === heard.id && !remote}
          enabled={enabled}
          position={previewPosition}
          onPlay={(fromSec) => { if (heard) onPlayFrom(heard, fromSec) }}
          onStop={onStop}
          // A remote has no sound of its own: a row played from it is heard on the main station, where its play cannot be moved from here.
          held={remote ? `Held on a remote: a row played from here is heard on ${remote.main?.trim() || 'the main station'}, from its start. Its play is moved there.` : null}
        />
      )}
      </>)}
      {/* Nothing is heard from the Visuals tab: its room is the picture's. */}
      {onPreviewVolumeChange && mode !== 'visuals' && (
        <PreviewVolumeFader
          db={previewVolume}
          onChange={onPreviewVolumeChange}
          // A remote has no sound of its own: a row played from it is heard on the main station, as loud as previews are there.
          held={remote ? `Held on a remote: a row played from here is heard on ${remote.main?.trim() || 'the main station'}, at the preview volume set there.` : null}
        />
      )}
      {children}
    </aside>
  )
}
