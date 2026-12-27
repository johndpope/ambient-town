import { describe, expect, it, vi } from 'vitest'

import { COVERAGE } from '@/agent/coverage'

import { shortcutKeys, type ShortcutAction } from './keymap'
import {
  NOT_COMMANDS,
  palettePlaces,
  placeWords,
  searchPalette,
  shortcutCommands,
  type PaletteCommand,
  type PalettePlace,
  type PaletteResult,
} from './palette'

/**
 * Every action of the keymap, by name. The type holds the list to the map: an
 * action added there and not here does not compile.
 */
const EVERY_ACTION: Record<ShortcutAction, true> = {
  'transport.spaceStop': true,
  'transport.continue': true,
  'transport.home': true,
  'transport.record': true,
  'marker.set': true,
  'marker.previous': true,
  'marker.next': true,
  'marker.rename': true,
  'transport.keep': true,
  'loop.toggle': true,
  'loop.duplicate': true,
  'view.follow': true,
  'view.fullScreen': true,
  'view.perform': true,
  'view.theory': true,
  'view.zoomIn': true,
  'view.zoomOut': true,
  'view.zoomAll': true,
  'grid.narrow': true,
  'grid.widen': true,
  'grid.triplet': true,
  'grid.snap': true,
  'view.mixer': true,
  'view.settings': true,
  'view.midiMap': true,
  'view.keyMap': true,
  'view.info': true,
  'view.browser': true,
  'view.detail': true,
  'browser.focusFilter': true,
  'keyboard.toggle': true,
  'keyboard.octaveDown': true,
  'keyboard.octaveUp': true,
  'overlay.shortcuts': true,
  'overlay.palette': true,
  'overlay.dismiss': true,
  'tool.select': true,
  'tool.paint': true,
  'tool.erase': true,
  'tool.automate': true,
  'tool.sketch': true,
  'tool.drawMode': true,
  'tool.automationMode': true,
  'stroke.delete': true,
  'stroke.quantize': true,
  'stroke.mute': true,
  'stroke.reverse': true,
  'stroke.vary': true,
  'stroke.duplicate': true,
  'stroke.copy': true,
  'stroke.cut': true,
  'stroke.paste': true,
  'stroke.merge': true,
  'stroke.split': true,
  'stroke.crop': true,
  'range.shorter': true,
  'range.longer': true,
  'stroke.selectAll': true,
  'nudge.left': true,
  'nudge.right': true,
  'mixer.solo': true,
  'control.reset': true,
  'device.swap': true,
  'history.undo': true,
  'history.redo': true,
  'session.new': true,
  'session.open': true,
  'session.save': true,
  'session.saveAs': true,
  'session.export': true,
  'chord.nudgeDown': true,
  'chord.nudgeUp': true,
  'chord.pick.0': true,
  'chord.pick.1': true,
  'chord.pick.2': true,
  'chord.pick.3': true,
  'chord.pick.4': true,
  'chord.pick.5': true,
  'chord.pick.6': true,
  'mixer.mute.1': true,
  'mixer.mute.2': true,
  'mixer.mute.3': true,
  'mixer.mute.4': true,
  'mixer.mute.5': true,
  'mixer.mute.6': true,
  'mixer.mute.7': true,
  'mixer.mute.8': true,
}
const ACTIONS = Object.keys(EVERY_ACTION) as ShortcutAction[]

const titles = (results: readonly PaletteResult[]) =>
  results.map((result) => (result.kind === 'command' ? result.command.title : result.place.action))

function command(title: string, more: Partial<PaletteCommand> = {}): PaletteCommand {
  return { id: title, title, group: 'Test', run: () => {}, ...more }
}

function place(action: string, where: string, note?: string): PalettePlace {
  return { action, where, note, group: 'Test' }
}

describe('shortcutCommands', () => {
  it('gives every action of the keymap a command, or leaves it out by name', () => {
    const commands = shortcutCommands(() => {}).map((entry) => entry.id)
    const left = NOT_COMMANDS as readonly string[]
    expect(ACTIONS.filter((action) => !commands.includes(action) && !left.includes(action))).toEqual([])
    // Nothing is both, and nothing is a command twice.
    expect(commands.filter((id) => left.includes(id))).toEqual([])
    expect(new Set(commands).size).toBe(commands.length)
    expect(commands.length + left.length).toBe(ACTIONS.length)
  })

  it('leaves out the list\'s own key, the key that closes it and the steps of a held key', () => {
    for (const action of ['overlay.palette', 'overlay.dismiss', 'nudge.left', 'nudge.right']) {
      expect(NOT_COMMANDS as readonly string[], action).toContain(action)
    }
  })

  it('hands the action to the page when a command runs', () => {
    const run = vi.fn()
    const commands = shortcutCommands(run)
    commands.find((entry) => entry.id === 'loop.toggle')!.run()
    commands.find((entry) => entry.id === 'mixer.mute.3')!.run()
    expect(run.mock.calls).toEqual([['loop.toggle'], ['mixer.mute.3']])
  })

  it('names each in a few plain words, with its keys as the keymap writes them', () => {
    const commands = shortcutCommands(() => {})
    const byId = (id: ShortcutAction) => commands.find((entry) => entry.id === id)!
    expect(byId('transport.spaceStop')).toMatchObject({ title: 'Play or stop', group: 'Transport', keys: 'Space' })
    expect(byId('loop.toggle')).toMatchObject({ title: 'Loop the selection, or the loop on or off', group: 'Transport', keys: 'Mod+L' })
    expect(byId('view.zoomIn')).toMatchObject({ title: 'Zoom in', group: 'View' })
    expect(byId('mixer.mute.3')).toMatchObject({ title: 'Mute strip 3', keys: 'F3' })
    expect(byId('view.keyMap').keys).toBe('Mod+Shift+K')
    for (const entry of commands) {
      expect(entry.keys, entry.id).toBe(shortcutKeys(entry.id as ShortcutAction))
      expect(entry.title.length, entry.title).toBeLessThanOrEqual(52)
      expect(entry.title, entry.title).not.toMatch(/[!—]/)
    }
    expect(new Set(commands.map((entry) => entry.title)).size).toBe(commands.length)
  })
})

