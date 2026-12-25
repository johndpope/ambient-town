// @vitest-environment jsdom
//
// Find: the list of everything the app does. What it shows as letters are
// typed, how the keys move the lit row and do it, what a place says, and that
// no key typed in it reaches the page's shortcuts.
//
// Lives outside `pages/`: the Inertia page glob bundles every `.tsx` there as
// a page, and `entrypoints/` files are Vite entries.

import { resolveInfo } from '@kieranklaassen/live-mix/react'
import { cleanup, fireEvent, render, renderHook, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { PLACE } from '@/lib/place'
import CommandPalette from '@/pages/live/command-palette'
import { shortcutLabel, type ShortcutAction } from '@/pages/live/keymap'
import {
  palettePlaces,
  searchPalette,
  shortcutCommands,
  type PaletteAsk,
  type PaletteCommand,
  type PalettePlace,
} from '@/pages/live/palette'
import { useLiveShortcuts } from '@/pages/live/use-live-shortcuts'
import {
  TEMPO_TYPED,
  tempoAnswer,
  typedTempo,
  usePaletteCommands,
  type PaletteActions,
} from '@/pages/live/use-palette-commands'

import { undescribedControls } from './info-coverage'

afterEach(() => {
  cleanup()
  document.body.replaceChildren()
})

const PLACES: PalettePlace[] = [
  {
    action: 'Fade a stroke in and out',
    where: 'Stroke corners, the two fade knobs; paint toolbar, Fade in and Fade out with a stroke selected',
    group: 'Strokes',
  },
  { action: 'Set the tempo', where: 'Header, BPM', group: 'Transport and history' },
]

function commands(run: (id: string) => void = () => {}): PaletteCommand[] {
  return [
    { id: 'play', title: 'Play or stop', group: 'Transport', keys: 'Space', run: () => run('play') },
    { id: 'loop', title: 'Loop on or off', group: 'Transport', keys: 'Mod+L', run: () => run('loop') },
    { id: 'zoom', title: 'Zoom in', group: 'View', keys: '+', run: () => run('zoom') },
    { id: 'graphite', title: 'Theme: graphite', group: 'Colour scheme', run: () => run('graphite') },
    { id: 'mute', title: 'Mute the selected stroke', group: 'Editing', disabled: true, run: () => run('mute') },
  ]
}

function open(list: PaletteCommand[] = commands(), places: PalettePlace[] = PLACES) {
  const onClose = vi.fn()
  const view = render(<CommandPalette open onClose={onClose} commands={list} places={places} />)
  return { ...view, onClose }
}

const field = () => screen.getByTestId<HTMLInputElement>('command-palette-input')
const rows = () => screen.queryAllByTestId('command-palette-row')
const lit = () => rows().filter((row) => row.getAttribute('aria-selected') === 'true')
const type = (text: string) => fireEvent.change(field(), { target: { value: text } })
const press = (key: string) => fireEvent.keyDown(field(), { key })
const titleOf = (row: HTMLElement) => row.querySelector('.al-palette__t')?.textContent

describe('CommandPalette', () => {
  it('shows nothing while shut', () => {
    render(<CommandPalette open={false} onClose={() => {}} commands={commands()} places={PLACES} />)
    expect(screen.queryByTestId('command-palette')).toBeNull()
    expect(screen.queryByTestId('command-palette-backdrop')).toBeNull()
  })

  it('opens with the typing in its field, the commands in their order and the first one lit', () => {
    const { container } = open()
    expect(document.activeElement).toBe(field())
    expect(rows().map(titleOf)).toEqual([
      'Play or stop',
      'Loop on or off',
      'Zoom in',
      'Theme: graphite',
      'Mute the selected stroke',
    ])
    expect(rows().every((row) => row.dataset.kind === 'command')).toBe(true)
    expect(lit().map(titleOf)).toEqual(['Play or stop'])
    expect(screen.getByTestId('command-palette-foot').textContent).toBe('5 of 7 shown. Enter does the lit one.')
    expect(undescribedControls(container)).toEqual([])
  })

  it('is a dialog with a field that names the lit row of its list', () => {
    open()
    const dialog = screen.getByTestId('command-palette')
    expect(dialog.getAttribute('role')).toBe('dialog')
    expect(dialog.getAttribute('aria-label')).toBe('Find')
    expect(field().getAttribute('role')).toBe('combobox')
    const list = screen.getByRole('listbox')
    expect(field().getAttribute('aria-controls')).toBe(list.id)
    expect(rows().every((row) => row.getAttribute('role') === 'option' && row.parentElement === list)).toBe(true)
    expect(field().getAttribute('aria-activedescendant')).toBe(rows()[0].id)
    press('ArrowDown')
    expect(field().getAttribute('aria-activedescendant')).toBe(rows()[1].id)
  })

  it('prints a command\'s group and its keys as the platform has them', () => {
    open()
    const [, loop, , theme] = rows()
    expect(loop.querySelector('.al-palette__w')?.textContent).toBe('Transport')
    expect(loop.querySelector('kbd')?.textContent).toBe(shortcutLabel('loop.toggle'))
    expect(theme.querySelector('.al-palette__w')?.textContent).toBe('Colour scheme')
    expect(theme.querySelector('kbd')).toBeNull()
  })

  it('narrows as letters are typed, commands above places, and lights the first again', () => {
    const { container } = open()
    press('ArrowDown')
    type('o')
    expect(rows().map(titleOf)).toEqual(['Play or stop', 'Loop on or off', 'Fade a stroke in and out'])
    expect(rows().map((row) => row.dataset.kind)).toEqual(['command', 'command', 'place'])
    expect(lit().map(titleOf)).toEqual(['Play or stop'])
    expect(screen.getByTestId('command-palette-foot').textContent).toBe('3 of 7 shown. Enter does the lit one.')
    expect(undescribedControls(container)).toEqual([])

    type('nothing like it')
    expect(rows()).toEqual([])
    expect(field().getAttribute('aria-activedescendant')).toBeNull()
    expect(screen.getByTestId('command-palette-foot').textContent).toBe('Nothing by that name.')
    expect(undescribedControls(container)).toEqual([])
  })

  it('moves the lit row with the arrows, Home, End and the page keys, and stops at the ends', () => {
    const many = Array.from({ length: 30 }, (_, index) => ({
      id: `c${index}`,
      title: `Thing ${index}`,
      group: 'Test',
      run: () => {},
    }))
    open(many, [])
    const at = () => rows().indexOf(lit()[0])
    press('ArrowUp')
    expect(at()).toBe(0)
    press('ArrowDown')
    press('ArrowDown')
    expect(at()).toBe(2)
    press('ArrowUp')
    expect(at()).toBe(1)
    press('PageDown')
    expect(at()).toBe(11)
    press('End')
    expect(at()).toBe(29)
    press('ArrowDown')
    press('PageDown')
    expect(at()).toBe(29)
    press('PageUp')
    expect(at()).toBe(19)
    press('Home')
    expect(at()).toBe(0)
    expect(lit()).toHaveLength(1)
  })

  it('leaves the keys that walk the list to the field with a modifier held: Shift+Home selects what was typed', () => {
    open()
    type('loop')
    const at = () => rows().indexOf(lit()[0])
    press('ArrowDown')
    const was = at()
    for (const key of ['Home', 'End', 'ArrowUp', 'ArrowDown', 'PageUp', 'PageDown']) {
      // Not kept from the field, and the lit row stays where it is.
      expect(fireEvent.keyDown(field(), { key, shiftKey: true }), `Shift+${key}`).toBe(true)
      expect(fireEvent.keyDown(field(), { key, altKey: true }), `Alt+${key}`).toBe(true)
      expect(fireEvent.keyDown(field(), { key, ctrlKey: true }), `Ctrl+${key}`).toBe(true)
      expect(fireEvent.keyDown(field(), { key, metaKey: true }), `Cmd+${key}`).toBe(true)
    }
    expect(at()).toBe(was)
    // Bare, they are the list's as before.
    expect(press('Home')).toBe(false)
    expect(at()).toBe(0)
  })

  it('keeps the lit row in view', () => {
    const scrolled: string[] = []
    const before = Element.prototype.scrollIntoView
    Element.prototype.scrollIntoView = function (this: Element) {
      scrolled.push(this.id)
    }
    try {
      open()
      press('ArrowDown')
      expect(scrolled.at(-1)).toBe(rows()[1].id)
    } finally {
      Element.prototype.scrollIntoView = before
    }
  })

  it('does the lit command on Enter and closes', () => {
    const run = vi.fn()
    const { onClose } = open(commands(run))
    type('theme')
    press('Enter')
    expect(run.mock.calls).toEqual([['graphite']])
    expect(onClose).toHaveBeenCalledTimes(1)
  })

  it('keeps the light on its row when the list is made again under it, so Enter does the row that was lit', () => {
    const run = vi.fn()
    const merge = (into: string): PaletteCommand => ({
      id: `mix.merge.1.${into}`,
      title: `Merge Rain into ${into}`,
      group: 'Mix',
      run: () => run(`merge into ${into}`),
    })
    const split: PaletteCommand = { id: 'mix.split.2', title: 'Split Sea off Wind', group: 'Mix', run: () => run('split') }
    const { rerender, onClose } = open([merge('Sea'), merge('Wind')], [])
    press('ArrowDown')
    expect(lit().map(titleOf)).toEqual(['Merge Rain into Wind'])
    // An agent merges Sea into Wind while Find is open: one row goes, the lit one moves up, another comes under it.
    rerender(<CommandPalette open onClose={onClose} commands={[merge('Wind'), split]} places={[]} />)
    expect(lit().map(titleOf)).toEqual(['Merge Rain into Wind'])
    // The arrows go on from where the row now is.
    press('ArrowDown')
    expect(lit().map(titleOf)).toEqual(['Split Sea off Wind'])
    press('ArrowUp')
    press('Enter')
    expect(run.mock.calls).toEqual([['merge into Wind']])

    // A lit row that is no longer there leaves the light at its place in the list.
    cleanup()
    const again = open([merge('Sea'), merge('Wind')], [])
    press('ArrowDown')
    again.rerender(<CommandPalette open onClose={again.onClose} commands={[merge('Sea'), split]} places={[]} />)
    expect(lit().map(titleOf)).toEqual(['Split Sea off Wind'])
  })

  it('lights the agent’s row when it comes to lead a list made again under the same words, so Enter sends them', () => {
    const send = vi.fn()
    const ask = (held: string | null): PaletteAsk => ({ held, send })
    const kinds = (list: HTMLElement[]) => list.map((row) => row.getAttribute('data-kind'))
    const { rerender } = render(
      <CommandPalette open onClose={() => {}} commands={commands()} places={PLACES} ask={ask('The agent is still at work on what you asked last.')} />,
    )
    // Words that find a place and no command; the agent is at work, so its row is last and the place is lit.
    type('fade')
    expect(kinds(rows())).toEqual(['place', 'ask'])
    expect(kinds(lit())).toEqual(['place'])
    // The agent is done: its row leads now, and is lit as the row that leads is. The light does not go with the place.
    rerender(<CommandPalette open onClose={() => {}} commands={commands()} places={PLACES} ask={ask(null)} />)
    expect(kinds(rows())).toEqual(['ask', 'place'])
    expect(kinds(lit())).toEqual(['ask'])
    press('Enter')
    expect(send.mock.calls).toEqual([['fade']])
  })

  it('does nothing on an Enter that is still held from the press that opened the list, and one command for one held on it', () => {
    const run = vi.fn()
    const { onClose } = open(commands(run))
    // Enter held on the Find cell: what comes to the field is that press still. Kept from the browser, and no command is done:
    // the first row would be done, the list close, the cell under the key open it again, and the next one do the row again.
    expect(fireEvent.keyDown(field(), { key: 'Enter', repeat: true })).toBe(false)
    expect(fireEvent.keyDown(field(), { key: 'Enter', repeat: true })).toBe(false)
    expect(run).not.toHaveBeenCalled()
    expect(onClose).not.toHaveBeenCalled()
    // With the modifier it is the same: nothing goes to the agent for a key that is only still down.
    expect(fireEvent.keyDown(field(), { key: 'Enter', ctrlKey: true, repeat: true })).toBe(false)
    expect(onClose).not.toHaveBeenCalled()
    press('Enter')
    fireEvent.keyDown(field(), { key: 'Enter', repeat: true })
    expect(run.mock.calls).toEqual([['play']])
    expect(onClose).toHaveBeenCalledTimes(1)
  })

  it('does a command that is pressed, and leaves the typing in the field', () => {
    const run = vi.fn()
    const { onClose } = open(commands(run))
    // The press does not take the focus out of the field.
    expect(fireEvent.mouseDown(rows()[2])).toBe(false)
    fireEvent.click(rows()[2])
    expect(run.mock.calls).toEqual([['zoom']])
    expect(onClose).toHaveBeenCalledTimes(1)
  })

  it('leaves alone a command there is nothing for', () => {
    const run = vi.fn()
    const { onClose } = open(commands(run))
    type('mute')
    expect(lit()[0].getAttribute('aria-disabled')).toBe('true')
    press('Enter')
    fireEvent.click(rows()[0])
    expect(run).not.toHaveBeenCalled()
    expect(onClose).not.toHaveBeenCalled()
    expect(resolveInfo(rows()[0], document.body)?.text).toContain('nothing for this to work on')
  })

  it('writes the name of a command that wants a number in the field, and stays open for the number', () => {
    const run = vi.fn()
    const set = vi.fn()
    const level: PaletteCommand = {
      id: 'level',
      title: 'Level: 5',
      group: 'Mixer',
      fill: 'level ',
      typed: (query) => {
        const found = /^level (\d+)$/.exec(query.trim())
        return found ? { title: `Set the level to ${found[1]}`, run: () => set(Number(found[1])) } : null
      },
      run,
    }
    const { onClose, container } = open([...commands(), level])
    type('lev')
    expect(lit().map(titleOf)).toEqual(['Level: 5'])
    expect(screen.getByTestId('command-palette-foot').textContent).toBe(
      '1 of 8 shown. Enter writes the lit one in the field, for its number.',
    )
    expect(resolveInfo(lit()[0], document.body)?.text).toContain('Enter or a press writes its name in the field')
    press('Enter')
    // Nothing was done and the list is still there, with the name typed.
    expect(run).not.toHaveBeenCalled()
    expect(onClose).not.toHaveBeenCalled()
    expect(field().value).toBe('level ')
    type('level 7')
    expect(lit().map(titleOf)).toEqual(['Set the level to 7'])
    expect(screen.getByTestId('command-palette-foot').textContent).toBe('1 of 8 shown. Enter does the lit one.')
    expect(undescribedControls(container)).toEqual([])
    press('Enter')
    expect(set).toHaveBeenCalledWith(7)
    expect(onClose).toHaveBeenCalledTimes(1)
  })

  it('says where a place is done, whole once it is lit, and Enter does nothing to it', () => {
    const run = vi.fn()
    const { onClose, container } = open(commands(run))
    type('fade')
    const [row] = rows()
    expect(row.dataset.kind).toBe('place')
    expect(titleOf(row)).toBe('Fade a stroke in and out')
    expect(row.querySelector('.al-palette__w')?.textContent).toBe(PLACES[0].where)
    // Lit, the row is opened out: its text wraps instead of being cut.
    expect(row.className).toContain('al-palette__row--open')
    expect(screen.getByTestId('command-palette-foot').textContent).toBe(
      '1 of 7 shown. The lit one is done where its row says.',
    )
    press('Enter')
    expect(run).not.toHaveBeenCalled()
    expect(onClose).not.toHaveBeenCalled()
    expect(resolveInfo(row, document.body)).toMatchObject({ title: 'Where it is done' })
    expect(undescribedControls(container)).toEqual([])
  })

  it('lights a place that is pressed, and only the lit one is opened out', () => {
    const { onClose } = open()
    type('t')
    const places = () => rows().filter((row) => row.dataset.kind === 'place')
    expect(places()).toHaveLength(2)
    expect(places().some((row) => row.className.includes('al-palette__row--open'))).toBe(false)
    fireEvent.click(places()[1])
    expect(lit()).toEqual([places()[1]])
    expect(places().map((row) => row.className.includes('al-palette__row--open'))).toEqual([false, true])
    expect(onClose).not.toHaveBeenCalled()
  })

  it('finds nothing, and Enter does nothing, for a mark typed alone', () => {
    const run = vi.fn()
    const { onClose } = open(commands(run))
    type('?')
    expect(rows()).toEqual([])
    expect(screen.getByTestId('command-palette-foot').textContent).toBe('Nothing by that name.')
    press('Enter')
    expect(run).not.toHaveBeenCalled()
    expect(onClose).not.toHaveBeenCalled()
  })

  it('closes on Esc and on a press of the page behind, and not on a press inside', () => {
    const { onClose } = open()
    fireEvent.mouseDown(screen.getByTestId('command-palette'))
    expect(onClose).not.toHaveBeenCalled()
    press('Escape')
    expect(onClose).toHaveBeenCalledTimes(1)
    fireEvent.mouseDown(screen.getByTestId('command-palette-backdrop'))
    expect(onClose).toHaveBeenCalledTimes(2)
  })

  it('closes on its own key pressed again, and keeps that key from the browser', () => {
    const { onClose } = open()
    expect(fireEvent.keyDown(field(), { key: 'k', code: 'KeyK', ctrlKey: true })).toBe(false)
    expect(fireEvent.keyDown(field(), { key: 'k', code: 'KeyK', metaKey: true })).toBe(false)
    expect(onClose).toHaveBeenCalledTimes(2)
    // A letter typed is a letter.
    expect(fireEvent.keyDown(field(), { key: 'k', code: 'KeyK' })).toBe(true)
    expect(onClose).toHaveBeenCalledTimes(2)
  })

  it('gives the focus back to what had it when it closes', () => {
    const cell = document.createElement('button')
    document.body.append(cell)
    cell.focus()
    const { rerender } = open()
    expect(document.activeElement).toBe(field())
    rerender(<CommandPalette open={false} onClose={() => {}} commands={commands()} places={PLACES} />)
    expect(document.activeElement).toBe(cell)
  })

  it('forgets what was typed once it is shut', () => {
    const { rerender } = open()
    type('zoom')
    rerender(<CommandPalette open={false} onClose={() => {}} commands={commands()} places={PLACES} />)
    rerender(<CommandPalette open onClose={() => {}} commands={commands()} places={PLACES} />)
    expect(field().value).toBe('')
    expect(rows()).toHaveLength(5)
  })

  it('keeps every key typed in it from the page\'s shortcuts', () => {
    const actions: ShortcutAction[] = []
    renderHook(() =>
      useLiveShortcuts({ onAction: (action) => actions.push(action), overlayOpen: false, computerKeys: false }),
    )
    const { onClose } = open()
    for (const init of [
      { key: ' ', code: 'Space' },
      { key: 'Escape', code: 'Escape' },
      { key: 'ArrowDown', code: 'ArrowDown' },
      { key: 'F9', code: 'F9' },
      { key: 'l', code: 'KeyL', ctrlKey: true },
    ]) {
      fireEvent.keyDown(field(), init)
    }
    expect(actions).toEqual([])
    // Esc was the list's own.
    expect(onClose).toHaveBeenCalledTimes(1)
    // The same keys on the page are shortcuts.
    fireEvent.keyDown(document.body, { key: ' ', code: 'Space' })
    expect(actions).toEqual(['transport.spaceStop'])
  })

  it('has a sentence for the field, every row and the page behind, with the keys read off the keymap', () => {
    const { container } = open(shortcutCommands(() => {}), palettePlaces())
    expect(resolveInfo(field(), document.body)?.text).toContain(`Key: ${shortcutLabel('overlay.palette')}.`)
    expect(resolveInfo(screen.getByTestId('command-palette-backdrop'), document.body)?.text).toContain(
      `Key: ${shortcutLabel('overlay.dismiss')}.`,
    )
    const loop = rows().find((row) => titleOf(row) === 'Loop the selection, or the loop on or off')!
    expect(resolveInfo(loop, document.body)).toEqual({
      title: 'Loop the selection, or the loop on or off',
      text: `Enter or a press does this, and the list closes.\nKey: ${shortcutLabel('loop.toggle')}.`,
    })
    expect(undescribedControls(container)).toEqual([])
    type('a')
    expect(rows().some((row) => row.dataset.kind === 'place')).toBe(true)
    expect(undescribedControls(container)).toEqual([])
  })
})

describe('CommandPalette with a way to the agent', () => {
  function openWith(ask: PaletteAsk, list: PaletteCommand[] = commands()) {
    const onClose = vi.fn()
    const view = render(<CommandPalette open onClose={onClose} commands={list} places={PLACES} ask={ask} />)
    return { ...view, onClose }
  }
  const askRow = () => rows().find((row) => row.dataset.kind === 'ask')

  it('has no row for it until something is typed, and says in its field that words are taken', () => {
    const { container } = openWith({ held: null, send: vi.fn() })
    expect(askRow()).toBeUndefined()
    expect(field().placeholder).toBe('Find anything by name, or say what you want')
    expect(resolveInfo(field(), document.body)?.text).toContain('What no command does goes to the agent')
    type('   ')
    expect(askRow()).toBeUndefined()
    expect(rows()).toHaveLength(5)
    expect(undescribedControls(container)).toEqual([])
  })

  it('hands over what matches nothing on Enter, as typed, and closes', () => {
    const send = vi.fn()
    const { onClose, container } = openWith({ held: null, send })
    type('  make everything   darker ')
    expect(rows()).toHaveLength(1)
    expect(lit()).toEqual([askRow()])
    expect(titleOf(askRow()!)).toBe('Ask the agent: “make everything darker”')
    expect(askRow()!.querySelector('.al-palette__w')?.textContent).toBe('Agent')
    expect(askRow()!.getAttribute('aria-disabled')).toBeNull()
    expect(field().getAttribute('aria-activedescendant')).toBe(askRow()!.id)
    expect(resolveInfo(askRow()!, document.body)).toMatchObject({
      title: 'Ask the agent',
      text: expect.stringMatching(/^Hands what you typed to the agent.*The agent’s window stays as it is/s),
    })
    expect(undescribedControls(container)).toEqual([])
    press('Enter')
    expect(send.mock.calls).toEqual([['make everything darker']])
    expect(onClose).toHaveBeenCalledTimes(1)
  })

  it('hands over typing that holds no word a command could be named by, and does no command for it', () => {
    const send = vi.fn()
    const run = vi.fn()
    const { onClose } = openWith({ held: null, send }, commands(run))
    // A mark alone, and a sentence in another script: neither is nothing typed.
    for (const words of ['?', 'сделай всё тише']) {
      type(words)
      expect(rows().map((row) => row.dataset.kind), words).toEqual(['ask'])
      expect(lit(), words).toEqual([askRow()])
      expect(screen.getByTestId('command-palette-foot').textContent, words).toBe(
        'No command by that name. Enter hands the words to the agent.',
      )
    }
    press('Enter')
    expect(run).not.toHaveBeenCalled()
    expect(send.mock.calls).toEqual([['сделай всё тише']])
    expect(onClose).toHaveBeenCalledTimes(1)
  })

  it('hands over on a press of its row, with commands found before it', () => {
    const send = vi.fn()
    const run = vi.fn()
    const { onClose } = openWith({ held: null, send }, commands(run))
    type('zoom')
    expect(rows().map((row) => row.dataset.kind)).toEqual(['command', 'ask'])
    fireEvent.click(askRow()!)
    expect(send.mock.calls).toEqual([['zoom']])
    expect(run).not.toHaveBeenCalled()
    expect(onClose).toHaveBeenCalledTimes(1)
  })

  it('leads the list, lit, where only places have that name: Enter hands the words over, and a place is still read', () => {
    const send = vi.fn()
    const { onClose, container } = openWith({ held: null, send })
    // A sentence shares its words with a row that says where a thing is done.
    type('fade the stroke out')
    expect(rows().map((row) => row.dataset.kind)).toEqual(['ask', 'place'])
    expect(lit()).toEqual([askRow()])
    expect(askRow()!.querySelector('kbd')?.textContent).toBe('Enter')
    expect(screen.getByTestId('command-palette-foot').textContent).toBe(
      '1 of 7 shown. Enter hands the words to the agent.',
    )
    expect(undescribedControls(container)).toEqual([])
    // The place under it is opened out once it is lit, and Enter does nothing to it.
    press('ArrowDown')
    expect(rows()[1].className).toContain('al-palette__row--open')
    press('Enter')
    expect(send).not.toHaveBeenCalled()
    expect(onClose).not.toHaveBeenCalled()
    press('ArrowUp')
    press('Enter')
    expect(send.mock.calls).toEqual([['fade the stroke out']])
    expect(onClose).toHaveBeenCalledTimes(1)
  })

  it('keeps to the end of the list where the agent cannot be asked', () => {
    openWith({ held: 'This build runs without the agent’s model.', send: vi.fn() })
    type('fade the stroke out')
    expect(rows().map((row) => row.dataset.kind)).toEqual(['place', 'ask'])
    expect(lit()).toEqual([rows()[0]])
    expect(askRow()!.getAttribute('aria-disabled')).toBe('true')
    // Not lit, its reason is one line cut short; lit, it is read whole.
    expect(askRow()!.className).not.toContain('al-palette__row--open')
    press('End')
    expect(askRow()!.className).toContain('al-palette__row--open')
    // A lit row is one Enter does: this one is marked as where the arrows are, and not lit.
    expect(askRow()!.getAttribute('aria-selected')).toBe('true')
    expect(askRow()!.className).toContain('al-palette__row--at')
    expect(askRow()!.className).not.toContain('al-palette__row--on')
  })

  it('goes where something can be done about it when the agent is out of reach and there is such a place', () => {
    const send = vi.fn()
    const way = vi.fn()
    const { onClose } = openWith({
      held: 'The agent has no API key yet. Agent key, in Settings, takes one.',
      way: { label: 'Enter opens the settings', run: way },
      send,
    })
    type('make everything darker')
    expect(askRow()!.getAttribute('aria-disabled')).toBeNull()
    // Enter does something here, so the row is lit as any other.
    expect(askRow()!.className).toContain('al-palette__row--on')
    expect(askRow()!.querySelector('.al-palette__w')?.textContent).toBe(
      'The agent has no API key yet. Agent key, in Settings, takes one.',
    )
    expect(screen.getByTestId('command-palette-foot').textContent).toBe(
      'No command by that name. Enter opens the settings.',
    )
    expect(resolveInfo(askRow()!, document.body)?.text).toBe(
      'The agent has no API key yet. Agent key, in Settings, takes one.\nEnter opens the settings.',
    )
    press('Enter')
    expect(way).toHaveBeenCalledTimes(1)
    expect(send).not.toHaveBeenCalled()
    expect(onClose).toHaveBeenCalledTimes(1)
  })
})

describe('usePaletteCommands', () => {
  function actions(over: Partial<PaletteActions> = {}): PaletteActions {
    return {
      onShortcut: vi.fn(),
      onScheme: vi.fn(),
      onVibe: vi.fn(),
      onAge: vi.fn(),
      onRealign: vi.fn(),
      onBrushRows: vi.fn(),
      onReseed: vi.fn(),
      onExportPanel: vi.fn(),
      onUploadPanel: vi.fn(),
      onPublishPanel: vi.fn(),
      onAgent: vi.fn(),
      onStopAgent: vi.fn(),
      onFocus: vi.fn(),
      onDeal: vi.fn(),
      onScatter: vi.fn(),
      onNewInHand: vi.fn(),
      onStrokeChords: vi.fn(),
      onStrokeWay: vi.fn(),
      onStrokeStay: vi.fn(),
      soundInHand: 'Low drone',
      onSoundWindow: vi.fn(),
      onStripView: vi.fn(),
      bpm: 120,
      onTempo: vi.fn(),
      time: { by: 'time', signature: { beats: 4, unit: 4 }, grid: { step: '1/4', triplet: false, snap: true } },
      onTimeBase: vi.fn(),
      onSignature: vi.fn(),
      onGrid: vi.fn(),
      loopEnabled: true,
      braced: true,
      onLoopWhole: vi.fn(),
      strokeSelected: true,
      oneStrokeSelected: true,
      partSelected: true,
      agentBusy: true,
      ...over,
    }
  }
  const byTitle = (list: readonly PaletteCommand[], title: string) => list.find((entry) => entry.title === title)!

  it('lists the shortcuts, then each choice of the settings as a row of its own', () => {
    const { result } = renderHook(() => usePaletteCommands(actions()))
    const shortcuts = shortcutCommands(() => {})
    expect(result.current.slice(0, shortcuts.length).map((entry) => entry.id)).toEqual(
      shortcuts.map((entry) => entry.id),
    )
    expect(result.current.slice(shortcuts.length).map((entry) => entry.title)).toEqual([
      'Theme: graphite',
      'Theme: paper',
      'Theme: water',
      'Theme: dusk',
      'Theme: night',
      'Theme: sand',
      'Theme: groovebox',
      'Theme: chalk',
      'Theme: mist',
      'Theme: iris',
      'Effects and instruments: studio',
      'Effects and instruments: flat',
      'Tempo: 120 bpm',
      'Time based: read the piece in seconds',
      'BPM based: read the piece in bars and beats, on a grid',
      'Time signature: 4/4',
      'Grid: the piece is read by time, and has none',
      'Click: for a piece read by BPM',
      'Vibe: clean',
      'Vibe: tape',
      'Vibe: cassette',
      'Vibe: dust',
      'Vibe: radio',
      'Vibe: crunch',
      'Vibe: grit',
      'Vibe: fog',
      'Vibe: glass',
      'Age: never',
      'Age: 1 row a pass',
      'Age: 2 rows a pass',
      'Age: 4 rows a pass',
      'Repeats: every pass',
      'Repeats: 10 minutes',
      'Repeats: 1 hour',
      'Repeats: 8 hours',
      'Repeats: never',
      'Loop the whole piece',
      'New seed',
      'Brush size 1',
      'Brush size 2',
      'Brush size 3',
      'Brush size 4',
      'Show or hide the export panel',
      'Show or hide Publish in the export panel, where a piece is uploaded',
      `Show Publish for ${PLACE.name}`,
      'Show or hide the agent',
      'Stop the agent',
      'Focus mode on or off',
      'Deal the hand: five other sounds',
      'Scatter the hand onto the field',
      'New sound in the hand',
      'Chords of the selected stroke',
      'Way the selected stroke is played',
      'Stay: keep the selected stroke on the pass that sounds, or let it move',
      'Clean audio: cut the sudden loud parts out of the sound in hand',
      'Pull instrument: make an instrument of the notes in the sound in hand',
      'Show the mix in the bottom bar',
      'Show the chain in the bottom bar',
    ])
    expect(new Set(result.current.map((entry) => entry.id)).size).toBe(result.current.length)
    expect(new Set(result.current.map((entry) => entry.title)).size).toBe(result.current.length)
  })

  it('calls what the page handed over for each', () => {
    const page = actions()
    const { result } = renderHook(() => usePaletteCommands(page))
    const list = result.current
    byTitle(list, 'Loop the selection, or the loop on or off').run()
    byTitle(list, 'Theme: dusk').run()
    byTitle(list, 'Vibe: cassette').run()
    byTitle(list, 'Age: 2 rows a pass').run()
    byTitle(list, 'Repeats: 1 hour').run()
    byTitle(list, 'Loop the whole piece').run()
    byTitle(list, 'New seed').run()
    byTitle(list, 'Brush size 3').run()
    byTitle(list, 'Show or hide the export panel').run()
    byTitle(list, 'Show or hide Publish in the export panel, where a piece is uploaded').run()
    byTitle(list, `Show Publish for ${PLACE.name}`).run()
    byTitle(list, 'Show or hide the agent').run()
    byTitle(list, 'Stop the agent').run()
    byTitle(list, 'Focus mode on or off').run()
    byTitle(list, 'Deal the hand: five other sounds').run()
    byTitle(list, 'Scatter the hand onto the field').run()
    byTitle(list, 'New sound in the hand').run()
    byTitle(list, 'Chords of the selected stroke').run()
    byTitle(list, 'Way the selected stroke is played').run()
    byTitle(list, 'Stay: keep the selected stroke on the pass that sounds, or let it move').run()
    byTitle(list, 'Show the mix in the bottom bar').run()
    byTitle(list, 'Show the chain in the bottom bar').run()
    expect(page.onShortcut).toHaveBeenCalledWith('loop.toggle')
    expect(page.onScheme).toHaveBeenCalledWith('dusk')
    expect(page.onVibe).toHaveBeenCalledWith('cassette')
    expect(page.onAge).toHaveBeenCalledWith(2)
    expect(page.onRealign).toHaveBeenCalledWith('1h')
    // The way back from a loop brace: a row of its own, with no key.
    expect(page.onLoopWhole).toHaveBeenCalledTimes(1)
    expect(page.onReseed).toHaveBeenCalledTimes(1)
    expect(page.onBrushRows).toHaveBeenCalledWith(3)
    // The panel, its Publish page, and that page turned to the public place: one handler each.
    expect(page.onExportPanel).toHaveBeenCalledTimes(1)
    expect(page.onUploadPanel).toHaveBeenCalledTimes(1)
    expect(page.onPublishPanel).toHaveBeenCalledTimes(1)
    expect(page.onAgent).toHaveBeenCalledTimes(1)
    expect(page.onStopAgent).toHaveBeenCalledTimes(1)
    // The stroke's menu, where its chords are set: it has no key, so Find is how the keyboard gets there.
    expect(page.onStrokeChords).toHaveBeenCalledTimes(1)
    // The same menu on its Way part: no key either.
    expect(page.onStrokeWay).toHaveBeenCalledTimes(1)
    // Stay on the pass that sounds, for the selected stroke: no key either.
    expect(page.onStrokeStay).toHaveBeenCalledTimes(1)
    expect(vi.mocked(page.onStripView).mock.calls).toEqual([['mix'], ['chain']])
  })

  it('finds Publish by the words there are for an upload, and the public place by its own', () => {
    const { result } = renderHook(() => usePaletteCommands(actions()))
    const found = (typed: string) =>
      searchPalette(typed, result.current, []).map((entry) => (entry.kind === 'command' ? entry.command.id : entry.kind))
    // There is no upload panel any more: its words lead to the page that took its place.
    for (const typed of ['upload', 'soundcloud', 'cover', 'share']) expect(found(typed), typed).toEqual(['panel.upload'])
    for (const typed of ['public', 'take down', 'unpublish', PLACE.name]) expect(found(typed), typed).toEqual(['panel.publish'])
    // A piece is deleted there, so "delete" finds the page too, after whatever is Delete by name.
    for (const typed of ['delete', 'remove']) expect(found(typed).at(-1), typed).toBe('panel.publish')
    for (const typed of ['delete piece', `delete ${PLACE.label}`]) expect(found(typed), typed).toEqual(['panel.publish'])
    // Both are Publish by name, and the page is found with the export panel, which it is a page of.
    expect(found('publish')).toEqual(['panel.publish', 'panel.upload'])
    expect(found('export panel')).toEqual(['panel.export', 'panel.upload'])
  })

  it('opens the sound in hand in Clean and in Pull instrument, found by what a person calls them, and waits for a sound', () => {
    const page = actions()
    const { result, rerender } = renderHook((handed: PaletteActions) => usePaletteCommands(handed), { initialProps: page })
    const found = (typed: string) =>
      searchPalette(typed, result.current, []).map((entry) => (entry.kind === 'command' ? entry.command.id : entry.kind))
    expect(found('clean audio')[0]).toBe('sound.clean')
    for (const typed of ['cleaner', 'cough', 'scissors']) expect(found(typed), typed).toContain('sound.clean')
    expect(found('pull instrument')[0]).toBe('sound.pull')
    for (const typed of ['create instrument', 'make instrument', 'sampler']) expect(found(typed), typed).toContain('sound.pull')
    const clean = result.current.find((entry) => entry.id === 'sound.clean')!
    const pull = result.current.find((entry) => entry.id === 'sound.pull')!
    expect([clean.group, pull.group, clean.disabled, pull.disabled]).toEqual(['Sounds', 'Sounds', false, false])
    clean.run()
    pull.run()
    expect(vi.mocked(page.onSoundWindow).mock.calls).toEqual([['clean'], ['pull']])
    // With no stroke selected and no brush there is no sound in hand to open.
    rerender(actions({ soundInHand: null }))
    expect(result.current.filter((entry) => entry.id.startsWith('sound.')).map((entry) => entry.disabled)).toEqual([true, true])
  })

  it('finds the stroke\'s chords by what they are called and by what they do', () => {
    const { result } = renderHook(() => usePaletteCommands(actions()))
    const found = (typed: string) =>
      searchPalette(typed, result.current, []).map((entry) => (entry.kind === 'command' ? entry.command.id : entry.kind))
    for (const typed of ['chords', 'progression', 'harmony', 'right click']) expect(found(typed), typed).toContain('stroke.chords')
    expect(found('chords of the selected stroke')).toEqual(['stroke.chords'])
  })

  it('finds the way a stroke is played by what it is called and by what it does, and has no key for it', () => {
    const { result } = renderHook(() => usePaletteCommands(actions()))
    const row = result.current.find((entry) => entry.id === 'stroke.way')!
    expect(row).toMatchObject({ title: 'Way the selected stroke is played', group: 'Editing' })
    expect(row.keys).toBeUndefined()
    const found = (typed: string) =>
      searchPalette(typed, result.current, []).map((entry) => (entry.kind === 'command' ? entry.command.id : entry.kind))
    for (const typed of ['way', 'ways of playing', 'arpeggio', 'another way', 'how far', 'generator']) expect(found(typed), typed).toContain('stroke.way')
    expect(found('way the selected stroke is played')).toEqual(['stroke.way'])
  })

  it('finds the way back from a loop brace by what a person would call it: a row of its own, with no key', () => {
    const { result } = renderHook(() => usePaletteCommands(actions()))
    const row = result.current.find((entry) => entry.id === 'loop.whole')!
    expect(row).toMatchObject({ title: 'Loop the whole piece', group: 'Transport' })
    // It has no key of its own: Find and a double-click on the brace are the ways to it.
    expect(row.keys).toBeUndefined()
    const found = (typed: string) =>
      searchPalette(typed, result.current, []).map((entry) => (entry.kind === 'command' ? entry.command.id : entry.kind))
    for (const typed of ['loop the whole piece', 'whole piece', 'reset loop', 'entire piece']) expect(found(typed), typed).toEqual(['loop.whole'])
    // "brace" and "loop" are the key's row first, which puts the brace somewhere, and then the way back.
    expect(found('brace')).toEqual(['loop.toggle', 'loop.whole'])
    expect(found('loop').slice(0, 2)).toEqual(['loop.toggle', 'loop.whole'])
    expect(found('loop selection')[0]).toBe('loop.toggle')
  })

  it('leads "upload" and "publish" to the Publish page first, among every place the page lists', () => {
    const { result } = renderHook(() => usePaletteCommands(actions()))
    const first = (typed: string) => {
      const [found] = searchPalette(typed, result.current, palettePlaces())
      return found.kind === 'command' ? found.command.id : `place: ${found.place.action}`
    }
    // The library has an Upload of its own, for a sound: the word is in this command's name, so the page comes first.
    expect(palettePlaces().some((place) => /^Upload a sound/.test(place.action))).toBe(true)
    expect(first('upload')).toBe('panel.upload')
    expect(first('upload piece')).toBe('panel.upload')
    expect(first('publish')).toBe('panel.publish')
    expect(first(PLACE.name)).toBe('panel.publish')
  })

  it('keeps one list from render to render, and each row calls what was handed over last', () => {
    const first = actions()
    const { result, rerender } = renderHook((page: PaletteActions) => usePaletteCommands(page), {
      initialProps: first,
    })
    const list = result.current
    const second = actions()
    rerender(second)
    expect(result.current).toBe(list)
    byTitle(list, 'New seed').run()
    expect(first.onReseed).not.toHaveBeenCalled()
    expect(second.onReseed).toHaveBeenCalledTimes(1)
  })

  it('dims what there is nothing for: the stroke\'s own with none selected, Realign with the loop off, the whole piece with no brace, Stop with the agent at rest', () => {
    // Read by BPM, so the grid's rows have a grid to set: read by time they are dimmed too, which the next test is about.
    const time: PaletteActions['time'] = { by: 'bpm', signature: { beats: 4, unit: 4 }, grid: { step: '1/4', triplet: false, snap: true } }
    const { result, rerender } = renderHook((page: PaletteActions) => usePaletteCommands(page), {
      initialProps: actions({ time }),
    })
    const off = (list: readonly PaletteCommand[]) => list.filter((entry) => entry.disabled).map((entry) => entry.title)
    expect(off(result.current)).toEqual([])
    rerender(actions({ time, strokeSelected: false, oneStrokeSelected: false }))
    expect(off(result.current)).toEqual([
      'Mute or unmute the selected stroke',
      'Reverse the selected stroke',
      'Quantize the selected stroke to the grid',
      'Copy the selected strokes, or the selected part',
      'Cut the selected strokes, or the selected part',
      'Merge the selected strokes into one',
      'Chords of the selected stroke',
      'Way the selected stroke is played',
      'Stay: keep the selected stroke on the pass that sounds, or let it move',
    ])
    // The way a stroke is played is one stroke's: with two selected the rest is there, and the way is not.
    rerender(actions({ time, strokeSelected: true, oneStrokeSelected: false }))
    expect(off(result.current)).toEqual(['Way the selected stroke is played'])
    // Crop is about a part of strokes: with strokes selected and no part there is nothing for it.
    rerender(actions({ time, partSelected: false }))
    expect(off(result.current)).toEqual(['Crop to the selected part'])
    rerender(actions({ time, loopEnabled: false }))
    expect(off(result.current)).toEqual([
      'Repeats: every pass',
      'Repeats: 10 minutes',
      'Repeats: 1 hour',
      'Repeats: 8 hours',
      'Repeats: never',
    ])
    // The whole piece is somewhere to go back to only from a loop brace: with none, and on a page that says nothing of one.
    rerender(actions({ time, braced: false }))
    expect(off(result.current)).toEqual(['Loop the whole piece'])
    rerender(actions({ time, braced: undefined, onLoopWhole: undefined }))
    expect(off(result.current)).toEqual(['Loop the whole piece'])
    // A page with no way back takes the row as nothing, where it is run all the same.
    expect(() => byTitle(result.current, 'Loop the whole piece').run()).not.toThrow()
    rerender(actions({ time, agentBusy: false }))
    expect(off(result.current)).toEqual(['Stop the agent'])
  })

  it('dims the grid\'s rows while the piece is read by time, which has no grid', () => {
    const { result, rerender } = renderHook((page: PaletteActions) => usePaletteCommands(page), { initialProps: actions() })
    const off = (list: readonly PaletteCommand[]) => list.filter((entry) => entry.disabled).map((entry) => entry.title)
    expect(off(result.current)).toEqual([
      'Quantize the selected stroke to the grid',
      'Narrower grid',
      'Wider grid',
      'Triplet grid on or off',
      'Snap to grid on or off',
      'Grid: the piece is read by time, and has none',
      'Click: for a piece read by BPM',
    ])
    rerender(actions({ time: { by: 'bpm', signature: { beats: 3, unit: 4 }, grid: { step: '1/8', triplet: true, snap: false } } }))
    expect(off(result.current)).toEqual([])
    const titles = result.current.map((entry) => entry.title)
    expect(titles).toContain('Time signature: 3/4')
    expect(titles).toContain('Grid: 1/8T, snap off')
    expect(titles).toContain('Click on: a tick on every count while it plays')
  })
})

describe('the tempo, set in Find', () => {
  function actions(over: Partial<PaletteActions> = {}): PaletteActions {
    const nothing = vi.fn()
    return {
      onShortcut: nothing,
      onScheme: nothing,
      onVibe: nothing,
      onAge: nothing,
      onRealign: nothing,
      onBrushRows: nothing,
      onReseed: nothing,
      onExportPanel: nothing,
      onUploadPanel: nothing,
      onPublishPanel: nothing,
      onAgent: nothing,
      onFocus: nothing,
      onDeal: nothing,
      onScatter: nothing,
      onNewInHand: nothing,
      onStrokeChords: nothing,
      onStrokeWay: nothing,
      onStrokeStay: nothing,
      soundInHand: null,
      onSoundWindow: nothing,
      onStripView: nothing,
      bpm: 120,
      onTempo: vi.fn(),
      time: { by: 'time', signature: { beats: 4, unit: 4 }, grid: { step: '1/4', triplet: false, snap: true } },
      onTimeBase: vi.fn(),
      onSignature: vi.fn(),
      onGrid: vi.fn(),
      loopEnabled: true,
      strokeSelected: false,
      oneStrokeSelected: false,
      partSelected: false,
      ...over,
    }
  }

  /** Find as the page has it: every command and every row of the matrix. */
  function find(page: PaletteActions = actions()) {
    const onClose = vi.fn()
    function Page() {
      return <CommandPalette open onClose={onClose} commands={usePaletteCommands(page)} places={palettePlaces()} />
    }
    const view = render(<Page />)
    return { ...view, onClose, page }
  }

  it('reads a tempo typed in any of the ways one says it', () => {
    expect(typedTempo('tempo 96')).toBe(96)
    expect(typedTempo('96 bpm')).toBe(96)
    expect(typedTempo('bpm 96')).toBe(96)
    expect(typedTempo('  Tempo   98.5 ')).toBe(98.5)
    expect(typedTempo('96bpm')).toBe(96)
    expect(typedTempo('tempo 96 bpm')).toBe(96)
    expect(typedTempo('tempo to 72')).toBe(72)
    expect(typedTempo('tempo=72')).toBe(72)
    // A comma is the decimal key of many keyboards: "tempo 98,5" went to the agent as words.
    expect(typedTempo('tempo 98,5')).toBe(98.5)
    expect(typedTempo('98,5 bpm')).toBe(98.5)
    expect(typedTempo('tempo')).toBe('bare')
    expect(typedTempo('BPM ')).toBe('bare')
    // A number alone is not a tempo, and neither is a word that starts like one.
    for (const text of ['96', 'temp', 'tempo x', 'tempo 9 6', 'brush 3', 'tempo -4', 'tempo 1,234.5', 'tempo 9,6,1', '']) {
      expect(typedTempo(text), text).toBeNull()
    }
  })

  it('answers a tempo in range with a row that sets it, to a hundredth, and one out of range with the range', () => {
    const set = vi.fn()
    const answer = tempoAnswer('tempo 96', 120, set)!
    expect(answer).toMatchObject({ title: 'Set the tempo to 96 bpm' })
    expect(answer.disabled).toBeUndefined()
    answer.run()
    expect(set).toHaveBeenCalledWith(96)
    tempoAnswer('98.537 bpm', 120, set)!.run()
    expect(set).toHaveBeenLastCalledWith(98.54)
    // The two ends are tempos.
    expect(tempoAnswer('tempo 40', 120, set)?.title).toBe('Set the tempo to 40 bpm')
    expect(tempoAnswer('tempo 240', 120, set)?.title).toBe('Set the tempo to 240 bpm')
    for (const [text, said] of [
      ['tempo 500', 'The tempo goes from 40 to 240 bpm: 500 is over it'],
      ['tempo 9', 'The tempo goes from 40 to 240 bpm: 9 is under it'],
      ['240.5 bpm', 'The tempo goes from 40 to 240 bpm: 240.5 is over it'],
    ]) {
      const past = tempoAnswer(text, 120, set)!
      expect(past).toMatchObject({ title: said, disabled: true })
      past.run()
    }
    expect(set).toHaveBeenCalledTimes(2)
    // A figure is in range when the tempo it would be set to is: 39.996 is 40 to a hundredth, and was told
    // that "40 is under" the range of 40 to 240.
    expect(tempoAnswer('tempo 39.996', 120, set)).toMatchObject({ title: 'Set the tempo to 40 bpm' })
    expect(tempoAnswer('tempo 39.996', 120, set)?.disabled).toBeUndefined()
    expect(tempoAnswer('tempo 240.004', 120, set)).toMatchObject({ title: 'Set the tempo to 240 bpm' })
    expect(tempoAnswer('tempo 39.99', 120, set)).toMatchObject({
      title: 'The tempo goes from 40 to 240 bpm: 39.99 is under it',
      disabled: true,
    })
    tempoAnswer('tempo 98,5', 120, set)!.run()
    expect(set).toHaveBeenLastCalledWith(98.5)
    expect(tempoAnswer('tempo', 98.5, set)).toMatchObject({
      title: 'Tempo: 98.5 bpm. Type a number after it, 40 to 240, to set it',
      fill: TEMPO_TYPED,
    })
    expect(tempoAnswer('loop', 120, set)).toBeNull()
  })

  it('has a row that says the tempo now, and says it again when the tempo changes', () => {
    const { result, rerender } = renderHook((page: PaletteActions) => usePaletteCommands(page), {
      initialProps: actions(),
    })
    const titlesOf = (list: readonly PaletteCommand[]) => list.map((entry) => entry.title)
    expect(titlesOf(result.current)).toContain('Tempo: 120 bpm')
    rerender(actions({ bpm: 98.5 }))
    expect(titlesOf(result.current)).toContain('Tempo: 98.5 bpm')
    expect(titlesOf(result.current)).not.toContain('Tempo: 120 bpm')
  })

  it('shows the tempo and how to set it for "tempo", lit, and the place that says where it is set under it', () => {
    const { onClose, page, container } = find()
    type('tempo')
    expect(lit().map(titleOf)).toEqual(['Tempo: 120 bpm. Type a number after it, 40 to 240, to set it'])
    const place = rows().find((row) => row.dataset.kind === 'place' && titleOf(row) === 'Set the tempo')!
    // Its key is printed as the platform has it, never as the keymap writes it ("Mod+K").
    expect(place.querySelector('.al-palette__w')?.textContent).toContain(
      `Find (${shortcutLabel('overlay.palette')}), typed as "tempo 96"; or ask the agent`,
    )
    expect(undescribedControls(container)).toEqual([])
    press('Enter')
    expect(field().value).toBe(TEMPO_TYPED)
    expect(onClose).not.toHaveBeenCalled()
    expect(page.onTempo).not.toHaveBeenCalled()
  })

  it.each(['tempo 96', '96 bpm', 'bpm 96'])('sets the tempo on Enter for "%s"', (typed) => {
    const { onClose, page } = find()
    type(typed)
    expect(lit().map(titleOf)).toEqual(['Set the tempo to 96 bpm'])
    expect(lit()[0].getAttribute('aria-disabled')).toBeNull()
    expect(screen.getByTestId('command-palette-foot').textContent).toContain('Enter does the lit one.')
    press('Enter')
    expect(page.onTempo).toHaveBeenCalledTimes(1)
    expect(page.onTempo).toHaveBeenCalledWith(96)
    expect(onClose).toHaveBeenCalledTimes(1)
  })

  it('says the range for a tempo out of it, and Enter leaves the tempo alone', () => {
    const { onClose, page } = find()
    type('tempo 500')
    expect(lit().map(titleOf)).toEqual(['The tempo goes from 40 to 240 bpm: 500 is over it'])
    expect(lit()[0].getAttribute('aria-disabled')).toBe('true')
    // It is where the arrows are, and not lit as a row Enter does: its words are read, not dimmed on the fill.
    expect(lit()[0].classList.contains('al-palette__row--on')).toBe(false)
    expect(lit()[0].classList.contains('al-palette__row--at')).toBe(true)
    expect(screen.getByTestId('command-palette-foot').textContent).toContain('Enter leaves this one alone as things stand.')
    press('Enter')
    expect(page.onTempo).not.toHaveBeenCalled()
    expect(onClose).not.toHaveBeenCalled()
  })

  it('is found by the other words for it, and its row then writes its name in the field', () => {
    find()
    type('speed')
    expect(lit().map(titleOf)).toEqual(['Tempo: 120 bpm'])
    press('Enter')
    expect(field().value).toBe(TEMPO_TYPED)
    // Typed on from there, it is the row that sets it.
    type(`${TEMPO_TYPED}72`)
    expect(lit().map(titleOf)).toEqual(['Set the tempo to 72 bpm'])
  })
})
