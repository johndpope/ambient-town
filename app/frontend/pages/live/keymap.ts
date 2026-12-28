/**
 * Central live-page shortcut map — single source of truth for the handler,
 * the cheat sheet, the keys the buttons' titles name and the key the info
 * view prints under what a control does.
 *
 * The keys are the familiar ones of music software wherever there is a usual
 * key for what the app does (docs/shortcuts.md lists them). Where there is
 * none (the select and erase tools, the chord control, the sheet itself) the
 * app keeps a key of its own that the usual ones leave free. `?` shows and
 * hides the info view, so the sheet sits on Mod+/. Two of the usual keys are
 * moved: Mod+K finds things by name here (`palette.ts`), so Key Map is on
 * Mod+Shift+K; and a bare M is the mixer, so the computer keyboard's switch,
 * usually on M, is on N beside it. The usual key for the mixer, Mod+Alt+M,
 * does what M does. 0 is the mute of what is selected, and the start of the
 * piece is on Home.
 *
 * Letters do one of two jobs: with the computer keyboard on (N), the
 * note keys A S D F G H J K L and W E T Y U O P play the instrument and Z/X
 * shift the octave; with it off, those letters are shortcuts (A automation,
 * S solo, W whole loop, F full screen). Letters that are no note key (B, M,
 * N, R, V) are shortcuts either way, and so is Shift+F: full screen once,
 * focus mode pressed twice (`focus-keys.ts`). V is the app's own, for Again:
 * another variant of its sound for the stroke that is selected or was just
 * laid.
 */

export type ShortcutAction =
  | 'transport.spaceStop'
  | 'transport.continue'
  | 'transport.home'
  | 'transport.record'
  | 'marker.set'
  | 'marker.previous'
  | 'marker.next'
  | 'marker.rename'
  | 'transport.keep'
  | 'loop.toggle'
  | 'loop.duplicate'
  | 'view.follow'
  | 'view.fullScreen'
  | 'view.perform'
  | 'view.theory'
  | 'view.zoomIn'
  | 'view.zoomOut'
  | 'view.zoomAll'
  | 'grid.narrow'
  | 'grid.widen'
  | 'grid.triplet'
  | 'grid.snap'
  | 'view.mixer'
  | 'view.settings'
  | 'view.midiMap'
  | 'view.keyMap'
  | 'view.info'
  | 'view.browser'
  | 'view.detail'
  | 'browser.focusFilter'
  | 'keyboard.toggle'
  | 'keyboard.octaveDown'
  | 'keyboard.octaveUp'
  | 'overlay.shortcuts'
  | 'overlay.palette'
  | 'overlay.dismiss'
  | 'tool.select'
  | 'tool.paint'
  | 'tool.erase'
  | 'tool.automate'
  | 'tool.sketch'
  | 'tool.drawMode'
  | 'tool.automationMode'
  | 'stroke.delete'
  | 'stroke.mute'
  | 'stroke.reverse'
  | 'stroke.quantize'
  | 'stroke.vary'
  | 'stroke.duplicate'
  | 'stroke.copy'
  | 'stroke.cut'
  | 'stroke.paste'
  | 'stroke.merge'
  | 'stroke.split'
  | 'stroke.crop'
  | 'stroke.selectAll'
  | 'range.shorter'
  | 'range.longer'
  | 'nudge.left'
  | 'nudge.right'
  | 'mixer.solo'
  | 'control.reset'
  | 'device.swap'
  | 'history.undo'
  | 'history.redo'
  | 'session.new'
  | 'session.open'
  | 'session.save'
  | 'session.saveAs'
  | 'session.export'
  | 'chord.nudgeDown'
  | 'chord.nudgeUp'
  | ChordPickAction
  | MixerMuteAction

/** The chord control's target becomes this chord of the key: scale degrees 0 to 6. */
export type ChordPickAction = `chord.pick.${0 | 1 | 2 | 3 | 4 | 5 | 6}`

const CHORD_PICKS: readonly ChordPickAction[] = [
  'chord.pick.0',
  'chord.pick.1',
  'chord.pick.2',
  'chord.pick.3',
  'chord.pick.4',
  'chord.pick.5',
  'chord.pick.6',
]

export function isChordPick(action: ShortcutAction): action is ChordPickAction {
  return (CHORD_PICKS as readonly ShortcutAction[]).includes(action)
}

/** The scale degree a pick action names. */
export function chordPickDegree(action: ChordPickAction): number {
  return CHORD_PICKS.indexOf(action)
}

/** Mute or unmute this strip of the mixer, counted from 1, as F1 to F8 count them. */
export type MixerMuteAction = `mixer.mute.${1 | 2 | 3 | 4 | 5 | 6 | 7 | 8}`

const MIXER_MUTES: readonly MixerMuteAction[] = [
  'mixer.mute.1',
  'mixer.mute.2',
  'mixer.mute.3',
  'mixer.mute.4',
  'mixer.mute.5',
  'mixer.mute.6',
  'mixer.mute.7',
  'mixer.mute.8',
]

export function isMixerMute(action: ShortcutAction): action is MixerMuteAction {
  return (MIXER_MUTES as readonly ShortcutAction[]).includes(action)
}

/** Which strip a mute action names, counted from 0. */
export function mixerMuteIndex(action: MixerMuteAction): number {
  return MIXER_MUTES.indexOf(action)
}

/**
 * The computer keyboard's layout: the home row is the white keys
 * from C, the row above it the black ones. Offset 0 puts A on C3.
 */
export const COMPUTER_KEYS: readonly { note: number; key: string; black: boolean }[] = [
  { note: 48, key: 'a', black: false },
  { note: 49, key: 'w', black: true },
  { note: 50, key: 's', black: false },
  { note: 51, key: 'e', black: true },
  { note: 52, key: 'd', black: false },
  { note: 53, key: 'f', black: false },
  { note: 54, key: 't', black: true },
  { note: 55, key: 'g', black: false },
  { note: 56, key: 'y', black: true },
  { note: 57, key: 'h', black: false },
  { note: 58, key: 'u', black: true },
  { note: 59, key: 'j', black: false },
  { note: 60, key: 'k', black: false },
  { note: 61, key: 'o', black: true },
  { note: 62, key: 'l', black: false },
  { note: 63, key: 'p', black: true },
]

