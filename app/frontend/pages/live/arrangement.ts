// The arrangement: every stroke on the paint field, held in a live-mix score
// document. The document is what the engine plays, what is saved, and what
// undo walks back through, so the field, the audio and the saved file cannot
// disagree.
//
// A stroke is a clip on its sound's brush track. The clip's own fields are
// what the engine plays; what only the field knows rides in `clip.meta.paint`:
//
//   row, rows   where the stroke sits and how tall the brush was
//   gain        the stroke's own level in dB (the clip's `gainDb` is this
//               with the brush size and the depth added)
//   z           stacking order, so the newest stroke draws on top
//   fadeIn/Out  the fades the user set (the clip's own fades also carry the
//               crossfades an overlap adds)
//   auto        level automation along the stroke
//   fixed       painted to a length, so decoding keeps it
//   off         a reversed stroke's offset into the sound as it plays (the
//               clip's own offset names the part of the source instead)
//   pending     laid down before the sound was decoded
//   mute        the user muted it (the clip's own `muted` is this, or that
//               the stroke has aged away)
//   gone        it aged away (`stroke-age.ts`): off the field and silent,
//               but still in the document until the next edit takes it out
//   chords      the chords it takes in turn and how many passes each lasts
//               (`stroke-chords.ts`); the clip's `turns` name their audio
//   way         the way its sound is played (`stroke-ways.ts`): the way, its
//               seed, how far, the order, how long a place lasts, and the
//               count and round the way gave; the clip's `turns` name the
//               audio of its passes
//   stay        the counted pass it stays on (`stroke-passes.ts`): the clip
//               then names the audio of that pass alone, with no turns, and
//               says no chance, so the engine plays it on every pass
//   chance      beside `stay` only: the stroke's own chance, which its clip
//               does not say while it stays (a saved piece has it back on
//               the clip, `saved-variants.ts`)
//
// The key of the scale bar and the chord loop are in the document too, as
// entries of its own `meta`, so a chord swapped is saved and undone like a
// stroke moved. So is how much a stroke's height on the field does to its
// sound (the depth, `paint-depth.ts`), how long before the piece comes round
// to the same place (the realign, `audio/realign.ts`), how fast strokes left
// alone sink through the room and fade (`stroke-age.ts`), and the vibe of the
// piece (`audio/vibes.ts`). The seed everything left to chance is drawn from
// is the document's own `transport.seed`, and a stroke's chance of sounding
// on a pass is its clip's `chance` (`audio/passes.ts`).
//
// Age is the one thing that changes strokes without anyone's hand on them,
// so it is written as the app's own amendment: no undo step, and nothing an
// undo step refers to is taken out by it. A stroke that has aged away stays
// in the document as a muted clip marked `gone`; the next edit a person
// makes takes those clips out as part of its own step, and opening a saved
// arrangement drops them.
//
// The tempo is the document's own tempo map, and the loop is the piece's bars
// of it (`meta.length`, sixteen unless it was made longer or shorter). A stroke belongs to its beat: when the tempo moves, every stroke's start
// is rewritten to where that beat now is, and its sound plays at the speed and
// pitch it always had. A tempo set here (typed in Find, by the agent, on a
// controller) is an undo step: taking it back puts the tempo, the loop and
// every stroke where they were, and the page carries that through what plays
// as it does a tempo that is set (`onTempoReplayed`). One that comes from an
// Ableton Link session is not: it is the session's, and an undo that took the
// field out of the session's tempo would be put straight back; so undo steps
// over it, and a stroke an undo brings back from another tempo is put on its
// beat (`settle`). The beats are an entry of the document's `meta` (`beats`,
// by clip id), written in the same step as the clips: a stroke moved changes
// its clip's start and its beat there, and nothing else the field knows about
// the clip.
//
// Some clip fields and one lane are derived from the strokes: the fades
// after crossfades, the gain from the brush size, the stroke's level and the
// depth, the stroke's place (pan, top end, room) from its row, `loop` and the
// part it repeats from the source length, and the level lane's breakpoints.
// Every edit goes through `arrangementOps`, which diffs the strokes it is
// given against the document and writes the derived parts along with the
// change, so the document is always playable as it stands. A sound's lane
// length (its track's `loopLengthSec`) is derived too, from the realign and
// the order the sounds were first used (`laneOps`).
//
// The account can be open on several stations at once, and one of them, the
// main station, plays. Its arrangement puts every change in order. The
// arrangement of a remote follows it (`follow`): it holds the main station's
// piece as it was given (`adopt`) and takes what the main station did as it
// comes (`applyForeign`). An edit made on a remote is applied there at once
// and handed to the main station, which applies it as that station
// (`applyFrom`); if the remote showed something the main station then did
// otherwise, the remote's piece is made again from what the main station
// confirmed (`rebuild`). Undo and redo step the main station's history
// wherever they are pressed. And what nobody pressed for (age, a decoded
// length, the derived parts brought back in line, the clips of aged-away
// strokes taken out) is written by the main station only: two stations
// working the same thing out would both write it. The clips of aged-away
// strokes go with the next stroke edit wherever it was made: the main
// station takes them out after a remote's too, in the same undo step.

import {
  CLIP_PLACEMENT_KEYS,
  PERFORM_META_KEY,
  ScoreDocument,
  ScoreOperationError,
  apply as applyOperation,
  emptyPerformSet,
  normalisePerformSet,
  sameJson,
  sameTurns,
  serializeScore,
  type ApplyOptions,
  type Author,
  type Breakpoint,
  type Clip,
  type ClipPatch,
  type JsonObject,
  type JsonValue,
  type PatchMaker,
  type LogEntry,
  type Operation,
  type PerformSet,
  type Score,
  type ScoreChange,
  type ScoreSource,
} from '@kieranklaassen/live-mix'
import {
  carryVisualLinks,
  isEmptyVisualSet,
  sameVisualSet,
  VISUALS_META,
  type VisualSet,
  visualsFromJson,
  visualsToJson,
} from '@kieranklaassen/live-mix/visuals'
import { KEY_TUNING_SCALES, type KeyTuningId } from '@kieranklaassen/live-mix/dsp'

import {
  AGE_META,
  BEATS_META,
  CHORDS_META,
  DEPTH_META,
  INSTRUMENT_META,
  KEY_META,
  THEORY_META,
  REALIGN_META,
  MARKERS_META,
  brushLaneId,
  brushTrackName,
  brushTracksOf,
  channelOf,
  createArrangementScore,
  madeInstrumentEntry,
  madeInstrumentOf,
  mergedInto,
  mixUpgradeOps,
  sampleIdOf,
  sampleSourceId,
  soundMeta,
  soundOps,
  tempoOf,
  barsOf,
  barBeatsIn,
  lengthOps,
  timeOf,
  timeOps,
  MAKER_META,
  TUNING_META,
  tuningEntry,
  tuningFrom,
  type PieceTime,
  tempoOps,
  type SoundSpec,
} from '@/audio/arrangement-score'
import { chordsFromJson, chordsToJson, type ChordSetup } from '@/audio/chords'
import type { MadeInstrumentRef } from '@/audio/made-instruments'
import { isFactorySampleId, keepsTime, variantSoundSampleId, variantWithoutChord } from '@/audio/factory-sounds'
import { isWayTakeSampleId, knowWayTake, strokeAudio, wayTakeBaseOf, wayTakeUrlOf } from '@/audio/way-takes'
import { withCurrentIds } from '@/audio/device-ids'
import { withCurrentSettings } from '@/audio/device-versions'
import { heardOps, unheardSounds, withPanOfToday } from '@/audio/one-channel'
import {
  LIVE_CONTROLS,
  liveControl,
  liveControlLabel,
  liveControlOps,
  liveControlsOf,
  type LiveControlId,
  type LiveControlValues,
} from '@/audio/live-controls'
import { BRACE_META, braceOf, braceToJson, fitBrace, playedBraceOf, sameBrace, setPlayedLoop, type LoopBrace } from '@/audio/loop-brace'
import { DEFAULT_SEED, clampChance, clampSeed, seedOf } from '@/audio/passes'
import {
  START_META,
  clampSize,
  drawStart,
  isUntouchedStart,
  plainOps,
  readStart,
  startOps,
  type DrawOptions,
  type PieceStart,
  type StartOpsOptions,
} from '@/audio/piece-start'
import { makerEntry, makerFrom, sameMaker } from '@/audio/note-maker'
import { scaleLockFrom, type ScaleLock } from '@/audio/play-tools'
import { theoryStateFromJson, theoryStateToJson, type TheoryState } from '@/audio/theory-direction'
import { DEFAULT_REALIGN, isRealign, realignPlan, type Realign, type RealignPlan } from '@/audio/realign'
import { isTakeSampleId } from '@/audio/takes'
import {
  DEFAULT_BPM,
  barBeatsOf,
  beatSecAt,
  clampBars,
  clampBpm,
  isSignature,
  loopLengthAt,
  maxBars,
  roundBeat,
  sameSignature,
  setFieldBars,
  setFieldTempo,
  setFieldTime,
  type TimeBase,
  type TimeSignature,
} from '@/audio/tempo'
import {
  VIBE_META,
  clampVibeAmount,
  isVibeId,
  readVibe,
  sameVibe,
  type VibeSetting,
} from '@/audio/vibes'
import type { PressedBy } from '@/station/wire'
import { loopOfferFor, strokeToSound } from './loop-offer'
import {
  MARKER_MAX,
  MARKER_SAME_SEC,
  cleanMarkerName,
  createMarkerId,
  markersFromJson,
  markersToJson,
  type Marker,
} from './markers'
import { DEFAULT_DEPTH_AMOUNT, clampDepthAmount } from './paint-depth'
import { channelChoice, mergeOps, splitOps, type KeptChain } from './channel-merge'
import { automationBreakpoints, regionToClip } from './regions-to-clips'
import { withVariantsHeld, withVariantsSaved } from './saved-variants'
import { cleanChords, sameChords, strokeAudioIds, strokeChordsToJson } from './stroke-chords'
import { cleanStay, stayOf } from './stroke-passes'
import { cleanWay, sameWay, soundMayHaveWay, strokeWayToJson } from './stroke-ways'
import { DEFAULT_AGE_ROWS, ageStrokesBy, clampAgeRows, type AgeRows } from './stroke-age'
import {
  applySourceDuration,
  clipEndSec,
  clipPhaseSec,
  heldToSound,
  cropStrokes,
  effectiveFades,
  repeatStrokes,
  type ClipFades,
} from './timeline-clips'
import {
  DEFAULT_STROKE_ROWS,
  clampRow,
  clampRows,
  clampStrokeGainDb,
  type AutomationPoint,
  type SampleRegion,
  type StrokeChords,
  type StrokeWay,
} from './timeline-model'

// Strokes out of the document ---------------------------------------------------

interface Paint {
  row: number
  rows: number
  /** The stroke's own level; 0 on a clip saved before strokes had one. */
  gainDb: number
  z: number
  fadeInSec: number
  fadeOutSec: number
  automation: readonly AutomationPoint[]
  fixedLength: boolean
  pending: boolean
  /** The stroke's own offset, on a reversed stroke and on one with a phase; null on a clip that carries none. */
  offsetSec: number | null
  /** How far into its first repeat the stroke begins; 0 on a clip that says none. */
  phaseSec: number
  /**
   * The tempo the clip's lengths are in seconds of, on a stroke of a sound
   * that keeps time; null on every other clip, whose lengths are seconds at
   * any tempo.
   */
  bpm: number | null
  /** The user muted it. */
  muted: boolean
  /** It aged away: not on the field any more. */
  gone: boolean
  /** The chords it takes in turn (`stroke-chords.ts`), where it says any. */
  chords: StrokeChords | undefined
  /** The counted pass it stays on (`stroke-passes.ts`), where it says one. */
  stay: number | undefined
  /** The way its sound is played (`stroke-ways.ts`), where it says one and takes no chords in turn. */
  way: StrokeWay | undefined
  /** The stroke's own chance, where the paint says one: only beside `stay`, while the clip says none. */
  chance: number | null
}

/**
 * How far a clip's start may be from its beat and still be that beat: float
 * dust, far under a sample. Anything more is a clip written at another tempo.
 */
const ON_BEAT_SEC = 1e-7

function finite(value: JsonValue | undefined, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback
}

function automationOf(value: JsonValue | undefined): AutomationPoint[] {
  if (!Array.isArray(value)) return []
  const points: AutomationPoint[] = []
  for (const point of value) {
    if (!Array.isArray(point) || point.length !== 2) continue
    const [t, level] = point
    if (typeof t === 'number' && typeof level === 'number') points.push([t, level])
  }
  return points
}

/** What the field knows about a clip. One nobody painted (no `paint`) sits on the top rows at the brush's default size. */
function paintOf(clip: Clip): Paint {
  const raw = clip.meta?.paint
  const paint: JsonObject =
    typeof raw === 'object' && raw !== null && !Array.isArray(raw) ? raw : {}
  const painted = raw !== undefined
  const rows = clampRows(finite(paint.rows, DEFAULT_STROKE_ROWS))
  const chords = cleanChords(paint.chords)
  return {
    // Inside the room: a stroke saved on a row under it, when the field had as
    // many rows as the window was tall, is brought up to the back wall.
    row: clampRow(finite(paint.row, 0), rows),
    rows,
    gainDb: clampStrokeGainDb(finite(paint.gain, 0)),
    z: finite(paint.z, 0),
    fadeInSec: Math.max(0, finite(paint.fadeIn, painted ? 0 : clip.fadeInSec)),
    fadeOutSec: Math.max(0, finite(paint.fadeOut, painted ? 0 : clip.fadeOutSec)),
    automation: automationOf(paint.auto),
    fixedLength: paint.fixed === true,
    pending: paint.pending === true,
    offsetSec: typeof paint.off === 'number' ? Math.max(0, paint.off) : null,
    phaseSec: typeof paint.phase === 'number' && paint.phase > 0 ? paint.phase : 0,
    bpm: typeof paint.bpm === 'number' && paint.bpm > 0 ? paint.bpm : null,
    muted: paint.mute === true,
    gone: paint.gone === true,
    chords,
    stay: cleanStay(paint.stay),
    way: cleanWay(paint.way, chords),
    chance: typeof paint.chance === 'number' ? clampChance(paint.chance) : null,
  }
}

/** True for the clip of a stroke that aged away. */
function isGone(clip: Clip): boolean {
  return paintOf(clip).gone
}

const NO_BEATS: JsonObject = {}

/** The beat every stroke starts on, by clip id: empty in a document saved before the field had a tempo. */
function beatsOf(score: Score): JsonObject {
  const entry = score.meta?.[BEATS_META]
  return typeof entry === 'object' && entry !== null && !Array.isArray(entry) ? entry : NO_BEATS
}

/** The beat a clip starts on, or null when the document does not say. */
function beatOf(beats: JsonObject, clip: Clip): number | null {
  const beat = beats[clip.id]
  return typeof beat === 'number' && Number.isFinite(beat) ? Math.max(0, beat) : null
}

/**
 * Where a clip starts at `bpm`: where it says, unless that is not its beat
 * (an undo brought it back from another tempo), and then where its beat is.
 */
function startOf(clip: Clip, beat: number | null, bpm: number): number {
  if (beat === null) return clip.startSec
  const onBeat = beat * beatSecAt(bpm)
  return Math.abs(onBeat - clip.startSec) <= ON_BEAT_SEC ? clip.startSec : onBeat
}

/**
 * How many times as long a clip's lengths are at `bpm` as they are written:
 * 1 for every clip but a stroke of a sound that keeps time written at another
 * tempo (an undo brought it back from there), which is as many beats long as
 * it was.
 */
function stretchOf(paint: Paint, bpm: number): number {
  return paint.bpm === null || paint.bpm === bpm ? 1 : paint.bpm / bpm
}

/**
 * A stroke with everything it holds in seconds of its own (how long it is,
 * where in its sound it starts, its fades) `by` times as long: a stroke of a
 * sound that keeps time, at another tempo. Its start is its beat's to say.
 */
function stretched(stroke: SampleRegion, by: number): SampleRegion {
  if (by === 1) return stroke
  return {
    ...stroke,
    durationSec: stroke.durationSec * by,
    offsetSec: stroke.offsetSec * by,
    ...(stroke.phaseSec !== undefined ? { phaseSec: stroke.phaseSec * by } : {}),
    fadeInSec: stroke.fadeInSec * by,
    fadeOutSec: stroke.fadeOutSec * by,
  }
}

