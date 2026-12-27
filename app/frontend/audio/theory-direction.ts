// Pure theory direction schema, Astra direction_*.json parser, modal math,
// 7-role stem inference, and ScoreDocument.meta serialization.
// No React, no AudioContext.

import type { JsonObject, JsonValue } from '@kieranklaassen/live-mix'

import type { ChordSetup } from './chords'
import { NOTE_NAMES, SCALES, type ScaleId, type ScaleLock } from './play-tools'

export const THEORY_ROLES = [
  'bed',
  'keys',
  'pluck',
  'lead',
  'bass',
  'perc',
  'atmosphere',
] as const

export type TheoryRole = (typeof THEORY_ROLES)[number]

export type TheoryDensity = 'sparse' | 'normal' | 'thick'
export type TheoryMood = 'darker' | 'warmer' | 'unease' | 'tenderness'
export type TheoryMotion = 'swell' | 'fade' | 'hold' | 'drift'

export interface RoleLibraryHint {
  readonly label: string
  readonly libraries: readonly string[]
  readonly strokeBehaviour: string
  readonly defaultRegister: string
}

export const ROLE_LIBRARY_HINTS: Record<TheoryRole, RoleLibraryHint> = {
  bed: {
    label: 'Bed',
    libraries: ['Spitfire Chamber Strings', 'Ólafur Arnalds Evolutions', 'LCO Textures'],
    strokeBehaviour: 'Sustained, common-tone retention, inner chromatic movement',
    defaultRegister: 'C3-G4',
  },
  keys: {
    label: 'Keys',
    libraries: ['Noire Felt', 'Piano Colors'],
    strokeBehaviour: 'Sparse, incomplete chords, negative space',
    defaultRegister: 'C3-G5',
  },
  pluck: {
    label: 'Pluck',
    libraries: ['Heavyocity Scoring Guitars 2', 'Evolution Flatpick 6', 'Hearth & Hollow'],
    strokeBehaviour: 'Broken intervals, offset attacks, dry',
    defaultRegister: 'G3-C6',
  },
  lead: {
    label: 'Lead',
    libraries: ['Spitfire Symphonic Woodwinds', 'Solo Violin'],
    strokeBehaviour: 'Long cantilena, delayed resolution',
    defaultRegister: 'G4-B5',
  },
  bass: {
    label: 'Bass',
    libraries: ['Low Chamber Strings', 'Low Symphonic Strings'],
    strokeBehaviour: 'Single pedal, silence between arrivals',
    defaultRegister: 'C1-B2',
  },
  perc: {
    label: 'Perc',
    libraries: ['True Strike', 'Spitfire HZ02'],
    strokeBehaviour: 'Muted, irregular, no backbeat',
    defaultRegister: 'Low-Mid-High sparse',
  },
  atmosphere: {
    label: 'Atmosphere',
    libraries: ['eDNA Earth', 'Stratus', 'Arkhis', 'Straylight'],
    strokeBehaviour: 'Faint, extends acoustic resonance only',
    defaultRegister: 'Wide ambient halo',
  },
}

export interface SampleAnchorQuarter {
  quarter: number
  start_sec: number
  end_sec: number
  rms_db: number
  top_pitch_classes: string[]
  bass_pc?: string
  bass_share?: number
}

export interface SampleAnchorMode {
  mode: string
  root_pc: number
  mode_name: string
  score: number
}

export interface SampleAnchor {
  sample?: string
  duration_sec?: number
  estimated_bpm?: number
  quarters?: SampleAnchorQuarter[]
  overall_top_pitch_classes?: string[]
  rms_span_db?: number
  top_modes?: SampleAnchorMode[]
  bass_pedal_pc?: string
  bass_pedal_stability?: number
  harmonic_flux?: number
  estimated_harmonic_rhythm_sec?: number
  onset_density_per_sec?: number
  texture_hint?: string
}