const NOTE_KEYS: ReadonlySet<string> = new Set(COMPUTER_KEYS.map((entry) => entry.key))

/** Offset 0 is the default C3–D#4 computer-keyboard range (MIDI 48–63). */
export const KEYBOARD_OCTAVE_MIN = -4
export const KEYBOARD_OCTAVE_MAX = 5

const PITCH_CLASS_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'] as const

export interface KeyEventDescriptor {
  key: string
  code: string
  metaKey: boolean
  ctrlKey: boolean
  shiftKey: boolean
  altKey: boolean
  repeat: boolean
  /** True when the event target is an editable field. */
  typing: boolean
  /**
   * True when that field holds text of its own, whose undo is the browser's.
   * A list (a `select`) keeps its letters and arrows and has nothing to undo,
   * so the arrangement's undo and redo stay on their keys there. Left out, a
   * typing target is taken to hold text.
   */
  textEntry?: boolean
  /** Whether a dismissible overlay (e.g. shortcuts sheet) is open. */
  overlayOpen: boolean
  /** The computer keyboard plays notes (N): its letters are the instrument's, not shortcuts. */
  computerKeys: boolean
  /** True when the target moves with the arrow keys itself: a slider, a list, a menu. */
  arrowsTaken: boolean
  /** True when the target is a knob, a fader or a dial: Delete is about it, and not about what is selected on the field. */
  onSlider?: boolean
  /** A marker is selected in its lane: Rename is about it. */
  markerSelected?: boolean
  /** A stroke is selected: Copy and Cut are about it. Without one those keys stay the browser's. */
  strokeSelected?: boolean
  /** A stroke was copied or cut, so there is one to paste. Without one the key stays the browser's. */
  strokeCopied?: boolean
  /** A part of strokes is selected (`stroke-range.ts`): Crop and the keys that move its end are about it. Without one they stay the browser's. */
  rangeSelected?: boolean
  /** Text on the page is selected: Copy and Cut are the browser's, about that text. */
  textSelected?: boolean
  /** The piece is read by tempo, so it has a grid: the grid's keys are about it. Without one those keys stay the browser's. */
  gridShown?: boolean
}

export interface ShortcutHelpEntry {
  keys: string
  /** The keys on a Mac, where the usual modifier there is another one and not only another name for the same one. */
  macKeys?: string
  description: string
  /** The app's own key: one the app chose itself, where there is no usual key for this. */
  own?: boolean
  /** A letter that plays a note while the computer keyboard is on: the shortcut needs it off. */
  keysOff?: boolean
  deferred?: boolean
  deferredReason?: string
}

export interface ShortcutHelpSection {
  title: string
  entries: readonly ShortcutHelpEntry[]
}

/** The keys an action sits on, as the sheet and the buttons' titles show them. */
const ACTION_KEYS: Partial<Record<ShortcutAction, string>> = {
  'transport.spaceStop': 'Space',
  'transport.continue': 'Shift+Space',
  'transport.home': 'Home',
  'transport.record': 'F9',
  'marker.set': 'Shift+M',
  'marker.previous': ',',
  'marker.next': '.',
  'marker.rename': 'Mod+R',
  'transport.keep': 'Mod+Shift+C',
  'loop.toggle': 'Mod+L',
  'loop.duplicate': 'Mod+Shift+D',
  'view.follow': 'Mod+Shift+F',
  'grid.narrow': 'Mod+1',
  'grid.widen': 'Mod+2',
  'grid.triplet': 'Mod+3',
  'grid.snap': 'Mod+4',
  'view.fullScreen': 'Shift+F',
  'view.perform': 'Shift+P',
  'view.theory': 'Shift+T',
  'view.zoomIn': '+',
  'view.zoomOut': '-',
  'view.zoomAll': 'W',
  'view.mixer': 'M',
  'view.settings': 'Mod+,',
  'view.midiMap': 'Mod+M',
  'view.keyMap': 'Mod+Shift+K',
  'view.info': '?',
  'view.browser': 'Mod+Alt+B',
  'view.detail': 'Mod+Alt+L',
  'browser.focusFilter': 'Mod+F',
  'keyboard.toggle': 'N',
  'keyboard.octaveDown': 'Z',
  'keyboard.octaveUp': 'X',
  'overlay.shortcuts': 'Mod+/',
  'overlay.palette': 'Mod+K',
  'overlay.dismiss': 'Esc',
  'tool.select': '1',
  'tool.paint': '2',
  'tool.erase': '3',
  'tool.automate': '4',
  'tool.sketch': '5',
  'tool.drawMode': 'B',
  'tool.automationMode': 'A',
  'stroke.delete': 'Delete',
  'stroke.mute': '0',
  'stroke.reverse': 'R',
  'stroke.quantize': 'Mod+U',
  'stroke.vary': 'V',
  'stroke.duplicate': 'Mod+D',
  'stroke.copy': 'Mod+C',
  'stroke.cut': 'Mod+X',
  'stroke.paste': 'Mod+V',
  'stroke.merge': 'Mod+J',
  'stroke.split': 'Mod+E',
  'stroke.crop': 'Mod+Shift+J',
  'stroke.selectAll': 'Mod+A',
  'range.shorter': 'Shift+←',
  'range.longer': 'Shift+→',
  'nudge.left': '←',
  'nudge.right': '→',
  'mixer.solo': 'S',
  'control.reset': 'Delete',
  'device.swap': 'Q',
  'history.undo': 'Mod+Z',
  'history.redo': 'Mod+Shift+Z',
  'session.new': 'Mod+N',
  'session.open': 'Mod+O',
  'session.save': 'Mod+S',
  'session.saveAs': 'Mod+Shift+S',
  'session.export': 'Mod+Shift+R',
  'chord.nudgeDown': '[',
  'chord.nudgeUp': ']',
}