function strokeOf(
  score: Score,
  clip: Clip,
  sampleId: number,
  source: ScoreSource | undefined,
  bpm: number,
  beat: number | null,
): SampleRegion {
  const paint = paintOf(clip)
  const reversed = clip.reversed === true
  const stretch = stretchOf(paint, bpm)
  // Only a factory sound has chords to take: what a clip of anything else says of them is not read.
  const chords = paint.chords && isFactorySampleId(sampleId) ? paint.chords : undefined
  // A stroke that stays has its chance in its paint: its clip says none, so that it sounds on every pass.
  const chance = clampChance(paint.stay === undefined ? (clip.chance ?? 1) : (paint.chance ?? clip.chance ?? 1))
  // Only a sound with notes of its own is played a way: a factory sound, or a made sound (a generated one, stroke-ways.ts).
  const way = paint.way && soundMayHaveWay(sampleId) ? paint.way : undefined
  const stay = stayOf({ chance, chords, stay: paint.stay, way })
  return {
    id: clip.id,
    sampleId,
    name: soundMeta(source).name ?? `Sample ${sampleId}`,
    url: source?.url ?? '',
    startSec: startOf(clip, beat, bpm),
    durationSec: clip.durationSec * stretch,
    // A clip that begins partway into its repeat enters its source further in than the stroke's offset,
    // which is the top of what it repeats: such a stroke's offset is the field's own word, as a reversed one's is.
    offsetSec: (reversed ? (paint.offsetSec ?? 0) : paint.phaseSec > 0 ? (paint.offsetSec ?? clip.loopStartSec ?? clip.offsetSec) : clip.offsetSec) * stretch,
    ...(paint.phaseSec > 0 ? { phaseSec: paint.phaseSec * stretch } : {}),
    sourceDurationSec: paint.pending ? null : (source?.durationSec ?? null),
    fadeInSec: paint.fadeInSec * stretch,
    fadeOutSec: paint.fadeOutSec * stretch,
    row: paint.row,
    rows: paint.rows,
    gainDb: paint.gainDb,
    // The field's own word for it: the clip is also muted once its stroke has aged away.
    muted: paint.muted,
    reversed,
    chance,
    automation: paint.automation,
    fixedLength: paint.fixedLength,
    ...variantOfClip(score, clip, sampleId),
    ...(chords ? { chords } : {}),
    ...(stay === undefined ? {} : { stay }),
    ...(way ? { way } : {}),
  }
}

/**
 * The audio a clip names that its stroke would play with no way: the audio
 * itself, or under a pass of a way (`stroke-ways.ts`) the audio that pass
 * plays another way, which the pass's source says in its url. NaN where a
 * pass has no source to say it.
 */
function audioNamed(score: Score, clip: Clip, sampleId: number): number {
  const named = Number(clip.sourceId)
  if (!isWayTakeSampleId(named)) return named
  const url = score.sources.find((source) => source.id === clip.sourceId)?.url
  // A piece that came from elsewhere says which pass a number is: it is kept, so the pass is found by its number.
  if (url !== undefined) knowWayTake(named, url)
  const said = url ?? wayTakeUrlOf(named)
  return (said === undefined ? null : wayTakeBaseOf(sampleId, said)) ?? NaN
}

/**
 * The variant a clip varies by: its source, where that is a variant of its
 * sound and not the sound's own. A clip with chords names the audio of its
 * first chord, which is that variant put on the chord: the variant is the one
 * under it, or none where the sound as listed was put there. A clip played a
 * way names a pass of the way: the variant is the one that pass is played
 * from.
 */
function variantOfClip(score: Score, clip: Clip, sampleId: number): Pick<SampleRegion, 'variant'> {
  if (clip.sourceId === sampleSourceId(sampleId)) return {}
  const named = audioNamed(score, clip, sampleId)
  if (variantSoundSampleId(named) !== sampleId) return {}
  const variant = variantWithoutChord(named)
  return variant == null ? {} : { variant }
}

// A stroke is rebuilt only when its clip or its sound changed, so React keeps
// every other stroke as it was while one is dragged.
const strokeCache = new WeakMap<
  Clip,
  { source: ScoreSource | undefined; bpm: number; beat: number | null; stroke: SampleRegion }
>()

function cachedStroke(
  score: Score,
  clip: Clip,
  sampleId: number,
  source: ScoreSource | undefined,
  bpm: number,
  beat: number | null,
): SampleRegion {
  const cached = strokeCache.get(clip)
  if (cached && cached.source === source && cached.bpm === bpm && cached.beat === beat) {
    return cached.stroke
  }
  const stroke = strokeOf(score, clip, sampleId, source, bpm, beat)
  strokeCache.set(clip, { source, bpm, beat, stroke })
  return stroke
}

function sourceOf(score: Score, sampleId: number): ScoreSource | undefined {
  const id = sampleSourceId(sampleId)
  return score.sources.find((source) => source.id === id)
}

/**
 * Every stroke on the field, in stacking order: the last one draws on top.
 * One that aged away is not among them.
 */
export function strokesOf(score: Score): SampleRegion[] {
  const stacked: { z: number; stroke: SampleRegion }[] = []
  const bpm = tempoOf(score)
  const beats = beatsOf(score)
  for (const { sampleId, track } of brushTracksOf(score)) {
    const source = sourceOf(score, sampleId)
    for (const clip of track.clips) {
      const paint = paintOf(clip)
      if (paint.gone) continue
      stacked.push({
        z: paint.z,
        stroke: cachedStroke(score, clip, sampleId, source, bpm, beatOf(beats, clip)),
      })
    }
  }
  return stacked
    .sort((a, b) => a.z - b.z || (a.stroke.id < b.stroke.id ? -1 : 1))
    .map((entry) => entry.stroke)
}

/** One sound the arrangement knows: what the browser and the mixer show for it. */
export interface ArrangementSound {
  sampleId: number
  name: string
  /** Where it was fetched from when it was first used; empty for a local file. */
  url: string
  colour: number | null
  /** It came from the local folder, so only opening that folder again brings its audio back. */
  local: boolean
  /**
   * The name of the folder added under Local that a local sound's file was
   * in when it was first painted with: which of two files of one name it
   * is. Left out for any other sound, for a recording of the watched folder
   * or a file picked by itself, and for a local sound painted before pieces
   * kept this.
   */
  folder?: string
  durationSec: number | null
  strokes: number
  /**
   * The sound whose channel of the mix this one plays through: itself,
   * unless its channel was merged into another sound's (`channel-merge.ts`).
   */
  channel: number
  /**
   * How many strokes play through the strip this sound's channel has in the
   * mix: its own and those of the sounds merged into it. None for a sound
   * merged into another's channel, which has no strip of its own.
   */
  carries: number
  /** How long the sound's lane is: the field's loop, or a length of its own under a realign. */
  laneSec: number
}

/** Every sound that has a track, in the order they were first used. */
export function soundsOf(score: Score): ArrangementSound[] {
  const fieldSec = fieldSecOf(score)
  const tracks = brushTracksOf(score)
  const strokes = new Map<number, number>()
  const carried = new Map<number, number>()
  for (const { sampleId, track } of tracks) {
    const own = track.clips.filter((clip) => !isGone(clip)).length
    const channel = channelOf(score, sampleId)
    strokes.set(sampleId, own)
    carried.set(channel, (carried.get(channel) ?? 0) + own)
  }
  return tracks.map(({ sampleId, track }) => {
    const source = sourceOf(score, sampleId)
    const meta = soundMeta(source)
    const channel = channelOf(score, sampleId)
    return {
      sampleId,
      name: meta.name ?? track.name,
      url: source?.url ?? '',
      colour: meta.colour ?? null,
      local: meta.local === true,
      ...(meta.folder !== undefined ? { folder: meta.folder } : {}),
      durationSec: source?.durationSec ?? null,
      strokes: strokes.get(sampleId) ?? 0,
      channel,
      carries: channel === sampleId ? (carried.get(sampleId) ?? 0) : 0,
      laneSec: track.loopLengthSec ?? fieldSec,
    }
  })
}

/** How much a stroke's height on the field does to its sound, 0..1: all of it until the user turns it down. */
export function depthAmountOf(score: Score): number {
  const entry = score.meta?.[DEPTH_META]
  if (typeof entry !== 'object' || entry === null || Array.isArray(entry)) {
    return DEFAULT_DEPTH_AMOUNT
  }
  return typeof entry.amount === 'number' ? clampDepthAmount(entry.amount) : DEFAULT_DEPTH_AMOUNT
}

// Lanes ------------------------------------------------------------------------------

/** How long before the piece comes round to the same place; every pass, until the user says otherwise. */
export function realignOf(score: Score): Realign {
  const entry = score.meta?.[REALIGN_META]
  if (typeof entry !== 'object' || entry === null || Array.isArray(entry)) return DEFAULT_REALIGN
  return isRealign(entry.every) ? entry.every : DEFAULT_REALIGN
}

/**
 * The sounds whose lanes take a length of their own, in the order they were
 * first used. A recorded take is not one: it was played against the field's
 * loop and stays on it, so a take always comes back where it was recorded.
 */
function laneSampleIds(score: Score): number[] {
  return brushTracksOf(score)
    .map(({ sampleId }) => sampleId)
    .filter((sampleId) => !isTakeSampleId(sampleId))
}

/** The lengths the realign gives the document's lanes, with the sounds they go to. */
function lanePlan(
  score: Score,
  realign: Realign,
  loopSec: number,
): { sampleIds: number[]; plan: RealignPlan } {
  const sampleIds = laneSampleIds(score)
  // With the loop off the timeline plays through once: there is nothing to come round.
  const every = score.transport.loop.enabled ? realign : 'off'
  return { sampleIds, plan: realignPlan(every, sampleIds.length, loopSec) }
}

/** The field's loop as the document has it: its bars at its tempo. */
function fieldSecOf(score: Score): number {
  return loopLengthAt(tempoOf(score), barsOf(score), barBeatsIn(score))
}

/** Has the field read as the document's piece is: by time or by tempo, in bars of its signature, and that many of them. */
function setFieldTo(score: Score): void {
  const time = timeOf(score)
  // The signature first: the bars are counted in bars of it.
  setFieldTime(time.by, time.signature)
  setFieldBars(barsOf(score))
}

/**
 * The operations that give every sound's track the lane length `realign`
 * asks for. A lane as long as the field carries no length: it follows the
 * transport's loop, as every track does with no realign.
 */
export function laneOps(
  score: Score,
  realign: Realign = realignOf(score),
  loopSec: number = fieldSecOf(score),
): Operation[] {
  const { sampleIds, plan } = lanePlan(score, realign, loopSec)
  const wanted = new Map(sampleIds.map((sampleId, index) => [sampleId, plan.lengthsSec[index]]))
  const ops: Operation[] = []
  for (const { sampleId, track } of brushTracksOf(score)) {
    const lengthSec = wanted.get(sampleId) ?? loopSec
    const next = lengthSec === loopSec ? null : lengthSec
    if ((track.loopLengthSec ?? null) !== next) {
      ops.push({ type: 'track.loop', id: track.id, lengthSec: next })
    }
  }
  return ops
}

/**
 * How long it takes the painted lanes to all be at their start together
 * again: the field's loop with no realign, the horizon with one, and for
 * "never" the product of the lengths in play.
 */
export function meetsEverySecOf(score: Score): number {
  const { sampleIds, plan } = lanePlan(score, realignOf(score), fieldSecOf(score))
  const painted = new Set(
    brushTracksOf(score)
      .filter(({ track }) => track.clips.some((clip) => !isGone(clip)))
      .map(({ sampleId }) => sampleId),
  )
  return plan.meetsEverySec(
    sampleIds.flatMap((sampleId, index) => (painted.has(sampleId) ? [index] : [])),
  )
}

/** How many rows a stroke left alone sinks each time the loop comes round: none until the piece is told to age. */
export function ageRowsOf(score: Score): AgeRows {
  const entry = score.meta?.[AGE_META]
  if (typeof entry !== 'object' || entry === null || Array.isArray(entry)) return DEFAULT_AGE_ROWS
  return typeof entry.rows === 'number' ? clampAgeRows(entry.rows) : DEFAULT_AGE_ROWS
}

// Strokes into the document -------------------------------------------------------

function paintMeta(stroke: SampleRegion, z: number, bpm?: number): JsonObject {
  const paint: JsonObject = { row: stroke.row, rows: stroke.rows, z }
  // A sound that keeps time is rendered at the tempo of the piece, so a stroke
  // of it is as many beats long at any tempo: its clip says which tempo its
  // seconds are at, as the markers do (`strokeOf` reads it back).
  if (bpm !== undefined && keepsTime(stroke.sampleId)) paint.bpm = bpm
  if (stroke.gainDb !== 0) paint.gain = stroke.gainDb
  if (stroke.fadeInSec > 0) paint.fadeIn = stroke.fadeInSec
  if (stroke.fadeOutSec > 0) paint.fadeOut = stroke.fadeOutSec
  if (stroke.automation.length > 0) {
    paint.auto = stroke.automation.map(([t, value]): JsonValue => [t, value])
  }
  if (stroke.fixedLength) paint.fixed = true
  const phase = clipPhaseSec(stroke)
  if (stroke.reversed || phase > 0) paint.off = stroke.offsetSec
  if (phase > 0) paint.phase = phase
  if (stroke.sourceDurationSec == null) paint.pending = true
  if (stroke.muted) paint.mute = true
  // The chords are the stroke's own word; the clip's turns only say them again for the engine.
  if (stroke.chords) paint.chords = strokeChordsToJson(stroke.chords)
  // The pass it stays on, and with it the chance its clip does not say meanwhile (`strokeClip`).
  const stay = stayOf(stroke)
  if (stay !== undefined) {
    paint.stay = stay
    if (stroke.chance < 1) paint.chance = clampChance(stroke.chance)
  }
  // The way is the stroke's own word too; the clip's turns say its passes again for the engine.
  if (stroke.way) paint.way = strokeWayToJson(stroke.way)
  return paint
}

/**
 * The clip a stroke is in the document: what it plays, and what the field
 * knows about it. `bpm` is the tempo the stroke is in seconds of, which the
 * clip of a sound that keeps time carries.
 */
export function strokeClip(
  stroke: SampleRegion,
  fades: ClipFades,
  z: number,
  depth = 0,
  bpm?: number,
): Clip {
  const clip = regionToClip(stroke, fades, depth)
  if (stroke.muted) clip.muted = true
  // A stroke that stays sounds on every pass (`stroke-passes.ts`): its chance waits in its paint.
  if (stroke.chance < 1 && stayOf(stroke) === undefined) clip.chance = clampChance(stroke.chance)
  clip.meta = { paint: paintMeta(stroke, z, bpm) }
  return clip
}

const PLAYED_FIELDS = [
  'startSec',
  'offsetSec',
  'durationSec',
  'fadeInSec',
  'fadeOutSec',
  'gainDb',
] as const

/** What a clip holds in seconds of its own: on a stroke of a sound that keeps time, seconds of the tempo its meta names. */
const TIMED_FIELDS = ['offsetSec', 'durationSec', 'fadeInSec', 'fadeOutSec'] as const

/** The fields of `wanted` that differ from `current`, or null when the clip already matches. */
function clipPatch(current: Clip, wanted: Clip): ClipPatch | null {
  const patch: ClipPatch = {}
  for (const field of PLAYED_FIELDS) {
    if (current[field] !== wanted[field]) patch[field] = wanted[field]
  }
  // Another variant of its sound, or the sound as it is listed.
  if (current.sourceId !== wanted.sourceId) patch.sourceId = wanted.sourceId
  // The chords it takes in turn, or none any more.
  if (!sameTurns(current.turns, wanted.turns)) patch.turns = wanted.turns ?? null
  // A stroke's place: a part of it the stroke no longer has is taken off the clip.
  for (const field of CLIP_PLACEMENT_KEYS) {
    if (current[field] !== wanted[field]) patch[field] = wanted[field] ?? null
  }
  if (current.fadeCurve !== wanted.fadeCurve) patch.fadeCurve = wanted.fadeCurve
  if ((current.loop ?? false) !== (wanted.loop ?? false)) patch.loop = wanted.loop ?? false
  if ((current.muted ?? false) !== (wanted.muted ?? false)) patch.muted = wanted.muted ?? false
  if ((current.reversed ?? false) !== (wanted.reversed ?? false)) {
    patch.reversed = wanted.reversed ?? false
  }
  if ((current.chance ?? 1) !== (wanted.chance ?? 1)) patch.chance = wanted.chance ?? 1
  // The engine reads the repeated part only while the clip loops, so one left
  // over from when it did is not worth an edit.
  if (wanted.loop) {
    if (current.loopStartSec !== wanted.loopStartSec) patch.loopStartSec = wanted.loopStartSec
    if (current.loopEndSec !== wanted.loopEndSec) patch.loopEndSec = wanted.loopEndSec
  }
  if (!sameJson(current.meta, wanted.meta)) patch.meta = wanted.meta ?? {}
  // The lengths of a stroke of a sound that keeps time are seconds of the tempo
  // its meta names, so a step that changes any of them, or the meta, writes all
  // of them with it. Undo and redo put back only what a step wrote: a length
  // put back without its tempo, or a tempo without its lengths, would be read
  // at the wrong one once the tempo has moved since (`strokeOf`).
  if (
    paintOf(wanted).bpm !== null &&
    (patch.meta !== undefined || TIMED_FIELDS.some((field) => patch[field] !== undefined))
  ) {
    for (const field of TIMED_FIELDS) patch[field] = wanted[field]
    patch.meta = wanted.meta ?? {}
  }
  return Object.keys(patch).length > 0 ? patch : null
}

/** A lane keeps one breakpoint per second mark, the last one given, in time order. */
function laneOrder(points: readonly Breakpoint[]): Breakpoint[] {
  const byTime = new Map<number, Breakpoint>()
  for (const point of points) byTime.set(point.timeSec, point)
  return [...byTime.values()].sort((a, b) => a.timeSec - b.timeSec)
}

function sameBreakpoints(a: readonly Breakpoint[], b: readonly Breakpoint[]): boolean {
  return (
    a.length === b.length &&
    a.every(
      (point, index) =>
        point.timeSec === b[index].timeSec &&
        point.value === b[index].value &&
        (point.curve ?? 'linear') === (b[index].curve ?? 'linear'),
    )
  )
}

/** The clip of a stroke that has just aged away: silent, and off the field. */
function goneOp(track: string, clip: Clip): Operation {
  const paint = clip.meta?.paint
  const kept: JsonObject =
    typeof paint === 'object' && paint !== null && !Array.isArray(paint) ? paint : {}
  return {
    type: 'clip.update',
    track,
    id: clip.id,
    patch: { muted: true, meta: { ...clip.meta, paint: { ...kept, gone: true } } },
  }
}

