// What a station in control mode, a remote, does with each agent tool, each
// key of the keymap and each command of Find. A remote makes no sound and has
// no audio engine: the piece on its screen is the main station's, followed
// edit by edit. So a thing asked for there comes to one of three.
//
//   here    runs on this station, against the piece it follows: an edit to
//           the piece, which the main station is handed like any edit made on
//           a remote; reading the piece; and what is this station's own view.
//   main    is sent to the main station, the one that plays, and run there:
//           whatever sounds, moves the transport, reads the engine, steps the
//           history or performs. The answer comes back.
//   refuse  is not done from a remote in this version. A sentence says so,
//           names the main station and says what to do instead.
//
// The whole answer is in this one file, so it is read in one go and held to
// the tools in one go: `station-routes.test.ts` fails for a tool with no row,
// for a row whose tool is gone, and for a key or a command of Find that comes
// to no route. Adding a tool means adding its row here.
//
// The main station asks the same table which calls it runs for another
// station (`mainStationCheck`), and it asks by the tool's name alone. So no
// tool goes to the main station for some arguments and is refused for others:
// the main station could not tell the two apart. A tool that does two things
// is routed whole, or runs here but for the arguments its row names.
//
// Nothing is imported here but types: the tools and the page read this file,
// not the other way round.

import type { ChordPickAction, MixerMuteAction, ShortcutAction } from '@/pages/live/keymap'

export type StationRoute = 'here' | 'main' | 'refuse'

/**
 * Why a remote refuses: the things that are worked on the main station alone
 * in this version. `refusalSentence` has the sentence for each.
 */
export type RefusalReason =
  | 'session'
  | 'export'
  | 'upload'
  | 'recording'
  | 'keep'
  | 'live-input'
  | 'mixer'
  | 'chain'
  | 'sounds'
  | 'audio'

/** Where one call or one press goes on a remote. */
export type Routed = { route: 'here' } | { route: 'main' } | { route: 'refuse'; reason: RefusalReason }

/**
 * A tool's row. One that runs here may pick out, by their arguments, the
 * calls that go to the main station instead. Only a row that runs here has
 * that second case: see the head of the file.
 */
export type ToolRow =
  | { route: 'here'; main?: (args: unknown) => boolean }
  | { route: 'main' }
  | { route: 'refuse'; reason: RefusalReason }

const HERE: ToolRow = { route: 'here' }
const MAIN: ToolRow = { route: 'main' }

function refuse(reason: RefusalReason): ToolRow {
  return { route: 'refuse', reason }
}

/** Runs here, but for the calls `main` picks out, which go to the main station. */
function hereUnless(main: (args: unknown) => boolean): ToolRow {
  return { route: 'here', main }
}

/** One of a call's arguments by name; undefined for a call whose arguments are no object. */
export function field(args: unknown, name: string): unknown {
  return typeof args === 'object' && args !== null ? (args as Record<string, unknown>)[name] : undefined
}

// Session and layout. The session cell is switched off whole on a remote: the piece is the main station's, and nothing reads or writes this station's own saves while it follows.
const SESSION = {
  get_state: HERE,
  get_guide: HERE,
  // Sent on, so that the answer is about the audio there is: running, or held until someone presses on the main station. A remote has none to start, and here the call would wait for an engine that never comes.
  start_audio: MAIN,
  set_theme: HERE,
  set_plate_look: HERE,
  set_layout: HERE,
  get_picks: HERE,
  set_starred: HERE,
  set_outside_agent: HERE,
  set_agent_key: HERE,
  set_agent_model: HERE,
  // Which copy of the app this is and whether there is a newer one is the app's own, on any station.
  set_app_update: HERE,
  ask_app_permission: HERE,
  save_now: refuse('session'),
  // The engine's own count of its load and its dropouts.
  get_performance: MAIN,
  new_session: refuse('session'),
  // The start is a reverb on the master and the master's tools with it, drawn from what the machine that plays has: it is drawn there, and comes back as edits.
  set_start: MAIN,
  // Reading the saved sessions is refused with the rest: there is nothing a remote may do with one.
  list_saved_sessions: refuse('session'),
  save_session: refuse('session'),
  open_session: refuse('session'),
  delete_saved_session: refuse('session'),
  sync_session: refuse('session'),
  settle_newer_save: refuse('session'),
  save_session_file: refuse('session'),
  open_session_file: refuse('session'),
  list_piece_folders: HERE,
  remove_piece_folder: refuse('session'),
  // The account's name and the site's invitations are the account's, whichever station asks.
  set_account_name: HERE,
  invite_person: HERE,
  // Who a saved session is shared with, and a copy of one, go with the rest of the saved sessions.
  share_session: refuse('session'),
  copy_shared_session: refuse('session'),
  find_tools: HERE,
  // The agent's own notes on a kind of sound: pages of the app, the same on any station.
  get_notes: HERE,
} satisfies Record<string, ToolRow>

