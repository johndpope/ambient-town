// Hook connecting Arrangement's ScoreDocument.meta.theory, PerformRig role
// morphs, Lilt ChordSetup, and ScaleLock to the Theory Strip and Push-Pop pane.

import { useCallback, useMemo, useState, useSyncExternalStore } from 'react'

import type { ChordSetup } from '@/audio/chords'
import type { ScaleLock } from '@/audio/play-tools'
import {
  THEORY_ROLES,
  createInitialTheoryState,
  extractPedalCandidates,
  formatModeLabel,
  inferSoundRole,
  parseAstraDirection,
  pitchClassName,
  progressionToChordSetup,
  transposeDirectionToRoot,
  type TheoryHistoryEntry,
  type TheoryRole,
  type TheoryState,
} from '@/audio/theory-direction'
import {
  parseIntentPhrase,
  proposeLegalMutations,
  resolveIntentBundle,
  type TheoryIntent,
  type TheoryMutationProposal,
  type TheoryParameterBundle,
} from '@/audio/theory-engine'
import { findTheoryPreset } from '@/audio/theory-presets'

import type { Arrangement, ArrangementSound } from './arrangement'
import { ENERGY_DIAL, SPACE_DIAL, TONE_DIAL, isIn, soundTrack, type PerformRig } from './perform'
import type { Proposals } from './proposals'
import type { TheoryMappedSound } from './theory-nav-pane'
import { createTheoryHostHandlers } from '@/agent/theory-host'
import type { SoundEntry } from '@/agent/host'

export interface TheoryDialsReadout {
  energy: number
  space: number
  tone: number
}

export interface UseTheoryOptions {
  arrangement: Arrangement
  theory: TheoryState | null
  sounds: readonly ArrangementSound[]
  chords: ChordSetup
  chordsPlaying: boolean
  onSetChordsPlaying: (playing: boolean) => void
  seed: number
  performRig: PerformRig
  proposals?: Proposals
  getAvailableSounds?: () => readonly SoundEntry[]
}

const INSTANT_RIDE = { quantize: 'none' as const, morphBars: 0.25 }
const INSTANT_DIAL = { seconds: 0.4 }

function appendHistory(
  state: TheoryState,
  entry: Omit<TheoryHistoryEntry, 'id'>,
): TheoryHistoryEntry[] {
  const next: TheoryHistoryEntry = {
    ...entry,
    id: `${entry.kind}-${Date.now().toString(36)}-${state.history.length}`,
  }
  return [...state.history.slice(-23), next]
}

