// Playing tools between the inputs (computer keys, on-screen keys, MIDI) and
// the instrument: a scale lock that snaps every note to a key and scale, and
// a latch that holds notes until they are pressed again. Pure: no React, no
// AudioContext. The page owns one NoteRouter and hands it the engine as sink;
// the chord player's notes go through it too, so everything that sounds on the
// instrument is counted in one place.

import { type KeyTuning, type KeyTuningId, isKitInstrument, tuneKey } from '@kieranklaassen/live-mix/dsp'

import { midiToFrequency } from './midi'

export const NOTE_NAMES = ['C', 'C♯', 'D', 'E♭', 'E', 'F', 'F♯', 'G', 'A♭', 'A', 'B♭', 'B'] as const

/** Scales as semitones above the root, the ones ambient records lean on. */
export const SCALES = [
  { id: 'major', label: 'Major', steps: [0, 2, 4, 5, 7, 9, 11] },
  { id: 'minor', label: 'Minor', steps: [0, 2, 3, 5, 7, 8, 10] },
  { id: 'dorian', label: 'Dorian', steps: [0, 2, 3, 5, 7, 9, 10] },
  { id: 'lydian', label: 'Lydian', steps: [0, 2, 4, 6, 7, 9, 11] },
  { id: 'mixolydian', label: 'Mixolydian', steps: [0, 2, 4, 5, 7, 9, 10] },
  { id: 'phrygian', label: 'Phrygian', steps: [0, 1, 3, 5, 7, 8, 10] },
  { id: 'major-pentatonic', label: 'Major pentatonic', steps: [0, 2, 4, 7, 9] },
  { id: 'minor-pentatonic', label: 'Minor pentatonic', steps: [0, 3, 5, 7, 10] },
  { id: 'hirajoshi', label: 'Hirajoshi', steps: [0, 2, 3, 7, 8] },
  { id: 'in-sen', label: 'In sen', steps: [0, 1, 5, 7, 10] },
  { id: 'whole-tone', label: 'Whole tone', steps: [0, 2, 4, 6, 8, 10] },
] as const

export type ScaleId = (typeof SCALES)[number]['id']

/** A key and scale: `root` is a pitch class, 0 (C) to 11 (B). */
export interface ScaleLock {
  root: number
  scale: ScaleId
}

export const DEFAULT_SCALE_LOCK: ScaleLock = { root: 0, scale: 'major' }

/**
 * A key read back from where it was saved: `{ root, scale }` as the
 * arrangement document keeps it. Anything else is the default key.
 */
export function scaleLockFrom(value: unknown): ScaleLock {
  if (typeof value !== 'object' || value === null) return DEFAULT_SCALE_LOCK
  const { root, scale } = value as { root?: unknown; scale?: unknown }
  const known = SCALES.find((entry) => entry.id === scale)
  if (!known || typeof root !== 'number' || !Number.isInteger(root) || root < 0 || root > 11) {
    return DEFAULT_SCALE_LOCK
  }
  return { root, scale: known.id }
}

const MIDI_MAX = 127

function stepsOf(scale: ScaleId): readonly number[] {
  return SCALES.find((entry) => entry.id === scale)?.steps ?? SCALES[0].steps
}

export function inScale(note: number, lock: ScaleLock): boolean {
  const degree = (((note - lock.root) % 12) + 12) % 12
  return stepsOf(lock.scale).includes(degree)
}

/**
 * The scale note nearest to `note`, staying inside the MIDI range. A note
 * halfway between two scale notes goes down, so a run of keys never crosses
 * itself. With no lock the note passes through.
 */
export function snapToScale(note: number, lock: ScaleLock | null): number {
  if (!lock || inScale(note, lock)) return note
  for (let distance = 1; distance < 12; distance += 1) {
    const below = note - distance
    if (below >= 0 && inScale(below, lock)) return below
    const above = note + distance
    if (above <= MIDI_MAX && inScale(above, lock)) return above
  }
  return note
}

/** Equal temperament: every key where it always was. */
export const EQUAL_TUNING: KeyTuning = { tuning: 'equal', root: 0 }

/**
 * What the keys are tuned against now: the piece's tuning on its root, and the root of the chord the
 * loop plays (null with no chord playing). A kit's keys pick drums, so a kit is never tuned.
 */
