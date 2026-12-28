// Deterministic Intent Command Layer & seed-reproducible Mutation Engine
// grounded in an active Astra direction_*.json state.
// Pure TypeScript: no React, no AudioContext.

import type { ChordSetup } from './chords'
import { driftRandom } from './passes'
import type { ScaleLock } from './play-tools'
import {
  THEORY_ROLES,
  commonTones,
  evaluateAvoidRules,
  extractPedalCandidates,
  formatModeLabel,
  parseModeLabel,
  pitchClassName,
  progressionToChordSetup,
  type TheoryDensity,
  type TheoryMood,
  type TheoryMotion,
  type TheoryRole,
  type TheoryState,
} from './theory-direction'

export type RoleAction = 'in' | 'out' | 'boost' | 'soften'

export interface TheoryIntent {
  density?: TheoryDensity
  mood?: TheoryMood
  motion?: TheoryMotion
  isolateRole?: TheoryRole | null
  roleDelta?: Partial<Record<TheoryRole, RoleAction>>
  phrase?: string
}

export interface TheoryParameterBundle {
  roleActive: Partial<Record<TheoryRole, boolean>>
  roleGainDeltaDb: Partial<Record<TheoryRole, number>>
  roleChance: Partial<Record<TheoryRole, number>>
  dials: { energy?: number; space?: number; tone?: number }
  key?: ScaleLock
  pedalPc?: number
  chordPatch?: Partial<ChordSetup>
  isolatedRole?: TheoryRole | null
  density?: TheoryDensity
  mood?: TheoryMood
  motion?: TheoryMotion
  summary: string
  changes: string[]
}

export type MutationKind =
  | 'mode_shift'
  | 'pedal_shift'
  | 'progression_shift'
  | 'ostinato_drift'
  | 'density_swell'
  | 'density_thin'

export interface TheoryMutationProposal {
  id: string
  kind: MutationKind
  title: string
  rationale: string
  commonTones: string[]
  avoidClear: boolean
  bundle: TheoryParameterBundle
}

const ROLE_ALIASES: readonly { role: TheoryRole; pattern: RegExp }[] = [
  { role: 'atmosphere', pattern: /\b(atmosphere|atmo|pads?|drones?|straylight|arkhis|stratus|edna)\b/i },
  { role: 'perc', pattern: /\b(perc|percussion|drums?|mallets?|marimba|vibraphone|hz02)\b/i },
  { role: 'pluck', pattern: /\b(pluck|guitar|banjo|dulcimer|folk|ostinato|mandolin|hearth)\b/i },
  { role: 'keys', pattern: /\b(keys|piano|noire|felt)\b/i },
  { role: 'lead', pattern: /\b(lead|melody|woodwinds?|flute|oboe|clarinet|violin|solo)\b/i },
  { role: 'bass', pattern: /\b(bass|low\s+strings?|sub|contrabass|pedal\s+bass)\b/i },
  { role: 'bed', pattern: /\b(bed|strings?|chamber|evolutions|textures?)\b/i },
]

function detectRoles(phrase: string): TheoryRole[] {
  return ROLE_ALIASES.filter(({ pattern }) => pattern.test(phrase)).map(({ role }) => role)
}

