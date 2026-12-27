// The shape of the score document the workstation keeps its arrangement in.
//
// The document is live-mix's `Score`: what the engine plays, what is saved,
// and what undo walks back through. This module only knows the parts the
// audio side builds from it:
//
//   group  clips                 every painted sound sums here
//   group  channel-<sampleId>    a merged channel of the mix: the bus the track of
//                                that sound and of every sound merged into it feed,
//                                with the channel's level, pan, mute, solo and
//                                effects; it feeds clips
//   track  synth                 what the keys play: the instrument as the
//                                track's own device, with its settings and,
//                                for a hosted plug-in, its state; its effects
//                                as the track's inserts
//   track  input                 the live input (the Mic): its level, pan,
//                                mute and solo, and its effects as the
//                                track's inserts. The audio is the device's
//                                own; the app attaches it when the input is on
//   source <sampleId>            one per sound: name, colour, where to fetch it
//   track  brush-<sampleId>      that sound's strokes, as clips
//     insert brush-<id>-trim     a utility the level lane writes to
//   lane   brush-<id>-level      the strokes' level automation, in dB
//   master level                 the Master fader
//   master insert                the limiter every piece starts with, last
//   tempo                        the field's tempo; the loop is the field's bars at it
//   meta   length                how many bars the field is (sixteen, when it does not say)
//   meta   key, chords           the key of the scale bar and the chord loop
//   meta   depth                 how much a stroke's height on the field does to its sound
//   meta   masterLimiter         that the piece has been given its limiter
//   meta   reverb                where an earlier build kept the master reverb's knobs; its mix is 0 once the plate is in the chain
//   meta   mix                   that the piece holds the Master fader's own level
//   transport.seed               what everything left to chance is drawn from
//   meta   vibe                  the room behind the strokes and the medium the mix is on (`vibes.ts`)
//   meta   realign               how long before the piece comes round to the same place
//   meta   kept                  settings a device was saved with that this build's device has not
//   meta   deviceVersions        which version of a device its numbers are written for (`device-versions.ts`)
//
// With a realign set, each sound's track has a loop length of its own
// (`loopLengthSec`), worked out from that one choice (`audio/realign.ts`).
//
// Two channels of the mix can be merged into one (`pages/live/channel-merge.ts`).
// Each sound keeps its track, with its strokes, its trim, its level lane and
// its loop length, so nothing about when or how loud a stroke plays changes;
// the tracks feed one bus, and that bus is the channel: its strip is the one
// the mix shows and its inserts are the channel's effects. A channel of one
// sound has no bus: its track's own strip is the channel, as it always was.
//
// A sound's source, track and lane are made together the first time the sound
// is used and stay for good, so a mixer setting or an effect survives taking
// the last stroke off and painting again. What a stroke looks like on the
// field lives in each clip's `meta` (see `pages/live/arrangement.ts`).
//
// The synth track is there from the start. An arrangement saved before the
// instrument was part of the document has none; `upgradeOps` gives it one
// with the sine core on it, which is what such an arrangement played.
//
// So is the live input's track, and an older arrangement is given one the
// same way. The levels of the keys, of all painted sound, of the input and of
// the Master are their strips' own: turned, they are edits like a stroke
// moved, saved and undone with the rest. A piece saved before the Master
// fader was kept has the library's level of 1 in its document where the app
// played it at `DEFAULT_MASTER_GAIN`; `upgradeOps` writes that in, once
// (`meta.mix`).
//
// The reverb every channel runs into is a plate on the master, and it is an
// effect of the master's chain like any other: the first one, under the
// instance id `MASTER_REVERB`, so it can be turned, switched off, moved or
// taken away, and what always turned it (a controller's Reverb knob, the
// Space dial of a performance) still finds it. Builds before that kept the
// plate out of the document, built into the engine, with its knobs in
// `meta.reverb`: such a piece is carried over once (`mixUpgradeOps`), its
// plate put on the chain as it stood, so it sounds as it did.
//
// So is a limiter on the master: the mix cannot leave the page over full
// scale, and its Auto gain turns a quiet mix up to that ceiling and holds it
// there (a piece from before Auto gain keeps the soft limiter it had, which
// leaves the mix alone under the ceiling). It is an effect of the
// master's chain like any other, so it can be switched off, turned or taken
// away, and that is kept: a piece is given its limiter once (`upgradeOps` for
// one saved before there was one) and `meta.masterLimiter` says it has been.
//
// A piece can name what this build does not have: saved by a later build, or
// naming something that has since left, which this build cannot tell apart.
// None of it is taken out. An instrument, an effect or a preset the registry
// lacks is stood in for (`unknown-devices.ts`) and stays in the document as
// it came. A setting this build's device has no parameter for cannot stay on
// the device, which the renderer holds to the device's own table: it is
// moved to `meta.kept` (`repairOps`) and put back on the device by the build
// that has the parameter (`restoreOps`).

import {
  MASTER_OWNER,
  allDevices,
  clampParam,
  createScore,
  defaultStrip,
  findStripHost,
  findTrack,
  groupDestination,
  masterDestination,
  patchEffectOps,
  scoreDeviceFromPatch,
  validateScore,
  type DeviceRegistry,
  type JsonObject,
  type JsonValue,
  type Operation,
  type ParamTarget,
  type Patch,
  type PatchDevice,
  type Score,
  type ScoreAudioTrack,
  type ScoreDevice,
  type ScoreGroup,
  type ScoreInstrumentTrack,
  type ScoreLiveTrack,
  type ScoreSource,
} from '@kieranklaassen/live-mix'
import { type KeyTuningId, PLATE_REVERB_PARAMS, isKeyTuningId } from '@kieranklaassen/live-mix/dsp'
import { VISUALS_META, visualsFromJson } from '@kieranklaassen/live-mix/visuals'

import { currentDeviceId } from './device-ids'
import { DEVICE_VERSIONS_META, currentDeviceVersions } from './device-versions'
import { isLocalFileUrl } from './local-file-url'
import {
  DEFAULT_BARS,
  DEFAULT_BAR_BEATS,
  DEFAULT_BPM,
  DEFAULT_SIGNATURE,
  DEFAULT_TIME_BASE,
  barBeatsOf,
  clampBars,
  clampBpm,
  isSignature,
  loopLengthAt,
  sameSignature,
  type TimeBase,
  type TimeSignature,
} from './tempo'
import { ZONE_INSTRUMENT, madeInstrumentRefFrom, type MadeInstrumentRef } from './made-instruments'
import { ownKey } from './own-key'

export const ARRANGEMENT_SCORE_ID = 'ambient-live'
/** The group every brush track feeds: one level and pan for all painted sound. */
export const CLIPS_GROUP = 'clips'
/** The loop the timeline paints onto, in seconds: the field's bars at its tempo (`tempo.ts`). */
export { LOOP_LENGTH_SEC } from './tempo'
/** How far ahead of the audio clock clip starts are handed to the graph. */
export const SCHEDULE_LOOKAHEAD_SEC = 0.2
/** The registry device a brush track's level lane drives. */
export const BRUSH_TRIM_DEVICE = 'utility'
export const BRUSH_TRIM_PARAM = 'gainDb'

/**
 * Entries of the document's own `meta`: what the app keeps beside the
 * strokes, saved and undone with them. `audio/play-tools.ts` and
 * `audio/chords.ts` read and write their values.
 */
