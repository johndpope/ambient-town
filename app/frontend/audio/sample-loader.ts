// How a sound's audio gets into the engine: rendered (a factory sound, a
// sound made in the app), read from where this browser keeps it (a take), or
// fetched and decoded (a file). A sound is loaded once however many times it
// is asked for, several sounds load side by side, and a sound can be loaded
// before anybody asks for it: the page predicts what is wanted next
// (pages/live/warm-intent.ts) and has it ready here, so the ask finds it
// loaded.
//
// What was only predicted is held on trial. It stays in memory while there
// is room (`budgetBytes`), and the one predicted longest ago is let go when
// there is not, unless it has been asked for since or the piece uses it. A
// sound that was let go has lost nothing but its place in memory: a rendered
// one is read back from where renders are kept, in a few milliseconds.
//
// Boundary rule (plan KTD-8 / R16): this module imports nothing from
// Inertia, pages, or server state.

import type { LoadedSample, PlanarAudio } from '@kieranklaassen/live-mix'
import type { FactorySound, KeyTuning } from '@kieranklaassen/live-mix/dsp'

import { UnreadableAudio } from './audio-file'
import { analyzeAudioBufferColorwave } from './colorwave'
import { planarFromSample } from './factory'
import {
  factoryAudioFromUrl,
  factorySampleKnown,
  factorySoundFromUrl,
  factorySoundKnown,
  isFactoryOrVariantSampleId,
  isFactoryUrl,
  soundChordRoot,
  soundPacksArrived,
} from './factory-sounds'
import { isLocalFileUrl } from './local-file-url'
import { madeSampleIdFromUrl, type MadeSound } from './made-sounds'
import { jobTuning, madeJob, renderJobKey, sameJobTuning, soundJob, type JobAudio, type RenderJob } from './render-jobs'
import type { SoundLook } from './render-store'
import { NotInBackground, type Renders } from './renders'
import type { SoundReader } from './sound-look'
import { takeSampleIdFromUrl } from './takes'
import { madeRecipeAt, madeSoundAt, readWayTakeUrl } from './way-takes'
import { moreUrgent, type Urgency } from './warmer'

/** The part of the engine a load touches. */
export interface SampleEngine {
  readonly context: { sampleRate: number }
  sample(sampleId: number): LoadedSample | undefined
  /** `read` has audio that comes without its look read for it somewhere the page is not held up (live-engine.ts). */
  adoptSample(sampleId: number, audio: PlanarAudio, read?: SoundReader): Promise<LoadedSample>
  loadSample(sampleId: number, encoded: ArrayBuffer, read?: SoundReader): Promise<LoadedSample>
  forgetSample(sampleId: number): void
}

export interface SampleLoaderHost {
  /** The running engine, or null before audio has started. */
  engine(): SampleEngine | null
  /** The renders of that engine. */
  renders(): Renders | null
  /** True for a url the app may load (see `isAllowedSampleUrl`). */
  allowed(url: string): boolean
  /** The recipe of a made sound, while the app still has it. */
  made(sampleId: number): MadeSound | undefined
  /** Where a sound's audio comes from now, or null when it has no address. */
  sampleUrl(sampleId: number): string | null
  /** A recorded take's audio, or null when this browser no longer keeps it. */
  takeAudio(sampleId: number): Promise<PlanarAudio | null>
  /** Fetches a file's bytes; rejects when it cannot be had. */
  fetch(url: string): Promise<ArrayBuffer>
  /** A sound now has audio in the engine. `asked` is false for one loaded on a prediction alone. */
  loaded(sampleId: number, sample: LoadedSample, asked: boolean): void
  /** A sound has no audio and there is a reason to tell the person: its file is gone, or is not audio that can be decoded here. */
  unreadable?(sampleId: number, reason: string): void
  /** True while the piece or the brush uses the sound: it is then never let go. */
  inUse(sampleId: number): boolean
  /** Resolves when the page has a moment to spare: a predicted sound is taken in then, not in the middle of a gesture. */
  spare(): Promise<void>
  /** How far the factory sounds are moved from their own key to sit in the key of the piece, in semitones. */
  factoryShift(): number
  /** The shift the factory sound now in the engine was rendered at, where that was noted. */
  factoryShiftOf(sampleId: number): number | undefined
  /**
   * A factory sound rendered at this shift is in the engine now. `bpm` is the
   * tempo it was played at, as its job names it (`soundTempo` in
   * render-jobs.ts): none for a sound that keeps no time, and none at the
   * tempo a sound is written at. `keyTuning` is the tuning it was rendered
   * in, as its job carries it: none under Equal.
   */
  factoryRendered(sampleId: number, shift: number, bpm?: number, keyTuning?: KeyTuning): void
  /** The tempo of the piece, which a factory sound that keeps time is played at, in beats a minute. */
  factoryTempo(): number
  /** The tempo the factory sound now in the engine was played at, as `factoryRendered` was told it beside its shift. */
  factoryTempoOf(sampleId: number): number | undefined
  /**
   * The piece's tuning and the root of its key, as a pitch class, which the
   * factory sounds and the made sounds that play notes are rendered in. Equal
   * when left out.
   */
  tuning?(): KeyTuning
  /**
   * The tuning the factory sound now in the engine was rendered in, as
   * `factoryRendered` was told it beside its shift: none for one rendered
   * under Equal.
   */
  factoryTuningOf?(sampleId: number): KeyTuning | undefined
}