/**
 * The operations that make the document hold exactly `next`: strokes added,
 * removed and changed on their sounds' tracks, with the crossfades and level
 * lanes that follow from them. Empty when the document already does. Every
 * sound in `next` needs its track first (`soundOps`); strokes of a sound
 * without one are left out. `depth` is the depth the clips are written for,
 * and `bpm` the tempo `next` is in seconds of: the document's own, unless the
 * same edit is changing them.
 *
 * `aged` names the strokes missing from `next` because they aged away with
 * this change: their clips stay, muted and marked `gone`, so an undo step
 * that names one still finds it. The clips of strokes that aged away earlier
 * are left as they are (`sweepOps` takes them out).
 */
export function arrangementOps(
  score: Score,
  next: readonly SampleRegion[],
  depth: number = depthAmountOf(score),
  aged?: ReadonlySet<string>,
  bpm: number = tempoOf(score),
): Operation[] {
  const ops: Operation[] = []
  const fades = effectiveFades(next)

  const stacking = new Map<string, number>()
  let top = 0
  for (const { track } of brushTracksOf(score)) {
    for (const clip of track.clips) {
      const { z } = paintOf(clip)
      stacking.set(clip.id, z)
      top = Math.max(top, z)
    }
  }

  const bySample = new Map<number, SampleRegion[]>()
  for (const stroke of next) {
    const list = bySample.get(stroke.sampleId)
    if (list) list.push(stroke)
    else bySample.set(stroke.sampleId, [stroke])
  }

  for (const { sampleId, track } of brushTracksOf(score)) {
    const strokes = bySample.get(sampleId) ?? []
    const wanted = strokes.map((stroke) =>
      strokeClip(
        stroke,
        fades.get(stroke.id) ?? stroke,
        stacking.get(stroke.id) ?? ++top,
        depth,
        bpm,
      ),
    )
    const wantedIds = new Set(wanted.map((clip) => clip.id))
    const current = new Map(track.clips.map((clip) => [clip.id, clip]))
    for (const clip of track.clips) {
      if (wantedIds.has(clip.id) || isGone(clip)) continue
      ops.push(
        aged?.has(clip.id)
          ? goneOp(track.id, clip)
          : { type: 'clip.remove', track: track.id, id: clip.id },
      )
    }
    for (const clip of wanted) {
      const existing = current.get(clip.id)
      if (!existing) {
        ops.push({ type: 'clip.add', track: track.id, clip })
        continue
      }
      const patch = clipPatch(existing, clip)
      if (patch) ops.push({ type: 'clip.update', track: track.id, id: clip.id, patch })
    }

    const lane = score.lanes.find((candidate) => candidate.id === brushLaneId(sampleId))
    if (!lane) continue
    const breakpoints = laneOrder(automationBreakpoints(strokes))
    if (!sameBreakpoints(lane.breakpoints, breakpoints)) {
      ops.push({ type: 'lane.setBreakpoints', id: lane.id, breakpoints })
    }
  }

  const beats = beatsFor(score, next, aged, bpm)
  if (!sameJson(beatsOf(score), beats)) {
    ops.push({ type: 'score.setMeta', patch: { [BEATS_META]: beats } })
  }
  return ops
}

/**
 * The beat of every clip the document has once it holds `next`, given in
 * seconds at `bpm`: the strokes of `next`, and the clips of strokes that
 * aged away (`aged` with this change, the others earlier), which keep the
 * beat they had.
 */
function beatsFor(
  score: Score,
  next: readonly SampleRegion[],
  aged: ReadonlySet<string> | undefined,
  bpm: number,
): JsonObject {
  const current = beatsOf(score)
  const beatSec = beatSecAt(bpm)
  const beats: JsonObject = {}
  const tracks = brushTracksOf(score)
  const sounds = new Set(tracks.map(({ sampleId }) => sampleId))
  for (const stroke of next) {
    if (sounds.has(stroke.sampleId)) beats[stroke.id] = roundBeat(stroke.startSec / beatSec)
  }
  const was = beatSecAt(tempoOf(score))
  for (const { track } of tracks) {
    for (const clip of track.clips) {
      if (clip.id in beats || !(isGone(clip) || aged?.has(clip.id))) continue
      beats[clip.id] = beatOf(current, clip) ?? roundBeat(clip.startSec / was)
    }
  }
  return beats
}

/**
 * The operations that take the clips of strokes that aged away out of the
 * document. They ride in the next step a person makes, where undoing that
 * step puts them back for the steps before it; the app's own amendments
 * never remove them.
 */
export function sweepOps(score: Score, beats: JsonObject = beatsOf(score)): Operation[] {
  const ops: Operation[] = []
  const left: JsonObject = { ...beats }
  for (const { track } of brushTracksOf(score)) {
    for (const clip of track.clips) {
      if (!isGone(clip)) continue
      ops.push({ type: 'clip.remove', track: track.id, id: clip.id })
      delete left[clip.id]
    }
  }
  // Their beats go with them. `beats` is what the document would otherwise
  // hold: its own, or what the rest of the same step leaves there.
  if (Object.keys(left).length !== Object.keys(beats).length) {
    ops.push({ type: 'score.setMeta', patch: { [BEATS_META]: left } })
  }
  return ops
}

/**
 * The strokes of sounds that keep time with the length of their sound `by`
 * times what it was: what each is repeated by once the tempo has moved.
 */
function withSourcesStretched(strokes: readonly SampleRegion[], by: number): SampleRegion[] {
  return strokes.map((stroke) =>
    stroke.sourceDurationSec != null && keepsTime(stroke.sampleId)
      ? { ...stroke, sourceDurationSec: stroke.sourceDurationSec * by }
      : stroke,
  )
}

/**
 * The operations that give every sound that keeps time, and every variant of
 * one, a length `by` times the one the document holds: the length it has
 * rendered at a tempo that many times slower.
 */
function timedSourceOps(score: Score, by: number): Operation[] {
  const ops: Operation[] = []
  for (const source of score.sources) {
    const sampleId = sampleIdOf(source.id)
    if (sampleId === null || source.durationSec == null || !keepsTime(sampleId)) continue
    ops.push({
      type: 'source.update',
      id: source.id,
      patch: { durationSec: source.durationSec * by },
    })
  }
  return ops
}

/**
 * The strokes with everything that can be worked out, worked out: one laid
 * down before its sound was decoded takes the sound's length now that the
 * document knows it, and one of a sound that ends in time is no longer than
 * its sound, wherever the piece was written (`heldToSound`): a piece that is
 * opened never went through `commit`.
 */
export function settledStrokes(score: Score): SampleRegion[] {
  return strokesOf(score).map((stroke) => {
    if (stroke.sourceDurationSec != null) return heldToSound(stroke)
    const durationSec = sourceOf(score, stroke.sampleId)?.durationSec
    return durationSec == null ? stroke : applySourceDuration(stroke, durationSec)
  })
}

// Stations ---------------------------------------------------------------------

/**
 * What an edit did to the beats of the piece (`meta.beats`): the entries it
 * set and the ones it took out. Its operation carries the whole map as the
 * station that made it saw it; this is the part of the map the edit meant.
 */
export interface BeatsDelta {
  set: JsonObject
  removed: string[]
}

/** An edit made on a remote, as it goes to the main station. */
export interface StationEdit {
  op: Operation
  /** An undo step where it was made; false for what the app wrote for itself there, such as a new sound's track. */
  history: boolean
  /**
   * Names the undo step it is part of: edits that were one step where they
   * were made carry the same name, and no other step of that arrangement ever
   * does. Null for an edit that is no step.
   */
  gesture: string | null
  label: string | null
  /** What it did to the beats, or null when it left them alone. */
  beats: BeatsDelta | null
  /** Whether a person or an agent made it: who the edit was applied as where it was made. */
  by: PressedBy
}

/** How the main station is to take an edit in: as it was made, and against which piece. */
export type StationEditHow = Omit<StationEdit, 'op'> & {
  /** The remote made it on a piece older than the one the main station holds now. */
  behind: boolean
}

/** What an edit from a remote left in the main station's document. */
export interface StationEditResult {
  /** The entry of the edit as it was applied; null when nothing of it was left to apply. */
  entry: LogEntry | null
  /** The entries written after it to bring the derived parts back in line, in order: none unless the edit was behind, or left a stroke to be held to its sound. */
  settled: readonly LogEntry[]
}

/** Who a remote's edits are written as in the main station's history (`applyFrom`): what tells that station's steps from every other's. */
export function stationAuthorId(station: string): string {
  return `station:${station}`
}

/**
 * The main station, as an arrangement that follows it knows it: it keeps the
 * one history, and every edit made here is its to put in order.
 */
export interface MainStation {
  readonly canUndo: boolean
  readonly canRedo: boolean
  undo(): void
  redo(): void
  /** An edit was made on this station, and has been applied here already. */
  edited(edit: StationEdit): void
}

/** What changed in the beats from one score to the next, or null when nothing did. */
function beatsDelta(before: Score, after: Score): BeatsDelta | null {
  const was = beatsOf(before)
  const now = beatsOf(after)
  if (was === now) return null
  const set: JsonObject = {}
  for (const [id, beat] of Object.entries(now)) {
    if (was[id] !== beat) set[id] = beat
  }
  const removed = Object.keys(was).filter((id) => !(id in now))
  return Object.keys(set).length > 0 || removed.length > 0 ? { set, removed } : null
}

/**
 * A remote's operation as the main station can take it when the remote made
 * it on a piece older than `score`: where it writes the beats it writes the
 * map `score` has with what the edit did to it (`delta`) merged in, it no
 * longer removes a clip `score` has not got, and it no longer gives a sound
 * the place `score` has given it meanwhile (the source, the track and the
 * level lane of `soundOps`, named after the sound: two remotes that paint a
 * sound new to the piece at once both make them). Null when nothing is left.
 */
function caughtUp(score: Score, op: Operation, delta: BeatsDelta | null): Operation | null {
  const beats: JsonObject = { ...beatsOf(score), ...delta?.set }
  for (const id of delta?.removed ?? []) delete beats[id]
  // A clip the same operation adds is there for it to remove.
  const added = new Set<string>()
  const has = (trackId: string, id: string) =>
    added.has(id) ||
    score.tracks.some(
      (track) => track.id === trackId && track.kind === 'audio' && track.clips.some((clip) => clip.id === id),
    )
  const fit = (child: Operation): Operation | null => {
    switch (child.type) {
      case 'batch': {
        const ops = child.ops.flatMap((inner) => fit(inner) ?? [])
        return ops.length > 0 ? { ...child, ops } : null
      }
      case 'clip.add':
        added.add(child.clip.id)
        return child
      case 'clip.remove':
        return has(child.track, child.id) ? child : null
      case 'source.add':
        return score.sources.some((source) => source.id === child.source.id) ? null : child
      case 'track.add':
        return score.tracks.some((track) => track.id === child.track.id) ? null : child
      case 'lane.add':
        return score.lanes.some((lane) => lane.id === child.lane.id) ? null : child
      case 'score.setMeta':
        return BEATS_META in child.patch
          ? { ...child, patch: { ...child.patch, [BEATS_META]: beats } }
          : child
      default:
        return child
    }
  }
  return fit(op)
}

// The store ---------------------------------------------------------------------

/** What the page draws from; a new object only when one of these changed. */
export interface ArrangementSnapshot {
  strokes: readonly SampleRegion[]
  sounds: readonly ArrangementSound[]
  loopEnabled: boolean
  /** The loop brace, where it is around a part of the piece (`audio/loop-brace.ts`); null while the loop is the whole piece. */
  brace: LoopBrace | null
  /** The key of the scale bar: the chords are in it, and the scale lock snaps to it. */
  key: ScaleLock
  /** The chord loop. */
  chords: ChordSetup
  /** Active Astra album direction and modal-gravity theory state; null when unset. */
  theory: TheoryState | null
  /** How much a stroke's height on the field does to its sound, 0..1. */
  depth: number
  /** How long before the piece comes round to the same place. */
  realign: Realign
  /** How long it takes the painted lanes to all be at their start together again, in seconds. */
  meetsEverySec: number
  /** What every chance in the piece is drawn from: a stroke's passes, the chords' drift. */
  seed: number
  /** How many rows a stroke left alone sinks each time the loop comes round; 0 keeps them. */
  age: AgeRows
  /** The places on the timeline the playhead can be sent to, from the left. */
  markers: readonly Marker[]
  /** How many bars the field is. */
  bars: number
  /** The field's tempo, in beats a minute: the loop is `bars` bars of it. */
  bpm: number
  /** How the piece is read (in seconds, or in bars and beats on a grid) and the time signature its bars are in. */
  time: PieceTime
  /** The tuning the piece's keys play in, set above the root of `key` (live-mix's `tuneKey`). */
  tuning: KeyTuningId
  /** The note maker in front of the instrument (`audio/note-maker.ts`); null for none. */
  maker: PatchMaker | null
  /** The vibe of the piece: which one, and how much of it. */
  vibe: VibeSetting
  /** What the piece started on (its space, key and seed as they were drawn), or null for a plain start. */
  start: PieceStart | null
  /** What there is to perform the piece with: its scenes and cues, and how they are played (`perform.ts`). */
  perform: PerformSet
  /** The piece's visuals: pictures that follow the music, drawn on the timeline or linked to strokes (live-mix's `./visuals`). */
  visuals: VisualSet
  /** The made instrument the keys play, as the piece names it; null where it plays none. */
  instrument: MadeInstrumentRef | null
  /** Where the workstation's own knobs and faders stand: the master reverb, the Master, the keys, all painted sound, the live input. */
  controls: LiveControlValues
  canUndo: boolean
  canRedo: boolean
}

function sameControls(a: LiveControlValues, b: LiveControlValues): boolean {
  return LIVE_CONTROLS.every((spec) => a[spec.id] === b[spec.id])
}

/** A turn of the master reverb's knobs with no more than this between two moves is one undo step. */
export const CONTROL_TURN_MS = 500

/** A value read from a `meta` entry, rebuilt only when the entry's JSON changed. */
/**
 * The markers entry with every marker on the beat it stands on, in seconds at
 * `bpm`; null when its seconds are at that tempo already. The entry says
 * which tempo its seconds are at (`bpm`; one written before the field had a
 * tempo is at 120), so markers an undo brings back from another tempo can be
 * put on their beats, as strokes are.
 */
function markersAtTempo(score: Score, bpm: number): JsonObject | null {
  const entry = score.meta?.[MARKERS_META]
  if (typeof entry !== 'object' || entry === null || Array.isArray(entry)) return null
  const from = clampBpm(finite(entry.bpm, DEFAULT_BPM))
  if (from === bpm || !Array.isArray(entry.list)) return null
  const list = entry.list.map((marker): JsonValue => {
    if (typeof marker !== 'object' || marker === null || Array.isArray(marker)) return marker
    const { sec } = marker
    if (typeof sec !== 'number' || !Number.isFinite(sec)) return marker
    return { ...marker, sec: roundBeat(sec / beatSecAt(from)) * beatSecAt(bpm) }
  })
  return { ...entry, list, bpm }
}

class MetaEntry<T> {
  private json: JsonValue | undefined
  private value: T | null = null

  constructor(
    private readonly entry: string,
    private readonly read: (json: JsonValue | undefined) => T,
  ) {}

  of(score: Score): T {
    const json = score.meta?.[this.entry]
    if (this.value === null || !(json === this.json || sameJson(json, this.json))) {
      this.value = this.read(json)
    }
    this.json = json
    return this.value
  }
}

/** A small value read off the whole score, the same object for as long as it reads the same. */
class ScoreEntry<T extends object> {
  private value: T | null = null

  constructor(private readonly read: (score: Score) => T | null) {}

  of(score: Score): T | null {
    const next = this.read(score)
    if (next === null || this.value === null || !sameJson(next as unknown as JsonValue, this.value as unknown as JsonValue)) {
      this.value = next
    }
    return this.value
  }
}

function sameList<T>(a: readonly T[], b: readonly T[]): boolean {
  return a.length === b.length && a.every((item, index) => item === b[index])
}

function sameSounds(a: readonly ArrangementSound[], b: readonly ArrangementSound[]): boolean {
  return (
    a.length === b.length &&
    a.every((sound, index) => {
      const other = b[index]
      return (
        sound.sampleId === other.sampleId &&
        sound.name === other.name &&
        sound.url === other.url &&
        sound.colour === other.colour &&
        sound.local === other.local &&
        sound.folder === other.folder &&
        sound.durationSec === other.durationSec &&
        sound.strokes === other.strokes &&
        sound.channel === other.channel &&
        sound.carries === other.carries &&
        sound.laneSec === other.laneSec
      )
    })
  )
}

/** How many tempo changes fit between two undo steps in `editMark`. */
const TEMPO_EDITS_PER_SEQ = 2 ** 20

/** Where a tempo comes from: set here (typed in Find, by the agent, on a controller), or the Link session the field is in. */
export type TempoFrom = 'here' | 'session'

/**
 * How the page carries a change of tempo that an undo or a redo makes:
 * `change` makes it, and the piece was at `from` and is to be at `to`.
 */
export type TempoCarrier = (from: number, to: number, change: () => void) => void