// Transport and timeline. What moves the playhead or the clock is the main station's; how the piece is set up is an edit.
const TRANSPORT = {
  set_transport: MAIN,
  seek: MAIN,
  // Speed 1 lets go of the tape. A letting go is sent however late, and is never refused.
  set_tape_speed: MAIN,
  set_timeline_view: HERE,
  set_loop: HERE,
  set_loop_brace: HERE,
  set_length: HERE,
  insert_bars: HERE,
  // The note is this station's own, and extending the piece is an edit like its length.
  answer_loop_offer: HERE,
  // How the piece is read and its time signature are edits, set up as its length is; the grid is this station's own view.
  set_time: HERE,
  set_realign: HERE,
  set_pass: MAIN,
  set_seed: HERE,
  // An edit to the piece, but one that moves the clock under a playing transport: the main station makes it, and every playhead follows from there.
  set_tempo: MAIN,
  // Reading it and setting it alike: the tempo and the audio that are shared are the main station's.
  set_link: MAIN,
  // The history is the main station's: a remote keeps none of its own.
  undo: MAIN,
  redo: MAIN,
  set_marker: HERE,
  remove_marker: HERE,
  go_to_marker: MAIN,
} satisfies Record<string, ToolRow>

// Sounds, and making them. A remote paints the sounds the main station can play. A made sound, a take and a local file are kept in one browser under a number that names another sound elsewhere, so they are made, measured and deleted where they are played.
const SOUNDS = {
  // What this station's browser offers, which on a remote is what the main station can play.
  list_sounds: HERE,
  // Which folder this copy of the app watches is the app's own, on any station. Its files are not what a remote lists, and the answer says so.
  set_watched_folder: HERE,
  // A sound's recipe is kept where it was made, and measuring it takes an engine.
  get_sound: MAIN,
  audition_sound: MAIN,
  // Lets go of an audition: sent however late, and never refused.
  stop_audition: MAIN,
  save_sound_to_library: refuse('sounds'),
  delete_library_sound: refuse('sounds'),
  // Which folders this copy of the app lists under Local is the app's own, on any station. Their files are not what a remote lists, and the answer says so.
  list_local_folders: HERE,
  remove_local_folder: refuse('sounds'),
  clear_local_sounds: refuse('sounds'),
  // Read where everything they describe is made and heard.
  list_devices: MAIN,
  get_device: MAIN,
  create_sound: refuse('sounds'),
  update_sound: refuse('sounds'),
  delete_sound: refuse('sounds'),
  generate_sound: refuse('sounds'),
} satisfies Record<string, ToolRow>

// Presets and chains. The pickers are switched off on a remote; an audition is a sound like any other.
const PATCHES = {
  // The lists are read where they are auditioned, measured and loaded: a made preset is kept in one browser.
  list_patches: MAIN,
  list_packs: MAIN,
  get_patch: MAIN,
  load_preset: refuse('chain'),
  load_chain: refuse('chain'),
  add_chain: refuse('chain'),
  audition_patch: MAIN,
  measure_patch: MAIN,
  save_preset: refuse('chain'),
  save_chain: refuse('chain'),
  delete_patch: refuse('chain'),
} satisfies Record<string, ToolRow>