export interface SampleLoaderOptions {
  /** Bytes of decoded audio held on prediction alone before the oldest is let go. */
  budgetBytes: number
}

interface Loading {
  promise: Promise<LoadedSample | null>
  /** The engine it is being loaded into. */
  engine: SampleEngine
  /** Where it is being loaded from. */
  url: string
  /** Somebody asked for it: it is no prediction any more. */
  asked: boolean
  urgency: Urgency
  /** Raises how badly what is under way is wanted. */
  raise: (urgency: Urgency) => void
  /** Ends the wait for a spare moment: somebody is waiting now. */
  hurry: (() => void) | null
  /** Its audio was made ready and left out of the engine, for want of room: an ask that joined too late starts over. */
  leftOut: boolean
}

/** How many sounds deep "made from" is followed when naming a sound's audio. */
const MADE_FROM_DEPTH = 8
const NO_AUDIO: PlanarAudio = { sampleRate: 0, channels: [] }

/**
 * The tuning a factory sound at `url` is rendered in, with the piece in
 * `piece` and the bank moved `shift` into its key: none under Equal, and
 * under By ear the piece's tuning against the root of the chord the sound's
 * notes stand on in the piece (`soundChordRoot`). A pass of a way stands on
 * the chord of the audio it plays another way.
 */
export function factoryTuning(url: string, shift: number, piece: KeyTuning | undefined): KeyTuning | undefined {
  const tuned = jobTuning(piece && { tuning: piece.tuning, root: piece.root })
  if (!tuned || tuned.tuning !== 'by-ear') return tuned
  const audio = factoryAudioFromUrl(readWayTakeUrl(url)?.baseUrl ?? url)
  const chordRoot = audio ? soundChordRoot(audio.sampleId, shift) : null
  return chordRoot === null ? tuned : { ...tuned, chordRoot }
}

/** What a predicted load is allowed to cost in memory on this machine: a quarter gigabyte where there is plenty, less elsewhere. */
export function predictedBudgetBytes(deviceMemoryGb: number | undefined): number {
  const megabyte = 1024 * 1024
  if (deviceMemoryGb === undefined) return 192 * megabyte
  if (deviceMemoryGb >= 8) return 256 * megabyte
  if (deviceMemoryGb >= 4) return 128 * megabyte
  return 64 * megabyte
}

export class SampleLoader {
  private readonly host: SampleLoaderHost
  private readonly budgetBytes: number
  private readonly loading = new Map<number, Loading>()
  /** Sounds in the engine on prediction alone, least recently predicted first, with their size. */
  private readonly predicted = new Map<number, number>()
  /** Predictions that failed, by sound and address: not tried again until the address changes. */
  private readonly failed = new Set<string>()

  constructor(host: SampleLoaderHost, options: SampleLoaderOptions) {
    this.host = host
    this.budgetBytes = options.budgetBytes
  }

  /**
   * The sound's audio, loaded if it is not: what a play, a paint or a saved
   * piece asks for. Resolves to null when there is no engine yet or the sound
   * cannot be loaded from `url`; rejects when loading it failed.
   */
  load(sampleId: number, url: string): Promise<LoadedSample | null> {
    return this.bring(sampleId, url, 'now', true)
  }