export const KEY_META = 'key'
export const CHORDS_META = 'chords'
/**
 * The entry that holds the active Astra album direction and live modal-gravity
 * theory state (`audio/theory-direction.ts`).
 */
export const THEORY_META = 'theory'
/**
 * The entry that holds the field's depth: `{ amount }`, 0..1.
 * `pages/live/paint-depth.ts` says what it does.
 */
export const DEPTH_META = 'depth'
/**
 * The entry that holds how long before the piece comes round: `{ every }`,
 * one of `audio/realign.ts`'s choices. Missing, the lanes all loop with the field.
 */
export const REALIGN_META = 'realign'
/**
 * The entry that holds how fast strokes age: `{ rows }`, the rows a stroke
 * left alone sinks each time the loop comes round. `pages/live/stroke-age.ts`
 * says what that does.
 */
export const AGE_META = 'age'
/**
 * The entry that holds the timeline's markers: `{ list: [{ id, sec, name? }] }`.
 * `pages/live/markers.ts` reads and writes it.
 */
export const MARKERS_META = 'markers'
/**
 * The entry that holds how long the piece is: `{ bars }`, counted in bars of
 * four beats whatever the piece's signature is, so sixteen bars of three four
 * are written as 12 and five of them as 3.75. A build from before a piece had
 * a signature reads it as it always did and comes to the same length, or the
 * nearest it knows. Missing, the piece is the sixteen bars of four every
 * piece was before it could be made longer.
 */
export const LENGTH_META = 'length'
/**
 * The entry that holds how the piece is read and what its bars are:
 * `{ by: 'bpm', beats, unit }`. `by` is left out of a piece read by time, and
 * `beats` and `unit` of one in four four; a piece read by time in four four,
 * which is every piece saved before there was a choice, has no entry at all.
 * `audio/tempo.ts` says what the two ways of reading are.
 */
export const TIME_META = 'time'
/**
 * The entry that holds the piece's tuning: `{ name }`, one of live-mix's
 * `KEY_TUNINGS`. A piece in Equal, which is every piece saved before there
 * was a choice, has no entry at all, and a build from before then reads a
 * piece that has one in Equal. `docs/tuning.md` says what each tuning does.
 */
export const TUNING_META = 'tuning'
/**
 * The entry that holds the note maker in front of the instrument (a
 * live-mix `PatchMaker` without its key, which is the piece's own). A piece
 * that has none has no entry, and a build from before there were any keeps
 * the entry and plays the notes as they come. `docs/note-makers.md` says what
 * one is.
 */
export const MAKER_META = 'maker'
/**
 * The entry that holds the beat every stroke starts on, by its clip's id. A
 * clip's own start is that beat in seconds at the document's tempo; an undo
 * can bring a start back from another tempo, and this says where it belongs.
 * It sits beside the clips and not on them, so moving a stroke leaves what
 * the field knows about the clip (`clip.meta.paint`) as it is.
 */
export const BEATS_META = 'beats'

/**
 * The entry that names the made instrument the keys play: `{ id, name }`
 * (`audio/made-instruments.ts`). It counts only while the instrument on the
 * synth track is the Zone Sampler; missing, or with another instrument there,
 * the piece plays no made instrument. The instrument itself is in the
 * person's library and not here: a piece that names one this browser does not
 * have opens all the same, and says so. With `edits`, the entry also holds
 * the piece's own edits of the instrument's sounds, by sound name, which it
 * plays in place of the ones the library's instrument has.
 */
export const INSTRUMENT_META = 'instrument'

/**
 * The entry that holds the settings a device was saved with that this build's
 * device has no parameter for: `{ params: { <device instance id>: { deviceId,
 * preset?, params } } }`. They are off the device, so the piece renders, and
 * here, so a save keeps them; a build whose device has the parameter puts
 * them back. An entry is for the device it was taken off: the one under that
 * instance id while it is still that kind of device on that preset (`keptFor`).
 * It follows a device that is given a new instance id (`keptRenameOps`), no
 * new device is given the id of one (`freshDeviceId`), and it stays when its
 * device leaves the piece, since an undo can bring the device back.
 */
export const KEPT_META = 'kept'

/** The entry that says the piece has been given its master limiter: `{ given: true }`. */
export const MASTER_LIMITER_META = 'masterLimiter'
/**
 * Where builds from before the master's plate was an effect of its chain kept
 * the plate's knobs: `{ mix, decay, damping, predelayMs }`, each in the
 * plate's own units, a knob it does not name at the plate's default. Nothing
 * plays from it now. A piece is carried over once (`mixUpgradeOps`): its plate
 * goes onto the master's chain and the entry's `mix` is left at 0, which says
 * there is nothing left to carry, and which a build from before reads as its
 * own plate turned all the way down, so it does not add a second reverb.
 */
export const REVERB_META = 'reverb'
/** The entry that says the document's master level is the Master fader's: `{ held: true }`. */
export const MIX_META = 'mix'
/**
 * The entry that says which pan a piece's levels are written for: `{ pan: 2 }`,
 * with `unheard`, the ids of its sounds still to be heard, while it is being
 * carried over. A piece without it is from before a pan took two channels
 * whatever it was handed. `audio/one-channel.ts` says what follows from it.
 */
export const ONE_CHANNEL_META = 'oneChannel'
/** The pan a new piece's levels are written for: the one that plays a sound in one channel as loud as the same sound in two. */
export const ONE_CHANNEL_PAN = 2
/** Where the Master fader stands in a new piece. */
export const DEFAULT_MASTER_GAIN = 0.8

/** The seed a piece starts on (`audio/passes.ts` says what it is drawn for). */
export const NEW_PIECE_SEED = 1

/** The track the keys play. */
export const SYNTH_TRACK = 'synth'
/** The live input's track: the Mic. */
export const INPUT_TRACK = 'input'
/** The app's own sine core, as the engine's registry knows it: what the keys play until another instrument is picked. */
export const BUILT_IN_INSTRUMENT = 'sine'

/** The registry device that limits the master: the Limit cell of the Master strip. */
export const MASTER_LIMITER = 'ambient-limiter'
/**
 * What it is set to in a piece that starts with it: a true-peak ceiling at
 * -0.3 dB, and Auto gain, which turns a quiet mix up by as much as 12 dB until
 * its loudest part sits at that ceiling and then holds the setting, so a
 * quiet passage stays quiet and a tail dies away as it would. Nothing is
 * pushed into it by hand (Gain at 0). These are the device's own "Full level"
 * settings, written out so a saved piece keeps them whatever that preset
 * becomes.
 */
export const MASTER_LIMITER_PARAMS: Readonly<Record<string, number>> = {
  ceiling: -0.3,
  gain: 0,
  release: 1.5,
  ride: 1,
  autoGain: 12,
}
/**
 * What a piece saved before the Master had a limiter is given: the limiter as
 * it was then, very soft, with a ceiling at -1 dB and no auto gain (the
 * device's "Master" settings). It does nothing until the mix comes within
 * 1.5 dB of full scale, so the piece sounds as it did. A piece saved with a
 * limiter keeps its own, whatever it is set to.
 */
export const EARLIER_MASTER_LIMITER_PARAMS: Readonly<Record<string, number>> = {
  ceiling: -1,
  gain: 0,
  release: 1.5,
  ride: 1,
}
/** The limiter's parameter that turns a quiet mix up by itself, in dB; 0 is off. */
export const LIMITER_AUTO_GAIN = 'autoGain'