// Strokes, proposals, sketches and the hand: the piece and this station's own tools. A remote paints.
const STROKES = {
  list_strokes: HERE,
  add_strokes: HERE,
  update_strokes: HERE,
  // Which variant of a sound comes next is the main station's to say, and its audio is rendered there.
  vary_strokes: MAIN,
  // The audio of each chord is rendered where it sounds.
  set_stroke_chords: MAIN,
  // The ways a stroke can be played are read off its sound's notes, which are where the sound is rendered; a
  // stroke's id does not say what kind its sound is, so the call goes whole.
  list_stroke_ways: MAIN,
  // The audio of each pass of a way is rendered where it sounds.
  set_stroke_way: MAIN,
  // What a stroke plays on the passes it is coming to is read off the piece this station follows.
  list_stroke_passes: HERE,
  // A pass is heard where the audio is.
  play_stroke_pass: MAIN,
  // The audio of the pass a stroke is kept on, and of each chord of one let move again, is rendered where it sounds.
  set_stroke_stay: MAIN,
  remove_strokes: HERE,
  duplicate_strokes: HERE,
  erase_span: HERE,
  split_strokes: HERE,
  // A part of strokes, selected or edited: the selection is this page's own, and the edit is an edit like any other.
  select_span: HERE,
  edit_span: HERE,
  clear_strokes: HERE,
  set_depth: HERE,
  set_age: HERE,
  set_vibe: HERE,
  select_stroke: HERE,
  // A merge makes a sound: the strokes are rendered to one take on the engine that plays them, and the take is kept there.
  merge_strokes: refuse('sounds'),
  set_paint_tool: HERE,
  set_brush: HERE,
  propose_strokes: HERE,
  list_proposals: HERE,
  resolve_proposals: HERE,
  sketch_sound: HERE,
  list_sketches: HERE,
  fill_sketch: HERE,
  drop_sketches: HERE,
  get_hand: HERE,
  deal_hand: HERE,
  set_hand: HERE,
  // The hand thrown is this station's own, the one it shows. The throw is laid here as one edit, which is one step of the main station's history, and Scatter again asks that station to take that step back and no other.
  scatter_hand: HERE,
} satisfies Record<string, ToolRow>

// The visuals: pictures that follow the music, kept in the piece. Adding, changing and removing one are edits like a stroke's, and so are the pedals laid on the picture; what there is to draw with is the app's own, the same on every station; the tab, the section, the picture behind the strokes, the picture filling the window and the picture in a window of its own are this station's view.
const VISUALS = {
  list_visual_styles: HERE,
  list_visual_presets: HERE,
  get_visuals: HERE,
  get_visual_sync: HERE,
  add_visual: HERE,
  update_visual: HERE,
  // The saved looks and the ones just made are this browser's own, and putting one on a visual is an edit like any other.
  randomize_visual: HERE,
  list_visual_looks: HERE,
  save_visual_look: HERE,
  delete_visual_look: HERE,
  remove_visual: HERE,
  set_visual_look: HERE,
  show_visuals: HERE,
  // An effect is found in the engine, by its place in its chain: laying one is the main station's, as reading a chain is. Taking one off names it by its number in the piece, and runs here.
  lay_pedal: MAIN,
  lift_pedal: HERE,
} satisfies Record<string, ToolRow>

// The mixer and the chains. Both are switched off on a remote, and what they read (levels, meters, the devices as they stand) is the engine's.
const MIX = {
  get_mix: MAIN,
  // The ears are on the engine, and the timeline that is played for them is the main station's.
  listen: MAIN,
  set_sound_mix: refuse('mixer'),
  set_channel_mix: refuse('mixer'),
  // The peaks a strip holds are read where the sound is: a remote's strips hold none.
  reset_peaks: refuse('mixer'),
  // Which sounds share a strip is the mix as much as a strip's level is.
  merge_channels: refuse('mixer'),
  split_channel: refuse('mixer'),
  set_strip_tools: refuse('mixer'),
  set_control: refuse('mixer'),
  get_channel: MAIN,
  // Which channel the bottom bar shows is this station's view, though the chain it shows is switched off.
  show_channel: HERE,
  set_instrument: refuse('chain'),
  set_instrument_params: refuse('chain'),
  // Made instruments are in the library of the station that plays, with the takes that hold their sounds.
  list_instruments: MAIN,
  load_instrument: refuse('chain'),
  rename_instrument: refuse('chain'),
  delete_instrument: refuse('chain'),
  // An edit is the piece's while it plays the instrument, and else the instrument's, in the library of the station that plays.
  edit_instrument_sounds: refuse('chain'),
  // Auditions: heard on the main station, on the instrument or the sound it has.
  audition_instrument_preset: MAIN,
  audition_instrument: MAIN,
  audition_effect_preset: MAIN,
  add_effect: refuse('chain'),
  update_effect: refuse('chain'),
  // An LFO on a knob is part of the chain, and is worked out by the effect that sounds.
  set_knob_lfo: refuse('chain'),
  remove_knob_lfo: refuse('chain'),
  move_effect: refuse('chain'),
  remove_effect: refuse('chain'),
  replace_effect: refuse('chain'),
  save_effect_preset: refuse('chain'),
  delete_effect_preset: refuse('chain'),
  open_device_window: refuse('chain'),
  // The plug-ins are those of the machine that plays: read from it, and scanned and set at it.
  get_plugins: MAIN,
  scan_plugins: refuse('audio'),
  stop_plugin_scan: refuse('audio'),
  set_plugin_buffer: refuse('audio'),
} satisfies Record<string, ToolRow>

