/**
 * What the landing page says: every part of the instrument, by the names the app gives them.
 *
 * It is written by hand, so it can fall behind the app. `test/welcome-copy.test.ts` holds each
 * list and each number here against the code, both ways: a list here has every name the app
 * has and no other, and a number is the app's own. The numbers are in `COUNTS` and nowhere
 * else, so a sentence cannot say one thing and the figures under the picture another.
 */

import { PLACE } from '@/lib/place'

import type { IconName } from './icons'

/** Where a feature stands, when it is not simply there for anyone who opens the page. */
export type Mark = 'mac' | 'account' | 'key' | 'untried' | 'soon' | 'next'

export const MARKS: Record<Mark, { label: string; means: string }> = {
  mac: { label: 'Mac app', means: 'In the Mac app, which has no public download yet.' },
  account: { label: 'Account', means: 'Needs an account, and accounts are not open yet.' },
  key: { label: 'Key', means: 'Needs a model to ask: your own API key.' },
  untried: { label: 'Untried', means: 'Built from the manual or the specification, and not yet tried on the real thing.' },
  soon: { label: 'Soon', means: 'Built and being checked. Not on the site yet.' },
  next: { label: 'Next', means: 'Being worked out. Not built yet.' },
}

export const MARK_ORDER: Mark[] = ['mac', 'account', 'key', 'untried', 'soon', 'next']

/**
 * What the Mac app's mark means to a visitor who can have the app: the server says where it
 * is downloaded (`macApp`), and where the marks are explained the words lead there.
 */
export const MAC_APP = { means: 'In the Mac app.', download: 'Download it' }

/** What a mark means, as plain words: for the Mac app's, by whether this visitor can download it. */
export function meaning(mark: Mark, macApp: boolean): string {
  return mark === 'mac' && macApp ? MAC_APP.means : MARKS[mark].means
}

export interface Feature {
  name: string
  text: string
  /** The key that does it, as the app's shortcut sheet writes it. */
  keys?: string
  marks?: Mark[]
}

/** One thing a part can do, said in a line under an icon: what a visitor reads before the detail. */
export interface Highlight {
  icon: IconName
  name: string
  text: string
  marks?: Mark[]
}

export interface Group {
  title: string
  features: Feature[]
}

/** A plain run of names under a heading: the packs, the instruments, the effects of a kind. */
export interface NameList {
  title: string
  names: string[]
}

export type PictureName = 'agent' | 'sketch' | 'plates' | 'chords' | 'perform' | 'export' | 'phone-focus' | 'phone-app'

export interface Section {
  id: string
  /** The word in the bar at the top. */
  nav: string
  title: string
  lead: string
  pictures?: { name: PictureName; caption: string }[]
  /** The few things said first, each under an icon. */
  highlights: Highlight[]
  /** Every feature of the part, folded away under the highlights. */
  groups: Group[]
  lists?: NameList[]
}

export const HERO = {
  eyebrow: 'Open to anyone',
  title: 'Paint sound onto a slow loop.',
  /** Kieran's own line for it, signed under the headline. */
  said: 'I vibe coded an ambient-focused DAW.',
  lead: 'A sound sounds under the brush, stays where you put it, and comes round again with every pass. Painting is playing.',
  legend: ['Its length is how long it plays.', 'Its height is how loud.', 'Its row is how near.'],
}

/** Who made it, and where he works: said under the headline and again at the foot. */
export const MAKER = {
  name: 'Kieran Klaassen',
  roles: 'composer, engineer, frontier team at',
  company: 'Every',
  /** Tagged, so the visit is counted there as one that came from this page. */
  link: 'https://every.to/?utm_source=ambient.town&utm_medium=referral&utm_campaign=landing_page',
  foot: 'Made by',
}

/** What stands under the picture of the instrument: the piece on its field can be heard. */
export const PLAYER = {
  play: 'Play',
  stop: 'Stop',
  another: 'Another',
  loading: 'Loading',
  caption: 'The instrument with a piece on its field, and the mixer under it. Play is that piece, as the instrument itself rendered it.',
  failed: 'The sound could not be loaded.',
}

/** The effects a visitor can hear: one phrase, dry and then through each. */
export const HEAR = {
  title: 'Hear eight of them',
  lead: 'One phrase, the same each time. Press a plate to hear it through that effect, and Dry to hear it with nothing on it.',
  dry: 'Dry',
  drySays: 'The phrase with nothing on it.',
}

export const INVITE = {
  label: 'Email address',
  placeholder: 'you@example.com',
  button: 'Ask for an account',
  sending: 'Asking',
  note: 'Your address is kept to make you an account, and for nothing else. You can play without one.',
  open: 'Open Ambient Town',
}

/**
 * The small game that has a piece played for it by the set player. The page shows a picture
 * of it, and holds the game itself in a frame once it is asked for.
 */
export const TOWN = {
  title: 'Walk through a piece',
  lead: 'A small town, and one piece played live by the same engine as the app. Each place is a scene: walk somewhere and the music goes there on the next bar. Walk uphill and it brightens. Touch the bell and it rings on the beat.',
  walk: 'Walk the town',
  close: 'Close the town',
  frame: 'A small town: a piece played by a game',
  note: 'This is the set player at work: a piece played inside a game, doing what the game asks.',
  own: 'Open the town on a page of its own',
  alt: 'A town drawn as a plan on a dark ground: four places, each named for a scene of the piece, a bell in the square and a dot where the walker stands.',
}

export const IDEA = {
  title: 'Free of a grid',
  paragraphs: [
    'Most music software is a grid, made for the precision of an edit. Ambient music is made by gesture: slow textures, washes that change, drones played by hand.',
    'So the field is a loop, and you paint on it. One gesture plays a sound and arranges it. Time reads in seconds, never in bars.',
  ],
}

export const THEMES = [
  { scheme: 'graphite', label: 'Graphite' },
  { scheme: 'paper', label: 'Paper' },
  { scheme: 'water', label: 'Water' },
  { scheme: 'dusk', label: 'Dusk' },
  { scheme: 'night', label: 'Night' },
  { scheme: 'sand', label: 'Sand' },
  { scheme: 'groovebox', label: 'Groovebox' },
  { scheme: 'chalk', label: 'Chalk' },
  { scheme: 'mist', label: 'Mist' },
] as const

export type Scheme = (typeof THEMES)[number]['scheme']