/** The instance id of the master's plate: the reverb every channel runs into, as the piece knows it. */
export const MASTER_REVERB = 'reverb'
/** The registry device the master's plate is. */
export const MASTER_REVERB_DEVICE = 'plate-reverb'
/** The plate's knobs, by its own parameter names. */
export const REVERB_PARAMS = ['mix', 'decay', 'damping', 'predelayMs'] as const
export type ReverbParam = (typeof REVERB_PARAMS)[number]
export type ReverbValues = Readonly<Record<ReverbParam, number>>
/**
 * Where Decay and Damping stop when the workstation's own Reverb controls
 * turn them, and where a plate carried over stands at most: short of 1, an
 * endless tail, which the plate's own knobs on its box still reach.
 */
export const PLATE_FEEDBACK_MAX = 0.99
/** The plate with every knob where the device has it by default: the reverb a plain piece has. */
export const PLATE_DEFAULTS: ReverbValues = {
  mix: PLATE_REVERB_PARAMS.mix.default,
  decay: PLATE_REVERB_PARAMS.decay.default,
  damping: PLATE_REVERB_PARAMS.damping.default,
  predelayMs: PLATE_REVERB_PARAMS.predelayMs.default,
}

const BRUSH_PREFIX = 'brush-'
const CHANNEL_PREFIX = 'channel-'
/** A brush track's first insert is its level-automation trim; device chains start after it. */
export const BRUSH_PINNED_INSERTS = 1

export function sampleSourceId(sampleId: number): string {
  return String(sampleId)
}

/** The sample id a source's id is of (`sampleSourceId`), or null for one that is no sound's. */
export function sampleIdOf(sourceId: string): number | null {
  const sampleId = Number(sourceId)
  return Number.isSafeInteger(sampleId) && sampleSourceId(sampleId) === sourceId ? sampleId : null
}

export function brushTrackName(sampleId: number): string {
  return `${BRUSH_PREFIX}${sampleId}`
}

export function brushTrimId(sampleId: number): string {
  return `${brushTrackName(sampleId)}-trim`
}

export function brushLaneId(sampleId: number): string {
  return `${brushTrackName(sampleId)}-level`
}

/** The bus of a merged channel, named after the sound the channel was merged into. */
export function channelGroupName(sampleId: number): string {
  return `${CHANNEL_PREFIX}${sampleId}`
}

/** The sound a merged channel's bus is named after, or null for any other group. */
export function channelSampleId(groupId: string): number | null {
  if (!groupId.startsWith(CHANNEL_PREFIX)) return null
  const sampleId = Number(groupId.slice(CHANNEL_PREFIX.length))
  return Number.isInteger(sampleId) && channelGroupName(sampleId) === groupId ? sampleId : null
}

/** The sample a brush track plays, or null for any other track. */
export function brushSampleId(trackId: string): number | null {
  if (!trackId.startsWith(BRUSH_PREFIX)) return null
  const sampleId = Number(trackId.slice(BRUSH_PREFIX.length))
  return Number.isInteger(sampleId) && brushTrackName(sampleId) === trackId ? sampleId : null
}

/**
 * An instance id for a new `deviceId` device that nothing in the document
 * has: `tape-1`, `tape-2`, … Nor one that settings are kept under for a
 * device that was there (`KEPT_META`): a new device is not handed them. Nor
 * one a pedal on the picture names (`VISUALS_META`): a pedal stays in the
 * piece when its effect leaves, so that an undo brings both back, and a new
 * effect is not found lying where nobody laid it.
 */
export function freshDeviceId(score: Score, deviceId: string): string {
  const taken = takenDeviceIds(score)
  let n = 1
  while (taken.has(`${deviceId}-${n}`)) n += 1
  return `${deviceId}-${n}`
}

/**
 * Every instance id a new device must not take: those in the document, those
 * settings are kept under, and those the pedals on the picture name.
 */
export function takenDeviceIds(score: Score): Set<string> {
  const taken = new Set(allDevices(score).map(({ device }) => device.id))
  for (const id of Object.keys(keptParamsOf(score))) taken.add(id)
  for (const pedal of visualsFromJson(score.meta?.[VISUALS_META]).pedals) taken.add(pedal.device)
  return taken
}

/**
 * The same edits, with every device they bring in under an id that is free
 * (`takenDeviceIds`). The engine names a patch's devices after the ones in the
 * document alone (`patchEffectOps`, `patchInstrumentOps`: `tape-1`, `tape-2`,
 * …), and the piece keeps ids besides those. Each is named anew in the same
 * way, past the ids the piece keeps: where it keeps none of them, as it was.
 */
export function withFreeDeviceIds(score: Score, ops: readonly Operation[]): Operation[] {
  const taken = takenDeviceIds(score)
  return ops.map((op): Operation => {
    // An instrument that stays the instance it is keeps its id.
    const brought = op.type === 'device.add' || (op.type === 'device.replace' && op.device.id !== op.id)
    if (!brought) return op
    let n = 1
    while (taken.has(`${op.device.deviceId}-${n}`)) n += 1
    const id = `${op.device.deviceId}-${n}`
    taken.add(id)
    return id === op.device.id ? op : { ...op, device: { ...op.device, id } }
  })
}

function synthTrack(score: Score): ScoreInstrumentTrack {
  return {
    kind: 'instrument',
    id: SYNTH_TRACK,
    name: 'Instrument',
    destination: masterDestination(),
    strip: defaultStrip(),
    device: {
      id: freshDeviceId(score, BUILT_IN_INSTRUMENT),
      deviceId: BUILT_IN_INSTRUMENT,
      params: {},
      bypass: false,
    },
  }
}

function inputTrack(): ScoreLiveTrack {
  return {
    kind: 'live',
    id: INPUT_TRACK,
    name: 'Live input',
    destination: masterDestination(),
    strip: defaultStrip(),
  }
}

function masterLimiter(
  score: Score,
  params: Readonly<Record<string, number>> = MASTER_LIMITER_PARAMS,
): ScoreDevice {
  return {
    id: freshDeviceId(score, MASTER_LIMITER),
    deviceId: MASTER_LIMITER,
    params: { ...params },
    bypass: false,
  }
}

/** The master's plate in the document, wherever it stands in the chain, on or off; null for a piece without one. */
export function masterReverbOf(score: Score): ScoreDevice | null {
  return (
    score.master.inserts.find(
      (device) => device.id === MASTER_REVERB && currentDeviceId(device.deviceId) === MASTER_REVERB_DEVICE,
    ) ?? null
  )
}

/**
 * True when a device of the piece goes by the plate's id: the master's plate
 * where it has one, and otherwise something that stands where the plate would
 * come back to. Settings kept under that id with no device (`KEPT_META`) do
 * not count: the id is only ever the plate's, so they are the plate's own
 * from before it left, and follow it back.
 */
export function masterReverbIdHeld(score: Score): boolean {
  return allDevices(score).some(({ device }) => device.id === MASTER_REVERB)
}

/**
 * A plate for the master on these knobs, every one written out. It takes the
 * id `MASTER_REVERB` while no device of the piece has it: with that id it is
 * the master's own plate.
 */
export function masterReverb(score: Score, params: ReverbValues = PLATE_DEFAULTS): ScoreDevice {
  return {
    id: masterReverbIdHeld(score) ? freshDeviceId(score, MASTER_REVERB_DEVICE) : MASTER_REVERB,
    deviceId: MASTER_REVERB_DEVICE,
    params: { ...params },
    bypass: false,
  }
}