// Playing and performing. A note, the chords playing and every move of a performance sound; the chords and the set as the piece keeps them are edits.
const PLAYING = {
  note_on: MAIN,
  // Lets go of keys: sent however late, and never refused.
  note_off: MAIN,
  play_notes: MAIN,
  // The key is an edit to the piece; latch, the scale lock and the computer keys are this station's own switches.
  set_play_tools: HERE,
  get_chords: HERE,
  // Two things. The chords as the piece keeps them are an edit. `playing` and `hold` are the chord player's, which is where the sound is: a call that gives either goes to the main station whole.
  set_chords: hereUnless((args) => field(args, 'playing') !== undefined || field(args, 'hold') !== undefined),
  // The note maker is an edit to the piece; the main station plays it.
  list_note_makers: HERE,
  set_note_maker: HERE,
  swap_chord: HERE,
  generate_chords: HERE,
  // The set is in the piece, and what is in play is shown from what the main station says of it.
  get_perform: HERE,
  go_to_scene: MAIN,
  set_sound_in: MAIN,
  set_dial: MAIN,
  play_cue: MAIN,
  add_cue: HERE,
  remove_cue: HERE,
  // A scene is captured from what is sounding and then gone to: both are the main station's, and the scene comes back as an edit.
  capture_scene: MAIN,
  // Two things. A scene as the set keeps it is an edit. `updateFromNow` makes it what is sounding now, which only the main station has: a call that asks for it goes there whole.
  edit_scene: hereUnless((args) => field(args, 'updateFromNow') === true),
  remove_scene: HERE,
  set_perform_options: HERE,
  reset_performance: MAIN,
  get_theory_state: HERE,
  set_theory_direction: HERE,
  set_theory_gravity: HERE,
  assign_theory_role: HERE,
  apply_theory_intent: MAIN,
  mutate_theory: MAIN,
  propose_theory_ghost: HERE,
} satisfies Record<string, ToolRow>