/** The tempo an operation leaves the piece at, where it sets one (the last it sets, a batch read in order); null when it sets none. */
function tempoLeftBy(op: Operation): number | null {
  if (op.type === 'tempo.set') return clampBpm(op.segments[0]?.bpm ?? DEFAULT_BPM)
  if (op.type === 'score.replace') return tempoOf(op.score)
  if (op.type !== 'batch') return null
  let bpm: number | null = null
  for (const part of op.ops) bpm = tempoLeftBy(part) ?? bpm
  return bpm
}

/**
 * What the gesture of a tempo set here begins with, before its number. Such a
 * step is never part of another gesture's, so it holds the tempo and what
 * follows from it and nothing else.
 */
const TEMPO_GESTURE = 'tempo-'

/**
 * What a step that only set the tempo is to leave as it found it, once that
 * step has been taken back or brought back: `was` is the piece before the
 * replay and `now` the piece after it. The step wrote every stroke of a sound
 * that keeps time whole (`clipPatch`), and with it how old the stroke was
 * then: the row it had sunk to, what it had faded by at the back wall, and
 * that it had not aged away. A stroke is as old as it has grown since,
 * whatever the step says. And the step gave a length to the sounds that
 * keep time whose length the document knew when the tempo was set: one
 * decoded since, or first used since, has the length it has at the tempo
 * the piece is at now.
 */
function keptThroughTempoOps(was: Score, now: Score): Operation[] {
  const ops: Operation[] = []
  const by = tempoOf(was) / tempoOf(now)
  if (by !== 1) {
    const lengths = new Map(was.sources.map((source) => [source.id, source.durationSec]))
    for (const source of now.sources) {
      const sampleId = sampleIdOf(source.id)
      if (sampleId === null || source.durationSec == null || !keepsTime(sampleId)) continue
      // The step wrote the others.
      if (lengths.get(source.id) !== source.durationSec) continue
      ops.push({
        type: 'source.update',
        id: source.id,
        patch: { durationSec: source.durationSec * by },
      })
    }
  }
  const clips = new Map<string, Clip>()
  for (const { track } of brushTracksOf(was)) {
    for (const clip of track.clips) clips.set(clip.id, clip)
  }
  for (const { track } of brushTracksOf(now)) {
    for (const clip of track.clips) {
      const earlier = clips.get(clip.id)
      if (!earlier || earlier === clip) continue
      const before = paintOf(earlier)
      const after = paintOf(clip)
      if (
        before.row === after.row &&
        before.gainDb === after.gainDb &&
        before.gone === after.gone
      ) {
        continue
      }
      const raw = clip.meta?.paint
      const paint: JsonObject =
        typeof raw === 'object' && raw !== null && !Array.isArray(raw) ? { ...raw } : {}
      paint.row = before.row
      // As `paintMeta` writes them.
      if (before.gainDb !== 0) paint.gain = before.gainDb
      else delete paint.gain
      if (before.gone) paint.gone = true
      else delete paint.gone
      ops.push({
        type: 'clip.update',
        track: track.id,
        id: clip.id,
        // Silent while it is gone, as `goneOp` leaves it.
        patch: { ...(before.gone ? { muted: true } : {}), meta: { ...clip.meta, paint } },
      })
    }
  }
  return ops
}

/** The gesture depth changes share when no other one is open. */
const DEPTH_GESTURE = 'depth'
/** The gesture changes of the vibe's amount share when no other one is open. */
const VIBE_AMOUNT_GESTURE = 'vibe-amount'

/** True when nothing a person can change on a stroke differs between the two. */
function sameStroke(a: SampleRegion, b: SampleRegion): boolean {
  if (a === b) return true
  return (
    a.sampleId === b.sampleId &&
    a.variant === b.variant &&
    sameChords(a.chords, b.chords) &&
    a.stay === b.stay &&
    sameWay(a.way, b.way) &&
    a.startSec === b.startSec &&
    a.durationSec === b.durationSec &&
    a.offsetSec === b.offsetSec &&
    clipPhaseSec(a) === clipPhaseSec(b) &&
    a.fadeInSec === b.fadeInSec &&
    a.fadeOutSec === b.fadeOutSec &&
    a.row === b.row &&
    a.rows === b.rows &&
    a.gainDb === b.gainDb &&
    a.muted === b.muted &&
    a.reversed === b.reversed &&
    a.chance === b.chance &&
    (a.automation === b.automation ||
      (a.automation.length === b.automation.length &&
        a.automation.every(
          ([t, value], index) => t === b.automation[index][0] && value === b.automation[index][1],
        )))
  )
}

/**
 * True when the two lists hold the same strokes as far as a length cut from
 * one of them goes: stroke for stroke by id, with nothing a person can change
 * and nothing the piece has learned about them (a decoded length, a name)
 * different. The order is left out: a stroke keeps its place in the stack by
 * its id.
 */
function sameStrokes(a: readonly SampleRegion[], b: readonly SampleRegion[]): boolean {
  if (a === b) return true
  if (a.length !== b.length) return false
  const was = new Map(a.map((stroke) => [stroke.id, stroke]))
  return b.every((stroke) => {
    const earlier = was.get(stroke.id)
    return (
      earlier !== undefined &&
      sameStroke(earlier, stroke) &&
      earlier.sourceDurationSec === stroke.sourceDurationSec &&
      earlier.fixedLength === stroke.fixedLength &&
      earlier.name === stroke.name &&
      earlier.url === stroke.url
    )
  })
}

/**
 * The page's handle on the arrangement. Edits hand it the strokes as they
 * should be; it writes the difference to the document. A user's edit is an
 * undo step (one per gesture); what the app works out for itself, such as a
 * decoded sound's length, is written without one.
 */
export class Arrangement {
  readonly document: ScoreDocument
  private gesture: string | null = null
  private gestureCount = 0
  /**
   * The strokes painted or changed since the loop last came round. They sit
   * the next pass of age out. Not saved: a piece that is opened starts
   * with every stroke left alone.
   */
  private readonly touched = new Set<string>()
  /**
   * The passes of age that came round while a gesture was open, each as the
   * strokes that sit it out. The field does not move under a pointer that is
   * holding it: what the pointer holds is written from where it was picked
   * up, which would put an aged stroke back. They land when the gesture ends.
   */
  private owed: ReadonlySet<string>[] = []
  /**
   * The strokes the open gesture has painted or changed. They sit out every
   * pass it holds up: what is let go of stays where it was put.
   */
  private readonly held = new Set<string>()
  /**
   * The open gesture is a figure being typed into a field, with the steps
   * there were to undo before its first key; null when no figure is. A drag
   * begun meanwhile takes the gesture over, and the figure is no longer its.
   */
  private typing: { before: readonly number[] } | null = null
  /** The step `undoSince` took back for good, by its number: redo does not bring it back. */
  private takenBack: number | null = null
  /**
   * How many numbers the pieces before this one used up. The document numbers
   * a new piece's steps from one again, and whoever kept a step's number (the
   * agent pane's Undo on a row, a throw Scatter would take back) would find it
   * again on a step of the new piece and take that back. Added to every
   * number handed out, so one is never given twice while the page is up.
   */
  private stepsBefore = 0
  /** How many numbers this piece has used up so far: what the next piece counts on from. */
  private stepsOfThis = 0
  /** How many pieces were on the field before this one; see `piece`. */
  private piecesBefore = 0
  /** The load under way is of the piece that is on the field, as the main station has it: no other piece (`adopt`). */
  private madeAgain = false
  // Tempo changes that were no undo step (a Link session's) since this arrangement was put here; see `editMark`.
  private tempoEdits = 0
  // The run of tempos set here that is going on: an encoder's clicks, or a tempo's taps, are one undo step.
  private tempoTurn: { gesture: string; atMs: number } | null = null
  private tempoTurns = 0
  /** How the page carries a tempo that an undo or a redo brings back; see `onTempoReplayed`. */
  private tempoCarrier: TempoCarrier | null = null
  // The score `changeMark` last named, and the number it gave it.
  private markedScore: Score | null = null
  private scoreMarks = 0
  /**
   * The piece as it was when the open gesture first changed its length. Every
   * length the gesture tries is cut from this, so a handle dragged in and back
   * out again loses nothing. An edit of the strokes or the markers made under
   * the gesture by anything else ends it: the next length is cut from the
   * piece as that edit left it, or it would take the edit back. `bars` is how
   * long that piece was.
   */
  private lengthBase: {
    bpm: number
    bars: number
    strokes: readonly SampleRegion[]
    markers: readonly Marker[]
  } | null = null
  // The turn of a reverb knob that is going on: its moves are one undo step.
  private controlTurn: { id: LiveControlId; gesture: string; atMs: number } | null = null
  private controlTurns = 0
  /** The main station this arrangement follows, on a remote; null where the piece is this station's own. */
  private main: MainStation | null = null
  /** True while an operation another station made is going into the document; see `arrive`. */
  private arriving = false
  // The undo steps handed to the main station so far; see `handOver`.
  private handedSteps = 0
  // The steps of remotes that came with no name of their own; see `applyFrom`.
  private unnamedSteps = 0
  /** Whoever listens with `onChange`: told, too, when the main station's history moved with the document as it was. */
  private readonly watchers = new Set<{ listener: () => void }>()
  private snapshotValue: ArrangementSnapshot | null = null
  private snapshotScore: Score | null = null
  private readonly keyEntry = new MetaEntry(KEY_META, scaleLockFrom)
  private readonly tuningEntry = new MetaEntry(TUNING_META, tuningFrom)
  private readonly vibeEntry = new MetaEntry(VIBE_META, readVibe)
  private readonly makerEntry = new MetaEntry(MAKER_META, makerFrom)
  private readonly startEntry = new MetaEntry(START_META, readStart)
  private readonly chordsEntry = new MetaEntry(CHORDS_META, chordsFromJson)
  private readonly theoryEntry = new MetaEntry(THEORY_META, theoryStateFromJson)
  private readonly markersEntry = new MetaEntry(MARKERS_META, markersFromJson)
  private readonly performEntry = new MetaEntry(PERFORM_META_KEY, normalisePerformSet)
  private readonly visualsEntry = new MetaEntry(VISUALS_META, visualsFromJson)
  private readonly instrumentEntry = new ScoreEntry(madeInstrumentOf)
  private readonly timeEntry = new ScoreEntry(timeOf)
  private readonly braceEntry = new ScoreEntry(braceOf)
  /** Whether the transport runs over the loop brace (`audio/loop-brace.ts`), or the piece is heard whole whatever its brace. */
  readonly bracePlays: boolean
  /** How many channels a sound's audio has, where the page has it (`listenWith`). */
  private ear: ((sampleId: number) => number | undefined) | null = null
  private place: ((sampleId: number) => string | undefined) | null = null

  /**
   * `bracePlays`: the piece is played under its loop brace, by an engine that
   * follows it through `PlayedDocument` (`played-piece.ts`), as the page's
   * is. Left out, the brace is kept and read like the rest of the piece and
   * the piece is heard whole, as the player plays a published one.
   */
  constructor(score: Score = createArrangementScore(), options: { bracePlays?: boolean } = {}) {
    this.bracePlays = options.bracePlays ?? false
    // A piece saved while a device went by another id opens on the id of today (`audio/device-ids.ts`),
    // one saved while a device's numbers meant something else with the numbers that sound as they did
    // (`audio/device-versions.ts`), one saved while a pan took a sound in one channel down with the
    // sounds to listen for named (`audio/one-channel.ts`), and one saved with strokes on variants with
    // each on the audio it plays (`saved-variants.ts`).
    this.document = new ScoreDocument(withVariantsHeld(withPanOfToday(withCurrentSettings(withCurrentIds(score)))))
    // The field is read at this document's tempo and length from here on
    // (`audio/tempo.ts`). The length can come back with an undo, so it is kept
    // up with every change, ahead of whoever else listens to the document.
    // The tempo comes with a piece loaded past `replace` as well: the engine
    // loads an empty one over a piece it cannot play (`audio/live-engine.ts`).
    this.document.onChange((change) => {
      // Read once and put down: what a later listener does in answer to this change is an edit made here.
      const arrived = this.arriving
      this.arriving = false
      if (change.kind === 'load') {
        // The document's count starts over with every load, the engine's past `replace` as well:
        // the numbers go on from the piece before, ahead of whoever reads them on hearing of it.
        this.stepsBefore += this.stepsOfThis
        if (!this.madeAgain) this.piecesBefore += 1
      }
      this.stepsOfThis = this.document.log.lastSeq
      // A change of tempo made here has set the field already (`setTempo`).
      // One another station made comes with its operation, and whoever else
      // hears of this change reads the field at the new tempo too.
      if (arrived || change.kind === 'load') setFieldTempo(tempoOf(this.document.score))
      setFieldTo(this.document.score)
      // And the stretch of it the loop comes round on, which an undo can bring back as well (`audio/loop-brace.ts`).
      if (this.bracePlays) setPlayedLoop(playedBraceOf(this.document.score))
      if (!arrived) this.handOver(change)
    })
    setFieldTo(this.document.score)
    const bpm = tempoOf(this.document.score)
    setFieldTempo(bpm)
    // Said by every arrangement, as the tempo and the length are: one that plays whole says so.
    setPlayedLoop(this.bracePlays ? playedBraceOf(this.document.score) : null)
    this.amend(tempoOps(this.document.score, bpm), 'Tempo')
    this.amend(mixUpgradeOps(this.document.score), 'Mix')
    this.tidy()
    this.settle()
  }

  get score(): Score {
    return this.document.score
  }

  get strokes(): readonly SampleRegion[] {
    return this.snapshot.strokes
  }

  /** Stable between changes, so it can back `useSyncExternalStore`. */
  get snapshot(): ArrangementSnapshot {
    const score = this.document.score
    // The history is the main station's while this arrangement follows one.
    const canUndo = this.main ? this.main.canUndo : this.document.canUndo
    const canRedo = this.canRedo
    const previous = this.snapshotValue
    if (
      previous &&
      this.snapshotScore === score &&
      previous.canUndo === canUndo &&
      previous.canRedo === canRedo
    ) {
      return previous
    }
    const strokes = strokesOf(score)
    const sounds = soundsOf(score)
    const controls = liveControlsOf(score)
    const next: ArrangementSnapshot = {
      strokes: previous && sameList(previous.strokes, strokes) ? previous.strokes : strokes,
      sounds: previous && sameSounds(previous.sounds, sounds) ? previous.sounds : sounds,
      loopEnabled: score.transport.loop.enabled,
      brace: this.braceEntry.of(score),
      key: this.keyEntry.of(score),
      chords: this.chordsEntry.of(score),
      theory: this.theoryEntry.of(score),
      depth: depthAmountOf(score),
      realign: realignOf(score),
      meetsEverySec: meetsEverySecOf(score),
      seed: seedOf(score),
      age: ageRowsOf(score),
      markers: this.markersEntry.of(score),
      bpm: tempoOf(score),
      vibe: this.vibeEntry.of(score),
      start: this.startEntry.of(score),
      perform: this.performEntry.of(score),
      visuals: this.visualsEntry.of(score),
      instrument: this.instrumentEntry.of(score),
      bars: barsOf(score),
      time: this.timeEntry.of(score) ?? timeOf(score),
      tuning: this.tuningEntry.of(score),
      maker: this.makerEntry.of(score),
      controls: previous && sameControls(previous.controls, controls) ? previous.controls : controls,
      canUndo,
      canRedo,
    }
    this.snapshotScore = score
    const unchanged =
      previous &&
      previous.strokes === next.strokes &&
      previous.sounds === next.sounds &&
      previous.loopEnabled === next.loopEnabled &&
      previous.brace === next.brace &&
      previous.key === next.key &&
      previous.chords === next.chords &&
      previous.theory === next.theory &&
      previous.depth === next.depth &&
      previous.realign === next.realign &&
      previous.meetsEverySec === next.meetsEverySec &&
      previous.seed === next.seed &&
      previous.age === next.age &&
      previous.markers === next.markers &&
      previous.bpm === next.bpm &&
      previous.vibe === next.vibe &&
      previous.start === next.start &&
      previous.perform === next.perform &&
      previous.visuals === next.visuals &&
      previous.instrument === next.instrument &&
      previous.bars === next.bars &&
      previous.time === next.time &&
      previous.tuning === next.tuning &&
      previous.maker === next.maker &&
      previous.controls === next.controls &&
      previous.canUndo === canUndo &&
      previous.canRedo === canRedo
    this.snapshotValue = unchanged ? previous : next
    return this.snapshotValue
  }

  onChange(listener: () => void): () => void {
    const watcher = { listener }
    this.watchers.add(watcher)
    const off = this.document.onChange(() => listener())
    return () => {
      off()
      this.watchers.delete(watcher)
    }
  }

  // Edits -----------------------------------------------------------------------

  /**
   * Gives a sound its source, track and level lane if it has none yet. Not an
   * undo step: the track stays once made, like the mixer row it backs.
   */
  ensureSound(sound: SoundSpec): void {
    this.addSound(soundOps(this.document.score, { ...sound, folder: sound.folder ?? this.folderOf(sound.sampleId) }))
  }

  /**
   * Says which folder added under Local a local sound's file is in, where
   * the page lists such folders. What it answers is kept once for a sound,
   * when the sound is first given its place in the document: the folder it
   * is painted from stays its own (`watchedIds`), whatever file of its name
   * stands in for it on a day that folder is not listed.
   */
  placeWith(place: ((sampleId: number) => string | undefined) | null): void {
    this.place = place
  }

  private folderOf(sampleId: number): string | undefined {
    return sampleId < 0 ? (this.place?.(sampleId) ?? undefined) : undefined
  }