/** The keys of an action as written in this file ("Mod+L"); `formatShortcutKeys` makes them the platform's. */
export function shortcutKeys(action: ShortcutAction): string {
  if (isChordPick(action)) return `Shift+${chordPickDegree(action) + 1}`
  if (isMixerMute(action)) return `F${mixerMuteIndex(action) + 1}`
  return ACTION_KEYS[action] ?? ''
}

/** The keys of an action as this platform prints them: "⌘+L" on a Mac, "Ctrl+L" elsewhere. */
export function shortcutLabel(action: ShortcutAction, isMac: boolean = isMacPlatform()): string {
  return formatShortcutKeys(shortcutKeys(action), isMac)
}

/** Active bindings, grouped by what they are about, handled by resolveShortcutAction. */
export const SHORTCUT_SECTIONS: readonly ShortcutHelpSection[] = [
  {
    title: 'Transport',
    entries: [
      { keys: 'Space', description: 'Play from where the playhead was put / stop and return to it' },
      { keys: 'Shift+Space', description: 'Continue play / pause at current playhead' },
      {
        keys: 'Home',
        description:
          'Put the playhead at the start of the piece (Fn+← on a Mac laptop). Playing, it carries on from there',
      },
      { keys: 'F9', description: 'Record the live input onto the field / stop recording' },
      {
        keys: 'Mod+Shift+C',
        description: 'Keep what was just played as a stroke, with nothing armed',
      },
      { keys: '`', description: 'Keep, on one key: the key left of 1', own: true },
      {
        keys: 'Mod+L',
        description:
          'Loop Selection: with a stroke, several, or a part of one selected, the loop brace goes around it and the loop is on, so the timeline comes round on that stretch alone. Nothing is taken off the field: the rest is not heard meanwhile. Pressed again on the same selection, or with nothing selected, it switches the loop off and on. A click on the brace loops the whole piece again',
      },
      {
        keys: 'Click the ruler or the open field',
        description: 'Put the playhead there; playing, it carries on from that point',
      },
    ],
  },
  {
    title: 'Markers',
    entries: [
      {
        keys: 'Shift+M',
        description: 'Set a marker where the playhead is, or remove the one it stands on',
        own: true,
      },
      { keys: ', / .', description: 'Send the playhead to the marker before it, or the next one', own: true },
      {
        keys: 'Click a marker',
        description: 'Put the playhead on it; a double click plays from it, a drag moves it',
      },
      { keys: 'Mod+R', description: 'Name the selected marker' },
      {
        keys: 'Mod+Shift+K, then a marker, then a key',
        description: 'Give a marker a key of its own: the key then sends the playhead there',
      },
    ],
  },
  {
    title: 'Editing',
    entries: [
      { keys: '0', description: 'Mute or unmute the selected stroke, on the top row or the number pad; with a part selected, the part alone' },
      { keys: 'R', description: 'Play the selected stroke backwards, or forwards again; with a part selected, the part alone' },
      {
        keys: 'V',
        description: 'Again: another variant of its sound for the selected stroke, or with none selected for the strokes just laid',
        own: true,
      },
      {
        keys: 'Mod+D',
        description:
          'Duplicate the selected stroke, or the selected strokes together after the last of them; with a part selected, the part again right after itself; with none selected, the whole loop',
      },
      {
        keys: 'Mod+Shift+D',
        description:
          'Duplicate the loop: the piece is twice as long, with everything painted again in its second half',
      },
      {
        keys: 'Drag the end of the brace on the ruler',
        description: 'Make the piece longer or shorter, a step at a time; Length in the row above types it in seconds',
      },
      {
        keys: 'Drag from the open field',
        description:
          'With Select: select a part. The box takes the part of every stroke it crosses, between its two sides; over whole strokes it selects them. Copy, Cut, Delete, Duplicate, Split, Crop, Mute, Reverse and the arrow keys then work on the part alone',
      },
      { keys: 'Shift+drag along a stroke', description: 'With Select: select a part of that stroke' },
      {
        keys: 'Shift+← / Shift+→',
        description: 'With a part selected: move its end one step of the snap, shorter or longer. Shift+click moves its nearer end to the pointer',
      },
      { keys: 'Mod+C', description: 'Copy the selected strokes, or the selected part' },
      { keys: 'Mod+X', description: 'Cut the selected strokes or the selected part: copy it and take it off the field. A part leaves a gap in its stroke' },
      {
        keys: 'Mod+V',
        description:
          'Paste what was copied at the playhead, on the rows it came from; the playhead goes to its end, so pasting again lays the next one after it. A pasted part takes the place of what its sound had there',
      },
      {
        keys: 'Shift+click a stroke',
        description:
          'With Select: add the stroke to the selection, or take it out. Mute, Reverse, Delete and Merge, and Quantize in a piece read by BPM, then work on every stroke selected',
      },
      { keys: 'Mod+A', description: 'Select every stroke on the field' },
      {
        keys: 'Mod+J',
        description:
          'Merge the selected strokes into one stroke of one new sound, rendered to audio; a right-click on one of them has Merge too',
      },
      {
        keys: 'Mod+E',
        description:
          'Split at the playhead: the selected strokes it lies on are cut there, or with none selected every stroke it lies on. With a part selected, at both ends of the part. Each piece plays the part of the sound it had, and the part after the cut is selected. A right-click on a stroke has Split here, at the pointer',
      },
      {
        keys: 'Mod+Shift+J',
        description:
          'With a part selected: Crop. The part stays and the rest of its strokes goes; a right-click on the part has Crop too',
      },
      { keys: 'Mod+U', description: 'In a piece read by BPM: Quantize, which puts the selected stroke on the grid, its start and its end; with several selected, each of them' },
      { keys: 'Delete', description: 'Remove the selected strokes or marker; with a part selected, the part, which leaves a gap' },
      {
        keys: '← / →',
        description: 'Nudge the selected strokes, the selected part or the selected marker one step of the snap; with none selected, the playhead',
      },
      {
        keys: 'Mod+drag',
        macKeys: 'Alt+drag',
        description:
          'Drag a copy of a stroke: the stroke stays where it stood, and the copy lands on the snap. From a selected part, or from one of several selected strokes, a copy of all of it',
      },
      {
        keys: 'Drag a selected part',
        description:
          'Carry the part out of its stroke: it lands where it is let go, in place of what its sound had there. A drag on one of several selected strokes moves them together',
      },
      {
        keys: 'Double-click a stroke',
        description: 'Open the effects of its sound in the bottom bar',
      },
      { keys: 'Alt+drag', macKeys: 'Mod+drag', description: 'Move or trim a stroke freely, off the snap' },
      {
        keys: 'Mod+Z',
        description:
          'Undo the last edit: a stroke, the piece, a marker, a fader or knob of the mix, an effect. Held, it steps back through them',
      },
      { keys: 'Mod+Shift+Z', description: 'Redo (Ctrl+Y too)' },
      { keys: 'Mod+Shift+R', description: 'Open the export panel; with it open, export' },
    ],
  },
  {
    title: 'Session',
    entries: [
      {
        keys: 'Mod+N',
        description: 'Start a new session, after asking (a browser tab keeps this key: use File in the top bar)',
      },
      { keys: 'Mod+O', description: 'Open a session: from a file, or one saved to your account' },
      {
        keys: 'Mod+S',
        description:
          'Save: over the session\'s file in the desktop app, to your account when signed in; the app keeps the session by itself either way',
      },
      { keys: 'Mod+Shift+S', description: 'Save As: to a file you pick, and the session is on that file from then on' },
    ],
  },
  {
    title: 'Tools',
    entries: [
      { keys: 'B', description: 'Draw mode: the paint tool, or back to select' },
      { keys: 'A', description: 'Automation mode: the automate tool, or back to select', keysOff: true },
      { keys: '1 / 2 / 3 / 4 / 5', description: 'Select, paint, erase, automate or sketch', own: true },
      {
        keys: 'Mod+drag on the field',
        description:
          'With Paint, or with Select on the open field: sketch a sound to be made. From its start to its end, up for loud and down for soft; then say what it is',
        own: true,
      },
    ],
  },
  {
    title: 'View',
    entries: [
      { keys: 'Mod+Shift+F', description: 'Follow: the timeline moves with the playhead, or stays put' },
      {
        keys: 'Shift+F',
        description:
          'Full screen, and back. Pressed twice quickly: focus mode, the field alone with a hand of five sounds under it, and out of it again',
        own: true,
      },
      { keys: 'F', description: 'Full screen and focus mode, as Shift+F', own: true, keysOff: true },
      { keys: '+ / -', description: 'Zoom the timeline in or out (Mod+wheel zooms where the pointer is)' },
      { keys: 'W', description: 'Show the whole loop', keysOff: true },
      { keys: 'Mod+1 / Mod+2', description: 'In a piece read by BPM: make the grid narrower or wider' },
      { keys: 'Mod+3', description: 'In a piece read by BPM: triplet grid, on or off' },
      { keys: 'Mod+4', description: 'In a piece read by BPM: snap to grid, on or off' },
      {
        keys: 'M',
        description:
          'Show the mixer along the bottom. Again, and the bottom bar is as it was before: its chain, the perform deck, or folded. In focus mode the mixer comes up under the field, and M again puts it away',
      },
      { keys: 'Mod+Alt+M', description: 'The mixer, as M does: the usual key for it' },
      {
        keys: 'Shift+P',
        description:
          'Perform in the bottom bar: scenes, the sounds that are in, dials and cues. Again, and the bar shows what it showed before: the mix or a chain. In focus mode: the perform bar, or the hand again',
        own: true,
      },
      { keys: 'Mod+Alt+B', description: 'Show the browser, or put it away' },
      { keys: 'Mod+Alt+L', description: 'Fold the bottom bar down to one row, or open it again' },
      { keys: 'Mod+F', description: 'Search in the browser' },
      {
        keys: '↑ / ↓',
        description:
          'In a browser list: the row above or below, heard while Play on click is on. There Space plays or stops it, and Enter loads a preset or a chain and lays a sample across the whole piece',
        own: true,
      },
      { keys: 'Shift+Enter', description: 'In a browser list: hear the picked row, or stop it, whether Play on click is on or off' },
      {
        keys: 'Page Up / Page Down / Home / End',
        description:
          'In a browser list: a page of rows up or down, the first row or the last, picked as ↑ and ↓ pick. Home there leaves the playhead where it is',
      },
      { keys: 'Mod+,', description: 'Open the settings' },
      { keys: '?', description: 'Show or hide the info view: what the control under the pointer does' },
      { keys: 'Mod+/', description: 'Show keyboard shortcuts', own: true },
      {
        keys: 'Mod+K',
        description: 'Find: type a few letters of anything the app does, and Enter does it or says where it is done',
        own: true,
      },
      {
        keys: 'Mod+Enter',
        description:
          'In Find: hand what is typed to the agent, whatever row is lit. Enter does the same on Ask the agent, which is lit when no command has that name',
        own: true,
      },
      { keys: 'Esc', description: 'Dismiss overlays / blur active control' },
    ],
  },
  {
    title: 'Mixer and MIDI',
    entries: [
      { keys: 'F1 … F8', description: 'Mute or unmute strip 1 to 8 of the mixer' },
      { keys: 'S', description: 'Solo the selected sound', keysOff: true },
      {
        keys: 'Delete, on a knob or fader',
        description:
          'With the keys on a knob, a fader or a dial (after a click or a drag on it, or Tab): back to its default, as a double-click does. A switch goes back too: Tab puts the keys on it, since a click switches it. The selected stroke stays',
      },
      {
        keys: 'Q',
        description:
          'Swap an effect of the chain in the bottom bar for another: the one under the pointer, else the last. With the bar folded or on the Mix, the chain comes up first. Esc leaves it',
      },
      {
        keys: 'Mod+M',
        description:
          'MIDI Map mode: click a control, then move a knob or hit a pad to give it that; Mod+M or Esc to leave',
      },
      {
        keys: 'Mod+Shift+K',
        description:
          'Key Map mode: click a control, then press a key to give it that; a mapped key is no longer its shortcut. It is usually without Shift, on the key that is Find here',
      },
    ],
  },
  {
    title: 'Playing',
    entries: [
      {
        keys: 'N',
        description:
          'Computer keyboard on or off: its letters play notes, or are shortcuts. It is usually on M, which is the mixer here',
      },
      { keys: 'A S D F G H J K L', description: 'White keys, from C' },
      { keys: 'W E T Y U O P', description: 'Black keys' },
      { keys: 'Z', description: 'Octave down' },
      { keys: 'X', description: 'Octave up' },
      {
        keys: '[ / ]',
        description: 'Move the chord that plays one step round the ring, to its nearest relative',
        own: true,
      },
      { keys: 'Shift+1 … Shift+7', description: 'Swap the chord that plays for chord 1 to 7 of the key', own: true },
    ],
  },
] as const