/**
 * How many of the master's inserts a chain put on it leaves standing in
 * front: its plate, while that is the first thing there. The plate is the
 * piece's own room, and a chain is what comes after it, as it was while the
 * engine kept the plate itself. Moved from the head, it is one of the effects
 * a chain replaces.
 */
export function masterChainPinned(score: Score): number {
  const plate = masterReverbOf(score)
  return plate && score.master.inserts[0] === plate ? 1 : 0
}

/** One knob of the plate held to its range; anything that is no number is the plate's default. */
export function clampPlate(param: ReverbParam, value: unknown, max: number = PLATE_REVERB_PARAMS[param].max): number {
  const spec = PLATE_REVERB_PARAMS[param]
  if (typeof value !== 'number' || !Number.isFinite(value)) return spec.default
  return Math.min(max, Math.max(spec.min, value))
}

/**
 * The plate as a build from before it was an effect played it: the knobs
 * `meta.reverb` names, each held to the range that build's Reverb block had,
 * and the plate's default for one it does not name. A piece from before the
 * knobs were kept at all has no entry and played the plate at its defaults.
 */
export function earlierReverbOf(score: Score): ReverbValues {
  const entry = score.meta?.[REVERB_META]
  const kept: JsonObject = typeof entry === 'object' && entry !== null && !Array.isArray(entry) ? entry : {}
  return {
    mix: clampPlate('mix', kept.mix),
    decay: clampPlate('decay', kept.decay, PLATE_FEEDBACK_MAX),
    damping: clampPlate('damping', kept.damping, PLATE_FEEDBACK_MAX),
    predelayMs: clampPlate('predelayMs', kept.predelayMs),
  }
}

/**
 * What carries a piece's plate over from `meta.reverb` onto the master's
 * chain: the plate as it stood, first in the chain, where it always sounded,
 * and the entry's mix left at 0. Nothing for a plate that was turned all the
 * way down or switched off (it was not in the sound, and no box is put on the
 * chain for it), and nothing for a piece that has been carried over. Nor
 * for a piece that has its plate on the chain and no entry: only this build
 * puts it there, so there is none left to carry. With an entry above 0 beside
 * the plate (a build from before turned its own plate up on a piece this one
 * had carried), both were heard there, and both are on the chain here.
 */
function carriedReverbOps(score: Score): Operation[] {
  const earlier = earlierReverbOf(score)
  if (earlier.mix <= 0) return []
  const entry = score.meta?.[REVERB_META]
  if (entry === undefined && masterReverbOf(score)) return []
  const kept: JsonObject = typeof entry === 'object' && entry !== null && !Array.isArray(entry) ? entry : {}
  return [
    { type: 'device.add', owner: MASTER_OWNER, device: masterReverb(score, earlier), index: 0 },
    { type: 'score.setMeta', patch: { [REVERB_META]: { ...kept, mix: 0 } } },
  ]
}

/** An arrangement with nothing painted: the clips group, the instrument, the live input, the loop, and on the master its plate and its limiter. */
export function createArrangementScore(): Score {
  const score = createScore({ id: ARRANGEMENT_SCORE_ID, name: 'Ambient Town' })
  // A new document is at 120 bpm, which is live-mix's own default tempo map.
  // In bars of four, whatever the field is read in as this is made: a new document says no signature.
  score.transport.loop = { enabled: true, lengthSec: loopLengthAt(DEFAULT_BPM, DEFAULT_BARS, DEFAULT_BAR_BEATS) }
  score.transport.seed = NEW_PIECE_SEED
  score.groups = [
    { id: CLIPS_GROUP, name: 'Clips', destination: masterDestination(), strip: defaultStrip() },
  ]
  score.tracks = [synthTrack(score), inputTrack()]
  score.master.level = DEFAULT_MASTER_GAIN
  score.master.inserts = [masterReverb(score)]
  score.master.inserts.push(masterLimiter(score))
  score.meta = {
    [MASTER_LIMITER_META]: { given: true },
    [MIX_META]: { held: true },
    // The plate is on the chain: nothing to carry over, and an earlier build's own plate stays out.
    [REVERB_META]: { mix: 0 },
    [DEVICE_VERSIONS_META]: currentDeviceVersions(),
    [ONE_CHANNEL_META]: { pan: ONE_CHANNEL_PAN },
  }
  return score
}

/** The limiter on the document's master, on or bypassed: the last one when there are several. */
export function masterLimiterOf(score: Score): ScoreDevice | null {
  const limiters = score.master.inserts.filter((device) => device.deviceId === MASTER_LIMITER)
  return limiters[limiters.length - 1] ?? null
}

/**
 * Where an effect added to a chain goes when nobody says where: the end, and
 * on the master in front of the limiter when that is the last thing there, so
 * the ceiling stays after whatever is added. Undefined is the end.
 */
export function addedEffectIndex(score: Score, owner: string): number | undefined {
  if (owner !== MASTER_OWNER) return undefined
  const last = score.master.inserts.length - 1
  return last >= 0 && score.master.inserts[last].deviceId === MASTER_LIMITER ? last : undefined
}

/** The document's tempo: its tempo map's first segment, kept to what the field can take. */
export function tempoOf(score: Score): number {
  return clampBpm(score.tempo[0]?.bpm ?? DEFAULT_BPM)
}

/** How the document's piece is read, and its time signature. */
export interface PieceTime {
  by: TimeBase
  signature: TimeSignature
}

const DEFAULT_PIECE_TIME: PieceTime = { by: DEFAULT_TIME_BASE, signature: DEFAULT_SIGNATURE }

/** How the document's piece is read and what its bars are: by time and in four four where it does not say. */
export function timeOf(score: Score): PieceTime {
  const entry = score.meta?.[TIME_META]
  if (typeof entry !== 'object' || entry === null || Array.isArray(entry)) return DEFAULT_PIECE_TIME
  const by: TimeBase = entry.by === 'bpm' ? 'bpm' : 'time'
  const signature = { beats: entry.beats ?? DEFAULT_SIGNATURE.beats, unit: entry.unit ?? DEFAULT_SIGNATURE.unit }
  if (!isSignature(signature)) return by === DEFAULT_TIME_BASE ? DEFAULT_PIECE_TIME : { by, signature: DEFAULT_SIGNATURE }
  if (by === DEFAULT_TIME_BASE && sameSignature(signature, DEFAULT_SIGNATURE)) return DEFAULT_PIECE_TIME
  return { by, signature: sameSignature(signature, DEFAULT_SIGNATURE) ? DEFAULT_SIGNATURE : signature }
}

/** The tuning a tuning entry names: Equal for none, and for a name this build does not know. */
export function tuningFrom(entry: JsonValue | undefined): KeyTuningId {
  const name = typeof entry === 'object' && entry !== null && !Array.isArray(entry) ? entry.name : undefined
  return isKeyTuningId(name) ? name : 'equal'
}

/** The tuning a tuning should be saved as: the entry, or null for Equal, which has none. */
export function tuningEntry(tuning: KeyTuningId): JsonObject | null {
  return tuning === 'equal' ? null : { name: tuning }
}

/** How many beats (quarter notes) a bar of the document's piece is. */
export function barBeatsIn(score: Score): number {
  return barBeatsOf(timeOf(score).signature)
}