export interface DynamicArc {
  shape: string
  fade_in?: boolean
  fade_out?: boolean
  quarter_vel_scale?: number[]
}

export interface MusicTheoryBlock {
  modal_system?: {
    primary_mode?: string
    secondary_modes?: string[]
    characteristic_degrees?: string[]
  }
  harmonic_syntax?: {
    strategy?: string
    roman_grammar?: string[]
    cadence_style?: string
    chromatic_mediants?: boolean
  }
  chord_color_palette?: string[]
  voicing_and_voice_leading?: {
    spacing?: string
    common_tone_retention?: boolean
    bass_behavior?: string
    avoid_parallel_fifths?: boolean
  }
  rhythmic_and_metric_grammar?: {
    meter?: string
    subdivision?: string
    ostinato_cells?: string
    harmonic_rhythm_bars?: number
  }
  counterpoint_and_register_plan?: Partial<Record<TheoryRole, string>>
}

export interface AlbumDirection {
  album: string
  typical_modes: string[]
  characteristic_progressions: string[][]
  harmonic_rhythm_bars: number
  typical_dynamic_arc?: DynamicArc
  articulation_feel?: string
  recommended_elements?: string[]
  role_guidance: Partial<Record<TheoryRole, string>>
  avoid: string[]
  producer_direction?: string
  music_theory?: MusicTheoryBlock
}

export interface AstraDirectionDocument extends AlbumDirection {
  presetId?: string
  model?: string
  sample_anchors?: SampleAnchor[]
}

export interface RoleSettings {
  gainDeltaDb?: number
  chance?: number
}

export interface TheoryHistoryEntry {
  id: string
  title: string
  summary: string
  kind: 'direction' | 'intent' | 'mutation' | 'gravity' | 'role'
}

export interface TheoryState {
  direction: AstraDirectionDocument
  mode: ScaleLock
  previousMode: ScaleLock | null
  pedalPc: number
  softConstraint: boolean
  density: TheoryDensity
  mood: TheoryMood
  motion: TheoryMotion
  isolatedRole: TheoryRole | null
  roleOverrides: Record<string, TheoryRole>
  roleSettings: Partial<Record<TheoryRole, RoleSettings>>
  mutationCursor: number
  rejectedMutationIds: string[]
  history: TheoryHistoryEntry[]
  lastIntentSummary: string | null
}

export interface AvoidCheckResult {
  rule: string
  status: 'ok' | 'warn'
  detail?: string
}

export interface AvoidSnapshot {
  activeRoles: readonly TheoryRole[]
  density: TheoryDensity
  percChance?: number
  chordFeel?: number
  bassGainDeltaDb?: number
  hasDominantToTonic?: boolean
}

const PITCH_NAME_TO_PC: Record<string, number> = {
  C: 0,
  'B#': 0,
  'C#': 1,
  DB: 1,
  D: 2,
  'D#': 3,
  EB: 3,
  E: 4,
  FB: 4,
  F: 5,
  'E#': 5,
  'F#': 6,
  GB: 6,
  G: 7,
  'G#': 8,
  AB: 8,
  A: 9,
  'A#': 10,
  BB: 10,
  B: 11,
  CB: 11,
}

const SUPPORTED_MODES: Readonly<Record<string, ScaleId>> = {
  major: 'major',
  ionian: 'major',
  minor: 'minor',
  'natural minor': 'minor',
  aeolian: 'minor',
  dorian: 'dorian',
  lydian: 'lydian',
  mixolydian: 'mixolydian',
  phrygian: 'phrygian',
}

const MODE_DISPLAY: Partial<Record<ScaleId, string>> = {
  major: 'major',
  minor: 'minor',
  dorian: 'dorian',
  lydian: 'lydian',
  mixolydian: 'mixolydian',
  phrygian: 'phrygian',
}

export function normalizePitchToken(token: string): string {
  return token
    .trim()
    .replace(/♭/g, 'b')
    .replace(/♯/g, '#')
    .toUpperCase()
}