// Input, recording, Keep, export and upload are the main station's in this version. What a knob, a pad or a key is mapped to is this station's own.
const INPUT = {
  set_live_input: refuse('live-input'),
  get_live_input: MAIN,
  set_input_source: refuse('live-input'),
  set_second_input: refuse('live-input'),
  // Reading is sent on: a remote has no audio going out, so there is nothing of its own to read.
  get_audio_output: MAIN,
  set_audio_output: refuse('audio'),
  set_recording: refuse('recording'),
  keep_played: refuse('keep'),
  // With nothing to set it only reports, and that is refused with the rest: one tool is not sent on for some arguments and refused for others.
  set_keep_source: refuse('keep'),
  // Sing listens to this station's own microphone, and a remote has no engine to hear it with.
  set_sing: refuse('live-input'),
  // The knobs the voice moves are moved by what Sing hears, and Sing listens on the main station alone.
  map_voice: refuse('live-input'),
  unmap_voice: refuse('live-input'),
  keep_sung: refuse('keep'),
  // The Record panel is this station's own view: which way of recording it shows.
  set_record_mode: HERE,
  // A frozen moment is held by this station's own engine, of what it hears: a remote has none.
  freeze_moment: refuse('keep'),
  keep_frozen: refuse('keep'),
  // Grains play on this station's own engine, from a sound it has decoded: a remote has none.
  open_grains: refuse('keep'),
  play_grains: refuse('keep'),
  keep_grains: refuse('keep'),
  scrub_grains: refuse('keep'),
  // Clean reads a sound this station has decoded, and keeps a take here.
  clean_sound: refuse('keep'),
  set_clean: refuse('keep'),
  keep_cleaned: refuse('keep'),
  // Pull instrument reads a sound this station has decoded, and makes an instrument in this station's library.
  pull_instrument: refuse('keep'),
  // An instrument file is opened into this station's own library, and written from a take this station holds, to its own downloads.
  import_instrument: refuse('keep'),
  export_instrument: refuse('recording'),
  // Instrument listens to this station's own input, and makes an instrument in this station's library.
  sample_instrument: refuse('keep'),
  // The open window listens to this station's own input and keeps its takes here.
  open_window: refuse('keep'),
  keep_moment: refuse('keep'),
  // The call sounds on this station's own engine, and the answer is what its Keep holds: a remote has neither.
  answer_piece: refuse('keep'),
  // What Play this shows is this station's own view, as the Record panel is.
  show_prompt: HERE,
  keep_answer: refuse('keep'),
  // The reel and the shadow are this station's own engine's, of what it hears: a remote has none.
  tape_reel: refuse('keep'),
  shadow_playing: refuse('keep'),
  keep_tape: refuse('keep'),
  save_take: refuse('recording'),
  delete_take: refuse('recording'),
  measure_latency: refuse('live-input'),
  get_midi_map: HERE,
  map_midi_control: HERE,
  unmap_midi_control: HERE,
  export_audio: refuse('export'),
  // A preview is rendered where the piece sounds, and its sound is not sent from station to station.
  render_audio_preview: refuse('export'),
  // What the account keeps of its exports is the account's, whichever station asks: it is read, saved to this
  // computer and deleted here. A remote exports nothing, so its switch waits for the day this browser is the main one.
  get_kept_exports: HERE,
  set_keep_exports: HERE,
  save_kept_export: HERE,
  delete_kept_export: HERE,
  get_soundcloud: HERE,
  // Refused whole, the report it gives with nothing to set as well: the panel's text is kept by this page and would go up with another piece.
  set_soundcloud: refuse('upload'),
  upload_to_soundcloud: refuse('upload'),
  // What the account has published is the account's, whichever station asks: it is read and taken down here. Publishing is no tool's.
  get_published: HERE,
  set_published: refuse('upload'),
  unpublish_piece: HERE,
  get_map: HERE,
  set_map_mode: HERE,
  map_control: HERE,
  unmap_control: HERE,
  get_push: HERE,
  set_push: HERE,
  get_nanokontrol: HERE,
  set_nanokontrol: HERE,
} satisfies Record<string, ToolRow>

// The stations themselves: which stations there are, and this one's switch between control mode and Play here.
const STATIONS = {
  get_stations: HERE,
  set_station: HERE,
  // Walk. The catch is recorded by this station's own microphone, which a remote keeps; it plays nothing for it.
  walk_catch: HERE,
  // Each part of the file a remote caught is taken where the takes are kept and the sound is decoded.
  take_catch: MAIN,
} satisfies Record<string, ToolRow>

const ROWS = {
  ...SESSION,
  ...TRANSPORT,
  ...SOUNDS,
  ...PATCHES,
  ...STROKES,
  ...VISUALS,
  ...MIX,
  ...PLAYING,
  ...INPUT,
  ...STATIONS,
}

/** A tool that has a row: what a key or a command of Find may stand for. */
export type RoutedTool = keyof typeof ROWS

/** Every tool's row, by the tool's name. */
export const TOOL_ROUTES: Readonly<Record<string, ToolRow>> = ROWS

// Looked up through a map, so that a name every object answers to ("constructor") is no row.
const ROW_OF: ReadonlyMap<string, ToolRow> = new Map(Object.entries(ROWS))

function routed(row: ToolRow, args: unknown): Routed {
  if (row.route === 'refuse') return { route: 'refuse', reason: row.reason }
  if (row.route === 'here' && row.main?.(args)) return { route: 'main' }
  return { route: row.route }
}

/**
 * Where a call of `tool` goes on a remote. The arguments matter for a tool
 * whose row names some that go to the main station; without them the answer
 * is what the tool mostly is. Null for a name with no row: nothing is assumed
 * for it.
 */
export function toolRoute(tool: string, args?: unknown): Routed | null {
  const row = ROW_OF.get(tool)
  return row ? routed(row, args) : null
}

// Refusals --------------------------------------------------------------------------

/** The main station as a sentence names it; without a name while there is none to name. */
export function mainStationNamed(main: string | null): string {
  return main === null ? 'the main station' : `the main station, ${main}`
}