  /** The mixer level of a sound's track (1 is unity), or null while the sound has no track. */
  soundLevel(sampleId: number): number | null {
    const id = brushTrackName(sampleId)
    const track = this.document.score.tracks.find((candidate) => candidate.id === id)
    return track ? track.strip.level : null
  }

  /**
   * Merges the channel `from` plays through into the one `into` plays
   * through (`channel-merge.ts`): both play through one strip from then on,
   * the second channel's, with its level, pan, mute and solo. Of the two
   * chains of effects one is kept, `keep`: left out, the chain of the
   * channel that has one, and the second channel's when both have. The
   * strokes stay as they are. One undo step. False, with nothing changed,
   * when the two are one channel already or either sound has no track.
   */
  mergeChannel(from: number, into: number, keep?: KeptChain): boolean {
    return this.ownStep((score) => {
      const choice = channelChoice(score, from, into)
      if (!choice) return null
      return {
        // Which chain is kept is only a question where both channels have one.
        ops: mergeOps(score, choice.from.sampleId, choice.into.sampleId, choice.ask ? (keep ?? choice.keep) : choice.keep),
        label: `Merge ${choice.from.name} into ${choice.into.name}`,
      }
    })
  }

  /**
   * Splits a sound off the channel it was merged into: it has a strip of its
   * own again, at the channel's level, pan, mute and solo, and the channel
   * keeps its effects. Given the sound a channel is named after, every sound
   * merged into it is split off. One undo step. Returns the sounds that were
   * split off; none, with nothing changed, when there was nothing to split.
   */
  splitChannel(sampleId: number): readonly number[] {
    let sounds: readonly number[] = []
    const done = this.ownStep((score) => {
      const split = splitOps(score, sampleId)
      if (!split) return null
      sounds = split.sounds
      const name = (id: number) => soundMeta(sourceOf(score, id)).name ?? `Sample ${id}`
      return {
        ops: split.ops,
        label:
          split.sounds.length === 1
            ? `Split ${name(split.sounds[0])} from ${name(split.channel)}`
            : `Split the sounds of ${name(split.channel)}`,
      }
    })
    return done ? sounds : []
  }

  /** The other sounds of the channel a sound plays through, in the order they were first used. */
  mergedInto(sampleId: number): readonly number[] {
    return mergedInto(this.document.score, sampleId)
  }

  /**
   * An edit as one undo step of its own, whatever was being done: what was in
   * hand goes on after it. The edit is worked out once what was in hand has
   * landed, from the document as that leaves it. False when there is nothing
   * to do, and then what was in hand is left as it is: a drag is not cut in two
   * by a merge of two sounds that are one channel already.
   */
  private ownStep(edit: (score: Score) => { ops: Operation[]; label: string } | null): boolean {
    const some = (made: { ops: Operation[] } | null): boolean => made !== null && made.ops.length > 0
    if (!some(edit(this.document.score))) return false
    // Ended first: a pass that came round while the pointer was down ages the strokes as the gesture closes.
    const held = this.suspendGesture()
    this.controlTurn = null
    this.tempoTurn = null
    this.lengthBase = null
    const made = edit(this.document.score)
    const done = some(made)
    if (made && done) this.step({ type: 'batch', ops: made.ops, label: made.label }, made.label)
    this.resumeGesture(held)
    return done
  }

  /**
   * Makes the document hold exactly `next`. Outside a gesture this is one
   * undo step; inside one, every commit until `endGesture` is the same step.
   * One thing is not taken as given: a stroke of a sound that keeps time and
   * ends, laid longer than what is left of the sound, ends with the sound
   * (`heldToSound`), whoever laid it and how.
   */
  commit(given: readonly SampleRegion[], label: string, also: readonly Operation[] = []): void {
    const next = given.map(heldToSound)
    this.touch(this.strokes, next)
    this.prepare(next)
    // `also` rides in the same step: what an edit changes besides the strokes.
    const score = this.document.score
    const changes = [...arrangementOps(score, next), ...also]
    if (changes.length === 0) return
    // A visual goes with the stroke it is linked to: on with its first part when the stroke is cut, and away with it.
    const visuals = this.visualsEntry.of(score)
    const carried = carryVisualLinks(visuals, this.strokes, next)
    if (carried !== visuals) {
      changes.push({ type: 'score.setMeta', patch: { [VISUALS_META]: isEmptyVisualSet(carried) ? null : visualsToJson(carried) } })
    }
    // An edit under a held end of the piece: the next length is cut from the piece as this leaves it.
    this.lengthBase = null
    // And so does clearing out the strokes that have aged away since the last one,
    // where the piece plays. A remote leaves them in: that they aged away was the
    // main station's to write, and so is taking them out.
    const sweep = this.main ? [] : sweepOps(score, beatsFor(score, next, undefined, tempoOf(score)))
    const ops = [...changes, ...sweep]
    const op: Operation = ops.length === 1 ? ops[0] : { type: 'batch', ops, label }
    if (this.gesture) {
      this.document.apply(op, { gesture: this.gesture, label })
      return
    }
    this.document.apply(op, { label })
    // Two quick edits stay two undo steps.
    this.document.endGesture()
  }

  /**
   * A commit as one undo step of its own, whatever was being done: what was in
   * hand goes on after it (`ownStep`). For an edit that lands when it is ready
   * and not when the pointer is up, as a merge of strokes does once its render
   * is back: made under a drag of another stroke it would otherwise be one step
   * with the drag, and one undo would take back both.
   */
  commitApart(next: readonly SampleRegion[], label: string, also: readonly Operation[] = []): void {
    const held = this.suspendGesture()
    this.commit(next, label, also)
    this.resumeGesture(held)
  }

  /** Everything committed until `endGesture` undoes in one go: a drag, a painted stroke, an erase. */
  beginGesture(): void {
    this.document.endGesture()
    this.gestureCount += 1
    this.gesture = `paint-${this.gestureCount}`
    this.typing = null
    this.held.clear()
    this.lengthBase = null
  }

  endGesture(): void {
    this.gesture = null
    this.typing = null
    this.lengthBase = null
    this.document.endGesture()
    // The loop came round while the pointer was down: the strokes age now.
    const owed = this.owed
    this.owed = []
    if (owed.length > 0) this.land(owed, this.held)
    this.held.clear()
  }

  /** Whether a gesture is open: a pointer is down, and what it commits is one undo step. */
  get gestureOpen(): boolean {
    return this.gesture !== null
  }

  /**
   * Closes an open gesture so an edit of its own can be made under the same
   * pointer-down, and gives back the strokes it was holding out of age.
   * Null when no gesture was open.
   */
  private suspendGesture(): ReadonlySet<string> | null {
    const held = this.gesture ? new Set(this.held) : null
    const typing = this.typing
    this.endGesture()
    // A figure being typed is still being typed when the gesture opens again.
    this.typing = held ? typing : null
    return held
  }

  /** Opens again what `suspendGesture` closed, still holding the strokes it held. */
  private resumeGesture(held: ReadonlySet<string> | null): void {
    if (!held) return
    const typing = this.typing
    this.beginGesture()
    this.typing = typing
    for (const id of held) this.held.add(id)
  }

  /**
   * A figure is being typed into a field: every commit from its first key
   * until `endTyping` undoes in one go, as a drag does, however many keys it
   * takes. Called at every key; only the first opens the gesture. Under a
   * gesture that is open already (a drag on the field) the figure is part of
   * that one.
   */
  beginTyping(): void {
    if (this.gesture) return
    const before = this.undoSteps
    this.beginGesture()
    this.typing = { before }
  }

  /**
   * The field was left, or its figure taken with Return: the one step is
   * closed. With `kept` false (Escape) what was typed is taken back as if it
   * had not been, and leaves no step. Nothing when no figure is being typed,
   * or a drag has taken the gesture over since.
   *
   * On a remote the step is the main station's to take back, which it does
   * while that step is still its last (`retract`): never by a plain undo
   * there, which would take back whatever that station did last. So what was
   * typed stays for now, and the steps there were before its first key are
   * handed back for whoever sends the main station that word. Null otherwise.
   */
  endTyping(kept = true): readonly number[] | null {
    const typing = this.typing
    if (!typing) return null
    this.endGesture()
    if (kept) return null
    if (this.main) return typing.before
    this.undoSince(typing.before)
    return null
  }

  /** A sound finished decoding: the document learns its length and strokes waiting on it take it. */
  sourceLoaded(sampleId: number, durationSec: number): void {
    // The main station decodes the sound too, and the length comes from there.
    if (this.main) return
    const source = sourceOf(this.document.score, sampleId)
    if (!source) return
    if (source.durationSec !== durationSec) {
      this.amend(
        [{ type: 'source.update', id: source.id, patch: { durationSec } }],
        'Sound decoded',
      )
    }
    // The piece a length drag cuts from learns it too, over the field as the
    // drag found it: the next length would write its strokes back as they
    // were before the sound arrived.
    if (this.lengthBase) {
      const fieldSec = loopLengthAt(this.lengthBase.bpm, this.lengthBase.bars, barBeatsIn(this.document.score))
      this.lengthBase = {
        ...this.lengthBase,
        strokes: this.lengthBase.strokes.map((stroke) =>
          stroke.sampleId === sampleId ? applySourceDuration(stroke, durationSec, fieldSec) : stroke,
        ),
      }
    }
    this.settle()
  }

  /**
   * A sound goes by another name now (it was made again, or the key moved
   * the note in its name): its strokes take the name. Not an undo step, since
   * the name follows the sound and not what a person did to the timeline.
   */
  soundRenamed(sampleId: number, name: string): void {
    if (this.main) return
    const source = sourceOf(this.document.score, sampleId)
    if (!source || soundMeta(source).name === name) return
    this.amend(
      [{ type: 'source.update', id: source.id, patch: { meta: { ...source.meta, name } } }],
      'Sound renamed',
    )
  }

  /** The loop switch: an undo step. */
  setLoopEnabled(enabled: boolean): void {
    if (this.document.score.transport.loop.enabled === enabled) return
    this.step({ type: 'transport.loop', enabled }, enabled ? 'Loop on' : 'Loop off')
    // Played through once, the lanes have nothing to come round to. Derived:
    // an undo of the switch works them out again (`settle`).
    this.amend(laneOps(this.document.score), 'Lane lengths')
  }

  /** The loop brace, where it is around a part of the piece; null while the loop is the whole piece. */
  get brace(): LoopBrace | null {
    return this.snapshot.brace
  }

  /**
   * Loop Selection: the brace goes around a stretch
   * of the timeline and the loop is switched on, in one undo step. Nothing
   * else of the piece changes: what lies outside the brace stays, unheard
   * while the loop is on (`audio/loop-brace.ts`). The stretch is held inside
   * the piece and is the shortest loop at the least; one that comes to the
   * whole piece takes the brace off. A stretch that is none (a time that is
   * no number, or one that lies wholly outside the piece) changes nothing.
   * Returns the brace the piece now has, null for the whole piece.
   */
  loopAround(startSec: number, endSec: number): LoopBrace | null {
    const score = this.document.score
    const bpm = tempoOf(score)
    const pieceSec = fieldSecOf(score)
    if (!Number.isFinite(startSec) || !Number.isFinite(endSec)) return this.brace
    if (Math.min(startSec, endSec) >= pieceSec || Math.max(startSec, endSec) <= 0) return this.brace
    const brace = fitBrace(startSec, endSec, pieceSec)
    const ops: Operation[] = []
    if (!sameBrace(brace, braceOf(score))) {
      ops.push({ type: 'score.setMeta', patch: { [BRACE_META]: brace ? braceToJson(brace, bpm) : null } })
    }
    if (!score.transport.loop.enabled) ops.push({ type: 'transport.loop', enabled: true })
    if (ops.length === 0) return this.brace
    const label = brace ? 'Loop selection' : 'Loop the whole piece'
    this.step(ops.length === 1 ? ops[0] : { type: 'batch', ops, label }, label)
    // The loop may have been off: the lanes have something to come round to again (`setLoopEnabled`).
    this.amend(laneOps(this.document.score), 'Lane lengths')
    return this.brace
  }

  /**
   * The loop is the whole piece again: the brace comes off, in one undo step.
   * Whether the loop is on stays as it is. False, with nothing changed, where
   * the loop was the whole piece already.
   */
  loopWhole(): boolean {
    const score = this.document.score
    if (!braceOf(score)) return false
    this.step({ type: 'score.setMeta', patch: { [BRACE_META]: null } }, 'Loop the whole piece')
    return true
  }

  /**
   * One of the workstation's own knobs and faders (`audio/live-controls.ts`):
   * the master reverb, the Master, the level and pan of the keys, of all
   * painted sound and of the live input, and its monitor switch. An edit of
   * the document like any other, which the engine follows. A whole turn is
   * one undo step: a fader's moves fold together by themselves (the
   * document's history does that for a strip), and a reverb knob's are joined
   * while no more than `CONTROL_TURN_MS` passes between two of them.
   */
  setControl(id: LiveControlId, value: number, nowMs: number = Date.now()): void {
    const ops = liveControlOps(this.document.score, id, value)
    if (ops.length === 0) return
    const label = liveControlLabel(id)
    if (this.gesture) {
      this.document.apply(ops[0], { gesture: this.gesture, label, atMs: nowMs })
      return
    }
    if (liveControl(id).target.kind !== 'device') {
      this.controlTurn = null
      this.document.apply(ops[0], { label, atMs: nowMs })
      return
    }
    const turn = this.controlTurn
    if (!turn || turn.id !== id || nowMs - turn.atMs > CONTROL_TURN_MS) {
      this.controlTurns += 1
      this.controlTurn = { id, gesture: `control-${this.controlTurns}`, atMs: nowMs }
      // Sealed in front: the turn does not join whatever came before it.
      this.document.endGesture()
    } else {
      turn.atMs = nowMs
    }
    this.document.apply(ops[0], { gesture: this.controlTurn!.gesture, label, atMs: nowMs })
  }

  /** The key of the scale bar, and with it of the chords: an undo step. */
  setKey(key: ScaleLock): void {
    const current = this.keyEntry.of(this.document.score)
    if (current.root === key.root && current.scale === key.scale) return
    this.setMeta(KEY_META, { root: key.root, scale: key.scale }, 'Change key')
  }

  /**
   * The tuning the keys play in: an undo step. A gamelan or maqam tuning
   * puts the key in the scale it is laid on in the same step, on the same
   * root; another scale picked afterwards leaves the tuning as it is. A key
   * given beside it is set in the same step instead.
   */
  setTuning(tuning: KeyTuningId, key?: ScaleLock): void {
    const score = this.document.score
    const patch: JsonObject = {}
    if (this.tuningEntry.of(score) !== tuning) patch[TUNING_META] = tuningEntry(tuning)
    const now = this.keyEntry.of(score)
    const next = key ?? { root: now.root, scale: KEY_TUNING_SCALES[tuning] ?? now.scale }
    if (next.root !== now.root || next.scale !== now.scale) patch[KEY_META] = { root: next.root, scale: next.scale }
    if (Object.keys(patch).length > 0) this.step({ type: 'score.setMeta', patch }, 'Change tuning')
  }

  /**
   * The note maker in front of the instrument, or none: an undo step. Moves
   * of one control under one `drag` are one step, as a knob in hand is.
   */
  setMaker(maker: PatchMaker | null, label: string, drag?: string): void {
    if (sameMaker(maker, this.makerEntry.of(this.document.score))) return
    const op: Operation = { type: 'score.setMeta', patch: { [MAKER_META]: makerEntry(maker) } }
    if (drag === undefined) this.step(op, label)
    else this.document.apply(op, { gesture: this.gesture ?? `maker-${drag}`, label })
  }

  /**
   * The chord loop, and whether it drifts: an undo step. Where a drifting
   * loop has got to is not kept here; it is worked out from these chords, the
   * seed and the round that is playing (`chordDrift`).
   */
  setChords(chords: ChordSetup, label: string): void {
    const next = chordsToJson(chords)
    if (sameJson(chordsToJson(this.chordsEntry.of(this.document.score)), next)) return
    this.setMeta(CHORDS_META, next, label)
  }

  /** Active Astra album direction and modal-gravity theory state, or null. */
  get theory(): TheoryState | null {
    return this.theoryEntry.of(this.document.score)
  }

  /** Sets or clears the theory state: one undo step. */
  setTheory(theory: TheoryState | null, label = 'Update theory'): void {
    const next = theoryStateToJson(theory)
    const current = theoryStateToJson(this.theoryEntry.of(this.document.score))
    if (sameJson(current, next)) return
    this.step({ type: 'score.setMeta', patch: { [THEORY_META]: next } }, label)
  }

  /**
   * Atomically writes theory state, optional key/chord shifts, and optional
   * per-sound stroke gain/chance adjustments as a single undoable step.
   */
  applyTheoryBundle(
    theory: TheoryState | null,
    patch: {
      key?: ScaleLock
      chords?: ChordSetup
      strokeEdits?: readonly { sampleId: number; gainDeltaDb?: number; chance?: number }[]
    },
    label: string,
  ): void {
    const score = this.document.score
    const metaPatch: JsonObject = { [THEORY_META]: theoryStateToJson(theory) }
    if (patch.key) metaPatch[KEY_META] = { root: patch.key.root, scale: patch.key.scale }
    if (patch.chords) metaPatch[CHORDS_META] = chordsToJson(patch.chords)

    const ops: Operation[] = [{ type: 'score.setMeta', patch: metaPatch }]
    if (patch.strokeEdits && patch.strokeEdits.length > 0) {
      const bySample = new Map<number, { gainDeltaDb?: number; chance?: number }>()
      for (const edit of patch.strokeEdits) bySample.set(edit.sampleId, edit)
      const current = settledStrokes(score)
      let touched = false
      const updated = current.map((stroke) => {
        const edit = bySample.get(stroke.sampleId)
        if (!edit) return stroke
        touched = true
        const nextGainDb =
          edit.gainDeltaDb !== undefined
            ? Math.max(-24, Math.min(12, stroke.gainDb + edit.gainDeltaDb))
            : stroke.gainDb
        const nextChance = edit.chance !== undefined ? clampChance(edit.chance) : stroke.chance
        return { ...stroke, gainDb: nextGainDb, chance: nextChance }
      })
      if (touched) ops.push(...arrangementOps(score, updated, depthAmountOf(score)))
    }
    this.step(ops.length === 1 ? ops[0] : { type: 'batch', ops, label }, label)
  }

