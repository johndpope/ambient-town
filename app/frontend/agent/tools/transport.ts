// The transport, the view of the timeline and the arrangement's history:
// play, stop, seek, the tape's speed, loop, realign, the counted pass and the
// piece's seed, follow and zoom, undo.

import { LOOP_LENGTH_SEC } from '@/audio/live-engine'
import { BRACE_SHORTEST_SEC } from '@/audio/loop-brace'
import {
  SEED_MAX,
  SEED_MIN,
  anotherSeed,
  chanceLabel,
  soundPasses,
} from '@/audio/passes'
import {
  LANE_STRETCH_MAX,
  LANE_STRETCH_WIDE,
  REALIGN_CHOICES,
  formatSpan,
  nextMeetSec,
  realignHorizonSec,
  type Realign,
} from '@/audio/realign'
import { TAPE_MAX_DRIFT, clampTapeSpeed, tapeCents } from '@/audio/tape'
import { lanePositionSec } from '@/pages/live/lane-playheads'
import { answerLoopOffer } from '@/pages/live/loop-offer'
import { MARKER_MAX, MARKER_NAME_MAX, markerByNumber } from '@/pages/live/markers'
import { strokeSoundsNow } from '@/pages/live/stroke-passes'
import {
  BEAT_SEC,
  COMMON_SIGNATURES,
  DEFAULT_BARS,
  DEFAULT_BAR_BEATS,
  DEFAULT_BPM,
  GRID_STEPS,
  MAX_BARS,
  MAX_BPM,
  MAX_LOOP_LENGTH_SEC,
  MIN_BARS,
  MIN_BPM,
  SNAP_ON,
  SNAP_SEC,
  TIME_BASES,
  barBeatsOf,
  barsLabel,
  gridLabel,
  loopLengthAt,
  maxBars,
  signatureFrom,
  signatureLabel,
  type FieldGrid,
  type GridStep,
  type TimeBase,
} from '@/audio/tempo'
import { clipEndSec } from '@/pages/live/timeline-clips'
import { ZOOM_MAX, ZOOM_MIN } from '@/pages/live/timeline-view'

import {
  boolean,
  choice,
  fail,
  integer,
  list,
  number,
  object,
  round,
  string,
  type AgentTool,
} from '../tool'
import type { AgentHost } from '../host'
import { PASS_MAX, describeLoopOffer, loopBraceOf, needEngine, withinLoop } from './shared'

function transportOf(host: AgentHost) {
  const state = host.state()
  return {
    state: state.transport,
    positionSec: round(state.playheadSec, 2),
    placedSec: round(state.startSec, 2),
    loop: host.arrangement.snapshot.loopEnabled,
    // The part of the piece the loop comes round on while it is on (set_loop_brace); null for the whole piece.
    loopBrace: loopBraceOf(host.arrangement.brace),
    bpm: host.arrangement.bpm,
    bars: host.arrangement.bars,
    // How long the piece is. With a loopBrace and the loop on, one time round is the brace's lengthSec.
    loopLengthSec: round(LOOP_LENGTH_SEC, 4),
    beatSec: round(BEAT_SEC, 4),
    pass: state.pass + 1,
  }
}

/**
 * How the piece is read (by time, in seconds, or by BPM, in bars and beats),
 * its time signature, and the field's grid: what the Time section of the
 * settings, the tempo and signature in the status bar and the Grid cell say.
 */
export function pieceTimeOf(host: AgentHost) {
  const { by, signature } = host.arrangement.time
  const { grid } = host.state()
  const byTempo = by === 'bpm'
  return {
    by,
    signature: signatureLabel(signature),
    // A beat is a quarter note, as the tempo counts it: a bar of 6/8 is three of them.
    barBeats: barBeatsOf(signature),
    bars: host.arrangement.bars,
    mostBars: maxBars(barBeatsOf(signature)),
    bpm: host.arrangement.bpm,
    // The grid is this browser's own; it is drawn, and landed on, only while the piece is read by BPM.
    grid: { step: grid.step, triplets: grid.triplet, snap: grid.snap, label: gridLabel(grid), drawn: byTempo },
    // A tick on every count of the bar while the piece plays; it sounds only while the piece is read by BPM.
    click: host.state().click,
    // What a placed stroke lands on now, in seconds; with landsOn false it lands where it is put.
    snapSec: round(SNAP_SEC, 4),
    landsOn: SNAP_ON,
  }
}

/**
 * The seed, the pass that is playing, and what the strokes left to chance do
 * on it. A stroke of a sound whose lane has a length of its own (realign) is
 * drawn on the pass that lane is on, not the field's. A stroke that stays on
 * a pass (set_stroke_stay) sounds on every pass, and sits none out.
 */
export function chanceOf(host: AgentHost) {
  const { seed, strokes, sounds } = host.arrangement.snapshot
  const { pass, elapsedSec } = host.state()
  const passes = soundPasses(sounds, pass, elapsedSec)
  const chancy = strokes.filter((stroke) => stroke.chance < 1)
  return {
    seed,
    pass: pass + 1,
    strokesLeftToChance: chancy.length,
    sittingOutThisPass: chancy
      .filter((stroke) => !strokeSoundsNow(stroke, passes.get(stroke.sampleId) ?? pass, seed))
      .map((stroke) => ({ strokeId: stroke.id, name: stroke.name, chance: chanceLabel(stroke.chance) })),
  }
}