export const SHORTCUT_HELP: readonly ShortcutHelpEntry[] = SHORTCUT_SECTIONS.flatMap(
  (section) => section.entries,
)

export function isMacPlatform(
  userAgent: string = typeof navigator !== 'undefined' ? navigator.userAgent : '',
): boolean {
  return /Mac|iPhone|iPad|iPod/i.test(userAgent)
}

/** An entry's keys as this platform has them, before `formatShortcutKeys` names the modifiers. */
export function entryKeys(entry: ShortcutHelpEntry, isMac: boolean): string {
  return isMac ? (entry.macKeys ?? entry.keys) : entry.keys
}

/** The modifiers a drag on the field reads off its pointer. */
export interface DragKeys {
  altKey: boolean
  metaKey?: boolean
  ctrlKey?: boolean
}

/**
 * The modifier that makes a drag of a stroke carry a copy and leave the
 * stroke where it stood: Option on a Mac, Ctrl elsewhere.
 */
export const DRAG_COPY_KEYS = { mac: 'Alt', other: 'Mod' } as const
/** And the one that lets a drag go of the grid: Cmd on a Mac, Alt elsewhere. */
export const DRAG_FREE_KEYS = { mac: 'Mod', other: 'Alt' } as const

/** A drag of a stroke by its body carries a copy while this is held. */
export function dragCopies(event: DragKeys, isMac: boolean = isMacPlatform()): boolean {
  return isMac ? event.altKey : event.ctrlKey === true
}

