// Generative chords for the selected instrument: the chord generator of
// kkfonie's Lilt, as this app sets it up. The three files under ./lilt are
// Lilt's own TypeScript, copied unchanged (lilt/README.md says from where);
// this module maps the app's few choices onto Lilt's parameter record, and
// adds what the app's chord control needs on top: one chord swapped for
// another by hand, the ring the seven chords of a key are picked from, a
// chord the loop stays on, and chords that move on by themselves. Pure: no
// React, no AudioContext. ChordPlayer (chord-player.ts) does the playing.

import type { JsonObject, JsonValue } from '@kieranklaassen/live-mix'

import type { ChordParameters } from './chord-engine'
import { modes } from './lilt/modes'
import {
  chordLabel,
  colorOptions,
  defaults,
  generateDegrees,
  noteName,
  partColors,
  scales,
  voiceChords,
} from './lilt/music'
import { driftRandom } from './passes'
import { NOTE_NAMES, type ScaleId, type ScaleLock } from './play-tools'
import { BEAT_SEC, DEFAULT_BAR_BEATS } from './tempo'

/** The loop is four chords, as in Lilt. */
export const CHORD_SLOTS = [0, 1, 2, 3] as const

/** One beat of the chords is one beat of the field, at its tempo: a live value (`tempo.ts`). */
export { BEAT_SEC as CHORD_BEAT_SEC } from './tempo'
/** The chords count their bars in fours, as Lilt does, whatever signature the piece is in. */
export const CHORD_BEATS_PER_BAR = DEFAULT_BAR_BEATS

/** Lilt's feel that composes from one moving note and the tonic triad; it has its own colours. */
const PART_FEEL = 2

/**
 * What the app calls a feel where Lilt's own name would not do: nothing here is named after a maker or an
 * artist. Only the words change: the id is Lilt's, and it is what a saved piece and a tool carry.
 */
const FEEL_WORDS: Readonly<Record<number, { label: string; description: string }>> = {
  [PART_FEEL]: {
    label: 'Steps',
    description: 'Still and bare: one voice moves by step through the scale, over the home note and a note of the home chord',
  },
}

export const CHORD_FEELS = modes.map(({ id, label, description }) => ({ id, ...(FEEL_WORDS[id] ?? { label, description }) }))

export const CHORD_RHYTHMS = [
  // Not "Held": Hold is the button that keeps the loop on one chord.
  { value: 0, label: 'Sustain' },
  { value: 1, label: 'Halves' },
  { value: 2, label: 'Quarters' },
  { value: 3, label: 'Eighths' },
  { value: 4, label: 'Offbeats' },
] as const

/**
 * How long a chord lasts. `value` is Lilt's bars choice: 1, 2, 4 or 8 bars of
 * four beats. `seconds` is that at the field's tempo now.
 */
export const CHORD_LENGTHS = [0, 1, 2, 3].map((value) => ({
  value,
  bars: 1 << value,
  get seconds(): number {
    return (1 << value) * CHORD_BEATS_PER_BAR * BEAT_SEC
  },
}))

export const CHORD_OCTAVES = [2, 3, 4, 5] as const

/** The colours a feel offers; `value` is Lilt's colour id. */
export function chordColours(feel: number): readonly { value: number; label: string }[] {
  return feel === PART_FEEL ? partColors : colorOptions
}

/** What the Chords panel edits. Everything else a feel brings with it. */
export interface ChordSetup {
  /** A Lilt feel id. */
  feel: number
  /** One of `chordColours(feel)` for each of the four chords. */
  colours: readonly number[]
  /** One of `CHORD_RHYTHMS`; choosing a feel sets it to the feel's own. */
  rhythm: number
  /** One of `CHORD_LENGTHS`. */
  length: number
  octave: number
  /** The four chords, as scale degrees 0 to 6. */
  degrees: readonly number[]
  /**
   * Drift is on: each time the four have played through, one of chords 2 to
   * 4 moves on (`chordDrift`). `degrees` stay the chords the drift starts
   * from. Absent is off.
   */
  drift?: boolean
}

/**
 * Open, held triads, eight seconds each: four chords fill the timeline's
 * sixteen-bar loop once. I, iii, vi, IV in the major key the scale bar starts in.
 */
export const DEFAULT_CHORDS: ChordSetup = {
  feel: 1,
  colours: [0, 0, 0, 0],
  rhythm: 0,
  length: 2,
  octave: 3,
  degrees: [0, 2, 5, 3],
}

function feelOf(id: number) {
  return modes.find((mode) => mode.id === id) ?? modes[1]
}