const SENTENCES: Readonly<Record<RefusalReason, (main: string | null) => string>> = {
  session: (main) =>
    `Sessions are opened, saved, shared and started new on ${mainStationNamed(main)}. This station is in control mode and follows the piece there. Press Play here to work with sessions on this device.`,
  export: (main) => `Audio is exported on ${mainStationNamed(main)}, where the piece sounds. Press Play here to export on this device.`,
  upload: (main) =>
    `A track is exported and uploaded on ${mainStationNamed(main)}, where the piece sounds. Press Play here to upload from this device.`,
  recording: (main) => `Recording is made on ${mainStationNamed(main)}, and its takes are kept there. Press Play here to record on this device.`,
  keep: (main) => `What was played is kept on ${mainStationNamed(main)}, where it sounded. Press Play here to use Keep on this device.`,
  'live-input': (main) =>
    `Live input is taken on ${mainStationNamed(main)}. This station is in control mode and hears nothing of its own. Press Play here to use the input of this device.`,
  mixer: (main) =>
    `The mix is set on ${mainStationNamed(main)}. The mixer is switched off on a station in control mode. Press Play here to mix on this device.`,
  chain: (main) =>
    `Instruments, effects, presets and chains are loaded and changed on ${mainStationNamed(main)}. They are switched off on a station in control mode. Press Play here to work on them on this device.`,
  sounds: (main) =>
    `Sounds are made, uploaded and deleted on ${mainStationNamed(main)}. A station in control mode paints the sounds the main station can play. Press Play here to work on the sounds of this device.`,
  audio: (main) =>
    `The audio output and the plug-ins are set at ${mainStationNamed(main)}. This station is in control mode and has no audio of its own. Press Play here to set them for this device.`,
}

/**
 * The sentence a remote refuses an agent's call with: where the thing is
 * done, by the main station's name, and what to do instead.
 * `main` is null while this station has no main station to name.
 */
export function refusalSentence(reason: RefusalReason, main: string | null): string {
  return SENTENCES[reason](main)
}

/** Each thing a remote refuses, in the few words a list has room for. */
const REFUSED: Readonly<Record<RefusalReason, string>> = {
  session: 'sessions',
  export: 'export',
  upload: 'the upload of a track',
  recording: 'recording and takes',
  keep: 'Keep',
  'live-input': 'live input',
  mixer: 'the mixer',
  chain: 'instruments, effects, presets and chains',
  sounds: 'making, uploading and deleting sounds',
  audio: 'the audio output and plug-ins',
}

/**
 * What a remote refuses, as one list for a sentence: the things some tool's
 * row is refused for, so a thing no row refuses any more is not named and a
 * new one cannot be left out.
 */
export function refusedOnRemote(): string {
  const refused = new Set(Object.values(ROWS).flatMap((row: ToolRow) => (row.route === 'refuse' ? [row.reason] : [])))
  return (Object.keys(REFUSED) as RefusalReason[])
    .filter((reason) => refused.has(reason))
    .map((reason) => REFUSED[reason])
    .join('; ')
}

/**
 * The main station's side: whether a tool another station asks for is run
 * here. Null when it is, which is only for a tool the table sends to the main
 * station (for all its arguments or for some); otherwise the sentence the
 * call is refused with. It is what `MainCommands` takes as `check`.
 */
export function mainStationCheck(tool: string): string | null {
  const row = ROW_OF.get(tool)
  if (row?.route === 'main' || (row?.route === 'here' && row.main)) return null
  return `The main station does not run ${tool} for another station. It runs what sounds, moves the transport, steps the history or performs. A station in control mode does the rest itself, or refuses it.`
}

// Keys and Find ---------------------------------------------------------------------

/**
 * What a key, or a command of Find, comes to on a remote: the tool it stands
 * for, whose row routes it, or `here` for what is this page's own and no
 * tool's. `unselected` is the tool it stands for with nothing selected, where
 * that is another.
 */
type PressRow = 'here' | { tool: RoutedTool; unselected?: RoutedTool }

function stands(tool: RoutedTool): PressRow {
  return { tool }
}

/** The actions that are a row each: the chord picks and the mixer mutes are one row a family. */
type KeyAction = Exclude<ShortcutAction, ChordPickAction | MixerMuteAction>