export function keysTuning(instrumentId: string, tuning: KeyTuningId, root: number, chordRoot: number | null): KeyTuning {
  return isKitInstrument(instrumentId) ? EQUAL_TUNING : pieceTuning(tuning, root, chordRoot)
}

/** The piece's tuning on its root, against the root of the chord the loop plays, whatever is under the keys. */
export function pieceTuning(tuning: KeyTuningId, root: number, chordRoot: number | null): KeyTuning {
  return { tuning, root, chordRoot: chordRoot ?? undefined }
}

/** The first name of a note that sounds between two keys: past every key there is. */
export const TUNED_NOTE_BASE = 1000

/**
 * Where routed notes go. `gain` null means the sink's own key level, times
 * `share`: 1 for a key, less for a softer note of the app's own. The sink
 * works the level out when the note starts, so a note handed to another
 * instrument takes that instrument's level.
 */
export interface NoteSink {
  noteOn(noteId: number, frequency: number, gain: number | null, share: number): void
  noteOff(noteId: number): void
  /**
   * What plays the notes now, where the sink can say; null while nothing
   * does. An instrument can be swapped a moment before the router is told
   * (`handOver`): with this it sees the swap at the next note.
   */
  instrument?(): unknown
}

/** A note the latch holds, and what it was played at. */
export interface LatchedNote {
  note: number
  gain: number | null
}

/** What an instrument that left was holding and the next has yet to be given: latched notes, and the app's own (by `startedKey`). */
interface Owed {
  latched: Set<number>
  started: Set<string>
}

/** One of the app's own notes: who plays it, and which. */
const startedKey = (by: string, note: number) => `${by}:${note}`

/**
 * Turns presses and releases from several inputs into notes for one
 * instrument. Each press is remembered with the note it started, so a release
 * ends that note even if the scale changed while the key was down, and two
 * inputs holding one pitch share a single voice.
 */
export class NoteRouter {
  private lockValue: ScaleLock | null = null
  private latchValue = false
  /** Per input and key: what each press still down started (null: a latch press, nothing to release). */
  private readonly presses = new Map<string, (number | null)[]>()
  /** Sounding note to the number of holders: keys down, plus one if latched. */
  private readonly holders = new Map<number, number>()
  /** Latched notes and the gain each was played with. */
  private readonly latchedGains = new Map<number, number | null>()
  /**
   * Notes the app itself is playing, each by who plays it (the chord player, Sing) and its share of the key
   * level. Two that play one note each hold it, as two keys do: neither ends the other's.
   */
  private readonly started = new Map<string, { note: number; share: number }>()
  /** The pitch of each of the app's own notes that is not its id: a note between two keys. */
  private readonly tuned = new Map<number, number>()
  /**
   * The pitch each key last started at, and the tuning and root it was tuned in: a key struck
   * again at a change of chord keeps it, while the piece is still in that tuning on that root.
   */
  private readonly sounded = new Map<number, { pitch: number; tuning: KeyTuningId; root: number }>()
  /**
   * What a key is tuned against when its voice starts: the piece's tuning,
   * its root and the chord that sounds. A held voice keeps its pitch.
   */
  tuning: () => KeyTuning = () => EQUAL_TUNING
  /** The inputs whose sustain pedal is down. */
  private readonly pedals = new Set<string>()
  /** Notes whose keys came up under the sustain pedal, and how many presses of each it still holds. */
  private readonly sustained = new Map<number, number>()
  /** The instrument the notes were on at the last change, as the sink names it; null before it named one. */
  private playing: unknown = null
  /** Set between a swap seen at a note and the hand-over the page then asks for. */
  private owed: Owed | null = null
  private readonly listeners = new Set<() => void>()

  constructor(private readonly sink: NoteSink) {}

  get lock(): ScaleLock | null {
    return this.lockValue
  }

  /** Applies to notes pressed from now on; held and latched notes stay where they are. */
  set lock(lock: ScaleLock | null) {
    this.lockValue = lock
  }

  get latch(): boolean {
    return this.latchValue
  }

  /** Turning the latch off lets go of everything it holds. */
  set latch(on: boolean) {
    if (this.latchValue === on) return
    this.latchValue = on
    if (!on) this.releaseLatched()
  }

  /** True while any input's sustain pedal is down. */
  get sustain(): boolean {
    return this.pedals.size > 0
  }