/** Another feel: its rhythm comes with it, and each colour moves to one the feel has. */
export function withFeel(setup: ChordSetup, feel: number): ChordSetup {
  const offered = chordColours(feel)
  return {
    ...setup,
    feel,
    rhythm: feelOf(feel).parameters.rhythm,
    colours: setup.colours.map((colour) =>
      offered.some(({ value }) => value === colour) ? colour : offered[0].value,
    ),
  }
}

/** Another chord in one place of the loop; the other three stay. */
export function withChord(setup: ChordSetup, slot: number, degree: number): ChordSetup {
  if (setup.degrees[slot] === degree) return setup
  return { ...setup, degrees: setup.degrees.map((kept, i) => (i === slot ? degree : kept)) }
}

/** Another colour on one chord, or with `slot` null on all four. */
export function withColour(setup: ChordSetup, slot: number | null, colour: number): ChordSetup {
  return {
    ...setup,
    colours: setup.colours.map((kept, i) => (slot === null || i === slot ? colour : kept)),
  }
}

// Lilt ships natural minor, major and Dorian as rows 0 to 2. Its generator
// and voicing read any seven-note row, so the scale lock's other modes are
// appended (Lilt's own rule for such tables: append, never reorder).
function scaleRow(steps: number[]): number {
  const found = scales.findIndex(
    (row) => row.length === steps.length && row.every((step, i) => step === steps[i]),
  )
  return found >= 0 ? found : scales.push(steps) - 1
}

/** The seven-note modes a key can be in: what the chords, and the sounds made for the key, are built from. */
export type KeyMode = 'minor' | 'major' | 'dorian' | 'lydian' | 'mixolydian' | 'phrygian'

interface ChordScale {
  row: number
  name: string
  mode: KeyMode
}

const MINOR: ChordScale = { row: 0, name: 'minor', mode: 'minor' }
const MAJOR: ChordScale = { row: 1, name: 'major', mode: 'major' }
const DORIAN: ChordScale = { row: 2, name: 'Dorian', mode: 'dorian' }
const LYDIAN: ChordScale = { row: scaleRow([0, 2, 4, 6, 7, 9, 11]), name: 'Lydian', mode: 'lydian' }
const MIXOLYDIAN: ChordScale = {
  row: scaleRow([0, 2, 4, 5, 7, 9, 10]),
  name: 'Mixolydian',
  mode: 'mixolydian',
}
const PHRYGIAN: ChordScale = {
  row: scaleRow([0, 1, 3, 5, 7, 8, 10]),
  name: 'Phrygian',
  mode: 'phrygian',
}

/**
 * The seven-note scale chords are built from for each scale of the lock. The
 * five-note scales take the mode they are cut from, so locked keys always
 * fit the chords; whole tone has no such mode and takes the nearest, Lydian.
 */
const CHORD_SCALES: Record<ScaleId, ChordScale> = {
  major: MAJOR,
  minor: MINOR,
  dorian: DORIAN,
  lydian: LYDIAN,
  mixolydian: MIXOLYDIAN,
  phrygian: PHRYGIAN,
  'major-pentatonic': MAJOR,
  'minor-pentatonic': MINOR,
  hirajoshi: MINOR,
  'in-sen': PHRYGIAN,
  'whole-tone': LYDIAN,
}

/** The seven-note mode the chords are in: the lock's own, or the one a five-note scale is cut from. */
export function keyMode(lock: ScaleLock): KeyMode {
  return CHORD_SCALES[lock.scale].mode
}

/** The key the chords are in, as the panel names it: "D minor". */
export function chordKeyName(lock: ScaleLock): string {
  return `${NOTE_NAMES[lock.root]} ${CHORD_SCALES[lock.scale].name}`
}

/**
 * Lilt's full parameter record for a setup in the scale bar's key. With
 * `hold` (0 to 3) the loop stays on that chord: all four places play it, so
 * nothing changes as the bars go by.
 */
export function chordParameters(
  setup: ChordSetup,
  lock: ScaleLock,
  hold: number | null = null,
): ChordParameters {
  const feel = feelOf(setup.feel)
  const places = CHORD_SLOTS.map((slot) => hold ?? slot)
  const [degree1, degree2, degree3, degree4] = places.map((slot) => setup.degrees[slot])
  const [chordColor1, chordColor2, chordColor3, chordColor4] = places.map(
    (slot) => setup.colours[slot],
  )
  return {
    ...defaults,
    ...feel.parameters,
    enabled: 1,
    root: lock.root,
    scale: CHORD_SCALES[lock.scale].row,
    style: feel.id,
    color: chordColor1,
    chordColor1,
    chordColor2,
    chordColor3,
    chordColor4,
    octave: setup.octave,
    rhythm: setup.rhythm,
    bars: setup.length,
    degree1,
    degree2,
    degree3,
    degree4,
  }
}

/**
 * The level of a chord note, as a share of what a key press gets on the
 * instrument that is playing: all of it at full velocity, so a feel's
 * quieter chords sit under what the keys play.
 */