const KEYS: Readonly<Record<KeyAction, PressRow>> = {
  'transport.spaceStop': stands('set_transport'),
  'transport.continue': stands('set_transport'),
  'transport.home': stands('seek'),
  'transport.record': stands('set_recording'),
  'transport.keep': stands('keep_played'),
  'marker.set': stands('set_marker'),
  'marker.previous': stands('go_to_marker'),
  'marker.next': stands('go_to_marker'),
  'marker.rename': stands('set_marker'),
  'loop.toggle': stands('set_loop'),
  // With no stroke selected both double the loop: the length and the strokes with it, edits all.
  'loop.duplicate': stands('duplicate_strokes'),
  'stroke.duplicate': stands('duplicate_strokes'),
  // A marker that is selected is deleted the same way, and that is an edit too.
  'stroke.delete': stands('remove_strokes'),
  'stroke.mute': stands('update_strokes'),
  'stroke.reverse': stands('update_strokes'),
  'stroke.quantize': stands('update_strokes'),
  'stroke.vary': stands('vary_strokes'),
  // The clipboard is this page's.
  'stroke.copy': 'here',
  'stroke.cut': stands('remove_strokes'),
  'stroke.paste': stands('add_strokes'),
  'stroke.merge': stands('merge_strokes'),
  'stroke.split': stands('split_strokes'),
  'stroke.crop': stands('edit_span'),
  // The part that is selected is this page's own, as what is selected is.
  'range.shorter': 'here',
  'range.longer': 'here',
  // What is selected is this page's own.
  'stroke.selectAll': 'here',
  // A stroke or a marker that is selected is moved, which is an edit. With nothing selected the arrows move the playhead.
  'nudge.left': { tool: 'update_strokes', unselected: 'seek' },
  'nudge.right': { tool: 'update_strokes', unselected: 'seek' },
  'history.undo': stands('undo'),
  'history.redo': stands('redo'),
  'session.new': stands('new_session'),
  'session.open': stands('open_session'),
  'session.save': stands('save_session'),
  'session.saveAs': stands('save_session_file'),
  // The first press opens the export panel and the second exports: both are the export's.
  'session.export': stands('export_audio'),
  'mixer.solo': stands('set_sound_mix'),
  'device.swap': stands('replace_effect'),
  'chord.nudgeDown': stands('swap_chord'),
  'chord.nudgeUp': stands('swap_chord'),
  'tool.select': stands('set_paint_tool'),
  'tool.paint': stands('set_paint_tool'),
  'tool.erase': stands('set_paint_tool'),
  'tool.automate': stands('set_paint_tool'),
  'tool.sketch': stands('set_paint_tool'),
  'tool.drawMode': stands('set_paint_tool'),
  'tool.automationMode': stands('set_paint_tool'),
  'view.follow': stands('set_timeline_view'),
  'view.zoomIn': stands('set_timeline_view'),
  'view.zoomOut': stands('set_timeline_view'),
  'view.zoomAll': stands('set_timeline_view'),
  // The grid is this station's own view, as the zoom is.
  'grid.narrow': stands('set_time'),
  'grid.widen': stands('set_time'),
  'grid.triplet': stands('set_time'),
  'grid.snap': stands('set_time'),
  // A pane that is switched off on a remote is still shown and put away: that is the view, and its line says where it is worked.
  'view.fullScreen': stands('set_layout'),
  'view.perform': stands('set_layout'),
  'view.theory': 'here',
  'view.mixer': stands('set_layout'),
  'view.info': stands('set_layout'),
  'view.browser': stands('set_layout'),
  'view.detail': stands('set_layout'),
  'overlay.shortcuts': stands('set_layout'),
  'view.midiMap': stands('set_map_mode'),
  'view.keyMap': stands('set_map_mode'),
  'keyboard.toggle': stands('set_play_tools'),
  'view.settings': 'here',
  'browser.focusFilter': 'here',
  'keyboard.octaveDown': 'here',
  'keyboard.octaveUp': 'here',
  'overlay.palette': 'here',
  'overlay.dismiss': 'here',
  // The control that has the focus puts itself back: it goes where a drag of that control does.
  'control.reset': 'here',
}

const KEY_OF: ReadonlyMap<string, PressRow> = new Map(Object.entries(KEYS))

const CHORD_PICK: PressRow = stands('swap_chord')
// A sound's strip or a channel's: the mixer either way.
const MIXER_MUTE: PressRow = stands('set_sound_mix')