/**
 * How long before the piece comes round, and where that stands: each painted
 * sound's lane with its length and where it is in it, and when they next all
 * meet. With realign off every lane is the field's loop.
 */
export function realignOf(host: AgentHost) {
  const { realign, meetsEverySec, sounds, loopEnabled } = host.arrangement.snapshot
  const { elapsedSec, pass } = host.state()
  const passes = soundPasses(sounds, pass, elapsedSec)
  const meetsInSec = nextMeetSec(meetsEverySec, elapsedSec)
  return {
    every: realign,
    // Played through once, the lanes have nothing to come round to; and with the loop around a part of the piece
    // every sound comes round with that part.
    inForce: realign !== 'off' && loopEnabled && host.arrangement.brace === null,
    ranSec: round(elapsedSec, 2),
    meetsEverySec: round(meetsEverySec, 2),
    meetsInSec: round(meetsInSec, 2),
    meetsIn: formatSpan(meetsInSec),
    lanes: sounds
      .filter((sound) => sound.strokes > 0)
      .map((sound) => ({
        soundId: sound.sampleId,
        name: sound.name,
        lengthSec: round(sound.laneSec, 3),
        positionSec: round(lanePositionSec(sound.laneSec, elapsedSec), 2),
        pass: (passes.get(sound.sampleId) ?? pass) + 1,
      })),
  }
}

/** What the times come to at the tempo a new piece has: the field's length is the tempo's, so they move with it. */
const DEFAULT_LOOP_SEC = loopLengthAt(DEFAULT_BPM, DEFAULT_BARS, DEFAULT_BAR_BEATS)
const HORIZONS = (['10m', '1h', '8h'] as const)
  .map((every) => `"${every}" is ${formatSpan(realignHorizonSec(every, DEFAULT_LOOP_SEC) ?? 0)}`)
  .join(', ')

/** Ableton Link as the header's Link cell and the settings show it. */
function linkOf(host: AgentHost) {
  const { link } = host.state()
  const here = link.status === 'on' || link.status === 'off'
  return {
    link: {
      status: link.status,
      ...(here
        ? {
            peers: link.peers,
            ...(link.named.length > 0 ? { programs: link.named } : {}),
            sessionBpm: link.sessionBpm,
            startStopSync: link.startStopSync,
            audio: link.audio,
            ...(link.audioError ? { audioError: link.audioError } : {}),
            ...(link.unfollowedBpm !== null ? { notFollowingBpm: link.unfollowedBpm } : {}),
            ...(link.offsetBeats !== 0 ? { beatsAheadOfTheBar: link.offsetBeats } : {}),
            ...(link.waiting ? { waitingForTheBar: true } : {}),
          }
        : {}),
    },
    bpm: host.arrangement.bpm,
  }
}

const TAPE_SLOWEST = round(1 - TAPE_MAX_DRIFT, 2)
const TAPE_FASTEST = round(1 + TAPE_MAX_DRIFT, 2)

function viewOf(host: AgentHost) {
  const { zoom, follow } = host.state()
  return { follow, zoom: round(zoom, 2), secondsInView: round(LOOP_LENGTH_SEC / zoom, 2) }
}

function historyOf(host: AgentHost) {
  const { strokes, canUndo, canRedo } = host.arrangement.snapshot
  return { strokes: strokes.length, canUndo, canRedo }
}

/**
 * What an undo or a redo says when it changed the tempo: the tempo and the
 * loop there are now, once the sounds that keep time have been rendered at it
 * again, as set_tempo waits for them.
 */
async function retimedOf(host: AgentHost) {
  await host.tempoFollowed()
  await host.settle()
  return { bpm: host.arrangement.bpm, loopLengthSec: round(LOOP_LENGTH_SEC, 4), beatSec: round(BEAT_SEC, 4) }
}

