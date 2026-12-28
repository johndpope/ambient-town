// Shared AgentHost implementation for the 6 Theory-First Generative DAW tools,
// used identically by the live page (pages/live/index.tsx) and createTestHost.

import type { ChordSetup } from '@/audio/chords'
import { SCALES, type ScaleId, type ScaleLock } from '@/audio/play-tools'
import {
  THEORY_ROLES,
  commonTones,
  createInitialTheoryState,
  evaluateAvoidRules,
  formatModeLabel,
  inferSoundRole,
  parseAstraDirection,
  parseModeLabel,
  parsePitchClass,
  pitchClassName,
  type TheoryRole,
  type TheoryState,
} from '@/audio/theory-direction'
import {
  parseIntentPhrase,
  proposeLegalMutations,
  resolveIntentBundle,
  type MutationKind,
  type TheoryIntent,
  type TheoryParameterBundle,
} from '@/audio/theory-engine'
import { LOOP_LENGTH_SEC } from '@/audio/tempo'
import { THEORY_PRESETS, findTheoryPreset } from '@/audio/theory-presets'
import type { Arrangement } from '@/pages/live/arrangement'
import { ENERGY_DIAL, SPACE_DIAL, TONE_DIAL, isIn, soundTrack, type PerformRig } from '@/pages/live/perform'
import type { Proposals } from '@/pages/live/proposals'
import type { SoundEntry } from './host'

export const ROLE_DEPTH_ROW: Record<TheoryRole, number> = {
  lead: 3,
  pluck: 7,
  keys: 10,
  bed: 13,
  atmosphere: 16,
  perc: 17,
  bass: 20,
}

export interface TheoryHostDeps {
  arrangement: Arrangement
  performRig: PerformRig
  getPaneOpen: () => boolean
  setPaneOpen: (open: boolean) => void
  proposals?: Proposals
  getAvailableSounds?: () => readonly SoundEntry[]
}

function ownRoleOverride(state: TheoryState, sampleId: number): TheoryRole | undefined {
  const key = String(sampleId)
  return Object.prototype.hasOwnProperty.call(state.roleOverrides, key)
    ? state.roleOverrides[key]
    : undefined
}

function buildRoleSounds(arrangement: Arrangement, state: TheoryState | null) {
  const byRole: Record<TheoryRole, { id: number; name: string }[]> = {
    bed: [],
    keys: [],
    pluck: [],
    lead: [],
    bass: [],
    perc: [],
    atmosphere: [],
  }
  for (const sound of arrangement.snapshot.sounds) {
    const role = (state && ownRoleOverride(state, sound.sampleId)) ?? inferSoundRole(sound.name)
    byRole[role].push({ id: sound.sampleId, name: sound.name })
  }
  return byRole
}