export const PACKS = [
  'Empty Concourse',
  'Soft Pedal',
  'Austin Slow Brass',
  'Shedding Oxide',
  'Faded Nature Film',
  'Cornish Lucid Dreams',
  'Static Cathedral',
  'Coast Fog Four-Track',
  'Museum Window Garden',
  'Rosewood Circles',
  'Park Bench Zither',
  'Sonoran Night Air',
  'Polar Night Signal',
  'Pulse under the Forest',
  'Far North Bowed Guitar',
  'Steel in Slow Orbit',
  'Old Broadcast Hall',
  'Sunburnt Laptop Guitar',
  'Island Patch Cables',
  'Ashram Harp and Organ',
  'Berlin Sequencer, 1974',
  'Neon Rain, 2019',
  'Six Squared',
  'Indiana Reel Room',
  'Stairwell Choir of One',
  'The Colour Note',
  'The Mirror of D',
  'Bells Held Open',
  'Reeds That Never Stop',
  'Suspension Chains',
  'Hexatonic Poles',
  'Falling Fifths',
  'One Note, Many Names',
  'Falling Inner Line',
  'One Note, Twelve Floors',
  'Borrowed Light',
  'Rootless over Pedal',
  'Harmonic Twins',
  'Keys That Come Round',
  'Axis Twins',
  'The Undecided Third',
  'Seconds Held as Home',
  'Table Song Thirds',
  'Three Pedals',
  'Lament Grounds',
  'Dominant Ladders',
  'Cadence Cards',
  'Chord Shed',
  'Twenty-Eight Slashes',
  'Dispersed Parts',
  'Slackened Strings',
  'Walk-Up Amens',
  'White Key Planing',
  'Stacked Fourths',
  'Slow Waltz Sevenths',
  'One-Line Choirs',
  'Over a Played Bass',
  'One Spine, Many Rooms',
  'One Voice Moves',
  'Bells in the Key',
  'Keys Held Silently',
  'Unmeasured Preludes',
  'Ragas on White Keys',
  'One Line, Six Players',
  'Interlocking Pairs',
  'Paths of a Maqam',
  'Calls Across a Valley',
  'Songs in Bowl Tuning',
  'The Bass Nobody Plays',
  'The Missing Tonic',
  'Thrush Ladder',
  'Only the Harmonics',
  'Any Two Fit',
  'Mensuration Canons',
  'Melody of Holes',
  'Twelve Notes, Two Modes',
  'One Tune, Three Drones',
  'Questions and Answers',
  'One Breath Each',
  'Same Fingers, Twelfth Up',
  'Rounds That Agree',
  'Long Arch Melodies',
  'Blue Thirds',
  'Lines and Reflections',
  'Companions by Rule',
  'Up One Way, Down Another',
  'Covered and Open',
  'The Handstroke Gap',
  'Scales Played as Time',
  'Every Meter',
  'Forty-Eight Pulses',
  'Prime Lengths',
  'Seven Orbits',
  'Comma Down, Comma Home',
  'Rhythm without Attacks',
  'The Rhythm of a Chord',
  'Slower and Fuller',
  'Isorhythm Wheels',
  'Slow Phase Slip',
  'Four Against Five',
  'Passacaglia in Layers',
  'The Crooked Three',
  'Sapphic Hours',
  'The Thumb Keeps Four',
  'Cradle Rockings',
  'Never Breathe Together',
  'The Drone That Barks',
  'First Words',
  'Only the Tail',
  'Sixteen Harp Pedals',
  'Ninths for Octaves',
  'Between the Keys',
  'Buried Jar',
  'Thirteen Nodes',
  'The Ornament Book',
  'Paired Bronze',
  'Only the Attack',
  'Whispered Pairs',
  'Bands of One',
  'From Nothing',
  'Open String Quartet',
  'Left Hands',
  'Una Corda Family',
  'Ten Ways to Bow It',
  'The Buzz Left In',
]

/** The instruments that have a pack of their own, named after them. */
export const OWN_PACKS = [
  'Walking Voices',
  'Unsung Voice',
  'Returning Wave',
  'Climbing Gong',
  'Bronze Vowels',
  'Turned Time',
  'Night Drum',
  'Undervoice',
  'Dry Brush',
  'Closed Eyes',
  'Common Air',
  'Slow Accord',
  'Deep Roots',
  'Rose Window',
  'Clock Room',
  'Bent Blade',
  'Ridge Lines',
  'Chord Clock',
  'Setting Glass',
  'Standing Water',
  'Ringing Order',
  'Spun Wire',
  'Flame Organ',
  'Wire Lantern',
  'Singing Sand',
]

export const INSTRUMENTS = [
  'Sine',
  'Acid Bass',
  'Acoustic Guitar',
  'Afterglow',
  'Atmosphere',
  'Aurora',
  'Bells',
  'Bent Blade',
  'Binaural',
  'Bow',
  'Breath Pacer',
  'Bronze Vowels',
  'Chamber Strings',
  'Choir',
  'Chord Clock',
  'Chord Harp',
  'Clarinet',
  'Climbing Gong',
  'Clock Room',
  'Closed Eyes',
  'Club Kit',
  'Coloured Noise',
  'Common Air',
  'Deep Roots',
  'Drone',
  'Droplets',
  'Drum Kit',
  'Dry Brush',
  'Dusk',
  'Ember',
  'Feedback',
  'Felt Piano',
  'Flame Organ',
  'Flock',
  'Flute',
  'FM Bass',
  'Glass',
  'Glitch Kit',
  'Graft',
  'Grain',
  'Guitar',
  'Hand Horn',
  'Handpan',
  'Harp',
  'Horns',
  'Ice',
  'Isochronic',
  'Ladder Bass',
  'Magnet Piano',
  'Mallets',
  'Night Drum',
  'Outdoors',
  'Overtone',
  'Pedal Steel',
  'Prepared Piano',
  'Reed Organ',
  'Returning Wave',
  'Rewind',
  'Ridge Lines',
  'Ringing Order',
  'Rose Window',
  'Sampler',
  'Setting Glass',
  'Shortwave',
  'Singing Sand',
  'Slow Accord',
  'Spun Wire',
  'Staircase',
  'Standing Water',
  'Still Point',
  'String Bass',
  'String Machine',
  'Sub Bass',
  'Tanpura',
  'Tape Orchestra',
  'Thesis',
  'Tierce Bells',
  'Tine',
  'Turned Time',
  'Twin Bars',
  'Undervoice',
  'Unsung Voice',
  'Walking Voices',
  'Wavetable',
  'West Coast',
  'Wheel and Dog',
  'Wind Harp',
  'Wire Lantern',
  'Zither',
  'Zone Sampler',
]

/** The effects under the kinds the picker lists them by. */
export const EFFECTS: NameList[] = [
  {
    title: 'Reverb',
    names: ['Plate Reverb', 'Hall Reverb', 'Tides FDN Reverb', 'Ether Reverb', 'Bloom', 'Expanse', 'Shaped Reverb', 'Shimmer', 'Spring', 'Swarm Reverb', 'Sympathetic', 'Vowel Reverb', 'Bowls', 'Fog', 'Haze', 'Spiral', 'Silent Keys', 'Convolver reverb'],
  },
  {
    title: 'Delay',
    names: ['Delay', 'Analog Delay', 'Echo Memory', 'Grain Delay', 'Micro Looper', 'Reverse Delay', 'Tape Echo', 'Tape Loop', 'Canon', 'Constellation', 'Orbits', 'Prism', 'Skipping Stone'],
  },
  {
    title: 'Texture',
    names: ['Cascade', 'Glitch', 'Cloud', 'Low Bitrate', 'Noise Floor', 'Pad Follower', 'Patina', 'Radio', 'Spectral Blur', 'Sustain', 'Tape', 'Vintage Digital', 'Vinyl', 'Common Tones', 'Falling', 'Generations', 'Glints', 'Melt', 'Seasons', 'Sift', 'Sine Shadow', 'Stretch', 'Underwater', 'Vessel', 'Weather', 'Buzzing Bridge'],
  },
  { title: 'Pitch', names: ['Frequency Shifter', 'Half Speed', 'Lattice', 'Octaves', 'Pitch Shifter', 'Size', 'Stops', 'Warp'] },
  { title: 'Modulation', names: ['Chorus', 'Flanger', 'Phaser', 'Rotary', 'Tremolo', 'Band Pulse', 'Breath', 'Currents', 'Glimmer', 'Late Vibrato', 'Murmuration', 'Pulses', 'Ring', 'Winding Down'] },
  { title: 'EQ and filters', names: ['Filter', 'EQ Three', 'Parametric EQ', 'Ambient EQ', 'Auto Filter', 'Tamer', 'Imprint', 'Overtone Singer', 'Scale Filter'] },
  { title: 'Dynamics', names: ['Compressor', 'FET Limiter', 'Sidechain Ducker', 'Ambient Compressor', 'Ambient Limiter', 'Swell', 'Lift', 'Reveal', 'Gate'] },
  { title: 'Voice repair', names: ['De-hum', 'De-click', 'De-plosive', 'De-noise', 'De-reverb', 'De-ess'] },
  { title: 'Drive', names: ['Analog Drive', 'Re-amp', 'Saturator', 'Howl'] },
  { title: 'Spatial and the rest', names: ['Stereo Widener', 'Stereo Detune', 'Utility', 'Bloom Spectral Drifter', 'Around', 'Distance', 'Ear Shift', 'Spread'] },
]

export const SCALES = ['Major', 'Minor', 'Dorian', 'Lydian', 'Mixolydian', 'Phrygian', 'Major pentatonic', 'Minor pentatonic', 'Hirajoshi', 'In sen', 'Whole tone']