  /**
   * An input's sustain pedal. While one is down a key that comes up keeps its
   * note, whichever input played it; when the last one comes up, those notes
   * end. Keys still held stay, and so do latched notes and the app's own.
   */
  pedal(source: string, down: boolean): void {
    if (down) {
      this.pedals.add(source)
      return
    }
    this.change(() => {
      if (this.pedals.delete(source) && this.pedals.size === 0) this.releaseSustained()
    })
  }

  /** The notes the latch is holding. */
  get latched(): readonly number[] {
    return [...this.latchedGains.keys()].sort((a, b) => a - b)
  }

  /** The latched notes with the gain each was played at (null: the instrument's key level), lowest first. */
  get latchedNotes(): readonly LatchedNote[] {
    return [...this.latchedGains]
      .map(([note, gain]) => ({ note, gain }))
      .sort((a, b) => a.note - b.note)
  }

  /** Called whenever the latched notes change; returns the unsubscribe function. */
  onLatchedChange(listener: () => void): () => void {
    this.listeners.add(listener)
    return () => {
      this.listeners.delete(listener)
    }
  }

  press(source: string, note: number, gain: number | null): void {
    this.change(() => this.pressed(source, note, gain))
  }

  private pressed(source: string, note: number, gain: number | null): void {
    const sounding = snapToScale(note, this.lockValue)
    const key = `${source}:${note}`
    const stack = this.presses.get(key) ?? []
    this.presses.set(key, stack)
    if (!this.latchValue) {
      stack.push(sounding)
      // A key struck again under the pedal sounds again, as on a piano.
      this.releaseSustained(sounding)
      this.hold(sounding, gain)
      return
    }
    // With the latch on a press toggles its note and the release does nothing.
    // The key's own pitch comes first: a note latched before the scale moved
    // away from it is no key's snapped note any more, and this lets it go.
    stack.push(null)
    const held = this.latchedGains.has(note) ? note : sounding
    if (this.latchedGains.has(held)) {
      this.latchedGains.delete(held)
      if (!this.owed?.latched.delete(held)) this.drop(held)
    } else {
      this.latchedGains.set(sounding, gain)
      this.hold(sounding, gain)
    }
    this.notify()
  }

  release(source: string, note: number): void {
    this.change(() => {
      const sounding = this.take(source, note)
      if (sounding === null) return
      if (this.sustain) this.sustained.set(sounding, (this.sustained.get(sounding) ?? 0) + 1)
      else this.drop(sounding)
    })
  }

  /**
   * Ends a press whose key can no longer come up (its keyboard was unplugged,
   * or is no longer listened to): no pedal keeps it. What the pedal already
   * held stays held.
   */
  cut(source: string, note: number): void {
    this.change(() => {
      const sounding = this.take(source, note)
      if (sounding !== null) this.drop(sounding)
    })
  }

  /** Whether an input still has this key down: an instrument that was swapped let go of every key. */
  holds(source: string, note: number): boolean {
    return this.presses.has(`${source}:${note}`)
  }

  /** Forgets the newest press of a key and says what it started; null when there is nothing to end. */
  private take(source: string, note: number): number | null {
    const key = `${source}:${note}`
    const stack = this.presses.get(key)
    if (!stack) return null
    const sounding = stack.pop()
    if (stack.length === 0) this.presses.delete(key)
    return sounding ?? null
  }

  /** Ends what the pedal holds: one note, or all of them. */
  private releaseSustained(only?: number): void {
    const notes = only === undefined ? [...this.sustained.keys()] : [only]
    for (const note of notes) {
      const count = this.sustained.get(note) ?? 0
      this.sustained.delete(note)
      for (let index = 0; index < count; index += 1) this.drop(note)
    }
  }

  releaseLatched(): void {
    if (this.latchedGains.size === 0) return
    this.change(() => {
      const notes = [...this.latchedGains.keys()]
      this.latchedGains.clear()
      for (const note of notes) if (!this.owed?.latched.delete(note)) this.drop(note)
    })
    this.notify()
  }