export function useTheory({
  arrangement,
  theory,
  sounds,
  chords,
  chordsPlaying,
  onSetChordsPlaying,
  seed,
  performRig,
  proposals,
  getAvailableSounds,
}: UseTheoryOptions) {
  const [paneOpen, setPaneOpen] = useState(false)
  const performSnap = useSyncExternalStore(performRig.subscribe, () => performRig.snapshot)

  const dials: TheoryDialsReadout = useMemo(
    () => ({
      energy: Math.round((performSnap.dials[ENERGY_DIAL] ?? 1) * 100),
      space: Math.round((performSnap.dials[SPACE_DIAL] ?? 0.5) * 100),
      tone: Math.round((performSnap.dials[TONE_DIAL] ?? 0.5) * 100),
    }),
    [performSnap.dials],
  )

  const mappedSounds: TheoryMappedSound[] = useMemo(() => {
    const overrides = theory?.roleOverrides ?? {}
    return sounds.map((sound) => {
      const key = String(sound.sampleId)
      const override = Object.prototype.hasOwnProperty.call(overrides, key)
        ? overrides[key]
        : undefined
      const role = override ?? inferSoundRole(sound.name)
      const heading = performSnap.queuedRides[soundTrack(sound.sampleId)] ?? performSnap.rides[soundTrack(sound.sampleId)]
      return {
        sampleId: sound.sampleId,
        name: sound.name,
        role,
        isIn: heading === undefined ? true : isIn(heading),
      }
    })
  }, [sounds, theory?.roleOverrides, performSnap.rides, performSnap.queuedRides])

  const roleSoundsMap = useMemo(() => {
    const out: Record<TheoryRole, number[]> = {
      bed: [],
      keys: [],
      pluck: [],
      lead: [],
      bass: [],
      perc: [],
      atmosphere: [],
    }
    for (const s of mappedSounds) out[s.role].push(s.sampleId)
    return out
  }, [mappedSounds])

  const roleActive: Record<TheoryRole, boolean> = useMemo(() => {
    const out: Record<TheoryRole, boolean> = {
      bed: true,
      keys: true,
      pluck: true,
      lead: true,
      bass: true,
      perc: true,
      atmosphere: true,
    }
    for (const role of THEORY_ROLES) {
      const ids = roleSoundsMap[role]
      if (ids.length === 0) {
        out[role] = theory?.isolatedRole ? theory.isolatedRole === role : true
      } else {
        out[role] = ids.some((id) => {
          const track = soundTrack(id)
          const heading = performSnap.queuedRides[track] ?? performSnap.rides[track]
          return heading === undefined ? true : isIn(heading)
        })
      }
    }
    return out
  }, [roleSoundsMap, performSnap.rides, performSnap.queuedRides, theory?.isolatedRole])

  const applyBundle = useCallback(
    (bundle: TheoryParameterBundle, baseState: TheoryState, label: string, kind: TheoryHistoryEntry['kind']) => {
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
        for (const sampleId of roleSoundsMap[role]) {
          strokeEdits.push({ sampleId, gainDeltaDb: gainDelta, chance })
        }
      }

      const nextMode = bundle.key ?? baseState.mode
      const modeChanged =
        nextMode.root !== baseState.mode.root || nextMode.scale !== baseState.mode.scale
      const nextChords = bundle.chordPatch ? { ...chords, ...bundle.chordPatch } : undefined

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
        history: appendHistory(baseState, { title: label, summary: bundle.summary, kind }),
      }

      arrangement.applyTheoryBundle(
        nextState,
        {
          key: modeChanged ? nextMode : undefined,
          chords: nextChords,
          strokeEdits: strokeEdits.length > 0 ? strokeEdits : undefined,
        },
        label,
      )

      // Smoothly morph WAV stems & master dials immediately (~0.25 bar crossfade)
      for (const [roleKey, active] of Object.entries(bundle.roleActive)) {
        const role = roleKey as TheoryRole
        if (active === undefined) continue
        for (const sampleId of roleSoundsMap[role]) {
          performRig.ride(soundTrack(sampleId), active ? 1 : 0, INSTANT_RIDE)
        }
      }
      if (bundle.dials.energy !== undefined) performRig.dial(ENERGY_DIAL, bundle.dials.energy, INSTANT_DIAL)
      if (bundle.dials.space !== undefined) performRig.dial(SPACE_DIAL, bundle.dials.space, INSTANT_DIAL)
      if (bundle.dials.tone !== undefined) performRig.dial(TONE_DIAL, bundle.dials.tone, INSTANT_DIAL)
    },
    [arrangement, chords, performRig, roleSoundsMap],
  )

  const loadPreset = useCallback(
    (presetId: string, options?: { fitPieceKey?: boolean }) => {
      const preset = findTheoryPreset(presetId)
      if (!preset) return
      const rawDoc = parseAstraDirection(preset.raw, preset.id)
      const doc = options?.fitPieceKey
        ? transposeDirectionToRoot(rawDoc, arrangement.snapshot.key.root)
        : rawDoc
      const next = createInitialTheoryState(doc, arrangement.snapshot.key)
      arrangement.applyTheoryBundle(next, { key: next.mode }, `Load ${preset.label} theory`)
    },
    [arrangement],
  )

  const fitPieceKey = useCallback(() => {
    if (!theory) return
    const targetRoot = arrangement.snapshot.key.root
    const doc = transposeDirectionToRoot(theory.direction, targetRoot)
    const next = createInitialTheoryState(doc, arrangement.snapshot.key)
    const prog = doc.characteristic_progressions[0]
    const chordPatch = prog
      ? progressionToChordSetup(prog, next.mode, doc.harmonic_rhythm_bars)
      : undefined
    arrangement.applyTheoryBundle(
      {
        ...next,
        roleOverrides: theory.roleOverrides,
        lastIntentSummary: `Fit direction to ${formatModeLabel(next.mode)}`,
      },
      { key: next.mode, chords: chordPatch ? { ...chords, ...chordPatch } : undefined },
      `Fit theory to ${pitchClassName(targetRoot)}`,
    )
  }, [arrangement, chords, theory])

  const restoreAlbumKey = useCallback(() => {
    if (!theory?.direction.presetId) return
    const preset = findTheoryPreset(theory.direction.presetId)
    if (!preset) return
    const doc = parseAstraDirection(preset.raw, preset.id)
    const next = createInitialTheoryState(doc, arrangement.snapshot.key)
    arrangement.applyTheoryBundle(
      {
        ...next,
        roleOverrides: theory.roleOverrides,
        lastIntentSummary: `Restored original key ${formatModeLabel(next.mode)}`,
      },
      { key: next.mode },
      `Restore ${preset.label} key`,
    )
  }, [arrangement, theory])

  const startDemo = useCallback(() => {
    const preset = findTheoryPreset('road-to-perdition')
    if (!preset) return
    const rawDoc = parseAstraDirection(preset.raw, preset.id)
    const shouldFit = arrangement.snapshot.sounds.length > 0
    const doc = shouldFit
      ? transposeDirectionToRoot(rawDoc, arrangement.snapshot.key.root)
      : rawDoc
    const next = createInitialTheoryState(doc, arrangement.snapshot.key)
    const prog = doc.characteristic_progressions[0]
    const chordPatch = prog
      ? progressionToChordSetup(prog, next.mode, doc.harmonic_rhythm_bars)
      : undefined
    arrangement.applyTheoryBundle(
      {
        ...next,
        lastIntentSummary: `Demo ready · ${formatModeLabel(next.mode)} · Live Chords On`,
      },
      { key: next.mode, chords: chordPatch ? { ...chords, ...chordPatch } : undefined },
      'Start Road to Perdition theory demo',
    )
    onSetChordsPlaying(true)
    setPaneOpen(true)
  }, [arrangement, chords, onSetChordsPlaying])

  const importDirection = useCallback(
    (raw: unknown) => {
      const doc = parseAstraDirection(raw)
      const next = createInitialTheoryState(doc, arrangement.snapshot.key)
      arrangement.applyTheoryBundle(next, { key: next.mode }, `Import ${doc.album}`)
    },
    [arrangement],
  )

  const clearDirection = useCallback(() => {
    arrangement.setTheory(null, 'Clear theory direction')
  }, [arrangement])

  const selectMode = useCallback(
    (mode: ScaleLock) => {
      if (!theory) return
      const modeChanged = mode.root !== theory.mode.root || mode.scale !== theory.mode.scale
      const label = formatModeLabel(mode)
      const next: TheoryState = {
        ...theory,
        mode,
        previousMode: modeChanged ? theory.mode : theory.previousMode,
        lastIntentSummary: `Mode → ${label}`,
        history: appendHistory(theory, {
          title: `Mode ${label}`,
          summary: `Modal gravity shifted to ${label}`,
          kind: 'gravity',
        }),
      }
      arrangement.applyTheoryBundle(next, { key: mode }, `Mode ${label}`)
    },
    [arrangement, theory],
  )

  const selectPedal = useCallback(
    (pedalPc: number) => {
      if (!theory) return
      const wrapped = ((Math.round(pedalPc) % 12) + 12) % 12
      const next: TheoryState = {
        ...theory,
        pedalPc: wrapped,
        lastIntentSummary: `Pedal → ${pitchClassName(wrapped)}`,
        history: appendHistory(theory, {
          title: `Pedal ${pitchClassName(wrapped)}`,
          summary: `Tonal pedal anchored on ${pitchClassName(wrapped)}`,
          kind: 'gravity',
        }),
      }
      arrangement.setTheory(next, `Pedal ${pitchClassName(wrapped)}`)
    },
    [arrangement, theory],
  )

  const cyclePedal = useCallback(() => {
    if (!theory) return
    const pedals = extractPedalCandidates(theory.direction)
    const idx = pedals.indexOf(theory.pedalPc)
    selectPedal(pedals[(idx + 1) % pedals.length]!)
  }, [theory, selectPedal])

  const toggleSoftConstraint = useCallback(() => {
    if (!theory) return
    arrangement.setTheory(
      { ...theory, softConstraint: !theory.softConstraint },
      theory.softConstraint ? 'Free modal constraint' : 'Soft modal gravity',
    )
  }, [arrangement, theory])

  const toggleRoleActive = useCallback(
    (role: TheoryRole) => {
      const nextIn = !roleActive[role]
      for (const sampleId of roleSoundsMap[role]) {
        performRig.ride(soundTrack(sampleId), nextIn ? 1 : 0, INSTANT_RIDE)
      }
    },
    [performRig, roleActive, roleSoundsMap],
  )

  const isolateRole = useCallback(
    (role: TheoryRole | null) => {
      if (!theory) return
      const bundle = resolveIntentBundle({ isolateRole: role }, theory, roleSoundsMap)
      applyBundle(bundle, theory, role ? `Isolate ${role}` : 'Show all roles', 'role')
    },
    [applyBundle, roleSoundsMap, theory],
  )

  const assignSoundRole = useCallback(
    (sampleId: number, role: TheoryRole) => {
      if (!theory) return
      const next: TheoryState = {
        ...theory,
        roleOverrides: { ...theory.roleOverrides, [String(sampleId)]: role },
        lastIntentSummary: `Assigned sound #${sampleId} → ${role}`,
      }
      arrangement.setTheory(next, `Assign role ${role}`)
    },
    [arrangement, theory],
  )

  const updateRoleSetting = useCallback(
    (role: TheoryRole, patch: { gainDeltaDb?: number; chance?: number }) => {
      if (!theory) return
      const prev = theory.roleSettings[role] ?? {}
      const next: TheoryState = {
        ...theory,
        roleSettings: {
          ...theory.roleSettings,
          [role]: { ...prev, ...patch },
        },
        lastIntentSummary: `Tuned ${role} (${patch.gainDeltaDb !== undefined ? `${patch.gainDeltaDb >= 0 ? '+' : ''}${patch.gainDeltaDb} dB` : `${Math.round((patch.chance ?? 1) * 100)}% chance`})`,
      }
      const strokeEdits = roleSoundsMap[role].map((sampleId) => ({
        sampleId,
        gainDeltaDb:
          patch.gainDeltaDb !== undefined ? patch.gainDeltaDb - (prev.gainDeltaDb ?? 0) : undefined,
        chance: patch.chance,
      }))
      arrangement.applyTheoryBundle(
        next,
        { strokeEdits: strokeEdits.length > 0 ? strokeEdits : undefined },
        `Tune ${role} layer`,
      )
    },
    [arrangement, roleSoundsMap, theory],
  )

  const applyIntent = useCallback(
    (rawIntent: TheoryIntent) => {
      if (!theory) return null
      const parsed = rawIntent.phrase ? { ...parseIntentPhrase(rawIntent.phrase), ...rawIntent } : rawIntent
      const bundle = resolveIntentBundle(parsed, theory, roleSoundsMap)
      applyBundle(bundle, theory, parsed.phrase ? `Intent: ${parsed.phrase}` : 'Apply intent', 'intent')
      return bundle
    },
    [applyBundle, roleSoundsMap, theory],
  )

  const acceptMutation = useCallback(
    (proposal: TheoryMutationProposal) => {
      if (!theory) return
      const advanced: TheoryState = { ...theory, mutationCursor: theory.mutationCursor + 1 }
      applyBundle(proposal.bundle, advanced, `Mutate: ${proposal.title}`, 'mutation')
    },
    [applyBundle, theory],
  )

  const mutateAcceptTop = useCallback(() => {
    if (!theory) return null
    const proposals = proposeLegalMutations(theory, seed, theory.mutationCursor)
    const top = proposals[0]
    if (!top) return null
    acceptMutation(top)
    return top
  }, [acceptMutation, seed, theory])

  const rejectMutation = useCallback(
    (proposalId: string) => {
      if (!theory) return
      const rejected = theory.rejectedMutationIds.includes(proposalId)
        ? theory.rejectedMutationIds
        : [...theory.rejectedMutationIds.slice(-63), proposalId]
      arrangement.setTheory(
        {
          ...theory,
          rejectedMutationIds: rejected,
          mutationCursor: theory.mutationCursor + 1,
        },
        'Reject mutation',
      )
    },
    [arrangement, theory],
  )

  const nextMutation = useCallback(() => {
    if (!theory) return
    arrangement.setTheory(
      { ...theory, mutationCursor: theory.mutationCursor + 1 },
      'Next mutation proposal',
    )
  }, [arrangement, theory])

  const applyProgression = useCallback(
    (progression: readonly string[]) => {
      if (!theory) return
      const patch = progressionToChordSetup(
        progression,
        theory.mode,
        theory.direction.harmonic_rhythm_bars,
      )
      const next: TheoryState = {
        ...theory,
        lastIntentSummary: `Progression → ${progression.join(' → ')} (Live Chords On)`,
        history: appendHistory(theory, {
          title: 'Apply progression',
          summary: progression.join(' → '),
          kind: 'gravity',
        }),
      }
      arrangement.applyTheoryBundle(
        next,
        { chords: { ...chords, ...patch } },
        'Apply Astra progression',
      )
      onSetChordsPlaying(true)
    },
    [arrangement, chords, onSetChordsPlaying, theory],
  )

  const resetMix = useCallback(() => {
    performRig.reset(0.4)
  }, [performRig])

  const proposeRoleGhost = useCallback(
    (role: TheoryRole) => {
      const handler = createTheoryHostHandlers({
        arrangement,
        performRig,
        getPaneOpen: () => paneOpen,
        setPaneOpen,
        proposals,
        getAvailableSounds,
      })
      return handler.proposeTheoryGhost({ role })
    },
    [arrangement, performRig, paneOpen, proposals, getAvailableSounds],
  )

  return {
    paneOpen,
    setPaneOpen,
    togglePane: () => setPaneOpen((open) => !open),
    dials,
    chordsPlaying,
    toggleChordsPlaying: () => onSetChordsPlaying(!chordsPlaying),
    mappedSounds,
    roleSoundsMap,
    roleActive,
    loadPreset,
    fitPieceKey,
    restoreAlbumKey,
    startDemo,
    importDirection,
    clearDirection,
    selectMode,
    selectPedal,
    cyclePedal,
    toggleSoftConstraint,
    toggleRoleActive,
    isolateRole,
    assignSoundRole,
    updateRoleSetting,
    applyIntent,
    acceptMutation,
    mutateAcceptTop,
    rejectMutation,
    nextMutation,
    applyProgression,
    resetMix,
    proposeRoleGhost,
  }
}
