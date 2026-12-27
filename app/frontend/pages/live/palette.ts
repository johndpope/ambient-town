// Find (`command-palette.tsx`): everything the app does, found by a few
// letters of its name. There are two kinds of thing in the list.
//
//   a command  is done with one press, so Enter does it: every shortcut that
//              makes sense off a list, and the settings that are a choice
//              among a few (`use-palette-commands.ts`).
//   a place    is everything else a person can do, read off the parity matrix
//              (`agent/coverage.ts`). It cannot be done from a list, so its
//              row says where in the app it is done.
//
// A command can also read what is typed (`typed`): the tempo has no control
// on the page, so "tempo 96" typed here is a row that sets it.
//
// The matrix is what `find_tools` searches for an agent, so a person and an
// agent look a thing up in the same list.
//
// What is typed and is no command goes to the agent: with anything typed the
// list has a row that hands the words over (`find-ask.ts`). It leads the
// list, lit, where no command has that name, and ends it where one has.
//
// Nothing here imports React: the list and the search are plain functions.

import { COVERAGE } from '@/agent/coverage'
import { searchWords } from '@/agent/tools/finding'

import { formatShortcutKeys, shortcutKeys, type ShortcutAction } from './keymap'

export interface PaletteCommand {
  id: string
  /** What it does, in the few words a musician would type. */
  title: string
  /** The heading it is listed under, printed at the right of its row. */
  group: string
  /** Its keys as `keymap.ts` writes them ("Mod+L"); the row prints them as the platform has them. */
  keys?: string
  /** More words it is found by, which its title and group do not hold. */
  words?: string
  /** It cannot be done as things stand: the row is dimmed and Enter leaves it alone. */
  disabled?: boolean
  /**
   * It wants something typed after its name (a number): Enter writes this in
   * the field for the rest to be typed after, and the list stays open.
   */
  fill?: string
  /**
   * For a command that reads what is typed, "tempo 96": handed everything in
   * the field, it answers with the row to show for it, or null when the
   * typing is not about it and it is found by its words like any other. Its
   * row then goes first, lit.
   */
  typed?: (query: string) => TypedAnswer | null
  run: () => void
}

/** What a command that reads the typing shows for it: the row's words, and what Enter does. */
export type TypedAnswer = Pick<PaletteCommand, 'title' | 'disabled' | 'fill' | 'run'>

export interface PalettePlace {
  /** What the person does, in the matrix's words. */
  action: string
  /** Where in the app they do it. */
  where: string
  note?: string
  group: string
}

export type PaletteResult = { kind: 'command'; command: PaletteCommand } | { kind: 'place'; place: PalettePlace }

/** Find's way to the agent, as the page hands it over (`use-find-ask.ts`). */
export interface PaletteAsk {
  /** Null where the words can be handed to the agent; else why not, in a line. */
  held: string | null
  /** What Enter does while it is held, where there is something to do about it: the way to where a key is given, or to signing in. */
  way?: { label: string; run: () => void }
  send: (words: string) => void
}

/** The keys that hand what is typed to the agent from any row, as `keymap.ts` writes keys. */
export const ASK_KEYS = 'Mod+Enter'

/** The actions that are no command, each for the reason beside it. */
export const NOT_COMMANDS = [
  // The list's own key, and the key that closes it.
  'overlay.palette',
  'overlay.dismiss',
  // Steps of a held key: one step off a list is no use.
  'nudge.left',
  'nudge.right',
  'range.shorter',
  'range.longer',
  'chord.nudgeDown',
  'chord.nudgeUp',
  // The on-screen keyboard reads these two keys itself; the action does nothing.
  'keyboard.octaveDown',
  'keyboard.octaveUp',
  // It needs a marker selected, and the list cannot select one.
  'marker.rename',
  // It is about the knob the keys are on, and the list has the keys while it is open.
  'control.reset',
  // The two mode keys: the paint and automate tools are in the list as themselves.
  'tool.drawMode',
  'tool.automationMode',
] as const satisfies readonly ShortcutAction[]

type CommandAction = Exclude<ShortcutAction, (typeof NOT_COMMANDS)[number]>

interface CommandWords {
  title: string
  group: string
  words?: string
}

// The groups are the shortcut sheet's own headings, in its order.
const TRANSPORT = 'Transport'
const MARKERS = 'Markers'
const EDITING = 'Editing'
const SESSION = 'Session'
const TOOLS = 'Tools'
const VIEW = 'View'
const MIXER = 'Mixer and MIDI'
const PLAYING = 'Playing'