  /**
   * The seed everything left to chance is drawn from: another seed is
   * another take of the same piece. An undo step, so the take before is one
   * undo away.
   */
  setSeed(seed: number): void {
    const next = clampSeed(seed)
    if (next === seedOf(this.document.score)) return
    this.step({ type: 'transport.seed', seed: next }, `Seed ${next}`)
  }

  /**
   * How much a stroke's height on the field does to its sound, 0..1. Every
   * stroke is rewritten for it in the same step, and changes that follow one
   * another with no other edit between them undo together, so stepping the
   * depth down to where it sounds right is one undo.
   */
  setDepth(amount: number): void {
    const score = this.document.score
    const depth = clampDepthAmount(amount)
    if (depth === depthAmountOf(score)) return
    const ops: Operation[] = [
      { type: 'score.setMeta', patch: { [DEPTH_META]: { amount: depth } } },
      ...arrangementOps(score, settledStrokes(score), depth),
    ]
    const label = 'Change depth'
    const op: Operation = ops.length === 1 ? ops[0] : { type: 'batch', ops, label }
    this.document.apply(op, { gesture: this.gesture ?? DEPTH_GESTURE, label })
  }

  /** The field's tempo, in beats a minute. */
  get bpm(): number {
    return tempoOf(this.document.score)
  }

  /**
   * The field's tempo. Every stroke stays on its beat: its start is rewritten
   * to where that beat is at the new tempo, in the same change as the tempo
   * and the loop's new length. Lengths stay as they are, since the sound
   * plays at its own speed, so a stroke near the end can ring past it. A
   * sound that keeps time is the exception (a drum loop, a pulse): it is
   * played at the tempo of the piece, so it and its strokes are as many beats
   * long as they were, and the page renders it again there (use-generate.ts).
   *
   * Set here it is an undo step of its own, sealed on both sides: two tempos
   * typed in Find are two steps. A control under a hand says how far apart
   * two tempos of its one run may be (`runMs`: an encoder's clicks, a tempo's
   * taps), and that run is the one step, so an encoder turned from 120 to 96
   * is taken back in one go. Under an open gesture it is still a step of its
   * own, and what the gesture goes on to do is another after it: an Escape
   * that takes back what was typed does not take a tempo with it. From a Link
   * `session` it is no step at all (see the top of this file). Returns the
   * tempo the field now has.
   */
  setTempo(bpm: number, by: TempoFrom = 'here', runMs = 0, nowMs: number = Date.now()): number {
    const score = this.document.score
    const from = tempoOf(score)
    const next = clampBpm(bpm)
    const run = by === 'here' && runMs > 0
    const turn = run ? this.tempoTurn : null
    const goesOn = turn !== null && nowMs - turn.atMs <= runMs
    if (next === from) {
      // A click or a tap that leaves the figure where it is: its run goes on all the same.
      if (goesOn) turn.atMs = nowMs
      return from
    }
    const beat = beatSecAt(next)
    const stretch = from / next
    const moved = settledStrokes(score).map((stroke) => ({
      ...(keepsTime(stroke.sampleId) ? stretched(stroke, stretch) : stroke),
      startSec: roundBeat(stroke.startSec / beatSecAt(from)) * beat,
    }))
    const ops = [
      ...tempoOps(score, next),
      // The length each sound that keeps time will have once it is rendered at the new tempo: its strokes
      // repeat it by that length, and are written against it below. The render says it to the sample.
      ...timedSourceOps(score, stretch),
      ...arrangementOps(score, withSourcesStretched(moved, stretch), depthAmountOf(score), undefined, next),
    ]
    const markers = markersAtTempo(score, next)
    if (markers) ops.push({ type: 'score.setMeta', patch: { [MARKERS_META]: markers } })
    // The lanes are lengths of the field: they stretch with it, so sounds that
    // had slid apart stay as far apart, in beats, as they were.
    ops.push(...laneOps(score, realignOf(score), loopLengthAt(next, barsOf(score), barBeatsIn(score))))
    // The piece a length drag cuts from stays on its beats too, so the drag
    // can still give back what it cut off at the other tempo.
    if (this.lengthBase) {
      const beats = (sec: number) => roundBeat(sec / beatSecAt(this.lengthBase!.bpm)) * beat
      const kept = this.lengthBase.bpm / next
      this.lengthBase = {
        bpm: next,
        bars: this.lengthBase.bars,
        strokes: withSourcesStretched(
          this.lengthBase.strokes.map((stroke) => ({
            ...(keepsTime(stroke.sampleId) ? stretched(stroke, kept) : stroke),
            startSec: beats(stroke.startSec),
          })),
          kept,
        ),
        markers: this.lengthBase.markers.map((marker) => ({ ...marker, sec: beats(marker.sec) })),
      }
    }
    const label = 'Change tempo'
    // Before the document says it changed: whoever hears that reads the field at the new tempo.
    setFieldTempo(next)
    if (by === 'session') {
      this.tempoEdits += 1
      this.amend(ops, label)
      return next
    }
    const op: Operation = { type: 'batch', ops, label }
    // Under a name of its own, never the open gesture's: the history joins what shares a name, so
    // the tempo is a step by itself and what the gesture does next is another one after it.
    let gesture: string
    if (goesOn) {
      turn.atMs = nowMs
      gesture = turn.gesture
    } else {
      this.tempoTurns += 1
      gesture = `${TEMPO_GESTURE}${this.tempoTurns}`
      this.tempoTurn = run ? { gesture, atMs: nowMs } : null
      // Sealed in front: it does not join whatever came before it.
      this.document.endGesture()
    }
    this.document.apply(op, { gesture, label, atMs: nowMs })
    // And behind, where it is no part of a run: the next tempo is another step.
    if (!run) this.document.endGesture()
    return next
  }

  /**
   * The page says how a tempo that an undo or a redo brings back is carried
   * through what plays and what it holds in seconds, as it does for a tempo
   * that is set: `carry` is called with the tempo before and after, and with
   * `change`, which takes the step. The field is at the tempo after once
   * `change` has run; where the step was refused it throws, with nothing
   * changed. Null takes the page's word away, and the step is taken alone.
   */
  onTempoReplayed(carry: TempoCarrier | null): void {
    this.tempoCarrier = carry
  }

  /** How many bars the field is. */
  get bars(): number {
    return barsOf(this.document.score)
  }

  /**
   * How long the piece is, in bars. Made longer, the new bars are empty. Made
   * shorter, the strokes and markers that start past the new end go and a
   * stroke that runs over it is cut there, all in the one step with the
   * length, so one undo brings them back. In an open gesture every length is
   * cut from the piece as the gesture found it: a handle dragged in and back
   * out again loses nothing. The lanes of a realign are planned again over
   * the new field. Returns the bars the field now has.
   */
  setBars(bars: number): number {
    const score = this.document.score
    const barBeats = barBeatsIn(score)
    const from = barsOf(score)
    const next = clampBars(bars, barBeats)
    if (next === from) return from
    const bpm = tempoOf(score)
    // (The base goes with a tempo that changes under an open gesture, as a Link session's can: see `setTempo`.)
    if (!this.gesture || this.lengthBase?.bpm !== bpm) {
      this.lengthBase = this.gesture
        ? { bpm, bars: from, strokes: settledStrokes(score), markers: this.markersEntry.of(score) }
        : null
    }
    const base = this.lengthBase ?? {
      strokes: settledStrokes(score),
      markers: this.markersEntry.of(score),
    }
    const endSec = loopLengthAt(bpm, next, barBeats)
    const strokes = cropStrokes(base.strokes, endSec)
    const markers = base.markers.filter((marker) => marker.sec < endSec - MARKER_SAME_SEC)
    const also: Operation[] = [...lengthOps(score, next)]
    const wanted = markersToJson(markers)
    if (!sameJson(markersToJson(this.markersEntry.of(score)), wanted)) {
      also.push({ type: 'score.setMeta', patch: { [MARKERS_META]: { ...wanted, bpm } } })
    }
    also.push(...laneOps(score, realignOf(score), endSec))
    // Its own commit is no edit made under the drag: what it cuts from stays.
    const held = this.lengthBase
    this.commit(strokes, 'Change length', also)
    this.lengthBase = held
    return next
  }

  /**
   * Doubles the piece: twice the bars, with every stroke painted again in the
   * second half as it stands in the first. One undo step. The markers stay
   * where they are. False when the piece is already too long to double.
   */
  duplicateBars(): boolean {
    if (barsOf(this.document.score) * 2 > maxBars(barBeatsIn(this.document.score))) return false
    // A step of its own, whatever was being done before it. Ended first: a
    // pass that came round while the pointer was down ages the strokes as
    // the gesture closes, and it is those strokes that are painted again.
    const held = this.suspendGesture()
    const score = this.document.score
    const barBeats = barBeatsIn(score)
    const from = barsOf(score)
    const next = from * 2
    const bpm = tempoOf(score)
    const strokes = settledStrokes(score)
    const doubled = [...strokes, ...repeatStrokes(strokes, loopLengthAt(bpm, from, barBeats))]
    const also = [
      ...lengthOps(score, next),
      ...laneOps(score, realignOf(score), loopLengthAt(bpm, next, barBeats)),
    ]
    this.commit(doubled, 'Duplicate loop', also)
    // What was being done goes on, as one step of its own after this one.
    this.resumeGesture(held)
    return true
  }

  /**
   * Inserts empty bars at `atSec` in a single undo step: extends the piece,
   * shifts every stroke and marker at or after `atSec` forward by the inserted
   * duration, optionally stretches strokes crossing `atSec`, and optionally
   * places a named marker at the start of the inserted space.
   * Returns null (leaving the piece untouched) if `bars` is invalid or would
   * exceed the piece's maximum length.
   */
  insertBars(options: {
    atSec: number
    bars: number
    crossing?: 'keep' | 'extend'
    markerName?: string
  }): {
    bars: number
    insertedBars: number
    atSec: number
    deltaSec: number
    shiftedStrokes: number
    extendedStrokes: number
    shiftedMarkers: number
    addedMarker: Marker | null
  } | null {
    const score = this.document.score
    const barBeats = barBeatsIn(score)
    const from = barsOf(score)
    const most = maxBars(barBeats)
    const add = Math.trunc(options.bars)
    if (!Number.isInteger(add) || add < 1 || from + add > most) return null

    const bpm = tempoOf(score)
    const oldEndSec = loopLengthAt(bpm, from, barBeats)
    const at = Math.round(Math.max(0, Math.min(oldEndSec, options.atSec)) * 1000) / 1000
    const nextBars = from + add
    const newEndSec = loopLengthAt(bpm, nextBars, barBeats)
    const deltaSec = newEndSec - oldEndSec
    const roundMs = (sec: number) => Math.round(sec * 1000) / 1000

    const held = this.suspendGesture()
    const currentStrokes = settledStrokes(score)
    let shiftedStrokes = 0
    let extendedStrokes = 0
    const nextStrokes = currentStrokes.map((stroke) => {
      if (stroke.startSec >= at - 1e-3) {
        shiftedStrokes += 1
        return { ...stroke, startSec: roundMs(stroke.startSec + deltaSec) }
      }
      if (options.crossing === 'extend' && clipEndSec(stroke) > at + 1e-3) {
        extendedStrokes += 1
        return { ...stroke, durationSec: roundMs(stroke.durationSec + deltaSec) }
      }
      return stroke
    })

    const currentMarkers = this.markersEntry.of(score)
    let shiftedMarkers = 0
    const shiftedList = currentMarkers.map((marker) => {
      if (marker.sec >= at - MARKER_SAME_SEC) {
        shiftedMarkers += 1
        return {
          ...marker,
          sec: roundMs(Math.min(newEndSec - MARKER_SAME_SEC, Math.max(0, marker.sec + deltaSec))),
        }
      }
      return marker
    })

    let addedMarker: Marker | null = null
    const nextMarkers = [...shiftedList]
    if (options.markerName !== undefined && nextMarkers.length < MARKER_MAX) {
      const markerSec = roundMs(Math.min(newEndSec - MARKER_SAME_SEC, Math.max(0, at)))
      if (!nextMarkers.some((m) => Math.abs(m.sec - markerSec) <= MARKER_SAME_SEC)) {
        addedMarker = {
          id: createMarkerId(),
          sec: markerSec,
          name: cleanMarkerName(options.markerName),
        }
        nextMarkers.push(addedMarker)
      }
    }
    nextMarkers.sort((a, b) => a.sec - b.sec)

    const also: Operation[] = [
      ...lengthOps(score, nextBars),
      ...laneOps(score, realignOf(score), newEndSec),
    ]
    const wantedMarkers = markersToJson(nextMarkers)
    if (!sameJson(markersToJson(currentMarkers), wantedMarkers)) {
      also.push({ type: 'score.setMeta', patch: { [MARKERS_META]: { ...wantedMarkers, bpm } } })
    }

    this.commit(nextStrokes, 'Insert bars', also)
    this.resumeGesture(held)

    return {
      bars: nextBars,
      insertedBars: add,
      atSec: at,
      deltaSec: roundMs(deltaSec),
      shiftedStrokes,
      extendedStrokes,
      shiftedMarkers,
      addedMarker,
    }
  }

  /**
   * Makes the piece long enough to hold the whole of a stroke's sound from
   * where the stroke starts, and the stroke as long as its sound: the answer
   * to a sound dropped on a loop it is longer than (`loop-offer.ts`). The
   * piece takes the first whole bar that holds the sound, and no more than a
   * piece can be; the new bars are empty but for that stroke, and nothing
   * else moves. One undo step, with the length. Returns the bars the piece
   * now has; null, with nothing changed, when the stroke is up for no such
   * offer.
   */
  extendToHold(strokeId: string): number | null {
    const offerIn = (score: Score) => {
      const stroke = settledStrokes(score).find((each) => each.id === strokeId)
      return stroke ? loopOfferFor(stroke, { bars: barsOf(score), bpm: tempoOf(score), barBeats: barBeatsIn(score) }) : null
    }
    if (!offerIn(this.document.score)) return null
    // A step of its own, whatever was being done before it, as a duplicate of the loop is.
    const held = this.suspendGesture()
    const score = this.document.score
    const offer = offerIn(score)
    if (!offer) {
      this.resumeGesture(held)
      return null
    }
    const endSec = loopLengthAt(tempoOf(score), offer.toBars, barBeatsIn(score))
    const strokes = settledStrokes(score).map((stroke) => (stroke.id === strokeId ? strokeToSound(stroke, endSec) : stroke))
    const also = [...lengthOps(score, offer.toBars), ...laneOps(score, realignOf(score), endSec)]
    this.commit(strokes, 'Extend loop', also)
    this.resumeGesture(held)
    return offer.toBars
  }

  /** How the piece is read (in seconds, or in bars and beats on a grid) and the time signature its bars are in. */
  get time(): PieceTime {
    return this.snapshot.time
  }

  /**
   * How the piece is read: by `time`, in seconds, as every piece is until it
   * is told otherwise, or by `bpm`, in bars and beats on a grid that is
   * drawn. Nothing that sounds changes: the tempo, the bars and where every
   * stroke stands are as they were. One undo step. Returns how it is read now.
   */
  setTimeBase(by: TimeBase): TimeBase {
    const score = this.document.score
    const time = timeOf(score)
    if (by !== 'time' && by !== 'bpm') return time.by
    if (by === time.by) return time.by
    const ops = timeOps(score, { by, signature: time.signature })
    this.step(ops[0], by === 'bpm' ? 'Read the piece in bars' : 'Read the piece in seconds')
    return by
  }