  /**
   * Has the sound ready before it is asked for. With `near` it is taken into
   * the engine; with `idle` it is, while there is room for predictions or the
   * piece uses it, and otherwise only rendered and kept where the next load
   * reads it back.
   */
  preload(sampleId: number, url: string, urgency: Exclude<Urgency, 'now'> = 'near'): void {
    const engine = this.host.engine()
    if (!engine || engine.sample(sampleId)) {
      if (engine && this.predicted.has(sampleId)) this.touch(sampleId)
      return
    }
    if (this.failed.has(`${sampleId} ${url}`)) return
    if (urgency === 'idle' && !this.loading.has(sampleId) && !this.hasRoomFor(sampleId)) {
      // No room to hold it: it is still rendered and kept, so a later load only has to read it.
      const job = this.plainJob(sampleId, url)
      if (job) void this.host.renders()?.keep(job, 'idle').catch(() => {})
      return
    }
    this.bring(sampleId, url, urgency, false).catch((failure: unknown) => {
      // Left unrendered on purpose: a pointer coming near it still has it made.
      if (failure instanceof NotInBackground) return
      // Its engine went while it waited (what was queued for it is dropped with it): the next engine tries it afresh.
      if (this.host.engine() !== engine) return
      this.failed.add(`${sampleId} ${url}`)
    })
  }

  /** True while the sound is on its way into the engine. */
  isLoading(sampleId: number): boolean {
    return this.loading.has(sampleId)
  }

  /** Bytes of decoded audio held on prediction alone. */
  get predictedBytes(): number {
    const engine = this.host.engine()
    let total = 0
    for (const [sampleId, bytes] of this.predicted) {
      if (engine?.sample(sampleId)) total += bytes
    }
    return total
  }

  /** The sounds held on prediction alone, the one predicted longest ago first. */
  get predictedIds(): number[] {
    return [...this.predicted.keys()]
  }

  /** A file may have changed or come back: predictions that failed are tried again. */
  retryFailed(): void {
    this.failed.clear()
  }

  /**
   * The engine has gone and the page stays (it was switched off): nothing is held on prediction any more,
   * and what failed for that engine, or was dropped with it, says nothing of the next.
   */
  engineGone(): void {
    this.predicted.clear()
    this.failed.clear()
  }

  /**
   * The key of the piece moved, and the factory sounds with it. One held on
   * prediction alone was rendered for the old key: it is let go and made
   * ready again where the key is now, in the background. One the piece or the
   * brush uses, and every generated sound, is left to whoever swaps its audio
   * under its strokes (use-generate.ts).
   */
  keyMoved(): void {
    this.madeAgain(() => true)
  }

  /**
   * The tempo of the piece moved, and with it the factory sounds that keep
   * time (a drum loop, a pulse). As with the key: one held on prediction
   * alone is let go and made ready again at the tempo the piece has now, and
   * one in use is left to whoever swaps its audio under its strokes. A sound
   * with no beat to it is the same at every tempo and stays.
   */
  tempoMoved(): void {
    this.madeAgain((sound) => sound.bpm !== undefined)
  }

  /**
   * The piece's tuning changed, or the root it is anchored on did under a
   * tuning other than Equal. As with the key: a factory sound held on
   * prediction alone is let go and made ready again in the tuning the piece
   * has now, and one in use is left to whoever swaps its audio under its
   * strokes (use-generate.ts). A kit's notes are never tuned, so it stays.
   */
  tuningMoved(): void {
    this.madeAgain((sound) => !sound.kit)
  }

  /** Lets go of the factory sounds held on prediction alone that `moved` says are another render now, and makes them ready again. */
  private madeAgain(moved: (sound: FactorySound) => boolean): void {
    const engine = this.host.engine()
    if (!engine) return
    for (const sampleId of [...this.predicted.keys()]) {
      const url = this.host.sampleUrl(sampleId)
      const sound = url === null ? undefined : factorySoundFromUrl(url)
      if (url === null || !sound || !moved(sound) || this.host.inUse(sampleId)) continue
      this.predicted.delete(sampleId)
      engine.forgetSample(sampleId)
      this.preload(sampleId, url, 'idle')
    }
  }