/** Every shortcut that is a command, in the order the list shows them with nothing typed. */
const SHORTCUT_COMMANDS: Record<CommandAction, CommandWords> = {
  'transport.spaceStop': { title: 'Play or stop', group: TRANSPORT, words: 'start' },
  'transport.continue': { title: 'Pause or continue', group: TRANSPORT, words: 'resume' },
  'transport.home': { title: 'Playhead to the start', group: TRANSPORT, words: 'beginning rewind' },
  'transport.record': { title: 'Record, or stop recording', group: TRANSPORT, words: 'input microphone take' },
  'transport.keep': { title: 'Keep what was just played', group: TRANSPORT, words: 'capture' },
  'loop.toggle': { title: 'Loop the selection, or the loop on or off', group: TRANSPORT, words: 'brace around stroke part region sample section cycle repeat' },
  'marker.set': { title: 'Set a marker at the playhead, or remove it', group: MARKERS },
  'marker.previous': { title: 'Previous marker', group: MARKERS, words: 'playhead back' },
  'marker.next': { title: 'Next marker', group: MARKERS, words: 'playhead forward' },
  'stroke.mute': { title: 'Mute or unmute the selected stroke', group: EDITING },
  'stroke.reverse': { title: 'Reverse the selected stroke', group: EDITING, words: 'backwards' },
  'stroke.quantize': { title: 'Quantize the selected stroke to the grid', group: EDITING, words: 'snap beat bar line tighten in time' },
  'stroke.vary': { title: 'Again: vary the stroke once more', group: EDITING, words: 'another variant refresh reroll different take randomize random new' },
  'stroke.duplicate': { title: 'Duplicate the selected stroke, or the loop with none', group: EDITING },
  'loop.duplicate': { title: 'Duplicate the loop', group: EDITING, words: 'double twice longer length' },
  'stroke.copy': { title: 'Copy the selected strokes, or the selected part', group: EDITING },
  'stroke.cut': { title: 'Cut the selected strokes, or the selected part', group: EDITING },
  'stroke.paste': { title: 'Paste what was copied at the playhead', group: EDITING },
  'stroke.selectAll': { title: 'Select every stroke', group: EDITING, words: 'all field whole' },
  'stroke.merge': { title: 'Merge the selected strokes into one', group: EDITING, words: 'consolidate join combine glue bounce render audio take' },
  'stroke.split': { title: 'Split strokes at the playhead', group: EDITING, words: 'cut divide slice chop razor scissors two pieces sample clip' },
  'stroke.crop': { title: 'Crop to the selected part', group: EDITING, words: 'trim keep rest away cut down sample clip time selection range' },
  'stroke.delete': { title: 'Delete the selected stroke or marker', group: EDITING, words: 'remove' },
  'history.undo': { title: 'Undo', group: EDITING, words: 'back' },
  'history.redo': { title: 'Redo', group: EDITING, words: 'again' },
  'session.new': { title: 'New session', group: SESSION, words: 'clear start over' },
  'session.open': { title: 'Open a session', group: SESSION, words: 'load file' },
  'session.save': { title: 'Save the session', group: SESSION },
  'session.saveAs': { title: 'Save the session as a file', group: SESSION, words: 'copy' },
  'session.export': { title: 'Export', group: SESSION, words: 'audio file render bounce' },
  'tool.select': { title: 'Select tool', group: TOOLS, words: 'pointer arrow' },
  'tool.paint': { title: 'Paint tool', group: TOOLS, words: 'draw pencil brush' },
  'tool.erase': { title: 'Erase tool', group: TOOLS, words: 'rubber' },
  'tool.automate': { title: 'Automate tool', group: TOOLS, words: 'automation level curve' },
  'tool.sketch': { title: 'Sketch tool', group: TOOLS, words: 'draw describe make sound agent magic' },
  'view.follow': { title: 'Follow on or off', group: VIEW, words: 'scroll playhead' },
  'view.zoomIn': { title: 'Zoom in', group: VIEW, words: 'timeline closer' },
  'view.zoomOut': { title: 'Zoom out', group: VIEW, words: 'timeline further' },
  'view.zoomAll': { title: 'Show the whole loop', group: VIEW, words: 'zoom fit all' },
  'grid.narrow': { title: 'Narrower grid', group: VIEW, words: 'finer smaller halve lines snap bpm' },
  'grid.widen': { title: 'Wider grid', group: VIEW, words: 'coarser larger double lines snap bpm' },
  'grid.triplet': { title: 'Triplet grid on or off', group: VIEW, words: 'triplets threes swing lines bpm' },
  'grid.snap': { title: 'Snap to grid on or off', group: VIEW, words: 'quantize land free lines bpm' },
  'view.mixer': { title: 'Show the mixer, or put it away', group: VIEW, words: 'mix' },
  'view.fullScreen': { title: 'Full screen, or back to the window', group: VIEW, words: 'fullscreen whole display' },
  'view.perform': { title: 'Perform: scenes, dials and cues', group: VIEW, words: 'play live set scene cue dial energy' },
  'view.theory': { title: 'Theory: Astra direction, modes and mutations', group: VIEW, words: 'theory modal gravity pedal astra direction intent mutate roles' },
  'view.browser': { title: 'Show or hide the browser', group: VIEW, words: 'samples presets' },
  'view.detail': { title: 'Fold or open the bottom bar', group: VIEW, words: 'devices detail' },
  'browser.focusFilter': { title: 'Search the browser', group: VIEW, words: 'filter samples presets' },
  'view.settings': { title: 'Open the settings', group: VIEW, words: 'preferences' },
  'view.info': { title: 'Show or hide the info view', group: VIEW, words: 'help' },
  'overlay.shortcuts': { title: 'Show keyboard shortcuts', group: VIEW, words: 'keys sheet help' },
  'mixer.mute.1': { title: 'Mute strip 1', group: MIXER, words: 'unmute' },
  'mixer.mute.2': { title: 'Mute strip 2', group: MIXER, words: 'unmute' },
  'mixer.mute.3': { title: 'Mute strip 3', group: MIXER, words: 'unmute' },
  'mixer.mute.4': { title: 'Mute strip 4', group: MIXER, words: 'unmute' },
  'mixer.mute.5': { title: 'Mute strip 5', group: MIXER, words: 'unmute' },
  'mixer.mute.6': { title: 'Mute strip 6', group: MIXER, words: 'unmute' },
  'mixer.mute.7': { title: 'Mute strip 7', group: MIXER, words: 'unmute' },
  'mixer.mute.8': { title: 'Mute strip 8', group: MIXER, words: 'unmute' },
  'mixer.solo': { title: 'Solo the selected sound', group: MIXER },
  'device.swap': { title: 'Swap an effect for another', group: MIXER, words: 'replace change hot-swap device chain' },
  'view.midiMap': { title: 'MIDI Map on or off', group: MIXER, words: 'controller knob pad' },
  'view.keyMap': { title: 'Key Map on or off', group: MIXER, words: 'keyboard' },
  'keyboard.toggle': { title: 'Computer keyboard on or off', group: PLAYING, words: 'notes letters' },
  'chord.pick.0': { title: 'Swap to chord 1 of the key', group: PLAYING },
  'chord.pick.1': { title: 'Swap to chord 2 of the key', group: PLAYING },
  'chord.pick.2': { title: 'Swap to chord 3 of the key', group: PLAYING },
  'chord.pick.3': { title: 'Swap to chord 4 of the key', group: PLAYING },
  'chord.pick.4': { title: 'Swap to chord 5 of the key', group: PLAYING },
  'chord.pick.5': { title: 'Swap to chord 6 of the key', group: PLAYING },
  'chord.pick.6': { title: 'Swap to chord 7 of the key', group: PLAYING },
}