export const VIBES = ['Clean', 'Tape', 'Cassette', 'Dust', 'Radio', 'Crunch', 'Grit', 'Fog', 'Glass']

/**
 * The numbers the page prints that are not the length of a list above. Each stands in this one
 * place, and `test/welcome-copy.test.ts` holds each to the app: when it names one, change it here.
 */
export const COUNTS = {
  /** Sounds in the bank, before any pack. */
  bankSounds: 325,
  /** What a pack holds: so many presets and, where it has sounds and effect chains, as many of those. */
  inAPack: 100,
  /** What an instrument's own pack holds, in ten directions. */
  inAnOwnPack: 500,
  /** The packs that have sounds and effect chains beside their presets. */
  wholePacks: 25,
  /** Presets in the bank: an instrument with its settings and its effects. */
  bankPresets: 1912,
  /** Effect chains in the bank. */
  bankChains: 385,
  /** The presets the effects have between them. */
  effectPresets: 1643,
  /** The effects whose display has points to drag. */
  dragged: 107,
  /**
   * The page says an agent has "more than" this many tools. A tool comes with nearly every
   * change to the app, so the page counts them in tens: this is the ten under what there are.
   */
  toolsOver: 250,
}

const packs = PACKS.length + OWN_PACKS.length
const instruments = INSTRUMENTS.length
const effects = EFFECTS.reduce((sum, list) => sum + list.names.length, 0)
const sounds = COUNTS.bankSounds + COUNTS.wholePacks * COUNTS.inAPack
const presets = COUNTS.bankPresets + PACKS.length * COUNTS.inAPack + OWN_PACKS.length * COUNTS.inAnOwnPack
const chains = COUNTS.bankChains + COUNTS.wholePacks * COUNTS.inAPack

/** A count as the page writes it: 2,600. Written one way on the server and in the browser. */
function n(count: number): string {
  return count.toLocaleString('en-US')
}

/** How it works, in four steps, each drawn. */
export const HOW: { title: string; steps: { icon: IconName; name: string; text: string }[] } = {
  title: 'How it works',
  steps: [
    { icon: 'wave', name: 'Pick a sound', text: `One of ${n(sounds)}, or one of your own. A click puts it in the brush.` },
    { icon: 'paint', name: 'Paint it onto the loop', text: 'It sounds under the brush and stays where you put it. Longer plays longer, taller is louder, lower is further away.' },
    { icon: 'loop', name: 'It comes round', text: 'The loop plays what you painted on every pass. Add to it, move it, rub it out.' },
    { icon: 'plate', name: 'Shape it and play it', text: 'Give each sound effects of its own, play the piece live, and export it as a loop that joins itself.' },
  ],
}

/** The numbers under the picture. The test counts each from the code. */
export const FIGURES: { figure: string; of: string }[] = [
  { figure: n(sounds), of: 'sounds to paint with' },
  { figure: n(instruments), of: 'instruments' },
  { figure: n(effects), of: 'effects' },
  { figure: n(presets), of: 'presets' },
  { figure: n(chains), of: 'effect chains' },
  { figure: n(packs), of: 'packs' },
  { figure: `${n(COUNTS.toolsOver)}+`, of: 'tools for an agent' },
  { figure: '0', of: 'audio files to download' },
]