  /** What tells a sound's audio from any other, where that can be told from its recipe alone. */
  audioKey(sampleId: number, depth = 0): string | null {
    const url = this.host.sampleUrl(sampleId)
    if (url === null || depth > MADE_FROM_DEPTH) return null
    const sound = factorySoundFromUrl(url)
    if (sound) {
      // The audio in the engine may still be the one for the key, the tempo or the tuning before: it is named by what it is.
      const noted = this.host.factoryShiftOf(sampleId)
      if (noted === undefined) return renderJobKey(this.factoryJob(sound, url))
      // The tempo and the tuning were noted with the shift, as the job named them: nothing for the tempo the sound is
      // written at, nor for Equal.
      const bpm = this.host.factoryTempoOf(sampleId)
      const tuning = this.host.factoryTuningOf?.(sampleId)
      return renderJobKey({ ...soundJob(sound, noted, undefined, tuning), ...(bpm === undefined ? {} : { bpm }) })
    }
    const recipe = this.recipeAt(sampleId, url)
    if (!recipe) return null
    if (recipe.source === null) return renderJobKey(madeJob(recipe, this.host.tuning?.()))
    // A sound made from another is that other sound's audio through this recipe: named when the other is.
    const source = { key: this.audioKey(recipe.source, depth + 1), audio: NO_AUDIO }
    return renderJobKey(madeJob(recipe, this.host.tuning?.(), source))
  }

  /** The render behind a factory sound at `url` as the piece is now: in its key, at its tempo, in its tuning. */
  private factoryJob(sound: FactorySound, url: string): Extract<RenderJob, { kind: 'sound' }> {
    const shift = this.host.factoryShift()
    return soundJob(sound, shift, this.host.factoryTempo(), factoryTuning(url, shift, this.host.tuning?.()))
  }

  /** The recipe a sample is rendered from at a made sound's url: the sound's, or under the url of a pass of it (way-takes.ts) the sound's as that pass plays it. */
  private recipeAt(sampleId: number, url: string): MadeSound | undefined {
    const madeId = madeSoundAt(url)
    const sound = madeId === null ? undefined : this.host.made(madeId)
    if (!sound) return undefined
    // The sound's own url is the audio of that sound alone; a pass has an id of its own.
    if (madeSampleIdFromUrl(url) !== null && sound.sampleId !== sampleId) return undefined
    return madeRecipeAt(url, sound)
  }

  /**
   * True for a made sound that cannot be rendered until the packs' sounds
   * have arrived: somewhere down the sounds it is made from is a factory
   * sound nothing can place yet.
   */
  private lacksPacks(sampleId: number): boolean {
    if (soundPacksArrived()) return false
    const seen = new Set<number>()
    let recipe = this.host.made(sampleId)
    while (recipe && recipe.source !== null && !seen.has(recipe.sampleId)) {
      if (isFactoryOrVariantSampleId(recipe.source)) return this.host.sampleUrl(recipe.source) === null
      seen.add(recipe.sampleId)
      recipe = this.host.made(recipe.source)
    }
    return false
  }

  /**
   * Whether there is a ring somewhere down the sounds a made sound is made
   * from: `'itself'` for one that is its own source, straight or by way of
   * others; `'below'` for one made from a sound of such a ring. No tool
   * keeps such a recipe; a damaged or hand-made file can bring one.
   */
  private madeInARing(sampleId: number): 'itself' | 'below' | null {
    const seen = new Set<number>([sampleId])
    let recipe = this.host.made(sampleId)
    while (recipe && recipe.source !== null) {
      if (seen.has(recipe.source)) return recipe.source === sampleId ? 'itself' : 'below'
      seen.add(recipe.source)
      recipe = this.host.made(recipe.source)
    }
    return null
  }

  /** The render behind a sound that is rendered from a recipe alone: a factory sound, or a made sound that is not made from another. */
  private plainJob(sampleId: number, url: string): RenderJob | null {
    const sound = factorySoundFromUrl(url)
    if (sound) return this.factoryJob(sound, url)
    const recipe = this.recipeAt(sampleId, url)
    return recipe && recipe.source === null ? madeJob(recipe, this.host.tuning?.()) : null
  }