/**
 * The same drag lets go of the grid. On a Mac, Option is taken by the copy,
 * so only Cmd does; elsewhere Alt does, as for every other drag on the field.
 */
export function dragMovesFree(event: DragKeys, isMac: boolean = isMacPlatform()): boolean {
  return event.metaKey === true || (!isMac && event.altKey)
}

/**
 * The modifier that makes a press of the brush, or of the select tool on the
 * open field, draw a sketch: a sound to be made, not one to be laid down.
 * Cmd on a Mac, Ctrl elsewhere. There is no usual key for it, so the key is the
 * app's own; it takes Cmd from leaving the grid while painting, which Alt
 * still does. (Ctrl on a Mac is the other mouse button.)
 */
export const DRAG_SKETCH_KEYS = 'Mod'

/** A press on the field with this held draws a sketch. */
export function dragSketches(event: DragKeys, isMac: boolean = isMacPlatform()): boolean {
  return isMac ? event.metaKey === true : event.ctrlKey === true
}

/** The sketch modifier as this platform prints it: "⌘" on a Mac, "Ctrl" elsewhere. */
export function dragSketchLabel(isMac: boolean = isMacPlatform()): string {
  return formatShortcutKeys(DRAG_SKETCH_KEYS, isMac)
}

/** The copy modifier as this platform prints it: "⌥" on a Mac, "Ctrl" elsewhere. */
export function dragCopyLabel(isMac: boolean = isMacPlatform()): string {
  return formatShortcutKeys(isMac ? DRAG_COPY_KEYS.mac : DRAG_COPY_KEYS.other, isMac)
}

/** The modifier that frees a move of the grid as this platform prints it: "⌘" on a Mac, "Alt" elsewhere. */
export function dragFreeLabel(isMac: boolean = isMacPlatform()): string {
  return formatShortcutKeys(isMac ? DRAG_FREE_KEYS.mac : DRAG_FREE_KEYS.other, isMac)
}

/** Platform modifier glyph/label for cheat-sheet display. */
export function modLabel(isMac: boolean): string {
  return isMac ? '⌘' : 'Ctrl'
}

export function formatShortcutKeys(keys: string, isMac: boolean): string {
  const withMod = keys.split('Mod').join(modLabel(isMac))
  // The key goes by the platform's name for it.
  return isMac ? withMod.split('Alt').join('⌥') : withMod
}

export function isTypingTarget(target: EventTarget | null): boolean {
  // Node/unit tests may lack DOM globals — treat as non-typing.
  if (typeof Element === 'undefined' || typeof HTMLElement === 'undefined') return false
  if (!(target instanceof Element)) return false
  if (typeof HTMLInputElement !== 'undefined' && target instanceof HTMLInputElement) {
    const type = target.type
    // Non-text inputs should not suppress transport shortcuts.
    if (
      type === 'button' ||
      type === 'checkbox' ||
      type === 'radio' ||
      type === 'range' ||
      type === 'file' ||
      type === 'submit' ||
      type === 'reset' ||
      type === 'image' ||
      type === 'color'
    ) {
      return false
    }
    return true
  }
  if (
    (typeof HTMLTextAreaElement !== 'undefined' && target instanceof HTMLTextAreaElement) ||
    (typeof HTMLSelectElement !== 'undefined' && target instanceof HTMLSelectElement)
  ) {
    return true
  }
  if (target instanceof HTMLElement && target.isContentEditable) return true
  return Boolean(target.closest('[contenteditable=""], [contenteditable="true"]'))
}

/** A typing target that holds text of its own, with the browser's undo for it: every one but a list. */
export function isTextEntryTarget(target: EventTarget | null): boolean {
  if (!isTypingTarget(target)) return false
  return !(typeof HTMLSelectElement !== 'undefined' && target instanceof HTMLSelectElement)
}

