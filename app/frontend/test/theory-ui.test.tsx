// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { createInitialTheoryState, parseAstraDirection } from '@/audio/theory-direction'
import { THEORY_PRESETS } from '@/audio/theory-presets'
import TheoryNavPane from '@/pages/live/theory-nav-pane'
import TheoryStrip from '@/pages/live/theory-strip'

import { undescribedControls } from './info-coverage'

function sampleState() {
  const doc = parseAstraDirection(THEORY_PRESETS[0]!.raw, 'road-to-perdition')
  return createInitialTheoryState(doc)
}

const ALL_ACTIVE = {
  bed: true,
  keys: true,
  pluck: true,
  lead: true,
  bass: true,
  perc: false,
  atmosphere: true,
}

const DEFAULT_DIALS = { energy: 100, space: 50, tone: 50 }

describe('TheoryStrip and TheoryNavPane', () => {
  afterEach(cleanup)

  it('renders TheoryStrip with info entries on every control and live chords toggle', () => {
    const state = sampleState()
    const onSelectMode = vi.fn()
    const onApplyIntent = vi.fn()
    const onMutateAccept = vi.fn()
    const onToggleChordsPlaying = vi.fn()
    const { container } = render(
      <TheoryStrip
        state={state}
        paneOpen={false}
        chordsPlaying={false}
        onToggleChordsPlaying={onToggleChordsPlaying}
        onTogglePane={vi.fn()}
        onSelectMode={onSelectMode}
        onCyclePedal={vi.fn()}
        onApplyIntent={onApplyIntent}
        onMutateAccept={onMutateAccept}
      />,
    )
    expect(undescribedControls(container)).toEqual([])
    fireEvent.click(screen.getByTestId('theory-strip-chords'))
    expect(onToggleChordsPlaying).toHaveBeenCalledTimes(1)
    fireEvent.click(screen.getByTestId('theory-strip-darker'))
    expect(onApplyIntent).toHaveBeenCalledWith({ mood: 'darker' })
    fireEvent.click(screen.getByTestId('theory-strip-mutate'))
    expect(onMutateAccept).toHaveBeenCalledTimes(1)
  })

  it('shows Start Live Demo and clickable preset buttons when no direction is active', () => {
    const onStartDemo = vi.fn()
    const onLoadPreset = vi.fn()
    const { container } = render(
      <TheoryNavPane
        open
        state={null}
        seed={7}
        dials={DEFAULT_DIALS}
        chordsPlaying={false}
        sounds={[]}
        roleActive={ALL_ACTIVE}
        onClose={vi.fn()}
        onStartDemo={onStartDemo}
        onToggleChordsPlaying={vi.fn()}
        onResetMix={vi.fn()}
        onLoadPreset={onLoadPreset}
        onFitPieceKey={vi.fn()}
        onRestoreAlbumKey={vi.fn()}
        onImportDirection={vi.fn()}
        onClearDirection={vi.fn()}
        onSelectMode={vi.fn()}
        onSelectPedal={vi.fn()}
        onToggleSoftConstraint={vi.fn()}
        onToggleRoleActive={vi.fn()}
        onIsolateRole={vi.fn()}
        onAssignSoundRole={vi.fn()}
        onUpdateRoleSetting={vi.fn()}
        onApplyIntent={vi.fn()}
        onAcceptMutation={vi.fn()}
        onRejectMutation={vi.fn()}
        onNextMutation={vi.fn()}
        onApplyProgression={vi.fn()}
        onProposeRoleGhost={vi.fn()}
      />,
    )
    expect(undescribedControls(container)).toEqual([])
    fireEvent.click(screen.getByTestId('theory-start-demo'))
    expect(onStartDemo).toHaveBeenCalledTimes(1)
    fireEvent.click(screen.getByTestId('theory-preset-btn-wall-e'))
    expect(onLoadPreset).toHaveBeenCalledWith('wall-e')
  })

  it('supports push-pop navigation, ghost proposals, KONTRA mint button, and Esc', () => {
    const state = sampleState()
    const onApplyIntent = vi.fn()
    const onAcceptMutation = vi.fn()
    const onAssignSoundRole = vi.fn()
    const onResetMix = vi.fn()
    const onToggleChordsPlaying = vi.fn()
    const onProposeRoleGhost = vi.fn()

    const { container } = render(
      <TheoryNavPane
        open
        state={state}
        seed={7}
        dials={{ energy: 76, space: 64, tone: 32 }}
        chordsPlaying
        sounds={[
          { sampleId: 1, name: '01_Bed_ChamberStrings.wav', role: 'bed', isIn: true },
          { sampleId: 2, name: '03_Pluck_HearthHollow.wav', role: 'pluck', isIn: true },
        ]}
        roleActive={ALL_ACTIVE}
        onClose={vi.fn()}
        onStartDemo={vi.fn()}
        onToggleChordsPlaying={onToggleChordsPlaying}
        onResetMix={onResetMix}
        onLoadPreset={vi.fn()}
        onFitPieceKey={vi.fn()}
        onRestoreAlbumKey={vi.fn()}
        onImportDirection={vi.fn()}
        onClearDirection={vi.fn()}
        onSelectMode={vi.fn()}
        onSelectPedal={vi.fn()}
        onToggleSoftConstraint={vi.fn()}
        onToggleRoleActive={vi.fn()}
        onIsolateRole={vi.fn()}
        onAssignSoundRole={onAssignSoundRole}
        onUpdateRoleSetting={vi.fn()}
        onApplyIntent={onApplyIntent}
        onAcceptMutation={onAcceptMutation}
        onRejectMutation={vi.fn()}
        onNextMutation={vi.fn()}
        onApplyProgression={vi.fn()}
        onProposeRoleGhost={onProposeRoleGhost}
      />,
    )

    // Root state + live readout
    expect(screen.getByTestId('theory-page-root').className).toContain('--top')
    expect(screen.getByTestId('theory-dials-readout').textContent).toContain('Energy 76%')
    expect(screen.getByTestId('theory-live-chords-toggle').textContent).toContain('On')
    expect(screen.getByTestId('theory-sync-harness')).toBeTruthy()
    expect(undescribedControls(container)).toEqual([])

    fireEvent.click(screen.getByTestId('theory-reset-mix'))
    expect(onResetMix).toHaveBeenCalledTimes(1)

    // Push role:bed
    fireEvent.click(screen.getByTestId('theory-role-open-bed'))
    expect(screen.getByTestId('theory-page-role-bed').className).toContain('--top')
    expect(screen.getByTestId('theory-page-root').className).toContain('--under')
    expect(undescribedControls(container)).toEqual([])

    // Reassign sound role + propose ghost stroke + mint button
    fireEvent.change(screen.getByTestId('theory-sound-role-1'), { target: { value: 'atmosphere' } })
    expect(onAssignSoundRole).toHaveBeenCalledWith(1, 'atmosphere')
    fireEvent.click(screen.getByTestId('theory-detail-propose-ghost'))
    expect(onProposeRoleGhost).toHaveBeenCalledWith('bed')
    expect(screen.getByTestId('theory-detail-mint-kontra')).toBeTruthy()

    // Pop via Esc
    fireEvent.keyDown(window, { key: 'Escape' })
    expect(screen.getByTestId('theory-page-root').className).toContain('--top')

    // Push direction & back button
    fireEvent.click(screen.getByTestId('theory-open-direction'))
    expect(screen.getByTestId('theory-page-direction').className).toContain('--top')
    expect(undescribedControls(container)).toEqual([])
    fireEvent.click(screen.getByTestId('theory-direction-back'))
    expect(screen.getByTestId('theory-page-root').className).toContain('--top')

    // Push mutations & back button
    fireEvent.click(screen.getByTestId('theory-open-mutations'))
    expect(screen.getByTestId('theory-page-mutations').className).toContain('--top')
    expect(undescribedControls(container)).toEqual([])
    fireEvent.click(screen.getByTestId('theory-mutations-back'))
    expect(screen.getByTestId('theory-page-root').className).toContain('--top')

    // Submit intent phrase & accept top mutation + ghost
    fireEvent.change(screen.getByTestId('theory-intent-input'), {
      target: { value: 'thicken the bed' },
    })
    fireEvent.click(screen.getByTestId('theory-intent-apply'))
    expect(onApplyIntent).toHaveBeenCalledWith({ phrase: 'thicken the bed' })
    fireEvent.click(screen.getByTestId('theory-mutation-accept'))
    expect(onAcceptMutation).toHaveBeenCalledTimes(1)
    fireEvent.click(screen.getByTestId('theory-mutation-ghost'))
    expect(onProposeRoleGhost).toHaveBeenCalledTimes(2)
  })
})