/** One command per shortcut that makes sense off a list; `run` is handed the action when its row is entered. */
export function shortcutCommands(run: (action: ShortcutAction) => void): PaletteCommand[] {
  return (Object.keys(SHORTCUT_COMMANDS) as CommandAction[]).map((action) => ({
    id: action,
    ...SHORTCUT_COMMANDS[action],
    keys: shortcutKeys(action) || undefined,
    run: () => run(action),
  }))
}

let places: PalettePlace[] | null = null

/** Every row of the parity matrix as a place. The matrix does not change while the page is open, so it is read once. */
export function palettePlaces(): PalettePlace[] {
  places ??= COVERAGE.flatMap((group) =>
    group.rows.map((row) => ({ action: row.action, where: row.where, note: row.note, group: group.title })),
  )
  return places
}

/**
 * Where a thing is done, with its keys as the platform has them. The words
 * are written once for every platform, so they name the modifier as
 * `keymap.ts` does ("Mod+K"), which is no key on any keyboard.
 */
export function placeWords(where: string, isMac: boolean): string {
  return where.replace(/\bMod(?:\+(?:Shift|Alt))*\+/g, (keys) => formatShortcutKeys(keys, isMac))
}

/** A word a thing is found by, and where it stands. */
interface FoundBy {
  /** The word as written: found by the letters it starts with. */
  word: string
  /** The word without its ending (`searchWords`): found by the same word with another ending. Null for a word that says nothing. */
  stem: string | null
  /** In the title of a command or the action of a place: what the thing is called. */
  named: boolean
  /** How many words in from the start of its text. */
  at: number
}