export const SECTIONS: Section[] = [
  {
    id: 'paint',
    nav: 'Paint',
    title: 'Painting is playing',
    lead: 'The field is a wide loop. Left to right is time, top to bottom is depth. The brush sounds while you hold it, and what you paint plays each time the playhead passes.',
    pictures: [{ name: 'sketch', caption: 'Sketch: draw where a sound should be, then say what it is.' }],
    highlights: [
      { icon: 'paint', name: 'Paint', text: 'Drag on the field and the brush sounds under your hand. Bigger brush, louder.' },
      { icon: 'depth', name: 'Depth', text: '24 rows from front to back. Lower is quieter, duller and further into the room.' },
      { icon: 'sketch', name: 'Sketch', text: 'Draw where a sound should be, then say what it is.' },
      { icon: 'dice', name: 'Chance', text: 'Leave a stroke to chance and it plays on some passes only. A seed plays it back the same.' },
      { icon: 'seconds', name: 'Seconds, not bars', text: 'A loop from 2 seconds to more than 8 minutes. There is no tempo box.' },
      { icon: 'undo', name: 'Undo', text: 'Every edit can be taken back: strokes, the mixer, the effects, whatever an agent did.' },
    ],
    groups: [
      {
        title: 'The field',
        features: [
          { name: 'Length, height, row', text: 'A stroke is a sound painted onto the loop: its length is how long it plays, its height how loud, its row how near.' },
          { name: 'Depth', text: 'The field has 24 rows. At the top a sound is in front: loud, bright and dry. Lower down it moves back: up to 12 dB quieter, duller, further into the room and off to a side. One sound painted in two places is heard in two places.' },
          { name: 'Depth ruler', text: 'A ruler down the left edge draws what each height does, and one field sets how much of it you want, from all of it to a flat field.' },
          { name: 'Seconds', text: 'The ruler reads in seconds and minutes. Lengths read "32 s". Nothing on the page counts bars.' },
          { name: 'The loop brace', text: 'Drag the end of the brace on the ruler to make the piece longer or shorter, from 2 seconds to more than 8 minutes. One press doubles the piece and repeats what is on it.' },
          { name: 'A start of its own', text: 'A new piece is not blank silence. It draws a key, one of ten spaces and a seed by lot, and says so on the empty field, with Another and Plain beside it.' },
        ],
      },
      {
        title: 'Five tools',
        features: [
          { name: 'Select', keys: '1', text: 'Move, trim and fade strokes, and set their level.' },
          { name: 'Paint', keys: '2 or B', text: 'Drag on the field to paint the brush. Bigger brush, louder. Lower, further away.' },
          { name: 'Erase', keys: '3', text: 'Drag across a stroke to take paint away. A click removes the stroke.' },
          { name: 'Automate', keys: '4 or A', text: 'Click a stroke to draw its level over time, point by point.' },
          { name: 'Sketch', keys: '5', text: 'Draw where a sound should be, up for loud and down for soft, then say what it is. A sketch is a sound drawn before it exists.' },
          { name: 'The brush', text: 'Pick a sample and it is the brush. Four sizes, each one 6 dB louder than the last. A stroke lands on the beat unless you hold a key to leave it.' },
        ],
      },
      {
        title: 'Shaping a stroke',
        features: [
          { name: 'Move, trim, loop', text: 'Drag a stroke to move it in time and depth. Pull an end in to trim it, or out past the sound to make it repeat, with a seam drawn at each repeat.' },
          { name: 'Fades and crossfades', text: 'Drag the top corners to fade in and out. Two strokes that overlap on a row crossfade by themselves.' },
          { name: 'Level', text: 'Drag the line across a stroke to set that one stroke, from −36 to +6 dB. A double click puts it back.' },
          { name: 'Reverse, mute, duplicate', keys: 'R, 0, Cmd D', text: 'Play it backwards, leave it out of playback, or copy it right after itself. Option-drag carries a copy and leaves the original.' },
          { name: 'Chance', text: 'Leave a stroke to chance and it plays on some passes only: 3 in 4, 2 in 3, 1 in 2, 1 in 3 or 1 in 4. It is drawn faint on a pass it sits out.' },
          { name: 'Vary', text: 'Every stroke you paint of a factory sound can be a little different from the last: another chord of the key, faster or slower, notes moved, a different touch.' },
          { name: 'What a stroke shows', text: 'Its waveform in the colour of its sound, its name, the kind of sound, its fades and seams, and small tags for its level and its chance.' },
        ],
      },
      {
        title: 'The piece',
        features: [
          { name: 'Vibe', text: 'One choice for the sound of the whole piece, faded in from clean: Tape, Cassette, Dust, Radio, Crunch, Grit, Fog or Glass. It sets the room behind the strokes and the medium the mix is put on.' },
          { name: 'Age', text: 'Let strokes drift back a row or more with every pass and fade at the back wall. A piece left alone thins itself out, like a tape loop wearing down.' },
          { name: 'Seed', text: 'A number from 1 to 9999 decides everything left to chance, so the same seed plays the same way again. New seed draws another.' },
          { name: 'Repeats', text: 'Give each sound a slightly different loop length and they slide apart, to meet again after ten minutes, an hour, eight hours or never. Each sound gets its own playhead.' },
          { name: 'Passes', text: 'The transport counts the passes of the loop, and steps back and forward through them to hear what a given pass does.' },
          { name: 'Markers', keys: 'Shift+M', text: 'Up to 64 named places on the ruler. Click to jump, double click to play from there, and give the first nine the digits.' },
          { name: 'Tempo, by asking', text: 'A piece runs at 120 bpm unless you type "tempo 96" into Find. There is no tempo box, on purpose.' },
        ],
      },
      {
        title: 'Time and view',
        features: [
          { name: 'Play and stop', keys: 'Space', text: 'Click the ruler to put the playhead there. Space plays from it and returns to it. Shift+Space pauses and carries on.' },
          { name: 'Loop', keys: 'Cmd L', text: 'On, the piece comes round for good. Off, it plays through once.' },
          { name: 'Follow', keys: 'Cmd Shift F', text: 'While it plays, the playhead stays in the middle and the loop scrolls past.' },
          { name: 'Zoom', keys: '+ and -', text: 'From the whole piece down to a sixteenth of it. Zoom about the pointer with the wheel, or pinch.' },
          { name: 'Tape', text: 'Hold Play and drag sideways to bend the speed and pitch of the whole piece, like a hand on a reel. Let go and it glides back.' },
          { name: 'Undo', keys: 'Cmd Z', text: 'Every edit of the piece can be taken back: strokes, the settings of the piece, the mixer, the effects, and whatever an agent did.' },
        ],
      },
    ],
  },
  {
    id: 'sounds',
    nav: 'Sounds',
    title: 'No sound here is a file',
    lead: 'Every factory sound is a recipe: an instrument, its effects and the notes played. Your browser renders it the first time you reach for it, then keeps it. Nothing is downloaded but the recipe.',
    highlights: [
      { icon: 'wave', name: `${n(sounds)} sounds`, text: `A bank of ${COUNTS.bankSounds} and ${COUNTS.inAPack} more in each of ${COUNTS.wholePacks} packs: drones, pads, textures, one-shots, phrases, drum loops, bass lines.` },
      { icon: 'recipe', name: 'Recipes, not files', text: 'Your browser renders a sound the first time you reach for it. Nothing to download.' },
      { icon: 'note', name: 'They follow the key', text: 'Change the key of the piece and every factory sound moves to it, name and all.' },
      { icon: 'dice', name: 'Generate', text: 'Press Drone, Pad, Texture, Hit or Phrase for a new sound from a fresh seed.' },
      { icon: 'words', name: 'Make it in words', marks: ['account', 'key'], text: 'Write "rain on a tin roof, far off" and the agent builds that sound.' },
      { icon: 'folder', name: 'Your own folder', text: 'Paint with any audio file in a folder on your computer. Nothing is uploaded.' },
    ],
    groups: [
      {
        title: 'The factory',
        features: [
          { name: `${n(sounds)} sounds`, text: `A bank of ${COUNTS.bankSounds} and ${COUNTS.inAPack} more in each of ${COUNTS.wholePacks} packs, listed by kind: Drone, Pad, Texture, One-shot, Melodic, Beat loop, with the basses, the drums and the glitches in groups of their own.` },
          { name: 'Loops that come round', text: 'Drones, pads, textures and phrases are written to loop without a seam. The rest ring out.' },
          { name: 'Sounds that keep time', text: 'Drum loops, glitches, pulses, chord riffs and bass lines are played at the tempo of the piece, and so are the fills and rises that end on a bar line. Change the tempo and they follow it, and what you painted with them still fits.' },
          { name: 'Sounds follow the key', text: 'Change the key of the piece and the factory sounds move to it, names and all: Low drone D becomes Low drone A.' },
          { name: 'Packs', text: `A pack is one idea in ${COUNTS.inAPack} presets. ${COUNTS.wholePacks} are scenes, with ${COUNTS.inAPack} sounds to paint with and ${COUNTS.inAPack} effect chains beside them. The rest are about one thing in harmony, melody, time or playing, and each is heard on phrases that show it. ${OWN_PACKS.length} instruments have a pack of their own: ${COUNTS.inAnOwnPack} presets in ten directions.` },
        ],
      },
      {
        title: 'New sounds',
        features: [
          { name: 'Generate', text: 'Press Drone, Pad, Texture, Hit or Phrase and a new sound is made from a fresh seed, in the key of the piece, on the chord you choose. Another makes another in its place.' },
          { name: 'Make it in words', marks: ['account', 'key'], text: 'Write "rain on a tin roof, far off" and the agent builds that sound, preset or effect chain from the instruments and effects the app has, measures it, and keeps it.' },
          { name: 'Sketch without a model', text: 'With no model in reach, the words of a sketch pick one of the five kinds of generated sound, in the key of the piece.' },
        ],
      },
      {
        title: 'Your own',
        features: [
          { name: 'A folder on your computer', text: 'Pick a folder and every audio file in it is listed: hear it, drag it onto the field, paint with it. Nothing is uploaded. WAV, AIFF, MP3, M4A, FLAC, Ogg, Opus and CAF.' },
          { name: 'Takes', text: 'What you record from the live input is a sound in the browser: paint with it, or save it as a WAV.' },
          { name: 'Library', marks: ['account'], text: 'Upload samples to your account and paint with them from any browser.' },
        ],
      },
      {
        title: 'The browser',
        features: [
          { name: 'Four lists', text: 'Samples, Presets, Chains and Effects, each with a search field, stars, recent picks and a preview.' },
          { name: 'A sample is a brush', text: 'One click on a sample puts it in the brush and the Paint tool in your hand.' },
          { name: 'Drag it onto the field', text: 'While you drag, the page draws the stroke it will become, on the grid, so what you see is what lands.' },
          { name: 'Lay it across', keys: 'Return', text: 'Return on a sample lays it as one stroke across the whole piece, on the first free rows.' },
        ],
      },
    ],
    lists: [
      { title: `${PACKS.length} packs of one idea`, names: PACKS },
      { title: `${OWN_PACKS.length} packs of one instrument`, names: OWN_PACKS },
    ],
  },
  {
    id: 'keys',
    nav: 'Keys',
    title: 'Everything ambient music needs to play',
    lead: `The keys play one of ${instruments} instruments, all of them synthesised in the page. A loop of four chords can play it for you, in the key the whole piece is in.`,
    pictures: [{ name: 'chords', caption: 'Chords: a loop of four, picked from the seven chords of the key.' }],
    highlights: [
      { icon: 'keys', name: `${instruments} instruments`, text: 'Pads, pianos, bells, strings, winds, voices, basses, drum kits, beats, noise and breath, and thirteen invented ones.' },
      { icon: 'star', name: `${n(presets)} presets`, text: 'An instrument with its settings and effects in one press. Hear eight seconds first.' },
      { icon: 'chords', name: 'Chords', text: 'A loop of four chords plays the instrument for you, picked from the seven of the key.' },
      { icon: 'scale', name: 'One key', text: 'Twelve notes and ten scales. The chords are in it and what you play snaps to it.' },
    ],
    groups: [
      {
        title: 'Instruments',
        features: [
          { name: `${instruments} instruments`, text: 'Pads and synths, pianos, bells and mallets, strings, plucked strings, winds and brass, voices, organs, drones, five basses, two that are weather and the outdoors, three kits where each key is a drum or a small digital fault, and thirteen that are no instrument you know: a flock of voices that gathers on a note, rain on a held chord, the chirps of a frozen lake, a far station in static. Six more are beats, pulses, noise and breath: a pair of tones a few hertz apart, one to each ear, a tone switched on and off, noise from white to brown, a swell to breathe with.' },
          { name: 'Presets', text: `A preset is an instrument with its settings and its effects, loaded with one press. Hear eight seconds of it first. ${n(presets)} of them, in twelve groups.` },
          { name: 'One search', text: 'The instrument picker searches instruments and their presets together, with chips for recent and starred.' },
          { name: 'Sampler and Grain', text: 'Two instruments play a sound of yours across the keys: as a sampler, or as a cloud of grains.' },
          { name: 'Saved with the piece', text: 'Which instrument plays, its settings and its effects are part of the piece: saved, undone and exported with it.' },
        ],
      },
      {
        title: 'Key and chords',
        features: [
          { name: 'Key', text: 'One key for the piece: twelve notes and ten scales. The chords are in it, the scale lock snaps what you play to it, and the sounds follow it.' },
          { name: 'Tuning', text: 'Nine tunings beside the key. Equal is the usual one. By ear tunes each new note pure against the chord that sounds, as a singer does; Just, Pythagorean and Meantone tune all twelve keys; Slendro, Pelog, Rast and Bayati bring a scale of their own.' },
          { name: 'Chords', text: 'A loop of four chords plays the instrument by itself. A grid has the seven chords of the key in a ring of thirds, where neighbours share two of three notes.' },
          { name: 'Hold and Drift', text: 'Hold stays on one chord while you move by hand. Drift lets one chord wander each time the loop comes round, and the first stays home.' },
          { name: 'Feel, rhythm, notes', text: 'Three feels, five rhythms from sustained to offbeats, and six colours of chord from a triad to a ninth, for all four chords or for one.' },
        ],
      },
      {
        title: 'Hands',
        features: [
          { name: 'The computer keyboard', keys: 'N', text: 'The home row plays the instrument, with the black keys on the row above. Z and X shift the octave.' },
          { name: 'On-screen keys', text: 'A row of keys to click. Under a finger it is a small piano where every finger down is its own note. Latch holds what is played.' },
          { name: 'MIDI keyboards', marks: ['untried'], text: 'Connect once and every keyboard plugged in plays the instrument. How hard a key is hit is how loud it is, and the sustain pedal holds.' },
        ],
      },
    ],
    lists: [
      { title: `The ${instruments} instruments`, names: INSTRUMENTS },
      { title: 'The eleven scales', names: SCALES },
    ],
  },
  {
    id: 'effects',
    nav: 'Effects',
    title: 'A plate for every effect',
    lead: `There are ${effects} effects. Each is drawn as a pedal plate in a colour of its own, with a small display that shows what it is doing to the sound while it does it.`,
    pictures: [{ name: 'plates', caption: 'An effect chain. Every display is live, and most have points to drag.' }],
    highlights: [
      { icon: 'plate', name: `${effects} effects`, text: `Each one a pedal plate in a colour of its own, with ${n(COUNTS.effectPresets)} presets between them.` },
      { icon: 'display', name: 'Displays you drag', text: `An EQ shows its curve, a reverb its tail. On ${COUNTS.dragged} of them you drag the picture itself.` },
      { icon: 'chain', name: 'A chain for every sound', text: `Each painted sound runs through effects of its own. ${n(chains)} ready-made chains to start from.` },
      { icon: 'mixer', name: 'A mixer made for ambient', text: 'An EQ that turns down what rings on, a compressor that rides swells over seconds.' },
    ],
    groups: [
      {
        title: 'Plates',
        features: [
          { name: 'A live display', text: 'A compressor shows its curve and the gain it takes off. An EQ shows its curve over the live spectrum. A delay shows its repeats in seconds, a reverb its tail falling over time.' },
          { name: 'Points to drag', text: `On ${COUNTS.dragged} of the displays you drag the picture itself: an EQ band, a threshold, a delay time, the length of a reverb.` },
          { name: `${n(COUNTS.effectPresets)} presets`, text: 'Every effect names the preset it is on, steps to the next, and lets you hear one before loading it. Save your own beside them.' },
          { name: 'Knobs', text: 'A knob turns by drag or wheel and a double press resets it; a switch goes over at one press. One gesture is one undo step. The face shows the main knobs and the rest are one press away.' },
        ],
      },
      {
        title: 'Chains',
        features: [
          { name: 'Four channels', text: 'Keys, Strokes, Mic and Master each take a chain. Every painted sound has a chain of its own, so each stroke of it runs through it.' },
          { name: 'Add, swap, reorder', keys: 'Q swaps', text: 'Add an effect from a search that puts what suits the channel first. Swap one for another in place. Carry a plate along the chain to reorder it.' },
          { name: `${n(chains)} chains`, text: `Ready-made rows of effects, ${COUNTS.bankChains} in the bank and ${COUNTS.inAPack} more in each of ${COUNTS.wholePacks} packs, in seven groups: Space, Echo, Tape, Motion, Texture, Pitch and Master. Hear one first, then say which channel it goes onto.` },
          { name: 'Your plug-ins', marks: ['mac'], text: 'VST3 and Audio Unit plug-ins sit in the chains beside the built-in effects, and plug-in instruments play from the keys. A plug-in that crashes in the scan is left out, and the scan goes on.' },
        ],
      },
      {
        title: 'The mixer',
        features: [
          { name: 'A strip for everything that sounds', keys: 'M', text: 'One strip for each painted sound, and for Keys, Mic and Master: pan, mute, solo, a fader, and a meter that holds its peak.' },
          { name: 'Made for ambient', text: 'One click adds an EQ or a compressor set for the channel. The EQ slowly turns down whatever rings on above the rest as layers build. The compressor rides swells over seconds and lets a tail die away.' },
          { name: 'A room of its own', text: 'Every sound has a room of its own ahead of its strip, so turning a sound down, or muting it, takes its room with it at once.' },
          { name: 'The master', text: 'A fader, a plate reverb the whole mix sits in, the medium of the vibe, your effects, then a soft limiter that is on from the start and stays last.' },
          { name: 'Stereo', text: 'Pan on every strip. Depth places strokes left and right as they go back. A widener, a detune and a utility show the stereo field as they work.' },
        ],
      },
    ],
    lists: EFFECTS,
  },
  {
    id: 'live',
    nav: 'Live',
    title: 'Play in, loop, keep',
    lead: 'Play a microphone or an instrument into the piece and paint with what you played. Nothing has to be armed first.',
    highlights: [
      { icon: 'mic', name: 'Mic', text: 'Hear a microphone or an instrument through its own chain of effects.' },
      { icon: 'record', name: 'Record', text: 'Every pass of the loop lands as a stroke of its own: Take 1, Take 2.' },
      { icon: 'keep', name: 'Keep', text: 'The app is always listening. Press Keep and what you just played is a stroke.' },
      { icon: 'layers', name: 'Layers', text: 'Each new layer turns the earlier ones down a little, as on a tape loop.' },
    ],
    groups: [
      {
        title: 'The live input',
        features: [
          { name: 'Mic', text: 'Hear an input through its own chain of effects. Stereo, mono, or one side of an interface. On a computer the browser is told to leave the sound alone: no echo cancelling, no noise gate.' },
          { name: 'Record', keys: 'F9', text: 'Press Record and every pass of the loop lands as a stroke of its own, Take 1, Take 2, while you play the next one over it.' },
          { name: 'Layers', text: 'Each new layer turns the earlier ones down a little, so what was played first drifts further off, as on a tape loop.' },
          { name: 'With effects or dry', text: 'Choose whether a take carries the effects of the Mic channel or the input as it came in.' },
          { name: 'Measure', text: 'Three short chirps time the trip out and back in, so a take lands exactly where it was played.' },
        ],
      },
      {
        title: 'Keep',
        features: [
          { name: 'What was just played becomes paint', keys: '`', text: 'The app is always listening to what you just played, on the keys or into the input. Press Keep and the last section is a stroke on the field, in time with the loop.' },
          { name: 'Keep from', text: 'Played, Keys, Input, Strokes or the whole Mix. A pedal on a MIDI keyboard can press it for you.' },
        ],
      },
      {
        title: 'Ways to record',
        features: [
          { name: 'Sing', marks: ['untried'], text: 'Hum, whistle or sing a line and it plays the instrument as notes in the key of the piece. In Hits, mouth sounds become percussion cut from your own voice. On a phone or tablet the microphone is taken with echo cancelling, so that the speaker is not sung back in.' },
          { name: 'Freeze', marks: ['untried'], text: 'Hold the pad while you play or sing and the sound of that instant goes on, still and endless, until you let go. Keep makes it a stroke.' },
          { name: 'Grains', marks: ['untried'], text: 'Open any sound as a wave and press a spot of it. Small grains of the sound play from there, and the keys set their pitch. Keep what you heard, or make it the instrument.' },
          { name: 'Answer', marks: ['untried'], text: 'A short call sounds, made from the key and the chord that is playing, or lifted from a stroke. Then the same length is left empty for you. Keep keeps your answers without the call.' },
          { name: 'Play this', marks: ['untried'], text: 'Shows something small to play in the key of the piece: a chord, a pattern or a phrase, on a stave, on the field and on the keys. Nothing is scored.' },
          { name: 'Tape', marks: ['untried'], text: 'Record onto a reel from your voice, the keys or the piece itself. Play it back and drag its speed while it plays: the pitch follows, as on a machine. Half, double, backwards, a wobble. Record fast and it plays back slow and low.' },
          { name: 'Shadow', marks: ['untried'], text: 'What you play comes back a few seconds later at half speed, backwards or an octave down, and keeps coming back as you go on. Keep the line, its shadow, or both.' },
          { name: 'Scrub', marks: ['untried'], text: 'Drag across the wave of a sound and hear it under your hand, forwards or back, as fast as you go. Keep makes that drag a stroke.' },
          { name: 'Clean', marks: ['untried'], text: 'Opens a sound with its sudden loud parts ringed: a slammed door, a cough, a knock. Press the ones to cut, hear it before and after, and keep a cleaned copy. The original stays as it was.' },
          { name: 'Open window', marks: ['untried'], text: 'Leave the input listening and it keeps only what stood out from the room, as short moments with the time each happened. Hear one, keep it, or hand them all to Grains. Nothing leaves your computer.' },
          { name: 'Instrument', marks: ['untried'], text: 'Play the notes of anything that makes a sound into the input, one at a time, and each is caught, named for its key and laid over the keyboard. Stop, and it is an instrument of your own under the keys. Play a key again softer or louder and it gains a layer.' },
          { name: 'Pull instrument', marks: ['untried'], text: 'Open a recording you already have and every note and every hit in it is marked and named. Press one to hear it, press again to keep it. The notes land on their keys and the hits on keys of their own, and the kept ones become an instrument.' },
          { name: 'Instrument files', marks: ['untried'], text: 'Open an SFZ or a .dspreset file together with its samples and it plays as an instrument of your own. What the file asks for that cannot be played is listed in plain words. Write any instrument of yours out as either kind, with its samples.' },
          { name: 'Walk', marks: ['account', 'untried'], text: 'Carry a phone that is a remote and press Catch: it records where you are and sends the sound to the computer that plays, as a take. With Auto place on, each catch lands as a stroke at the playhead. Thirty seconds a catch at most.' },
        ],
      },
    ],
  },
  {
    id: 'gear',
    nav: 'Gear',
    title: 'It plays with what is on your desk',
    lead: 'A Push, a keyboard, an audio interface, the plug-ins you own, and every Link app on the same network. The instrument is in the middle, and everything else plugs into it.',
    highlights: [
      { icon: 'pads', name: 'Ableton Push 2 and 3', marks: ['untried'], text: 'The pads play in key, show the field or lay out a performance. The encoders turn what the display shows.' },
      { icon: 'midi', name: 'MIDI keyboard', marks: ['untried'], text: 'Every keyboard plugged in plays the instrument. How hard a key is hit is how loud, and the pedal holds.' },
      { icon: 'dial', name: 'Any controller', marks: ['untried'], text: 'Turn MIDI Map on, click a control, move a knob. It is mapped.' },
      { icon: 'interface', name: 'Audio interface', text: 'Pick the output, the input and the buffer, down to 128 frames. Stereo, mono, or one side of an interface.' },
      { icon: 'link', name: 'Ableton Link', marks: ['mac'], text: 'One tempo and one place in the bar with every Link app on the network, and audio in and out over Link.' },
      { icon: 'plug', name: 'Your plug-ins', marks: ['mac'], text: 'VST3 and Audio Unit effects in the chains, and plug-in instruments under the keys.' },
      { icon: 'phone', name: 'A phone or tablet as a remote', marks: ['account', 'untried'], text: 'It joins in control mode: it plays no sound, and what is pressed on it is done on the main station, where it is heard.' },
      { icon: 'together', name: 'A piece shared', marks: ['account'], text: 'Share a piece with someone else who has an account. They take a copy, or open it and save it in turn.' },
    ],
    groups: [
      {
        title: 'Controllers',
        features: [
          { name: 'MIDI Map', keys: 'Cmd M', marks: ['untried'], text: 'Turn the mode on, click any control, move a knob or hit a pad. It is mapped.' },
          { name: 'Key Map', keys: 'Cmd Shift K', text: 'The same with the computer keyboard: click a control, press the key it should have.' },
          { name: 'What can be mapped', text: 'Any button, the markers, the faders, pans, mutes and solos, the knobs of every effect and of the instrument, and the scenes, cues and dials of a performance.' },
          { name: 'Ableton Push 2 and 3', marks: ['untried'], text: 'The pads play the instrument in key, show the field, or lay out the performance. The encoders turn what the display shows. Four pad modes, eleven display pages, and a job for every button.' },
          { name: 'KORG nanoKONTROL Studio', marks: ['untried'], text: 'Eight faders, eight knobs, transport and a jog wheel over USB or Bluetooth. Scene 1 runs Mixer, Perform or Device mode; Scenes 2–5 forward to MIDI Map.' },
          { name: 'Ableton Link', marks: ['mac'], text: 'One tempo and the same place in the bar with every Link app on the network. Send the master out as Link audio, or take a channel in where the microphone goes.' },
          { name: 'MIDI keyboards', marks: ['untried'], text: 'Connect once and every keyboard plugged in plays the instrument. How hard a key is hit is how loud it is, and the sustain pedal holds.' },
          { name: 'Your plug-ins', marks: ['mac'], text: 'VST3 and Audio Unit plug-ins sit in the chains beside the built-in effects, and plug-in instruments play from the keys.' },
        ],
      },
      {
        title: 'Audio',
        features: [
          { name: 'Out, in, buffer', text: 'Pick the output and the sound moves at once. Pick the buffer, down to 128 frames. A line reads back what the device really gave.' },
          { name: 'Latency, read out', text: 'The Mic panel shows the output, the input, the measured round trip and how far takes are moved to make up for it.' },
        ],
      },
      {
        title: 'Stations',
        features: [
          { name: 'A remote', marks: ['account', 'untried'], text: 'Open Ambient Town on a phone or a tablet signed in to the same account and it is offered control mode: it plays no sound, shows the piece of the main station, and what is pressed on it is done there, where it is heard.' },
          { name: 'Any number of them', marks: ['account', 'untried'], text: 'Any number can join, each with its own view of the one piece.' },
          { name: 'A piece shared', marks: ['account'], text: 'Share a piece with the address of someone who has an account. They find it under Shared with you and take a copy, or open it and save it. There is one copy: when two save, the later one is asked which stays.' },
          { name: 'An account by invitation', marks: ['account'], text: 'The owner of the site makes an invitation for one address and sends it on. Whoever opens it sets a name and a password. Others see the name, never the address.' },
        ],
      },
    ],
  },
  {
    id: 'perform',
    nav: 'Perform',
    title: 'Play the piece without changing it',
    lead: 'A piece is composed on the field. Perform is playing that piece live: what you play rides on top of it and is never written to it. Reset gives it back exactly as composed.',
    pictures: [{ name: 'perform', caption: 'The deck: scenes, the sounds that are in, three dials and cues.' }],
    highlights: [
      { icon: 'scenes', name: 'Scenes', text: 'A pad for each scene. Press one and the music goes there on the next line.' },
      { icon: 'dial', name: 'Energy, Space, Tone', text: 'Three dials, each one hand on many things.' },
      { icon: 'cue', name: 'Cues', text: 'A sound played once, on the next beat, over whatever is playing.' },
      { icon: 'again', name: 'Reset', text: 'What you play rides on top of the piece. Reset gives it back exactly as composed.' },
    ],
    groups: [
      {
        title: 'The deck',
        features: [
          { name: 'Scenes', keys: 'Shift+P', text: 'A pad for each scene. Press one and the music goes there on the next line and morphs in. Capture keeps what is sounding now as a new scene.' },
          { name: 'Sounds in', text: 'Every painted sound, and the keys. A press takes a sound out or brings it back, and its strokes go faint on the field while it is out.' },
          { name: 'Energy, Space, Tone', text: 'Three dials, each one hand on many things. Energy brings the sounds in one after another. Space is how much reverb the mix gets. Tone is one filter over all of it.' },
          { name: 'Cues', text: 'A pad for each cue: a sound played once, on the next beat, over whatever is playing.' },
          { name: 'How moves land', text: 'Choose the line a move waits for, from now to four bars, and how long a scene takes to come in, from a cut to eight bars.' },
          { name: 'Scenes that hand over', text: 'After so many bars a scene can go on to another by itself, with a chance, and somewhere else the rest of the time. The draws come from the seed, so it hands over the same way every time.' },
          { name: 'On a key, a pad or a knob', text: 'Every scene, cue and dial takes a key of the computer keyboard or a control of a MIDI controller.' },
          { name: 'In focus mode', text: 'With the field filling the screen, a small bar has the scenes as pads, the hand as cues and the dials as sliders.' },
        ],
      },
      {
        title: 'The set player',
        features: [
          { name: 'A piece played somewhere else', text: 'One page that goes in a frame, opens a piece saved as a file, and plays it live with the same engine: inside a game, on a site, in an installation. It changes nothing in the piece.' },
          { name: 'What the page around it asks', text: 'Go to a scene, turn a dial, play a cue, bring a sound in or take it out. Each lands on the line the piece waits for.' },
          { name: 'In time with it', text: 'It says ahead of time when each bar and beat falls, so what is on screen can move with the music.' },
          { name: 'A small town', text: 'A game to walk through, where each place is a scene, the height walked to is Tone and a bell is a cue. It is on this page.' },
        ],
      },
    ],
  },
  {
    id: 'agent',
    nav: 'Agent',
    title: 'An agent has the same controls you do',
    lead: 'It works through the same code a click runs, so what it does shows on the screen, is saved with the piece and sits in the same undo history as yours. Nothing an agent does is hidden.',
    pictures: [{ name: 'agent', caption: 'The agent pane, on the right. What it proposes waits on the field as ghost strokes until you keep them.' }],
    highlights: [
      { icon: 'agent', name: 'Ask in plain words', marks: ['account', 'key', 'untried'], text: 'A sound, a layout, a change. Each thing it does is a row in the pane, and Undo takes it back.' },
      { icon: 'ghost', name: 'Ghost strokes', text: 'It proposes before it paints. Its strokes wait on the field until you keep them.' },
      { icon: 'select', name: 'The same controls', text: `More than ${COUNTS.toolsOver} tools, for all but a few of the things a person can do. A test fails when one goes missing.` },
      { icon: 'outside', name: 'An outside agent', marks: ['mac', 'untried'], text: 'An agent in a terminal can use Ambient Town while you work in it.' },
      { icon: 'key', name: 'Your own key', marks: ['account', 'key'], text: 'Kept encrypted, never sent back to the page. A login is never read or used.' },
      { icon: 'measure', name: 'Measured', text: 'An agent cannot hear, so what it saves comes back measured. A silent result is refused.' },
    ],
    groups: [
      {
        title: 'In the app',
        features: [
          { name: 'Every action has a tool', text: `An agent can do nearly everything a person can, through more than ${COUNTS.toolsOver} tools. A test fails the build when a tool goes missing. A few things stay yours alone, signing in and uploading in public among them.` },
          { name: 'The agent pane', marks: ['account', 'key', 'untried'], text: 'Ask for a sound, a layout or a change in plain words. Each thing it does is a row in the pane. Stop halts it where it is, and Undo on a step takes back that step and all after it.' },
          { name: 'Ask from Find', keys: 'Cmd K', marks: ['account', 'key', 'untried'], text: 'Type what you want into Find. If no command has that name, your words go to the agent, and the status bar says which step it is on.' },
          { name: 'Ghost strokes', text: 'An agent does not have to paint to suggest. Its strokes land as ghosts that make no sound and are not saved. Paint over one to keep it, erase it to drop it.' },
          { name: 'Measured, since it cannot hear', text: 'An agent sets knobs blind, so everything it saves comes back measured: level, attack, ring, brightness, width. A silent result is refused.' },
        ],
      },
      {
        title: 'From outside',
        features: [
          { name: 'An outside agent', marks: ['mac', 'untried'], text: 'An agent in a terminal, Claude Code or Codex for two, can use Ambient Town while you work in it. Copy one line, run it once, and it has every tool. What it does shows under its own name.' },
          { name: 'On this machine only', text: 'The bridge it comes in by listens on your own computer and nowhere else, behind a token kept in a file only you can read.' },
          { name: 'Four ways in, one set of tools', text: 'The agent pane, the bridge, WebMCP for a browser with an agent of its own, and a plain call from a script.' },
        ],
      },
      {
        title: 'Keys and what leaves the machine',
        features: [
          { name: 'Your own key', marks: ['account', 'key'], text: 'Paste an API key and the agent asks the model with it. It is kept encrypted, never sent back to the page, and only its last four characters are ever shown.' },
          { name: 'A login is not a key', text: 'A Claude Code login is never read or used, and neither is a keychain.' },
          { name: 'What the model is sent', text: 'Your words, a description of the session and the list of tools. Results are text and numbers. No tool sends sound, and the conversation is stored nowhere on the server.' },
        ],
      },
    ],
  },
  {
    id: 'keep',
    nav: 'Keep',
    title: 'Saved, exported, sent out',
    lead: 'The sound is made in your browser, and a piece stays there until you say otherwise. Without an account nothing you make is sent anywhere.',
    pictures: [{ name: 'export', caption: 'Export: one render, faster than real time, through the mixer you hear.' }],
    highlights: [
      { icon: 'again', name: 'Kept as you go', text: 'The piece is kept by the browser after every change, and is there on the next visit.' },
      { icon: 'file', name: 'One file', text: 'A session is one .ambient file with its sounds in it. It opens on another machine.' },
      { icon: 'export', name: 'WAV, MP3 or both', text: 'One render, faster than real time, with its loudness and true peak read out.' },
      { icon: 'joined', name: 'A loop that joins itself', text: 'Export a loop whose tail lies under its own start.' },
      { icon: 'upload', name: 'Upload to SoundCloud', marks: ['account', 'untried'], text: 'With a cover drawn from the strokes in the colours of the theme.' },
      { icon: 'private', name: 'Nothing leaves', text: 'Without an account nothing you make is sent anywhere. No tracker, here or in the app.' },
    ],
    groups: [
      {
        title: 'Saving',
        features: [
          { name: 'Kept as you go', text: 'The piece on the field is kept by the browser a moment after every change, and is there on the next visit.' },
          { name: 'One file', text: 'A session saves as one .ambient file: the piece, the recipes of the sounds it made, and the audio of the takes and files it uses. It is an ordinary zip, and it opens on another machine.' },
          { name: 'In your account', marks: ['account'], text: 'Save a session to your account and open it in any browser, or in the Mac app. A save made somewhere else is noticed, and you are asked which to keep.' },
          { name: 'Older pieces still open', text: 'A piece saved by an earlier version is brought up to date as it opens. One from a newer version is refused with a sentence, never opened wrongly.' },
          { name: 'Silent here', text: 'When a piece uses a sound this machine cannot read, the rest still opens and a panel says which sounds are silent, and why.' },
        ],
      },
      {
        title: 'Export',
        features: [
          { name: 'WAV, MP3 or both', keys: 'Cmd Shift R', text: 'A 24-bit WAV at the rate the engine runs, with no resampling and no normalising, a 320 kbps MP3, or both from the one render.' },
          { name: 'One shot, loop, fade out', text: 'Let the reverb ring out to the end. Or make a loop whose tail lies under its own start. Or play on while the file is turned down to silence.' },
          { name: 'Fade in, by layer', text: 'Come in from silence on one fade, or build up layer by layer: the back of the field first, then the front, then the middle.' },
          { name: 'Length', text: 'Go round the piece from 1 to 40 times, up to 64 minutes. Strokes left to chance come and go, the same in every export of one seed.' },
          { name: 'Readings', text: 'A finished file is listed with its length, its loudness in LUFS and its true peak. A file that clips says by how much.' },
        ],
      },
      {
        title: 'Out',
        features: [
          { name: 'Upload to SoundCloud', marks: ['account', 'untried'], text: 'A piece goes to your own account with a cover drawn from its strokes in the colours of the theme, and a title, description and tags written from the piece. Private unless you say otherwise.' },
          { name: `Publish to ${PLACE.name}`, marks: ['account', 'untried'], text: `${PLACE.title} is a page of this site where anyone can hear pieces made here, with no account. Publish puts yours on it with its cover, title, description and tags, and Delete removes it.` },
          { name: 'A cover and words, without an upload', text: 'Download the cover and copy the text, and post the piece wherever you like.' },
        ],
      },
      {
        title: 'What leaves your machine',
        features: [
          { name: 'Files stay where they are', text: 'Audio in a folder on your computer is read there and is not uploaded.' },
          { name: 'No tracking', text: 'There is no analytics script and no tracker, on this page or in the instrument.' },
        ],
      },
    ],
  },
  {
    id: 'everywhere',
    nav: 'Everywhere',
    title: 'A browser, a Mac, a phone, a pad',
    lead: 'It is a web page first. The field is the centre, and everything else is one press away, whatever the size of the screen.',
    pictures: [
      { name: 'phone-focus', caption: 'Focus mode: the field, and a hand of five sounds.' },
      { name: 'phone-app', caption: 'The whole instrument, folded for a phone.' },
    ],
    highlights: [
      { icon: 'browser', name: 'In the browser', text: 'Nothing to install. Built and checked in Chrome.' },
      { icon: 'mac', name: 'The Mac app', marks: ['mac'], text: 'The same instrument in its own window, with plug-ins, Ableton Link and sessions as files.' },
      { icon: 'phone', name: 'Phone and pad', text: 'On a small screen the instrument folds itself. A pen paints while the hand selects.' },
      { icon: 'focus', name: 'Focus mode', text: 'The field and a hand of five sounds. Deal brings five others, Scatter throws them on.' },
      { icon: 'themes', name: 'Nine themes', text: 'Four dark and five light, each with six brush colours of its own.' },
      { icon: 'find', name: 'The keys you know', text: 'The usual keys of music software, wherever there is one for what the app does. Find does the rest by name.' },
    ],
    groups: [
      {
        title: 'Where it runs',
        features: [
          { name: 'In the browser', text: 'Nothing to install. Built and checked in Chrome. Other browsers are written for and not yet tried.' },
          { name: 'The Mac app', marks: ['mac'], text: 'The same instrument in a window of its own, with a plug-in host beside it, sessions as files you double click, and Ableton Link.' },
          { name: 'Phone and pad', text: 'On a small screen the instrument folds itself: a menu for the top bar, the browser as a drawer, the field with the screen to itself. It adds to a home screen as an app.' },
        ],
      },
      {
        title: 'Focus mode',
        features: [
          { name: 'The field and nothing else', keys: 'Shift+F twice', text: 'One bar at the foot, the hand: five sounds to draw with, one of each kind. It is for finding sounds by drawing with them.' },
          { name: 'Deal, Hold, Scatter', text: 'Deal brings five others, and a held one stays. Scatter throws the whole hand onto the field as a first sketch to listen to and paint over.' },
        ],
      },
      {
        title: 'Touch and pen',
        features: [
          { name: 'Fingers', marks: ['untried'], text: 'A tap with two fingers undoes, with three redoes. Two fingers pinch the loop and carry it along.' },
          { name: 'Pencil', marks: ['untried'], text: 'The pen paints and the hand selects. Pressing harder plays louder. Scratch back and forth to rub paint out. A palm resting beside the pen is ignored.' },
          { name: 'Size', text: 'On a touch screen everything can be drawn at 100, 125 or 150 percent.' },
        ],
      },
      {
        title: 'The whole page',
        features: [
          { name: 'Nine themes', text: 'Graphite, Paper, Water, Dusk, Night, Sand, Groovebox, Chalk and Mist: four dark and five light, each with six brush colours of its own.' },
          { name: 'A strict grid', text: 'Everything sits on a grid of 20 pixels, in one typeface at one weight, with panes you drag to size.' },
          { name: 'Find', keys: 'Cmd K', text: 'One box finds anything by name and does it: a command, a theme, a vibe, a setting, a place in the app.' },
          { name: 'Info', keys: '?', text: 'Point at anything and a panel says what it is and which key does it.' },
          { name: 'Familiar keys', keys: 'Cmd /', text: 'The usual keys of music software, wherever there is one for what the app does. All of them are on one sheet.' },
          { name: 'Numbers', text: 'Every number can be dragged, typed or stepped. Shift is five times finer, and Esc puts it back.' },
          { name: 'Full screen', keys: 'Shift+F', text: 'One key gives the instrument the whole screen and gives the window back.' },
        ],
      },
    ],
  },
]