/** The entry that says `time`, or null for the piece every piece was before there was a choice: no entry at all. */
function timeEntry(time: PieceTime): JsonObject | null {
  const entry: JsonObject = {}
  if (time.by !== DEFAULT_TIME_BASE) entry.by = time.by
  if (!sameSignature(time.signature, DEFAULT_SIGNATURE)) {
    entry.beats = time.signature.beats
    entry.unit = time.signature.unit
  }
  return Object.keys(entry).length > 0 ? entry : null
}

/**
 * What it takes to have the document's piece read as `time` says: the entry,
 * or its going. The length is counted in bars of the signature, so a change
 * of signature comes with `lengthOps` from whoever applies this
 * (`pages/live/arrangement.ts`).
 */
export function timeOps(score: Score, time: PieceTime): Operation[] {
  const now = timeOf(score)
  if (now.by === time.by && sameSignature(now.signature, time.signature)) return []
  return [{ type: 'score.setMeta', patch: { [TIME_META]: timeEntry(time) } }]
}

/** How many bars of `barBeats` beats a length entry's figure comes to: it is written in bars of four. */
function barsWritten(entry: JsonValue | undefined, barBeats: number): number {
  const written =
    typeof entry === 'object' && entry !== null && !Array.isArray(entry) && typeof entry.bars === 'number'
      ? entry.bars
      : DEFAULT_BARS
  // In four four the figure is the bars, as it was written before a piece had a signature.
  if (barBeats === DEFAULT_BAR_BEATS) return clampBars(written, barBeats)
  return clampBars((written * DEFAULT_BAR_BEATS) / barBeats, barBeats)
}

/** How many bars the document's field is, in bars of its own signature (or of `barBeats`, for a signature it is about to take). */
export function barsOf(score: Score, barBeats: number = barBeatsIn(score)): number {
  return barsWritten(score.meta?.[LENGTH_META], barBeats)
}

/**
 * What it takes to give the document another tempo: the tempo map, and the
 * loop at the new length of the field's bars. The strokes are moved to their
 * beats by whoever applies this (`pages/live/arrangement.ts`).
 */
export function tempoOps(score: Score, bpm: number): Operation[] {
  const next = clampBpm(bpm)
  const ops: Operation[] = []
  if (score.tempo.length !== 1 || score.tempo[0].bpm !== next) {
    ops.push({ type: 'tempo.set', segments: [{ atSec: 0, bpm: next }] })
  }
  const lengthSec = loopLengthAt(next, barsOf(score), barBeatsIn(score))
  if (score.transport.loop.lengthSec !== lengthSec) ops.push({ type: 'transport.loop', lengthSec })
  return ops
}

/**
 * What it takes to make the document's field another number of bars: the
 * entry that says so, and the loop at that many bars of its tempo. What
 * becomes of the strokes past a nearer end is up to whoever applies this
 * (`pages/live/arrangement.ts`). The bars are of the document's signature, or
 * of `barBeats` beats for one it takes in the same change.
 */
export function lengthOps(score: Score, bars: number, barBeats: number = barBeatsIn(score)): Operation[] {
  const next = clampBars(bars, barBeats)
  const ops: Operation[] = []
  // Written in bars of four, which in four four is the bars themselves: such a piece is saved as it always was.
  const written = barBeats === DEFAULT_BAR_BEATS ? next : (next * barBeats) / DEFAULT_BAR_BEATS
  const entry = score.meta?.[LENGTH_META]
  // In another signature the figure is kept exact too: one that only rounds to these bars (a build from
  // before signatures set it) is written as what the piece now is.
  const exact =
    barBeats === DEFAULT_BAR_BEATS ||
    (typeof entry === 'object' && entry !== null && !Array.isArray(entry) && entry.bars === written)
  if (barsOf(score, barBeats) !== next || !exact || (written !== DEFAULT_BARS && entry === undefined)) {
    ops.push({ type: 'score.setMeta', patch: { [LENGTH_META]: { bars: written } } })
  }
  const lengthSec = loopLengthAt(tempoOf(score), next, barBeats)
  if (score.transport.loop.lengthSec !== lengthSec) ops.push({ type: 'transport.loop', lengthSec })
  return ops
}

/** The instrument the document puts under the keys, or null in one that has no synth track yet. */
export function instrumentOf(score: Score): ScoreDevice | null {
  const track = findTrack(score, SYNTH_TRACK)
  return track?.kind === 'instrument' ? track.device : null
}

/** The made instrument the keys play: what the piece names, while the Zone Sampler is on the synth track; else null. */
export function madeInstrumentOf(score: Score): MadeInstrumentRef | null {
  if (instrumentOf(score)?.deviceId !== ZONE_INSTRUMENT) return null
  return madeInstrumentRefFrom(score.meta?.[INSTRUMENT_META])
}

/**
 * What a piece says of its instrument as the entry it is kept in
 * (`INSTRUMENT_META`): `edits` only where the piece keeps its own, so a piece
 * that keeps none is saved as one always was.
 */
export function madeInstrumentEntry(instrument: MadeInstrumentRef): JsonObject {
  const entry: JsonObject = { id: instrument.id, name: instrument.name }
  if (instrument.edits !== undefined) entry.edits = instrument.edits.map((edit) => ({ ...edit }))
  return entry
}

/**
 * The edits that put a chain on `owner` in place of the effects it has, after
 * its first `pinned` inserts. On the master the limiter stays, on or off as
 * it was, and ends up last: a chain is what comes before the ceiling. A chain
 * that brings a limiter of its own puts that one in its place, and the Auto
 * gain of the one that was on goes over to it unless the chain says what its
 * own is: how far the mix is turned up is the piece's, and a chain made
 * without a word on it would drop the piece by all that had been added.
 * `named` is the settings a device of a chain names, its preset's among them;
 * left out, only the ones written on the device itself count.
 */
export function chainOps(
  score: Score,
  owner: string,
  chain: Pick<Patch, 'effects'>,
  pinned = 0,
  named: (device: PatchDevice) => Readonly<Record<string, number>> = (device) => device.params ?? {},
): Operation[] {
  // The chain's devices take ids nothing has and nothing in the piece still names.
  const ops = withFreeDeviceIds(score, patchEffectOps(score, owner, chain, { pinned }))
  const limiter = owner === MASTER_OWNER ? masterLimiterOf(score) : null
  if (!limiter) return ops
  const own = chain.effects.map((effect) => effect.deviceId).lastIndexOf(MASTER_LIMITER)
  if (own >= 0) {
    const autoGain = limiter.bypass ? 0 : (named(limiter)[LIMITER_AUTO_GAIN] ?? 0)
    if (autoGain <= 0 || LIMITER_AUTO_GAIN in named(chain.effects[own])) return ops
    // The chain's devices are added in its order, after what comes off.
    let added = 0
    return ops.map((op): Operation =>
      op.type === 'device.add' && added++ === own
        ? { ...op, device: { ...op.device, params: { ...op.device.params, [LIMITER_AUTO_GAIN]: autoGain } } }
        : op,
    )
  }
  // Everything but the limiter comes off, and the chain goes in front of it in order.
  let added = 0
  return ops.flatMap((op): Operation[] => {
    if (op.type === 'device.remove') return op.id === limiter.id ? [] : [op]
    if (op.type === 'device.add') return [{ ...op, index: pinned + added++ }]
    return [op]
  })
}

