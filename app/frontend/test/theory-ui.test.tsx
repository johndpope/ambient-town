// @vitest-environment jsdom

import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'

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

describe('TheoryStrip and TheoryNavPane', () => {
  it('renders TheoryStrip with info entries on every control', () => {
    const state = sampleState()
    const onSelectMode = vi.fn()
    const onApplyIntent = vi.fn()
    const onMutateAccept = vi.fn()
    const { container } = render(
      <TheoryStrip
        state={state}
        paneOpen={false}
        onTogglePane={vi.fn()}
        onSelectMode={onSelectMode}
        onCyclePedal={vi.fn()}
        onApplyIntent={onApplyIntent}
        onMutateAccept={onMutateAccept}
      />,
    )
    expect(undescribedControls(container)).toEqual([])
    fireEvent.click(screen.getByTestId('theory-strip-darker'))
    expect(onApplyIntent).toHaveBeenCalledWith({ mood: 'darker' })
    fireEvent.click(screen.getByTestId('theory-strip-mutate'))
    expect(onMutateAccept).toHaveBeenCalledTimes(1)
  })

  it('supports push-pop navigation across root, role detail, direction, mutations, and Esc', () => {
    const state = sampleState()
    const onApplyIntent = vi.fn()
    const onAcceptMutation = vi.fn()
    const onAssignSoundRole = vi.fn()

    const { container } = render(
      <TheoryNavPane
        open
        state={state}
        seed={7}
        sounds={[
          { sampleId: 1, name: '01_Bed_ChamberStrings.wav', role: 'bed', isIn: true },
          { sampleId: 2, name: '03_Pluck_HearthHollow.wav', role: 'pluck', isIn: true },
        ]}
        roleActive={ALL_ACTIVE}
        onClose={vi.fn()}
        onLoadPreset={vi.fn()}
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
      />,
    )

    // Root state
    expect(screen.getByTestId('theory-page-root').className).toContain('--top')
    expect(undescribedControls(container)).toEqual([])

    // Push role:bed
    fireEvent.click(screen.getByTestId('theory-role-open-bed'))
    expect(screen.getByTestId('theory-page-role-bed').className).toContain('--top')
    expect(screen.getByTestId('theory-page-root').className).toContain('--under')
    expect(undescribedControls(container)).toEqual([])

    // Reassign sound role
    fireEvent.change(screen.getByTestId('theory-sound-role-1'), { target: { value: 'atmosphere' } })
    expect(onAssignSoundRole).toHaveBeenCalledWith(1, 'atmosphere')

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

    // Submit intent phrase & accept top mutation
    fireEvent.change(screen.getByTestId('theory-intent-input'), {
      target: { value: 'thicken the bed' },
    })
    fireEvent.click(screen.getByTestId('theory-intent-apply'))
    expect(onApplyIntent).toHaveBeenCalledWith({ phrase: 'thicken the bed' })
    fireEvent.click(screen.getByTestId('theory-mutation-accept'))
    expect(onAcceptMutation).toHaveBeenCalledTimes(1)
  })
})