/** The marks some row of the page carries, in the order they are explained. A mark no row carries is not explained. */
export const MARKS_IN_USE: Mark[] = MARK_ORDER.filter((mark) =>
  SECTIONS.some(
    (section) =>
      section.highlights.some((highlight) => highlight.marks?.includes(mark)) ||
      section.groups.some((group) => group.features.some((feature) => feature.marks?.includes(mark))),
  ),
)

export const EARLY = {
  title: 'Early, on purpose',
  paragraphs: [
    'Ambient Town is early, and this page would rather say so. Nearly all of it has been measured by machines more than it has been played by people.',
    'Some of it waits for the real thing: a Push on the desk, a keyboard plugged in, a Pencil in a hand, a model sitting down at the agent pane. Those parts are marked, and so is what needs the Mac app, an account or a key of your own.',
    'Anyone can open it and play, and download the Mac app. Without an account your piece stays in your browser and in the files you save.',
    'Accounts are few, and each is made by hand for one person, for people who will play it and say what is wrong. Leave an address to ask for one.',
  ],
}

/** Where it is going. None of this is on the site yet, and the page says so. */
export const NEXT = {
  title: 'Not here yet',
  items: [
    'The set player in a game or on a site of your own. It plays here, in the small town, and does not yet answer a page of another site.',
    'A download of the Mac app, signed.',
    'A proper app for the iPad.',
  ],
}

export const SMALL_PRINT =
  'Ableton, Link and Push are trademarks of Ableton AG. VST is a trademark of Steinberg Media Technologies GmbH. Audio Units, Mac, iPad and Apple Pencil are trademarks of Apple Inc. SoundCloud, Claude Code and Codex belong to their owners. Ambient Town is not affiliated with any of them.'