export function chordShare(velocity: number): number {
  return velocity / 127
}

/** Four new chords, or with `replace` (0 to 3) a new one in that place only. */
export function generateChords(
  setup: ChordSetup,
  lock: ScaleLock,
  replace: number | null = null,
  random: () => number = Math.random,
): number[] {
  return generateDegrees(chordParameters(setup, lock), replace, random)
}

export interface ChordName {
  /** "Am", "Fmaj7"; for the Steps feel its two notes, "E · D". */
  label: string
  /** The label with its bass when inverted, and the notes that sound. */
  detail: string
}

/**
 * The four chords by name. With `hold` (0 to 3) the loop stays on one chord,
 * and each place has the notes it sounds with while the loop stays on it: a
 * chord that is held sits for itself, not led to and from its neighbours.
 */
export function chordNames(
  setup: ChordSetup,
  lock: ScaleLock,
  hold: number | null = null,
): ChordName[] {
  const p = chordParameters(setup, lock)
  const looped = voiceChords(p)
  return CHORD_SLOTS.map((step) => {
    const notes = hold === null ? looped[step] : voiceChords(chordParameters(setup, lock, step))[step]
    const degree = setup.degrees[step]
    const voiced = chordLabel(p, degree, step, notes[0])
    return {
      label: chordLabel(p, degree, step),
      detail: `${voiced}: ${notes.map(noteName).join(' ')}`,
    }
  })
}

// --- Swapping by hand ------------------------------------------------------------------

/**
 * The seven chords of a key in the order the control lays them out: a ring
 * of thirds with the home chord in the middle, so each chord sits between
 * the two that share two of its three notes. A step sideways is the gentlest
 * change there is; the far ends share nothing with the middle. The Steps feel
 * moves by step, so its ring is the scale.
 */
export function chordRing(feel: number): readonly number[] {
  return feel === PART_FEEL ? [0, 1, 2, 3, 4, 5, 6] : [3, 5, 0, 2, 4, 6, 1]
}

/** The chord in a place moves one step round the ring: `direction` -1 or 1. */
export function nudgeChord(setup: ChordSetup, slot: number, direction: number): ChordSetup {
  const ring = chordRing(setup.feel)
  const at = ring.indexOf(setup.degrees[slot])
  const next = (((at < 0 ? 0 : at + direction) % ring.length) + ring.length) % ring.length
  return withChord(setup, slot, ring[next])
}

/** One chord of the key, as the ring offers it for a place in the loop. */
export interface ChordChoice {
  degree: number
  /** "Am", "F"; in the Steps feel the note that moves, "E". */
  label: string
  /** Where it stands in the key: "vi", "IV", "vii°"; in the Steps feel the scale step, "3". */
  numeral: string
  /** The notes it has in this place, lowest first: "A C E". */
  notes: string
  /**
   * How many of its notes the chord it follows already has; the more, the
   * smoother the change. Null in the Steps feel, where every chord rests on
   * the home triad.
   */
  shared: number | null
  /** It is the chord in this place now. */
  current: boolean
  /** One of the other three places plays it. */
  used: boolean
}

const NUMERALS = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII']

function numeralOf(row: readonly number[], degree: number): string {
  const above = (offset: number) =>
    row[(degree + offset) % 7] + (degree + offset >= 7 ? 12 : 0) - row[degree]
  const numeral = above(2) === 3 ? NUMERALS[degree].toLowerCase() : NUMERALS[degree]
  return above(4) === 6 ? `${numeral}°` : numeral
}

function pitchClass(note: number): number {
  return ((note % 12) + 12) % 12
}

/**
 * The seven chords a place could hold, in ring order, each with the colour
 * that place has. `after` is the place whose chord it will be heard after:
 * the one before it in the loop, or itself while the loop stays on it.
 */
export function chordPalette(
  setup: ChordSetup,
  lock: ScaleLock,
  slot: number,
  after: number = (slot + 3) % 4,
): ChordChoice[] {
  const p = chordParameters(setup, lock)
  const row = scales[p.scale]
  const part = setup.feel === PART_FEEL
  const colour = setup.colours[slot]
  // Lilt's own notes for a chord, as written: no voice leading, no spread.
  const written = (degrees: readonly number[], colours: readonly number[]) =>
    voiceChords({
      ...p,
      voiceLeading: 0,
      width: 0,
      ...Object.fromEntries(degrees.map((degree, i) => [`degree${i + 1}`, degree])),
      ...Object.fromEntries(colours.map((value, i) => [`chordColor${i + 1}`, value])),
    })
  const before = new Set(written(setup.degrees, setup.colours)[after].map(pitchClass))
  const all = [0, 1, 2, 3, 4, 5, 6]
  const chords = [
    ...written(all.slice(0, 4), [colour, colour, colour, colour]),
    ...written([4, 5, 6, 6], [colour, colour, colour, colour]).slice(0, 3),
  ]
  return chordRing(setup.feel).map((degree) => {
    const classes = [...new Set(chords[degree].map(pitchClass))]
    return {
      degree,
      label: part
        ? NOTE_NAMES[(lock.root + row[degree]) % 12]
        : chordLabel({ ...p, chordColor1: 0 }, degree, 0),
      numeral: part ? String(degree + 1) : numeralOf(row, degree),
      notes: chords[degree].map((note) => NOTE_NAMES[pitchClass(note)]).join(' '),
      shared: part ? null : classes.filter((note) => before.has(note)).length,
      current: setup.degrees[slot] === degree,
      used: setup.degrees.some((other, i) => i !== slot && other === degree),
    }
  })
}