  /**
   * The piece's time signature. Every stroke and marker stays on the beat it
   * is on: only where the bar lines fall changes. The piece keeps its count
   * of bars where that cuts nothing off; where bars of the new signature
   * would end before what is painted does, it takes as many as hold it. One
   * undo step with the length, and with how the piece is read where `by`
   * says that too. Returns the signature the piece now has.
   */
  setSignature(signature: TimeSignature, by?: TimeBase): TimeSignature {
    const score = this.document.score
    const time = timeOf(score)
    const base = by === 'time' || by === 'bpm' ? by : time.by
    if (!isSignature(signature) || sameSignature(signature, time.signature)) {
      // Nothing of the signature to change: how the piece is read is still set.
      if (isSignature(signature)) this.setTimeBase(base)
      return time.signature
    }
    const next: TimeSignature = { beats: signature.beats, unit: signature.unit }
    const barBeats = barBeatsOf(next)
    const beatSec = beatSecAt(tempoOf(score))
    const strokes = settledStrokes(score)
    const markers = this.markersEntry.of(score)
    // The bars it takes to hold what is on the field: up to the end of the last stroke, and the bar each
    // marker is in, since a marker stands before the end and never on it.
    // A stroke may hang over the end as the piece stands (a tempo change leaves it its length): that part asks for no bars.
    const fieldSec = loopLengthAt(tempoOf(score), barsOf(score), barBeatsIn(score))
    const strokeBars = Math.max(0, ...strokes.map((stroke) => Math.ceil(Math.min(stroke.startSec + stroke.durationSec, fieldSec) / beatSec / barBeats - 1e-6)))
    const markerBars = Math.max(0, ...markers.map((marker) => Math.floor(marker.sec / beatSec / barBeats + 1e-6) + 1))
    const bars = clampBars(Math.max(barsOf(score), strokeBars, markerBars), barBeats)
    const endSec = loopLengthAt(tempoOf(score), bars, barBeats)
    const also: Operation[] = [
      ...timeOps(score, { by: base, signature: next }),
      ...lengthOps(score, bars, barBeats),
      ...laneOps(score, realignOf(score), endSec),
    ]
    // Only a piece at the most it can be loses a marker, and then as a shorter length loses it.
    const within = markers.filter((marker) => marker.sec < endSec - MARKER_SAME_SEC)
    if (within.length !== markers.length) also.push({ type: 'score.setMeta', patch: { [MARKERS_META]: { ...markersToJson(within), bpm: tempoOf(score) } } })
    // A step of its own, whatever was being done before it; a length being dragged is cut from the piece as this leaves it.
    const held = this.suspendGesture()
    this.lengthBase = null
    // Before the document says it changed: whoever hears that reads the field in bars of the new signature.
    setFieldTime(base, next)
    setFieldBars(bars)
    // Only a piece at the most it can be ends before it did, and is cut as a shorter length cuts it. One that
    // ends where it did or later keeps every stroke whole, what hangs over its end too.
    this.commit(endSec < fieldSec - 1e-6 ? cropStrokes(strokes, endSec) : strokes, 'Change time signature', also)
    this.resumeGesture(held)
    return next
  }

  /**
   * How long before the piece comes round to the same place. Every sound's
   * lane takes the length that choice gives it in the same step, so one undo
   * puts the lanes back as they were.
   */
  setRealign(realign: Realign): void {
    const score = this.document.score
    if (realign === realignOf(score)) return
    const ops: Operation[] = [
      { type: 'score.setMeta', patch: { [REALIGN_META]: { every: realign } } },
      ...laneOps(score, realign),
    ]
    const label = 'Change realign'
    const op: Operation = ops.length === 1 ? ops[0] : { type: 'batch', ops, label }
    this.document.endGesture()
    this.document.apply(op, { label })
    this.document.endGesture()
  }

  /**
   * How fast strokes age: the rows one left alone sinks each time the loop
   * comes round, 0 to keep them where they are. An undo step, like the depth.
   */
  setAge(rows: number): void {
    const age = clampAgeRows(rows)
    if (age === ageRowsOf(this.document.score)) return
    this.setMeta(AGE_META, { rows: age }, 'Change age')
  }

  /**
   * The timeline's markers: an undo step, or part of the gesture that is
   * open, so a marker dragged along the lane is one step however far it went.
   */
  setMarkers(markers: readonly Marker[], label: string): void {
    const score = this.document.score
    const next = markersToJson(markers)
    if (sameJson(markersToJson(this.markersEntry.of(score)), next)) return
    this.lengthBase = null
    // With the tempo their seconds are at: a change of tempo keeps them on their beats.
    this.setMeta(MARKERS_META, { ...next, bpm: tempoOf(score) }, label)
  }

  /**
   * The set the piece is performed with (`perform.ts`): its scenes, its cues
   * and how they are played. An undo step, or part of the gesture that is
   * open. Everything in it is in bars and beats, so a change of tempo leaves
   * it as it is. A set that is the one every piece starts with is not kept
   * at all.
   */
  setPerform(set: PerformSet, label: string): void {
    const score = this.document.score
    const next = normalisePerformSet(set)
    const wanted = JSON.parse(JSON.stringify(next)) as JsonObject
    if (sameJson(JSON.parse(JSON.stringify(this.performEntry.of(score))) as JsonObject, wanted)) return
    const untouched = sameJson(wanted, JSON.parse(JSON.stringify(emptyPerformSet())) as JsonObject)
    this.step({ type: 'score.setMeta', patch: { [PERFORM_META_KEY]: untouched ? null : wanted } }, label)
  }

  /**
   * The piece's visuals (live-mix's `./visuals`): which are drawn where, how their
   * knobs stand and what each follows, the palette and the grain. An undo
   * step, or part of the gesture that is open, so a knob turned is one step
   * however far it went. Places are in beats, so a change of tempo leaves
   * them where they are in the music. A piece with none keeps no entry.
   */
  setVisuals(set: VisualSet, label: string): void {
    const score = this.document.score
    if (sameVisualSet(this.visualsEntry.of(score), set)) return
    this.step({ type: 'score.setMeta', patch: { [VISUALS_META]: isEmptyVisualSet(set) ? null : visualsToJson(set) } }, label)
  }

  /**
   * Writes again what the piece says of the made instrument it plays, as one
   * undo step: its own edits of the instrument's sounds (`edits`; left out,
   * it plays the instrument as the library has it), or another instrument of
   * the library in the Zone Sampler that is there, with its knobs as they
   * are. False where the piece plays no made instrument. It needs no engine,
   * so an edit made before the audio has started is kept as any other.
   */
  nameMadeInstrument(instrument: MadeInstrumentRef, label: string): boolean {
    if (!madeInstrumentOf(this.document.score)) return false
    this.step({ type: 'score.setMeta', patch: { [INSTRUMENT_META]: madeInstrumentEntry(instrument) } }, label)
    return true
  }

  /**
   * The vibe of the piece (`audio/vibes.ts`): the room strokes further back
   * are sent into and the medium the mix is put on. Picking another vibe is
   * an undo step. Changes of the amount that follow one another with no
   * other edit between them undo together, like the depth: stepping it to
   * where it sounds right is one undo. A vibe the app does not know is
   * refused, and nothing changes.
   */
  setVibe(change: Partial<VibeSetting>): void {
    const current = this.vibeEntry.of(this.document.score)
    if (change.id !== undefined && !isVibeId(change.id)) return
    const next: VibeSetting = {
      id: change.id ?? current.id,
      amount: change.amount === undefined ? current.amount : clampVibeAmount(change.amount),
    }
    if (sameVibe(next, current)) return
    if (next.id !== current.id) {
      this.setMeta(VIBE_META, { ...next }, 'Change vibe')
      return
    }
    const label = 'Change vibe amount'
    const op: Operation = { type: 'score.setMeta', patch: { [VIBE_META]: { ...next } } }
    this.document.apply(op, { gesture: this.gesture ?? VIBE_AMOUNT_GESTURE, label })
  }

  /**
   * Puts the piece on a start (`audio/piece-start.ts`): its space in place of
   * the one the last start gave it, the Master's EQ and compressor where it
   * has none, and, unless only the space is asked for, its key and seed. One
   * undo step for all of it, so the start before is one undo away.
   */
  setStart(start: PieceStart, options: StartOpsOptions = {}): void {
    const ops = startOps(this.document.score, start, options)
    const label = options.spaceOnly ? 'Another space' : 'Another start'
    this.step({ type: 'batch', ops, label }, label)
  }

  /**
   * Moves a piece nobody has touched yet onto another start, as if it had
   * been drawn that way: no undo step, because there is nothing of anyone's
   * to go back to. Refused, and false, once there is: a piece that is not
   * exactly its start, or one with a step to undo or redo (Another on an
   * empty piece leaves it exactly a start, and is still someone's choice).
   */
  redrawStart(start: PieceStart): boolean {
    const { score, canUndo, canRedo } = this.document
    if (canUndo || canRedo || !isUntouchedStart(score)) return false
    this.amend(startOps(score, start), 'Start')
    return true
  }

  /**
   * Draws another start and puts the piece on it: never the space it has. An
   * empty piece gets all of it, key and seed too. Once there are strokes on
   * the field the key and the seed are the piece's, and only the space
   * changes, unless `all` asks for the lot. Returns the start the piece is on.
   */
  anotherStart(
    options: Omit<DrawOptions, 'after'> & { size?: number; all?: boolean; random?: () => number } = {},
  ): PieceStart {
    const { size, all = false, random = Math.random, ...draw } = options
    const drawn = drawStart(random, { ...draw, after: this.snapshot.start })
    const start = size === undefined ? drawn : { ...drawn, size: clampSize(size) }
    this.setStart(start, { spaceOnly: !all && this.strokes.length > 0 })
    return this.snapshot.start ?? start
  }

  /**
   * Puts the piece back on a plain start: the plate as it always was, the
   * Master's EQ and compressor off. One undo step; nothing when it is there
   * already.
   */
  plainStart(): void {
    const ops = plainOps(this.document.score)
    if (ops.length === 0) return
    const label = 'Plain start'
    this.step(ops.length === 1 ? ops[0] : { type: 'batch', ops, label }, label)
  }

  /**
   * The loop came round `passes` times: every stroke that was not painted or
   * changed since it last did sinks a step for each, and one that reaches
   * the back wall fades there until it is gone (`stroke-age.ts`). Nothing
   * happens while the piece keeps its strokes. Not an undo step: undo and
   * redo go on stepping through what a person did, and the strokes they
   * leave untouched stay as old as they have grown. While a gesture is open
   * the passes are kept, each with the strokes touched during it, and land
   * when it ends; the strokes the gesture itself worked on sit all of them
   * out. Returns the ids of the strokes that aged away.
   */
  age(passes = 1): readonly string[] {
    // The loop that comes round is the main station's: the strokes age there.
    if (this.main) return []
    const whole = Math.floor(passes)
    if (whole <= 0) return []
    // What was touched was touched during the first of the passes, and sits
    // that one out. The pass is over for a piece that keeps its strokes too:
    // nothing is still touched when the piece is told to age.
    const sat: ReadonlySet<string>[] = [new Set(this.touched)]
    while (sat.length < whole) sat.push(new Set())
    this.touched.clear()
    if (this.gesture) {
      this.owed.push(...sat)
      return []
    }
    return this.land(sat)
  }

  /**
   * The steps undo would take back, oldest first, each by a number of its
   * own: the one the document gave it, counted on from the pieces before
   * (`stepsBefore`). Whoever made a step can find it here again later, and
   * count how many undos reach it; a step of a piece since replaced is never
   * found.
   */
  get undoSteps(): readonly number[] {
    return this.document.history.undoStack.map((entry) => this.stepsBefore + entry.seq)
  }

  /**
   * The last number a step of a piece before this one was given; 0 while the
   * first piece is up. A step numbered at or under it was made in a piece
   * since replaced: it was not undone, and nothing here takes it back.
   */
  get stepsOfEarlierPieces(): number {
    return this.stepsBefore
  }

  /** What the next undo would take back, as its step was named; null when it has no name or there is none. */
  get undoLabel(): string | null {
    return this.document.history.peekUndo()?.label ?? null
  }

  /** What the next redo would bring back. */
  get redoLabel(): string | null {
    return this.canRedo ? (this.document.history.peekRedo()?.label ?? null) : null
  }

  /**
   * Takes the last step back. On a remote the step is the main station's to
   * take back, whoever made it: the press is sent there, true says no more
   * than that, and the change comes back like any other the main station makes.
   */
  undo(): boolean {
    if (this.main) {
      this.main.undo()
      return true
    }
    const held = this.suspendGesture()
    this.controlTurn = null
    this.tempoTurn = null
    const before = this.strokes
    try {
      const { done: undone, tempoOnly } = this.replayAtItsTempo('undo')
      // What an undo puts back was just handled: it sits the next pass of age out.
      // A tempo taken back moves every stroke and handles none, as setting it did.
      if (undone && !tempoOnly) this.touch(before, this.strokes)
      return undone
    } finally {
      // The pointer is still down: what it goes on to do is one step again, not one for each move.
      this.resumeGesture(held)
    }
  }

  /**
   * An undo or a redo, and the derived parts brought back in line after it
   * (`settle`). A step that leaves the piece at another tempo is one where a
   * tempo was set here: the field takes the tempo before the document says it
   * changed, as in `setTempo`, and the page carries the change through what
   * plays (`onTempoReplayed`), with the step and what settles after it as the
   * one change. `tempoOnly` says the step was a tempo set here and nothing
   * else: what it wrote besides the tempo is how old the strokes were when it
   * was set and how long the sounds were that the document knew then, and the
   * piece keeps what it has learned of both since (`keptThroughTempoOps`).
   */
  private replayAtItsTempo(kind: 'undo' | 'redo'): { done: boolean; tempoOnly: boolean } {
    const { history } = this.document
    const step = kind === 'undo' ? history.peekUndo() : history.peekRedo()
    const from = this.bpm
    const to = (step && tempoLeftBy(kind === 'undo' ? step.inverse : step.op)) ?? from
    const tempoOnly = step?.gesture?.startsWith(TEMPO_GESTURE) === true
    let done = false
    const take = () => {
      const was = this.document.score
      done = this.replay(kind)
      if (!done) return
      if (tempoOnly) this.amend(keptThroughTempoOps(was, this.document.score), 'Kept through a tempo')
      this.settle()
    }
    if (to === from) {
      take()
      return { done, tempoOnly }
    }
    const change = () => {
      setFieldTempo(to)
      try {
        take()
      } finally {
        // Refused, or nothing was there to take: the field is read at the tempo the document has.
        setFieldTempo(this.bpm)
      }
    }
    if (this.tempoCarrier) this.tempoCarrier(from, to, change)
    else change()
    return { done, tempoOnly }
  }

  /**
   * The document's own undo or redo. It takes the step off its stack before
   * it replays it, so a step whose replay it refuses would lie on the other
   * stack with nothing done: redo would offer what was never undone, and the
   * next undo would take back the step before it. Such a step is put back
   * where it was, and the refusal goes on to the caller.
   */
  private replay(kind: 'undo' | 'redo'): boolean {
    const { history } = this.document
    const step = kind === 'undo' ? history.peekUndo() : history.peekRedo()
    const score = this.document.score
    try {
      return (kind === 'undo' ? this.document.undo() : this.document.redo()) !== null
    } catch (error) {
      // Only when nothing was done, and only that step: a document that puts it back itself is left alone.
      if (step && this.document.score === score) {
        if (kind === 'undo' && history.peekRedo() === step) history.takeRedo()
        if (kind === 'redo' && history.peekUndo() === step) history.takeUndo()
      }
      throw error
    }
  }

  /** Whether there is a step to redo: one taken back for good is not one. On a remote, whether the main station has one. */
  private get canRedo(): boolean {
    if (this.main) return this.main.canRedo
    if (!this.document.canRedo) return false
    const next = this.document.history.peekRedo()
    return this.takenBack === null || next === undefined || this.stepsBefore + next.seq !== this.takenBack
  }

  /** Brings the last step taken back. On a remote the press is sent to the main station, as with `undo`. */
  redo(): boolean {
    if (this.main) {
      this.main.redo()
      return true
    }
    if (!this.canRedo) return false
    const held = this.suspendGesture()
    this.controlTurn = null
    this.tempoTurn = null
    const before = this.strokes
    try {
      const { done: redone, tempoOnly } = this.replayAtItsTempo('redo')
      if (redone && !tempoOnly) this.touch(before, this.strokes)
      return redone
    } finally {
      this.resumeGesture(held)
    }
  }

  /**
   * Takes back the one step made since `before` (what `undoSteps` was then),
   * while it is still the last thing done: the edit goes as if it had not
   * been made. It leaves no step of its own behind and redo does not bring
   * it back. False, with nothing changed, when there is no such step or more
   * has been done since.
   */
  undoSince(before: readonly number[]): boolean {
    const steps = this.undoSteps
    const since = steps.filter((step) => !before.includes(step))
    if (since.length !== 1 || since[0] !== steps[steps.length - 1]) return false
    // Set before the undo, so the snapshot the undo makes already says there is nothing to redo.
    const earlier = this.takenBack
    this.takenBack = since[0]
    let undone = false
    try {
      undone = this.undo()
    } finally {
      // Also when the undo was refused: a step that is still there was not taken back for good.
      if (!undone) this.takenBack = earlier
    }
    return undone
  }

  /**
   * A stroke is in hand though nothing about it changes: the one a copy is
   * dragged off. It sits the next pass of age out, and every pass the open
   * gesture holds up, as a stroke that was changed does.
   */
  hold(id: string): void {
    if (!this.strokes.some((stroke) => stroke.id === id)) return
    this.touched.add(id)
    if (this.gesture) this.held.add(id)
  }

  /**
   * The saved form: the whole document as text. A stroke on a variant is
   * written on its sound, with the variant in its paint, so a build from
   * before there were variants plays the piece (`saved-variants.ts`). A piece
   * with none is written as the document writes it.
   */
  serialize(): string {
    const score = this.document.score
    const saved = withVariantsSaved(score)
    return saved === score ? this.document.serialize() : serializeScore(saved)
  }

  /**
   * Puts another arrangement in place of this one: a saved session opened,
   * or an empty one for a new session. History starts over, so undo does not
   * reach back into what was there before, and the field takes the tempo the
   * new one was saved at.
   */
  replace(score: Score = createArrangementScore()): void {
    this.forget()
    const next = withVariantsHeld(withPanOfToday(withCurrentSettings(withCurrentIds(score))))
    // The field is read at the new document's tempo and length from here on.
    // Before the document says it changed: whoever hears that reads the field
    // at once, and a marker past the end of the piece before is not one past this end.
    setFieldTo(next)
    const bpm = tempoOf(next)
    setFieldTempo(bpm)
    this.document.load(next)
    this.amend(tempoOps(this.document.score, bpm), 'Tempo')
    // A piece from before the document kept the mix gets its strips now, before anything is turned.
    this.amend(mixUpgradeOps(this.document.score), 'Mix')
    this.tidy()
    this.settle()
    // A sound of it whose audio the page has already is not loaded again, and is heard here.
    this.hearAll()
  }