function applyTheoryBundleToDeps(
  deps: TheoryHostDeps,
  bundle: TheoryParameterBundle,
  baseState: TheoryState,
  label: string,
  kind: 'intent' | 'mutation' | 'gravity' | 'role',
) {
  const snap = deps.arrangement.snapshot
  const byRole = buildRoleSounds(deps.arrangement, baseState)
  const nextRoleSettings = { ...baseState.roleSettings }
  const strokeEdits: { sampleId: number; gainDeltaDb?: number; chance?: number }[] = []

  for (const role of THEORY_ROLES) {
    const gainDelta = bundle.roleGainDeltaDb[role]
    const chance = bundle.roleChance[role]
    if (gainDelta === undefined && chance === undefined) continue
    const prev = nextRoleSettings[role] ?? {}
    nextRoleSettings[role] = {
      gainDeltaDb: gainDelta !== undefined ? Math.max(-12, Math.min(12, gainDelta)) : prev.gainDeltaDb,
      chance: chance !== undefined ? Math.max(0, Math.min(1, chance)) : prev.chance,
    }
    for (const sound of byRole[role]) {
      strokeEdits.push({ sampleId: sound.id, gainDeltaDb: gainDelta, chance })
    }
  }

  const nextMode = bundle.key ?? baseState.mode
  const modeChanged =
    nextMode.root !== baseState.mode.root || nextMode.scale !== baseState.mode.scale
  const nextChords: ChordSetup | undefined = bundle.chordPatch
    ? { ...snap.chords, ...bundle.chordPatch }
    : undefined

  const nextState: TheoryState = {
    ...baseState,
    mode: nextMode,
    previousMode: modeChanged ? baseState.mode : baseState.previousMode,
    pedalPc: bundle.pedalPc ?? baseState.pedalPc,
    density: bundle.density ?? baseState.density,
    mood: bundle.mood ?? baseState.mood,
    motion: bundle.motion ?? baseState.motion,
    isolatedRole:
      bundle.isolatedRole !== undefined ? bundle.isolatedRole : baseState.isolatedRole,
    roleSettings: nextRoleSettings,
    lastIntentSummary: bundle.summary,
    history: [
      ...baseState.history.slice(-23),
      {
        id: `${kind}-${Date.now().toString(36)}-${baseState.history.length}`,
        title: label,
        summary: bundle.summary,
        kind,
      },
    ],
  }

  deps.arrangement.applyTheoryBundle(
    nextState,
    {
      key: modeChanged ? nextMode : undefined,
      chords: nextChords,
      strokeEdits: strokeEdits.length > 0 ? strokeEdits : undefined,
    },
    label,
  )

  for (const [roleKey, active] of Object.entries(bundle.roleActive)) {
    const role = roleKey as TheoryRole
    if (active === undefined) continue
    for (const sound of byRole[role]) {
      deps.performRig.ride(soundTrack(sound.id), active ? 1 : 0, { quantize: 'none', morphBars: 0.25 })
    }
  }
  if (bundle.dials.energy !== undefined) deps.performRig.dial(ENERGY_DIAL, bundle.dials.energy, { seconds: 0.4 })
  if (bundle.dials.space !== undefined) deps.performRig.dial(SPACE_DIAL, bundle.dials.space, { seconds: 0.4 })
  if (bundle.dials.tone !== undefined) deps.performRig.dial(TONE_DIAL, bundle.dials.tone, { seconds: 0.4 })
}

function summarizeState(deps: TheoryHostDeps) {
  const snap = deps.arrangement.snapshot
  const state = snap.theory
  const paneOpen = deps.getPaneOpen()
  const presets = THEORY_PRESETS.map((p) => ({ id: p.id, label: p.label, album: p.album }))
  if (!state) {
    return {
      active: false,
      paneOpen,
      presets,
    }
  }
  const byRole = buildRoleSounds(deps.arrangement, state)
  const roles = THEORY_ROLES.map((role) => {
    const sounds = byRole[role]
    const active =
      sounds.length === 0
        ? state.isolatedRole
          ? state.isolatedRole === role
          : true
        : sounds.some((s) => isIn(deps.performRig.headingOf(soundTrack(s.id))))
    return { role, active, isolated: state.isolatedRole === role, sounds }
  })
  const activeRoles = roles.filter((r) => r.active).map((r) => r.role)
  const shared = state.previousMode
    ? commonTones(state.previousMode, state.mode)
    : commonTones(state.mode, state.mode).slice(0, 5)
  const proposals = proposeLegalMutations(state, snap.seed, state.mutationCursor)
  const avoidChecks = evaluateAvoidRules(state.direction, {
    activeRoles,
    density: state.density,
    percChance: state.roleSettings.perc?.chance,
    bassGainDeltaDb: state.roleSettings.bass?.gainDeltaDb,
  })
  return {
    active: true,
    paneOpen,
    album: state.direction.album,
    presetId: state.direction.presetId ?? null,
    mode: { root: state.mode.root, scale: state.mode.scale, label: formatModeLabel(state.mode) },
    pedal: { pc: state.pedalPc, name: pitchClassName(state.pedalPc) },
    commonTones: shared.map(pitchClassName),
    harmonicRhythmBars: state.direction.harmonic_rhythm_bars,
    softConstraint: state.softConstraint,
    density: state.density,
    mood: state.mood,
    motion: state.motion,
    isolatedRole: state.isolatedRole,
    typicalModes: state.direction.typical_modes,
    roles,
    avoidChecks,
    proposals: proposals.map((p) => ({
      id: p.id,
      kind: p.kind,
      title: p.title,
      rationale: p.rationale,
      commonTones: p.commonTones,
      avoidClear: p.avoidClear,
    })),
    lastIntentSummary: state.lastIntentSummary,
    presets,
  }
}