/** Controls the arrow keys already move: a stroke is not nudged from inside one. */
const ARROW_CONTROLS =
  'input, select, textarea, [role="slider"], [role="spinbutton"], [role="listbox"], [role="option"], [role="menu"], [role="menuitem"], [role="dialog"]'

export function takesArrowKeys(target: EventTarget | null): boolean {
  if (typeof Element === 'undefined' || !(target instanceof Element)) return false
  return target.closest(ARROW_CONTROLS) !== null
}

/** The knob, fader or dial a key press is on, when it is on one. */
export function sliderOf(target: EventTarget | null): HTMLElement | null {
  if (typeof Element === 'undefined' || !(target instanceof Element)) return null
  return target.closest<HTMLElement>('[role="slider"]')
}

function hasMod(event: KeyEventDescriptor): boolean {
  return event.metaKey || event.ctrlKey
}

function bareKey(event: KeyEventDescriptor): boolean {
  return !event.metaKey && !event.ctrlKey && !event.altKey
}

/**
 * The letter a key types, lower-cased. With Alt held, or on a layout without
 * Latin letters, the key types something else and its place names it.
 */
export function letterOf(event: Pick<KeyEventDescriptor, 'key' | 'code'>): string | null {
  if (/^[a-z]$/i.test(event.key)) return event.key.toLowerCase()
  const placed = /^Key([A-Z])$/.exec(event.code)
  return placed ? placed[1].toLowerCase() : null
}

/** True when a key press is one of the computer keyboard's notes, and so not a shortcut while it is on. */
export function isNoteKey(key: string): boolean {
  return NOTE_KEYS.has(key.toLowerCase())
}

/** Undo or redo, when the keys are theirs: Mod+Z, Mod+Shift+Z, and Ctrl+Y where that is the habit. */
function historyAction(event: KeyEventDescriptor): ShortcutAction | null {
  if (!hasMod(event) || event.altKey) return null
  const letter = letterOf(event)
  if (letter === 'z') return event.shiftKey ? 'history.redo' : 'history.undo'
  // Redo where that is the habit: Ctrl+Y on Windows.
  if (letter === 'y' && !event.shiftKey) return event.ctrlKey && !event.metaKey ? 'history.redo' : null
  return null
}

/**
 * Held, these step on: undo and redo through the history, and an
 * arrow walks the nudge along the grid. Every other key acts once per press.
 */
function repeatsOnHold(action: ShortcutAction): boolean {
  return (
    action === 'history.undo' ||
    action === 'history.redo' ||
    action === 'nudge.left' ||
    action === 'nudge.right' ||
    action === 'range.shorter' ||
    action === 'range.longer'
  )
}

/**
 * Resolve a key event descriptor to a shortcut action, or null if ignored.
 * Pure: no DOM, no side effects — unit-tested.
 */
export function resolveShortcutAction(event: KeyEventDescriptor): ShortcutAction | null {
  const action = resolveKey(event)
  if (action === null || (event.repeat && !repeatsOnHold(action))) return null
  return action
}