  /**
   * True when this sound may be held in the engine on a prediction. One the
   * piece or the brush uses always may: its strokes are silent without it,
   * and it is never one of those let go to make room.
   */
  private hasRoomFor(sampleId: number): boolean {
    return this.host.inUse(sampleId) || this.predictedBytes < this.budgetBytes * 0.9
  }

  /**
   * True when a sound that was being loaded from `url` is that sound no
   * longer: a made sound that was deleted, or a file of this computer that was
   * written again, or whose folder was closed or opened again. What was read
   * of it is not taken in: the file as it is now, or another sound given the
   * id later, would be answered with it.
   */
  private left(sampleId: number, url: string): boolean {
    const madeId = madeSoundAt(url)
    if (madeId !== null) return !this.host.made(madeId)
    return isLocalFileUrl(url) && this.host.sampleUrl(sampleId) !== url
  }

  private touch(sampleId: number): void {
    const bytes = this.predicted.get(sampleId)
    if (bytes === undefined) return
    this.predicted.delete(sampleId)
    this.predicted.set(sampleId, bytes)
  }

  private async bring(
    sampleId: number,
    url: string,
    urgency: Urgency,
    asked: boolean,
  ): Promise<LoadedSample | null> {
    const engine = this.host.engine()
    if (!engine) return null
    if (!this.host.allowed(url)) return null

    const ready = engine.sample(sampleId)
    if (ready) {
      // Asked for: it is here to stay. Predicted again: it is the newest prediction.
      if (asked) this.predicted.delete(sampleId)
      else this.touch(sampleId)
      return ready
    }

    const under = this.loading.get(sampleId)
    if (under) {
      // On its way from another address (its folder was opened again meanwhile), or into an engine that has
      // gone since (the page was switched off and on again): this ask is not that load's.
      const elsewhere = under.url !== url || under.engine !== engine
      if (asked && !elsewhere) under.asked = true
      if (moreUrgent(urgency, under.urgency) !== under.urgency) under.urgency = urgency
      // Wanted this badly, though it may have been before: a newer ask has made its work a prediction
      // since, or a newer prediction has made it background work (warmer.ts), and it would wait behind
      // those. Raising puts it back and starts nothing, however often a sound is asked for.
      under.raise(urgency)
      if (asked) under.hurry?.()
      if (elsewhere) {
        // What comes of the address it had says nothing of this one. Once that has ended the
        // sound is looked at afresh: there if it arrived, loaded from here if it did not.
        const afresh = () => this.bring(sampleId, url, urgency, asked)
        return under.promise.then(afresh, afresh)
      }
      if (!asked) return under.promise
      return under.promise.then((loaded) => loaded ?? (under.leftOut ? this.bring(sampleId, url, urgency, true) : null))
    }

    const entry: Loading = {
      promise: Promise.resolve(null),
      engine,
      url,
      asked,
      urgency,
      raise: () => {},
      hurry: null,
      leftOut: false,
    }
    entry.promise = this.work(engine, sampleId, url, entry)
      .catch((failure: unknown) => {
        // A failure at an address the sound has left since (its folder was opened again) says nothing of where it is now.
        const now = this.host.sampleUrl(sampleId)
        if (failure instanceof UnreadableAudio && (now === null || now === url)) {
          this.host.unreadable?.(sampleId, failure.message)
        }
        throw failure
      })
      .finally(() => {
        if (this.loading.get(sampleId) === entry) this.loading.delete(sampleId)
      })
    this.loading.set(sampleId, entry)
    return entry.promise
  }