  // One channel -----------------------------------------------------------------

  /**
   * Says how many channels a sound's audio has, where the page has the audio,
   * so a piece that comes in with sounds still to be heard
   * (`audio/one-channel.ts`) is carried over at once for those. Audio that
   * arrives later is told with `heard`.
   */
  listenWith(ear: ((sampleId: number) => number | undefined) | null): void {
    this.ear = ear
    this.hearAll()
  }

  /**
   * A sound's audio is here, with this many channels. A sound of a piece
   * saved with its Depth at 0, before a pan took one channel as it takes two,
   * has its fader turned down when it has one channel, so that it plays as it
   * did. Outside the history: there is nothing to undo. Nothing for any
   * other sound, and nothing the second time.
   */
  heard(sampleId: number, channels: number): void {
    // The main station carries its piece over; this one holds it as given.
    if (this.main) return
    this.amend(heardOps(this.document.score, sampleId, channels), 'One channel')
  }

  private hearAll(): void {
    if (!this.ear) return
    for (const sampleId of unheardSounds(this.document.score)) {
      const channels = this.ear(sampleId)
      if (channels !== undefined) this.heard(sampleId, channels)
    }
  }

  // Stations --------------------------------------------------------------------

  /**
   * Follows a main station, or with null goes back to being a piece of this
   * station's own. The document is left as it stands either way: `adopt` the
   * main station's piece next, or `replace` it with this station's.
   */
  follow(main: MainStation | null): void {
    this.main = main
  }

  /**
   * Holds another station's piece exactly as it was given: nothing in it is
   * brought up to date, tidied or settled, because the station it came from
   * has done that and every change to it comes from there. History starts
   * over and the field takes the piece's tempo and length, as with `replace`.
   * `again` says it is the piece already followed, sent whole once more (the
   * line was down, or the two had come apart): whoever waited on something
   * for that piece still writes to it (`piece`).
   */
  adopt(score: Score, again = false): void {
    this.forget()
    setFieldTo(score)
    setFieldTempo(tempoOf(score))
    this.madeAgain = again
    try {
      this.document.load(score)
    } finally {
      this.madeAgain = false
    }
  }

  /**
   * An operation the main station applied, as it comes: applied here outside
   * the history, which is the main station's. One that does not fit the piece
   * held here throws what the document throws, and nothing changes.
   */
  applyForeign(op: Operation): void {
    this.arrive(op, { history: false })
  }

  /**
   * Makes the piece again from the one the main station has confirmed and
   * the edits made here that it has not answered yet, in one amendment. For
   * when what was shown ahead of the main station's answer has been
   * overtaken: another station's edit landed under those edits, or one of
   * them came back changed. An edit that no longer fits the confirmed piece
   * is left out, as the main station will refuse it.
   */
  rebuild(confirmed: Score, pending: readonly Operation[]): void {
    let score = confirmed
    for (const op of pending) {
      try {
        score = applyOperation(score, op)
      } catch (error) {
        if (!(error instanceof ScoreOperationError)) throw error
      }
    }
    this.arrive({ type: 'score.replace', score }, { history: false, label: 'Rebuild' })
  }

  /**
   * The main station's history has another answer to whether there is
   * something to undo or redo, with the document as it was: whoever draws
   * from the snapshot is told.
   */
  historyMoved(): void {
    for (const { listener } of [...this.watchers]) listener()
  }

  /**
   * The main station's side: an edit a remote made, applied as that station.
   * It is a step of the one history where it was a step on the remote, and
   * part of the same step as the remote's other edits of the same `gesture`;
   * a step that came with no gesture gets one of its own. Either way it is
   * tagged, so it neither folds into a step of this station's nor ends a
   * gesture open here. The strokes it changed sit the next pass of age out.
   * It is applied as a person's or an agent's, as it was made.
   *
   * A step that changed strokes also clears out the clips of the strokes that
   * have aged away, as `commit` does for a step made here: the remote left
   * them in, and with only remotes painting nobody else would take them out.
   * That is an entry of its own in the same step, after the edit and whatever
   * put it right, so the edit is still what the remote sent and one undo
   * takes both back.
   *
   * An edit made on a piece that was `behind` this one is put right in three
   * ways. The remote's whole map of beats would drop what landed here
   * meanwhile, so what the edit did to the beats is merged into the map here
   * instead. The erasing of a stroke that is gone already is skipped, and the
   * rest of the edit applies. And the parts derived from the strokes, which
   * the remote worked out without the strokes it had not seen, are derived
   * again afterwards (`settle`).
   *
   * An edit that leaves a stroke of a sound that keeps time and ends longer
   * than the sound is put right the same way, behind or not: a remote of this
   * build holds such a stroke before it sends it (`commit`), one of another
   * build may not, and here it would repeat until the next step that writes
   * the strokes. `settle` holds it, and the remotes are told as of any entry.
   *
   * An edit that still does not fit throws what the document throws, and
   * nothing has changed.
   */
  applyFrom(station: string, op: Operation, how: StationEditHow): StationEditResult {
    const score = this.document.score
    const fitted = how.behind ? caughtUp(score, op, how.beats) : op
    const before = this.strokes
    const markers = this.markersEntry.of(score)
    const last = this.document.log.lastSeq
    const author: Author = { id: stationAuthorId(station), kind: how.by === 'agent' ? 'agent' : 'human' }
    const label = how.label ?? undefined
    let entry: LogEntry | null = null
    // The step the edit is, by the name the history knows it by; null for an edit that is none.
    let step: string | null = null
    if (fitted) {
      if (how.history) {
        if (how.gesture === null) this.unnamedSteps += 1
        step = `${author.id}${how.gesture === null ? `/${this.unnamedSteps}` : `:${how.gesture}`}`
        entry = this.arrive(fitted, { author, gesture: step, label })
      } else {
        entry = this.arrive(fitted, { author, history: false, label })
      }
    }
    if (how.behind || (entry && this.strokes !== before && this.strokes.some((stroke) => heldToSound(stroke) !== stroke))) this.settle()
    if (entry && step !== null && this.strokes !== before) {
      const sweep = sweepOps(this.document.score)
      if (sweep.length > 0) {
        const op: Operation = sweep.length === 1 ? sweep[0] : { type: 'batch', ops: sweep, label: 'Clear aged strokes' }
        this.arrive(op, { author, gesture: step, label })
      }
    }
    const strokes = this.strokes
    this.touch(before, strokes, false)
    // An edit under a held end of the piece: the next length is cut from the piece as this leaves it.
    if (strokes !== before || this.markersEntry.of(this.document.score) !== markers) this.lengthBase = null
    return { entry, settled: this.document.log.since(entry?.seq ?? last) }
  }

  /**
   * Which piece is on the field, counted from the first: it goes up each time
   * another takes its place (`replace`, or the engine's empty piece over one
   * it cannot play). Whoever waits on something and then writes to the piece
   * reads it before and after: two readings that differ mean what was worked
   * out belongs to a piece that has left.
   */
  get piece(): number {
    return this.piecesBefore
  }

  /**
   * Names the edit undo would take back next; 0 with nothing to undo. It
   * changes with every edit a person or an agent makes and comes back to what
   * it was when that edit is undone, so two readings that match mean nothing
   * was changed in between. What the app works out for itself (a decoded
   * length) leaves it alone. A tempo that comes from a Link session moves it
   * for good: that one is no undo step, and undo does not take it back.
   */
  get editMark(): number {
    // A session's tempo is no undo step and still an edit: it counts in the fraction.
    return (
      (this.document.history.peekUndo()?.lastSeq ?? 0) + this.tempoEdits / TEMPO_EDITS_PER_SEQ
    )
  }

  /**
   * Names the score as it stands: another number for any change to it, an
   * edit or what the app does by itself (strokes that age, a decoded length),
   * and the same one while nothing has changed. Unlike `editMark` it never
   * comes back to an earlier number.
   */
  get changeMark(): number {
    const score = this.document.score
    if (score !== this.markedScore) {
      this.markedScore = score
      this.scoreMarks += 1
    }
    return this.scoreMarks
  }

  // Internals -------------------------------------------------------------------

  /** What this arrangement keeps beside its document, as it is with a piece just put here. */
  private forget(): void {
    this.gesture = null
    this.typing = null
    this.controlTurn = null
    this.touched.clear()
    this.held.clear()
    this.owed = []
    this.takenBack = null
    this.tempoEdits = 0
    this.tempoTurn = null
    this.lengthBase = null
  }

  /**
   * Applies an operation another station made. It is not an edit made here:
   * it is not handed to a main station, and where it changes the tempo the
   * field takes the tempo before anyone else hears of the change. Where it
   * changes the strokes or the markers under a held end of the piece, the
   * next length is cut from the piece as it leaves it: cut from the piece the
   * gesture found, it would take what arrived out again.
   */
  private arrive(op: Operation, options: ApplyOptions): LogEntry {
    const held = this.lengthBase
    const strokes = held ? this.strokes : null
    const markers = held ? this.markersEntry.of(this.document.score) : null
    this.arriving = true
    try {
      return this.document.apply(op, options)
    } finally {
      this.arriving = false
      if (
        held &&
        this.lengthBase === held &&
        !(sameStrokes(strokes!, this.strokes) && this.markersEntry.of(this.document.score) === markers)
      ) {
        this.lengthBase = null
      }
    }
  }

  /**
   * Hands an edit made here to the main station this arrangement follows.
   * Whether it was an undo step is read off the history, and so is which
   * step: the main station is told the step by a name, so that what folded
   * into one step here (a gesture, a fader's turn) is one step there, and
   * what was two is two. Who made it is read off the entry.
   */
  private handOver(change: ScoreChange): void {
    const { entry } = change
    if (!this.main || !entry) return
    const step = this.document.history.peekUndo()
    const history = change.kind === 'apply' && step?.lastSeq === entry.seq
    // A step that starts with this operation is a new one. The count goes on
    // over a piece adopted again, where the document's own numbers start over.
    if (history && step?.seq === entry.seq) this.handedSteps += 1
    this.main.edited({
      op: entry.op,
      history,
      gesture: history ? `step-${this.handedSteps}` : null,
      label: entry.label ?? null,
      beats: beatsDelta(change.previous, change.score),
      // The agent's edits go into the document in its own name; every other edit made here is a person's.
      by: entry.author.kind === 'agent' ? 'agent' : 'person',
    })
  }

  /** Sounds a stroke needs before it can be written: its track, and its length once a stroke knows it. */
  private prepare(next: readonly SampleRegion[]): void {
    const seen = new Set<number>()
    for (const stroke of next) {
      if (seen.has(stroke.sampleId)) continue
      seen.add(stroke.sampleId)
      const score = this.document.score
      const known = next.find(
        (candidate) =>
          candidate.sampleId === stroke.sampleId && candidate.sourceDurationSec != null,
      )
      const durationSec = known?.sourceDurationSec ?? null
      const ops = soundOps(score, {
        sampleId: stroke.sampleId,
        name: stroke.name,
        url: stroke.url,
        durationSec,
        folder: this.folderOf(stroke.sampleId),
      })
      const source = sourceOf(score, stroke.sampleId)
      if (source && durationSec != null && source.durationSec == null) {
        ops.push({ type: 'source.update', id: source.id, patch: { durationSec } })
      }
      this.addSound(ops)
    }
    this.prepareVariants(next)
  }

  /**
   * The variants strokes play, and the passes of their ways, each given a
   * source the first time one names it: the clip says which audio, the
   * source where it comes from again. Not an undo step, and never taken
   * away: a stroke brought back by an undo finds its audio still there.
   */
  private prepareVariants(next: readonly SampleRegion[]): void {
    const ops: Operation[] = []
    const seen = new Set<number>()
    for (const stroke of next) {
      // Every audio the stroke plays that is not its sound's own: its variant, each of its chords, each pass of its way.
      for (const id of strokeAudioIds(stroke)) {
        const audio = id === stroke.sampleId || seen.has(id) ? null : strokeAudio(stroke, id)
        if (!audio) continue
        seen.add(id)
        const score = this.document.score
        if (sourceOf(score, id)) continue
        const durationSec = stroke.sourceDurationSec ?? sourceOf(score, stroke.sampleId)?.durationSec
        ops.push({
          type: 'source.add',
          source: {
            id: sampleSourceId(id),
            url: audio.url,
            ...(durationSec != null ? { durationSec } : {}),
            meta: { of: stroke.sampleId },
          },
        })
      }
    }
    if (ops.length > 0) this.amend(ops, 'Add variant')
  }

  /** Writes what a sound needs, and gives a sound that is new its lane length. */
  private addSound(ops: Operation[]): void {
    if (ops.length === 0) return
    this.amend(ops, 'Add sound')
    this.amend(laneOps(this.document.score), 'Lane lengths')
  }

  /**
   * Writes passes of age into the document, each given as the strokes that
   * sit it out. The strokes in `held` sit out all of them.
   */
  private land(
    passes: readonly ReadonlySet<string>[],
    held: ReadonlySet<string> = new Set(),
  ): readonly string[] {
    const score = this.document.score
    const rows = ageRowsOf(score)
    if (rows <= 0) return []
    const aged = ageStrokesBy(settledStrokes(score), rows, (stroke) =>
      held.has(stroke.id)
        ? 0
        : passes.reduce((count, sat) => count + (sat.has(stroke.id) ? 0 : 1), 0),
    )
    this.amend(
      arrangementOps(score, aged.strokes, depthAmountOf(score), new Set(aged.gone)),
      'Age',
    )
    return aged.gone
  }

  /** Marks the strokes of `next` that are new or differ from `before` as touched since the loop last came round. */
  private touch(
    before: readonly SampleRegion[],
    next: readonly SampleRegion[],
    // False for what another station changed: it is not in the hand of the gesture open here.
    inHand = this.gesture !== null,
  ): void {
    if (before === next) return
    const was = new Map(before.map((stroke) => [stroke.id, stroke]))
    for (const stroke of next) {
      const earlier = was.get(stroke.id)
      if (earlier && sameStroke(earlier, stroke)) continue
      this.touched.add(stroke.id)
      if (inHand) this.held.add(stroke.id)
    }
  }

  /**
   * Run once on a document just opened, before there is anything to undo.
   * Strokes that had aged away are dropped for good. And a stroke muted in an
   * arrangement saved before the mute was written with what the field knows
   * gets it written there, so that from here on a muted clip with no such
   * word is one that aged away and was brought back.
   */
  private tidy(): void {
    const ops: Operation[] = []
    for (const { track } of brushTracksOf(this.document.score)) {
      for (const clip of track.clips) {
        const paint = paintOf(clip)
        if (paint.gone) continue
        if (clip.muted === true && !paint.muted) {
          const raw = clip.meta?.paint
          const kept: JsonObject =
            typeof raw === 'object' && raw !== null && !Array.isArray(raw) ? raw : {}
          ops.push({
            type: 'clip.update',
            track: track.id,
            id: clip.id,
            patch: { meta: { ...clip.meta, paint: { ...kept, mute: true } } },
          })
        }
      }
    }
    // A piece saved before it had a seed takes the one a new piece starts on.
    if (this.document.score.transport.seed === undefined) {
      ops.push({ type: 'transport.seed', seed: DEFAULT_SEED })
    }
    this.amend([...sweepOps(this.document.score), ...ops], 'Open')
  }

  /**
   * Brings the derived parts of the document back in line with its strokes.
   * An undo or redo restores clips as they were written, which can predate
   * what the app has learned since (a decoded length, a neighbour's
   * crossfade, that the stroke had aged away); this re-derives them. It only
   * ever updates clips and lanes that exist, so it never gets in the way of
   * a later undo.
   */
  private settle(): void {
    // Two stations deriving the same parts would each write them: the main station does.
    if (this.main) return
    const score = this.document.score
    const ops = arrangementOps(score, settledStrokes(score))
    const markers = markersAtTempo(score, tempoOf(score))
    if (markers) ops.push({ type: 'score.setMeta', patch: { [MARKERS_META]: markers } })
    // A length an undo brings back was in seconds at the tempo it was set at.
    ops.push(...lengthOps(score, barsOf(score)))
    this.amend(ops, 'Settle')
    // A sound first used since the step undo went back to has a track that step
    // knew nothing of; a document from before lanes had lengths has none at all.
    this.amend(laneOps(this.document.score), 'Lane lengths')
  }

  private setMeta(entry: string, value: JsonObject, label: string): void {
    this.step({ type: 'score.setMeta', patch: { [entry]: value } }, label)
  }

  /** One edit as one undo step of its own, or part of the gesture that is open. */
  private step(op: Operation, label: string): void {
    if (this.gesture) {
      this.document.apply(op, { gesture: this.gesture, label })
      return
    }
    // Sealed on both sides: two quick swaps, or two seeds tried one after the other, are two steps.
    this.document.endGesture()
    this.document.apply(op, { label })
    this.document.endGesture()
  }

  private amend(ops: Operation[], label: string): void {
    if (ops.length === 0) return
    const op: Operation = ops.length === 1 ? ops[0] : { type: 'batch', ops, label }
    this.document.apply(op, { history: false, label })
  }
}