  /**
   * A note the app plays itself, as written: past the scale lock and the
   * latch, but sharing its voice with a key or a latch holding the same pitch.
   * `share` is its level as a part of a key press's, on whatever instrument plays.
   *
   * With `pitch` the note sounds there and `note` is only its name: a pitch
   * between two keys (a sung note that was not pulled to a key) has no key to
   * share a voice with, so its name is a number no key has (`TUNED_NOTE_BASE`
   * and up).
   *
   * `by` is who plays it. One player starts a note once; two players that
   * start the same note each hold it, and it sounds until both have stopped.
   *
   * `again`: the note ended a moment ago and is struck again at a change of
   * chord, so it keeps the pitch it was sounding at (By ear would otherwise
   * move a note the two chords share by a comma).
   */
  start(note: number, share: number, pitch: number = note, by = 'app', again = false): void {
    this.change(() => {
      const key = startedKey(by, note)
      if (this.started.has(key)) return
      this.started.set(key, { note, share })
      if (pitch !== note) this.tuned.set(note, pitch)
      this.hold(note, null, share, again)
    })
  }

  /** Ends a note `start` began, for the one who began it. */
  stop(note: number, by = 'app'): void {
    this.change(() => {
      const key = startedKey(by, note)
      if (this.started.delete(key) && !this.owed?.started.delete(key)) this.drop(note)
      for (const begun of this.started.values()) if (begun.note === note) return
      this.tuned.delete(note)
    })
  }

  /**
   * The instrument under the keys was swapped and the old one let go of its
   * notes. Keys still down are forgotten (their release has nothing to end);
   * latched notes and the app's own start again on the new instrument, so a
   * drone or a chord can be held while trying sounds.
   */
  handOver(): void {
    const now = this.sink.instrument?.() ?? null
    // Seen at a note since the swap: what the old one held was forgotten then.
    if (now === null || now !== this.playing) {
      this.playing = now
      this.forget()
    }
    const owed = this.owed
    this.owed = null
    if (!owed) return
    for (const note of owed.latched) {
      const gain = this.latchedGains.get(note)
      if (gain !== undefined) this.hold(note, gain)
    }
    for (const key of owed.started) {
      const begun = this.started.get(key)
      if (begun) this.hold(begun.note, null, begun.share)
    }
  }

  /**
   * One change of what is held. The page learns of a swapped instrument when
   * the graph has caught up, and the new one takes notes before that: a key
   * pressed on it in between must not be forgotten when the page says so. So
   * where the sink names the instrument, a change that finds another one
   * forgets what the old one held before it is made. What the latch and the
   * app held is owed to the new instrument until `handOver`, as before.
   */
  private change(action: () => void): void {
    const now = this.sink.instrument?.() ?? null
    const swapped = this.playing !== null && now !== null && now !== this.playing
    if (this.sink.instrument) this.playing = now
    if (swapped) this.forget()
    action()
  }

  /** Forgets what the instrument that left was holding, and notes what the next is owed. */
  private forget(): void {
    this.presses.clear()
    this.holders.clear()
    this.sustained.clear()
    this.owed = { latched: new Set(this.latchedGains.keys()), started: new Set(this.started.keys()) }
  }

  private hold(note: number, gain: number | null, share = 1, again = false): void {
    const next = (this.holders.get(note) ?? 0) + 1
    this.holders.set(note, next)
    if (next !== 1) return
    const pitch = this.tuned.get(note) ?? (again ? this.kept(note) : undefined) ?? this.pitchOf(note)
    if (note < TUNED_NOTE_BASE) {
      const { tuning, root } = this.tuning()
      this.sounded.set(note, { pitch, tuning, root })
    }
    this.sink.noteOn(note, midiToFrequency(pitch), gain, share)
  }

  /** The pitch a key last started at, while the piece's tuning and root are still the ones it was tuned in. */
  private kept(note: number): number | undefined {
    const last = this.sounded.get(note)
    const { tuning, root } = this.tuning()
    return last && last.tuning === tuning && last.root === root ? last.pitch : undefined
  }

  /** Where a key sounds in the tuning; a note named past every key is a pitch already. */
  private pitchOf(note: number): number {
    return note >= TUNED_NOTE_BASE ? note : tuneKey(note, this.tuning())
  }

  private drop(note: number): void {
    const current = this.holders.get(note) ?? 0
    if (current === 0) return
    if (current === 1) {
      this.holders.delete(note)
      this.sink.noteOff(note)
      return
    }
    this.holders.set(note, current - 1)
  }

  private notify(): void {
    for (const listener of this.listeners) listener()
  }
}