export const transportTools: AgentTool[] = [
  {
    name: 'set_transport',
    title: 'Play, pause or stop',
    description:
      'Runs the timeline. "playing" plays what is under the playhead and on from there: a stroke the playhead is inside sounds from that point in it, not only strokes that start later. It starts where the playhead is (the Play button); with from "placed", where the playhead was last put by seek or a click (placedSec: what Space does); with from "start", at 0. "paused" holds the playhead where it is. "stopped" stops and returns to where the playhead was last put; stopped again, it goes to 0.',
    area: 'transport',
    input: object(
      {
        state: choice('What the transport should do.', ['playing', 'paused', 'stopped']),
        from: choice('With "playing": where to start. Default "here", where the playhead is.', [
          'here',
          'placed',
          'start',
        ]),
      },
      ['state'],
    ),
    needsAudio: true,
    run: async (
      args: { state: 'playing' | 'paused' | 'stopped'; from?: 'here' | 'placed' | 'start' },
      host,
    ) => {
      needEngine(host)
      if (args.state === 'playing' && args.from === 'start') host.seek(0)
      if (args.state === 'playing' && args.from === 'placed') host.playFromStart()
      else host.setTransport(args.state)
      await host.settle()
      return transportOf(host)
    },
  },
  {
    name: 'seek',
    title: 'Move the playhead',
    description: `Puts the playhead at a time on the timeline, in seconds from 0 up to the loop's length (loopLengthSec), and it stays there: what a click in the ruler or on the open field does. Playing, the timeline carries on from that point at once, with the strokes it lands inside sounding from there. Stopped, the next play from "placed" starts there and the stop after it comes back to it. A timeline that follows scrolls to it. While the loop is on around a part of the piece (loopBrace), a time outside the brace is not played: the playhead lands on the brace's start, and positionSec in the result says so.`,
    area: 'transport',
    input: object(
      { positionSec: number('Seconds from the start.', { minimum: 0, maximum: MAX_LOOP_LENGTH_SEC }) },
      ['positionSec'],
    ),
    needsAudio: true,
    run: async (args: { positionSec: number }, host) => {
      needEngine(host)
      withinLoop('positionSec', args.positionSec)
      host.seek(args.positionSec)
      await host.settle()
      return transportOf(host)
    },
  },
  {
    name: 'set_tape_speed',
    title: 'Push or pull the tape',
    description: `Runs the timeline a little faster or slower than its own speed, the way a hand on a tape reel does: what a person does by holding Play and dragging right (faster) or left (slower). speed is a ratio: 1 is the tape's own speed, ${TAPE_FASTEST} the fastest and ${TAPE_SLOWEST} the slowest a hand can make it, about a semitone either way. The painted strokes are what is on the tape: they sound higher and come sooner, or lower and later, and the playhead and the chord changes move with them. Keys, the live input and the reverb are not on the tape. The speed glides there in about a third of a second and stays until you set 1 again; a person letting go of Play also brings it back to 1. It is not saved and not in an exported file. Refused while a take is being recorded.`,
    area: 'transport',
    input: object(
      {
        speed: number("How fast against the tape's own speed.", {
          minimum: TAPE_SLOWEST,
          maximum: TAPE_FASTEST,
        }),
      },
      ['speed'],
    ),
    needsAudio: true,
    run: async (args: { speed: number }, host) => {
      needEngine(host)
      const speed = clampTapeSpeed(args.speed)
      if (!host.holdTape(speed)) {
        fail(
          'The tape stays at its own speed while a take is being recorded and until that take has played through once. Stop the recording, or ask again when the loop has come round.',
        )
      }
      await host.settle()
      return { ...transportOf(host), tapeSpeed: round(speed, 3), cents: round(tapeCents(speed), 1) }
    },
  },
  {
    name: 'set_timeline_view',
    title: 'Follow the playhead; zoom the timeline',
    description: `How the timeline is looked at, which changes nothing that is heard. follow: on, the view scrolls along with the playhead as it plays and holds it in the middle, so the loop runs past under it; stopped, it only keeps the playhead in sight; off, the view stays where it was put. Scrolling by hand or editing a stroke while it plays makes following wait ("held") until the next play, seek, or follow set on again. zoom: ${ZOOM_MIN} shows the whole loop, ${ZOOM_MAX} a sixteenth of it, and a piece longer than ${ZOOM_MAX} bars zooms in as far as one bar; following only has somewhere to go when zoomed in. Call it with neither to read the view.`,
    area: 'transport',
    input: object({
      follow: boolean('The view moves with the playhead.'),
      zoom: number(`How far in: ${ZOOM_MIN} is the whole loop.`, { minimum: ZOOM_MIN, maximum: Math.max(ZOOM_MAX, MAX_BARS) }),
    }),
    run: async (args: { follow?: boolean; zoom?: number }, host) => {
      if (args.zoom !== undefined) host.setZoom(args.zoom)
      if (args.follow !== undefined) host.setFollow(args.follow)
      await host.settle()
      return viewOf(host)
    },
  },
  {
    name: 'set_loop',
    title: 'Loop on or off',
    description: 'Whether the timeline starts over when it reaches the end of its bars (on by default; set_length says how many), or plays through once and stops. With a loop brace around a part of the piece (set_loop_brace, loopBrace in the result) on is the loop around that part, and off plays the whole piece through once: the brace stays where it is for when the loop is on again. Saved with the arrangement, and one undo step.',
    area: 'transport',
    input: object({ enabled: boolean('Loop the timeline.') }, ['enabled']),
    run: async (args: { enabled: boolean }, host) => {
      host.arrangement.setLoopEnabled(args.enabled)
      await host.settle()
      return transportOf(host)
    },
  },
  {
    name: 'set_loop_brace',
    title: 'Loop a part of the piece',
    description: `Puts the loop brace around a part of the piece and switches the loop on, so the timeline comes round on that stretch alone: Loop Selection (Mod+L with a stroke, several, or a part of one selected; Loop in a stroke's menu). Nothing is taken off the field. What lies outside the brace stays where it is and is not heard while the loop is on; a stroke that lies across an end of the brace is heard up to that end, or from it. Give the two times (fromSec and toSec), or strokeIds for the stretch from where the first of those strokes starts to where the last ends: never by what is selected. whole: true takes the brace off, and the loop is the whole piece again (a click on the brace; Find, Loop the whole piece). The brace is no shorter than ${BRACE_SHORTEST_SEC} s and is held inside the piece; around the whole piece it is no brace. It is kept in beats, so it stays on its bars when the tempo changes, and is saved with the piece. While it plays: seek and a click outside the brace land on its start, each time round counts as a pass, Repeats (set_realign) waits, since every sound comes round with the brace, and strokes do not age. The click and the chord loop count from the brace's start. Export, publish and save take the whole piece, whatever the brace is around. set_loop off plays the whole piece through once and leaves the brace where it is. One undo step, which puts the brace and the loop's switch back as they were. Call it with nothing to read the brace.`,
    area: 'transport',
    input: object({
      fromSec: number('Where the loop starts, in seconds on the timeline.', { minimum: 0, maximum: MAX_LOOP_LENGTH_SEC }),
      toSec: number('Where it ends and comes round.', { minimum: 0, maximum: MAX_LOOP_LENGTH_SEC }),
      strokeIds: list('Loop around these strokes: from the first one\'s start to the last one\'s end.', string('A stroke id from list_strokes or add_strokes.'), { minItems: 1, maxItems: 256 }),
      whole: boolean('Take the brace off: the loop is the whole piece again.'),
    }),
    run: async (args: { fromSec?: number; toSec?: number; strokeIds?: string[]; whole?: boolean }, host) => {
      const times = args.fromSec !== undefined || args.toSec !== undefined
      const ways = [times, args.strokeIds !== undefined, args.whole === true].filter(Boolean).length
      if (ways > 1) fail('Give fromSec and toSec, or strokeIds, or whole: one way to say where the loop is.')
      if (times) {
        if (args.fromSec === undefined || args.toSec === undefined) fail('A brace has two ends: give both fromSec and toSec.')
        withinLoop('fromSec', args.fromSec)
        withinLoop('toSec', args.toSec)
        if (!(args.toSec > args.fromSec)) fail(`toSec ${args.toSec} is not after fromSec ${args.fromSec}.`)
        if (args.fromSec >= LOOP_LENGTH_SEC - 1e-6) fail(`fromSec ${args.fromSec} is the end of the piece: there is nothing after it to loop.`)
        host.arrangement.loopAround(args.fromSec, args.toSec)
      } else if (args.strokeIds) {
        const strokes = args.strokeIds.map(
          (id) => host.arrangement.strokes.find((stroke) => stroke.id === id) ?? fail(`There is no stroke "${id}". Call list_strokes for the ids there are.`),
        )
        host.arrangement.loopAround(Math.min(...strokes.map((stroke) => stroke.startSec)), Math.max(...strokes.map(clipEndSec)))
      } else if (args.whole) {
        host.arrangement.loopWhole()
      }
      await host.settle()
      const { brace, strokes } = host.arrangement
      const on = host.arrangement.snapshot.loopEnabled
      const outside = brace ? strokes.filter((stroke) => clipEndSec(stroke) <= brace.startSec + 1e-6 || stroke.startSec >= brace.endSec - 1e-6) : []
      return {
        ...transportOf(host),
        ...(brace
          ? {
              strokesOutside: outside.length,
              hint: on
                ? `The loop comes round on ${round(brace.startSec, 2)} to ${round(brace.endSec, 2)} s. ${outside.length === 0 ? 'Every stroke has a part in it.' : `${outside.length} ${outside.length === 1 ? 'stroke lies' : 'strokes lie'} outside it and ${outside.length === 1 ? 'is' : 'are'} not heard meanwhile.`} whole: true loops the whole piece again.`
                : 'The loop is off, so the whole piece plays through once: set_loop on brings the brace into play.',
            }
          : { hint: on ? 'The loop is the whole piece.' : 'There is no brace: with the loop on (set_loop) it is the whole piece that comes round.' }),
      }
    },
  },
  {
    name: 'set_length',
    title: 'Set the length',
    description: `How long the piece is, in bars: ${MIN_BARS} to ${MAX_BARS} bars of four beats, ${barsLabel(DEFAULT_BARS)} until it is changed. With another time signature (set_time) the bars are that signature's, and the most there can be is as many as come to ${MAX_BARS * 4} quarter notes (mostBars in set_time's result). The loop, the ruler and every time on the timeline run to that end (loopLengthSec in the result): the brace along the top of the ruler, its end dragged, and the Length field in the row over the field, where a person types the length in seconds (in bars, in a piece read by BPM) and the piece takes the nearest whole bars. bars sets it. A longer piece gets empty bars at the end; a shorter one loses the strokes and markers that start past the new end, and a stroke that runs over it is cut there. duplicate: true doubles the piece instead and paints every stroke again in its second half, as Double and Mod+D with no stroke selected do. Either is one undo step, and the lanes of a realign are planned again over the new length. Call it with neither to read the length.`,
    area: 'transport',
    input: object({
      // Bars of one beat can be four times as many as bars of four: the piece holds the same beats either way.
      bars: integer('How many bars the piece is, in bars of its time signature.', { minimum: MIN_BARS, maximum: MAX_BARS * 4 }),
      duplicate: boolean('Double the piece, with its strokes painted again in the second half.'),
    }),
    run: async (args: { bars?: number; duplicate?: boolean }, host) => {
      if (args.bars !== undefined && args.duplicate) {
        fail('Give bars or duplicate, not both: duplicate doubles the piece as long as it is.')
      }
      if (args.duplicate && !host.arrangement.duplicateBars()) {
        fail(`The piece is ${barsLabel(host.arrangement.bars)}: doubled it would be past the ${maxBars(barBeatsOf(host.arrangement.time.signature))} a piece can be.`)
      }
      const most = maxBars(barBeatsOf(host.arrangement.time.signature))
      if (args.bars !== undefined && args.bars > most) {
        fail(`A piece in ${signatureLabel(host.arrangement.time.signature)} can be ${most} bars at most: bars was ${args.bars}.`)
      }
      if (args.bars !== undefined) host.arrangement.setBars(args.bars)
      await host.settle()
      return { ...transportOf(host), strokes: host.arrangement.strokes.length }
    },
  },
  {
    name: 'insert_bars',
    title: 'Insert bars',
    description: `Inserts empty bars into the piece in one undo step: extends the piece, shifts every stroke and marker at or after the insertion point forward, optionally stretches strokes that cross the insertion point (crossing: "extend"), and optionally places a named marker at the start of the new bars (markerName). Give at most one of atSec, atBar (1-based), or afterMarker (end of that marker's section); omitted, bars are appended at the end of the piece.`,
    area: 'transport',
    input: object(
      {
        bars: integer('How many empty bars to insert.', { minimum: 1, maximum: MAX_BARS * 4 }),
        atSec: number('Insert at this time in seconds.', { minimum: 0, maximum: MAX_LOOP_LENGTH_SEC }),
        atBar: integer('Insert at the start of this 1-based bar number.', { minimum: 1, maximum: MAX_BARS * 4 + 1 }),
        afterMarker: integer('Insert right at the end of this marker\'s section (1-based marker number).', { minimum: 1, maximum: MARKER_MAX }),
        crossing: choice('What to do with strokes that start before and continue past the insertion point. Default "keep".', ['keep', 'extend']),
        markerName: string('Optional name for a new marker placed at the start of the inserted bars.', { maxLength: MARKER_NAME_MAX }),
      },
      ['bars'],
    ),
    run: async (
      args: {
        bars: number
        atSec?: number
        atBar?: number
        afterMarker?: number
        crossing?: 'keep' | 'extend'
        markerName?: string
      },
      host,
    ) => {
      const places = [
        args.atSec !== undefined,
        args.atBar !== undefined,
        args.afterMarker !== undefined,
      ].filter(Boolean).length
      if (places > 1) fail('Give at most one of atSec, atBar, or afterMarker.')

      const currentBars = host.arrangement.bars
      const barBeats = barBeatsOf(host.arrangement.time.signature)
      const most = maxBars(barBeats)
      if (!Number.isInteger(args.bars) || args.bars < 1) {
        fail(`bars must be a whole number of at least 1: got ${args.bars}.`)
      }
      if (currentBars + args.bars > most) {
        fail(`Cannot insert ${args.bars} bars: ${currentBars} + ${args.bars} would be past the ${most} bars a piece in ${signatureLabel(host.arrangement.time.signature)} can be.`)
      }

      const barSec = host.arrangement.bpm > 0 ? (60 / host.arrangement.bpm) * barBeats : 0
      let atSec = LOOP_LENGTH_SEC
      if (args.afterMarker !== undefined) {
        const markers = host.arrangement.snapshot.markers
        const found = markerByNumber(markers, args.afterMarker)
        if (!found) {
          fail(`There is no marker ${args.afterMarker}: there ${markers.length === 1 ? 'is 1 marker' : `are ${markers.length} markers`}.`)
        }
        const next = markers[args.afterMarker]
        atSec = next ? next.sec : LOOP_LENGTH_SEC
      } else if (args.atBar !== undefined) {
        if (args.atBar > currentBars + 1) {
          fail(`atBar ${args.atBar} is past the end of the piece (${currentBars} bars).`)
        }
        atSec = (args.atBar - 1) * barSec
      } else if (args.atSec !== undefined) {
        if (args.atSec > LOOP_LENGTH_SEC + 1e-6) {
          fail(`atSec ${args.atSec} is past the end of the piece (${round(LOOP_LENGTH_SEC, 2)} s).`)
        }
        atSec = args.atSec
      }

      const res = host.arrangement.insertBars({
        atSec,
        bars: args.bars,
        crossing: args.crossing ?? 'keep',
        ...(args.markerName !== undefined ? { markerName: args.markerName } : {}),
      })
      if (!res) {
        fail(`Could not insert ${args.bars} bars at ${round(atSec, 2)} s.`)
      }
      await host.settle()
      return {
        ...transportOf(host),
        insertedBars: res.insertedBars,
        atSec: round(res.atSec, 3),
        deltaSec: round(res.deltaSec, 3),
        shiftedStrokes: res.shiftedStrokes,
        extendedStrokes: res.extendedStrokes,
        shiftedMarkers: res.shiftedMarkers,
        ...(res.addedMarker ? { addedMarker: { positionSec: round(res.addedMarker.sec, 3), name: res.addedMarker.name } } : {}),
        strokes: host.arrangement.strokes.length,
      }
    },
  },
  {
    name: 'answer_loop_offer',
    title: 'Extend the loop for a long sound, or keep it',
    description: `Answers the window that asks whether to make the loop as long as a sound. A sound dropped on the field whole (dragged out of the browser, a sound of the hand carried onto the field, a click of the brush, Return on its row, or add_strokes with no durationSec) lands cut at the end of the loop where it runs over it. When the sound is longer than the whole loop, a window in the middle of the page asks the person: Extend the loop, or Keep the loop. The page is dimmed and takes no other press or key until it is answered. get_state has the offer while it is up (loopOffer: the stroke, its sound and how long that is, the bars and seconds the piece has, and the ones it would have), and add_strokes returns it for a stroke of its own. extend true is Extend the loop: the piece becomes the first whole bar that holds the sound from where the stroke starts, and the stroke as long as the sound, in one undo step. Nothing else moves, and the piece still comes round as a loop. A piece can be ${MAX_BARS} bars of four at most: a sound longer than that gets the longest piece there is and is still cut at its end (stillCutAtEnd). extend false is Keep the loop: the piece and the stroke stay as they are and the window goes. The answer is the person's: give it once they have said which. The offer is about the last sound dropped, and goes by itself when its stroke is moved, trimmed or erased or the piece is made longer; with none up this is refused in a sentence, and set_length and update_strokes make a piece and a stroke longer at any time.`,
    area: 'transport',
    input: object({ extend: boolean('true extends the loop to hold the whole sound; false keeps the loop as it is.') }, ['extend']),
    run: async (args: { extend: boolean }, host) => {
      const answered = answerLoopOffer(host.loopOffers, host.arrangement, args.extend)
      if (!answered) {
        fail(
          'No offer to extend the loop is up: it is made when a sound longer than the loop is dropped on the field whole, and goes when its stroke is moved, trimmed or erased or the piece is made longer. set_length makes the piece longer, and update_strokes a stroke.',
        )
      }
      await host.settle()
      const stroke = host.arrangement.strokes.find((each) => each.id === answered.offer.strokeId)
      return {
        ...transportOf(host),
        answered: args.extend ? 'extended' : 'kept',
        offer: describeLoopOffer(answered.offer),
        ...(stroke ? { stroke: { strokeId: stroke.id, startSec: round(stroke.startSec), durationSec: round(stroke.durationSec) } } : {}),
        strokes: host.arrangement.strokes.length,
      }
    },
  },
  {
    name: 'set_time',
    title: 'Time based or BPM based; signature; grid',
    description: `How the piece is read, which is the Time section of the settings. by "time" (how every piece starts): the page says seconds, the ruler is a clock, Length is typed in seconds and the field is open; what is placed still lands on the beats of the tempo underneath. by "bpm": the page says bars and beats, the tempo, the time signature and the grid stand in the status bar at the foot (in the top bar's menu on a screen too small for one), the ruler counts bars, Length is Bars, and the field has a grid that is drawn and that a stroke laid, dropped, moved or trimmed lands on. Switching changes nothing that sounds and is one undo step, saved with the piece. signature is the time signature, as "3/4" or "6/8" (${COMMON_SIGNATURES.map(signatureLabel).join(', ')} are listed on the page; any of 1 to 32 beats of a half, quarter, eighth or sixteenth note whose bar is 1 to 16 quarter notes is taken): a beat stays a quarter note, as the tempo counts it, so only where the bar lines fall changes and every stroke stays on its beat. The piece keeps its count of bars where that cuts nothing off, and takes as many as hold what is painted where it would; one undo step. A signature given while the piece is read by time switches it to bpm, unless by says "time". grid, triplets and snap are the field's grid, the Grid cell beside them: how far apart its lines are (${GRID_STEPS.join(', ')}), whether they are triplets (three in the room of two; a grid of whole bars is left as it is), and whether what is placed lands on them (off, the lines stay and placement is free). The grid is this browser's own, like the zoom: not saved with the piece and no undo step, and there only while the piece is read by bpm. click is the click beside it: a tick on every count of the bar while the piece plays, the first of each bar higher, for playing or recording in time. It is only heard (not in an export, not in what keep_played or the tape reel hold, not in the master sent to Link), it is this browser's own too, and it sounds only while the piece is read by bpm. The chords still count their bars in fours whatever the signature, and set_tempo sets the tempo either way. Call it with nothing to read all of it.`,
    area: 'transport',
    input: object({
      by: choice('How the piece is read: in seconds, or in bars and beats on a grid.', TIME_BASES),
      signature: string('The time signature, as "3/4" or "6/8".'),
      grid: choice('How far apart the lines of the grid are.', GRID_STEPS),
      triplets: boolean('The grid is triplets: three lines in the room of two.'),
      snap: boolean('What is placed lands on the grid.'),
      click: boolean('The click: a tick on every count of the bar while the piece plays.'),
    }),
    run: async (args: { by?: TimeBase; signature?: string; grid?: GridStep; triplets?: boolean; snap?: boolean; click?: boolean }, host) => {
      const signature = args.signature === undefined ? undefined : signatureFrom(args.signature)
      if (signature === null) {
        fail(`"${args.signature}" is no time signature the piece can take: 1 to 32 beats of a half, quarter, eighth or sixteenth note, with a bar of 1 to 16 quarter notes, written as "3/4".`)
      }
      const setsGrid = args.grid !== undefined || args.triplets !== undefined || args.snap !== undefined
      // Switching the click off is never refused: only what needs the piece read in bars is.
      const asksGrid = setsGrid || args.click === true
      // How the piece will be read once this is done: a signature asked for is a piece read in bars.
      const by = args.by ?? (signature ? 'bpm' : host.arrangement.time.by)
      if (asksGrid && by !== 'bpm') {
        fail('The field has a grid and a click only while the piece is read by bpm: give by "bpm" with it.')
      }
      if (signature) host.arrangement.setSignature(signature, by)
      else if (args.by !== undefined) host.arrangement.setTimeBase(args.by)
      if (setsGrid) {
        const now = host.state().grid
        const next: FieldGrid = { step: args.grid ?? now.step, triplet: args.triplets ?? now.triplet, snap: args.snap ?? now.snap }
        host.setGrid(next)
      }
      if (args.click !== undefined) host.setClick(args.click)
      await host.settle()
      return { ...pieceTimeOf(host), loopLengthSec: round(LOOP_LENGTH_SEC, 4), strokes: host.arrangement.strokes.length }
    },
  },
  {
    name: 'set_realign',
    title: 'Choose when the piece comes round',
    description: `How long before the piece comes round to the same place: Repeats in the row over the field. "off" (the default, Every pass there): every sound repeats with the field's loop, so every pass is the same. With a time, each painted sound's lane loops at a length of its own, between the field's and ${LANE_STRETCH_MAX} times it (${DEFAULT_LOOP_SEC} to ${DEFAULT_LOOP_SEC * LANE_STRETCH_MAX} seconds at ${DEFAULT_BPM} bpm; up to ${LANE_STRETCH_WIDE} times it where the time holds few passes of the field, a slow or a long piece in ten minutes), like tape loops of unequal length: the sounds start together, slide apart, and are all back at their start together only after that time, to the nearest whole pass of the field (at ${DEFAULT_BPM} bpm ${HORIZONS}). A tempo change stretches every lane with the field, so the sounds stay as far apart in beats as they had slid. "never" picks lengths that do not all meet again in any time worth waiting for. You do not set the lengths; they follow from this one choice and the order the sounds were first used. Nothing painted changes: a lane is never shorter than the field, so every stroke still plays whole once per pass of its lane, with silence after the field's end until the lane comes round. The first sound used keeps the field's length, so the main playhead is its playhead, and recorded takes stay on the field's loop too. The lanes start together at stop, and pause and seek keep them as far apart as they had slid. A stroke left to chance (its chance) is drawn on the passes of its own lane, so each lane also says the pass it is on. An export of several passes lays each lane end to end at its own length, as it plays. Needs the loop on, around the whole piece: while the loop is around a part of it (set_loop_brace) every sound comes round with that part, the choice is kept and waits (inForce false). Undoable. Returns each lane's length, where it is and its pass, and when they next all meet (get_state has the same under realign).`,
    area: 'transport',
    input: object({ every: choice('When the piece comes round.', REALIGN_CHOICES) }, ['every']),
    run: async (args: { every: Realign }, host) => {
      if (args.every !== 'off' && !host.arrangement.snapshot.loopEnabled) {
        fail('The loop is off, so the timeline plays through once and there is nothing to come round to. Turn it on with set_loop first.')
      }
      if (args.every !== 'off' && host.arrangement.brace) {
        fail('The loop is around a part of the piece, and every sound comes round with that part. Loop the whole piece with set_loop_brace { whole: true } first.')
      }
      host.arrangement.setRealign(args.every)
      await host.settle()
      return realignOf(host)
    },
  },
  {
    name: 'set_pass',
    title: 'Go to a pass',
    description: `The passes of the loop are counted from Stop: the first time round is pass 1, and the count goes up by one each time the loop comes round. A pause, a seek and a loop switch stay in the pass; Stop goes back to pass 1. This goes to any pass, where the playhead is: what the − and + beside the pass count do, and a click on the count (pass 1). It matters once something is left to chance: a stroke with a chance sounds on some passes and not others, and drifting chords move on round by round, both drawn from the piece's seed, so pass 14 is the same every time it is played or exported. The answer names the strokes that sit the pass out. Playing, the pass is heard at once.`,
    area: 'transport',
    input: object({ pass: integer('The pass to go to; 1 is the first.', { minimum: 1, maximum: PASS_MAX }) }, ['pass']),
    run: async (args: { pass: number }, host) => {
      host.setPass(args.pass - 1)
      await host.settle()
      return { ...transportOf(host), ...chanceOf(host) }
    },
  },
  {
    name: 'set_seed',
    title: 'Set the seed',
    description: `The seed is the one number everything left to chance in the piece is drawn from: which passes a stroke with a chance sounds on, and how the chords drift. It is saved with the piece, ${SEED_MIN} to ${SEED_MAX}; a new piece is given one of its own (set_start). One seed always plays the same passes, live and in an export; another seed is another take of the same piece. Give seed to set it (the Seed field), or another: true to have one picked (New seed). One undo step. Call it with neither to read the seed and what this pass does with it.`,
    area: 'transport',
    input: object({
      seed: integer('The seed to set.', { minimum: SEED_MIN, maximum: SEED_MAX }),
      another: boolean('Pick another seed than the one it has.'),
    }),
    run: async (args: { seed?: number; another?: boolean }, host) => {
      if (args.seed !== undefined && args.another) fail('Give seed or another, not both.')
      const before = host.arrangement.snapshot.seed
      if (args.seed !== undefined) host.arrangement.setSeed(args.seed)
      else if (args.another) host.arrangement.setSeed(anotherSeed(before))
      await host.settle()
      return { ...chanceOf(host), ...(host.arrangement.snapshot.seed !== before ? { was: before } : {}) }
    },
  },
  {
    name: 'set_tempo',
    title: 'Set the tempo',
    description: `The field's tempo, ${MIN_BPM} to ${MAX_BPM} beats a minute (120 until it is changed). The field keeps its bars of four beats at any tempo (sixteen, unless set_length changed it), so the loop gets longer or shorter in seconds (loopLengthSec) and so does the beat that strokes and the chords snap to. Every stroke stays on its bar and beat: its start moves to where that beat now is, and its sound plays at the speed and pitch it always had, so a stroke near the end can ring past it. A sound that keeps time is the exception (keepsTime in list_sounds: a drum loop, a glitch loop, a pulse, a bass line, a chord riff, and a fill or a rise that is whole bars long and ends): it is rendered again at the new tempo, hit for hit on the beats it was written on with no audio stretched, and a stroke of it stays as many beats long, so one that ended on a bar line still ends there; this waits until those renders are in. While it plays, the playhead stays on its beat and what sounds goes on sounding. Saved with the arrangement, and an undo step: undo puts the tempo, the loop and every stroke back where they were. In an Ableton Link session (set_link) the tempo is the session's: setting it here, or taking that back, changes it for every program in the session, and a tempo another program sets is no undo step here.`,
    area: 'transport',
    input: object({ bpm: number('Beats a minute.', { minimum: MIN_BPM, maximum: MAX_BPM }) }, ['bpm']),
    run: async (args: { bpm: number }, host) => {
      host.setTempo(args.bpm)
      await host.settle()
      // The sounds that keep time are rendered again at it: what is exported or heard next is the piece at this tempo.
      await host.tempoFollowed()
      await host.settle()
      return { ...transportOf(host), strokes: host.arrangement.strokes.length }
    },
  },
  {
    name: 'set_link',
    title: 'Ableton Link',
    description:
      'Ableton Link keeps the field in time with other Link apps on the same network: one tempo for all, and the same place in the bar. It runs in the desktop app only (status "absent" in a browser tab, which cannot reach the network Link uses, and "unavailable" when the desktop app\'s plug-in host is missing or was built without Link); there this tool only reports. enabled joins or leaves the session: joining one that is already there gives the field its tempo, and from then on a tempo change on either side moves both. Play then waits for the bar, a bar at most. startStopSync shares play and stop with peers that have it on too. audio sends the master to the session as a Link Audio channel named "Main", which another Link program can pick as an input to monitor or record. The other way, the channels peers send are input devices while Link is on (get_live_input, set_input_source). Called with nothing, it says how Link stands: peers, the session\'s tempo, and whether the field is following it. programs names the peers that can be named, the ones that send a channel: Link itself counts its peers and names none. It is what the menu under the arrow beside the Link cell lists.',
    area: 'transport',
    input: object({
      enabled: boolean('Join the session (true) or leave it.'),
      startStopSync: boolean('Share play and stop with peers that share theirs.'),
      audio: boolean('Send the master over Link Audio.'),
    }),
    run: async (args: { enabled?: boolean; startStopSync?: boolean; audio?: boolean }, host) => {
      const asked = args.enabled !== undefined || args.startStopSync !== undefined || args.audio !== undefined
      const { status } = host.state().link
      if (asked && status === 'absent') {
        fail('Ableton Link runs in the desktop app: a browser tab cannot reach the network Link uses.')
      }
      if (asked && status === 'unavailable') {
        fail('The desktop app\'s plug-in host is not running, or was built without Link (npm run desktop:host builds it).')
      }
      if (asked) await host.setLink(args)
      await host.settle()
      return linkOf(host)
    },
  },
  {
    name: 'undo',
    title: 'Undo',
    description:
      'Takes back the last edit to the arrangement: strokes, their fades, levels and chance, the seed, the length, the loop switch, markers, the key and the chords, depth, age and the vibe, when the piece comes round (realign), every mixer strip (a painted sound\'s, the keys\', the mic\'s, all painted sound together and the master), the master reverb, the instrument with its settings, and effects on any channel, the live input\'s among them. A fader or knob turned is one step for the whole turn. A tempo set with set_tempo or in Find is a step too: taking it back puts every stroke where its beat was at the tempo before, and waits for the sounds that keep time to be rendered at it again (bpm in what comes back says a step did that). Yours and the person\'s edits are on the same history. Not undoable: a tempo that came from an Ableton Link session, the scale lock, latch and computer-keys switches, key and MIDI mappings, which input device is picked, the view, and what was made or deleted in the library, the takes or the saved sessions.',
    area: 'transport',
    input: object({ steps: integer('How many edits to take back (default 1).', { minimum: 1, maximum: 50 }) }),
    run: async (args: { steps?: number }, host) => {
      const tempo = host.arrangement.bpm
      let undone = 0
      for (let step = 0; step < (args.steps ?? 1); step += 1) {
        if (!host.arrangement.undo()) break
        undone += 1
      }
      if (undone === 0) fail('There is nothing to undo.')
      await host.settle()
      const retimed = host.arrangement.bpm === tempo ? {} : await retimedOf(host)
      return { undone, ...historyOf(host), ...retimed }
    },
  },
  {
    name: 'redo',
    title: 'Redo',
    description: 'Brings back the edit undo last took away. A tempo brought back is the piece\'s again, as with set_tempo (bpm in what comes back).',
    area: 'transport',
    input: object({ steps: integer('How many edits to bring back (default 1).', { minimum: 1, maximum: 50 }) }),
    run: async (args: { steps?: number }, host) => {
      const tempo = host.arrangement.bpm
      let redone = 0
      for (let step = 0; step < (args.steps ?? 1); step += 1) {
        if (!host.arrangement.redo()) break
        redone += 1
      }
      if (redone === 0) fail('There is nothing to redo.')
      await host.settle()
      const retimed = host.arrangement.bpm === tempo ? {} : await retimedOf(host)
      return { redone, ...historyOf(host), ...retimed }
    },
  },
]