function wordsOf(text: string): string[] {
  return text.toLowerCase().match(/[a-z0-9]+/g) ?? []
}

function foundBy(named: string, rest: string): FoundBy[] {
  const entries: FoundBy[] = []
  const put = (text: string, isName: boolean) => {
    wordsOf(text).forEach((word, at) => {
      entries.push({ word, stem: searchWords(word)[0] ?? null, named: isName, at })
    })
  }
  put(named, true)
  put(rest, false)
  return entries
}

/** The lists do not change between key presses, so a thing's words are read once. */
const indexed = new WeakMap<object, FoundBy[]>()

function indexOf(result: PaletteResult): FoundBy[] {
  const thing = result.kind === 'command' ? result.command : result.place
  let entries = indexed.get(thing)
  if (!entries) {
    entries =
      result.kind === 'command'
        ? foundBy(result.command.title, `${result.command.group} ${result.command.words ?? ''}`)
        : foundBy(result.place.action, `${result.place.where} ${result.place.note ?? ''}`)
    indexed.set(thing, entries)
  }
  return entries
}

interface Typed {
  typed: string
  /** The word as `searchWords` has it: without its ending, and as the app's own word for it (colour for color). */
  stem: string | null
}

/** The words typed, in whatever script: a word in one no name here is written in is a word all the same, and finds nothing. */
function typedWords(query: string): Typed[] {
  const words = query.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []
  return words.map((typed) => ({ typed, stem: searchWords(typed)[0] ?? null }))
}

interface Match {
  result: PaletteResult
  /** How many of the typed words are in what the thing is called. */
  named: number
  /** How far in the words were found, added up: less is nearer the front. */
  at: number
  order: number
}

function matchOf(result: PaletteResult, typed: readonly Typed[], order: number): Match | null {
  const entries = indexOf(result)
  let named = 0
  let at = 0
  for (const word of typed) {
    let best: FoundBy | null = null
    for (const entry of entries) {
      if (!entry.word.startsWith(word.typed) && (word.stem === null || entry.stem !== word.stem)) continue
      if (best === null || (entry.named && !best.named) || (entry.named === best.named && entry.at < best.at)) {
        best = entry
      }
    }
    // Every word typed has to be found somewhere.
    if (best === null) return null
    if (best.named) named++
    at += best.at
  }
  return { result, named, at, order }
}

/**
 * What a query finds, best first. Every word typed must start a word of the
 * thing, or be that word with another ending: a word of its title, group or
 * extra words for a command, of its action, place or note for a place. A
 * word found in what the thing is called counts for more than one found
 * elsewhere, a command goes above a place that matches as well, and then a
 * word nearer the front goes first. A command that reads the typing as its
 * own (`typed`) goes above them all. With nothing typed the answer is the
 * commands, in the order given; typing with no word in it finds nothing.
 */
export function searchPalette(
  query: string,
  commands: readonly PaletteCommand[],
  places: readonly PalettePlace[],
  limit?: number,
): PaletteResult[] {
  const typed = typedWords(query)
  // What a command makes of the typing itself: its row as it answers, ahead of what the words find.
  const answered: PaletteResult[] = []
  const all: PaletteResult[] = []
  for (const command of commands) {
    const answer = typed.length > 0 ? command.typed?.(query) : null
    // The answer says all of what Enter does: the row's own `fill` and `disabled` do not carry over.
    if (answer) answered.push({ kind: 'command', command: { ...command, fill: undefined, disabled: undefined, ...answer } })
    else all.push({ kind: 'command', command })
  }
  if (typed.length === 0) {
    // Marks with no word among them (a "?") are something typed, and no command's name.
    if (query.trim() !== '') return []
    return limit === undefined ? all : all.slice(0, limit)
  }
  for (const place of places) all.push({ kind: 'place', place })

  const matches: Match[] = []
  all.forEach((result, order) => {
    const match = matchOf(result, typed, order)
    if (match) matches.push(match)
  })
  matches.sort(
    (a, b) =>
      b.named - a.named ||
      Number(a.result.kind === 'place') - Number(b.result.kind === 'place') ||
      a.at - b.at ||
      a.order - b.order,
  )
  const found = [...answered, ...matches.map((match) => match.result)]
  return limit === undefined ? found : found.slice(0, limit)
}