export function parseIntentPhrase(phrase: string): TheoryIntent {
  const text = phrase.trim()
  const lower = text.toLowerCase()
  const intent: TheoryIntent = { phrase: text }
  const mentioned = detectRoles(lower)

  if (/\b(less sparse|not so sparse|busier|fuller|denser|thicker|thick|build|add layers?)\b/.test(lower)) {
    intent.density = 'thick'
  } else if (/\b(sparser|sparse|thinner|thin|strip|minimal|quieter|breathe|open up|emptier)\b/.test(lower)) {
    intent.density = 'sparse'
  } else if (/\b(normal|balanced|reset density|medium|even)\b/.test(lower)) {
    intent.density = 'normal'
  }

  if (/\b(darker|dark|gloom|shadow|somber|elegiac|heavy|minor)\b/.test(lower)) {
    intent.mood = 'darker'
  } else if (/\b(warmer|warm|brighter|bright|glow|light|open|major|lydian)\b/.test(lower)) {
    intent.mood = 'warmer'
  } else if (/\b(unease|tense|tension|unsettling|anxious|edge|threat|phrygian|friction)\b/.test(lower)) {
    intent.mood = 'unease'
  } else if (/\b(tender|tenderness|gentle|fragile|intimate|soft|sweet|delicate)\b/.test(lower)) {
    intent.mood = 'tenderness'
  }

  if (/\b(swell|bloom|rise|crescendo|lift)\b/.test(lower)) {
    intent.motion = 'swell'
  } else if (/\b(fade|recede|retreat|outro|decay|vanish)\b/.test(lower)) {
    intent.motion = 'fade'
  } else if (/\b(hold|freeze|stay|still|lock pedal)\b/.test(lower)) {
    intent.motion = 'hold'
  } else if (/\b(drift|evolve|wander|mutate|shift|move)\b/.test(lower)) {
    intent.motion = 'drift'
  }

  if (/\b(unisolate|unsolo|all roles|restore roles|release isolate)\b/.test(lower)) {
    intent.isolateRole = null
  } else if (/\b(isolate|solo|focus on|only hear|hear only)\b/.test(lower) && mentioned.length > 0) {
    intent.isolateRole = mentioned[0]
  } else if (mentioned.length > 0) {
    const roleDelta: Partial<Record<TheoryRole, RoleAction>> = {}
    if (/\b(pull|mute|drop|remove|cut|silence|hide|kill|out)\b/.test(lower)) {
      for (const role of mentioned) roleDelta[role] = 'out'
    } else if (/\b(bring in|enable|unmute|add|show|in|restore)\b/.test(lower)) {
      for (const role of mentioned) roleDelta[role] = 'in'
    } else if (/\b(thicken|boost|push|louder|up|forward|heavier)\b/.test(lower)) {
      for (const role of mentioned) roleDelta[role] = 'boost'
    } else if (/\b(soften|tuck|duck|lower|gentle|quiet|back)\b/.test(lower)) {
      for (const role of mentioned) roleDelta[role] = 'soften'
    }
    if (Object.keys(roleDelta).length > 0) intent.roleDelta = roleDelta
  }

  return intent
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value))
}

function modeWithMood(state: TheoryState, mood: TheoryMood): ScaleLock | undefined {
  const candidates = state.direction.typical_modes
    .map((label) => parseModeLabel(label))
    .filter((entry): entry is NonNullable<typeof entry> => entry !== null)
  if (candidates.length === 0) return undefined

  const wanted =
    mood === 'darker'
      ? ['minor', 'phrygian', 'dorian']
      : mood === 'unease'
        ? ['phrygian', 'minor', 'dorian']
        : mood === 'warmer'
          ? ['lydian', 'major', 'mixolydian']
          : ['dorian', 'major', 'minor']

  let best: { lock: ScaleLock; score: number } | null = null
  for (const cand of candidates) {
    const prefIndex = wanted.indexOf(cand.scale)
    const prefScore = prefIndex === -1 ? 0 : (wanted.length - prefIndex) * 3
    const shared = commonTones(state.mode, cand).length
    const isSame = cand.root === state.mode.root && cand.scale === state.mode.scale
    const score = prefScore + shared * 0.5 - (isSame ? 2 : 0)
    if (!best || score > best.score) best = { lock: { root: cand.root, scale: cand.scale }, score }
  }
  return best?.lock
}