/**
 * Drift: each time the loop comes round, one chord moves on. The second,
 * third and fourth take turns and the first stays as home, so the loop
 * keeps its shape while it never quite repeats. The new chord is Lilt's
 * choice for that place, with its neighbours in mind.
 */
export function driftChords(
  setup: ChordSetup,
  lock: ScaleLock,
  pass: number,
  random: () => number = Math.random,
): ChordSetup {
  const slot = 1 + (((pass % 3) + 3) % 3)
  return { ...setup, degrees: generateChords(setup, lock, slot, random) }
}

/** The chords after so many rounds of drift; round 0 is the setup itself. */
export type ChordDrift = (round: number) => ChordSetup

/**
 * The whole drift of a setup, as a function of the round: how many times the
 * four chords have played through. Each round's choice is drawn from the
 * piece's seed and the round alone, so one seed always gives one sequence:
 * it can be played again, gone back into and exported. A choice is made with
 * the chords the rounds before left in mind, so a round is worked out from
 * the first on, once, and kept.
 */
export function chordDrift(setup: ChordSetup, lock: ScaleLock, seed: number): ChordDrift {
  const rounds: ChordSetup[] = [setup]
  return (round) => {
    const wanted = Number.isFinite(round) ? Math.max(0, Math.floor(round)) : 0
    while (rounds.length <= wanted) {
      const next = rounds.length
      rounds.push(driftChords(rounds[next - 1], lock, next, driftRandom(seed, next)))
    }
    return rounds[wanted]
  }
}

// --- Saved with the arrangement -----------------------------------------------------------

/** The setup as the arrangement document keeps it. */
export function chordsToJson(setup: ChordSetup): JsonObject {
  const json: JsonObject = {
    feel: setup.feel,
    colours: [...setup.colours],
    rhythm: setup.rhythm,
    length: setup.length,
    octave: setup.octave,
    degrees: [...setup.degrees],
  }
  if (setup.drift) json.drift = true
  return json
}

/** A setup as one line of text: the same line for two setups the document would keep as the same one. */
export function chordsKey(setup: ChordSetup): string {
  return JSON.stringify(chordsToJson(setup))
}

/** Two setups the document would keep as the same one. */
export function sameChords(a: ChordSetup, b: ChordSetup): boolean {
  return a === b || chordsKey(a) === chordsKey(b)
}

function oneOf(value: JsonValue | undefined, allowed: readonly number[], fallback: number): number {
  return typeof value === 'number' && allowed.includes(value) ? value : fallback
}

function fourOf(
  value: JsonValue | undefined,
  allowed: readonly number[],
  fallback: readonly number[],
): number[] {
  const list = Array.isArray(value) ? value : []
  return CHORD_SLOTS.map((slot) => oneOf(list[slot], allowed, fallback[slot]))
}

/** A setup read back from the document; whatever is missing or out of range takes the default. */
export function chordsFromJson(value: JsonValue | undefined): ChordSetup {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return DEFAULT_CHORDS
  const feel = oneOf(
    value.feel,
    modes.map(({ id }) => id),
    DEFAULT_CHORDS.feel,
  )
  const colours = chordColours(feel).map((colour) => colour.value)
  return {
    feel,
    colours: fourOf(value.colours, colours, [colours[0], colours[0], colours[0], colours[0]]),
    rhythm: oneOf(
      value.rhythm,
      CHORD_RHYTHMS.map((rhythm) => rhythm.value),
      feelOf(feel).parameters.rhythm,
    ),
    length: oneOf(
      value.length,
      CHORD_LENGTHS.map((length) => length.value),
      DEFAULT_CHORDS.length,
    ),
    octave: oneOf(value.octave, CHORD_OCTAVES, DEFAULT_CHORDS.octave),
    degrees: fourOf(value.degrees, [0, 1, 2, 3, 4, 5, 6], DEFAULT_CHORDS.degrees),
    ...(value.drift === true ? { drift: true } : {}),
  }
}