/**
 * The edits that add a chain's effects to `owner` after the effects it has, in
 * the chain's order, each where an effect added alone would go: at the end,
 * and on the master in front of the limiter while that is the last thing
 * there. Nothing comes off. On such a master a chain that ends in a limiter
 * of the master's kind (`MASTER_LIMITER`) is added without it: the piece's
 * stays the ceiling, with the Auto gain it has, and a second one behind it
 * would only be in the way. That limiter anywhere else in a chain, and a
 * limiter of another kind wherever it stands, the chain's last place
 * included, is one of its effects and goes with them, as `chainOps` has it.
 * Apply them as one `batch` and the chain is one undo step. Throws when the
 * score has no such owner.
 */
export function chainAddOps(score: Score, owner: string, chain: Pick<Patch, 'effects'>): Operation[] {
  if (owner !== MASTER_OWNER && !findStripHost(score, owner)) {
    throw new Error(`The piece has no "${owner}" to add effects to`)
  }
  const at = addedEffectIndex(score, owner)
  const last = chain.effects[chain.effects.length - 1]
  const effects = at !== undefined && last?.deviceId === MASTER_LIMITER ? chain.effects.slice(0, -1) : chain.effects
  // Two of one effect in a chain are two devices: each takes an id nothing has, the one before it included.
  const taken = takenDeviceIds(score)
  return effects.map((effect, index): Operation => {
    let n = 1
    while (taken.has(`${effect.deviceId}-${n}`)) n += 1
    const id = `${effect.deviceId}-${n}`
    taken.add(id)
    return {
      type: 'device.add',
      owner,
      device: scoreDeviceFromPatch(id, effect),
      ...(at !== undefined ? { index: at + index } : {}),
    }
  })
}

/**
 * The part of `upgradeOps` the workstation's own controls stand on: the live
 * input's track, put at `index`, the level the Master fader stood at while
 * the document did not keep it, and the master's plate, carried over from
 * where an earlier build kept it (`carriedReverbOps`). The page gives a
 * document these as it takes it in, before anything is turned, so a fader
 * moved before the audio starts is not overwritten when the engine brings
 * the rest up to date.
 */
export function mixUpgradeOps(score: Score, index?: number): Operation[] {
  const ops: Operation[] = []
  if (!findTrack(score, INPUT_TRACK)) {
    const synth = findTrack(score, SYNTH_TRACK)
    const at = index ?? (synth ? score.tracks.indexOf(synth) + 1 : 0)
    ops.push({ type: 'track.add', track: inputTrack(), index: at })
  }
  if (score.meta?.[MIX_META] === undefined) {
    if (score.master.level !== DEFAULT_MASTER_GAIN) {
      ops.push({ type: 'strip.set', owner: MASTER_OWNER, param: 'level', value: DEFAULT_MASTER_GAIN })
    }
    ops.push({ type: 'score.setMeta', patch: { [MIX_META]: { held: true } } })
  }
  ops.push(...carriedReverbOps(score))
  return ops
}

/**
 * What it takes to bring a document written by an earlier build up to this
 * one: the synth track, the live input's track and the seed, when it has
 * none, the master's limiter for a piece that was never given one (the soft
 * one of `EARLIER_MASTER_LIMITER_PARAMS`, without auto gain), the level
 * the Master fader stood at while the document did not keep it, and the
 * master's plate on its chain for a piece that kept it in `meta`. A piece saved
 * with a limiter on its master keeps that one as it is, on or off. A merged
 * channel an earlier build left under a number no sound has is mended
 * (`strayBusOps`). Nothing for a current document.
 */
export function upgradeOps(score: Score): Operation[] {
  const ops: Operation[] = []
  const synth = findTrack(score, SYNTH_TRACK)
  if (!synth) {
    ops.push({ type: 'track.add', track: synthTrack(score), index: 0 })
  }
  // After the synth track, which a document without one has just been given first.
  ops.push(...mixUpgradeOps(score, synth ? score.tracks.indexOf(synth) + 1 : 1))
  if (score.transport.seed === undefined) {
    ops.push({ type: 'transport.seed', seed: NEW_PIECE_SEED })
  }
  if (score.meta?.[MASTER_LIMITER_META] === undefined) {
    if (!masterLimiterOf(score)) {
      // As the limiter was when older pieces were first given one: the piece sounds as it did.
      ops.push({
        type: 'device.add',
        owner: MASTER_OWNER,
        device: masterLimiter(score, EARLIER_MASTER_LIMITER_PARAMS),
      })
    }
    ops.push({ type: 'score.setMeta', patch: { [MASTER_LIMITER_META]: { given: true } } })
  }
  ops.push(...strayBusOps(score))
  return ops
}

/**
 * What it takes to mend the bus of a merged channel that the sound it is
 * named after does not feed. A build from before merged channels gives the
 * sounds of a piece it takes in new numbers without renaming the bus, and
 * the piece comes back with the bus under a number no sound has: its level,
 * mute and effects still on everything that feeds it, and no strip in the
 * mix to reach them by. The bus is named after the first sound that feeds
 * it, as the channel it was; one that nothing feeds is taken away.
 */
function strayBusOps(score: Score): Operation[] {
  const ops: Operation[] = []
  const named = new Set(score.groups.map((group) => group.id))
  for (const group of score.groups) {
    const sampleId = channelSampleId(group.id)
    if (sampleId === null || fedChannel(score, sampleId) === sampleId) continue
    const fed = brushTracksOf(score).filter(
      ({ track }) => track.destination.kind === 'group' && track.destination.id === group.id,
    )
    const id = fed.length > 0 ? channelGroupName(fed[0].sampleId) : null
    // Taking a bus away sends what fed it where the bus went, and takes the automation of its effects with it.
    ops.push({ type: 'group.remove', id: group.id })
    if (id === null || named.has(id)) continue
    named.add(id)
    ops.push({ type: 'group.add', group: { ...group, id } })
    for (const { track } of fed) ops.push({ type: 'strip.route', id: track.id, destination: groupDestination(id) })
    const devices = new Set(group.strip.inserts.map((device) => device.id))
    const renamed = (target: ParamTarget): ParamTarget | null => {
      if (target.kind === 'strip') return target.owner === group.id ? { ...target, owner: id } : null
      return devices.has(target.device) ? target : null
    }
    for (const lane of score.lanes) {
      const target = renamed(lane.target)
      if (target) ops.push({ type: 'lane.add', lane: { ...lane, target } })
    }
    for (const route of score.routes) {
      const target = renamed(route.target)
      if (target) ops.push({ type: 'route.add', route: { ...route, target } })
    }
  }
  return ops
}

/** True for a document this app wrote: anything else is not loaded over the arrangement. */
export function isArrangementScore(score: Score): boolean {
  return score.groups.some((group) => group.id === CLIPS_GROUP)
}

/** The bus a sound's track feeds when it is a merged channel's, named after `channel`; null otherwise. */
function fedChannel(score: Score, sampleId: number): number | null {
  const track = findTrack(score, brushTrackName(sampleId))
  if (track?.kind !== 'audio' || track.destination.kind !== 'group') return null
  return channelSampleId(track.destination.id)
}

/**
 * The sound whose channel of the mix a sound plays through: its own, unless
 * its track feeds the bus of a merged channel. That bus is a channel only
 * while the sound it is named after feeds it too: a bus whose own sound has
 * gone elsewhere names no strip, and each sound left on it counts as its own.
 */