export function resolveIntentBundle(
  intent: TheoryIntent,
  state: TheoryState,
  _roleSounds?: Partial<Record<TheoryRole, readonly number[]>>,
): TheoryParameterBundle {
  const roleActive: Partial<Record<TheoryRole, boolean>> = {}
  const roleGainDeltaDb: Partial<Record<TheoryRole, number>> = {}
  const roleChance: Partial<Record<TheoryRole, number>> = {}
  const dials: { energy?: number; space?: number; tone?: number } = {}
  const changes: string[] = []
  let key: ScaleLock | undefined
  let pedalPc: number | undefined
  let chordPatch: Partial<ChordSetup> | undefined
  let isolatedRole: TheoryRole | null | undefined

  if (intent.density === 'sparse') {
    Object.assign(roleActive, {
      bed: true,
      keys: true,
      bass: true,
      atmosphere: true,
      pluck: false,
      lead: false,
      perc: false,
    })
    Object.assign(roleChance, { bed: 0.78, keys: 0.45, pluck: 0.25, lead: 0.25, perc: 0.15 })
    dials.energy = 0.45
    dials.space = 0.68
    changes.push('sparse density (bed, keys, bass, atmosphere breathing)')
  } else if (intent.density === 'normal') {
    Object.assign(roleActive, {
      bed: true,
      keys: true,
      pluck: true,
      lead: true,
      bass: true,
      perc: false,
      atmosphere: true,
    })
    Object.assign(roleChance, { bed: 0.9, keys: 0.65, pluck: 0.55, lead: 0.55, perc: 0.35 })
    dials.energy = 0.76
    dials.space = 0.55
    changes.push('normal density (core layers open, perc held back)')
  } else if (intent.density === 'thick') {
    Object.assign(roleActive, {
      bed: true,
      keys: true,
      pluck: true,
      lead: true,
      bass: true,
      perc: true,
      atmosphere: true,
    })
    Object.assign(roleGainDeltaDb, { bed: 2, atmosphere: 1.5, pluck: 1 })
    Object.assign(roleChance, { bed: 1, keys: 0.85, pluck: 0.8, lead: 0.75, perc: 0.55 })
    dials.energy = 1
    dials.space = 0.62
    changes.push('thick density (all 7 roles breathing, perc stays understated)')
  }

  if (intent.mood === 'darker') {
    dials.tone = 0.32
    dials.space = clamp((dials.space ?? 0.55) + 0.1, 0, 1)
    Object.assign(roleGainDeltaDb, { bass: (roleGainDeltaDb.bass ?? 0) + 1.5, lead: (roleGainDeltaDb.lead ?? 0) - 1 })
    const nextMode = modeWithMood(state, 'darker')
    if (nextMode) {
      key = nextMode
      changes.push(`darker mood → ${formatModeLabel(nextMode)}`)
    } else {
      changes.push('darker tone (closed filter, deeper space)')
    }
  } else if (intent.mood === 'warmer') {
    dials.tone = 0.6
    dials.space = clamp((dials.space ?? 0.55) + 0.05, 0, 1)
    Object.assign(roleGainDeltaDb, { bed: (roleGainDeltaDb.bed ?? 0) + 1, keys: (roleGainDeltaDb.keys ?? 0) + 1 })
    const nextMode = modeWithMood(state, 'warmer')
    if (nextMode) {
      key = nextMode
      changes.push(`warmer mood → ${formatModeLabel(nextMode)}`)
    } else {
      changes.push('warmer tone & bed glow')
    }
  } else if (intent.mood === 'unease') {
    dials.tone = 0.42
    Object.assign(roleChance, { pluck: 0.72, perc: 0.5 })
    roleActive.pluck = true
    const nextMode = modeWithMood(state, 'unease')
    if (nextMode) {
      key = nextMode
      changes.push(`unease → ${formatModeLabel(nextMode)}`)
    } else {
      changes.push('heightened inner friction')
    }
    chordPatch = { drift: true }
  } else if (intent.mood === 'tenderness') {
    dials.tone = 0.48
    dials.space = 0.64
    Object.assign(roleGainDeltaDb, { perc: -3, keys: 1, lead: 0.5 })
    roleActive.perc = false
    changes.push('tenderness (intimate keys/strings, perc silenced)')
  }

  if (intent.motion === 'swell') {
    dials.energy = clamp((dials.energy ?? 0.8) + 0.18, 0, 1)
    dials.space = clamp((dials.space ?? 0.55) + 0.12, 0, 1)
    chordPatch = { ...(chordPatch ?? {}), length: 2 }
    changes.push('swell motion')
  } else if (intent.motion === 'fade') {
    dials.energy = clamp((dials.energy ?? 0.6) - 0.3, 0.15, 1)
    dials.space = clamp((dials.space ?? 0.55) + 0.22, 0, 1)
    roleActive.perc = false
    roleActive.pluck = false
    changes.push('fade motion (receding into room)')
  } else if (intent.motion === 'hold') {
    chordPatch = { ...(chordPatch ?? {}), drift: false, length: 3 }
    changes.push(`hold pedal ${pitchClassName(state.pedalPc)}`)
  } else if (intent.motion === 'drift') {
    chordPatch = { ...(chordPatch ?? {}), drift: true }
    const pedals = extractPedalCandidates(state.direction)
    if (pedals.length > 1) {
      const idx = pedals.indexOf(state.pedalPc)
      pedalPc = pedals[(idx + 1) % pedals.length]
      changes.push(`drift pedal → ${pitchClassName(pedalPc!)}`)
    } else {
      changes.push('chord drift enabled')
    }
  }

  if (intent.roleDelta) {
    for (const [roleKey, action] of Object.entries(intent.roleDelta)) {
      const role = roleKey as TheoryRole
      if (action === 'in') {
        roleActive[role] = true
        changes.push(`bring in ${role}`)
      } else if (action === 'out') {
        roleActive[role] = false
        changes.push(`pull ${role}`)
      } else if (action === 'boost') {
        roleActive[role] = true
        roleGainDeltaDb[role] = clamp((roleGainDeltaDb[role] ?? 0) + 3, -9, 9)
        roleChance[role] = clamp((roleChance[role] ?? 0.75) + 0.2, 0, 1)
        changes.push(`thicken ${role} (+3 dB)`)
      } else if (action === 'soften') {
        roleGainDeltaDb[role] = clamp((roleGainDeltaDb[role] ?? 0) - 3, -9, 9)
        roleChance[role] = clamp((roleChance[role] ?? 0.6) - 0.25, 0.1, 1)
        changes.push(`soften ${role} (-3 dB)`)
      }
    }
  }

  if (intent.isolateRole !== undefined) {
    isolatedRole = intent.isolateRole
    if (intent.isolateRole === null) {
      for (const role of THEORY_ROLES) {
        if (roleActive[role] === undefined) roleActive[role] = true
      }
      changes.push('released role isolation')
    } else {
      for (const role of THEORY_ROLES) roleActive[role] = role === intent.isolateRole
      changes.push(`isolated ${intent.isolateRole}`)
    }
  }

  const summary =
    changes.length > 0
      ? changes.join(' · ')
      : intent.phrase
        ? `No rule matched "${intent.phrase}"`
        : 'No change'

  return {
    roleActive,
    roleGainDeltaDb,
    roleChance,
    dials,
    key,
    pedalPc,
    chordPatch,
    isolatedRole,
    density: intent.density,
    mood: intent.mood,
    motion: intent.motion,
    summary,
    changes,
  }
}