function resolveKey(event: KeyEventDescriptor): ShortcutAction | null {
  // Esc dismisses even from typing contexts (leave a field / close sheet).
  if (event.key === 'Escape') {
    return 'overlay.dismiss'
  }

  // Ctrl and Cmd held together are neither platform's Mod. On a Mac the pair is the
  // system's and the window's: Ctrl+Cmd+F is full screen, in a browser and in the desktop app's menu.
  if (event.metaKey && event.ctrlKey) return null

  if (event.typing) {
    // Find is reached from anywhere: its key types nothing, in a field or a list.
    if (!event.overlayOpen && hasMod(event) && !event.shiftKey && !event.altKey && letterOf(event) === 'k') {
      return 'overlay.palette'
    }
    // Otherwise a field of text keeps every key, undo among them: there it takes back what was typed.
    return (event.textEntry ?? true) || event.overlayOpen ? null : historyAction(event)
  }

  // While a dismissible overlay is open, only Escape acts — avoid transport /
  // loop / seek firing while the user reads the cheat sheet.
  if (event.overlayOpen) return null

  const letter = letterOf(event)
  const mod = hasMod(event)

  // "?" can arrive as Shift+/ depending on layout — accept both key and code.
  if (bareKey(event) && (event.key === '?' || (event.code === 'Slash' && event.shiftKey))) {
    return 'view.info'
  }
  // The sheet is the app's own: Mod+/ has no usual job and is free in the browsers. On
  // the layouts that type "/" shifted, shift comes with the key; by place it
  // must be bare, or Mod+Shift+/ would take the sheet from "?" on a US board.
  // Many layouts have the minus at that place, and Mod+- is the browser's zoom: it stays the browser's.
  if (mod && !event.altKey && (event.key === '/' || (event.code === 'Slash' && !event.shiftKey && event.key !== '-'))) {
    return 'overlay.shortcuts'
  }

  if (event.code === 'Space' || event.key === ' ') {
    if (event.altKey || mod) return null
    return event.shiftKey ? 'transport.continue' : 'transport.spaceStop'
  }

  if (bareKey(event) && !event.shiftKey) {
    if (event.key === 'Home' || event.code === 'Home') return 'transport.home'

    // The function keys: F1 to F8 mute the mixer's strips, F9 is Record.
    const fn = /^F([1-9])$/.exec(event.code || event.key)
    if (fn) return fn[1] === '9' ? 'transport.record' : MIXER_MUTES[Number(fn[1]) - 1]

    // Left and right nudge what is selected by the grid.
    if (!event.arrowsTaken) {
      if (event.key === 'ArrowLeft' || event.code === 'ArrowLeft') return 'nudge.left'
      if (event.key === 'ArrowRight' || event.code === 'ArrowRight') return 'nudge.right'
    }
  }
  // With Shift they move the end of the selected part. With no part
  // selected they are nobody's.
  if (bareKey(event) && event.shiftKey && event.rangeSelected && !event.arrowsTaken) {
    if (event.key === 'ArrowLeft' || event.code === 'ArrowLeft') return 'range.shorter'
    if (event.key === 'ArrowRight' || event.code === 'ArrowRight') return 'range.longer'
  }

  // Zoom on + and -: the two keys left of Backspace (by place,
  // so the brackets stay the chords' on every layout) and the numpad's. + is
  // Shift+= on most layouts, so shift is not asked about.
  if (bareKey(event) && (event.code === 'Equal' || event.code === 'NumpadAdd')) {
    return 'view.zoomIn'
  }
  if (bareKey(event) && (event.code === 'Minus' || event.code === 'NumpadSubtract')) {
    return 'view.zoomOut'
  }

  // Keep on one key: the key left of 1, by place, which the usual keys leave free.
  if (bareKey(event) && !event.shiftKey && event.code === 'Backquote') return 'transport.keep'

  // 0 is the usual key for the mute of what is selected: on the top row by
  // place and on the number pad while it types its figure (with Num Lock off
  // that key is Insert).
  if (bareKey(event) && !event.shiftKey && (event.code === 'Digit0' || (event.code === 'Numpad0' && event.key === '0'))) {
    return 'stroke.mute'
  }

  // The tools with no usual key sit on the digits, which no note key uses.
  if (bareKey(event) && !event.shiftKey) {
    switch (event.code) {
      case 'Digit1':
        return 'tool.select'
      case 'Digit2':
        return 'tool.paint'
      case 'Digit3':
        return 'tool.erase'
      case 'Digit4':
        return 'tool.automate'
      case 'Digit5':
        return 'tool.sketch'
      case 'Delete':
      case 'Backspace':
        // Delete is about what has the keys: on a knob it is the knob's way back to its default.
        return event.onSlider ? 'control.reset' : 'stroke.delete'
    }
    // The number pad's Del is Delete while Num Lock is off: the key says so, at the place of the pad's point.
    if (event.key === 'Delete') return event.onSlider ? 'control.reset' : 'stroke.delete'
  }

  // The chord control: brackets step round the ring, shifted digits name a chord of the key.
  if (bareKey(event) && !event.shiftKey) {
    if (event.code === 'BracketLeft') return 'chord.nudgeDown'
    if (event.code === 'BracketRight') return 'chord.nudgeUp'
    // Markers: there are no usual keys for them, so the two beside M step between them.
    if (event.code === 'Comma') return 'marker.previous'
    if (event.code === 'Period') return 'marker.next'
  }
  // M is the mixer; shifted, it sets a marker.
  if (bareKey(event) && event.shiftKey && letter === 'm') return 'marker.set'
  if (bareKey(event) && event.shiftKey) {
    const digit = /^Digit([1-7])$/.exec(event.code)
    if (digit) return CHORD_PICKS[Number(digit[1]) - 1]
  }

  // Follow is on its usual keys: Ctrl+Shift+F, or Alt+Shift+F as on a Mac.
  if (event.shiftKey && letter === 'f' && mod !== event.altKey) {
    return 'view.follow'
  }
  // Full screen is the app's own: Shift+F whatever the computer keyboard is doing, where a bare F is a note.
  if (bareKey(event) && event.shiftKey && letter === 'f') return 'view.fullScreen'
  // Perform is the app's own too: Shift+P whatever the computer keyboard is doing, where a bare P is a note.
  if (bareKey(event) && event.shiftKey && letter === 'p') return 'view.perform'
  // Theory push-pop navigation pane: Shift+T.
  if (bareKey(event) && event.shiftKey && letter === 't') return 'view.theory'

  // The grid, on its usual keys: Mod+1 narrows it, Mod+2 widens it, Mod+3 is triplets and Mod+4 the snap. By
  // place, so they are the same keys on every layout. A piece read by time has no grid, and the keys stay the browser's.
  if (mod && !event.altKey && !event.shiftKey && event.gridShown) {
    switch (event.code) {
      case 'Digit1':
        return 'grid.narrow'
      case 'Digit2':
        return 'grid.widen'
      case 'Digit3':
        return 'grid.triplet'
      case 'Digit4':
        return 'grid.snap'
    }
  }

  // Mod and a letter, each on its usual key.
  if (mod && letter !== null) {
    if (event.altKey) {
      if (event.shiftKey) return null
      // Mod+Alt+M shows and hides the mixer (a bare M does the same), B the browser and L the bottom bar.
      if (letter === 'm') return 'view.mixer'
      if (letter === 'b') return 'view.browser'
      if (letter === 'l') return 'view.detail'
      return null
    }
    const history = historyAction(event)
    if (history) return history
    if (event.shiftKey) {
      // Export.
      if (letter === 'r') return 'session.export'
      // Keep: what was just played is kept, with nothing armed.
      if (letter === 'c') return 'transport.keep'
      // Duplicate, of the whole loop.
      if (letter === 'd') return 'loop.duplicate'
      // Save As.
      if (letter === 's') return 'session.saveAs'
      // Key Map mode, usually on Mod+K: that key finds things here.
      if (letter === 'k') return 'view.keyMap'
      // Crop: the selected part stays and the rest of its strokes goes. With no part selected the key stays the browser's.
      if (letter === 'j') return event.rangeSelected ? 'stroke.crop' : null
      return null
    }
    switch (letter) {
      // Cut, Copy and Paste are about the selected stroke. With none, or with
      // text selected on the page, the keys stay the browser's.
      case 'c':
        return event.strokeSelected && !event.textSelected ? 'stroke.copy' : null
      case 'x':
        return event.strokeSelected && !event.textSelected ? 'stroke.cut' : null
      case 'v':
        return event.strokeCopied ? 'stroke.paste' : null
      case 'd':
        return 'stroke.duplicate'
      // Select All: every stroke on the field. With text selected on the page the key stays the browser's.
      case 'a':
        return event.textSelected ? null : 'stroke.selectAll'
      // Merge: the selected strokes become one. With none selected the key stays the browser's.
      case 'j':
        return event.strokeSelected ? 'stroke.merge' : null
      // Split, at the playhead: the strokes selected, or with none every stroke it lies on. With text selected on
      // the page the key stays the browser's, which on a Mac takes that text to its search.
      case 'e':
        return event.textSelected ? null : 'stroke.split'
      case 'u':
        // Quantize, onto the grid: with no stroke selected, or in a piece read by time, the key stays the browser's own.
        return event.strokeSelected && event.gridShown ? 'stroke.quantize' : null
      case 'f':
        return 'browser.focusFilter'
      case 'k':
        // The app's own: the list of everything it does, found by name.
        return 'overlay.palette'
      case 'l':
        return 'loop.toggle'
      case 'm':
        return 'view.midiMap'
      case 'n':
        // A new session. A browser tab opens a window of its own on this key and never hands it over.
        return 'session.new'
      case 'o':
        return 'session.open'
      case 'r':
        // Rename. With no marker selected the key stays the browser's own (reload).
        return event.markerSelected ? 'marker.rename' : null
      case 's':
        // The arrangement saves by itself; Mod+S saves it to its file or to the account, or writes it now, and keeps the browser's own save dialog away.
        return 'session.save'
    }
    return null
  }

  // The settings.
  if (mod && !event.altKey && !event.shiftKey && (event.key === ',' || event.code === 'Comma')) {
    return 'view.settings'
  }

  // Bare letters. The ones that are no note key work whatever the computer keyboard is doing.
  if (bareKey(event) && !event.shiftKey && letter !== null) {
    switch (letter) {
      case 'b':
        return 'tool.drawMode'
      case 'm':
        // The app's own: the mixer on one key, in focus mode and out of it.
        return 'view.mixer'
      case 'n':
        // Usually on M, moved one key to the left to leave M to the mixer.
        return 'keyboard.toggle'
      case 'q':
        // Swap: the effect in hand gives its place to the one picked from the list.
        return 'device.swap'
      case 'r':
        return 'stroke.reverse'
      case 'v':
        // The app's own: Again.
        return 'stroke.vary'
    }
    if (event.computerKeys) {
      // Z and X shift the octave; every other letter is a note or nothing.
      if (letter === 'z') return 'keyboard.octaveDown'
      if (letter === 'x') return 'keyboard.octaveUp'
      return null
    }
    switch (letter) {
      case 'a':
        return 'tool.automationMode'
      case 's':
        return 'mixer.solo'
      case 'w':
        return 'view.zoomAll'
      // With the computer keyboard off a bare F is free, and does what Shift+F does.
      case 'f':
        return 'view.fullScreen'
    }
  }

  return null
}