  private async work(
    engine: SampleEngine,
    sampleId: number,
    url: string,
    entry: Loading,
  ): Promise<LoadedSample | null> {
    // Let the caller register this load before anything it starts can finish.
    await Promise.resolve()
    const renders = this.host.renders()
    if (!renders) return null

    // A pack's sound may be asked for before the packs have arrived (a piece
    // that uses one, opened as the page starts): it waits for them. One that
    // nothing knows by then names no sound, and nothing is ever fetched for it.
    if (isFactoryUrl(url) && !factorySoundFromUrl(url) && !(await factorySoundKnown(url))) return null

    // A made sound may be made from another sound: that one is loaded first. So for a pass of a made sound played a way.
    const madeId = madeSoundAt(url)
    const recipe = madeId === null ? undefined : this.host.made(madeId)
    if (madeId !== null && !recipe) return null
    let source: JobAudio | undefined
    // One made from itself would ask for its source, which asks for it, and be handed its own load
    // to wait on: it would load for ever, and an export would wait on it for ever. It fails instead.
    const ring = madeId === null ? null : this.madeInARing(madeId)
    if (ring !== null) {
      throw new UnreadableAudio(
        ring === 'itself'
          ? 'This sound is made from itself, so there is nothing to make it from.'
          : 'This sound is made from a sound that is made from itself, so there is nothing to make it from.',
      )
    }
    if (recipe && recipe.source !== null) {
      // The recipe names its source by id alone, and a pack's sound has no address until the packs
      // have arrived (a piece that uses the made sound, opened as the page starts): it waits for them.
      const sourceUrl = this.host.sampleUrl(recipe.source) ?? (await factorySampleKnown(recipe.source))?.url ?? null
      // While they cannot be fetched the made sound is left unloaded, as the pack's own sound is: rendered with no source it would fail for good.
      if (sourceUrl === null && isFactoryOrVariantSampleId(recipe.source) && !soundPacksArrived()) return null
      const askedFor = entry.asked
      const loaded = sourceUrl ? await this.bring(recipe.source, sourceUrl, entry.urgency, askedFor) : null
      if (loaded) source = { key: this.audioKey(recipe.source), audio: planarFromSample(loaded.buffer) }
      // So is one whose source is itself made from a pack's sound, and came back unloaded for want of the packs.
      else if (this.lacksPacks(recipe.source)) return null
      // And one whose source nobody had asked for, which may have been left out for want of room: this
      // sound is left out with it, and an ask that joined meanwhile starts over, asking for the source too.
      else if (sourceUrl && !askedFor) {
        entry.leftOut = true
        return null
      }
    }

    // The render behind the sound as it is at this moment. A factory sound is
    // rendered where the key of the piece puts it, and a generated sound
    // follows the key through its recipe: either can move while it renders,
    // and so can the tuning either is rendered in.
    const jobNow = (): RenderJob | null => {
      if (!recipe) return this.plainJob(sampleId, url)
      const latest = recipe.generated ? (this.host.made(recipe.sampleId) ?? recipe) : recipe
      // Under a pass's url, the sound as that pass plays it: the same object for the same recipe, so the same render.
      return madeJob(madeRecipeAt(url, latest), this.host.tuning?.(), source)
    }
    let job = jobNow()
    const takeId = takeSampleIdFromUrl(url)
    let audio: PlanarAudio | null = null
    let encoded: ArrayBuffer | null = null
    const raiseRender = (urgency: Urgency) => {
      if (job) renders.raise(job, urgency)
    }
    if (job) {
      entry.raise = raiseRender
      audio = await renders.audio(job, entry.urgency)
      // The key moved on while it rendered: it is rendered again where the key is now.
      for (let now = jobNow(); now && !sameRender(now, job); now = jobNow()) {
        job = now
        audio = await renders.audio(job, entry.urgency)
      }
    } else if (takeId !== null) {
      audio = await this.host.takeAudio(takeId)
      if (!audio) throw new UnreadableAudio('This take is no longer kept in this browser.')
    } else {
      const key = `fetch:${sampleId}:${url}`
      const fetching = () => this.host.fetch(url)
      entry.raise = (urgency) => void renders.warmer.raise(key, urgency)
      encoded = await renders.warmer.ask(key, entry.urgency, fetching)
    }

    // The audio is in hand: nothing is left to hurry but taking it in.
    entry.raise = () => {}

    // Taking in a sound that was not rendered (a file, a take) reads all of
    // it once. A long one is read by a worker, as badly wanted as the sound
    // is by then; a short one on the page's own thread, as is everything
    // where there are no workers: for a sound nobody waits for, that is left
    // to a moment the page has to spare, unless somebody asks for it
    // meanwhile.
    const read: SoundReader = (heard) => {
      entry.raise = (urgency) => renders.raiseRead(heard, urgency)
      return renders.read(heard, entry.asked ? 'now' : entry.urgency)
    }
    if (!entry.asked) {
      await Promise.race([
        this.host.spare(),
        new Promise<void>((resolve) => {
          entry.hurry = resolve
        }),
      ])
      entry.hurry = null
      // The key may have moved on while it waited as well, and whoever follows the key swaps only what the
      // engine has by then: it is rendered again where the key is now, as above.
      for (let now = jobNow(); job && now && !sameRender(now, job); now = jobNow()) {
        job = now
        entry.raise = raiseRender
        audio = await renders.audio(job, entry.urgency)
        entry.raise = () => {}
      }
    }
    if (this.host.engine() !== engine) return null
    // It went, or was written again, while it was rendered or fetched: the page has let go of it by now.
    if (this.left(sampleId, url)) return null
    const already = engine.sample(sampleId)
    if (!already && !entry.asked && entry.urgency === 'idle' && !this.hasRoomFor(sampleId)) {
      // Background work with no room left to hold it: its render is kept, and that is enough.
      entry.leftOut = true
      return null
    }
    const loaded =
      already ??
      (audio
        ? await engine.adoptSample(sampleId, audio, read)
        : await engine.loadSample(sampleId, encoded!, read))
    entry.raise = () => {}
    // Or while it was decoded, which takes as long again: what the engine was just given is let go as well.
    if (!already && this.left(sampleId, url)) {
      if (engine.sample(sampleId) === loaded) engine.forgetSample(sampleId)
      return null
    }

    if (entry.asked) this.predicted.delete(sampleId)
    else this.predicted.set(sampleId, loaded.bytes)
    // What was already there may be another render of it (another key): only what was rendered here is described.
    if (!already && job && !renders.look(job)) renders.setLook(job, lookOf(loaded))
    // Rendered here, not found there: whoever follows the key, the tempo and the tuning is told which this audio is in.
    if (!already && job?.kind === 'sound') {
      if (job.keyTuning !== undefined) this.host.factoryRendered(sampleId, job.transpose ?? 0, job.bpm, job.keyTuning)
      else if (job.bpm === undefined) this.host.factoryRendered(sampleId, job.transpose ?? 0)
      else this.host.factoryRendered(sampleId, job.transpose ?? 0, job.bpm)
    }
    this.host.loaded(sampleId, loaded, entry.asked)
    this.makeRoom(engine, sampleId)
    return loaded
  }