/** The commands Find has beside the shortcuts (`use-palette-commands.ts`), by their ids. */
const FIND: Readonly<Record<string, PressRow>> = {
  'tempo.set': stands('set_tempo'),
  'signature.set': stands('set_time'),
  'grid.set': stands('set_time'),
  'click.toggle': stands('set_time'),
  'seed.another': stands('set_seed'),
  'loop.whole': stands('set_loop_brace'),
  // The panels are for nothing but the export and the upload, so their commands answer as those do.
  'panel.export': stands('export_audio'),
  'panel.upload': stands('upload_to_soundcloud'),
  // The same panel turned to the public place, where the account's pieces are listed and taken down: that side is read here, and its Publish says itself where a piece is published from.
  'panel.publish': stands('get_published'),
  'panel.agent': 'here',
  'agent.stop': 'here',
  'focus.toggle': stands('set_layout'),
  'hand.deal': stands('deal_hand'),
  'hand.scatter': stands('scatter_hand'),
  // New in the hand makes a sound.
  'hand.new': stands('generate_sound'),
  // The menu is this page's; what is set in it goes to the main station as set_stroke_chords and set_stroke_stay.
  'stroke.chords': 'here',
  // The same menu, opened on its Way part; what is set there goes to the main station as set_stroke_way.
  'stroke.way': 'here',
  // Stay for the selected stroke: the audio of the pass it is kept on is rendered where it sounds.
  'stroke.stay': stands('set_stroke_stay'),
  // The two rows of a sound's menu, for the sound in hand: each opens a window the main station works.
  'sound.clean': stands('clean_sound'),
  'sound.pull': stands('pull_instrument'),
  'strip.mix': stands('set_layout'),
  'strip.chain': stands('set_layout'),
  // The station cell's own switch: a remote presses Play here to leave, and Control mode there changes nothing.
  'station.control': stands('set_station'),
  'station.play': stands('set_station'),
}

const FIND_OF: ReadonlyMap<string, PressRow> = new Map(Object.entries(FIND))

/** A setting that is a choice among a few is a command for each choice, "vibe.tape": one row for them all, by what comes before the dot. */
const FIND_CHOICES: ReadonlyMap<string, PressRow> = new Map(
  Object.entries({
    scheme: stands('set_theme'),
    plates: stands('set_plate_look'),
    vibe: stands('set_vibe'),
    age: stands('set_age'),
    realign: stands('set_realign'),
    time: stands('set_time'),
    brush: stands('set_brush'),
  }),
)

/** The row of a key, by its action's name; null for a name that is no action's. */
function keyRow(action: string): PressRow | null {
  if (action.startsWith('chord.pick.')) return CHORD_PICK
  if (action.startsWith('mixer.mute.')) return MIXER_MUTE
  return KEY_OF.get(action) ?? null
}

// A row for each pair of channels and for each merged sound, "mix.merge.3.5": one row a family.
const MIX_MERGE: PressRow = stands('merge_channels')
const MIX_SPLIT: PressRow = stands('split_channel')

/** The row of one of Find's own commands; null for an id that is none of them. */
function findRow(id: string): PressRow | null {
  if (id === 'mix.merge' || id.startsWith('mix.merge.')) return MIX_MERGE
  if (id.startsWith('mix.split.')) return MIX_SPLIT
  const dot = id.indexOf('.')
  const choice = dot > 0 && dot < id.length - 1 ? FIND_CHOICES.get(id.slice(0, dot)) : undefined
  return FIND_OF.get(id) ?? choice ?? null
}

function pressed(row: PressRow, selected: boolean): Routed {
  if (row === 'here') return { route: 'here' }
  return routed(ROWS[selected ? row.tool : (row.unselected ?? row.tool)], undefined)
}

/**
 * Where a key of the keymap goes on a remote. `selected` says whether a
 * stroke or a marker is selected, which matters for the arrows alone: they
 * move what is selected, and the playhead with nothing selected.
 */
export function keymapRoute(action: ShortcutAction, selected = true): Routed {
  // Every action has its row: `KEYS` is typed by the keymap's own list, and the two families are named above.
  return pressed(keyRow(action) as PressRow, selected)
}

/**
 * Where a command of Find goes on a remote, by its id: a shortcut as its key
 * goes, and Find's own commands by their rows. Null for an id that is no
 * command's.
 */
export function findRoute(id: string): Routed | null {
  const row = keyRow(id) ?? findRow(id)
  return row ? pressed(row, true) : null
}
