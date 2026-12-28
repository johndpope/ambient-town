// Compact single-row Theory Strip rendered above the paint field when an Astra
// album direction is active. Every control carries infoProps.

import { infoProps } from '@kieranklaassen/live-mix/react'

import {
  commonTones,
  extractPedalCandidates,
  formatModeLabel,
  parseModeLabel,
  pitchClassName,
  type TheoryState,
} from '@/audio/theory-direction'
import type { TheoryIntent } from '@/audio/theory-engine'
import type { ScaleLock } from '@/audio/play-tools'

export interface TheoryStripProps {
  state: TheoryState
  paneOpen: boolean
  chordsPlaying: boolean
  onToggleChordsPlaying: () => void
  onTogglePane: () => void
  onSelectMode: (mode: ScaleLock) => void
  onCyclePedal: () => void
  onApplyIntent: (intent: TheoryIntent) => void
  onMutateAccept: () => void
}

export default function TheoryStrip({
  state,
  paneOpen,
  chordsPlaying,
  onToggleChordsPlaying,
  onTogglePane,
  onSelectMode,
  onCyclePedal,
  onApplyIntent,
  onMutateAccept,
}: TheoryStripProps) {
  const modeOptions = state.direction.typical_modes
    .map((label) => parseModeLabel(label))
    .filter((entry): entry is NonNullable<typeof entry> => entry !== null)
  const currentModeValue = `${state.mode.root}:${state.mode.scale}`
  const hasCurrentInOptions = modeOptions.some(
    (entry) => entry.root === state.mode.root && entry.scale === state.mode.scale,
  )
  const shared = state.previousMode
    ? commonTones(state.previousMode, state.mode)
    : commonTones(state.mode, state.mode).slice(0, 4)
  const pedals = extractPedalCandidates(state.direction)

  return (
    <div
      className="al-theory-strip"
      data-testid="theory-strip"
      {...infoProps(
        'Theory strip',
        'Living modal gravity driven by the active Astra album direction. Switch modes, toggle Live Chords, cycle the bass pedal, apply one-click intents, mutate, or open the Theory push-pop pane.',
      )}
    >
      <button
        type="button"
        className={`al-theory-strip__chip ${paneOpen ? 'al-theory-strip__chip--on' : ''}`}
        onClick={onTogglePane}
        data-testid="theory-strip-album"
        {...infoProps(
          'Active album direction',
          `Open or close the Theory navigation pane for ${state.direction.album}.`,
        )}
      >
        <span>{state.direction.album.replace(/\s*-\s*Thomas Newman$/i, '')}</span>
      </button>

      <select
        aria-label="Active mode"
        className="al-theory-field"
        style={{ height: 22, minHeight: 22, fontSize: 10, padding: '0 4px' }}
        value={currentModeValue}
        data-testid="theory-strip-mode"
        onChange={(event) => {
          const [rootStr, scale] = event.target.value.split(':')
          const root = Number(rootStr)
          if (Number.isInteger(root) && scale) {
            onSelectMode({ root, scale: scale as ScaleLock['scale'] })
          }
        }}
        {...infoProps(
          'Modal gravity',
          'Pick a mode from the active Astra direction typical_modes. Live chords and ScaleLock snap immediately.',
        )}
      >
        {!hasCurrentInOptions && (
          <option value={currentModeValue}>{formatModeLabel(state.mode)}</option>
        )}
        {modeOptions.map((opt) => (
          <option key={`${opt.root}:${opt.scale}`} value={`${opt.root}:${opt.scale}`}>
            {opt.label}
          </option>
        ))}
      </select>

      <button
        type="button"
        className={`al-theory-strip__chip ${chordsPlaying ? 'al-theory-strip__chip--on' : ''}`}
        onClick={onToggleChordsPlaying}
        data-testid="theory-strip-chords"
        {...infoProps(
          'Live Chords',
          chordsPlaying
            ? 'Live modal chords are playing through the Keys instrument. Click to stop.'
            : 'Start live modal chords through the Keys instrument so mode shifts and progressions sound immediately.',
        )}
      >
        Chords {chordsPlaying ? 'On' : 'Off'}
      </button>

      <button
        type="button"
        className="al-theory-strip__chip"
        onClick={onCyclePedal}
        data-testid="theory-strip-pedal"
        {...infoProps(
          'Bass pedal',
          `Current tonal pedal: ${pitchClassName(state.pedalPc)}. Press to cycle through ${pedals.map(pitchClassName).join(', ')}.`,
        )}
      >
        Pedal {pitchClassName(state.pedalPc)}
      </button>

      <span className="flex items-center gap-1" data-testid="theory-strip-common-tones">
        <span className="text-al-dim" style={{ fontSize: 9 }}>
          {state.previousMode ? 'Shared' : 'Anchor'}
        </span>
        {shared.map((pc) => (
          <span key={pc} className="al-theory-pill al-theory-pill--shared">
            {pitchClassName(pc)}
          </span>
        ))}
      </span>

      <span className="al-theory-pill" data-testid="theory-strip-rhythm">
        {state.direction.harmonic_rhythm_bars}b
      </span>

      <button
        type="button"
        className={`al-theory-strip__chip ${state.density === 'sparse' ? 'al-theory-strip__chip--on' : ''}`}
        onClick={() => onApplyIntent({ density: 'sparse' })}
        data-testid="theory-strip-sparse"
        {...infoProps('Sparse intent', 'Thin to bed, keys, bass, and atmosphere with generous negative space.')}
      >
        Sparse
      </button>
      <button
        type="button"
        className={`al-theory-strip__chip ${state.density === 'normal' ? 'al-theory-strip__chip--on' : ''}`}
        onClick={() => onApplyIntent({ density: 'normal' })}
        data-testid="theory-strip-normal"
        {...infoProps('Normal intent', 'Open the core orchestral layers while holding percussion restrained.')}
      >
        Normal
      </button>
      <button
        type="button"
        className={`al-theory-strip__chip ${state.density === 'thick' ? 'al-theory-strip__chip--on' : ''}`}
        onClick={() => onApplyIntent({ density: 'thick' })}
        data-testid="theory-strip-thick"
        {...infoProps('Thick intent', 'Bring all seven role layers in smoothly without a backbeat.')}
      >
        Thick
      </button>
      <button
        type="button"
        className={`al-theory-strip__chip ${state.mood === 'darker' ? 'al-theory-strip__chip--on' : ''}`}
        onClick={() => onApplyIntent({ mood: 'darker' })}
        data-testid="theory-strip-darker"
        {...infoProps('Darker intent', 'Close tone slightly, deepen space, and gravitate toward minor/Phrygian/Dorian.')}
      >
        Darker
      </button>
      <button
        type="button"
        className={`al-theory-strip__chip ${state.mood === 'warmer' ? 'al-theory-strip__chip--on' : ''}`}
        onClick={() => onApplyIntent({ mood: 'warmer' })}
        data-testid="theory-strip-warmer"
        {...infoProps('Warmer intent', 'Lift tone and bed/keys warmth toward Lydian/major/Mixolydian.')}
      >
        Warmer
      </button>
      <button
        type="button"
        className={`al-theory-strip__chip ${state.motion === 'drift' ? 'al-theory-strip__chip--on' : ''}`}
        onClick={() => onApplyIntent({ motion: 'drift' })}
        data-testid="theory-strip-drift"
        {...infoProps('Drift intent', 'Enable chord drift and shift the bass pedal to the next anchor candidate.')}
      >
        Drift
      </button>

      <button
        type="button"
        className="al-theory-btn al-theory-btn--primary"
        onClick={onMutateAccept}
        data-testid="theory-strip-mutate"
        {...infoProps('Mutate', 'Apply the top legal mutation proposed from the active Astra direction.')}
      >
        Mutate
      </button>

      <button
        type="button"
        className="al-theory-strip__chip"
        style={{ marginLeft: 'auto' }}
        onClick={onTogglePane}
        aria-expanded={paneOpen}
        data-testid="theory-strip-toggle"
        {...infoProps(
          'Theory pane',
          paneOpen
            ? 'Close the right-hand Theory push-pop navigation pane.'
            : 'Open the right-hand Theory push-pop navigation pane (Shift+T).',
        )}
      >
        Theory {paneOpen ? '×' : '›'}
      </button>
    </div>
  )
}