export function parsePitchClass(token: string): number | null {
  const norm = normalizePitchToken(token)
  const match = /^([A-G][#B]?)/.exec(norm)
  if (!match) return null
  const pc = PITCH_NAME_TO_PC[match[1]!]
  return pc === undefined ? null : pc
}

export function pitchClassName(pc: number): string {
  const wrapped = ((Math.round(pc) % 12) + 12) % 12
  return NOTE_NAMES[wrapped] ?? 'C'
}

const ASCII_PITCH_NAMES = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B'] as const

export function transposePitchName(name: string, semitones: number): string {
  const pc = parsePitchClass(name)
  if (pc === null) return name
  const wrapped = (((pc + Math.round(semitones)) % 12) + 12) % 12
  return ASCII_PITCH_NAMES[wrapped] ?? 'C'
}

export function transposeChordSymbol(symbol: string, semitones: number): string {
  if (Math.round(semitones) % 12 === 0) return symbol
  const transposePart = (part: string) =>
    part.replace(/^([A-Ga-g][#b♯♭]?)/, (match) => transposePitchName(match, semitones))
  const [rootPart, bassPart] = symbol.split('/')
  if (bassPart !== undefined) {
    return `${transposePart(rootPart ?? '')}/${transposePart(bassPart)}`
  }
  return transposePart(symbol)
}

export function transposeDirectionToRoot(
  direction: AstraDirectionDocument,
  targetRoot: number,
): AstraDirectionDocument {
  const primary =
    parseModeLabel(direction.music_theory?.modal_system?.primary_mode ?? '') ??
    parseModeLabel(direction.typical_modes[0] ?? '')
  if (!primary) return direction
  const delta = (((Math.round(targetRoot) - primary.root) % 12) + 12) % 12
  if (delta === 0) return direction

  const shiftModeLabel = (label: string) => {
    const parsed = parseModeLabel(label)
    if (!parsed) return label
    const shiftedRoot = (parsed.root + delta) % 12
    const suffix = MODE_DISPLAY[parsed.scale] ?? parsed.scale
    return `${ASCII_PITCH_NAMES[shiftedRoot]} ${suffix}`
  }

  const nextMusicTheory = direction.music_theory
    ? {
        ...direction.music_theory,
        modal_system: direction.music_theory.modal_system
          ? {
              ...direction.music_theory.modal_system,
              primary_mode: direction.music_theory.modal_system.primary_mode
                ? shiftModeLabel(direction.music_theory.modal_system.primary_mode)
                : undefined,
              secondary_modes: direction.music_theory.modal_system.secondary_modes?.map(shiftModeLabel),
            }
          : undefined,
      }
    : undefined

  return {
    ...direction,
    typical_modes: direction.typical_modes.map(shiftModeLabel),
    characteristic_progressions: direction.characteristic_progressions.map((prog) =>
      prog.map((symbol) => transposeChordSymbol(symbol, delta)),
    ),
    music_theory: nextMusicTheory,
    sample_anchors: direction.sample_anchors?.map((anchor) => ({
      ...anchor,
      bass_pedal_pc: anchor.bass_pedal_pc
        ? transposePitchName(anchor.bass_pedal_pc, delta)
        : undefined,
    })),
  }
}

export function parseModeLabel(label: string): { root: number; scale: ScaleId; label: string } | null {
  const clean = label.trim().replace(/♭/g, 'b').replace(/♯/g, '#')
  const match = /^([A-Ga-g][#b]?)\s+(.+)$/.exec(clean)
  if (!match) return null
  const root = parsePitchClass(match[1]!)
  if (root === null) return null
  const rawMode = match[2]!.trim().toLowerCase()
  const scale = SUPPORTED_MODES[rawMode]
  if (!scale) return null
  return { root, scale, label: `${pitchClassName(root)} ${MODE_DISPLAY[scale] ?? scale}` }
}

export function formatModeLabel(lock: ScaleLock): string {
  const scaleLabel = SCALES.find((entry) => entry.id === lock.scale)?.label ?? lock.scale
  return `${pitchClassName(lock.root)} ${scaleLabel.toLowerCase()}`
}

export function modePitchClasses(lock: ScaleLock): number[] {
  const steps = SCALES.find((entry) => entry.id === lock.scale)?.steps ?? SCALES[0].steps
  return steps.map((step) => (lock.root + step) % 12)
}

export function commonTones(a: ScaleLock, b: ScaleLock): number[] {
  const setA = new Set(modePitchClasses(a))
  return modePitchClasses(b).filter((pc) => setA.has(pc))
}

function asStringArray(value: unknown): string[] {
  if (!Array.isArray(value)) return []
  return value.filter((item): item is string => typeof item === 'string')
}

function asStringMatrix(value: unknown): string[][] {
  if (!Array.isArray(value)) return []
  return value
    .filter((row): row is unknown[] => Array.isArray(row))
    .map((row) => row.filter((cell): cell is string => typeof cell === 'string'))
    .filter((row) => row.length > 0)
}

export function parseAstraDirection(raw: unknown, presetId?: string): AstraDirectionDocument {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
    throw new Error('Astra direction JSON must be an object.')
  }
  const obj = raw as Record<string, unknown>
  const wrapped = obj.album_direction
  const source =
    typeof wrapped === 'object' && wrapped !== null && !Array.isArray(wrapped)
      ? (wrapped as Record<string, unknown>)
      : obj

  const album =
    typeof source.album === 'string' && source.album.trim()
      ? source.album.trim()
      : typeof obj.album === 'string' && obj.album.trim()
        ? obj.album.trim()
        : ''
  if (!album) {
    throw new Error('Astra direction JSON is missing "album".')
  }
  const typicalModes = asStringArray(source.typical_modes)
  if (typicalModes.length === 0) {
    throw new Error('Astra direction JSON is missing non-empty "typical_modes".')
  }

  const rawRoles =
    typeof source.role_guidance === 'object' && source.role_guidance !== null && !Array.isArray(source.role_guidance)
      ? (source.role_guidance as Record<string, unknown>)
      : {}
  const roleGuidance: Partial<Record<TheoryRole, string>> = {}
  for (const role of THEORY_ROLES) {
    if (typeof rawRoles[role] === 'string' && rawRoles[role].trim()) {
      roleGuidance[role] = rawRoles[role].trim()
    }
  }

  const musicTheory =
    typeof source.music_theory === 'object' && source.music_theory !== null && !Array.isArray(source.music_theory)
      ? (structuredClone(source.music_theory) as MusicTheoryBlock)
      : undefined

  const dynamicArc =
    typeof source.typical_dynamic_arc === 'object' &&
    source.typical_dynamic_arc !== null &&
    !Array.isArray(source.typical_dynamic_arc)
      ? (structuredClone(source.typical_dynamic_arc) as DynamicArc)
      : undefined

  const sampleAnchors = Array.isArray(obj.sample_anchors)
    ? (structuredClone(obj.sample_anchors) as SampleAnchor[])
    : undefined

  return {
    album,
    typical_modes: typicalModes,
    characteristic_progressions: asStringMatrix(source.characteristic_progressions),
    harmonic_rhythm_bars:
      typeof source.harmonic_rhythm_bars === 'number' && Number.isFinite(source.harmonic_rhythm_bars) && source.harmonic_rhythm_bars > 0
        ? source.harmonic_rhythm_bars
        : 2,
    typical_dynamic_arc: dynamicArc,
    articulation_feel: typeof source.articulation_feel === 'string' ? source.articulation_feel : undefined,
    recommended_elements: asStringArray(source.recommended_elements),
    role_guidance: roleGuidance,
    avoid: asStringArray(source.avoid),
    producer_direction: typeof source.producer_direction === 'string' ? source.producer_direction : undefined,
    music_theory: musicTheory,
    presetId,
    model: typeof obj.model === 'string' ? obj.model : undefined,
    sample_anchors: sampleAnchors,
  }
}

export function roleGuidanceFor(direction: AlbumDirection, role: TheoryRole): string {
  const direct = direction.role_guidance[role]
  if (direct) return direct
  if (role === 'atmosphere') {
    const hasAtmo = (direction.recommended_elements ?? []).some((el) => /pad|drone|atmos|texture/i.test(el))
    if (hasAtmo) {
      return 'Keep pads, drones, and resonant beds low beneath the acoustic core to extend harmonic sustain without cluttering the foreground.'
    }
    return 'Use faint ambient resonance solely to bridge chord changes and extend acoustic decay.'
  }
  return ROLE_LIBRARY_HINTS[role].strokeBehaviour
}

export function extractPedalCandidates(direction: AstraDirectionDocument): number[] {
  const seen = new Set<number>()
  const out: number[] = []
  const add = (pc: number | null) => {
    if (pc === null) return
    const wrapped = ((pc % 12) + 12) % 12
    if (!seen.has(wrapped)) {
      seen.add(wrapped)
      out.push(wrapped)
    }
  }

  for (const anchor of direction.sample_anchors ?? []) {
    if (anchor.bass_pedal_pc) add(parsePitchClass(anchor.bass_pedal_pc))
  }
  for (const prog of direction.characteristic_progressions) {
    for (const chord of prog) {
      const slash = chord.split('/')[1]
      if (slash) add(parsePitchClass(slash))
    }
  }
  const primary = parseModeLabel(direction.typical_modes[0] ?? '')
  if (primary) {
    const pcs = modePitchClasses(primary)
    add(primary.root)
    add(pcs[4] ?? (primary.root + 7) % 12)
    add(pcs[2] ?? (primary.root + 3) % 12)
  }
  if (out.length === 0) add(3)
  return out
}

function chordColourFromSymbol(symbol: string): number {
  const lower = symbol.toLowerCase()
  if (lower.includes('add9') || lower.includes('sus2')) return 1
  if (lower.includes('maj7') || lower.includes('m7') || lower.includes('7')) return 2
  if (lower.includes('sus4') || lower.includes('dim')) return 3
  return 0
}

export function progressionToChordSetup(
  progression: readonly string[],
  lock: ScaleLock,
  harmonicRhythmBars = 2,
): Partial<ChordSetup> {
  const scalePcs = modePitchClasses(lock)
  const four = progression.slice(0, 4)
  while (four.length < 4 && progression.length > 0) {
    four.push(progression[four.length % progression.length]!)
  }
  const degrees = four.map((symbol) => {
    const base = symbol.split('/')[0] ?? symbol
    const pc = parsePitchClass(base)
    if (pc === null) return 0
    const exact = scalePcs.indexOf(pc)
    if (exact >= 0) return exact
    let bestIdx = 0
    let bestDist = 12
    for (let i = 0; i < scalePcs.length; i += 1) {
      const diff = Math.abs(scalePcs[i]! - pc)
      const dist = Math.min(diff, 12 - diff)
      if (dist < bestDist) {
        bestDist = dist
        bestIdx = i
      }
    }
    return bestIdx
  })
  const colours = four.map(chordColourFromSymbol)
  const length = harmonicRhythmBars <= 1.25 ? 0 : harmonicRhythmBars <= 2.5 ? 1 : harmonicRhythmBars <= 5 ? 2 : 3
  return { degrees, colours, length }
}

const ROLE_PATTERNS: readonly { role: TheoryRole; pattern: RegExp }[] = [
  { role: 'atmosphere', pattern: /(_atmo_|_atmos_|atmosphere|straylight|edna|stratus|arkhis|drone|shimmer|cloud|ambient|halo|swell|air)/i },
  { role: 'perc', pattern: /(_perc_|perc|drum|mallet|marimba|vibra|xylo|timpani|cymbal|brush|snare|kick|tom|hz02|true[\s_-]?strike|frame|bodhran|tabla|bongo|woodblock)/i },
  { role: 'bass', pattern: /(_bass_|bass|contrabass|sub|cello[\s_-]?low|low[\s_-]?string|pedal)/i },
  { role: 'pluck', pattern: /(_pluck_|pluck|guitar|banjo|dulcimer|mandolin|mandola|oud|saz|harp|folk|ostinato|pizz|spiccato|hearth|flatpick|zither|uke|autoharp)/i },
  { role: 'keys', pattern: /(_keys_|keys|piano|noire|felt|rhodes|wurlitzer|celesta|organ|keyboard|prepared)/i },
  { role: 'lead', pattern: /(_lead_|lead|flute|oboe|clarinet|woodwind|wind|english[\s_-]?horn|recorder|violin|solo|cantilena|melody|voice|vocal|alto)/i },
  { role: 'bed', pattern: /(_bed_|bed|string|chamber|arnalds|evolution|texture|pad|ensemble|legato|divisi|chord|warm|glass)/i },
]

export function inferSoundRole(name: string, kind?: string): TheoryRole {
  const haystack = `${name} ${kind ?? ''}`.trim()
  for (const { role, pattern } of ROLE_PATTERNS) {
    if (pattern.test(haystack)) return role
  }
  if (kind === 'beat' || kind === 'percussion' || kind === 'drum') return 'perc'
  if (kind === 'bass') return 'bass'
  if (kind === 'lead' || kind === 'melody') return 'lead'
  if (kind === 'keys' || kind === 'piano') return 'keys'
  if (kind === 'pluck' || kind === 'arp') return 'pluck'
  if (kind === 'texture' || kind === 'atmosphere' || kind === 'drone') return 'atmosphere'
  return 'bed'
}

export function createInitialTheoryState(
  direction: AstraDirectionDocument,
  currentKey?: ScaleLock,
): TheoryState {
  const parsedPrimary =
    parseModeLabel(direction.music_theory?.modal_system?.primary_mode ?? '') ??
    parseModeLabel(direction.typical_modes[0] ?? '')
  const mode: ScaleLock = parsedPrimary
    ? { root: parsedPrimary.root, scale: parsedPrimary.scale }
    : currentKey ?? { root: 3, scale: 'minor' }
  const pedals = extractPedalCandidates(direction)
  return {
    direction,
    mode,
    previousMode: null,
    pedalPc: pedals[0] ?? mode.root,
    softConstraint: true,
    density: 'normal',
    mood: 'tenderness',
    motion: direction.typical_dynamic_arc?.shape === 'swell' ? 'swell' : 'hold',
    isolatedRole: null,
    roleOverrides: {},
    roleSettings: {},
    mutationCursor: 0,
    rejectedMutationIds: [],
    history: [
      {
        id: `dir-${Date.now().toString(36)}`,
        title: direction.album,
        summary: `Loaded ${direction.typical_modes.slice(0, 3).join(', ')}`,
        kind: 'direction',
      },
    ],
    lastIntentSummary: `Loaded ${direction.album}`,
  }
}

export function evaluateAvoidRules(
  direction: AlbumDirection,
  snapshot: AvoidSnapshot,
): AvoidCheckResult[] {
  return direction.avoid.map((rule) => {
    const lower = rule.toLowerCase()
    if (/backbeat|drum-kit|drum kit/.test(lower)) {
      const hasPerc = snapshot.activeRoles.includes('perc')
      const highChance = (snapshot.percChance ?? 0.65) > 0.85
      if (hasPerc && snapshot.density === 'thick' && highChance) {
        return { rule, status: 'warn', detail: 'Percussion is active at thick density with high repeat chance.' }
      }
      return { rule, status: 'ok' }
    }
    if (/brass|heroic/.test(lower)) {
      return { rule, status: 'ok', detail: 'Zero-brass role palette enforced.' }
    }
    if (/low-register|low register|accumulated bass/.test(lower)) {
      const denseLow =
        snapshot.activeRoles.includes('bass') &&
        snapshot.activeRoles.includes('bed') &&
        snapshot.activeRoles.includes('keys') &&
        snapshot.density === 'thick' &&
        (snapshot.bassGainDeltaDb ?? 0) > 2
      if (denseLow) {
        return { rule, status: 'warn', detail: 'Thick bass + bed + keys stack with boosted bass gain.' }
      }
      return { rule, status: 'ok' }
    }
    if (/dominant-to-tonic|functional cadence/.test(lower) && snapshot.hasDominantToTonic) {
      return { rule, status: 'warn', detail: 'Active chord progression includes a V→I cadence.' }
    }
    if (/trailer|impact|riser/.test(lower)) {
      const heavyAll = snapshot.density === 'thick' && snapshot.activeRoles.length >= 7
      if (heavyAll) {
        return { rule, status: 'warn', detail: 'All 7 roles active at thick density; consider thinning.' }
      }
      return { rule, status: 'ok' }
    }
    return { rule, status: 'ok' }
  })
}

export function theoryStateToJson(state: TheoryState | null): JsonValue {
  if (!state) return null
  const roleOverrides: JsonObject = {}
  for (const [k, v] of Object.entries(state.roleOverrides)) roleOverrides[k] = v
  const roleSettings: JsonObject = {}
  for (const [role, setting] of Object.entries(state.roleSettings)) {
    if (!setting) continue
    const entry: JsonObject = {}
    if (typeof setting.gainDeltaDb === 'number') entry.gainDeltaDb = setting.gainDeltaDb
    if (typeof setting.chance === 'number') entry.chance = setting.chance
    roleSettings[role] = entry
  }
  return {
    direction: JSON.parse(JSON.stringify(state.direction)) as JsonObject,
    mode: { root: state.mode.root, scale: state.mode.scale },
    previousMode: state.previousMode
      ? { root: state.previousMode.root, scale: state.previousMode.scale }
      : null,
    pedalPc: state.pedalPc,
    softConstraint: state.softConstraint,
    density: state.density,
    mood: state.mood,
    motion: state.motion,
    isolatedRole: state.isolatedRole,
    roleOverrides,
    roleSettings,
    mutationCursor: state.mutationCursor,
    rejectedMutationIds: [...state.rejectedMutationIds],
    history: state.history.slice(-24).map((h) => ({
      id: h.id,
      title: h.title,
      summary: h.summary,
      kind: h.kind,
    })),
    lastIntentSummary: state.lastIntentSummary,
  }
}

const VALID_DENSITIES = new Set<TheoryDensity>(['sparse', 'normal', 'thick'])
const VALID_MOODS = new Set<TheoryMood>(['darker', 'warmer', 'unease', 'tenderness'])
const VALID_MOTIONS = new Set<TheoryMotion>(['swell', 'fade', 'hold', 'drift'])
const VALID_ROLES = new Set<TheoryRole>(THEORY_ROLES)

function readScaleLock(value: unknown): ScaleLock | null {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return null
  const { root, scale } = value as { root?: unknown; scale?: unknown }
  if (typeof root !== 'number' || !Number.isInteger(root) || root < 0 || root > 11) return null
  if (typeof scale !== 'string' || !SCALES.some((entry) => entry.id === scale)) return null
  return { root, scale: scale as ScaleId }
}

export function theoryStateFromJson(value: unknown): TheoryState | null {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return null
  const obj = value as Record<string, unknown>
  if (!obj.direction) return null
  let direction: AstraDirectionDocument
  try {
    direction = parseAstraDirection(
      obj.direction,
      typeof (obj.direction as { presetId?: unknown }).presetId === 'string'
        ? (obj.direction as { presetId: string }).presetId
        : undefined,
    )
  } catch {
    return null
  }
  const mode =
    readScaleLock(obj.mode) ??
    (() => {
      const parsed = parseModeLabel(direction.typical_modes[0] ?? '')
      return parsed ? { root: parsed.root, scale: parsed.scale } : { root: 3, scale: 'minor' as ScaleId }
    })()
  const previousMode = readScaleLock(obj.previousMode)
  const pedalPc =
    typeof obj.pedalPc === 'number' && Number.isInteger(obj.pedalPc)
      ? ((obj.pedalPc % 12) + 12) % 12
      : mode.root
  const softConstraint = typeof obj.softConstraint === 'boolean' ? obj.softConstraint : true
  const density = VALID_DENSITIES.has(obj.density as TheoryDensity)
    ? (obj.density as TheoryDensity)
    : 'normal'
  const mood = VALID_MOODS.has(obj.mood as TheoryMood)
    ? (obj.mood as TheoryMood)
    : 'tenderness'
  const motion = VALID_MOTIONS.has(obj.motion as TheoryMotion)
    ? (obj.motion as TheoryMotion)
    : 'swell'
  const isolatedRole = VALID_ROLES.has(obj.isolatedRole as TheoryRole)
    ? (obj.isolatedRole as TheoryRole)
    : null

  const roleOverrides: Record<string, TheoryRole> = {}
  if (typeof obj.roleOverrides === 'object' && obj.roleOverrides !== null && !Array.isArray(obj.roleOverrides)) {
    for (const [key, role] of Object.entries(obj.roleOverrides as Record<string, unknown>)) {
      if (VALID_ROLES.has(role as TheoryRole)) roleOverrides[key] = role as TheoryRole
    }
  }

  const roleSettings: Partial<Record<TheoryRole, RoleSettings>> = {}
  if (typeof obj.roleSettings === 'object' && obj.roleSettings !== null && !Array.isArray(obj.roleSettings)) {
    for (const [role, entry] of Object.entries(obj.roleSettings as Record<string, unknown>)) {
      if (!VALID_ROLES.has(role as TheoryRole) || typeof entry !== 'object' || entry === null) continue
      const rec = entry as { gainDeltaDb?: unknown; chance?: unknown }
      const setting: RoleSettings = {}
      if (typeof rec.gainDeltaDb === 'number' && Number.isFinite(rec.gainDeltaDb)) {
        setting.gainDeltaDb = Math.max(-12, Math.min(12, rec.gainDeltaDb))
      }
      if (typeof rec.chance === 'number' && Number.isFinite(rec.chance)) {
        setting.chance = Math.max(0, Math.min(1, rec.chance))
      }
      roleSettings[role as TheoryRole] = setting
    }
  }

  const mutationCursor =
    typeof obj.mutationCursor === 'number' && Number.isInteger(obj.mutationCursor) && obj.mutationCursor >= 0
      ? obj.mutationCursor
      : 0
  const rejectedMutationIds = Array.isArray(obj.rejectedMutationIds)
    ? obj.rejectedMutationIds.filter((item): item is string => typeof item === 'string').slice(-64)
    : []
  const history = Array.isArray(obj.history)
    ? obj.history
        .filter((h): h is TheoryHistoryEntry => {
          if (typeof h !== 'object' || h === null) return false
          const rec = h as Record<string, unknown>
          return (
            typeof rec.id === 'string' &&
            typeof rec.title === 'string' &&
            typeof rec.summary === 'string' &&
            typeof rec.kind === 'string'
          )
        })
        .slice(-24)
    : []

  return {
    direction,
    mode,
    previousMode,
    pedalPc,
    softConstraint,
    density,
    mood,
    motion,
    isolatedRole,
    roleOverrides,
    roleSettings,
    mutationCursor,
    rejectedMutationIds,
    history,
    lastIntentSummary: typeof obj.lastIntentSummary === 'string' ? obj.lastIntentSummary : null,
  }
}