describe('palettePlaces', () => {
  it('is every row of the parity matrix, the person\'s own among them, with the group it is under', () => {
    const rows = COVERAGE.flatMap((group) => group.rows)
    const places = palettePlaces()
    expect(places).toHaveLength(rows.length)
    expect(places.length).toBeGreaterThan(100)
    expect(places[0]).toEqual({
      action: rows[0].action,
      where: rows[0].where,
      note: rows[0].note,
      group: COVERAGE[0].title,
    })
    const own = rows.find((row) => row.tools.length === 0)!
    expect(places.some((entry) => entry.action === own.action && entry.where === own.where)).toBe(true)
    // Read once: the same list each time.
    expect(palettePlaces()).toBe(places)
  })
})

describe('placeWords', () => {
  it('prints the keys in a place\'s words as the platform has them', () => {
    expect(placeWords('Find (Mod+K), typed as "tempo 96"; or ask the agent', false)).toBe(
      'Find (Ctrl+K), typed as "tempo 96"; or ask the agent',
    )
    expect(placeWords('M, or Mod+Alt+M; status bar, Mix', true)).toBe('M, or ⌘+⌥+M; status bar, Mix')
    expect(placeWords('Mod+Z, Mod+Shift+Z', false)).toBe('Ctrl+Z, Ctrl+Shift+Z')
  })

  it('leaves every other word as it is written', () => {
    expect(placeWords('Chain, Modulation; Alt+click a knob; MIDI Map mode', true)).toBe(
      'Chain, Modulation; Alt+click a knob; MIDI Map mode',
    )
  })

  it('leaves no place naming a modifier no keyboard has', () => {
    for (const place of palettePlaces()) {
      expect(placeWords(place.where, false)).not.toMatch(/\bMod\+/)
      expect(placeWords(place.where, true)).not.toMatch(/\bMod\+/)
    }
  })
})