export function proposeLegalMutations(
  state: TheoryState,
  seed: number,
  cursor: number,
): TheoryMutationProposal[] {
  const proposals: TheoryMutationProposal[] = []
  const rejected = new Set(state.rejectedMutationIds)
  const dir = state.direction
  const modePcs = dir.typical_modes
    .map((label) => parseModeLabel(label))
    .filter((m): m is NonNullable<typeof m> => m !== null)

  // 1. Mode shift ranked by common tones retained (gravity, not a cage).
  const modeCandidates = modePcs
    .filter((cand) => !(cand.root === state.mode.root && cand.scale === state.mode.scale))
    .map((cand) => ({
      cand,
      shared: commonTones(state.mode, cand),
    }))
    .sort((a, b) => b.shared.length - a.shared.length)

  if (modeCandidates.length > 0) {
    const pick = modeCandidates[cursor % modeCandidates.length]!
    const id = `mode:${pick.cand.root}:${pick.cand.scale}`
    const sharedNames = pick.shared.map(pitchClassName)
    const avoid = evaluateAvoidRules(dir, {
      activeRoles: THEORY_ROLES.filter((r) => r !== 'perc'),
      density: state.density,
    })
    proposals.push({
      id,
      kind: 'mode_shift',
      title: `Shift to ${pick.cand.label}`,
      rationale: `Retains ${sharedNames.length} common tones (${sharedNames.join(', ')}) from ${formatModeLabel(state.mode)}.`,
      commonTones: sharedNames,
      avoidClear: avoid.every((a) => a.status === 'ok'),
      bundle: {
        roleActive: {},
        roleGainDeltaDb: {},
        roleChance: {},
        dials: { tone: pick.cand.scale === 'lydian' || pick.cand.scale === 'major' ? 0.58 : 0.42 },
        key: { root: pick.cand.root, scale: pick.cand.scale },
        summary: `Mode → ${pick.cand.label} (${sharedNames.length} shared tones)`,
        changes: [`mode → ${pick.cand.label}`],
      },
    })
  }

  // 2. Pedal shift across anchor/slash bass candidates.
  const pedals = extractPedalCandidates(dir).filter((pc) => pc !== state.pedalPc)
  if (pedals.length > 0) {
    const nextPedal = pedals[cursor % pedals.length]!
    const id = `pedal:${nextPedal}`
    const sharedNames = commonTones(state.mode, state.mode).map(pitchClassName)
    proposals.push({
      id,
      kind: 'pedal_shift',
      title: `Shift pedal to ${pitchClassName(nextPedal)}`,
      rationale: `Re-weights low-register gravity under retained upper voices in ${formatModeLabel(state.mode)}.`,
      commonTones: sharedNames.slice(0, 5),
      avoidClear: true,
      bundle: {
        roleActive: { bass: true },
        roleGainDeltaDb: { bass: 1 },
        roleChance: {},
        dials: {},
        pedalPc: nextPedal,
        summary: `Pedal → ${pitchClassName(nextPedal)}`,
        changes: [`pedal → ${pitchClassName(nextPedal)}`],
      },
    })
  }

  // 3. Characteristic progression from Astra JSON.
  if (dir.characteristic_progressions.length > 0) {
    const progIdx = cursor % dir.characteristic_progressions.length
    const prog = dir.characteristic_progressions[progIdx]!
    const id = `prog:${progIdx}`
    const chordPatch = progressionToChordSetup(prog, state.mode, dir.harmonic_rhythm_bars)
    proposals.push({
      id,
      kind: 'progression_shift',
      title: `Progression: ${prog.join(' → ')}`,
      rationale: `Astra album progression (${dir.harmonic_rhythm_bars} bar harmonic rhythm).`,
      commonTones: commonTones(state.mode, state.mode).slice(0, 4).map(pitchClassName),
      avoidClear: true,
      bundle: {
        roleActive: { keys: true, bed: true },
        roleGainDeltaDb: {},
        roleChance: {},
        dials: {},
        chordPatch,
        summary: `Chords → ${prog.join(' → ')}`,
        changes: [`chords → ${prog.join(' → ')}`],
      },
    })
  }

  // 4. Ostinato drift (first-class driftable pluck/bed cell).
  const pluckChance = 0.45 + driftRandom(seed, cursor + 41)() * 0.35
  const roundedChance = Math.round(pluckChance * 100) / 100
  proposals.push({
    id: `ostinato:${cursor % 4}`,
    kind: 'ostinato_drift',
    title: 'Drift ostinato & chord cell',
    rationale: `Seeded chance (${Math.round(roundedChance * 100)}%) on pluck with chord drift enabled.`,
    commonTones: commonTones(state.mode, state.mode).slice(0, 3).map(pitchClassName),
    avoidClear: true,
    bundle: {
      roleActive: { pluck: true, bed: true },
      roleGainDeltaDb: { pluck: 0.5 },
      roleChance: { pluck: roundedChance, keys: 0.55 },
      dials: { space: 0.6 },
      chordPatch: { drift: true },
      motion: 'drift',
      summary: `Ostinato drift (${Math.round(roundedChance * 100)}% pluck)`,
      changes: [`pluck chance → ${Math.round(roundedChance * 100)}%`, 'chord drift on'],
    },
  })

  // 5. Density swell or thin along dynamic arc.
  if (state.density !== 'thick') {
    const bundle = resolveIntentBundle({ density: 'thick', motion: 'swell' }, state)
    proposals.push({
      id: `density:thick:${cursor % 3}`,
      kind: 'density_swell',
      title: 'Swell texture (thicker)',
      rationale: `Follows ${dir.album} dynamic arc (${dir.typical_dynamic_arc?.shape ?? 'swell'}) without backbeat.`,
      commonTones: commonTones(state.mode, state.mode).slice(0, 4).map(pitchClassName),
      avoidClear: true,
      bundle,
    })
  }
  if (state.density !== 'sparse') {
    const bundle = resolveIntentBundle({ density: 'sparse', motion: 'fade' }, state)
    proposals.push({
      id: `density:sparse:${cursor % 3}`,
      kind: 'density_thin',
      title: 'Thin texture (sparser)',
      rationale: 'Pulls pluck, lead, and perc to expose modal pedal and negative space.',
      commonTones: commonTones(state.mode, state.mode).slice(0, 4).map(pitchClassName),
      avoidClear: true,
      bundle,
    })
  }

  const fresh = proposals.filter((p) => !rejected.has(p.id))
  return fresh.length > 0 ? fresh : proposals
}
