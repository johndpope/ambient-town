// Right-hand push-pop navigation sidebar modeled after neuron-explorer's
// .navpage slide stack (root -> role:<id> | direction | mutations).
// Every interactive control carries infoProps.

import { useEffect, useRef, useState, type DragEvent } from 'react'

import { infoProps } from '@kieranklaassen/live-mix/react'

import {
  ROLE_LIBRARY_HINTS,
  THEORY_ROLES,
  commonTones,
  evaluateAvoidRules,
  extractPedalCandidates,
  formatModeLabel,
  parseAstraDirection,
  parseModeLabel,
  pitchClassName,
  roleGuidanceFor,
  type TheoryDensity,
  type TheoryMood,
  type TheoryMotion,
  type TheoryRole,
  type TheoryState,
} from '@/audio/theory-direction'
import {
  proposeLegalMutations,
  type TheoryIntent,
  type TheoryMutationProposal,
} from '@/audio/theory-engine'
import { THEORY_PRESETS } from '@/audio/theory-presets'
import type { ScaleLock } from '@/audio/play-tools'
import type { TheoryDialsReadout } from './use-theory'
import { requestKontraRoleMint, syncTheoryDirectionToHarness } from './theory-mint'

export type TheoryPage =
  | { kind: 'root' }
  | { kind: 'role'; role: TheoryRole }
  | { kind: 'direction' }
  | { kind: 'mutations' }

export interface TheoryMappedSound {
  sampleId: number
  name: string
  role: TheoryRole
  isIn: boolean
}

export interface TheoryNavPaneProps {
  open: boolean
  state: TheoryState | null
  seed: number
  bpm?: number
  dials: TheoryDialsReadout
  chordsPlaying: boolean
  sounds: readonly TheoryMappedSound[]
  roleActive: Record<TheoryRole, boolean>
  onClose: () => void
  onStartDemo: () => void
  onToggleChordsPlaying: () => void
  onResetMix: () => void
  onLoadPreset: (presetId: string) => void
  onFitPieceKey: () => void
  onRestoreAlbumKey: () => void
  onImportDirection: (raw: unknown) => void
  onClearDirection: () => void
  onSelectMode: (mode: ScaleLock) => void
  onSelectPedal: (pedalPc: number) => void
  onToggleSoftConstraint: () => void
  onToggleRoleActive: (role: TheoryRole) => void
  onIsolateRole: (role: TheoryRole | null) => void
  onAssignSoundRole: (sampleId: number, role: TheoryRole) => void
  onUpdateRoleSetting: (role: TheoryRole, patch: { gainDeltaDb?: number; chance?: number }) => void
  onApplyIntent: (intent: TheoryIntent) => void
  onAcceptMutation: (proposal: TheoryMutationProposal) => void
  onRejectMutation: (proposalId: string) => void
  onNextMutation: () => void
  onApplyProgression: (progression: readonly string[]) => void
  onProposeRoleGhost: (role: TheoryRole) => void
}

function pageKey(page: TheoryPage): string {
  return page.kind === 'role' ? `role:${page.role}` : page.kind
}

function pageClass(targetKey: string, stack: readonly TheoryPage[]): string {
  const keys = stack.map(pageKey)
  const index = keys.indexOf(targetKey)
  if (index === -1) return 'al-theory-navpage al-theory-navpage--off'
  if (index === keys.length - 1) return 'al-theory-navpage al-theory-navpage--top'
  return 'al-theory-navpage al-theory-navpage--under'
}

const DENSITIES: readonly TheoryDensity[] = ['sparse', 'normal', 'thick']
const MOODS: readonly TheoryMood[] = ['darker', 'warmer', 'unease', 'tenderness']
const MOTIONS: readonly TheoryMotion[] = ['swell', 'fade', 'hold', 'drift']