describe('searchPalette', () => {
  const commands = [
    command('Play or stop', { group: 'Transport', words: 'start' }),
    command('Loop on or off', { group: 'Transport' }),
    command('Zoom in', { group: 'View' }),
    command('Mute strip 3', { group: 'Mixer' }),
    command('Theme: graphite', { group: 'Colour scheme' }),
  ]
  const places = [
    place('Fade a stroke in and out', 'Stroke corners, the two fade knobs'),
    place('Change the colour scheme', 'Settings, Look, Colour scheme'),
    place('Set the loop length in bars', 'Paint toolbar, Bars', 'A stroke past the end is cut, with a fade.'),
    place('Play a note', 'On-screen keyboard; the transport stays as it is'),
  ]

  it('answers nothing typed with the commands, in the order given, and no places', () => {
    expect(searchPalette('', commands, places).map((result) => result.kind)).toEqual(Array(5).fill('command'))
    expect(titles(searchPalette('', commands, places))).toEqual(commands.map((entry) => entry.title))
    expect(titles(searchPalette('   ', commands, places, 2))).toEqual(['Play or stop', 'Loop on or off'])
  })

  it('finds a thing by the start of a word, whatever the case', () => {
    expect(titles(searchPalette('zo', commands, places))).toEqual(['Zoom in'])
    expect(titles(searchPalette('ZOOM', commands, places))).toEqual(['Zoom in'])
    // Not by letters inside a word.
    expect(searchPalette('oom', commands, places)).toEqual([])
  })

  it('wants every word typed, each anywhere in the thing', () => {
    expect(titles(searchPalette('strip mute', commands, places))).toEqual(['Mute strip 3'])
    expect(titles(searchPalette('mute 3', commands, places))).toEqual(['Mute strip 3'])
    expect(searchPalette('mute 4', commands, places)).toEqual([])
  })

  it('finds a command by its group and its extra words, and a place by where it is done and its note', () => {
    expect(titles(searchPalette('transport', commands, places))).toEqual([
      'Play or stop',
      'Loop on or off',
      'Play a note',
    ])
    expect(titles(searchPalette('start', commands, places))).toEqual(['Play or stop'])
    expect(titles(searchPalette('knobs', commands, places))).toEqual(['Fade a stroke in and out'])
    expect(titles(searchPalette('cut', commands, places))).toEqual(['Set the loop length in bars'])
  })

  it('puts a word found in what a thing is called above one found elsewhere', () => {
    // "fade" is the first place's name, and only in the note of the other.
    expect(titles(searchPalette('fade', commands, places))).toEqual([
      'Fade a stroke in and out',
      'Set the loop length in bars',
    ])
  })

  it('puts a command above a place that matches as well, and then the word nearer the front', () => {
    expect(titles(searchPalette('loop', commands, places))).toEqual(['Loop on or off', 'Set the loop length in bars'])
    expect(titles(searchPalette('play', commands, places))).toEqual(['Play or stop', 'Play a note'])
    // A place named by the word goes above a command that only has it in its group.
    expect(titles(searchPalette('colour', commands, places))).toEqual(['Change the colour scheme', 'Theme: graphite'])
    expect(
      titles(searchPalette('s', [command('Zoom to the start'), command('Start')], [place('Stop', 'Top bar')])),
    ).toEqual(['Start', 'Zoom to the start', 'Stop'])
  })

  it('takes a word with another ending, and another word for the app\'s own', () => {
    expect(titles(searchPalette('fading', commands, places))[0]).toBe('Fade a stroke in and out')
    expect(titles(searchPalette('muted', commands, places))).toEqual(['Mute strip 3'])
    expect(titles(searchPalette('color', commands, places))).toEqual(['Change the colour scheme', 'Theme: graphite'])
  })

  it('answers with no more than the limit', () => {
    expect(searchPalette('o', commands, places)).not.toHaveLength(1)
    expect(searchPalette('o', commands, places, 1)).toHaveLength(1)
  })

  it('finds nothing for typing that holds no word a name could: a mark alone, or words in another script', () => {
    expect(searchPalette('?', commands, places)).toEqual([])
    expect(searchPalette(' … ', commands, places)).toEqual([])
    expect(searchPalette('тише', commands, places)).toEqual([])
    // A word in another script is a word typed like any other, and every word typed has to be found.
    expect(searchPalette('тише 3', commands, places)).toEqual([])
    expect(titles(searchPalette('mute, 3?', commands, places))).toEqual(['Mute strip 3'])
  })

  describe('a command that reads what is typed', () => {
    // It answers a number typed after its name, and its name alone.
    const level = command('Level: 5', {
      group: 'Mixer',
      words: 'volume',
      fill: 'level ',
      disabled: true,
      typed: (query) => {
        const found = /^level(?: (\d+))?$/.exec(query.trim())
        if (!found) return null
        if (found[1] === undefined) return { title: 'Level: 5. Type a number after it', fill: 'level ', run: () => {} }
        return Number(found[1]) > 10
          ? { title: 'The level goes up to 10', disabled: true, run: () => {} }
          : { title: `Set the level to ${found[1]}`, run: () => {} }
      },
    })
    const all = [...commands, level]

    it('puts its answer first, above everything the words find', () => {
      const found = searchPalette('level 7', [command('Level 7 of the tower'), ...all], places)
      expect(titles(found)).toEqual(['Set the level to 7', 'Level 7 of the tower'])
      expect(found[0]).toMatchObject({ kind: 'command', command: { id: 'Level: 5', group: 'Mixer' } })
    })

    it('shows what the answer says and nothing of the row it stands for: not dimmed, and nothing to write in the field', () => {
      const [set] = searchPalette('level 7', all, places)
      expect(set.kind === 'command' && set.command.disabled).toBeUndefined()
      expect(set.kind === 'command' && set.command.fill).toBeUndefined()
      const [past] = searchPalette('level 70', all, places)
      expect(past).toMatchObject({ command: { title: 'The level goes up to 10', disabled: true } })
      const [bare] = searchPalette('level', all, places)
      expect(bare).toMatchObject({ command: { title: 'Level: 5. Type a number after it', fill: 'level ' } })
    })

    it('is found by its words like any other when the typing is not its own, and is not asked with nothing typed', () => {
      expect(titles(searchPalette('volume', all, places))).toEqual(['Level: 5'])
      expect(titles(searchPalette('mixer', all, places))).toEqual(['Mute strip 3', 'Level: 5'])
      const typed = vi.fn(() => null)
      expect(titles(searchPalette('  ', [command('Quiet', { typed })], []))).toEqual(['Quiet'])
      expect(typed).not.toHaveBeenCalled()
      searchPalette('q', [command('Quiet', { typed })], [])
      expect(typed).toHaveBeenCalledWith('q')
    })
  })

  it('finds the matrix\'s own rows among the shortcuts', () => {
    const found = searchPalette('fade', shortcutCommands(() => {}), palettePlaces())
    expect(found.length).toBeGreaterThan(0)
    expect(found.every((result) => result.kind === 'place')).toBe(true)
    const loop = searchPalette('loop', shortcutCommands(() => {}), palettePlaces())
    expect(titles(loop)[0]).toBe('Loop the selection, or the loop on or off')
  })
})