  /** Lets go of predictions, oldest first, until what is held on prediction fits; never the one just loaded, nor one in use. */
  private makeRoom(engine: SampleEngine, justLoaded: number): void {
    let total = this.predictedBytes
    for (const [sampleId, bytes] of [...this.predicted]) {
      if (!engine.sample(sampleId)) {
        // Forgotten elsewhere (its file was closed, its recipe changed).
        this.predicted.delete(sampleId)
        continue
      }
      if (total <= this.budgetBytes) break
      if (sampleId === justLoaded) continue
      if (this.host.inUse(sampleId)) {
        // The piece took it up without asking here: it is no prediction any more.
        this.predicted.delete(sampleId)
        total -= bytes
        continue
      }
      this.predicted.delete(sampleId)
      engine.forgetSample(sampleId)
      total -= bytes
    }
  }
}

/**
 * True when two renders of one sound are the same render: the same key, tempo and tuning for a factory sound, the
 * same recipe in the same tuning for a made one.
 */
function sameRender(a: RenderJob, b: RenderJob): boolean {
  if (a.kind === 'sound' && b.kind === 'sound') {
    return (a.transpose ?? 0) === (b.transpose ?? 0) && a.bpm === b.bpm && sameJobTuning(a.keyTuning, b.keyTuning)
  }
  if (a.kind === 'made' && b.kind === 'made') return a.recipe === b.recipe && sameJobTuning(a.keyTuning, b.keyTuning)
  return a.kind === b.kind
}

/** What a list row and the field draw of a loaded sound. */
export function lookOf(
  sample: Pick<LoadedSample, 'peaks' | 'analysis' | 'durationSec'> & { buffer?: AudioBuffer },
): SoundLook {
  const colorwave = sample.buffer ? analyzeAudioBufferColorwave(sample.buffer) : undefined
  return {
    peaks: sample.peaks,
    analysis: sample.analysis,
    durationSec: sample.durationSec,
    ...(colorwave !== undefined ? { colorwave } : {}),
  }
}