export function channelOf(score: Score, sampleId: number): number {
  const channel = fedChannel(score, sampleId)
  if (channel === null || channel === sampleId) return sampleId
  return fedChannel(score, channel) === channel ? channel : sampleId
}

/** The bus of the merged channel a sound plays through; null for a sound on a channel of its own. */
export function channelGroupOf(score: Score, sampleId: number): ScoreGroup | null {
  const channel = channelOf(score, sampleId)
  if (fedChannel(score, channel) !== channel) return null
  return score.groups.find((group) => group.id === channelGroupName(channel)) ?? null
}

/** Where a sound's strip is in the document, and how many inserts the app pins at the head of it. */
export interface SoundStrip {
  /** The sound the channel is named after. */
  channel: number
  /** The owner of the strip: the sound's own track, or the bus of the merged channel it plays through. */
  owner: string
  /** A track starts with its level trim, which is no effect; a bus has effects only. */
  pinned: number
}

/**
 * The strip a sound plays through: what is done to its level, pan, mute,
 * solo or effects is done there.
 */
export function soundStrip(score: Score, sampleId: number): SoundStrip {
  const group = channelGroupOf(score, sampleId)
  const channel = channelOf(score, sampleId)
  return group
    ? { channel, owner: group.id, pinned: 0 }
    : { channel, owner: brushTrackName(sampleId), pinned: BRUSH_PINNED_INSERTS }
}

/**
 * Whether a sound has a strip of its own in the mix: strokes play through its
 * channel, and it was not merged into another's.
 */
export function inTheMix(sound: { carries: number }): boolean {
  return sound.carries > 0
}

/** The owner of the strip a sound plays through (`soundStrip`). */
export function soundStripOwner(score: Score, sampleId: number): string {
  return soundStrip(score, sampleId).owner
}

/** The other sounds of the channel a sound plays through, in the order they were first used; none for a channel of one sound. */
export function mergedInto(score: Score, sampleId: number): number[] {
  const channel = channelOf(score, sampleId)
  return brushTracksOf(score)
    .map((brush) => brush.sampleId)
    .filter((sound) => sound !== channel && channelOf(score, sound) === channel)
}

/** Every brush track in the document, in the order the sounds were first used. */
export function brushTracksOf(score: Score): { sampleId: number; track: ScoreAudioTrack }[] {
  const out: { sampleId: number; track: ScoreAudioTrack }[] = []
  for (const track of score.tracks) {
    if (track.kind !== 'audio') continue
    const sampleId = brushSampleId(track.id)
    if (sampleId !== null) out.push({ sampleId, track })
  }
  return out
}

/** What the document keeps about one sound. */
export interface SoundSpec {
  sampleId: number
  name: string
  /** Where the audio can be fetched again after a reload; a file from the local folder has none. */
  url?: string
  /** Brush colour index. */
  colour?: number
  durationSec?: number | null
  /** For a file of a folder added under Local: the folder's own name, which says which of two files of one name it is. */
  folder?: string
}

/**
 * A source's `meta`: the sound's display name and brush colour, whether it
 * came from the local folder, and for one that did, the name of the folder
 * added under Local that its file was in when it was first painted with.
 */
export interface SoundMeta {
  name?: string
  colour?: number
  local?: boolean
  folder?: string
}

export function soundMeta(source: Pick<ScoreSource, 'meta'> | undefined): SoundMeta {
  const meta = source?.meta ?? {}
  return {
    name: typeof meta.name === 'string' ? meta.name : undefined,
    colour: typeof meta.colour === 'number' ? meta.colour : undefined,
    local: meta.local === true ? true : undefined,
    folder: meta.local === true && typeof meta.folder === 'string' && meta.folder !== '' ? meta.folder : undefined,
  }
}

/** A source's `meta` without the folder's name: the same one where it says none. */
function withoutFolder<Meta>(meta: Meta): Meta {
  if (typeof meta !== 'object' || meta === null || !('folder' in meta)) return meta
  const { folder: _folder, ...rest } = meta as Meta & { folder: unknown }
  return rest as Meta
}

/**
 * A score as it leaves this computer (saved to the account, written to a
 * file, published, sent to another station): without the name of the folder
 * a local sound was painted from (`SoundMeta.folder`). That name says which
 * of two files of one name a sound is among the folders added here, and is
 * of use only here, where the piece on the field keeps it. The same score
 * where no sound says one.
 */
export function withoutFolders(score: unknown): unknown {
  if (typeof score !== 'object' || score === null) return score
  const { sources } = score as { sources?: unknown }
  if (!Array.isArray(sources)) return score
  let dropped = false
  const lighter = sources.map((source: unknown) => {
    if (typeof source !== 'object' || source === null) return source
    const { meta } = source as { meta?: unknown }
    const without = withoutFolder(meta)
    if (without === meta) return source
    dropped = true
    return { ...source, meta: without }
  })
  return dropped ? { ...score, sources: lighter } : score
}

/**
 * An operation as it leaves this computer for another station: what it says
 * of a sound, without that name. Every operation that can carry a source's
 * `meta` is here; the same operation where it carries no folder's name.
 */
export function opWithoutFolders(op: Operation): Operation {
  switch (op.type) {
    case 'source.add': {
      const meta = withoutFolder(op.source.meta)
      return meta === op.source.meta ? op : { ...op, source: { ...op.source, meta } }
    }
    case 'source.update': {
      const meta = withoutFolder(op.patch.meta)
      return meta === op.patch.meta ? op : { ...op, patch: { ...op.patch, meta } }
    }
    case 'batch': {
      const ops = op.ops.map(opWithoutFolders)
      return ops.some((inner, index) => inner !== op.ops[index]) ? { ...op, ops } : op
    }
    case 'score.replace': {
      const score = withoutFolders(op.score) as Score
      return score === op.score ? op : { ...op, score }
    }
    default:
      return op
  }
}

function soundSource(sound: SoundSpec): ScoreSource {
  const meta: JsonObject = { name: sound.name }
  if (sound.colour != null) meta.colour = sound.colour
  // Local files get negative ids and addresses that mean nothing after a
  // reload (local-file-url.ts): the name is what relinks them when the folder
  // is opened again, or the watched folder is listed again, and the folder's
  // name says which of two files of that name it is.
  if (sound.sampleId < 0) {
    meta.local = true
    if (sound.folder) meta.folder = sound.folder
  }
  const source: ScoreSource = { id: sampleSourceId(sound.sampleId), meta }
  if (sound.url && !isLocalFileUrl(sound.url)) source.url = sound.url
  if (sound.durationSec != null) source.durationSec = sound.durationSec
  return source
}

/**
 * What it takes to give a sound its place in the document: its source, its
 * track with the trim insert, and its level lane. Only what is missing, so
 * asking twice changes nothing.
 */