export function createTheoryHostHandlers(deps: TheoryHostDeps) {
  return {
    getTheoryState: () => summarizeState(deps),

    setTheoryDirection: (input: {
      preset?: string
      direction?: unknown
      clear?: boolean
      openPane?: boolean
    }) => {
      if (input.openPane !== undefined) deps.setPaneOpen(input.openPane)
      if (input.clear) {
        deps.arrangement.setTheory(null, 'Clear theory direction')
        return summarizeState(deps)
      }
      if (input.preset !== undefined) {
        const preset = findTheoryPreset(input.preset)
        if (!preset) {
          return {
            error: `Unknown preset "${input.preset}". Available: ${THEORY_PRESETS.map((p) => p.id).join(', ')}.`,
          }
        }
        const doc = parseAstraDirection(preset.raw, preset.id)
        const next = createInitialTheoryState(doc, deps.arrangement.snapshot.key)
        deps.arrangement.applyTheoryBundle(next, { key: next.mode }, `Load ${preset.label} theory`)
        return summarizeState(deps)
      }
      if (input.direction !== undefined) {
        try {
          const doc = parseAstraDirection(input.direction)
          const next = createInitialTheoryState(doc, deps.arrangement.snapshot.key)
          deps.arrangement.applyTheoryBundle(next, { key: next.mode }, `Import ${doc.album}`)
          return summarizeState(deps)
        } catch (error) {
          return { error: error instanceof Error ? error.message : 'Invalid Astra direction JSON.' }
        }
      }
      return summarizeState(deps)
    },

    setTheoryGravity: (input: {
      mode?: string
      root?: number
      scale?: ScaleId
      pedal?: string | number
      softConstraint?: boolean
    }) => {
      const current = deps.arrangement.snapshot.theory
      if (!current) {
        return { error: 'No theory direction is active. Call set_theory_direction first.' }
      }
      let nextMode: ScaleLock = current.mode
      let modeChanged = false
      if (input.mode !== undefined) {
        const parsed = parseModeLabel(input.mode)
        if (!parsed) {
          return { error: `Unrecognized mode "${input.mode}". Try e.g. "Eb minor", "Eb dorian", or "Eb phrygian".` }
        }
        nextMode = { root: parsed.root, scale: parsed.scale }
        modeChanged = true
      } else if (input.root !== undefined || input.scale !== undefined) {
        const root = input.root ?? current.mode.root
        const scale = input.scale ?? current.mode.scale
        if (!Number.isInteger(root) || root < 0 || root > 11) {
          return { error: `Invalid root pitch class ${root}; expected integer 0..11.` }
        }
        if (!SCALES.some((s) => s.id === scale)) {
          return { error: `Unknown scale "${scale}".` }
        }
        nextMode = { root, scale }
        modeChanged = true
      }

      let nextPedal = current.pedalPc
      if (input.pedal !== undefined) {
        if (typeof input.pedal === 'number') {
          if (!Number.isInteger(input.pedal) || input.pedal < 0 || input.pedal > 11) {
            return { error: `Invalid pedal pitch class ${input.pedal}; expected integer 0..11.` }
          }
          nextPedal = input.pedal
        } else {
          const pc = parsePitchClass(input.pedal)
          if (pc === null) {
            return { error: `Unrecognized pedal note "${input.pedal}".` }
          }
          nextPedal = pc
        }
      }

      const next: TheoryState = {
        ...current,
        mode: nextMode,
        previousMode:
          modeChanged && (nextMode.root !== current.mode.root || nextMode.scale !== current.mode.scale)
            ? current.mode
            : current.previousMode,
        pedalPc: nextPedal,
        softConstraint:
          input.softConstraint !== undefined ? input.softConstraint : current.softConstraint,
        lastIntentSummary: `Gravity → ${formatModeLabel(nextMode)}, pedal ${pitchClassName(nextPedal)}`,
      }
      deps.arrangement.applyTheoryBundle(
        next,
        { key: modeChanged ? nextMode : undefined },
        `Theory gravity ${formatModeLabel(nextMode)}`,
      )
      return summarizeState(deps)
    },

    assignTheoryRole: (input: { soundId: number; role: TheoryRole | null }) => {
      const current = deps.arrangement.snapshot.theory
      if (!current) {
        return { error: 'No theory direction is active. Call set_theory_direction first.' }
      }
      const sound = deps.arrangement.snapshot.sounds.find((s) => s.sampleId === input.soundId)
      if (!sound) {
        return { error: `No sound with id ${input.soundId} is in the current arrangement.` }
      }
      const nextOverrides: Record<string, TheoryRole> = { ...current.roleOverrides }
      if (input.role === null) delete nextOverrides[String(input.soundId)]
      else nextOverrides[String(input.soundId)] = input.role
      deps.arrangement.setTheory(
        {
          ...current,
          roleOverrides: nextOverrides,
          lastIntentSummary: input.role
            ? `Assigned ${sound.name} → ${input.role}`
            : `Restored auto-role for ${sound.name}`,
        },
        input.role ? `Assign role ${input.role}` : 'Clear role override',
      )
      return summarizeState(deps)
    },

    applyTheoryIntent: (input: TheoryIntent) => {
      const current = deps.arrangement.snapshot.theory
      if (!current) {
        return { error: 'No theory direction is active. Call set_theory_direction first.' }
      }
      const parsed = input.phrase ? { ...parseIntentPhrase(input.phrase), ...input } : input
      const bundle = resolveIntentBundle(parsed, current)
      applyTheoryBundleToDeps(
        deps,
        bundle,
        current,
        parsed.phrase ? `Intent: ${parsed.phrase}` : 'Apply intent',
        'intent',
      )
      return { applied: bundle.summary, changes: bundle.changes, state: summarizeState(deps) }
    },

    mutateTheory: (input: {
      action?: 'propose' | 'accept' | 'reject' | 'next'
      moveId?: string
      kind?: MutationKind
    }) => {
      const current = deps.arrangement.snapshot.theory
      if (!current) {
        return { error: 'No theory direction is active. Call set_theory_direction first.' }
      }
      const action = input.action ?? 'propose'
      const proposals = proposeLegalMutations(
        current,
        deps.arrangement.snapshot.seed,
        current.mutationCursor,
      )
      if (action === 'propose') {
        return summarizeState(deps)
      }
      if (action === 'next') {
        deps.arrangement.setTheory(
          { ...current, mutationCursor: current.mutationCursor + 1 },
          'Next mutation proposal',
        )
        return summarizeState(deps)
      }
      if (action === 'reject') {
        const target = input.moveId
          ? proposals.find((p) => p.id === input.moveId)
          : input.kind
            ? proposals.find((p) => p.kind === input.kind)
            : proposals[0]
        if (!target) return { error: `No matching mutation proposal found.` }
        const rejected = current.rejectedMutationIds.includes(target.id)
          ? current.rejectedMutationIds
          : [...current.rejectedMutationIds.slice(-63), target.id]
        deps.arrangement.setTheory(
          {
            ...current,
            rejectedMutationIds: rejected,
            mutationCursor: current.mutationCursor + 1,
          },
          'Reject mutation',
        )
        return { rejected: target.id, state: summarizeState(deps) }
      }
      // accept
      const target = input.moveId
        ? proposals.find((p) => p.id === input.moveId)
        : input.kind
          ? proposals.find((p) => p.kind === input.kind)
          : proposals[0]
      if (!target) return { error: `No matching mutation proposal found.` }
      const advanced: TheoryState = { ...current, mutationCursor: current.mutationCursor + 1 }
      applyTheoryBundleToDeps(deps, target.bundle, advanced, `Mutate: ${target.title}`, 'mutation')
      return { accepted: target.id, title: target.title, state: summarizeState(deps) }
    },

    proposeTheoryGhost: (input: { role: TheoryRole; note?: string; startSec?: number }) => {
      if (!deps.proposals) {
        return { error: 'Ghost proposals are unavailable in this host.' }
      }
      if (deps.proposals.room <= 0) {
        return { error: 'Proposal queue is full. Keep or drop existing ghosts first.' }
      }
      const state = deps.arrangement.snapshot.theory
      const albumHint = state?.direction.album?.replace(/[^a-z0-9]/gi, '').toLowerCase() ?? ''
      const available = deps.getAvailableSounds ? deps.getAvailableSounds() : []
      const loaded = deps.arrangement.snapshot.sounds

      const scoreSound = (name: string, source?: string): number => {
        if (inferSoundRole(name) !== input.role) return -1
        const lower = name.toLowerCase()
        let s = 10
        if (source === 'local') s += 20
        if (lower.includes('12_album_directed_kontra_kits')) s += 30
        if (albumHint && lower.replace(/[^a-z0-9]/g, '').includes(albumHint.slice(0, 8))) s += 15
        if (source === 'factory') s += 5
        return s
      }

      let chosen: { id: number; name: string; url: string; durationSec: number } | null = null
      let bestScore = -1
      for (const entry of available) {
        const sc = scoreSound(entry.name, entry.source)
        if (sc > bestScore) {
          bestScore = sc
          chosen = {
            id: entry.id,
            name: entry.name,
            url: entry.url,
            durationSec: entry.durationSec ?? 8,
          }
        }
      }
      if (!chosen) {
        for (const sound of loaded) {
          const sc = scoreSound(sound.name)
          if (sc > bestScore) {
            bestScore = sc
            chosen = {
              id: sound.sampleId,
              name: sound.name,
              url: sound.url,
              durationSec: 8,
            }
          }
        }
      }
      if (!chosen && available.length > 0) {
        const fallback = available[0]!
        chosen = { id: fallback.id, name: fallback.name, url: fallback.url, durationSec: fallback.durationSec ?? 8 }
      }
      if (!chosen && loaded.length > 0) {
        const fallback = loaded[0]!
        chosen = { id: fallback.sampleId, name: fallback.name, url: fallback.url, durationSec: 8 }
      }
      if (!chosen) {
        return { error: `No sound available to propose for ${input.role}.` }
      }

      const existing = [
        ...deps.arrangement.snapshot.strokes,
        ...deps.proposals.snapshot.waiting.map((p) => p.stroke),
      ]
      const row = ROLE_DEPTH_ROW[input.role]
      const defaultStart =
        input.startSec !== undefined
          ? Math.max(0, Math.min(LOOP_LENGTH_SEC - 1, input.startSec))
          : (existing.filter((s) => s.row === row).length * 8) % Math.max(8, LOOP_LENGTH_SEC - 4)
      const durationSec = Math.max(2, Math.min(chosen.durationSec || 8, LOOP_LENGTH_SEC - defaultStart))
      const id = `theory-${input.role}-${Date.now().toString(36)}-${Math.floor(Math.random() * 1000)}`
      const note =
        input.note ??
        `${input.role} ghost · ${state ? state.direction.album : 'Theory'} (${state ? formatModeLabel(state.mode) : 'modal'})`
      const stroke = {
        id,
        sampleId: chosen.id,
        name: chosen.name,
        url: chosen.url,
        startSec: defaultStart,
        durationSec,
        offsetSec: 0,
        sourceDurationSec: durationSec,
        fadeInSec: 0.4,
        fadeOutSec: 0.6,
        row,
        rows: 2,
        gainDb: 0,
        muted: false,
        reversed: false,
        chance: state?.roleSettings[input.role]?.chance ?? 1,
        automation: [],
        fixedLength: false,
      }
      deps.proposals.propose([{ stroke, note }], 'Theory')
      return {
        proposed: true,
        id,
        role: input.role,
        soundId: chosen.id,
        soundName: chosen.name,
        startSec: defaultStart,
        durationSec,
        row,
        note,
      }
    },
  }
}