export default function TheoryNavPane({
  open,
  state,
  seed,
  bpm,
  dials,
  chordsPlaying,
  sounds,
  roleActive,
  onClose,
  onStartDemo,
  onToggleChordsPlaying,
  onResetMix,
  onLoadPreset,
  onFitPieceKey,
  onRestoreAlbumKey,
  onImportDirection,
  onClearDirection,
  onSelectMode,
  onSelectPedal,
  onToggleSoftConstraint,
  onToggleRoleActive,
  onIsolateRole,
  onAssignSoundRole,
  onUpdateRoleSetting,
  onApplyIntent,
  onAcceptMutation,
  onRejectMutation,
  onNextMutation,
  onApplyProgression,
  onProposeRoleGhost,
}: TheoryNavPaneProps) {
  const [stack, setStack] = useState<TheoryPage[]>([{ kind: 'root' }])
  const [phrase, setPhrase] = useState('')
  const [importError, setImportError] = useState<string | null>(null)
  const [mintStatus, setMintStatus] = useState<string | null>(null)
  const [mintWavUrl, setMintWavUrl] = useState<string | null>(null)
  const [mintMidiUrl, setMintMidiUrl] = useState<string | null>(null)
  const [mintBusy, setMintBusy] = useState(false)
  const [syncStatus, setSyncStatus] = useState<string | null>(null)
  const [syncBusy, setSyncBusy] = useState(false)
  const [dragOver, setDragOver] = useState(false)
  const [lastRole, setLastRole] = useState<TheoryRole>('bed')
  const fileRef = useRef<HTMLInputElement | null>(null)

  const push = (page: TheoryPage) => {
    if (page.kind === 'role') setLastRole(page.role)
    setStack((prev) => {
      if (pageKey(prev[prev.length - 1]!) === pageKey(page)) return prev
      return [...prev, page]
    })
  }

  const pop = () => {
    setStack((prev) => (prev.length > 1 ? prev.slice(0, -1) : prev))
  }

  useEffect(() => {
    if (!open) return
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && stack.length > 1) {
        event.stopPropagation()
        pop()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open, stack.length])

  if (!open) return null

  const proposals = state ? proposeLegalMutations(state, seed, state.mutationCursor) : []
  const topProposal = proposals[0] ?? null
  const activeRoles = THEORY_ROLES.filter((role) => roleActive[role])
  const avoidResults = state
    ? evaluateAvoidRules(state.direction, {
        activeRoles,
        density: state.density,
        percChance: state.roleSettings.perc?.chance,
        bassGainDeltaDb: state.roleSettings.bass?.gainDeltaDb,
      })
    : []
  const avoidWarnings = avoidResults.filter((item) => item.status === 'warn').length

  const activePresetId = state?.direction.presetId ?? ''
  const roleSounds = new Map<TheoryRole, TheoryMappedSound[]>()
  for (const role of THEORY_ROLES) roleSounds.set(role, [])
  for (const sound of sounds) {
    const list = roleSounds.get(sound.role)
    if (list) list.push(sound)
  }

  const handleJsonText = (text: string) => {
    try {
      const parsed = JSON.parse(text) as unknown
      parseAstraDirection(parsed)
      setImportError(null)
      onImportDirection(parsed)
    } catch (error) {
      setImportError(error instanceof Error ? error.message : 'Invalid Astra direction JSON.')
    }
  }

  const handleDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault()
    setDragOver(false)
    const file = event.dataTransfer.files[0]
    if (!file) return
    void file.text().then(handleJsonText)
  }

  const currentRolePage = stack.find((page): page is { kind: 'role'; role: TheoryRole } => page.kind === 'role')
  const inspectedRole = currentRolePage?.role ?? lastRole
  const roleHint = ROLE_LIBRARY_HINTS[inspectedRole]
  const roleSetting = state?.roleSettings[inspectedRole] ?? {}
  const shared = state
    ? state.previousMode
      ? commonTones(state.previousMode, state.mode)
      : commonTones(state.mode, state.mode).slice(0, 5)
    : []
  const pedals = state ? extractPedalCandidates(state.direction) : []

  return (
    <aside
      className={`al-theory-pane ${dragOver ? 'ring-1 ring-inset ring-al-accent' : ''}`}
      data-testid="theory-nav-pane"
      aria-label="Theory navigation"
      onDragOver={(event) => {
        event.preventDefault()
        setDragOver(true)
      }}
      onDragLeave={() => setDragOver(false)}
      onDrop={handleDrop}
      {...infoProps(
        'Theory pane',
        'Push-pop navigation sidebar driven by raw Astra direction_*.json files. Drill into any of the 7 role layers, inspect the full album direction, or accept legal mutations.',
      )}
    >
      <div className="al-theory-nav" data-testid="theory-nav-stack">
        {/* ROOT PAGE */}
        <section className={pageClass('root', stack)} data-testid="theory-page-root">
          <div className="al-theory-navbar">
            <span className="al-theory-navtitle" style={{ color: 'var(--al-text)', fontWeight: 600 }}>
              Theory
            </span>
            {state && (
              <span className="al-theory-pill">{formatModeLabel(state.mode)}</span>
            )}
            <button
              type="button"
              className="al-theory-navback"
              style={{ color: 'var(--al-muted)' }}
              onClick={onClose}
              aria-label="Close theory pane"
              data-testid="theory-pane-close"
              {...infoProps('Close Theory pane', 'Hides the right-hand Theory navigation pane (Shift+T).')}
            >
              ×
            </button>
          </div>

          <div className="al-theory-navbody">
            {/* Direction preset / import */}
            <div className="al-theory-section">
              <h4>Direction (Astra JSON)</h4>
              <div className="flex items-center gap-1.5">
                <select
                  aria-label="Album direction preset"
                  className="al-theory-field min-w-0 flex-1"
                  value={activePresetId}
                  data-testid="theory-preset-select"
                  onChange={(event) => {
                    const value = event.target.value
                    if (!value) onClearDirection()
                    else onLoadPreset(value)
                  }}
                  {...infoProps(
                    'Album direction preset',
                    'Choose one of the 6 bundled Thomas Newman Astra direction_*.json presets or None to clear.',
                  )}
                >
                  <option value="">{state ? `Custom: ${state.direction.album}` : 'None selected'}</option>
                  {THEORY_PRESETS.map((preset) => (
                    <option key={preset.id} value={preset.id}>
                      {preset.label}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  className="al-theory-btn"
                  onClick={() => fileRef.current?.click()}
                  data-testid="theory-import-btn"
                  {...infoProps('Import JSON', 'Load any raw Astra direction_*.json file from disk, or drag-and-drop it onto this pane.')}
                >
                  Import
                </button>
                <input
                  ref={fileRef}
                  type="file"
                  accept=".json,application/json"
                  className="hidden"
                  data-testid="theory-import-input"
                  onChange={(event) => {
                    const file = event.target.files?.[0]
                    if (!file) return
                    void file.text().then(handleJsonText)
                    event.target.value = ''
                  }}
                  {...infoProps('Import direction file', 'Hidden file picker for importing Astra direction_*.json files.')}
                />
              </div>
              {importError && (
                <div className="text-[10px] text-al-danger" data-testid="theory-import-error">
                  {importError}
                </div>
              )}
              {!state && (
                <div className="flex flex-col gap-2" data-testid="theory-empty-state">
                  <button
                    type="button"
                    className="al-theory-btn al-theory-btn--primary"
                    style={{ width: '100%', padding: '6px 10px', fontSize: 11 }}
                    onClick={onStartDemo}
                    data-testid="theory-start-demo"
                    {...infoProps(
                      'Start live demo',
                      'Loads Road to Perdition fitted to your piece key, queues its first Astra progression, turns Live Chords On, and readies instant intent morphs.',
                    )}
                  >
                    ▶ Start Live Demo (Road to Perdition)
                  </button>
                  <p className="m-0 text-[10px] leading-relaxed text-al-muted">
                    Pick a Newman album direction below. Click <b>Sparse / Thick / Darker / Warmer</b> to morph your stems and dials live, or turn <b>Live Chords On</b> to hear modal shifts and mutations immediately.
                  </p>
                  <div className="flex flex-wrap gap-1">
                    {THEORY_PRESETS.map((preset) => (
                      <button
                        key={preset.id}
                        type="button"
                        className="al-theory-btn"
                        onClick={() => onLoadPreset(preset.id)}
                        data-testid={`theory-preset-btn-${preset.id}`}
                        {...infoProps('Load album preset', `Load ${preset.album} Astra direction JSON.`)}
                      >
                        {preset.label}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {state && (
              <>
                {/* Live Output readout */}
                <div className="al-theory-section" data-testid="theory-live-output">
                  <h4>
                    <span>Live Output</span>
                    <button
                      type="button"
                      className="al-theory-btn"
                      onClick={onResetMix}
                      data-testid="theory-reset-mix"
                      {...infoProps('Reset mix', 'Smoothly returns all role stems and Energy/Space/Tone dials back to as-composed levels.')}
                    >
                      Reset Mix
                    </button>
                  </h4>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      className="al-theory-btn"
                      disabled={syncBusy}
                      onClick={() => {
                        setSyncBusy(true)
                        setSyncStatus('Syncing…')
                        void syncTheoryDirectionToHarness({
                          album: state.direction.album,
                          mode: formatModeLabel(state.mode),
                          pedal: pitchClassName(state.pedalPc),
                          density: state.density,
                          mood: state.mood,
                          motion: state.motion,
                          progression: state.direction.characteristic_progressions[0],
                          bpm,
                          seed: seed + state.mutationCursor,
                          direction: state.direction,
                        }).then((res) => {
                          setSyncStatus(res.message)
                          setSyncBusy(false)
                        })
                      }}
                      data-testid="theory-sync-harness"
                      {...infoProps(
                        'Sync to song-harness',
                        'Writes the active mode, pedal, density, mood, motion, progression, and register plan to song-harness (:8799) so offline and on-demand MIDI generation reflect your changes.',
                      )}
                    >
                      {syncBusy ? 'Syncing…' : 'Sync → Harness'}
                    </button>
                  </div>
                  {syncStatus && (
                    <div className="text-[10px] text-al-muted" data-testid="theory-sync-status">
                      {syncStatus}
                    </div>
                  )}
                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      className={`al-theory-btn ${chordsPlaying ? 'al-theory-btn--on' : ''}`}
                      onClick={onToggleChordsPlaying}
                      data-testid="theory-live-chords-toggle"
                      {...infoProps(
                        'Live Chords',
                        chordsPlaying
                          ? 'Stops the live modal chord generator playing through the Keys instrument.'
                          : 'Starts live modal chords through the Keys instrument so mode shifts and progressions sound immediately.',
                      )}
                    >
                      Live Chords: {chordsPlaying ? 'On' : 'Off'}
                    </button>
                    <button
                      type="button"
                      className="al-theory-btn"
                      onClick={onFitPieceKey}
                      data-testid="theory-fit-piece-key"
                      {...infoProps('Fit piece key', 'Transposes the active Astra modes, pedal, and progressions to match your piece key.')}
                    >
                      Fit Piece Key
                    </button>
                    {state.direction.presetId && (
                      <button
                        type="button"
                        className="al-theory-btn"
                        onClick={onRestoreAlbumKey}
                        data-testid="theory-restore-album-key"
                        {...infoProps('Restore album key', 'Restores the original recorded key from the Astra direction JSON.')}
                      >
                        Album Key
                      </button>
                    )}
                  </div>
                  <div className="flex items-center gap-2 font-mono text-[10px] text-al-muted" data-testid="theory-dials-readout">
                    <span>Energy {dials.energy}%</span>
                    <span>Space {dials.space}%</span>
                    <span>Tone {dials.tone}%</span>
                  </div>
                  {state.lastIntentSummary && (
                    <div className="al-theory-pill al-theory-pill--shared" style={{ whiteSpace: 'normal', lineHeight: 1.35 }} data-testid="theory-top-last-summary">
                      {state.lastIntentSummary}
                    </div>
                  )}
                </div>

                {/* Modal gravity */}
                <div className="al-theory-section">
                  <h4>
                    <span>Modal Gravity</span>
                    <button
                      type="button"
                      className={`al-theory-btn ${state.softConstraint ? 'al-theory-btn--on' : ''}`}
                      onClick={onToggleSoftConstraint}
                      data-testid="theory-soft-constraint"
                      {...infoProps(
                        'Soft constraint',
                        'Theory acts as gravity, not a cage: keep soft modal pull enabled while allowing overrides.',
                      )}
                    >
                      {state.softConstraint ? 'Gravity On' : 'Free'}
                    </button>
                  </h4>
                  <div className="flex flex-wrap gap-1">
                    {state.direction.typical_modes.map((label) => {
                      const parsed = parseModeLabel(label)
                      if (!parsed) return null
                      const active =
                        parsed.root === state.mode.root && parsed.scale === state.mode.scale
                      return (
                        <button
                          key={label}
                          type="button"
                          className={`al-theory-btn ${active ? 'al-theory-btn--on' : ''}`}
                          onClick={() => onSelectMode({ root: parsed.root, scale: parsed.scale })}
                          data-testid={`theory-mode-${parsed.scale}`}
                          {...infoProps('Set mode', `Shift modal gravity and ScaleLock to ${parsed.label}.`)}
                        >
                          {parsed.label}
                        </button>
                      )
                    })}
                  </div>
                  <div className="flex flex-wrap items-center gap-1">
                    <span className="text-[10px] text-al-dim">Pedal:</span>
                    {pedals.map((pc) => (
                      <button
                        key={pc}
                        type="button"
                        className={`al-theory-btn ${state.pedalPc === pc ? 'al-theory-btn--on' : ''}`}
                        onClick={() => onSelectPedal(pc)}
                        data-testid={`theory-pedal-${pc}`}
                        {...infoProps('Set bass pedal', `Anchor low-register gravity on ${pitchClassName(pc)}.`)}
                      >
                        {pitchClassName(pc)}
                      </button>
                    ))}
                  </div>
                  <div className="flex flex-wrap items-center gap-1">
                    <span className="text-[10px] text-al-dim">
                      {state.previousMode ? 'Common tones:' : 'Anchor tones:'}
                    </span>
                    {shared.map((pc) => (
                      <span key={pc} className="al-theory-pill al-theory-pill--shared">
                        {pitchClassName(pc)}
                      </span>
                    ))}
                  </div>
                </div>

                {/* 7 Role Layers */}
                <div className="al-theory-section">
                  <h4>
                    <span>Role Layers (7)</span>
                    {state.isolatedRole && (
                      <button
                        type="button"
                        className="al-theory-btn al-theory-btn--warn"
                        onClick={() => onIsolateRole(null)}
                        data-testid="theory-clear-isolate"
                        {...infoProps('Release isolation', 'Restore all role layers after isolating one voice.')}
                      >
                        Show all
                      </button>
                    )}
                  </h4>
                  <div className="flex flex-col gap-1">
                    {THEORY_ROLES.map((role) => {
                      const count = roleSounds.get(role)?.length ?? 0
                      const isActive = roleActive[role]
                      const isIso = state.isolatedRole === role
                      return (
                        <div key={role} className="al-theory-role-row" data-testid={`theory-role-row-${role}`}>
                          <span className="min-w-[68px] font-medium text-al-text">
                            {ROLE_LIBRARY_HINTS[role].label}
                          </span>
                          <span className="al-theory-pill">{count}</span>
                          <button
                            type="button"
                            className={`al-theory-btn ${isActive ? 'al-theory-btn--on' : ''}`}
                            style={{ marginLeft: 'auto' }}
                            onClick={() => onToggleRoleActive(role)}
                            data-testid={`theory-role-toggle-${role}`}
                            {...infoProps(
                              `${ROLE_LIBRARY_HINTS[role].label} in/out`,
                              `Morph all ${ROLE_LIBRARY_HINTS[role].label.toLowerCase()} stems in or out on the next bar.`,
                            )}
                          >
                            {isActive ? 'In' : 'Out'}
                          </button>
                          <button
                            type="button"
                            className={`al-theory-btn ${isIso ? 'al-theory-btn--warn' : ''}`}
                            onClick={() => onIsolateRole(isIso ? null : role)}
                            data-testid={`theory-role-solo-${role}`}
                            {...infoProps(
                              `Isolate ${ROLE_LIBRARY_HINTS[role].label}`,
                              'Hear this role layer alone to inspect its modal gravity.',
                            )}
                          >
                            Solo
                          </button>
                          <button
                            type="button"
                            className="al-theory-btn"
                            onClick={() => push({ kind: 'role', role })}
                            aria-label={`Open ${ROLE_LIBRARY_HINTS[role].label} details`}
                            data-testid={`theory-role-open-${role}`}
                            {...infoProps(
                              `Open ${ROLE_LIBRARY_HINTS[role].label}`,
                              'Push role detail page: Astra guidance, register plan, Kontakt hints, and sound mapping.',
                            )}
                          >
                            ›
                          </button>
                        </div>
                      )
                    })}
                  </div>
                </div>

                {/* Intent Command Layer */}
                <div className="al-theory-section">
                  <h4>Intent Command</h4>
                  <form
                    className="flex gap-1"
                    onSubmit={(event) => {
                      event.preventDefault()
                      if (!phrase.trim()) return
                      onApplyIntent({ phrase: phrase.trim() })
                      setPhrase('')
                    }}
                  >
                    <input
                      type="text"
                      value={phrase}
                      onChange={(event) => setPhrase(event.target.value)}
                      placeholder="thicken the bed, go darker, pull pluck"
                      className="al-theory-field min-w-0 flex-1"
                      data-testid="theory-intent-input"
                      {...infoProps(
                        'Intent phrase',
                        'Natural-language intent resolved deterministically into atomic layer, gain, chance, dial, and mode changes.',
                      )}
                    />
                    <button
                      type="submit"
                      className="al-theory-btn al-theory-btn--primary"
                      data-testid="theory-intent-apply"
                      {...infoProps('Apply intent', 'Resolve and apply the typed intent across all seven role layers in one undo step.')}
                    >
                      Apply
                    </button>
                  </form>
                  <div className="flex flex-wrap gap-1">
                    {DENSITIES.map((d) => (
                      <button
                        key={d}
                        type="button"
                        className={`al-theory-btn ${state.density === d ? 'al-theory-btn--on' : ''}`}
                        onClick={() => onApplyIntent({ density: d })}
                        data-testid={`theory-density-${d}`}
                        {...infoProps(`Density: ${d}`, `Set ensemble density to ${d}.`)}
                      >
                        {d}
                      </button>
                    ))}
                  </div>
                  <div className="flex flex-wrap gap-1">
                    {MOODS.map((m) => (
                      <button
                        key={m}
                        type="button"
                        className={`al-theory-btn ${state.mood === m ? 'al-theory-btn--on' : ''}`}
                        onClick={() => onApplyIntent({ mood: m })}
                        data-testid={`theory-mood-${m}`}
                        {...infoProps(`Mood: ${m}`, `Shift tone, space, and mode preference toward ${m}.`)}
                      >
                        {m}
                      </button>
                    ))}
                  </div>
                  <div className="flex flex-wrap gap-1">
                    {MOTIONS.map((m) => (
                      <button
                        key={m}
                        type="button"
                        className={`al-theory-btn ${state.motion === m ? 'al-theory-btn--on' : ''}`}
                        onClick={() => onApplyIntent({ motion: m })}
                        data-testid={`theory-motion-${m}`}
                        {...infoProps(`Motion: ${m}`, `Apply ${m} loop behavior across chords, pedal, and space.`)}
                      >
                        {m}
                      </button>
                    ))}
                  </div>
                  {state.lastIntentSummary && (
                    <div className="text-[10px] text-al-muted" data-testid="theory-last-summary">
                      {state.lastIntentSummary}
                    </div>
                  )}
                </div>

                {/* Mutation Engine */}
                <div className="al-theory-section">
                  <h4>
                    <span>Mutation Engine</span>
                    <button
                      type="button"
                      className="al-theory-btn"
                      onClick={() => push({ kind: 'mutations' })}
                      data-testid="theory-open-mutations"
                      {...infoProps('All legal moves', 'Push the full queue of proposed legal mutations and history.')}
                    >
                      All moves ›
                    </button>
                  </h4>
                  {topProposal && (
                    <div className="flex flex-col gap-1.5 border border-al-border p-2" data-testid="theory-top-mutation">
                      <div className="font-medium text-al-text">{topProposal.title}</div>
                      <div className="text-[10px] text-al-muted">{topProposal.rationale}</div>
                      <div className="flex flex-wrap gap-1">
                        {topProposal.commonTones.map((tone) => (
                          <span key={tone} className="al-theory-pill al-theory-pill--shared">
                            {tone}
                          </span>
                        ))}
                      </div>
                      <div className="flex gap-1">
                        <button
                          type="button"
                          className="al-theory-btn al-theory-btn--primary"
                          onClick={() => onAcceptMutation(topProposal)}
                          data-testid="theory-mutation-accept"
                          {...infoProps('Accept mutation', 'Apply this legal move atomically as one undo step.')}
                        >
                          Accept
                        </button>
                        <button
                          type="button"
                          className="al-theory-btn"
                          onClick={onNextMutation}
                          data-testid="theory-mutation-next"
                          {...infoProps('Next mutation', 'Cycle to the next proposed legal move without changing the session.')}
                        >
                          Next
                        </button>
                        <button
                          type="button"
                          className="al-theory-btn"
                          onClick={() => onRejectMutation(topProposal.id)}
                          data-testid="theory-mutation-reject"
                          {...infoProps('Reject mutation', 'Dismiss this proposal so the engine proposes another move.')}
                        >
                          Reject
                        </button>
                        <button
                          type="button"
                          className="al-theory-btn"
                          onClick={() => onProposeRoleGhost(topProposal.kind === 'pedal_shift' ? 'bass' : topProposal.kind === 'ostinato_drift' ? 'pluck' : 'bed')}
                          data-testid="theory-mutation-ghost"
                          {...infoProps('Propose ghost stroke', 'Drop a matching ghost stroke for this move onto the paint field.')}
                        >
                          + Ghost
                        </button>
                      </div>
                    </div>
                  )}
                </div>

                {/* Push to full Astra Direction */}
                <div className="al-theory-section">
                  <button
                    type="button"
                    className="al-theory-linkrow"
                    onClick={() => push({ kind: 'direction' })}
                    data-testid="theory-open-direction"
                    {...infoProps(
                      'Astra direction details',
                      'Push the full Astra JSON view: producer direction, progressions, roman grammar, avoid checks, and sample anchors.',
                    )}
                  >
                    <span>Astra Direction · {state.direction.album}</span>
                    <span className={`al-theory-pill ${avoidWarnings > 0 ? 'al-theory-pill--warn' : 'al-theory-pill--shared'}`}>
                      {avoidWarnings > 0 ? `${avoidWarnings} warn` : '0 warn'} ›
                    </span>
                  </button>
                </div>
              </>
            )}
          </div>
        </section>

        {/* PUSHED PAGE: ROLE DETAIL */}
        <section className={pageClass(`role:${inspectedRole}`, stack)} data-testid={`theory-page-role-${inspectedRole}`}>
          <div className="al-theory-navbar">
            <button
              type="button"
              className="al-theory-navback"
              onClick={pop}
              data-testid="theory-role-back"
              {...infoProps('Back to Theory', 'Pop back to the root Theory navigation view (Esc).')}
            >
              ‹ Theory
            </button>
            <span className="al-theory-navtitle">
              {roleHint.label} · {roleHint.defaultRegister}
            </span>
          </div>
          <div className="al-theory-navbody">
            {state && (
              <>
                <div className="al-theory-section">
                  <h4>Role Controls</h4>
                  <div className="flex flex-wrap gap-1.5">
                    <button
                      type="button"
                      className={`al-theory-btn ${roleActive[inspectedRole] ? 'al-theory-btn--on' : ''}`}
                      onClick={() => onToggleRoleActive(inspectedRole)}
                      data-testid="theory-detail-role-toggle"
                      {...infoProps('Toggle role active', `Morph ${roleHint.label} in or out on the next bar.`)}
                    >
                      {roleActive[inspectedRole] ? 'In' : 'Out'}
                    </button>
                    <button
                      type="button"
                      className={`al-theory-btn ${state.isolatedRole === inspectedRole ? 'al-theory-btn--warn' : ''}`}
                      onClick={() => onIsolateRole(state.isolatedRole === inspectedRole ? null : inspectedRole)}
                      data-testid="theory-detail-role-solo"
                      {...infoProps('Isolate role', `Solo ${roleHint.label} to inspect its role inside the modal field.`)}
                    >
                      {state.isolatedRole === inspectedRole ? 'Release Solo' : 'Isolate'}
                    </button>
                    <button
                      type="button"
                      className="al-theory-btn al-theory-btn--primary"
                      onClick={() => onProposeRoleGhost(inspectedRole)}
                      data-testid="theory-detail-propose-ghost"
                      {...infoProps('Propose ghost stroke', `Place a ghost stroke for ${roleHint.label} onto the paint field in its spatial depth band.`)}
                    >
                      Propose Ghost Stroke
                    </button>
                    <button
                      type="button"
                      className="al-theory-btn"
                      disabled={mintBusy}
                      onClick={() => {
                        setMintBusy(true)
                        setMintWavUrl(null)
                        setMintMidiUrl(null)
                        setMintStatus(`Minting ${roleHint.label} via KONTRA…`)
                        void requestKontraRoleMint({
                          album: state.direction.album,
                          role: inspectedRole,
                          mode: formatModeLabel(state.mode),
                          pedal: pitchClassName(state.pedalPc),
                          density: state.density,
                          mood: state.mood,
                          motion: state.motion,
                          progression: state.direction.characteristic_progressions[0],
                          bpm,
                          seed: seed + state.mutationCursor,
                          direction: state.direction,
                          onProgress: (msg) => setMintStatus(msg),
                        }).then((res) => {
                          setMintStatus(res.message)
                          setMintWavUrl(res.wavUrl ?? null)
                          setMintMidiUrl(res.midiUrl ?? null)
                          setMintBusy(false)
                        })
                      }}
                      data-testid="theory-detail-mint-kontra"
                      {...infoProps('Mint via KONTRA', 'Syncs active theory state, composes theory-driven MIDI, and renders a fresh KONTRA stem on m4.local via song-harness (:8799).')}
                    >
                      {mintBusy ? 'Minting…' : 'Mint via KONTRA'}
                    </button>
                  </div>
                  {mintStatus && (
                    <div className="flex flex-col gap-1 text-[10px] text-al-muted" data-testid="theory-detail-mint-status">
                      <span>{mintStatus}</span>
                      {mintWavUrl && (
                        <audio controls preload="none" src={mintWavUrl} className="w-full" style={{ height: 28 }} data-testid="theory-detail-mint-audio" />
                      )}
                      {mintMidiUrl && (
                        <a
                          href={mintMidiUrl}
                          download
                          className="al-theory-btn text-center"
                          data-testid="theory-detail-mint-midi"
                          {...infoProps('Download MIDI', 'Download the uniquely generated .mid file for this minted KONTRA stem.')}
                        >
                          Download .mid
                        </a>
                      )}
                    </div>
                  )}
                  <label className="flex items-center justify-between gap-2 text-[10px] text-al-muted">
                    <span>Gain Δ ({(roleSetting.gainDeltaDb ?? 0).toFixed(1)} dB)</span>
                    <input
                      type="range"
                      min={-6}
                      max={6}
                      step={0.5}
                      value={roleSetting.gainDeltaDb ?? 0}
                      onChange={(event) =>
                        onUpdateRoleSetting(inspectedRole, { gainDeltaDb: Number(event.target.value) })
                      }
                      data-testid="theory-detail-gain"
                      {...infoProps('Role gain offset', 'Apply a gain offset across strokes assigned to this role.')}
                    />
                  </label>
                  <label className="flex items-center justify-between gap-2 text-[10px] text-al-muted">
                    <span>Pass chance ({Math.round((roleSetting.chance ?? 1) * 100)}%)</span>
                    <input
                      type="range"
                      min={0.1}
                      max={1}
                      step={0.05}
                      value={roleSetting.chance ?? 1}
                      onChange={(event) =>
                        onUpdateRoleSetting(inspectedRole, { chance: Number(event.target.value) })
                      }
                      data-testid="theory-detail-chance"
                      {...infoProps('Role pass chance', 'Set stroke probability across loops for this role layer.')}
                    />
                  </label>
                </div>

                <div className="al-theory-section">
                  <h4>Astra Guidance</h4>
                  <p className="m-0 leading-relaxed text-al-text">
                    {roleGuidanceFor(state.direction, inspectedRole)}
                  </p>
                </div>

                <div className="al-theory-section">
                  <h4>Register Plan</h4>
                  <p className="m-0 leading-relaxed text-al-muted">
                    {state.direction.music_theory?.counterpoint_and_register_plan?.[inspectedRole] ??
                      roleHint.defaultRegister}
                  </p>
                </div>

                <div className="al-theory-section">
                  <h4>Recommended Libraries</h4>
                  <div className="flex flex-wrap gap-1">
                    {roleHint.libraries.map((lib) => (
                      <span key={lib} className="al-theory-pill">
                        {lib}
                      </span>
                    ))}
                  </div>
                  <div className="text-[10px] text-al-dim">{roleHint.strokeBehaviour}</div>
                </div>

                <div className="al-theory-section">
                  <h4>Mapped Sounds ({roleSounds.get(inspectedRole)?.length ?? 0})</h4>
                  {(roleSounds.get(inspectedRole)?.length ?? 0) === 0 ? (
                    <div className="text-[10px] text-al-dim">
                      No sounds currently mapped to {roleHint.label}. Reassign any track from another role.
                    </div>
                  ) : (
                    <div className="flex flex-col gap-1">
                      {roleSounds.get(inspectedRole)!.map((sound) => (
                        <div key={sound.sampleId} className="flex items-center gap-1.5">
                          <span className="min-w-0 flex-1 truncate text-[10px]" title={sound.name}>
                            {sound.name}
                          </span>
                          <select
                            aria-label={`Assign role for ${sound.name}`}
                            className="al-theory-field"
                            style={{ minHeight: 20, fontSize: 10, padding: '0 4px' }}
                            value={sound.role}
                            onChange={(event) =>
                              onAssignSoundRole(sound.sampleId, event.target.value as TheoryRole)
                            }
                            data-testid={`theory-sound-role-${sound.sampleId}`}
                            {...infoProps('Reassign role', `Override the auto-detected role for ${sound.name}.`)}
                          >
                            {THEORY_ROLES.map((r) => (
                              <option key={r} value={r}>
                                {ROLE_LIBRARY_HINTS[r].label}
                              </option>
                            ))}
                          </select>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </>
            )}
          </div>
        </section>

        {/* PUSHED PAGE: ASTRA DIRECTION */}
        <section className={pageClass('direction', stack)} data-testid="theory-page-direction">
          <div className="al-theory-navbar">
            <button
              type="button"
              className="al-theory-navback"
              onClick={pop}
              data-testid="theory-direction-back"
              {...infoProps('Back to Theory', 'Pop back to the root Theory navigation view (Esc).')}
            >
              ‹ Theory
            </button>
            <span className="al-theory-navtitle">{state?.direction.album ?? 'Direction'}</span>
          </div>
          <div className="al-theory-navbody">
            {state && (
              <>
                {state.direction.producer_direction && (
                  <div className="al-theory-section">
                    <h4>Producer Direction</h4>
                    <p className="m-0 leading-relaxed text-al-muted">
                      {state.direction.producer_direction}
                    </p>
                  </div>
                )}

                {state.direction.articulation_feel && (
                  <div className="al-theory-section">
                    <h4>Articulation Feel</h4>
                    <p className="m-0 leading-relaxed text-al-muted">
                      {state.direction.articulation_feel}
                    </p>
                  </div>
                )}

                <div className="al-theory-section">
                  <h4>Characteristic Progressions</h4>
                  <div className="flex flex-col gap-1">
                    {state.direction.characteristic_progressions.map((prog, index) => (
                      <button
                        key={index}
                        type="button"
                        className="al-theory-linkrow"
                        onClick={() => onApplyProgression(prog)}
                        data-testid={`theory-prog-${index}`}
                        {...infoProps(
                          'Apply progression',
                          `Load ${prog.join(' → ')} into the Lilt ChordEngine using the active mode.`,
                        )}
                      >
                        <span className="font-mono text-[10px]">{prog.join(' → ')}</span>
                        <span className="al-theory-pill">Use</span>
                      </button>
                    ))}
                  </div>
                </div>

                {state.direction.music_theory?.harmonic_syntax?.roman_grammar && (
                  <div className="al-theory-section">
                    <h4>Roman Grammar</h4>
                    <div className="flex flex-col gap-0.5 font-mono text-[10px] text-al-muted">
                      {state.direction.music_theory.harmonic_syntax.roman_grammar.map((line, i) => (
                        <div key={i}>{line}</div>
                      ))}
                    </div>
                  </div>
                )}

                <div className="al-theory-section">
                  <h4>Avoid List ({avoidWarnings} warn)</h4>
                  <div className="flex flex-col gap-1">
                    {avoidResults.map((item, i) => (
                      <div key={i} className="flex items-start justify-between gap-2 text-[10px]">
                        <span className="text-al-muted">{item.rule}</span>
                        <span
                          className={`al-theory-pill shrink-0 ${item.status === 'warn' ? 'al-theory-pill--warn' : 'al-theory-pill--shared'}`}
                        >
                          {item.status === 'warn' ? 'warn' : 'ok'}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>

                {state.direction.sample_anchors && state.direction.sample_anchors.length > 0 && (
                  <div className="al-theory-section">
                    <h4>Sample Anchors ({state.direction.sample_anchors.length})</h4>
                    <div className="flex flex-col gap-1 font-mono text-[10px] text-al-muted">
                      {state.direction.sample_anchors.map((anchor, i) => (
                        <div key={i} className="flex justify-between gap-2 border-b border-al-border pb-1">
                          <span>{anchor.sample ?? `cue ${i + 1}`}</span>
                          <span>
                            {anchor.estimated_bpm ? `${Math.round(anchor.estimated_bpm)} bpm` : ''}{' '}
                            {anchor.bass_pedal_pc ? `· pedal ${anchor.bass_pedal_pc}` : ''}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </>
            )}
          </div>
        </section>

        {/* PUSHED PAGE: MUTATIONS */}
        <section className={pageClass('mutations', stack)} data-testid="theory-page-mutations">
          <div className="al-theory-navbar">
            <button
              type="button"
              className="al-theory-navback"
              onClick={pop}
              data-testid="theory-mutations-back"
              {...infoProps('Back to Theory', 'Pop back to the root Theory navigation view (Esc).')}
            >
              ‹ Theory
            </button>
            <span className="al-theory-navtitle">Legal Moves ({proposals.length})</span>
          </div>
          <div className="al-theory-navbody">
            <div className="al-theory-section">
              <h4>Proposals</h4>
              <div className="flex flex-col gap-2">
                {proposals.map((prop) => (
                  <div key={prop.id} className="flex flex-col gap-1 border border-al-border p-2">
                    <div className="font-medium text-al-text">{prop.title}</div>
                    <div className="text-[10px] text-al-muted">{prop.rationale}</div>
                    <div className="flex flex-wrap gap-1">
                      {prop.commonTones.map((tone) => (
                        <span key={tone} className="al-theory-pill al-theory-pill--shared">
                          {tone}
                        </span>
                      ))}
                    </div>
                    <div className="flex gap-1">
                      <button
                        type="button"
                        className="al-theory-btn al-theory-btn--primary"
                        onClick={() => onAcceptMutation(prop)}
                        data-testid={`theory-queue-accept-${prop.kind}`}
                        {...infoProps('Accept move', `Apply "${prop.title}" in one undo step.`)}
                      >
                        Accept
                      </button>
                      <button
                        type="button"
                        className="al-theory-btn"
                        onClick={() => onRejectMutation(prop.id)}
                        data-testid={`theory-queue-reject-${prop.kind}`}
                        {...infoProps('Reject move', `Dismiss "${prop.title}" from the proposal queue.`)}
                      >
                        Reject
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
            {state && state.history.length > 0 && (
              <div className="al-theory-section">
                <h4>History</h4>
                <div className="flex flex-col gap-1 text-[10px] text-al-muted">
                  {[...state.history].reverse().slice(0, 12).map((entry) => (
                    <div key={entry.id} className="border-b border-al-border pb-1">
                      <div className="text-al-text">{entry.title}</div>
                      <div>{entry.summary}</div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </section>
      </div>
    </aside>
  )
}