export function soundOps(score: Score, sound: SoundSpec): Operation[] {
  const ops: Operation[] = []
  const { sampleId } = sound
  if (!score.sources.some((source) => source.id === sampleSourceId(sampleId))) {
    ops.push({ type: 'source.add', source: soundSource(sound) })
  }
  if (!findTrack(score, brushTrackName(sampleId))) {
    ops.push({
      type: 'track.add',
      track: {
        kind: 'audio',
        id: brushTrackName(sampleId),
        name: sound.name,
        destination: groupDestination(CLIPS_GROUP),
        strip: defaultStrip({
          inserts: [
            { id: brushTrimId(sampleId), deviceId: BRUSH_TRIM_DEVICE, params: {}, bypass: false },
          ],
        }),
        lookaheadSec: SCHEDULE_LOOKAHEAD_SEC,
        clips: [],
      },
    })
  }
  if (!score.lanes.some((lane) => lane.id === brushLaneId(sampleId))) {
    ops.push({
      type: 'lane.add',
      lane: {
        id: brushLaneId(sampleId),
        target: { kind: 'device', device: brushTrimId(sampleId), param: BRUSH_TRIM_PARAM },
        defaultValue: 0,
        breakpoints: [],
      },
    })
  }
  return ops
}

/** The settings kept off one device: the registry device they were saved on, and each by its parameter's name. */
export type KeptParams = {
  /** The kind of device they were taken off, under its id of today. */
  deviceId: string
  /** The preset the device was on, where it named one: another preset since, and they are not that sound's. */
  preset?: string
  params: Record<string, number>
}

/**
 * What `meta.kept` holds, by device instance id (`KEPT_META`). Anything in
 * the entry that is not shaped as this build writes it is left out here, and
 * left as it is in the document (`keptOp`).
 */
export function keptParamsOf(score: Score): Record<string, KeptParams> {
  const entry = score.meta?.[KEPT_META]
  const kept: Record<string, KeptParams> = {}
  if (!isJsonRecord(entry) || !isJsonRecord(entry.params)) return kept
  for (const [id, held] of Object.entries(entry.params)) {
    if (!isJsonRecord(held) || typeof held.deviceId !== 'string' || !isJsonRecord(held.params)) continue
    const params: Record<string, number> = {}
    for (const [name, value] of Object.entries(held.params)) {
      if (typeof value === 'number' && Number.isFinite(value)) params[name] = value
    }
    if (Object.keys(params).length === 0) continue
    kept[id] = {
      deviceId: held.deviceId,
      ...(typeof held.preset === 'string' ? { preset: held.preset } : {}),
      params,
    }
  }
  return kept
}

/**
 * The settings kept for `device`, or null: those under its instance id, as
 * long as it is the kind of device they were taken off (by its id of today:
 * a piece can still name it by a former one) and on the preset it was on.
 */
export function keptFor(kept: Readonly<Record<string, KeptParams>>, device: ScoreDevice): KeptParams | null {
  const held = kept[device.id]
  if (!held) return null
  if (currentDeviceId(held.deviceId) !== currentDeviceId(device.deviceId)) return null
  return held.preset === device.preset ? held : null
}

function isJsonRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

/**
 * The edit that makes `meta.kept` hold `kept` in the place of what
 * `keptParamsOf` read from `score`. Whatever else the entry holds, written by
 * another build in a shape this one does not read, stays as it is; the entry
 * goes when nothing is left in it.
 */
function keptOp(score: Score, kept: Record<string, KeptParams>): Operation {
  const entry = score.meta?.[KEPT_META]
  const rest = isJsonRecord(entry) ? { ...entry } : {}
  const params = isJsonRecord(rest.params) ? { ...rest.params } : {}
  for (const id of Object.keys(keptParamsOf(score))) delete params[id]
  Object.assign(params, kept)
  delete rest.params
  const held = Object.keys(params).length > 0
  const value = held ? { ...rest, params } : Object.keys(rest).length > 0 ? rest : null
  return { type: 'score.setMeta', patch: { [KEPT_META]: value as JsonValue } }
}

/**
 * What it takes for kept settings to follow devices that are given new
 * instance ids (`renames`: the id each had, to the id it gets), as a merge
 * or a split of channels does to the effects it moves. Empty when none of
 * them has any.
 */
export function keptRenameOps(score: Score, renames: ReadonlyMap<string, string>): Operation[] {
  const kept = keptParamsOf(score)
  let moved = false
  for (const [from, to] of renames) {
    if (from === to || !kept[from]) continue
    kept[to] = kept[from]
    delete kept[from]
    moved = true
  }
  return moved ? [keptOp(score, kept)] : []
}

/**
 * A saved arrangement can hold a setting this build's device has no
 * parameter for: a later build gave the device a knob, or an earlier one had
 * a knob that has left. The renderer refuses a document like that outright,
 * so the setting comes off the device, and goes to `meta.kept` so that a
 * save from here still has it (`restoreOps` is the way back).
 *
 * Nothing else is this function's to mend. A device or a preset the registry
 * lacks is given a stand-in before this is asked (`standInForUnknown`), and
 * stays in the document as it came; one that was not is left where it is, and
 * the piece is one this build cannot render.
 */
export function repairOps(score: Score, devices: DeviceRegistry): Operation[] {
  const ops: Operation[] = []
  const kept = keptParamsOf(score)
  let moved = false
  for (const { device } of allDevices(score)) {
    const descriptor = devices.get(device.deviceId)
    // A hosted plug-in's parameters are only known once it is loaded: nothing to check them against.
    if (!descriptor || descriptor.dynamicParams) continue
    const unknown = Object.keys(device.params).filter((name) => !ownKey(descriptor.params, name))
    if (unknown.length === 0) continue
    ops.push({
      type: 'device.setParams',
      device: device.id,
      params: Object.fromEntries(unknown.map((name) => [name, null])),
    })
    // What was kept under this instance id for another device, or for this one on another preset, is not added to.
    const before = keptFor(kept, device)?.params ?? {}
    kept[device.id] = {
      deviceId: currentDeviceId(device.deviceId),
      ...(device.preset === undefined ? {} : { preset: device.preset }),
      params: { ...before, ...Object.fromEntries(unknown.map((name) => [name, device.params[name]])) },
    }
    moved = true
  }
  if (moved) ops.push(keptOp(score, kept))
  return ops
}

/**
 * The way back for `meta.kept`: a setting kept off a device goes on it again
 * once this build's device has the parameter, held to the parameter's range,
 * unless the device has been given a value for it since. What this build
 * still has no parameter for stays kept, and so does an entry whose device
 * is not in the piece or is not the one it was taken off (`keptFor`): an
 * undo can bring that device back. Nothing for a piece that keeps none.
 */
export function restoreOps(score: Score, devices: DeviceRegistry): Operation[] {
  const kept = keptParamsOf(score)
  if (Object.keys(kept).length === 0) return []
  const ops: Operation[] = []
  let changed = false
  for (const { device } of allDevices(score)) {
    const held = keptFor(kept, device)
    if (!held) continue
    const descriptor = devices.get(device.deviceId)
    const back: Record<string, number> = {}
    const still: Record<string, number> = {}
    for (const [name, value] of Object.entries(held.params)) {
      const spec = descriptor && ownKey(descriptor.params, name) ? descriptor.params[name] : undefined
      if (!spec) still[name] = value
      else if (!ownKey(device.params, name)) back[name] = clampParam(spec, value)
    }
    if (Object.keys(still).length === Object.keys(held.params).length) continue
    if (Object.keys(back).length > 0) ops.push({ type: 'device.setParams', device: device.id, params: back })
    if (Object.keys(still).length > 0) kept[device.id] = { ...held, params: still }
    else delete kept[device.id]
    changed = true
  }
  if (changed) ops.push(keptOp(score, kept))
  return ops
}

/** True when the engine can render the document as it stands. */
export function isRenderable(score: Score, devices: DeviceRegistry): boolean {
  return validateScore(score, { devices }).length === 0
}