/** Shift the computer-keyboard octave offset, clamped to the playable MIDI range. */
export function shiftKeyboardOctave(offset: number, delta: number): number {
  return Math.min(KEYBOARD_OCTAVE_MAX, Math.max(KEYBOARD_OCTAVE_MIN, offset + delta))
}

/** MIDI note for a layout key at the given octave offset, clamped to 0–127. */
export function applyKeyboardOctave(baseNote: number, octaveOffset: number): number {
  return Math.min(127, Math.max(0, baseNote + octaveOffset * 12))
}

/** Display name for a MIDI note (MIDI 60 = C4). */
export function keyboardNoteLabel(midiNote: number): string {
  const clamped = Math.min(127, Math.max(0, Math.round(midiNote)))
  const pitchClass = clamped % 12
  const octave = Math.floor(clamped / 12) - 1
  return `${PITCH_CLASS_NAMES[pitchClass]}${octave}`
}

/** Whether the resolved action should call preventDefault (Space scroll, etc.). */
export function shouldPreventDefault(action: ShortcutAction): boolean {
  // F1 to F8 are the browser's own (help, find, reload) unless they are kept from it.
  if (isChordPick(action) || isMixerMute(action)) return true
  switch (action) {
    case 'transport.spaceStop':
    case 'transport.continue':
    case 'transport.home':
    case 'transport.record':
    case 'transport.keep':
    case 'loop.toggle':
    case 'loop.duplicate':
    case 'view.follow':
    case 'view.mixer':
    case 'view.browser':
    case 'view.detail':
    case 'view.settings':
    case 'view.midiMap':
    case 'view.keyMap':
    case 'marker.rename':
    case 'browser.focusFilter':
    case 'keyboard.octaveDown':
    case 'keyboard.octaveUp':
    case 'overlay.shortcuts':
    case 'overlay.palette':
    case 'overlay.dismiss':
    case 'stroke.duplicate':
    case 'stroke.copy':
    case 'stroke.cut':
    case 'stroke.paste':
    case 'stroke.merge':
    // Mod+E is the address bar's search in some browsers.
    case 'stroke.split':
    // Mod+Shift+J is the browser's downloads, or its console.
    case 'stroke.crop':
    // Shift and an arrow stretches a selection of text.
    case 'range.shorter':
    case 'range.longer':
    case 'stroke.selectAll':
    case 'nudge.left':
    case 'nudge.right':
    case 'history.undo':
    case 'history.redo':
    case 'session.new':
    case 'session.open':
    case 'session.save':
    case 'session.saveAs':
    case 'session.export':
    case 'chord.nudgeDown':
    case 'chord.nudgeUp':
    // The list it opens has a search field: the letter is not typed into it.
    case 'device.swap':
    // Mod with a figure is a tab of the browser's: the grid's keys are kept from it.
    case 'grid.narrow':
    case 'grid.widen':
    case 'grid.triplet':
    case 'grid.snap':
    // Mod+U is the page's source in some browsers.
    case 'stroke.quantize':
      return true
    case 'view.zoomIn':
    case 'view.zoomOut':
    case 'view.zoomAll':
    case 'view.fullScreen':
    case 'view.perform':
    case 'view.theory':
    case 'view.info':
    case 'keyboard.toggle':
    case 'tool.select':
    case 'tool.paint':
    case 'tool.erase':
    case 'tool.automate':
    case 'tool.sketch':
    case 'tool.drawMode':
    case 'tool.automationMode':
    case 'stroke.delete':
    case 'stroke.mute':
    case 'stroke.reverse':
    case 'stroke.vary':
    case 'mixer.solo':
    case 'control.reset':
    case 'marker.set':
    case 'marker.previous':
    case 'marker.next':
      return false
    default: {
      const _exhaustive: never = action
      return _exhaustive
    }
  }
}
