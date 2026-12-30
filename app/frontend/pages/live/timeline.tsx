import {
  memo,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type DragEvent,
  type MouseEvent as ReactMouseEvent,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from 'react'
import { flushSync } from 'react-dom'

import type { SoundAnalysis, WaveformPeaks } from '@kieranklaassen/live-mix'
import {
  PaintField,
  Stroke,
  automationPositions,
  infoProps,
  infoText,
  type InfoEntry,
} from '@kieranklaassen/live-mix/react'

import {
  BEATS_PER_BAR,
  BEAT_SEC,
  DEFAULT_SIGNATURE,
  FIELD_BARS,
  FIELD_GRID,
  MIN_BARS,
  barBeatsOf,
  barsLabel,
  gridLabel,
  maxBars,
  signatureLabel,
  type FieldGrid,
  type TimeBase,
  type TimeSignature,
} from '@/audio/tempo'
import type { ColorwaveSignature } from '@/audio/colorwave'
import type { LoopBrace } from '@/audio/loop-brace'

import DepthRuler from './depth-ruler'
import { StrokeCopyBadge } from './stroke-copy-badge'
import {
  fingerTapOver,
  joinFingerTap,
  liftFingerTap,
  startFingerTap,
  strayFingerTap,
  type FingerTap,
  type FingerTapAction,
} from './finger-taps'
import type { LanePlayhead } from './lane-playheads'
import { MarkerCorner, MarkerLane, type TimelineMarkers } from './marker-lane'
import { movedAcross } from './moved-across'
import { carriesVisual, readVisualDragData } from './visual-drag'
import VisualLane, { VISUAL_ROW_PX, visualLaneRows } from './visual-lane'
import type { TimelineVisuals } from './visuals-control'
import {
  dragCopies,
  dragCopyLabel,
  dragMovesFree,
  dragSketches,
  formatShortcutKeys,
  isMacPlatform,
  shortcutLabel,
} from './keymap'
import {
  PAINT_TOOLS,
  automationAt,
  automationNodeAt,
  dragAutomationPoint,
  paintRow,
  paintedSpan,
  sketchKeyHint,
  strokeCursor,
  strokesUnderErase,
  toolHint,
  type PaintTool,
  type StrokeHover,
} from './paint-tools'
import { KEEP_GHOST_TITLE, KeepGhost, keepGhostInfo } from './keep-ghost'
import RecordMarks, { type FieldMarks } from './record-marks'
import {
  createPressureTrace,
  followScratch,
  isEraserEnd,
  penWatch,
  pointerKind,
  pointerTool,
  pressureLevels,
  scratchedSpan,
  startScratch,
  tracePressure,
  usePenSeen,
  watchPens,
  type PointerKind,
  type PressureTrace,
  type Scratch,
} from './pen-input'
import { usePlayheadSelector, type PlayheadStore } from './playhead-store'
import ProposedStroke from './proposed-stroke'
import { proposalAt, proposalHint, proposalOnField, proposalsUnderErase, type Proposal } from './proposals'
import { carriesEffect } from './effect-drag'
import { readSampleDragData, type DraggedSample, type SampleDragPayload } from './sample-drag'
import { DraggedStroke, FloatingStroke, useSampleDragGhost } from './sample-drag-ghost'
import { SketchQuestion, SketchStroke, type SketchBlank } from './sketch-stroke'
import {
  SKETCH_CLICK_BEATS,
  createSketchTrace,
  drawnSketch,
  sketchOnField,
  traceSketch,
  type DrawnSketch,
  type Sketch,
  type SketchTrace,
} from './sketches'
import StrokeHandles, { AutomationGuide, HANDLE_INFO, LEVEL_POINT_INFO } from './stroke-handles'
import {
  carryRoom,
  heldInRoom,
  partBoxes,
  partLength,
  rangeCovers,
  rangeOf,
  strokesInBox,
  wholeRange,
  type PartBox,
  type StrokeRange,
} from './stroke-range'
import type { StrokeMenuPlace } from './stroke-split'
import { LOOP_WHOLE_HOW } from './loop-selection'
import TimelineClip, { strokeSize } from './timeline-clip'
import {
  addAutomationPoint,
  crossfadedEdges,
  isClipTrimmable,
  mostLengthSec,
  moveAutomationPoint,
  removeAutomationPoint,
  setClipGain,
  setFadeIn,
  setFadeOut,
  type ClipFades,
} from './timeline-clips'
import {
  DEFAULT_STROKE_ROWS,
  LOOP_LENGTH_SEC,
  ROOM_ROWS,
  dragSnapSec,
  createSampleRegion,
  gridSec,
  rowPxFor,
  snapDropSec,
  snapSec,
  type AutomationPoint,
  type SampleRegion,
} from './timeline-model'
import { strokeAudioId } from './stroke-chords'
import type { StrokePass } from './stroke-pass-marks'
import {
  ZOOM_MIN,
  barRulerLabel,
  barRulerScale,
  beatMarks,
  beatMarksAround,
  centredScroll,
  followScroll,
  gridLineBeats,
  gridMarks,
  heldInPane,
  onBarLine,
  pinchZoom,
  rulerLabelPx,
  rulerMarks,
  rulerMarksAround,
  rulerScale,
  scrollForAnchor,
  wheelZoom,
  zoomAnchor,
  zoomMax,
  type BarRulerScale,
  type RulerScale,
  type ZoomAnchor,
} from './timeline-view'
import { fingerHand, useClipDrag, type ClipDragTarget, type ClipHand } from './use-clip-drag'
import { barSecAt, barWords, clockText, pieceSec, pieceWords, secondsShort, secondsWords } from './time-text'
import { LENGTH_SHIFT_STEP, useLengthDrag } from './use-length-drag'
import type { KeepChannel, KeepGhostStroke } from './use-keep'
import type { RecordingStroke } from './use-live-recording'
import {
  createValueStore,
  useValue,
  useValueSelector,
  useValueSelectorAtOnce,
  type ReadableValue,
  type ValueStore,
} from './value-store'

export type { TransportState } from './transport'

/** How tall the ruler's shorter marks are, between its labels, in px. */
const RULER_TICK_PX = 5
/** How wide the loop is taken to be before its pane is measured, to pick the ruler's marks by. */
const UNMEASURED_LOOP_PX = 1000
/** A wheel that reports lines, not pixels, moves about this much a line. */
const WHEEL_LINE_PX = 16
/** What a take says on itself while it is still being played. */
const RECORDING_TAGS = ['rec'] as const
/** A press that moves less than this is a click, not a drag. */
const CLICK_SLOP_PX = 3
/**
 * And a press that selects a part, or carries one, is a click until it has moved this far: twice as far, since a
 * click that slips would otherwise change what is selected, or move it a step.
 */
const PART_SLOP_PX = 6
/** Two presses of the brush on a stroke are a double-click when the second lands this soon after the first, and this near it. */
const DOUBLE_CLICK_MS = 500
const DOUBLE_CLICK_SLOP_PX = 5

/** A click of the brush on a stroke: what a second one, straight after, would make a double-click of. */
interface BrushClick {
  /** The stroke the click landed on. */
  overId: string
  /** The stroke the click laid over it; null without a brush, which lays nothing. */
  laidId: string | null
  at: number
  x: number
  y: number
}
/** A finger wanders further than a mouse before it means to: a tap may move this far, */
const TAP_SLOP_PX = 10
/** and is over within this long. A hand resting on the field is no tap. */
const TAP_MS = 600
/**
 * A finger that rests this long on a stroke it has taken hold of, by its body or by a handle, asks for the stroke's
 * menu, as a long press is the right-click of a touch screen. It may stray as far as a tap does meanwhile, and the
 * stroke stays as it is; further, it is a drag of what it took hold of.
 */
export const STROKE_HOLD_MS = 500
/** Two fingers take the view once either has moved this far: a hand laid on the field is no pinch. */
const PINCH_SLOP_PX = 8
/** Two fingers that land within this long of each other are a pinch: what the first had begun is taken back. */
const PINCH_LAND_MS = 250
/** How far apart the pen's pressure is kept along a stroke as it is painted, in px. */
const PRESSURE_STEP_PX = 6
/** How often at most a stroke being painted is given the level its pressure has drawn so far. */
const PRESSURE_REDRAW_MS = 90
/** How far apart a sketch's line is kept as it is drawn, in px. */
const SKETCH_STEP_PX = 4

/** What the field knows about a sample once it has been decoded. */
export interface SampleInfo {
  peaks: WaveformPeaks | null
  analysis: SoundAnalysis | null
  durationSec: number
  colorwave?: ColorwaveSignature | null
}

/**
 * The wave a stroke shows: its variant's once that is read, its sound's
 * until then. A ghost has its variant from when it is proposed, and shows the
 * wave of the stroke that will be kept from it. A stroke that takes chords
 * in turn shows the wave of the one that sounds (`sounding`, the audio of
 * the pass its lane is on: stroke-pass-marks.ts) once that is read, and until
 * then, or told of no pass, the wave of the one it starts on.
 */
export function strokePeaks(
  sampleInfo: ReadonlyMap<number, SampleInfo>,
  stroke: Pick<SampleRegion, 'sampleId' | 'variant' | 'chords'>,
  sounding?: number,
): WaveformPeaks | null {
  const of = (sampleId: number): WaveformPeaks | null => sampleInfo.get(sampleId)?.peaks ?? null
  return (sounding === undefined ? null : of(sounding)) ?? of(strokeAudioId(stroke)) ?? of(stroke.sampleId)
}

/** The FindSounds 6-band colour signature a stroke shows, using the same fallback order as `strokePeaks`. */
export function strokeColorwave(
  sampleInfo: ReadonlyMap<number, SampleInfo>,
  stroke: Pick<SampleRegion, 'sampleId' | 'variant' | 'chords'>,
  sounding?: number,
): ColorwaveSignature | null {
  const of = (sampleId: number): ColorwaveSignature | null => sampleInfo.get(sampleId)?.colorwave ?? null
  return (sounding === undefined ? null : of(sounding)) ?? of(strokeAudioId(stroke)) ?? of(stroke.sampleId)
}

/** The sample the paint tool lays down. */
export interface Brush {
  sampleId: number
  name: string
  url: string
  rows: number
}

/** What a pen adds to a stroke it paints: how hard it pressed along the way, and whether it is rubbing instead. */
interface PenStroke {
  trace: PressureTrace
  scratch: Scratch
  /** When the stroke was last given the level drawn so far. */
  drawnAt: number
}

/** What a finger's press does once it is known to be alone: see the `wait` of `Gesture`. */
type Waiting =
  | { kind: 'paint'; region: SampleRegion; anchorSec: number; overId: string | null }
  | { kind: 'keep'; proposalId: string }
  | { kind: 'automate'; clipId: string; x: number; y: number; bounds: DOMRect; element: HTMLElement }

type Gesture =
  /**
   * A finger whose press would change the piece. It may be the first of two
   * that pinch, or that tap to undo, so it changes nothing until it has moved,
   * lifted, or been alone for as long as two take to land together: taken
   * back, it leaves no step on the history and takes nothing from redo.
   */
  | { kind: 'wait'; pointerId: number; originX: number; originY: number; at: number; what: Waiting }
  | {
      kind: 'paint'
      pointerId: number
      id: string
      anchorSec: number
      originX: number
      originY: number
      /** When the press landed, on `performance.now`'s clock. */
      at: number
      /** The stroke the press landed on, when it landed on one. */
      overId: string | null
      moved: boolean
      /** Painted with a pen; null for a mouse or a finger. */
      pen: PenStroke | null
    }
  /** The pen went back and forth: it rubs out what it covers, and paints nothing. */
  | { kind: 'scratch'; pointerId: number; scratch: Scratch }
  /** A finger on the open field: heard when it lifts, if it was a tap. Dragged while zoomed in, it moves the view. */
  | {
      kind: 'tap'
      pointerId: number
      originX: number
      originY: number
      at: number
      sec: number
      proposalId: string | null
      /** The piece of what was played that the press landed on, which a press keeps. */
      playedKey: string | null
    }
  /** A finger dragging the open field while zoomed in: the loop moves along under it. */
  | { kind: 'pan'; pointerId: number; lastX: number }
  /** The brush over a proposed stroke: every ghost the pointer passes is kept. */
  | { kind: 'keep'; pointerId: number }
  /** A sketch being drawn: where a sound is to be, and how loud along the way. */
  | {
      kind: 'sketch'
      pointerId: number
      anchorSec: number
      /** Where the press landed, down the field. */
      anchorY: number
      originX: number
      originY: number
      trace: SketchTrace
      moved: boolean
    }
  | {
      kind: 'erase'
      pointerId: number
      fromSec: number
      row: number
      pressedId: string | null
      /** The ghost the press landed on, which lies over any stroke there. */
      proposalId: string | null
      originX: number
    }
  | {
      kind: 'automate'
      pointerId: number
      clipId: string
      /** The stroke as it stood before the press, which may have added the point. */
      before: SampleRegion
      index: number
      bounds: DOMRect
      /** The stroke as it is drawn, for where it is now: the loop can move along or zoom under a point that is held. */
      element: HTMLElement
      /** The point as it stood when the press took hold of it, and what the pointer stood for then. */
      origin: AutomationPoint
      grab: AutomationPoint
      originX: number
      originY: number
      moved: boolean
    }
  /**
   * The select tool dragging out a part of strokes (`stroke-range.ts`): a box from the open field, which takes
   * the part of every stroke it crosses, or with Shift along one stroke. Nothing is selected until it is let go.
   */
  | {
      kind: 'range'
      pointerId: number
      anchorSec: number
      anchorRow: number
      originX: number
      originY: number
      /** The stroke it runs along; null for a box. */
      clipId: string | null
      /** A part was selected when it was pressed, with Shift: let go where it landed, the part's nearer end goes there. */
      reaches: boolean
      /** Pressed with Shift on a stroke, with no part selected: let go where it landed, the stroke joins the selection or leaves it. */
      toggles: boolean
      moved: boolean
    }
  /**
   * The select tool holding the selected part by a stroke of it, or one of several selected strokes: a drag
   * carries all of it, drawn as a ghost where it would land, and the field changes when it is let go.
   */
  | {
      kind: 'carry'
      pointerId: number
      clipId: string
      anchorSec: number
      anchorY: number
      originX: number
      originY: number
      /** What is carried, where it lay at the press. */
      boxes: readonly PartBox[]
      moved: boolean
    }

/** A part being dragged out: its two seconds so far, the rows of its box, and the strokes it would be on. */
interface RangeDraft {
  fromSec: number
  toSec: number
  rowA: number
  rowB: number
  ids: readonly string[]
  /** Dragged from the open field: the box itself is drawn. Along a stroke only the part is. */
  box: boolean
}

/** What a carry would do if it were let go now: how far it has gone, and whether a copy goes. */
interface CarryGhost {
  boxes: readonly PartBox[]
  deltaSec: number
  deltaRows: number
  copy: boolean
}

/** A finger's hold of a stroke: what was selected before its press, and whether the view ran with the playhead until it. */
interface HandDrag {
  pointerId: number
  selectedBefore: string | null
  followed: boolean
}

/** A finger whose rest asked for a stroke's menu, for as long as it stays down: what its press had changed. */
interface MenuHand extends HandDrag {
  clipId: string
}

/** A finger resting on the stroke it took hold of: where it landed, and the timer that makes a long press of it. */
interface StrokeHold {
  pointerId: number
  clipId: string
  x: number
  y: number
  timer: number
}

/** A finger on the field: where it landed, where it is, and whether it has gone to holding the view. */
interface Finger {
  startX: number
  startY: number
  x: number
  y: number
  at: number
  /** It took part in a pinch: it does nothing else until it lifts. */
  spent: boolean
  /** The pen came down while it held the view: it was the hand that holds the pen, and makes no pinch again. */
  palm?: boolean
}

/** Two fingers holding the view: how they landed and what the view was then. */
interface Pinch {
  a: number
  b: number
  startGapPx: number
  /** The middle between them when they landed, in px from the pane's left edge, and the second of the loop under it. */
  startMidPx: number
  anchorSec: number
  startZoom: number
  startScroll: number
  /** They have moved far enough to mean it. */
  begun: boolean
  /** They have moved the view along, so following waits. */
  held: boolean
}

/** What the pointer is over: a stroke and the part of it a press would take hold of. */
interface Hover {
  clipId: string
  part: StrokeHover
  /** With the automate tool: the point under the pointer, or −1. */
  node: number
  /** With the automate tool: where a click would put a new point, in px inside the stroke. */
  ghost: readonly [number, number] | null
}

function sameHover(a: Hover | null, b: Hover | null): boolean {
  if (a === null || b === null) return a === b
  return (
    a.clipId === b.clipId &&
    a.part === b.part &&
    a.node === b.node &&
    a.ghost?.[0] === b.ghost?.[0] &&
    a.ghost?.[1] === b.ghost?.[1]
  )
}

/** Two level lines that are point for point the same. */
function sameLevels(a: readonly AutomationPoint[], b: readonly AutomationPoint[]): boolean {
  return a.length === b.length && a.every(([t, value], index) => t === b[index][0] && value === b[index][1])
}

/** The part of a stroke the select tool drags, when that is what the pointer is over. */
function dragPart(part: StrokeHover | null): ClipDragTarget | null {
  return part === 'point' || part === 'level' ? null : part
}

// The info view --------------------------------------------------------------

/** How long a clicked sketch is, in words: a length in seconds at the tempo as it is now, so it is read when it is said. */
const sketchClickWords = () => secondsWords(SKETCH_CLICK_BEATS * BEAT_SEC)

/** What a press on the open field does with each tool: what its hint, written for strokes, leaves out. Worked out when it is asked for: a clicked sketch's length follows the tempo. */
const openFieldInfo = (): Record<PaintTool, string> => ({
  select:
    'A click on the open field lets go of the selection and puts the playhead there. A drag from the open field across strokes selects the part of each that lies inside it: whole strokes where it takes all of them.',
  paint:
    'A click lays the whole sound down from that point, as far as the loop has room. Alt lets go of the snap. While the loop is not playing, the brush sounds for as long as it is held.',
  erase:
    'A drag takes paint from every stroke on the row it starts on, and a click on the open field takes nothing. Alt lets go of the snap.',
  automate: 'A press on the open field does nothing: the points go on strokes.',
  sketch:
    `The line you draw is the level of the sound to come: its highest point is the sound at its full level, lower is softer, and a level drag is a level sound. A click on the open field sketches ${sketchClickWords()} from that point. Alt lets go of the snap. The sketch then asks what it should sound like, and does not sound until a sound fills it.`,
})
const NO_BRUSH_FIELD_INFO = 'Until then a click puts the playhead there and lets go of the selection.'
const DEPTH_INFO =
  'Height is depth: a stroke at the top sounds near, and lower down it plays quieter, duller, off to a side and further into the room.'
const FLAT_DEPTH_INFO = 'Depth is at 0, so a stroke sounds the same on every row.'
// The playhead and the place it was last put are each drawn twice: on the ruler and down the field.
const PLAYHEAD_INFO = infoProps('Playhead', 'The place in the loop that is playing now, or that Play starts from.')
const START_MARKER_INFO = infoProps(
  'Start marker',
  'Where the playhead was last put: Space plays from here and Stop returns to it.',
)
const PENCIL_FIELD_INFO =
  'The pencil is on: a pen paints here whatever tool is picked, and a finger does what Select does.'

/**
 * The field's entry in the info view, over no stroke: the tool in hand, its
 * hint as the toolbar words it, what a press on the open field does, and what
 * a stroke's height means where the hint has not said.
 */
export function fieldInfo(
  tool: PaintTool,
  { hasBrush, depth, pencil = false }: { hasBrush: boolean; depth: number; pencil?: boolean },
): InfoEntry {
  const painting = tool === 'paint' && hasBrush
  const placing = tool === 'select' || tool === 'paint'
  return {
    title: PAINT_TOOLS.find((entry) => entry.tool === tool)?.label ?? 'Paint field',
    text: infoText(
      toolHint(tool, null, { hasBrush }),
      // The sketch key works from the two tools that put sounds on the field, with a brush or without.
      `${tool === 'paint' && !hasBrush ? NO_BRUSH_FIELD_INFO : openFieldInfo()[tool]}${placing ? ` ${sketchKeyHint()}` : ''}`,
      // Depth is where a stroke is put: the tools that place one say it, and
      // the paint tool's own hint already says that lower is further away.
      placing && (depth <= 0 ? FLAT_DEPTH_INFO : !painting && DEPTH_INFO),
      pencil && PENCIL_FIELD_INFO,
    ),
  }
}

/** The key of the piece of what was played that lies under a point of the field, the newest first. */
export function playedAt(played: readonly KeepGhostStroke[], sec: number, row: number): string | null {
  for (let index = played.length - 1; index >= 0; index -= 1) {
    const piece = played[index]
    if (sec < piece.startSec || sec > piece.startSec + piece.durationSec) continue
    if (row < piece.row || row >= piece.row + piece.rows) continue
    return piece.key
  }
  return null
}

/**
 * A ghost's entry in the info view. A ghost takes no pointer, so the field
 * and any stroke under it speak for it while the pointer is over it: what a
 * ghost is, then who proposed it, why, and what the tool in hand does to it.
 */
export function proposalInfo(tool: PaintTool, proposal: Proposal): InfoEntry {
  return {
    title: 'Proposed stroke',
    text: infoText(
      `${proposal.stroke.name}, proposed: a ghost that does not sound and is not saved until you keep it.`,
      proposalHint(proposal, tool),
    ),
  }
}

/** What a press does to a whole stroke with each tool: a click, a drag, a double-click and the keys held with them. Worked out when it is asked for, as the open field's is. */
const wholeStrokeInfo = (): Record<PaintTool, string> => ({
  select: infoText(
    HANDLE_INFO.move.text,
    'Its ends trim or loop it, the knobs on its top edge fade it and the grip on its line sets its level. A double-click opens the effects of its sound; on a knob or the grip it resets that.',
    'Shift and a drag along it selects a part of it; Shift and a click adds it to the selection, or takes it out.',
  ),
  paint: infoText(
    'The brush paints over what is there: a drag lays a new stroke across this one, and a click lays the whole sound from that point. A stroke that runs on past another on the same rows crossfades with it.',
    'Alt lets go of the snap. A double-click on a stroke lays nothing: it opens the effects of that stroke\'s sound.',
  ),
  erase: infoText(
    'A click removes the stroke. A drag cuts a gap instead, from where the press began to where it is let go, out of every stroke on that row; what is left on either side stays.',
    'Alt lets go of the snap. A double-click also removes a stroke that lies under this one.',
  ),
  automate: infoText(
    "A click adds a level point where the pointer is and selects the stroke; a drag from there moves the point into place. The stroke's level runs through its points: the top is its full level, the bottom silence.",
    'Alt-click on a point removes it. There is no double-click: every press adds a point or takes hold of the one under it.',
  ),
  sketch: infoText(
    `A sketch is drawn over what is there, as paint is: a drag from here draws where a new sound should be, a click sketches ${sketchClickWords()}, and this stroke stays as it is.`,
    'Alt lets go of the snap. Once a sound fills the sketch it is a stroke like this one, and where the two run past each other on the same rows they crossfade.',
  ),
})
/**
 * A stroke with a part of it selected, under the select tool: what the keys and a drag do to the part
 * (`stroke-range.ts`). The tint over the part takes no pointer, so the stroke speaks for it.
 */
export const partInfo = (): InfoEntry => ({
  title: 'Selected part',
  text: infoText(
    `The part of this stroke under the tint is selected. Copy, Cut, Delete, Duplicate, Mute and Reverse work on it alone; ${shortcutLabel('stroke.split')} cuts the stroke at both its ends, and ${shortcutLabel('stroke.crop')} keeps the part and takes the rest of the stroke away.`,
    `A drag from inside it carries it out of its stroke to where it is let go, and ${dragCopyLabel()} carries a copy. Laid on a stroke of its own sound, it takes the place of what was there.`,
    `Shift and a click moves its nearer end, and ${shortcutLabel('range.shorter')} and ${shortcutLabel('range.longer')} its end by a step; the arrow keys alone nudge it. A click or Escape lets go of it.`,
  ),
})
/** Until its sound has decoded, the select tool can only move a stroke. */
const LOADING_STROKE_INFO = infoText(
  HANDLE_INFO.move.text,
  'Its sound is still loading: until it has, the stroke can only be moved.',
)
/** Without a brush the paint tool lays nothing down, on a stroke as on the open field. */
const NO_BRUSH_STROKE_INFO = `No brush is picked, so the Paint tool has nothing to lay down: a click puts the playhead there and lets go of the selection. ${toolHint('paint', null, { hasBrush: false })}`

/**
 * A stroke's entry in the info view, as the props `TimelineClip` takes: what
 * a click, a drag, a double-click and Alt do to it with the tool in hand, or
 * to the part of it under the pointer. Without a title it is about the whole
 * stroke.
 */
export function strokeInfo(
  tool: PaintTool,
  part: StrokeHover | null,
  { hasBrush, trimmable, inRange = false }: { hasBrush: boolean; trimmable: boolean; inRange?: boolean },
): { info: string; infoTitle?: string } {
  if (tool === 'select' && !trimmable && !inRange) return { info: LOADING_STROKE_INFO }
  if (tool === 'select') {
    const handle = dragPart(part) ?? 'move'
    if (handle !== 'move') return { info: HANDLE_INFO[handle].text, infoTitle: HANDLE_INFO[handle].title }
    // A part of it is selected: the keys and a drag from the part are about that.
    if (inRange) return { info: partInfo().text, infoTitle: partInfo().title }
  }
  if (tool === 'automate' && part === 'point') {
    return { info: LEVEL_POINT_INFO.text, infoTitle: LEVEL_POINT_INFO.title }
  }
  if (tool === 'paint' && !hasBrush) return { info: NO_BRUSH_STROKE_INFO }
  return { info: wholeStrokeInfo()[tool] }
}

export interface TimelineProps {
  regions: readonly SampleRegion[]
  /** Fades after overlap crossfades, keyed by clip id. */
  clipFades: ReadonlyMap<string, ClipFades>
  sampleInfo: ReadonlyMap<number, SampleInfo>
  /** Brush colour per sample id. */
  brushColours: ReadonlyMap<number, number>
  tool: PaintTool
  /**
   * The pencil is on: once a pen has been seen, it paints whatever tool is
   * picked (Erase and Automate still take it) and a finger selects.
   */
  pencil?: boolean
  brush: Brush | null
  selectedId: string | null
  /**
   * The other strokes selected with `selectedId` (`stroke-selection.ts`): drawn selected, as it is. The handles,
   * and whatever a press takes hold of, stay the one stroke's.
   */
  alsoSelected?: ReadonlySet<string>
  /** The strokes left to chance that sit the playing pass out, by id. */
  sittingOut?: ReadonlySet<string>
  /** The chord each stroke that takes chords in turn is on in the playing pass, by the stroke's id: said on the stroke. */
  chordTags?: ReadonlyMap<string, string>
  /**
   * What each stroke played from notes shows of its passes in the playing pass, by the stroke's id: how many
   * different ones it has, which sounds and which comes next (stroke-pass-marks.ts). A stroke of a recording has none.
   */
  strokePasses?: ReadonlyMap<string, StrokePass>
  /**
   * A stroke was asked for its menu, at this place in the window: a right-click on it, or a finger that rested on
   * it (`STROKE_HOLD_MS`). Left out, a right-click is the browser's and a finger's rest is only a hold. `on` is
   * the same place on the timeline, which the menu's Split here cuts at (`stroke-split.ts`).
   */
  onStrokeMenu?: (clipId: string, at: { x: number; y: number }, on?: StrokeMenuPlace) => void
  /**
   * The finger whose rest asked for this stroke's menu was no finger after all: the system took the touch back,
   * or the pen came down beside it and it was the palm of the hand that holds the pen. The menu it asked for is
   * not wanted, if it is still open; the selection is given back by the field.
   */
  onStrokeMenuTakeBack?: (clipId: string) => void
  /** How much a stroke's height on the field does to its sound, 0..1. */
  depth: number
  /** Where the playhead is: read and listened to, so that its moving renders only the playhead again. */
  playhead: PlayheadStore
  /** Where the playhead was last put: where Space plays from and Stop returns to. */
  startSec: number
  /** Where each sound that loops at a length of its own is, in its colour, when the timeline has run `elapsedSec`. */
  lanePlayheads?: (elapsedSec: number) => readonly LanePlayhead[]
  onSeek: (timeSec: number) => void
  /** How far in the loop is seen: 1 fits all of it in the pane. */
  zoom: number
  onZoomChange: (zoom: number) => void
  /**
   * The view goes with the playhead: playing, it holds it in the middle and
   * the loop scrolls past; stopped, it only keeps it in sight.
   */
  follow: boolean
  /** The transport is running, so the playhead is moving. */
  playing: boolean
  /** The view was scrolled by hand, or a stroke was taken hold of: following waits. */
  onFollowHold: (reason: 'scroll' | 'edit') => void
  /** The press that made following wait is taken back (a second finger made it a pinch, say): following goes on. */
  onFollowResume?: () => void
  onDropSample: (sample: SampleDragPayload, startSec: number, row: number) => void
  /** A sample on its way here from the browser: it is drawn as the stroke it will be, where it would land. */
  dragged?: DraggedSample | null
  /** A sample carried by a pointer was let go off the field: nothing lands, and the carry is over. */
  onDragEnd?: () => void
  onClipAdd: (clip: SampleRegion) => void
  onClipChange: (clip: SampleRegion) => void
  onClipRemove: (clipId: string) => void
  /**
   * A stroke dragged with the copy key held: this copy is laid on the field,
   * inside the drag's own gesture, and the drag carries it from there. Left
   * out, the key does nothing and the drag moves the stroke.
   */
  onClipCopy?: (copy: SampleRegion, of: SampleRegion) => void
  /**
   * A stroke was double-clicked: the effects of its sound are asked for. It
   * is selected by then. Left out, a double-click on a stroke's body does nothing.
   */
  onOpenChain?: (clipId: string) => void
  /**
   * The piece is being performed and the field is played, not drawn on: a
   * press on a stroke is handed over here, with the stroke, and nothing is
   * laid, moved or selected. Left out, the field is the tools'.
   */
  onPerformPress?: (clip: SampleRegion) => void
  /**
   * The click that laid this stroke was the first of a double-click on the
   * stroke under it: it goes again, as if it had not been painted. Left out,
   * it is removed like any other.
   */
  onPaintTakeBack?: (clipId: string) => void
  /**
   * Fingers tapped the field together, as in a drawing app: two ask for undo,
   * three for redo. Left out, a tap of two or three fingers does nothing.
   */
  onFingerTap?: (action: FingerTapAction) => void
  onErase: (clipId: string, fromSec: number, toSec: number) => void
  /** Everything changed between these two is one edit: a painted stroke, a drag, an erase. */
  onGestureStart: () => void
  onGestureEnd: () => void
  onSelect: (clipId: string | null) => void
  /**
   * Shift and a press on a stroke with the select tool: the stroke joins the
   * selection, or leaves it, and nothing is taken hold of. Left out, Shift changes nothing about a press.
   */
  onSelectToggle?: (clipId: string) => void
  /** The part of strokes that is selected (`stroke-range.ts`): drawn over each of them, from its one second to its other. */
  range?: StrokeRange | null
  /**
   * A part was dragged out with the select tool, from one second to another. From the open field it is on the
   * strokes its box crossed (none, when it crossed none); with Shift along a stroke, on that stroke. Left out, a
   * drag from the open field selects nothing and Shift and a drag is Shift and a click.
   */
  onRangeSelect?: (fromSec: number, toSec: number, ids: readonly string[]) => void
  /**
   * Shift and a click while a part is selected: its nearer end goes to that second, and a stroke
   * that was clicked joins it. Left out, Shift and a click adds a stroke to the selection as it does with no part.
   */
  onRangeReach?: (sec: number, clipId: string | null) => void
  /**
   * The selected part was dragged this far and let go; or, with no part selected, the several strokes that are.
   * With `copy` the copy key was held as it was let go. Left out, a drag from a part moves the stroke under it.
   */
  onRangeCarry?: (deltaSec: number, deltaRows: number, copy: boolean) => void
  /** The part of a stroke under the pointer changed; null when it is over none. */
  onHoverChange?: (hover: StrokeHover | null) => void
  /** Painting is playing: the brush sounds while it is held down. */
  onPaintStart: (sampleId: number) => void
  onPaintEnd: () => void
  /** A click of the brush laid this stroke's whole sound from that point, as far as the loop has room. */
  onLaidWhole?: (id: string) => void
  /** Takes being recorded: drawn where they are played, growing with the playhead. */
  recording?: readonly RecordingStroke[]
  /**
   * What was just played and is still only in the keep buffer: drawn where it
   * would land. The buffer draws it again many times a second, so it is read
   * and listened for where it is drawn, and does not render the timeline again.
   */
  /** What a way of recording marks on the field while it is at work: a stretch left empty, notes to play. */
  marks?: readonly ReadableValue<FieldMarks>[]
  played?: ReadableValue<readonly KeepGhostStroke[]>
  /** A section of what was played was pressed: keep it. */
  onKeepPlayed?: (section: number, from: KeepChannel) => void
  /** Strokes an agent has proposed: drawn as ghosts, silent until one is kept. */
  proposals?: readonly Proposal[]
  /** The brush went over a ghost: it becomes a stroke. Called inside a gesture, so one drag is one edit. */
  onProposalKeep?: (proposalId: string) => void
  /** The eraser went over a ghost: it goes. */
  onProposalDrop?: (proposalId: string) => void
  /** A ghost was clicked with the select tool: its sound is heard. */
  onProposalPress?: (proposal: Proposal) => void
  /** The ghost under the pointer changed; null when it is over none. */
  onProposalHover?: (proposal: Proposal | null) => void
  /** Sketches: sounds drawn before they exist, each with the question it asks. */
  sketches?: readonly Sketch[]
  /**
   * A sketch was drawn, with the Sketch tool or with the sketch key held.
   * Left out, the field takes no sketches: the tool and the key draw nothing.
   */
  onSketchDraw?: (drawn: DrawnSketch) => void
  /** A sketch's question was answered: these words are what it should sound like. */
  onSketchAsk?: (sketchId: string, words: string) => void
  /** A sketch was let go from its question. */
  onSketchDrop?: (sketchId: string) => void
  /** Stop, on the sketch whose sound is being made. */
  onSketchStop?: (sketchId: string) => void
  /** Why a sketch's words go to the generator here and not to the agent's model; null where the model answers. */
  sketchHeld?: string | null
  /** What a sketch left without words gets, where it is not a new sound: in focus mode, the hand's. */
  sketchBlank?: SketchBlank | null
  /** How many bars the piece is: the ruler, the grid and the brace along the top of the ruler run to its end. */
  bars?: number
  /**
   * How the piece is read and the signature of its bars. Read by `bpm` the
   * ruler counts bars and beats and the field has the lines of the grid; left
   * out, or by `time`, the ruler counts seconds and the field is open.
   */
  time?: { by: TimeBase; signature: TimeSignature }
  /** The grid of a piece read by tempo: where its lines are drawn. Left out, the field's own. */
  grid?: FieldGrid
  /** The loop is on: the brace is lit. */
  loopEnabled?: boolean
  /**
   * The loop brace, where it is around a part of the piece (`audio/loop-brace.ts`): drawn along the top of the
   * ruler from its start to its end, and while the loop is on the field outside it is dimmed, since it is not
   * heard. Null, or left out, the loop is the whole piece.
   */
  brace?: LoopBrace | null
  /** The brace was double-clicked: the loop is to be the whole piece again. Left out, a double-click does nothing. */
  onLoopWhole?: () => void
  /**
   * The end of the brace was dragged or stepped to this many bars. A drag is
   * one gesture, every length it passes through; left out, the end does not move.
   */
  onBarsChange?: (bars: number) => void
  /** The tool row above the ruler. */
  toolbar?: ReactNode
  /**
   * Focus mode: the field alone. The ruler, the marker lane and the depth
   * ruler beside the field are put away, and the pane is the room.
   */
  focus?: boolean
  /**
   * The pane is the shell's last: it takes the part of a row left over at the
   * foot. Left out, it is in focus mode; not while the mixer is up under it.
   */
  fillsFoot?: boolean
  /** What stands under the field, inside its pane: focus mode's hand. */
  footer?: ReactNode
  /** What an empty field says first, in place of the line about the brush. */
  emptyLine?: ReactNode
  /** What an empty field says under its first line: where this piece starts. */
  emptyNote?: ReactNode
  /** The markers, in their lane under the ruler; left out, the timeline has no lane. */
  markers?: TimelineMarkers
  /** The visuals: their section under the ruler while it is shown, and the tag on a stroke that carries one. Left out, the timeline has neither. */
  visuals?: TimelineVisuals
  className?: string
  style?: CSSProperties
}

/** How high the ruler and the marker lane each are. */
const LANE_PX = 20

const NO_RECORDING: readonly RecordingStroke[] = []
const TIME_BY_SECONDS = { by: 'time', signature: DEFAULT_SIGNATURE } as const
const NO_LANE_PLAYHEADS: readonly LanePlayhead[] = []
/** For this long after a hand takes the view, following leaves it alone: by then it has been rendered as waiting. */
const HAND_SCROLL_MS = 100
/**
 * How many panes of strokes are drawn on either side of the pane in view,
 * counted from the pane's width the view began in: more after, the way the
 * loop runs, so that a stroke is drawn well before following reaches it.
 */
const STROKE_PANES_BEFORE = 1
const STROKE_PANES_AFTER = 2
const NO_PROPOSALS: readonly Proposal[] = []
const NO_SKETCHES: readonly Sketch[] = []
const NO_SKETCH = () => {}
const NO_PLAYED: ReadableValue<readonly KeepGhostStroke[]> = createValueStore<readonly KeepGhostStroke[]>([])
const noneOf = (pieces: readonly unknown[]) => pieces.length === 0
/** The grid step of a sketch drag: Alt alone leaves the grid, since the other key for that is the one that sketches. */
const sketchSnapSec = (event: { altKey: boolean }) => (event.altKey ? 0 : gridSec())
const NO_KEEP = () => {}

export default function Timeline({
  regions,
  clipFades,
  sampleInfo,
  brushColours,
  tool,
  pencil = false,
  brush,
  selectedId,
  alsoSelected,
  sittingOut,
  chordTags,
  strokePasses,
  onStrokeMenu,
  onStrokeMenuTakeBack,
  depth,
  playhead,
  startSec,
  lanePlayheads,
  onSeek,
  zoom,
  onZoomChange,
  follow,
  playing,
  onFollowHold,
  onFollowResume,
  onDropSample,
  dragged = null,
  onDragEnd,
  onClipAdd,
  onClipChange,
  onClipRemove,
  onClipCopy,
  onOpenChain,
  onPerformPress,
  onPaintTakeBack,
  onFingerTap,
  onErase,
  onGestureStart,
  onGestureEnd,
  onSelect,
  onSelectToggle,
  range = null,
  onRangeSelect,
  onRangeReach,
  onRangeCarry,
  onHoverChange,
  onPaintStart,
  onPaintEnd,
  onLaidWhole,
  recording = NO_RECORDING,
  played = NO_PLAYED,
  marks,
  onKeepPlayed = NO_KEEP,
  proposals: proposalsWaiting = NO_PROPOSALS,
  onProposalKeep,
  onProposalDrop,
  onProposalPress,
  onProposalHover,
  sketches = NO_SKETCHES,
  onSketchDraw,
  onSketchAsk = NO_SKETCH,
  onSketchDrop = NO_SKETCH,
  onSketchStop = NO_SKETCH,
  sketchHeld = null,
  sketchBlank = null,
  bars = FIELD_BARS,
  time = TIME_BY_SECONDS,
  grid = FIELD_GRID,
  loopEnabled = true,
  brace = null,
  onLoopWhole,
  onBarsChange,
  toolbar,
  focus = false,
  fillsFoot = focus,
  footer,
  emptyLine,
  emptyNote,
  markers,
  visuals,
  className = '',
  style,
}: TimelineProps) {
  const fieldBeats = bars * BEATS_PER_BAR
  // A piece made shorter has no place for a ghost that starts past its end, as with a sketch: it is not on the
  // field, so it is not drawn, pointed at, kept or erased there. Nothing of it is lost, and a longer piece has
  // it again. One that starts on the field and runs over the end is on it whole (`proposalOnField`).
  const proposalsLoopSec = LOOP_LENGTH_SEC
  const proposals = useMemo(() => {
    const onField = proposalsWaiting.filter((proposal) => proposalOnField(proposal, proposalsLoopSec))
    return onField.length === proposalsWaiting.length ? proposalsWaiting : onField
  }, [proposalsWaiting, proposalsLoopSec])
  const laneRef = useRef<HTMLDivElement>(null)
  // The room the pane has for the field: as wide as the loop is drawn, and as
  // tall as there is. The field is fitted into it, every row of the room.
  const roomRef = useRef<HTMLDivElement>(null)
  // The pane the loop is seen through; zoomed in, the loop scrolls inside it.
  const viewRef = useRef<HTMLDivElement>(null)
  // What the pane scrolls over: as wide as the zoom makes the loop.
  const extentRef = useRef<HTMLDivElement>(null)
  // How far the pane is scrolled, for the two things that show it. It is kept
  // out of this component's state: following a playhead scrolls on every frame.
  const [scroll] = useState(() => createValueStore(0))
  // The scroll this component last set, so a scroll event can tell a hand from its own.
  const ownScrollRef = useRef(0)
  const viewZoomRef = useRef(zoom)
  // The zoom a wheel or two fingers asked for in this frame, until the frame draws it.
  const askedZoomRef = useRef<number | null>(null)
  const askedZoomFrameRef = useRef(0)
  const zoomRef = useRef(zoom)
  // A render that comes before that frame is still of the zoom before: the next move builds on the one asked for.
  zoomRef.current = askedZoomRef.current ?? zoom
  // What a wheel zoom keeps under the pointer, until the new zoom is laid out.
  const anchorRef = useRef<ZoomAnchor | null>(null)
  // The place the last zoom kept, and how the loop lay once it had. The scroll
  // is whole pixels, so a place read back from it is a little off, and each
  // wheel step that read it anew would add its own little to the last: the
  // next step keeps this place instead, for as long as the loop lies as it was left.
  const keptPlaceRef = useRef<(ZoomAnchor & { scrollLeft: number; contentPx: number }) | null>(null)
  const onZoomChangeRef = useRef(onZoomChange)
  onZoomChangeRef.current = onZoomChange
  /**
   * The zoom a wheel or two fingers ask for, drawn in the frame that hears of
   * it. Told to React as it comes, it is rendered in a task of its own once
   * that frame is painted, and the loop runs a frame or two behind the hand
   * with frames between that show no step. The browser hands the moves of a
   * frame over as the frame begins: they make one step, rendered before its
   * paint. Only refs are touched, so any render's copy of this does.
   */
  function zoomInThisFrame(next: number) {
    zoomRef.current = next
    askedZoomRef.current = next
    askForFrame()
  }
  // Two fingers have moved since they were last read. Each tells of its own
  // move, one after the other: read at the first, a spread on the spot is a
  // hand that moved along by half of what that finger did. The frame reads
  // them once both have told.
  const pinchMovedRef = useRef(false)
  const readPinchRef = useRef<() => void>(() => {})
  // The frame is at its work: what the fingers ask for is drawn in it, not in a frame of its own.
  const inFrameRef = useRef(false)
  function askForFrame() {
    if (askedZoomFrameRef.current !== 0 || inFrameRef.current) return
    askedZoomFrameRef.current = requestAnimationFrame(() => {
      askedZoomFrameRef.current = 0
      inFrameRef.current = true
      try {
        readPinchRef.current()
      } finally {
        inFrameRef.current = false
      }
      const asked = askedZoomRef.current
      askedZoomRef.current = null
      if (asked === null) return
      if (asked !== viewZoomRef.current) {
        flushSync(() => onZoomChangeRef.current(asked))
        return
      }
      // Back at the zoom that is laid out, as when the turns of a frame end
      // where they began: no step, and the place kept goes where it is pointed at.
      const anchor = anchorRef.current
      anchorRef.current = null
      const view = viewRef.current
      const contentPx = roomRef.current?.clientWidth ?? 0
      if (!anchor || !view || contentPx <= 0) return
      scrollViewTo(scrollForAnchor(anchor, contentPx / LOOP_LENGTH_SEC, view.clientWidth, contentPx))
    })
  }
  useEffect(
    () => () => {
      cancelAnimationFrame(askedZoomFrameRef.current)
      askedZoomFrameRef.current = 0
    },
    [],
  )
  const onFollowHoldRef = useRef(onFollowHold)
  onFollowHoldRef.current = onFollowHold
  // The playhead is being held in the middle: a zoom keeps it there.
  const centringRef = useRef(false)
  centringRef.current = follow && playing
  // How wide the pane is, as last measured: following goes by it on every frame, and asks the page nothing then.
  const viewPxRef = useRef(0)
  // The same to the fraction of a pixel, which the loop's width at a zoom is worked out from.
  const paneWidthRef = useRef(0)
  // When a hand last took the view, on the frame clock.
  const handScrollAtRef = useRef(Number.NEGATIVE_INFINITY)
  // Following waits, as rendered: whatever asked it to has been heard.
  if (!follow) handScrollAtRef.current = Number.NEGATIVE_INFINITY
  const wasPlayingRef = useRef(playing)

  /**
   * A hand has taken the view (a scroll, a pinch, a zoom on a place pointed
   * at): following is asked to wait. Until that has been rendered it leaves
   * the view alone, on the frames in between too.
   */
  function holdFollowForScroll() {
    handScrollAtRef.current = performance.now()
    onFollowHoldRef.current('scroll')
  }
  const gestureRef = useRef<Gesture | null>(null)
  const regionsRef = useRef(regions)
  regionsRef.current = regions
  const proposalsRef = useRef(proposals)
  proposalsRef.current = proposals
  // The ghost under the pointer, by id: the toolbar's hint line is about it.
  const [hotProposal, setHotProposal] = useState<string | null>(null)
  const hotProposalRef = useRef<string | null>(null)

  function showProposal(next: Proposal | null) {
    const id = next?.id ?? null
    if (hotProposalRef.current === id) return
    hotProposalRef.current = id
    setHotProposal(id)
    onProposalHover?.(next)
  }

  // What was played and lies under the pointer, by key: with most tools it takes no pointer, so the field speaks for it.
  // Asked for at the moment a pointer needs it: `current` is what the buffer holds by then.
  const playedRef = useMemo(
    () => ({
      get current() {
        return played.get()
      },
    }),
    [played],
  )
  const [hotPlayed, setHotPlayed] = useState<string | null>(null)
  const hotPlayedRef = useRef<string | null>(null)

  function showPlayed(key: string | null) {
    if (hotPlayedRef.current === key) return
    hotPlayedRef.current = key
    setHotPlayed(key)
  }

  // A ghost answered under a still pointer takes its hint with it.
  useEffect(() => {
    const hot = hotProposalRef.current
    if (hot === null || proposals.some((proposal) => proposal.id === hot)) return
    hotProposalRef.current = null
    setHotProposal(null)
    onProposalHover?.(null)
    // Only the proposals changing can orphan it.
  }, [proposals])
  const [size, setSize] = useState({ width: 0, height: 0 })
  // A new zoom makes the loop that many panes wide. It is drawn that wide in
  // the render that brings the zoom, and measured once it is laid out: the
  // measuring seldom finds another width, and then the field is drawn once
  // for a step of the zoom and not twice.
  const [sizedZoom, setSizedZoom] = useState(zoom)
  if (sizedZoom !== zoom) {
    setSizedZoom(zoom)
    const loopPx = Math.round(paneWidthRef.current * zoom)
    if (loopPx > 0 && size.width > 0 && size.width !== loopPx) setSize({ width: loopPx, height: size.height })
  }
  // The sketch under the pointer as it is drawn. It changes with every move of
  // the pointer, so it is kept out of this component's state and drawn by the
  // one thing that shows it.
  const [drawing] = useState(() => createValueStore<DrawnSketch | null>(null))
  const [eraseSpan, setEraseSpan] = useState<{
    fromSec: number
    toSec: number
    row: number
    /** How many rows it takes paint from: one for the eraser, as many as a scratch covered. */
    rows?: number
  } | null>(null)
  // A part being dragged out, and what is being carried: drawn while the pointer is down, and nothing more until it lifts.
  const [rangeDraft, setRangeDraft] = useState<RangeDraft | null>(null)
  const [carryGhost, setCarryGhost] = useState<CarryGhost | null>(null)
  const rangeRef = useRef(range)
  rangeRef.current = range
  const clipDrag = useClipDrag({
    laneRef,
    strokeNow: (id) => regionsRef.current.find((region) => region.id === id),
    onClipChange,
    // The copy a drag carries is the stroke in hand from there, so it is the one selected; let go of, the original is again.
    onClipCopy: onClipCopy
      ? (copy, of) => {
          onClipCopy(copy, of)
          onSelect(copy.id)
        }
      : undefined,
    onClipCopyDrop: (copyId, of) => {
      onClipRemove(copyId)
      onSelect(of.id)
    },
    onGestureStart,
    onGestureEnd,
  })
  // The last click of the brush on a stroke, until the next press: that one may make a double-click of it.
  const brushClickRef = useRef<BrushClick | null>(null)
  // The pen and the hand. Once a pen has been seen with the pencil on, the
  // hand selects: the handles a finger takes hold of show under any tool.
  const penSeen = usePenSeen()
  useEffect(() => watchPens(), [])
  const handSelects = pencil && penSeen
  // Touches the field does not hear until they lift: a palm, or a second finger.
  const palmsRef = useRef(new Set<number>())
  // The stroke a finger has hold of, what was selected before it, and whether its press made following wait.
  const handDragRef = useRef<HandDrag | null>(null)
  const selectedIdRef = useRef(selectedId)
  selectedIdRef.current = selectedId
  // What the last press came from: a double-click does not say.
  const lastKindRef = useRef<PointerKind>('mouse')

  /** How a pointer takes hold of a stroke: a finger takes the handles of the selected stroke only, and reaches further for them. */
  function handOn(kind: PointerKind, clipId: string): ClipHand {
    return kind === 'touch' ? fingerHand(selectedIdRef.current === clipId) : {}
  }

  /** The tool a pointer works with: the one that is picked, unless the pencil is on or an eraser end is down. */
  function toolOf(event: { pointerType?: string; buttons?: number; button?: number }): PaintTool {
    return pointerTool(tool, pointerKind(event), {
      pencil: pencil && penWatch.seen,
      eraser: isEraserEnd(event),
    })
  }

  /**
   * A press the field does not hear. With the pencil on, a touch that lands
   * while the pen is at work is the palm of the hand holding it; and a second
   * finger, while one has hold of something, would only take it over.
   */
  function unheard(event: ReactPointerEvent<HTMLElement>): boolean {
    if (pointerKind(event) !== 'touch') return false
    if (palmsRef.current.has(event.pointerId)) return true
    const palm = pencil && penWatch.seen && penWatch.atWork()
    const waiting = gestureRef.current
    if (!palm && waiting?.kind === 'tap' && waiting.pointerId !== event.pointerId) {
      // A finger waiting on the open field to see if it is a tap is not one
      // once another comes down: it was a hand resting, and gives way.
      palmsRef.current.add(waiting.pointerId)
      gestureRef.current = null
    }
    const held = gestureRef.current?.pointerId ?? clipDrag.pointerId()
    if (!palm && (held === null || held === event.pointerId)) return false
    palmsRef.current.add(event.pointerId)
    return true
  }

  /** A finger's press on a stroke is taken back: the selection is as it was before it, and so is following. */
  function handBack(hand: HandDrag) {
    onSelect(hand.selectedBefore)
    if (hand.followed) onFollowResume?.()
  }

  // A finger resting on a stroke, until it strays, lifts or has rested long enough.
  const strokeHoldRef = useRef<StrokeHold | null>(null)
  const strokeHeldRef = useRef<(hold: StrokeHold) => void>(() => {})
  // The finger whose rest asked for a stroke's menu, until it lifts: it may yet turn out to be a palm.
  const menuHandRef = useRef<MenuHand | null>(null)
  const takeMenuBackRef = useRef<(hand: MenuHand) => void>(() => {})

  /**
   * The rest that asked for a menu was a palm's, or a touch the system took back: the menu goes, and the
   * selection is as it was. Only what the rest itself changed goes back: a stroke picked since is somebody's own.
   */
  takeMenuBackRef.current = (hand) => {
    onStrokeMenuTakeBack?.(hand.clipId)
    if (selectedIdRef.current === hand.clipId) {
      handBack(hand)
      return
    }
    // Another touch has taken hold of a stroke since, with this one's still selected: should that one be taken
    // back too (the same hand, as a rule), what it gives back is what was there before this one.
    const later = handDragRef.current
    if (later?.selectedBefore === hand.clipId) {
      later.selectedBefore = hand.selectedBefore
      later.followed ||= hand.followed
    }
  }

  /** The finger on a stroke is no long press: it moved, it lifted, or another press took its place. */
  function letGoOfHold() {
    const hold = strokeHoldRef.current
    if (!hold) return
    window.clearTimeout(hold.timer)
    strokeHoldRef.current = null
  }
  useEffect(() => letGoOfHold, [])

  /**
   * The finger has rested on the stroke: a long press, which asks for the stroke's menu where the finger landed.
   * The press is no drag after all, so the stroke is let go of, where it has stood all along; it stays selected,
   * as a right-click selects. The finger does nothing more to the field until it lifts. Should it turn out to
   * be a palm before then (the pen comes down on the field, the system takes the touch back), the menu is taken
   * back and the selection is as it was (`takeMenuBackRef`).
   */
  strokeHeldRef.current = (hold) => {
    if (strokeHoldRef.current !== hold) return
    letGoOfHold()
    if (!onStrokeMenu || onPerformPress) return
    // Still the press it was: not taken back for a pinch or a pen, and its stroke still on the field.
    if (clipDrag.pointerId() !== hold.pointerId || clipDrag.strokeId() !== hold.clipId) return
    if (!regionsRef.current.some((region) => region.id === hold.clipId)) return
    // With the pen at work anywhere on the screen, a touch at rest is the hand that holds it: it asks for nothing,
    // and keeps the hold it has.
    if (pencil && penWatch.seen && penWatch.atWork()) return
    const hand = handDragRef.current
    handDragRef.current = null
    clipDrag.cancel()
    menuHandRef.current = hand?.pointerId === hold.pointerId ? { ...hand, clipId: hold.clipId } : null
    onStrokeMenu(hold.clipId, { x: hold.x, y: hold.y }, menuPlace({ clientX: hold.x, clientY: hold.y }, gridSec()))
  }

  // The pointer whose edit on the field made following wait while the view ran with the playhead, as a
  // stroke's press does (`HandDrag`): the eraser, a sketch, the brush once it is on its way.
  const editFollowedRef = useRef<number | null>(null)

  /** An edit begins on the field under this pointer: following waits. */
  function holdFollowForEdit(pointerId: number) {
    editFollowedRef.current = centringRef.current ? pointerId : null
    onFollowHold('edit')
  }

  /**
   * The pen comes down and takes the field from the hand: what a finger had
   * hold of was a palm resting there, so it goes back as it was.
   */
  function penTakesOver() {
    undoPinch()
    // And they were no tap.
    if (fingerTapRef.current) fingerTapRef.current.broken = true
    // Whatever held the view, or was left over from holding it, is the pen's own hand from here.
    for (const finger of fingersRef.current.values()) {
      if (finger.spent) finger.palm = true
    }
    const gesture = gestureRef.current
    if (gesture?.kind === 'tap' || gesture?.kind === 'pan' || gesture?.kind === 'wait') {
      clearWaitTimer()
      palmsRef.current.add(gesture.pointerId)
      gestureRef.current = null
    }
    // A hand that rested long enough to ask for a stroke's menu, and is still down, was the pen's own too.
    const menuHand = menuHandRef.current
    if (menuHand) {
      menuHandRef.current = null
      takeMenuBackRef.current(menuHand)
    }
    const hand = handDragRef.current
    handDragRef.current = null
    if (!hand || clipDrag.pointerId() !== hand.pointerId) return
    palmsRef.current.add(hand.pointerId)
    clipDrag.cancel()
    handBack(hand)
  }

  // Fingers on the field, by pointer, and the two of them that hold the view.
  const fingersRef = useRef(new Map<number, Finger>())
  const pinchRef = useRef<Pinch | null>(null)
  // Fingers that landed together and have not moved: lifted soon, they were a tap.
  const fingerTapRef = useRef<FingerTap | null>(null)
  const onFingerTapRef = useRef(onFingerTap)
  onFingerTapRef.current = onFingerTap
  const pencilRef = useRef(pencil)
  pencilRef.current = pencil
  // A finger's press that waits to see whether it is alone: when it has waited long enough.
  const waitTimerRef = useRef<number | null>(null)
  const aloneRef = useRef<(pointerId: number) => void>(() => {})

  function clearWaitTimer() {
    if (waitTimerRef.current === null) return
    window.clearTimeout(waitTimerRef.current)
    waitTimerRef.current = null
  }
  useEffect(() => clearWaitTimer, [])

  /**
   * A finger of a tap has gone. Once the last of them has, two that tapped
   * undo and three redo. With the pencil on, touches beside a pen at work are
   * its hand, and ask for nothing.
   */
  function fingerGone(pointerId: number, cancelled: boolean) {
    const tap = fingerTapRef.current
    if (!tap) return
    const action = liftFingerTap(tap, pointerId, performance.now(), cancelled)
    if (fingerTapOver(tap)) fingerTapRef.current = null
    if (!action || (pencilRef.current && penWatch.seen && penWatch.atWork())) return
    onFingerTapRef.current?.(action)
  }

  /** The field lets go of the pointer that held it. */
  function letGoOfField(pointerId: number) {
    gestureRef.current = null
    const lane = laneRef.current
    try {
      if (lane?.hasPointerCapture(pointerId)) lane.releasePointerCapture(pointerId)
    } catch {
      // It was not held, or the pointer is gone already.
    }
  }

  /** A gesture that ends without being let go: what it had begun is undone, and what only happens on letting go does not. */
  function takeBackGesture(gesture: Gesture) {
    if (gesture.kind === 'wait') {
      // It had done nothing yet, and now never will.
      clearWaitTimer()
    } else if (gesture.kind === 'scratch') {
      setEraseSpan(null)
      onGestureEnd()
    } else if (gesture.kind === 'paint') {
      // The stroke it had laid goes with it, as if it had not been painted: it leaves no step behind.
      onPaintEnd()
      onGestureEnd()
      ;(onPaintTakeBack ?? onClipRemove)(gesture.id)
    } else if (gesture.kind === 'automate') {
      // The point it added or moved: the stroke's line is as it was before the
      // press. The rest of the stroke is as it is now: a key can have muted it
      // since, and that is not the gesture's to take back.
      const clip = regionsRef.current.find((region) => region.id === gesture.clipId)
      if (clip) onClipChange({ ...clip, automation: gesture.before.automation })
      onGestureEnd()
    } else if (gesture.kind === 'keep') {
      onGestureEnd()
    } else if (gesture.kind === 'sketch') {
      // Nothing was on the field yet: the sketch is made on letting go.
      drawing.set(null)
    } else if (gesture.kind === 'erase') {
      // The eraser takes its paint on letting go, and this was not let go.
      setEraseSpan(null)
    } else if (gesture.kind === 'range') {
      // Nothing was selected yet: a part is on letting go.
      setRangeDraft(null)
    } else if (gesture.kind === 'carry') {
      // Nothing had moved: what is carried lands on letting go.
      setCarryGhost(null)
    }
  }

  /** What a finger had begun goes back as it was: a second finger has joined it, and the two hold the view. */
  function takeBack(pointerId: number) {
    const gesture = gestureRef.current
    if (gesture?.pointerId === pointerId) {
      letGoOfField(pointerId)
      takeBackGesture(gesture)
      // An edit it had begun took following with it, and gives it back. (One that only waited or looked took none.)
      const edited = gesture.kind !== 'wait' && gesture.kind !== 'tap' && gesture.kind !== 'pan'
      if (edited && editFollowedRef.current === pointerId) onFollowResume?.()
    }
    if (clipDrag.pointerId() !== pointerId) return
    const hand = handDragRef.current
    handDragRef.current = null
    clipDrag.cancel()
    if (hand?.pointerId === pointerId) handBack(hand)
  }

  /** Two fingers as they hold the view from here, or null where there is no view to hold. */
  function pinchOf(a: number, b: number): Pinch | null {
    const first = fingersRef.current.get(a)
    const second = fingersRef.current.get(b)
    const view = viewRef.current
    const contentPx = roomRef.current?.clientWidth ?? 0
    if (!first || !second || !view || contentPx <= 0) return null
    const bounds = view.getBoundingClientRect()
    const startMidPx = Math.min(bounds.width, Math.max(0, (first.x + second.x) / 2 - bounds.left))
    return {
      a,
      b,
      startGapPx: Math.hypot(first.x - second.x, first.y - second.y),
      startMidPx,
      anchorSec: ((view.scrollLeft + startMidPx) / contentPx) * LOOP_LENGTH_SEC,
      startZoom: zoomRef.current,
      startScroll: view.scrollLeft,
      begun: false,
      held: false,
    }
  }

  /**
   * Two fingers moved: as much further apart as they are, the loop is zoomed
   * in, and the place that was between them when they landed stays between
   * them, so moving both moves the loop along.
   */
  function followPinch(pinch: Pinch) {
    const first = fingersRef.current.get(pinch.a)
    const second = fingersRef.current.get(pinch.b)
    const view = viewRef.current
    // The scale stands still while the end of the brace is dragged.
    if (!first || !second || !view || lengthDraggingRef.current) return
    const bounds = view.getBoundingClientRect()
    const gapPx = Math.hypot(first.x - second.x, first.y - second.y)
    const midPx = Math.min(bounds.width, Math.max(0, (first.x + second.x) / 2 - bounds.left))
    const moved = Math.abs(midPx - pinch.startMidPx) > PINCH_SLOP_PX
    if (!pinch.begun) {
      if (!moved && Math.abs(gapPx - pinch.startGapPx) <= PINCH_SLOP_PX) return
      pinch.begun = true
      // They hold the view from here: lifted, they were no tap.
      if (fingerTapRef.current) fingerTapRef.current.broken = true
    }
    const next = pinchZoom(pinch.startZoom, pinch.startGapPx, gapPx, zoomMax(bars))
    if (moved && !pinch.held && next > ZOOM_MIN) {
      // Moved along by hand: following waits there, as after a scroll.
      pinch.held = true
      holdFollowForScroll()
    }
    // While the view runs along with the playhead a pinch on the spot zooms around the playhead, as the wheel does.
    const anchor = centringRef.current && !pinch.held ? null : { sec: pinch.anchorSec, viewPx: midPx }
    if (next !== zoomRef.current) {
      anchorRef.current = anchor
      zoomInThisFrame(next)
      return
    }
    if (!anchor) return
    // A zoom not yet laid out takes the newer place with it; otherwise the loop only moves along.
    if (viewZoomRef.current !== next) {
      anchorRef.current = anchor
      return
    }
    const contentPx = roomRef.current?.clientWidth ?? 0
    scrollViewTo(scrollForAnchor(anchor, contentPx / LOOP_LENGTH_SEC, view.clientWidth, contentPx))
  }

  /** The frame's reading of two fingers that have moved, or the last one as either lifts. */
  function readPinch() {
    if (!pinchMovedRef.current) return
    pinchMovedRef.current = false
    const pinch = pinchRef.current
    if (pinch) followPinch(pinch)
  }
  readPinchRef.current = readPinch

  /** The pen came down on two touches that held the view: they were the hand that holds it, and the view goes back. */
  function undoPinch() {
    const pinch = pinchRef.current
    pinchRef.current = null
    // Moves no frame has read are not read after this.
    pinchMovedRef.current = false
    if (!pinch?.begun) return
    // A step the fingers asked for and no frame has drawn yet is not taken after this.
    askedZoomRef.current = null
    zoomRef.current = pinch.startZoom
    if (viewZoomRef.current === pinch.startZoom) {
      // Only moved along, as far as anything is laid out: no place is kept for a step that will not come.
      anchorRef.current = null
      scrollViewTo(pinch.startScroll)
      return
    }
    anchorRef.current = { sec: pinch.anchorSec, viewPx: pinch.startMidPx }
    // Laid out before the pen is asked where it is: its stroke begins on the loop as it will be drawn.
    flushSync(() => onZoomChange(pinch.startZoom))
  }

  // The room hears every finger before the field and its strokes do: a second
  // one landing with the first makes the two a pinch.
  function handleRoomPointerDownCapture(event: ReactPointerEvent<HTMLDivElement>) {
    if (pointerKind(event) !== 'touch') return
    // With the pen at work every touch is its hand: the field's handlers keep those out.
    if (pencil && penWatch.seen && penWatch.atWork()) return
    const fingers = fingersRef.current
    const now = performance.now()
    // A palm the pen took the view from is still on the screen, and is no finger to pinch with.
    const others = [...fingers.entries()].filter(([id, other]) => id !== event.pointerId && !other.palm)
    const finger: Finger = {
      startX: event.clientX,
      startY: event.clientY,
      x: event.clientX,
      y: event.clientY,
      at: now,
      spent: false,
    }
    fingers.set(event.pointerId, finger)
    // Landing with two that may be a tap, it makes theirs a tap of three; landing any later, no tap at all.
    if (fingerTapRef.current) joinFingerTap(fingerTapRef.current, event.pointerId, now)
    if (pinchRef.current) {
      // A third finger has nothing to hold.
      finger.spent = true
      event.stopPropagation()
      return
    }
    if (others.length !== 1) return
    const [firstId, first] = others[0]
    if (palmsRef.current.has(firstId)) return
    // Two fingers pinch when they land together. One that has been down a
    // while keeps what it is doing, or is a hand at rest: the second is no pinch.
    if (!first.spent && now - first.at > PINCH_LAND_MS) return
    const pinch = pinchOf(firstId, event.pointerId)
    if (!pinch) return
    // Two that are both new to the field may be a tap; one that stayed down from a pinch before is not.
    if (!first.spent) fingerTapRef.current = startFingerTap(first.at, firstId, event.pointerId)
    takeBack(firstId)
    pinchRef.current = pinch
    first.spent = true
    finger.spent = true
    event.stopPropagation()
    for (const id of [firstId, event.pointerId]) {
      try {
        event.currentTarget.setPointerCapture(id)
      } catch {
        // No capture for this pointer; the pinch still follows it over the room.
      }
    }
  }

  function handleRoomPointerMoveCapture(event: ReactPointerEvent<HTMLDivElement>) {
    const finger = pointerKind(event) === 'touch' ? fingersRef.current.get(event.pointerId) : undefined
    if (!finger) return
    finger.x = event.clientX
    finger.y = event.clientY
    if (fingerTapRef.current) {
      const travelPx = Math.hypot(finger.x - finger.startX, finger.y - finger.startY)
      strayFingerTap(fingerTapRef.current, event.pointerId, travelPx)
    }
    if (!finger.spent) return
    event.stopPropagation()
    const pinch = pinchRef.current
    if (!pinch || (pinch.a !== event.pointerId && pinch.b !== event.pointerId)) return
    pinchMovedRef.current = true
    askForFrame()
  }

  /** A finger lifted, or was taken back: a pinch it was half of is over, and the other finger waits to lift. */
  function handleRoomPointerEndCapture(event: ReactPointerEvent<HTMLDivElement>) {
    const finger = pointerKind(event) === 'touch' ? fingersRef.current.get(event.pointerId) : undefined
    if (!finger) return
    const pinch = pinchRef.current
    if (pinch && (pinch.a === event.pointerId || pinch.b === event.pointerId)) {
      // Where the two were as this one lifts is read while both are still known.
      readPinch()
      pinchRef.current = null
    }
    fingersRef.current.delete(event.pointerId)
    if (finger.spent) event.stopPropagation()
    fingerGone(event.pointerId, event.type === 'pointercancel')
  }

  // A finger that lifts where the room does not hear it (the stroke under it
  // went, say) is still gone: forgotten once the room's own handlers have had it.
  // The finger whose rest opened a stroke's menu lifts over that menu as a rule: lifted, it was a finger and
  // the menu is its own; taken back by the system, it was none, and the menu goes with it.
  useEffect(() => {
    const lifted = (event: PointerEvent) => {
      if (event.pointerType !== 'touch') return
      const id = event.pointerId
      const menuHand = menuHandRef.current
      if (menuHand?.pointerId === id) {
        menuHandRef.current = null
        if (event.type === 'pointercancel') takeMenuBackRef.current(menuHand)
      }
      const finger = fingersRef.current.get(id)
      if (!finger) return
      window.setTimeout(() => {
        if (fingersRef.current.get(id) !== finger) return
        fingersRef.current.delete(id)
        const pinch = pinchRef.current
        if (pinch && (pinch.a === id || pinch.b === id)) pinchRef.current = null
        // Not heard where it lifted, it is no finger of a tap either.
        const tap = fingerTapRef.current
        if (!tap) return
        liftFingerTap(tap, id, performance.now(), true)
        if (fingerTapOver(tap)) fingerTapRef.current = null
      })
    }
    window.addEventListener('pointerup', lifted, true)
    window.addEventListener('pointercancel', lifted, true)
    return () => {
      window.removeEventListener('pointerup', lifted, true)
      window.removeEventListener('pointercancel', lifted, true)
    }
  }, [])
  const loopPxRef = useRef(0)
  // Where in the pane the end of the brace was let go, until the loop is laid out again.
  const heldEndRef = useRef<number | null>(null)
  // The end of the brace, dragged: for as long as it is, the scale stands still (see `use-length-drag`).
  const lengthDrag = useLengthDrag({
    viewRef,
    extentRef,
    bars,
    pxPerBeat: size.width > 0 ? size.width / fieldBeats : 0,
    onBarsChange,
    onGestureStart,
    onGestureEnd: () => {
      // Let go: where the end of the piece is in the pane now, before the loop
      // is fitted again, or just inside the pane when it was let go past an edge.
      const view = viewRef.current
      heldEndRef.current = view ? heldInPane(loopPxRef.current - view.scrollLeft, view.clientWidth) : null
      // Zoomed in, the end let go is a place looked at by hand: following
      // waits there, as after a scroll, and does not turn back to the playhead.
      if (zoomRef.current > ZOOM_MIN) holdFollowForScroll()
      onGestureEnd()
    },
    onHold: () => onFollowHold('edit'),
    onScroll: (scrollLeft) => {
      ownScrollRef.current = scrollLeft
      scroll.set(scrollLeft)
    },
  })
  // The end of the brace is there to drag where the length can be changed, out of focus mode.
  const braceEnd = onBarsChange !== undefined && !focus
  // Taken away while it is held (focus mode from its key, with the button
  // down), it has nothing left for the pointer to be let go of: the drag ends here.
  useEffect(() => {
    if (!braceEnd) lengthDrag.letGo()
    // Only the end going away can leave a drag without it.
  }, [braceEnd])
  const lengthView = lengthDrag.view
  const lengthDragging = lengthView !== null
  const lengthDraggingRef = useRef(false)
  lengthDraggingRef.current = lengthDragging
  // How wide the loop is drawn: what the pane measured, or while the end is dragged, its bars at the scale the drag began at.
  const loopPx = lengthView ? fieldBeats * lengthView.pxPerBeat : size.width
  // A piece made shorter cuts a sketch at its end, and one that starts past it is not on the field, as with a
  // stroke; nothing of either is lost, and a longer piece has them again.
  const loopSec = LOOP_LENGTH_SEC
  const sketchesOnField = useMemo(
    () => sketches.flatMap((sketch) => sketchOnField(sketch, loopSec) ?? []),
    [sketches, loopSec],
  )
  // The sketches the field was handed before, on it or past its end: only one that is not among them was
  // drawn just now, and its question takes the keyboard.
  const sketchesSeenRef = useRef<ReadonlySet<string>>(new Set())
  useEffect(() => {
    sketchesSeenRef.current = new Set(sketches.map((sketch) => sketch.id))
  }, [sketches])
  loopPxRef.current = loopPx
  const [hover, setHover] = useState<Hover | null>(null)
  const hoverRef = useRef<Hover | null>(null)

  function showHover(next: Hover | null) {
    if (sameHover(hoverRef.current, next)) return
    const part = next?.part ?? null
    if ((hoverRef.current?.part ?? null) !== part) onHoverChange?.(part)
    hoverRef.current = next
    setHover(next)
  }

  // Another tool reads the same place on a stroke differently; the next move says how.
  useEffect(() => {
    if (hoverRef.current === null) return
    hoverRef.current = null
    setHover(null)
    onHoverChange?.(null)
    // Only a change of tool clears it; the callback is whatever it is by then.
  }, [tool])

  // A stroke deleted or cleared under a still pointer takes its hover with it.
  useEffect(() => {
    const hovered = hoverRef.current
    if (hovered === null || regions.some((region) => region.id === hovered.clipId)) return
    hoverRef.current = null
    setHover(null)
    onHoverChange?.(null)
    // Only the strokes changing can orphan a hover.
  }, [regions])

  // A stroke taken off the field while it is held (an undo took back its paint,
  // say) has nothing left for the pointer to be let go of: the drag ends here,
  // and the edit it began with it.
  useEffect(() => {
    const held = clipDrag.strokeId()
    if (held === null || regions.some((region) => region.id === held)) return
    handDragRef.current = null
    clipDrag.cancel()
    // Only the strokes changing can take it away.
  }, [regions])

  function scrollViewTo(px: number) {
    const view = viewRef.current
    if (!view) return
    view.scrollLeft = px
    ownScrollRef.current = view.scrollLeft
    scroll.set(view.scrollLeft)
  }

  useLayoutEffect(() => {
    const room = roomRef.current
    if (!room) return
    const measure = () => {
      setSize((previous) =>
        previous.width === room.clientWidth && previous.height === room.clientHeight
          ? previous
          : { width: room.clientWidth, height: room.clientHeight },
      )
      // A pane made narrower can push the scroll back by itself; that is no hand on it.
      const view = viewRef.current
      if (view) {
        viewPxRef.current = view.clientWidth
        paneWidthRef.current = view.getBoundingClientRect().width
        ownScrollRef.current = view.scrollLeft
        scroll.set(view.scrollLeft)
      }
    }
    measure()
    if (typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(measure)
    observer.observe(room)
    // The pane itself too: zoomed in, a pane made wider leaves the loop inside it as wide as it was.
    if (viewRef.current) observer.observe(viewRef.current)
    return () => observer.disconnect()
  }, [])

  // A new zoom: the lane is already as wide as it will be, so measure it now
  // (not a frame later, with the strokes drawn at the old scale) and keep
  // what was looked at where it was.
  useLayoutEffect(() => {
    // The scale stands still while the end of the brace is held, under a zoom
    // key as under the wheel: the pane stays where it is, and is laid out at
    // the new zoom around the end once that is let go. Until then the zoom is
    // not one that has been laid out, so letting go brings this back to it.
    if (lengthDragging) return
    const view = viewRef.current
    const lane = roomRef.current
    const previousZoom = viewZoomRef.current
    viewZoomRef.current = zoom
    if (!view || !lane || previousZoom === zoom) return
    const viewPx = view.clientWidth
    viewPxRef.current = viewPx
    const pointed = anchorRef.current
    const anchor =
      pointed ??
      zoomAnchor(playhead.get(), (viewPx * previousZoom) / LOOP_LENGTH_SEC, ownScrollRef.current, viewPx)
    anchorRef.current = null
    const contentPx = lane.clientWidth
    const contentHeight = lane.clientHeight
    const scale = contentPx / LOOP_LENGTH_SEC
    setSize((previous) =>
      previous.width === contentPx && previous.height === contentHeight
        ? previous
        : { width: contentPx, height: contentHeight },
    )
    scrollViewTo(scrollForAnchor(anchor, scale, viewPx, contentPx))
    // Kept only where the place could stay: at an end of the loop it could not, and the next step reads what is there.
    keptPlaceRef.current =
      pointed && Math.abs(pointed.sec * scale - pointed.viewPx - view.scrollLeft) <= 1
        ? { ...pointed, scrollLeft: view.scrollLeft, contentPx }
        : null
    // Zooming in on a place pointed at is looking there by hand: where
    // following would leave it for the playhead, following waits, as after a scroll.
    // (The playhead on its whole pixel, as following sees it: at the pane's very edge the two agree.)
    const leaves = followScroll({
      playheadPx: Math.round(playhead.get() * scale),
      scrollLeft: view.scrollLeft,
      viewPx,
      contentPx,
    })
    if (pointed && leaves !== null) holdFollowForScroll()
  }, [zoom, lengthDragging])

  // Ctrl/Cmd and the wheel (a pinch on a trackpad) zoom around the pointer.
  // The field has no rows to scroll through, so zoomed in a plain wheel moves
  // along the loop. Listened to here because React's wheel listener is passive.
  useEffect(() => {
    const view = viewRef.current
    if (!view) return
    const onWheel = (event: WheelEvent) => {
      const lines = event.deltaMode === 1 ? WHEEL_LINE_PX : 1
      if (event.ctrlKey || event.metaKey) {
        event.preventDefault()
        // The scale stands still while the end of the brace is dragged.
        if (lengthDraggingRef.current) return
        const next = wheelZoom(zoomRef.current, event.deltaY * lines)
        if (next === zoomRef.current) return
        const bounds = view.getBoundingClientRect()
        const lane = roomRef.current
        const viewPx = Math.min(bounds.width, Math.max(0, event.clientX - bounds.left))
        const contentPx = lane?.clientWidth ?? 0
        const pxPerSec = contentPx / LOOP_LENGTH_SEC
        // The place under the pointer: counted from the one the last step kept
        // while the loop lies as that step left it, and read off the scroll otherwise.
        const kept = keptPlaceRef.current
        const from =
          kept && kept.scrollLeft === view.scrollLeft && kept.contentPx === contentPx
            ? kept
            : { sec: pxPerSec > 0 ? view.scrollLeft / pxPerSec : 0, viewPx: 0 }
        // While the view scrolls along with the playhead there is no place to
        // point at: the zoom keeps the playhead where it is instead.
        anchorRef.current =
          pxPerSec > 0 && !centringRef.current ? { sec: from.sec + (viewPx - from.viewPx) / pxPerSec, viewPx } : null
        // Several wheel steps can land before the frame: each builds on the last.
        zoomInThisFrame(next)
        return
      }
      if (zoomRef.current <= 1 || event.shiftKey || event.deltaX !== 0 || event.deltaY === 0) return
      event.preventDefault()
      view.scrollLeft += event.deltaY * lines
    }
    view.addEventListener('wheel', onWheel, { passive: false })
    return () => view.removeEventListener('wheel', onWheel)
  }, [])

  // Safari offers a pinch to the page as gesture events of its own, besides
  // the pointers: on the field the pinch is the field's, and the page stays as it is.
  useEffect(() => {
    const room = roomRef.current
    if (!room) return
    const keep = (event: Event) => event.preventDefault()
    room.addEventListener('gesturestart', keep)
    room.addEventListener('gesturechange', keep)
    return () => {
      room.removeEventListener('gesturestart', keep)
      room.removeEventListener('gesturechange', keep)
    }
  }, [])

  const pxPerSec = loopPx > 0 ? loopPx / LOOP_LENGTH_SEC : 0

  // A piece made shorter zooms in less far: the zoom comes back to what it
  // allows, before anything is painted at a zoom the piece has no room for.
  // The scale stands still while the end of the brace is held, as it does
  // under a wheel, so the zoom waits there for the end to be let go, and is
  // then laid out around the end.
  useLayoutEffect(() => {
    if (lengthDragging) return
    const most = zoomMax(bars)
    if (zoom <= most) return
    const held = heldEndRef.current
    if (held !== null) anchorRef.current = { sec: LOOP_LENGTH_SEC, viewPx: held }
    onZoomChangeRef.current(most)
  }, [bars, lengthDragging, zoom])

  // The end of the brace was let go: the loop is fitted to the pane again, so
  // measure it now, not a frame later with the strokes drawn at the drag's
  // scale, and keep the end of the piece in the pane, where it was held or as
  // near to it as the piece reaches.
  useLayoutEffect(() => {
    const room = roomRef.current
    const view = viewRef.current
    if (lengthDragging || !room || !view) return
    const held = heldEndRef.current
    heldEndRef.current = null
    setSize((previous) =>
      previous.width === room.clientWidth && previous.height === room.clientHeight
        ? previous
        : { width: room.clientWidth, height: room.clientHeight },
    )
    // (A zoom on its way back, above, lays the pane out around the end itself.)
    if (held !== null && zoomRef.current <= zoomMax(bars)) {
      view.scrollLeft = Math.max(0, room.clientWidth - held)
    }
    ownScrollRef.current = view.scrollLeft
    scroll.set(view.scrollLeft)
  }, [lengthDragging])

  // Following's own move. Nothing is read back from the pane: on a frame that
  // would lay the page out a second time. The scroll event that follows says
  // where the pane really is, to the fraction of a pixel, and knows a pane
  // that stopped at its own end from a hand on it.
  function followViewTo(px: number, fromPx: number) {
    const view = viewRef.current
    if (!view || px === fromPx) return
    view.scrollLeft = px
    ownScrollRef.current = px
    scroll.set(px)
  }

  // Following. Stopped, the view goes to a playhead that is out of sight.
  // Playing, it holds the playhead in the middle and the loop runs past; it
  // is put there at once, on Play as on any frame, and on Stop it goes where
  // Play will hold the playhead, so that the next Play moves nothing.
  // `onFrame` is the playhead moving, told by its store outside any render:
  // every frame while the transport plays. It goes by what was last measured
  // then, and asks the page nothing.
  const followPlayhead = (onFrame: boolean, stopped = false) => {
    const view = viewRef.current
    // The pane is the drag's while the end of the brace is held.
    if (!follow || !view || pxPerSec <= 0 || lengthDragging) return
    // The whole loop is in the pane: there is nowhere to go, and nothing to measure on every frame to find that out.
    if (zoom <= ZOOM_MIN) return
    // A hand on the pane a moment ago: the render that makes following wait is on its way.
    if (performance.now() - handScrollAtRef.current < HAND_SCROLL_MS) return
    let scrollLeft = ownScrollRef.current
    if (!onFrame) {
      // Just laid out at another zoom: this runs again once the new width is known.
      if (roomRef.current?.clientWidth !== size.width) return
      scrollLeft = view.scrollLeft
      // Moved by hand since this last looked: the scroll event that makes following wait is on its way.
      if (playing && Math.abs(scrollLeft - ownScrollRef.current) >= 1) return
      viewPxRef.current = view.clientWidth
    }
    const extent = {
      // On a whole pixel, as the playhead is drawn.
      playheadPx: Math.round(playhead.get() * pxPerSec),
      scrollLeft,
      viewPx: viewPxRef.current,
      contentPx: size.width,
    }
    const next = playing || stopped ? centredScroll(extent) : followScroll(extent)
    if (next !== null) followViewTo(next, scrollLeft)
  }
  const followRef = useRef(followPlayhead)
  followRef.current = followPlayhead

  // The playhead moved: the view goes with it in the same turn, before the
  // frame is drawn, and the timeline is not rendered for it.
  useLayoutEffect(() => playhead.subscribe(() => followRef.current(true)), [playhead])

  // What following goes by besides the playhead: it looks again when one of these is another.
  useLayoutEffect(() => {
    const stopped = wasPlayingRef.current && !playing
    wasPlayingRef.current = playing
    followPlayhead(false, stopped)
  }, [follow, playing, pxPerSec, size.width, lengthDragging])

  function handleViewScroll() {
    const view = viewRef.current
    if (!view) return
    const at = view.scrollLeft
    // Following asked for more than the pane has: stopping at its own last
    // pixel is still following's move. Only then is the pane asked how long it is.
    const own =
      Math.abs(at - ownScrollRef.current) < 1 ||
      (ownScrollRef.current > at && at >= view.scrollWidth - view.clientWidth - 1)
    scroll.set(at)
    ownScrollRef.current = at
    if (!own) holdFollowForScroll()
  }

  // The ruler counts time, at round seconds: its labels stand where the
  // zoom has room for them, and the field has one faint line under each. The
  // beats and bars strokes snap to are underneath and are not drawn.
  // How long the piece is at its tempo: its bars, in seconds.
  const pieceLengthSec = pieceSec(bars)
  const rulerPxPerSec = (loopPx > 0 ? loopPx : UNMEASURED_LOOP_PX) / pieceLengthSec
  const scale = rulerScale(rulerPxPerSec)
  // Read by tempo the ruler counts bars and beats, and the field has the lines of the grid what is placed lands on.
  const byTempo = time.by === 'bpm'
  const pxPerBeat = (loopPx > 0 ? loopPx : UNMEASURED_LOOP_PX) / fieldBeats
  const barScale = byTempo ? barRulerScale(pxPerBeat, time.signature) : null
  const lengthWords = pieceWords(bars, byTempo)
  // The pane the loop is seen through; nothing before it is measured, and then every mark is on the page.
  const panePx = lengthView ? (viewRef.current?.clientWidth ?? 0) : size.width / zoom
  // The whole room in the pane, however tall the pane is: nothing painted is ever under its edge.
  const rowPx = rowPxFor(size.height)
  const fieldPx = ROOM_ROWS * rowPx
  // The room is whole rows tall: what is left of its pane lies under the last one.
  const footSparePx = Math.max(0, Math.round(size.height - fieldPx))
  // The place the playhead was put shows once it has run on from there.
  const startMarked = usePlayheadSelector(playhead, (sec) => Math.abs(startSec - sec) > 0.005)
  const startPx = startSec * pxPerSec

  const crossfaded = useMemo(() => crossfadedEdges(regions, clipFades), [regions, clipFades])

  /** Where a pointer is on the field: its second, its y and the row under it. */
  function locate(event: { clientX: number; clientY: number }) {
    const bounds = laneRef.current?.getBoundingClientRect()
    if (!bounds || bounds.width <= 0) return null
    const x = Math.min(bounds.width, Math.max(0, event.clientX - bounds.left))
    const y = Math.min(bounds.height, Math.max(0, event.clientY - bounds.top))
    return {
      sec: (x / bounds.width) * LOOP_LENGTH_SEC,
      y,
      row: Math.min(ROOM_ROWS - 1, Math.floor(y / rowPx)),
    }
  }

  /** Where on the timeline a stroke's menu is asked for, and the step a cut there lands on. */
  function menuPlace(event: { clientX: number; clientY: number }, stepSec: number): StrokeMenuPlace | undefined {
    const at = locate(event)
    return at ? { sec: at.sec, stepSec } : undefined
  }

  function strokeUnder(target: EventTarget | null): { id: string; element: HTMLElement } | null {
    const element = (target as HTMLElement | null)?.closest<HTMLElement>('[data-region]')
    const id = element?.dataset.region
    return element && id ? { id, element } : null
  }

  /**
   * A right-click on a stroke asks for the stroke's menu (`stroke-menu.tsx`), whatever tool is in hand, and
   * selects it. Anywhere else on the field it is the browser's.
   *
   * A finger asks by resting on a stroke it has taken hold of, which the field times itself (`STROKE_HOLD_MS`):
   * not every browser says a long press. Where one says it sooner, while the finger is still at rest on its
   * stroke, that is the long press. Said later, the menu is open already and stays (`context-menu.tsx`). A
   * finger that has begun to drag, or works with another tool than Select, keeps what it is doing: its long
   * press is the browser's.
   */
  function handleFieldContextMenu(event: ReactMouseEvent<HTMLDivElement>) {
    if (!onStrokeMenu || onPerformPress) return
    if ((event.nativeEvent as Partial<PointerEvent>).pointerType === 'touch') {
      const hold = strokeHoldRef.current
      if (!hold || strokeUnder(event.target)?.id !== hold.clipId) return
      event.preventDefault()
      strokeHeldRef.current(hold)
      return
    }
    const pressed = strokeUnder(event.target)
    if (!pressed || !regionsRef.current.some((region) => region.id === pressed.id)) return
    event.preventDefault()
    // A stroke that is one of several selected keeps them all: its menu is about the selection.
    if (pressed.id !== selectedIdRef.current && !alsoSelected?.has(pressed.id)) onSelect(pressed.id)
    // The key that lets a drag go of the grid lets the menu's cut go of it too.
    onStrokeMenu(pressed.id, { x: event.clientX, y: event.clientY }, menuPlace(event, dragSnapSec(event)))
  }

  function capture(event: ReactPointerEvent<HTMLElement>) {
    try {
      event.currentTarget.setPointerCapture(event.pointerId)
    } catch {
      // No capture for this pointer; the gesture still follows moves over the field.
    }
  }

  // A sample being dragged in from the browser: where it would land, and the stroke it would be.
  const carried = useSampleDragGhost({
    dragged,
    decodedSec: dragged ? (sampleInfo.get(dragged.sampleId)?.durationSec ?? null) : null,
    laneRef,
    viewRef,
    rowPx,
    // Let go just beside the field, it lands at the nearest place on it: left of the start is the start.
    onDropBeside: (event, place) => {
      const payload = event.dataTransfer ? readSampleDragData(event.dataTransfer) : null
      if (payload) onDropSample(payload, place.startSec, place.row)
    },
    // Carried by a pointer (a sound of the hand): it lands where the pointer lifted, or the carry is over.
    onPointerDrop: (place) => {
      if (dragged && place) onDropSample(dragged, place.startSec, place.row)
      else onDragEnd?.()
    },
  })

  // The stroke a carried visual is over: it is marked on the element itself, so the field is not drawn again as the drag moves.
  const visualOver = useRef<HTMLElement | null>(null)
  function markVisualOver(element: HTMLElement | null) {
    if (visualOver.current === element) return
    visualOver.current?.removeAttribute('data-visual-over')
    element?.setAttribute('data-visual-over', '')
    visualOver.current = element
  }

  function handleDrop(event: DragEvent<HTMLDivElement>) {
    event.preventDefault()
    // A visual let go on a stroke is linked to it; on the open field it is the page's to place.
    if (visuals && carriesVisual(event)) {
      markVisualOver(null)
      const carried = readVisualDragData(event.dataTransfer)
      if (carried) visuals.onDrop(carried, strokeUnder(event.target)?.id ?? null)
      return
    }
    const payload = readSampleDragData(event.dataTransfer)
    const at = locate(event)
    if (!payload || !at) return
    // The stroke shown during the drag is the size the drop makes it.
    const rows = dragged?.sampleId === payload.sampleId ? dragged.rows : (brush?.rows ?? DEFAULT_STROKE_ROWS)
    // On the nearest line, and never on one past the end of the piece.
    onDropSample(payload, snapDropSec(at.sec), paintRow(at.y, rows, rowPx))
  }

  /** The brush comes down and lays its stroke. `sounding` while the pointer is still down: the brush is heard as long as it is held. */
  function beginPaint(
    pointerId: number,
    region: SampleRegion,
    press: { anchorSec: number; originX: number; originY: number; at: number; overId: string | null; pen: PenStroke | null },
    sounding: boolean,
  ) {
    holdFollowForEdit(pointerId)
    gestureRef.current = { kind: 'paint', pointerId, id: region.id, ...press, moved: false }
    onGestureStart()
    onClipAdd(region)
    onSelect(region.id)
    if (sounding) onPaintStart(region.sampleId)
  }

  /** The brush on a ghost keeps it, and every other ghost the drag passes over. */
  function beginKeep(pointerId: number, proposalId: string) {
    holdFollowForEdit(pointerId)
    gestureRef.current = { kind: 'keep', pointerId }
    onGestureStart()
    onProposalKeep?.(proposalId)
  }

  /**
   * The automate tool on a stroke: it takes the point that is there, or adds
   * one, and with Alt takes one away. True when it has hold of a point.
   */
  function beginAutomate(
    pointerId: number,
    clipId: string,
    press: {
      x: number
      y: number
      bounds: DOMRect
      element: HTMLElement
      originX: number
      originY: number
      altKey: boolean
    },
  ): boolean {
    const clip = regionsRef.current.find((region) => region.id === clipId)
    if (!clip) return false
    const { x, y, bounds } = press
    holdFollowForEdit(pointerId)
    onSelect(clip.id)
    const existing = automationNodeAt(clip, x, y, bounds.width, bounds.height)
    if (existing >= 0 && press.altKey) {
      onClipChange(removeAutomationPoint(clip, existing))
      return false
    }
    // A node added and then dragged into place is one edit.
    onGestureStart()
    const grab = automationAt(x, y, bounds.width, bounds.height)
    let index = existing
    let origin = clip.automation[existing]
    if (index < 0) {
      const added = addAutomationPoint(clip, grab[0], grab[1])
      onClipChange(added.clip)
      index = added.index
      origin = added.clip.automation[index]
    }
    gestureRef.current = {
      kind: 'automate',
      pointerId,
      clipId: clip.id,
      before: clip,
      index,
      bounds,
      element: press.element,
      origin,
      grab,
      originX: press.originX,
      originY: press.originY,
      moved: false,
    }
    showHover({ clipId: clip.id, part: 'point', node: index, ghost: null })
    return true
  }

  /** A finger's press waits: the field has the pointer, and nothing else has happened yet. */
  function waitAlone(event: ReactPointerEvent<HTMLElement>, what: Waiting) {
    capture(event)
    event.preventDefault()
    clearWaitTimer()
    const pointerId = event.pointerId
    gestureRef.current = {
      kind: 'wait',
      pointerId,
      originX: event.clientX,
      originY: event.clientY,
      at: performance.now(),
      what,
    }
    waitTimerRef.current = window.setTimeout(() => {
      waitTimerRef.current = null
      aloneRef.current(pointerId)
    }, PINCH_LAND_MS)
  }

  /**
   * The finger that waited was alone: its press goes ahead, as a mouse's does
   * at once. `held` while it is still down. Lifted, it was a tap, and the
   * brush lays its stroke without sounding.
   */
  function beginWaiting(gesture: Extract<Gesture, { kind: 'wait' }>, held: boolean) {
    clearWaitTimer()
    gestureRef.current = null
    const { pointerId, originX, originY, at, what } = gesture
    if (what.kind === 'paint') {
      beginPaint(pointerId, what.region, { anchorSec: what.anchorSec, originX, originY, at, overId: what.overId, pen: null }, held)
    } else if (what.kind === 'keep') {
      beginKeep(pointerId, what.proposalId)
    } else {
      const { x, y, bounds, element } = what
      beginAutomate(pointerId, what.clipId, { x, y, bounds, element, originX, originY, altKey: false })
    }
    // The pointer was the field's while it waited: with nothing begun after all, the field lets go of it.
    if (!gestureRef.current) letGoOfField(pointerId)
  }
  // The timer calls the field as it is now, not as it was when the finger landed.
  aloneRef.current = (pointerId) => {
    const gesture = gestureRef.current
    if (gesture?.kind === 'wait' && gesture.pointerId === pointerId) beginWaiting(gesture, true)
  }

  /** The field takes the pointer of a press that landed on a stroke: its moves and its lifting are the field's to hear. */
  function captureOnField(pointerId: number) {
    try {
      laneRef.current?.setPointerCapture(pointerId)
    } catch {
      // No capture for this pointer; the gesture still follows moves over the field.
    }
  }

  /**
   * A press that never heard its pointer lift leaves no part half dragged out and nothing half carried: the next
   * press on a stroke starts from nothing.
   */
  function letGoOfRangeGesture() {
    const gesture = gestureRef.current
    if (gesture?.kind !== 'range' && gesture?.kind !== 'carry') return
    gestureRef.current = null
    setRangeDraft(null)
    setCarryGhost(null)
  }

  /** The select tool begins to drag out a part: along `clipId`, or as a box from the open field. */
  function beginRange(event: ReactPointerEvent<HTMLElement>, clipId: string | null, reaches: boolean, toggles = false): boolean {
    const at = locate(event)
    if (!at) return false
    gestureRef.current = {
      kind: 'range',
      pointerId: event.pointerId,
      anchorSec: at.sec,
      anchorRow: at.row,
      originX: event.clientX,
      originY: event.clientY,
      clipId,
      reaches,
      toggles,
      moved: false,
    }
    captureOnField(event.pointerId)
    return true
  }

  /** Ctrl and a click on a Mac asks for the menu, as a right-click does: it takes hold of nothing. */
  function asksForMenu(event: { ctrlKey: boolean }): boolean {
    return event.ctrlKey && isMacPlatform()
  }

  /** Whether the stroke is one of the selected part's, or one of several strokes that are selected. */
  function amongSelected(clipId: string): boolean {
    if (rangeRef.current) return rangeRef.current.ids.includes(clipId)
    return alsoSelected !== undefined && alsoSelected.size > 0 && (clipId === selectedIdRef.current || alsoSelected.has(clipId))
  }

  /** The part a drag has reached: both ends on the grid, and from the open field the strokes its box crosses. */
  function rangeDraftAt(
    gesture: Extract<Gesture, { kind: 'range' }>,
    event: { clientX: number; clientY: number; altKey: boolean; metaKey?: boolean },
  ): RangeDraft | null {
    const at = locate(event)
    if (!at) return null
    const step = dragSnapSec(event)
    const one = snapSec(gesture.anchorSec, step)
    const other = snapSec(at.sec, step)
    const fromSec = Math.min(one, other)
    const toSec = Math.max(one, other)
    return {
      fromSec,
      toSec,
      rowA: gesture.anchorRow,
      rowB: at.row,
      ids:
        gesture.clipId !== null
          ? [gesture.clipId]
          : strokesInBox(regionsRef.current, fromSec, toSec, gesture.anchorRow, at.row),
      box: gesture.clipId === null,
    }
  }

  /**
   * What a press on the body of a stroke would carry, when it is more than the stroke: the selected part, pressed
   * inside it, or with no part selected every selected stroke, pressed on one of several. Null for a press that
   * takes hold of the one stroke, as any other does.
   */
  function carriedBy(event: ReactPointerEvent<HTMLElement>, clip: SampleRegion, fades: ClipFades): readonly PartBox[] | null {
    if (clipDrag.targetAt(event, clip, fades, handOn(pointerKind(event), clip.id)) !== 'move') return null
    const at = locate(event)
    if (!at) return null
    const selectedRange = rangeRef.current
    if (selectedRange) {
      return rangeCovers(selectedRange, clip, at.sec) ? partBoxes(regionsRef.current, selectedRange) : null
    }
    if (!alsoSelected || alsoSelected.size === 0) return null
    const lead = selectedIdRef.current
    if (clip.id !== lead && !alsoSelected.has(clip.id)) return null
    const chosen = regionsRef.current.filter((region) => region.id === lead || alsoSelected.has(region.id))
    return chosen.length > 1 ? partBoxes(regionsRef.current, wholeRange(chosen)) : null
  }

  /** Where a carry has got to: on the grid by its first second unless the key that leaves it is held, and no further than the field goes. */
  function carryGhostAt(
    gesture: Extract<Gesture, { kind: 'carry' }>,
    event: { clientX: number; clientY: number; altKey: boolean; metaKey?: boolean; ctrlKey?: boolean },
  ): CarryGhost | null {
    const at = locate(event)
    if (!at || gesture.boxes.length === 0) return null
    const first = Math.min(...gesture.boxes.map((box) => box.fromSec))
    const bySec = snapSec(first + at.sec - gesture.anchorSec, dragMovesFree(event) ? 0 : gridSec()) - first
    const byRows = rowPx > 0 ? (at.y - gesture.anchorY) / rowPx : 0
    return {
      boxes: gesture.boxes,
      ...heldInRoom(carryRoom(gesture.boxes, LOOP_LENGTH_SEC, ROOM_ROWS), bySec, byRows),
      copy: dragCopies(event),
    }
  }

  function handleFieldPointerDown(event: ReactPointerEvent<HTMLDivElement>) {
    const kind = pointerKind(event)
    lastKindRef.current = kind
    // The eraser end of a pen is a button of its own.
    const eraser = isEraserEnd(event)
    if (event.button !== 0 && !eraser) return
    if (unheard(event)) return
    // Performing: no tool is at work. A press on a stroke is the performance's, and the open field takes none.
    if (onPerformPress) {
      const played = strokeUnder(event.target)
      const clip = played && regionsRef.current.find((region) => region.id === played.id)
      if (clip) {
        event.preventDefault()
        onPerformPress(clip)
      }
      return
    }
    // Read from the watch, not the last render: the pen that is seen first is this one.
    const penAndHand = pencil && penWatch.seen
    if (kind === 'pen' && penAndHand) penTakesOver()
    // What this pointer does here: the pen and the hand each have a tool of their own.
    const tool = toolOf(event)
    const at = locate(event)
    if (!at) return
    const pressed = strokeUnder(event.target)
    // A ghost takes no pointer of its own: what a press on one means is the tool's.
    const proposed = proposalAt(proposalsRef.current, at.sec, at.row)

    // The brush clicked a stroke a moment ago, and here it is again: a
    // double-click on that stroke. It lays nothing, what the first click laid
    // goes again, and the stroke's effects are asked for, as with the select tool.
    const clicked = brushClickRef.current
    brushClickRef.current = null
    if (
      tool === 'paint' &&
      clicked &&
      performance.now() - clicked.at <= DOUBLE_CLICK_MS &&
      Math.hypot(event.clientX - clicked.x, event.clientY - clicked.y) <= DOUBLE_CLICK_SLOP_PX &&
      regionsRef.current.some((region) => region.id === clicked.overId)
    ) {
      event.preventDefault()
      if (clicked.laidId !== null) (onPaintTakeBack ?? onClipRemove)(clicked.laidId)
      onSelect(clicked.overId)
      onOpenChain?.(clicked.overId)
      return
    }

    // A sketch: with its own tool anywhere, and with the sketch key held under
    // the brush anywhere and under Select on the open field. (On a stroke,
    // Select's keys are the stroke's own: move free, or carry a copy.)
    const sketching =
      onSketchDraw !== undefined &&
      (tool === 'sketch' ||
        (kind !== 'touch' && dragSketches(event) && (tool === 'paint' || (tool === 'select' && !pressed))))
    if (sketching) {
      holdFollowForEdit(event.pointerId)
      capture(event)
      event.preventDefault()
      const trace = createSketchTrace(pxPerSec > 0 ? SKETCH_STEP_PX / pxPerSec : 0)
      traceSketch(trace, at.sec, at.y)
      gestureRef.current = {
        kind: 'sketch',
        pointerId: event.pointerId,
        anchorSec: at.sec,
        anchorY: at.y,
        originX: event.clientX,
        originY: event.clientY,
        trace,
        moved: false,
      }
      drawing.set(drawnSketch(trace, paintedSpan(at.sec, at.sec, sketchSnapSec(event)), rowPx))
      return
    }

    if (tool === 'erase') {
      holdFollowForEdit(event.pointerId)
      capture(event)
      event.preventDefault()
      gestureRef.current = {
        kind: 'erase',
        pointerId: event.pointerId,
        fromSec: at.sec,
        row: at.row,
        pressedId: pressed?.id ?? null,
        proposalId: proposed?.id ?? null,
        originX: event.clientX,
      }
      setEraseSpan({ fromSec: at.sec, toSec: at.sec, row: at.row })
      return
    }

    // The brush on a ghost keeps it, and every other ghost the drag passes
    // over; it lays down no paint of its own, and needs no sound picked.
    if (tool === 'paint' && proposed) {
      if (kind === 'touch') {
        waitAlone(event, { kind: 'keep', proposalId: proposed.id })
        return
      }
      capture(event)
      event.preventDefault()
      beginKeep(event.pointerId, proposed.id)
      return
    }

    if (tool === 'automate') {
      if (!pressed) return
      if (!regionsRef.current.some((region) => region.id === pressed.id)) return
      const bounds = pressed.element.getBoundingClientRect()
      const x = event.clientX - bounds.left
      const y = event.clientY - bounds.top
      if (kind === 'touch') {
        waitAlone(event, { kind: 'automate', clipId: pressed.id, x, y, bounds, element: pressed.element })
        return
      }
      const press = {
        x,
        y,
        bounds,
        element: pressed.element,
        originX: event.clientX,
        originY: event.clientY,
        altKey: event.altKey,
      }
      if (!beginAutomate(event.pointerId, pressed.id, press)) return
      capture(event)
      event.preventDefault()
      return
    }

    // The select tool edits a stroke that is pressed; the stroke's own handler
    // has already started that drag. The brush paints over whatever is there.
    if (pressed && tool === 'select') return

    if (tool === 'paint' && brush) {
      const stepSec = dragSnapSec(event)
      const span = paintedSpan(at.sec, at.sec, stepSec)
      const info = sampleInfo.get(brush.sampleId)
      const region = createSampleRegion({
        sampleId: brush.sampleId,
        name: brush.name,
        url: brush.url,
        startSec: span.startSec,
        durationSec: span.durationSec,
        sourceDurationSec: info?.durationSec,
        row: paintRow(at.y, brush.rows, rowPx),
        rows: brush.rows,
        fixedLength: true,
      })
      // A pen says how hard it presses, and may turn out to be rubbing.
      const pen: PenStroke | null =
        kind === 'pen'
          ? {
              trace: createPressureTrace(pxPerSec > 0 ? PRESSURE_STEP_PX / pxPerSec : 0),
              scratch: startScratch(event.clientX, at.sec, at.y),
              drawnAt: 0,
            }
          : null
      if (pen && event.pressure > 0) tracePressure(pen.trace, at.sec, event.pressure)
      if (kind === 'touch') {
        waitAlone(event, { kind: 'paint', region, anchorSec: at.sec, overId: pressed?.id ?? null })
        return
      }
      capture(event)
      event.preventDefault()
      beginPaint(
        event.pointerId,
        region,
        {
          anchorSec: at.sec,
          originX: event.clientX,
          originY: event.clientY,
          at: performance.now(),
          overId: pressed?.id ?? null,
          pen,
        },
        true,
      )
      return
    }

    // A finger on the open field is heard when it lifts, if it was a tap: it
    // may be the first of two that pinch, or about to drag the loop along, and
    // with the pencil on a hand rests here as often as it means something.
    if (kind === 'touch') {
      gestureRef.current = {
        kind: 'tap',
        pointerId: event.pointerId,
        originX: event.clientX,
        originY: event.clientY,
        at: performance.now(),
        sec: at.sec,
        proposalId: proposed?.id ?? null,
        playedKey: playedAt(playedRef.current, at.sec, at.row),
      }
      return
    }

    // A ghost under the select tool is listened to, not edited: there is nothing of it to move yet.
    if (tool === 'select' && proposed) {
      onProposalPress?.(proposed)
      return
    }

    // The paint tool with no brush lays nothing; pressed on a stroke twice, it is a double-click on it all the same.
    if (tool === 'paint' && pressed) {
      brushClickRef.current = {
        overId: pressed.id,
        laidId: null,
        at: performance.now(),
        x: event.clientX,
        y: event.clientY,
      }
    }

    // With Shift a selection is being put together: a press that misses a stroke leaves it as it is. With a part
    // selected it moves the part's nearer end when it is let go; dragged, it is a new part.
    if (tool === 'select' && event.shiftKey && (onSelectToggle || onRangeSelect)) {
      if (onRangeSelect && !asksForMenu(event)) beginRange(event, null, rangeRef.current !== null && onRangeReach !== undefined)
      return
    }
    // Open field with the select tool: let go of the selection and move the playhead.
    onSelect(null)
    onSeek(at.sec)
    // And a drag from here is a box: the part of every stroke it crosses.
    if (tool === 'select' && onRangeSelect && !asksForMenu(event)) beginRange(event, null, false)
  }

  function handleFieldPointerMove(event: ReactPointerEvent<HTMLDivElement>) {
    if (palmsRef.current.has(event.pointerId)) return
    const gesture = gestureRef.current
    // Off every stroke with nothing held: there is no part of one to point at.
    if (!gesture && !clipDrag.isDragging() && !strokeUnder(event.target)) showHover(null)
    if (!gesture && !clipDrag.isDragging() && proposalsRef.current.length > 0) {
      const over = locate(event)
      showProposal(over ? proposalAt(proposalsRef.current, over.sec, over.row) : null)
    }
    if (!gesture && !clipDrag.isDragging() && (playedRef.current.length > 0 || hotPlayedRef.current !== null)) {
      const over = locate(event)
      showPlayed(over ? playedAt(playedRef.current, over.sec, over.row) : null)
    }
    if (!gesture || gesture.pointerId !== event.pointerId) return
    if (gesture.kind === 'wait') {
      // Within a tap's reach of where it landed it may still be one of two.
      if (Math.hypot(event.clientX - gesture.originX, event.clientY - gesture.originY) <= TAP_SLOP_PX) return
      // It is on its way somewhere: its press goes ahead, and the next move carries on from there.
      beginWaiting(gesture, true)
      return
    }
    const at = locate(event)
    if (!at) return

    if (gesture.kind === 'keep') {
      const proposed = proposalAt(proposalsRef.current, at.sec, at.row)
      if (proposed) onProposalKeep?.(proposed.id)
      return
    }

    if (gesture.kind === 'tap') {
      // Zoomed in, a finger that drags the open field moves the loop along under it.
      if (zoomRef.current <= ZOOM_MIN || Math.abs(event.clientX - gesture.originX) <= TAP_SLOP_PX) return
      holdFollowForScroll()
      capture(event)
      gestureRef.current = { kind: 'pan', pointerId: gesture.pointerId, lastX: event.clientX }
      return
    }

    if (gesture.kind === 'pan') {
      const view = viewRef.current
      if (view) scrollViewTo(view.scrollLeft - (event.clientX - gesture.lastX))
      gesture.lastX = event.clientX
      return
    }

    if (gesture.kind === 'scratch') {
      followScratch(gesture.scratch, event.clientX, at.sec, at.y, performance.now())
      setEraseSpan(scratchedSpan(gesture.scratch, rowPx, ROOM_ROWS, dragSnapSec(event), LOOP_LENGTH_SEC))
      return
    }

    if (gesture.kind === 'sketch') {
      if (Math.hypot(event.clientX - gesture.originX, event.clientY - gesture.originY) > CLICK_SLOP_PX) {
        gesture.moved = true
      }
      if (!gesture.moved) return
      traceSketch(gesture.trace, at.sec, at.y)
      drawing.set(drawnSketch(gesture.trace, paintedSpan(gesture.anchorSec, at.sec, sketchSnapSec(event)), rowPx))
      return
    }

    if (gesture.kind === 'paint') {
      const pen = gesture.pen
      const now = performance.now()
      if (pen && followScratch(pen.scratch, event.clientX, at.sec, at.y, now)) {
        // Back and forth is no stroke: the pen is rubbing. What it had begun
        // to paint goes, and from here it marks what it will take.
        onPaintEnd()
        onClipRemove(gesture.id)
        gestureRef.current = { kind: 'scratch', pointerId: gesture.pointerId, scratch: pen.scratch }
        setEraseSpan(scratchedSpan(pen.scratch, rowPx, ROOM_ROWS, dragSnapSec(event), LOOP_LENGTH_SEC))
        return
      }
      if (pen && event.pressure > 0) tracePressure(pen.trace, at.sec, event.pressure)
      if (Math.abs(event.clientX - gesture.originX) > CLICK_SLOP_PX) gesture.moved = true
      if (!gesture.moved) return
      const clip = regionsRef.current.find((region) => region.id === gesture.id)
      if (!clip) return
      // A sound that keeps time and ends is painted no longer than it is: the stroke stops growing at its end.
      const span = paintedSpan(gesture.anchorSec, at.sec, dragSnapSec(event), LOOP_LENGTH_SEC, mostLengthSec(clip))
      const grown = span.startSec !== clip.startSec || span.durationSec !== clip.durationSec
      // The level the pen's pressure draws comes with every new length, and a few times a second between them.
      const drawn = pen !== null && (grown || now - pen.drawnAt >= PRESSURE_REDRAW_MS)
      if (!grown && !drawn) return
      if (!pen || !drawn) {
        onClipChange({ ...clip, ...span })
        return
      }
      pen.drawnAt = now
      const automation = pressureLevels(pen.trace, span.startSec, span.durationSec)
      if (!grown && sameLevels(automation, clip.automation)) return
      onClipChange({ ...clip, ...span, automation })
      return
    }

    if (gesture.kind === 'erase') {
      // What is marked is what letting go here would take: both ends on the grid, as the cut has them.
      const step = dragSnapSec(event)
      setEraseSpan({ fromSec: snapSec(gesture.fromSec, step), toSec: snapSec(at.sec, step), row: gesture.row })
      return
    }

    if (gesture.kind === 'range' || gesture.kind === 'carry') {
      // A mouse that moves with no button down let go where the field did not hear it (over a menu, another window).
      if (event.pointerType === 'mouse' && event.buttons === 0) {
        letGoOfRangeGesture()
        return
      }
      if (Math.hypot(event.clientX - gesture.originX, event.clientY - gesture.originY) > PART_SLOP_PX) {
        gesture.moved = true
      }
      if (!gesture.moved) return
      // What is drawn is what letting go here would select, or where what is carried would land.
      if (gesture.kind === 'range') setRangeDraft(rangeDraftAt(gesture, event))
      else setCarryGhost(carryGhostAt(gesture, event))
      return
    }

    // A press that has not moved leaves the point where it is: its node is
    // drawn pulled in from a rounded end, so the pointer is rarely right on it.
    if (!gesture.moved) {
      if (event.clientX === gesture.originX && event.clientY === gesture.originY) return
      gesture.moved = true
    }
    const clip = regionsRef.current.find((region) => region.id === gesture.clipId)
    if (!clip) return
    // Where the stroke is drawn now, not where it was pressed: the wheel or a zoom can have moved it under the pointer.
    const drawn = gesture.element.getBoundingClientRect()
    const bounds = drawn.width > 0 ? drawn : gesture.bounds
    const pointer = automationAt(event.clientX - bounds.left, event.clientY - bounds.top, bounds.width, bounds.height)
    const [t, value] = dragAutomationPoint(gesture.origin, gesture.grab, pointer)
    onClipChange(moveAutomationPoint(clip, gesture.index, t, value))
  }

  function handleFieldPointerUp(event: ReactPointerEvent<HTMLDivElement>) {
    endFieldPointer(event, false)
  }

  /** A pointer the system took back: what it was doing ends, and what only happens on letting go does not. */
  function handleFieldPointerCancel(event: ReactPointerEvent<HTMLDivElement>) {
    endFieldPointer(event, true)
  }

  function endFieldPointer(event: ReactPointerEvent<HTMLDivElement>, cancelled: boolean) {
    // A palm lifting: it was never heard.
    if (palmsRef.current.delete(event.pointerId)) return
    let gesture = gestureRef.current
    if (!gesture || gesture.pointerId !== event.pointerId) return
    // A finger that waited and has lifted was a tap: what its press does, it does now.
    const tapped = gesture.kind === 'wait' && !cancelled ? gesture.what : null
    if (gesture.kind === 'wait' && !cancelled) {
      beginWaiting(gesture, false)
      gesture = gestureRef.current
      if (!gesture) return
    }
    gestureRef.current = null
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId)
    }
    if (cancelled) {
      takeBackGesture(gesture)
      return
    }
    if (gesture.kind === 'pan' || gesture.kind === 'wait') return

    if (gesture.kind === 'tap') {
      const wandered =
        Math.hypot(event.clientX - gesture.originX, event.clientY - gesture.originY) > TAP_SLOP_PX
      if (wandered || performance.now() - gesture.at > TAP_MS) return
      // What a press with the select tool does: a section played is kept, a
      // ghost is listened to, and the open field lets go of the selection and
      // takes the playhead.
      const ghost = playedRef.current.find((piece) => piece.key === gesture.playedKey)
      if (ghost) {
        if (!ghost.landing) onKeepPlayed(ghost.section, ghost.from)
        return
      }
      const proposed = proposalsRef.current.find((proposal) => proposal.id === gesture.proposalId)
      if (proposed) {
        onProposalPress?.(proposed)
        return
      }
      onSelect(null)
      onSeek(gesture.sec)
      return
    }

    if (gesture.kind === 'scratch') {
      setEraseSpan(null)
      const span = scratchedSpan(gesture.scratch, rowPx, ROOM_ROWS, dragSnapSec(event), LOOP_LENGTH_SEC)
      // A ghost has no paint to rub a gap in: a scratch across it drops it whole.
      for (const proposal of proposalsUnderErase(
        proposalsRef.current,
        span.row,
        span.fromSec,
        span.toSec,
        span.rows,
      )) {
        onProposalDrop?.(proposal.id)
      }
      for (const region of strokesUnderErase(
        regionsRef.current,
        span.row,
        span.fromSec,
        span.toSec,
        span.rows,
      )) {
        onErase(region.id, span.fromSec, span.toSec)
      }
      // The edit the stroke began: the paint laid and taken back, and what was rubbed out, are one step.
      onGestureEnd()
      return
    }

    if (gesture.kind === 'paint') {
      onPaintEnd()
      const paintedId = gesture.id
      // Laid in this same moment, the field has not been told of the stroke yet.
      const painted =
        regionsRef.current.find((region) => region.id === paintedId) ??
        (tapped?.kind === 'paint' ? tapped.region : undefined)
      // A stroke drawn with a pen keeps the level its pressure drew, to its last moment.
      if (gesture.pen && gesture.moved && painted) {
        const automation = pressureLevels(gesture.pen.trace, painted.startSec, painted.durationSec)
        if (!sameLevels(automation, painted.automation)) onClipChange({ ...painted, automation })
      }
      // A click lays the whole sound down from that point, as far as the loop has room.
      const clip = gesture.moved ? undefined : painted
      // A click on a stroke may be the first of a double-click on it.
      if (clip && gesture.overId !== null) {
        brushClickRef.current = {
          overId: gesture.overId,
          laidId: clip.id,
          at: gesture.at,
          x: gesture.originX,
          y: gesture.originY,
        }
      }
      if (clip) {
        const room = LOOP_LENGTH_SEC - clip.startSec
        if (clip.sourceDurationSec == null) {
          onClipChange({ ...clip, fixedLength: false })
        } else {
          onClipChange({ ...clip, durationSec: Math.min(clip.sourceDurationSec, room) })
        }
        onLaidWhole?.(clip.id)
      }
      onGestureEnd()
      return
    }

    if (gesture.kind === 'automate' || gesture.kind === 'keep') {
      onGestureEnd()
      return
    }

    if (gesture.kind === 'sketch') {
      drawing.set(null)
      const step = sketchSnapSec(event)
      const at = locate(event)
      if (gesture.moved && at) {
        traceSketch(gesture.trace, at.sec, at.y)
        onSketchDraw?.(drawnSketch(gesture.trace, paintedSpan(gesture.anchorSec, at.sec, step), rowPx))
        return
      }
      // A click: one bar from there, as far as the loop has room, at one level.
      const { startSec } = paintedSpan(gesture.anchorSec, gesture.anchorSec, step)
      const level = createSketchTrace(gesture.trace.stepSec)
      traceSketch(level, startSec, gesture.anchorY)
      onSketchDraw?.(
        drawnSketch(
          level,
          { startSec, durationSec: Math.min(SKETCH_CLICK_BEATS * BEAT_SEC, LOOP_LENGTH_SEC - startSec) },
          rowPx,
        ),
      )
      return
    }

    if (gesture.kind === 'range') {
      setRangeDraft(null)
      const draft = gesture.moved ? rangeDraftAt(gesture, event) : null
      if (draft && rangeOf(regionsRef.current, draft.fromSec, draft.toSec, draft.ids)) {
        onRangeSelect?.(draft.fromSec, draft.toSec, draft.ids)
        return
      }
      // A click, or a drag that came to no part of any stroke (no time at all, or less than a stroke can be).
      // With Shift while a part is selected the part reaches to there; with Shift on a stroke otherwise, the
      // stroke joins the selection or leaves it.
      const at = locate(event)
      if (gesture.reaches) {
        if (at) onRangeReach?.(snapSec(at.sec, dragSnapSec(event)), gesture.clipId)
      } else if (gesture.toggles && gesture.clipId !== null) onSelectToggle?.(gesture.clipId)
      return
    }

    if (gesture.kind === 'carry') {
      setCarryGhost(null)
      if (!gesture.moved) {
        // A click: the stroke is selected, and a part is let go of, as a click on any stroke does.
        onSelect(gesture.clipId)
        return
      }
      const ghost = carryGhostAt(gesture, event)
      if (ghost && (ghost.deltaSec !== 0 || ghost.deltaRows !== 0)) onRangeCarry?.(ghost.deltaSec, ghost.deltaRows, ghost.copy)
      return
    }

    if (gesture.kind === 'erase') {
      setEraseSpan(null)
      const at = locate(event)
      const dragged = Math.abs(event.clientX - gesture.originX) > CLICK_SLOP_PX
      if (!dragged || !at) {
        // A click takes the whole stroke away: the ghost first, when one lies over it.
        if (gesture.proposalId) onProposalDrop?.(gesture.proposalId)
        else if (gesture.pressedId) onClipRemove(gesture.pressedId)
        return
      }
      const step = dragSnapSec(event)
      const from = snapSec(Math.min(gesture.fromSec, at.sec), step)
      const to = snapSec(Math.max(gesture.fromSec, at.sec), step)
      // A ghost has no paint to cut a gap in: the eraser across it drops it whole.
      for (const proposal of proposalsUnderErase(proposalsRef.current, gesture.row, from, to)) {
        onProposalDrop?.(proposal.id)
      }
      // One drag of the eraser is one edit, however many strokes it crosses.
      onGestureStart()
      for (const region of strokesUnderErase(regionsRef.current, gesture.row, from, to)) {
        onErase(region.id, from, to)
      }
      onGestureEnd()
    }
  }

  function handleStrokePointerDown(
    event: ReactPointerEvent<HTMLElement>,
    clip: SampleRegion,
    fades: ClipFades,
  ) {
    // Paint, erase and automate work on the stroke through the field's handler, and so does a performance.
    if (event.button !== 0 || toolOf(event) !== 'select' || onPerformPress) return
    // Ctrl and a click on a Mac is the right-click. On a stroke of the selected part, or on one of several
    // selected strokes, it takes hold of nothing and selects nothing, so the menu that follows is about them, as
    // a right-click's is (`handleFieldContextMenu`). On any other stroke it is a press like another.
    if (asksForMenu(event) && amongSelected(clip.id)) return
    if (unheard(event)) return
    letGoOfRangeGesture()
    const byHand = pointerKind(event) === 'touch'
    // Shift adds the stroke to the selection or takes it out, and takes hold of nothing. (A finger has no Shift.)
    if (event.shiftKey && (onSelectToggle || onRangeSelect) && !byHand) {
      // The browser's own Shift and click stretches a selection of text.
      event.preventDefault()
      // With a part selected, Shift and a click moves the part's end. And Shift and a drag along the
      // stroke selects a part of it: so which of them this press is, is heard when it lifts, and a click then
      // puts the stroke in the selection or takes it out. Where no part can be selected it is a click at once.
      const reaches = rangeRef.current !== null && onRangeReach !== undefined
      if (!onRangeSelect || asksForMenu(event) || !beginRange(event, clip.id, reaches, !reaches)) {
        if (!reaches) onSelectToggle?.(clip.id)
      }
      return
    }
    // The selected part pressed inside it, or one of several selected strokes: a drag carries all of it, and the
    // selection stays as it is until the pointer lifts. (A finger takes hold of the one stroke.)
    const boxes = !byHand && onRangeCarry ? carriedBy(event, clip, fades) : null
    const held = boxes && locate(event)
    if (boxes && held) {
      onFollowHold('edit')
      letGoOfHold()
      gestureRef.current = {
        kind: 'carry',
        pointerId: event.pointerId,
        clipId: clip.id,
        anchorSec: held.sec,
        anchorY: held.y,
        originX: event.clientX,
        originY: event.clientY,
        boxes,
        moved: false,
      }
      captureOnField(event.pointerId)
      return
    }
    // A finger: should the pen come down or a second finger join it, the stroke goes back as it was.
    if (pointerKind(event) === 'touch') {
      // While the view runs with the playhead this press is what makes it wait.
      handDragRef.current = {
        pointerId: event.pointerId,
        selectedBefore: selectedIdRef.current,
        followed: centringRef.current,
      }
    }
    onFollowHold('edit')
    // How it takes hold is read before the press selects the stroke.
    const hand = handOn(pointerKind(event), clip.id)
    // A finger on the stroke may be a long press, wherever on it: on a small stroke that is selected the handles
    // leave it little else to rest on. What it took hold of (the body, an end, a fade, the level) it begins to
    // drag once it has strayed further than a tap does.
    const rests = pointerKind(event) === 'touch' && onStrokeMenu !== undefined
    onSelect(clip.id)
    letGoOfHold()
    clipDrag.onPointerDown(event, clip, fades, hand)
    if (!rests || clipDrag.pointerId() !== event.pointerId) return
    const hold: StrokeHold = {
      pointerId: event.pointerId,
      clipId: clip.id,
      x: event.clientX,
      y: event.clientY,
      timer: window.setTimeout(() => strokeHeldRef.current(hold), STROKE_HOLD_MS),
    }
    strokeHoldRef.current = hold
  }

  function handleStrokePointerUp(event: ReactPointerEvent<HTMLElement>) {
    if (strokeHoldRef.current?.pointerId === event.pointerId) letGoOfHold()
    clipDrag.onPointerUp(event)
    if (handDragRef.current?.pointerId === event.pointerId) handDragRef.current = null
  }

  /**
   * The system took back the pointer that held a stroke, as a tablet does
   * with a palm once it sees the pen: the stroke goes back where it stood,
   * and a hand's selection with it.
   */
  function handleStrokePointerCancel(event: ReactPointerEvent<HTMLElement>) {
    if (strokeHoldRef.current?.pointerId === event.pointerId) letGoOfHold()
    if (clipDrag.pointerId() !== event.pointerId) return
    const hand = handDragRef.current
    handDragRef.current = null
    clipDrag.cancel()
    if (hand?.pointerId === event.pointerId) handBack(hand)
  }

  /** Follows the pointer over a stroke: which part of it a press would take hold of. */
  function handleStrokePointerMove(
    event: ReactPointerEvent<HTMLElement>,
    clip: SampleRegion,
    fades: ClipFades,
  ) {
    // A finger that may yet be a long press is at rest until it strays further than a tap does, and the stroke
    // with it: a fingertip that only wobbles moves, trims and fades nothing and leaves no step for undo. Past
    // that it is a drag, measured from where it landed, and no long press however long it then rests.
    const hold = strokeHoldRef.current
    if (hold?.pointerId === event.pointerId) {
      if (Math.hypot(event.clientX - hold.x, event.clientY - hold.y) <= TAP_SLOP_PX) return
      letGoOfHold()
    }
    clipDrag.onPointerMove(event)
    if (clipDrag.isDragging() || gestureRef.current || palmsRef.current.has(event.pointerId)) return
    const tool = toolOf(event)
    if (tool === 'select') {
      const part = clipDrag.targetAt(event, clip, fades, handOn(pointerKind(event), clip.id))
      showHover(part ? { clipId: clip.id, part, node: -1, ghost: null } : null)
      return
    }
    if (tool !== 'automate') return
    const bounds = event.currentTarget.getBoundingClientRect()
    const x = event.clientX - bounds.left
    const y = event.clientY - bounds.top
    const node = automationNodeAt(clip, x, y, bounds.width, bounds.height)
    if (node >= 0) {
      showHover({ clipId: clip.id, part: 'point', node, ghost: null })
      return
    }
    // The ghost stands where the kit would draw the point a click here adds.
    const [ghost] = automationPositions(
      [automationAt(x, y, bounds.width, bounds.height)],
      bounds.width,
      bounds.height,
    )
    showHover({ clipId: clip.id, part: 'level', node: -1, ghost })
  }

  /**
   * A double-click on a fade handle takes the fade away, and one on the level
   * grip puts the level back at 0 dB. Anywhere else on the stroke it opens
   * the effects of the stroke's sound.
   */
  function handleStrokeDoubleClick(
    event: ReactMouseEvent<HTMLElement>,
    clip: SampleRegion,
    fades: ClipFades,
  ) {
    // While the piece is performed a press plays it, and two quick ones are two presses: nothing is edited.
    if (onPerformPress) return
    // A double-click does not say what made it: the press before it did.
    // (The brush's double-click is the field's own: it has paint to take back first.)
    if (pointerTool(tool, lastKindRef.current, { pencil: pencil && penWatch.seen }) !== 'select') return
    // Two quick presses with Shift put the stroke in the selection and took it out again: nothing is opened.
    if (event.shiftKey && onSelectToggle && lastKindRef.current !== 'touch') return
    const part = clipDrag.targetAt(event, clip, fades, handOn(lastKindRef.current, clip.id))
    if (part === 'fade-in') onClipChange(setFadeIn(clip, 0))
    else if (part === 'fade-out') onClipChange(setFadeOut(clip, 0))
    else if (part === 'gain') onClipChange(setClipGain(clip, 0))
    else {
      onSelect(clip.id)
      onOpenChain?.(clip.id)
    }
  }

  // The strokes are given handlers that stay the same from one render to the
  // next and call what this render defined: a stroke with nothing new to show
  // is not rendered again because the field was.
  const strokeHandlersRef = useRef({
    down: handleStrokePointerDown,
    move: handleStrokePointerMove,
    up: handleStrokePointerUp,
    cancel: handleStrokePointerCancel,
    doubleClick: handleStrokeDoubleClick,
  })
  strokeHandlersRef.current = {
    down: handleStrokePointerDown,
    move: handleStrokePointerMove,
    up: handleStrokePointerUp,
    cancel: handleStrokePointerCancel,
    doubleClick: handleStrokeDoubleClick,
  }
  const [strokeHandlers] = useState(() => ({
    onPointerDown: (event: ReactPointerEvent<HTMLElement>, clip: SampleRegion, fades: ClipFades) =>
      strokeHandlersRef.current.down(event, clip, fades),
    onPointerMove: (event: ReactPointerEvent<HTMLElement>, clip: SampleRegion, fades: ClipFades) =>
      strokeHandlersRef.current.move(event, clip, fades),
    onPointerUp: (event: ReactPointerEvent<HTMLElement>) => strokeHandlersRef.current.up(event),
    onPointerCancel: (event: ReactPointerEvent<HTMLElement>) => strokeHandlersRef.current.cancel(event),
    onDoubleClick: (event: ReactMouseEvent<HTMLElement>, clip: SampleRegion, fades: ClipFades) =>
      strokeHandlersRef.current.doubleClick(event, clip, fades),
  }))

  // Zoomed in, most of the loop is out of the pane. Only the strokes within a
  // pane or more of what is in view are drawn; the others stand in their
  // places as empty boxes, and are drawn before the view reaches them. The
  // field hears of the scroll a pane at a time, not a pixel at a time, and
  // draws the strokes of a new pane in the frame of the scroll, before it is
  // painted: a jump lands on strokes, not on boxes. The start of the loop,
  // where a view that follows lands when the loop comes round, is always drawn.
  const strokePanePx = lengthView || zoom <= ZOOM_MIN || size.width <= 0 ? 0 : size.width / zoom
  const paneAt = useValueSelectorAtOnce(scroll, (scrollPx) => (strokePanePx > 0 ? Math.floor(scrollPx / strokePanePx) : 0))
  const drawnFromPx = strokePanePx > 0 ? (paneAt - STROKE_PANES_BEFORE) * strokePanePx : Number.NEGATIVE_INFINITY
  const drawnToPx = strokePanePx > 0 ? (paneAt + 1 + STROKE_PANES_AFTER) * strokePanePx : Number.POSITIVE_INFINITY
  const startToPx = strokePanePx > 0 ? (1 + STROKE_PANES_AFTER) * strokePanePx : 0

  const hoverPart = (clipId: string) => (hover?.clipId === clipId ? hover.part : null)
  const fieldCursor =
    tool === 'paint' && hotProposal !== null
      ? 'copy'
      : (tool === 'paint' && brush) || tool === 'sketch'
        ? 'crosshair'
        : tool === 'erase'
          ? 'cell'
          : tool === 'select' && hotProposal !== null
            ? 'pointer'
            : 'default'
  // A ghost takes no pointer of its own, so what is under it says what it is.
  const ghost = hotProposal === null ? null : (proposals.find((proposal) => proposal.id === hotProposal) ?? null)
  const ghostEntry = ghost && proposalInfo(tool, ghost)
  // The same for what was played and not kept, which only the select tool can press.
  // (What it says is listened for, and not the section itself, which is drawn again as long as it grows.)
  const heardText = useValueSelector(played, (pieces) => {
    const heard = hotPlayed === null ? null : (pieces.find((piece) => piece.key === hotPlayed) ?? null)
    return heard && keepGhostInfo(heard, tool === 'select').text
  })
  const heardEntry = heardText === null ? null : { title: KEEP_GHOST_TITLE, text: heardText }
  const overEntry = ghostEntry ?? heardEntry
  const fieldEntry = overEntry ?? fieldInfo(tool, { hasBrush: brush !== null, depth, pencil: handSelects })

  return (
    <section
      className={`workstation-region lm-pane al-field-pane flex flex-col border-l border-al-border bg-al-chrome ${className}`}
      // What the room has left under its last whole row: in focus mode the bar on the foot takes it up.
      style={focus && footSparePx > 0 ? { ...style, ['--al-foot-spare' as string]: `${footSparePx}px`, ['--al-foot-spare-half' as string]: `${Math.floor(footSparePx / 2)}px` } : style}
      data-testid="paint-timeline"
      data-focus={focus ? '' : undefined}
      // In focus mode it is the shell's last pane: it takes the part of a row left over at the foot.
      data-fill-block-end={fillsFoot ? '' : undefined}
      aria-label="Paint field"
      {...infoProps(
        'Paint field',
        `The loop as a field to paint on: ${lengthWords} from left to right, and every stroke on it a sound that plays as the playhead crosses it. A stroke's length is how long it plays, its height how loud, its row how near.`,
      )}
    >
      {toolbar}
      <div className="flex min-h-0 flex-1">
        {!focus && (
          <DepthRuler
            amount={depth}
            heightPx={size.height > 0 ? fieldPx : 0}
            rowPx={rowPx}
            marked={regions.find((region) => region.id === selectedId) ?? null}
            corner={
              <>
                {markers && (
                  <MarkerCorner
                    atPlayhead={markers.atPlayhead}
                    onToggleAtPlayhead={markers.onToggleAtPlayhead}
                  />
                )}
                {visuals?.control.sectionShown && (
                  <div
                    // As high as the section beside it, so the marks under it stay level with the field's rows.
                    className="shrink-0 overflow-hidden border-b border-al-border pl-1 font-mono text-[9px] leading-5 text-al-dim"
                    style={{ height: visualLaneRows(visuals.control.set) * VISUAL_ROW_PX }}
                    aria-hidden="true"
                    data-testid="visual-corner"
                    {...infoProps(
                      'Visuals',
                      'Heads the Visuals section beside it: what is shown over a stretch of the piece. A visual linked to a stroke is not here, it shows with its stroke.',
                    )}
                  >
                    Visual
                  </div>
                )}
              </>
            }
          />
        )}
        <div className={`relative flex min-w-0 flex-1 flex-col${visuals?.behind ? ' al-behind-room' : ''}`} data-testid="timeline-pane">
          {/* Under the strokes, and behind the pane as it is zoomed and scrolled: a screen stands still while the piece goes by before it. */}
          {visuals?.behind?.(
            focus ? 0 : LANE_PX + (markers ? LANE_PX : 0) + (visuals.control.sectionShown ? visualLaneRows(visuals.control.set) * VISUAL_ROW_PX : 0),
          )}
          <div
            ref={viewRef}
            className="al-timeline-view flex min-h-0 flex-1 flex-col"
            onScroll={handleViewScroll}
            data-testid="timeline-view"
            data-zoom={zoom}
          >
            <div
              // While the end of the brace is dragged the pane scrolls over this, which only grows; otherwise it is nothing.
              ref={extentRef}
              aria-hidden="true"
              className="h-0 shrink-0"
              style={{ width: lengthView ? lengthView.extentPx : 0 }}
            />
            <div
              className="relative flex min-h-0 flex-1 flex-col"
              style={{ width: lengthView ? loopPx : `${zoom * 100}%` }}
              data-testid="timeline-loop"
            >
              <div
                // Put away in focus mode, and still there: what the field measures itself against does not move.
                className={`relative h-5 shrink-0 cursor-pointer border-b border-al-border bg-al-panel${focus ? ' hidden' : ''}`}
                onClick={(event) => {
                  const bounds = event.currentTarget.getBoundingClientRect()
                  if (bounds.width <= 0) return
                  onSeek(((event.clientX - bounds.left) / bounds.width) * LOOP_LENGTH_SEC)
                }}
                data-testid="timeline-ruler"
                aria-hidden="true"
                {...infoProps(
                  byTempo ? 'Bar ruler' : 'Time ruler',
                  infoText(
                    byTempo
                      ? `The bars along the loop, ${barsLabel(bars)} of ${signatureLabel(time.signature)}: a bar's number stands at its line, and zoomed in the beats are counted after it, as 3.2. A click puts the playhead there: the loop carries on from that point if it is playing, and if not, Space plays from there and Stop returns to it.`
                      : `The time along the loop, from 0:00 to its end at ${clockText(pieceLengthSec)}. A click puts the playhead there: the loop carries on from that point if it is playing, and if not, Space plays from there and Stop returns to it.`,
                    'The brace along the top is the loop itself, lit while the loop is on: its end drags to make the piece longer or shorter.',
                    `${shortcutLabel('loop.toggle')} with a stroke or a part selected puts the brace around it: the loop then comes round on that stretch alone, and a click outside it puts the playhead at its start.`,
                    `${formatShortcutKeys('Mod', isMacPlatform())} and the wheel zoom in and out around the pointer. Zoomed in, the wheel alone moves along the loop.`,
                    'On a touch screen two fingers on the field pinch to zoom and, moved together, carry the loop along; zoomed in, one finger dragged across the open field does the same.',
                    'Two fingers tapped on the field undo, and three redo.',
                    startMarked && 'The triangle left behind marks where the playhead was last put.',
                  ),
                )}
              >
                {barScale ? (
                  <BarRulerMarks scroll={scroll} scale={barScale} signature={time.signature} fieldBeats={fieldBeats} pxPerBeat={pxPerBeat} panePx={panePx} />
                ) : (
                  <RulerMarks scroll={scroll} scale={scale} loopSec={pieceLengthSec} pxPerSec={rulerPxPerSec} panePx={panePx} />
                )}
                {startMarked && (
                  <div
                    className="pointer-events-none absolute bottom-0 size-0 -translate-x-1/2 border-x-4 border-t-[6px] border-x-transparent border-t-al-muted"
                    style={{ left: startPx }}
                    data-testid="start-marker"
                    {...START_MARKER_INFO}
                  />
                )}
                <RulerPlayheads playhead={playhead} lanePlayheads={lanePlayheads} pxPerSec={pxPerSec} />
                <div
                  // The loop brace: the whole piece, lit while the loop is on and comes round on all of it.
                  className={`pointer-events-none absolute inset-x-0 top-0 h-1.5 border-x-2 border-t-2 ${
                    loopEnabled && !brace ? 'border-al-accent' : 'border-al-muted/40'
                  }`}
                  data-testid="loop-brace"
                  data-lit={loopEnabled && !brace}
                  data-bars={bars}
                />
                {brace && pxPerSec > 0 && (
                  <div
                    // The brace around a part of the piece: the stretch the loop comes round on, lit while the loop is on.
                    // Clicking the brace cancels the section loop and returns to looping the whole piece.
                    className={`absolute top-0 h-2.5 cursor-pointer border-x-2 border-t-2 transition-colors ${
                      loopEnabled
                        ? 'border-al-accent bg-al-accent/30 hover:bg-al-accent/45'
                        : 'border-al-muted/60 bg-al-muted/10 hover:bg-al-muted/25'
                    }`}
                    style={{ left: brace.startSec * pxPerSec, width: (brace.endSec - brace.startSec) * pxPerSec }}
                    title="Click to cancel the looped section and loop the whole piece"
                    onClick={(event) => {
                      event.stopPropagation()
                      onLoopWhole?.()
                    }}
                    data-testid="loop-brace-part"
                    data-lit={loopEnabled}
                    data-from={Math.round(brace.startSec * 1000) / 1000}
                    data-to={Math.round(brace.endSec * 1000) / 1000}
                    {...infoProps(
                      'Loop brace',
                      infoText(
                        `The loop is around a part of the piece, ${partLength(brace.startSec, brace.endSec)} of it: ${
                          loopEnabled
                            ? 'the timeline comes round on this stretch alone, and what lies outside it stays where it is and is not heard.'
                            : 'the loop is off, so the timeline plays through from end to end, and the brace waits for the loop to be switched on again.'
                        }`,
                        `${shortcutLabel('loop.toggle')} with a stroke, several, or a part of one selected puts the brace around it. Pressed again on the same selection, or with nothing selected, it switches the loop off and on.`,
                        `${LOOP_WHOLE_HOW}. One undo takes a brace back to where it was.`,
                        'Export, Publish and Save take the whole piece, whatever the brace is around.',
                      ),
                    )}
                  />
                )}
              </div>
              {braceEnd && (
                <div
                  role="slider"
                  tabIndex={0}
                  aria-label="Length of the piece"
                  aria-orientation="horizontal"
                  aria-valuemin={MIN_BARS}
                  aria-valuemax={maxBars()}
                  aria-valuenow={bars}
                  aria-valuetext={lengthWords}
                  // The post at the end of the brace: always drawn, so there is something to take hold of.
                  className={`absolute top-0 right-0 z-10 h-5 w-2.5 cursor-ew-resize touch-none border-r-4 ${
                    loopEnabled ? 'border-al-accent' : 'border-al-muted/60'
                  } ${lengthDragging ? 'bg-al-accent/40' : 'hover:bg-al-accent/30 focus-visible:bg-al-accent/30'}`}
                  title={`The piece is ${lengthWords} long: drag to make it longer or shorter`}
                  data-testid="loop-brace-end"
                  {...lengthDrag.handleProps}
                  {...infoProps(
                    'Loop brace',
                    infoText(
                      brace
                        ? `The grey brace along the top of the ruler is the whole piece, ${lengthWords}, and the lit one inside it is the part the loop comes round on (${shortcutLabel('loop.toggle')} with something selected puts it there, and a click on it loops the whole piece again).`
                        : `The brace along the top of the ruler is the loop: the whole piece, ${lengthWords}. It is lit while the loop is on (${shortcutLabel('loop.toggle')}). With a stroke or a part selected, ${shortcutLabel('loop.toggle')} puts a brace around that alone.`,
                      `Drag its end to make the piece longer or shorter, in steps of ${barWords(byTempo)}. Held at the edge of the pane, the drag runs on. Shorter cuts the piece off at the new end: what starts past it goes and a stroke over it is cut, and one undo brings it all back.`,
                      byTempo
                        ? `With the end focused the arrow keys step it by a bar, Shift by ${barsLabel(LENGTH_SHIFT_STEP)}. Bars above the ruler types the count, and Double there duplicates the loop.`
                        : `With the end focused the arrow keys step it by ${secondsShort(barSecAt())}, Shift by ${secondsShort(barSecAt() * LENGTH_SHIFT_STEP)}. Length above the ruler types it in seconds, and Double there duplicates the loop.`,
                    ),
                  )}
                />
              )}
              {markers && !focus && <MarkerLane {...markers} />}
              {visuals?.control.sectionShown && !focus && <VisualLane control={visuals.control} snapBeat={visuals.snapBeat} />}
              <div
                ref={roomRef}
                // What the rows do not fill (under a row's worth each) stays empty under the back of the room.
                className="min-h-0 flex-1 overflow-hidden bg-al-panel"
                data-testid="timeline-room"
                onPointerDownCapture={handleRoomPointerDownCapture}
                onPointerMoveCapture={handleRoomPointerMoveCapture}
                onPointerUpCapture={handleRoomPointerEndCapture}
                onPointerCancelCapture={handleRoomPointerEndCapture}
              >
                <PaintField
                  ref={laneRef}
                  // No columns of its own: one line at the start, and the lines of time are drawn over it (`FieldTimeLines`).
                  columnPx={Math.max(loopPx, UNMEASURED_LOOP_PX) * 2}
                  rowPx={rowPx}
                  majorColumns={0}
                  majorRows={2}
                  className="al-surface touch-none border-b border-al-border select-none"
                  // How deep the field is, for the air drawn over its lower rows (`al-surface`): set with Depth, never as it plays.
                  style={{ cursor: fieldCursor, height: fieldPx, ['--al-depth' as string]: depth }}
                  data-rows={ROOM_ROWS}
                  data-row-px={rowPx}
                  onDragOver={(event) => {
                    // An effect on its way to a chain is not for the field: the pointer says so over it.
                    if (carriesEffect(event)) return
                    event.preventDefault()
                    event.dataTransfer.dropEffect = 'copy'
                    // A visual says which stroke it would be linked to.
                    if (visuals && carriesVisual(event)) markVisualOver(strokeUnder(event.target)?.element ?? null)
                  }}
                  onDragLeave={(event) => {
                    const to = event.relatedTarget
                    if (!(to instanceof Node) || !event.currentTarget.contains(to)) markVisualOver(null)
                  }}
                  onDrop={handleDrop}
                  onPointerDown={handleFieldPointerDown}
                  onContextMenu={handleFieldContextMenu}
                  onPointerMove={handleFieldPointerMove}
                  onPointerUp={handleFieldPointerUp}
                  onPointerCancel={handleFieldPointerCancel}
                  onPointerLeave={() => {
                    if (gestureRef.current || clipDrag.isDragging()) return
                    showHover(null)
                    showProposal(null)
                    showPlayed(null)
                  }}
                  data-testid="timeline-surface"
                  {...infoProps(fieldEntry.title, fieldEntry.text)}
                >
                  {byTempo ? (
                    <FieldGridLines scroll={scroll} grid={grid} signature={time.signature} fieldBeats={fieldBeats} pxPerBeat={pxPerBeat} panePx={panePx} />
                  ) : (
                    <FieldTimeLines scroll={scroll} scale={scale} loopSec={pieceLengthSec} pxPerSec={rulerPxPerSec} panePx={panePx} />
                  )}
                  {regions.length === 0 &&
                    recording.length === 0 &&
                    proposals.length === 0 &&
                    sketchesOnField.length === 0 &&
                    !carried.place && (
                    <EmptyFieldHint
                      scroll={scroll}
                      played={played}
                      widthPx={Math.min(loopPx, size.width / zoom)}
                      note={emptyNote}
                    >
                      <span className="al-invite bg-al-sunken px-2">
                        {tool === 'sketch' && onSketchDraw
                          ? 'Drag across the field where a sound should be, then say what it is'
                          : (emptyLine ??
                            (brush
                              ? 'Drag across the field to paint the brush onto the loop'
                              : 'Pick a sample as your brush, or drag one here'))}
                      </span>
                    </EmptyFieldHint>
                  )}
                  {pxPerSec > 0 &&
                    regions.map((region) => {
                      // (The stroke in hand and the one under the pointer are always drawn: their handles measure them.
                      // So is the one that holds the pointer, which is not the selected one while a copy is carried
                      // from it: put away, it would never hear the button come up, and the drag would never end.)
                      const leftPx = region.startSec * pxPerSec
                      const drawn =
                        region.id === selectedId ||
                        region.id === hover?.clipId ||
                        region.id === clipDrag.strokeId() ||
                        leftPx < startToPx ||
                        (leftPx < drawnToPx && leftPx + strokeSize(region, pxPerSec, rowPx).width > drawnFromPx)
                      if (!drawn) return <StrokePlace key={region.id} clip={region} pxPerSec={pxPerSec} rowPx={rowPx} />
                      // Its passes, where it is played from notes: the wave is the sounding one's, and the next waits behind it.
                      const shown = strokePasses?.get(region.id)
                      return (
                        <TimelineClip
                          key={region.id}
                          clip={region}
                          fades={clipFades.get(region.id) ?? region}
                          crossfade={crossfaded.fadeIn.has(region.id) || crossfaded.fadeOut.has(region.id)}
                          peaks={strokePeaks(sampleInfo, region, shown?.audio)}
                          colorwave={strokeColorwave(sampleInfo, region, shown?.audio)}
                          passes={shown?.count}
                          passOn={shown?.on}
                          nextPeaks={shown?.nextAudio == null ? null : (sampleInfo.get(shown.nextAudio)?.peaks ?? null)}
                          analysis={sampleInfo.get(region.sampleId)?.analysis ?? null}
                          brush={brushColours.get(region.sampleId) ?? 1}
                          pxPerSec={pxPerSec}
                          rowPx={rowPx}
                          selected={region.id === selectedId || (alsoSelected?.has(region.id) ?? false)}
                          sitsOut={sittingOut?.has(region.id) ?? false}
                          chord={chordTags?.get(region.id)}
                          visual={visuals?.linked.get(region.id)}
                          cursor={
                            // The stroke a copy is carried from holds the pointer, and the copy is under it.
                            clipDrag.copyOf !== null && (region.id === clipDrag.copyOf || region.id === selectedId)
                              ? 'copy'
                              : strokeCursor(
                                  tool,
                                  hoverPart(region.id),
                                  region.id === selectedId ? clipDrag.dragTarget : null,
                                )
                          }
                          {...strokeHandlers}
                          {...(overEntry
                            ? { info: overEntry.text, infoTitle: overEntry.title }
                            : strokeInfo(tool, hoverPart(region.id), {
                                hasBrush: brush !== null,
                                trimmable: isClipTrimmable(region),
                                inRange: range?.ids.includes(region.id) ?? false,
                              }))}
                        />
                      )
                    })}
                  {pxPerSec > 0 &&
                    (tool === 'select' || handSelects) &&
                    regions
                      .filter((region) => region.id === selectedId || region.id === hover?.clipId)
                      .map((region) => {
                        // A press selects the stroke it lands on, so a drag in flight is the selection's.
                        const dragging = region.id === selectedId ? clipDrag.dragTarget : null
                        return (
                          <StrokeHandles
                            key={region.id}
                            clip={region}
                            fades={clipFades.get(region.id) ?? region}
                            pxPerSec={pxPerSec}
                            rowPx={rowPx}
                            hot={dragging ?? dragPart(hoverPart(region.id))}
                            dragging={dragging}
                          />
                        )
                      })}
                  {pxPerSec > 0 &&
                    hover !== null &&
                    !clipDrag.isDragging() &&
                    (() => {
                      const hoveredRegion = regions.find((region) => region.id === hover.clipId)
                      return hoveredRegion ? (
                        <StrokeCopyBadge clip={hoveredRegion} pxPerSec={pxPerSec} rowPx={rowPx} />
                      ) : null
                    })()}
                  {pxPerSec > 0 &&
                    tool === 'automate' &&
                    regions
                      .filter((region) => region.automation.length === 0 || region.id === hover?.clipId)
                      .map((region) => (
                        <AutomationGuide
                          key={region.id}
                          clip={region}
                          pxPerSec={pxPerSec}
                          rowPx={rowPx}
                          ghost={hover?.clipId === region.id ? hover.ghost : null}
                          hotNode={hover?.clipId === region.id ? hover.node : -1}
                        />
                      ))}
                  {pxPerSec > 0 &&
                    recording.map((take) => (
                      <Stroke
                        key={`${take.pass}-${take.sampleId}`}
                        aria-hidden="true"
                        className="al-recording-stroke"
                        style={{ position: 'absolute', left: take.startSec * pxPerSec, top: take.row * rowPx }}
                        // Never thinner than a hairline, so the first moment of a take shows.
                        width={Math.max(take.durationSec * pxPerSec, 2)}
                        height={take.rows * rowPx}
                        brush={take.colour}
                        name={take.durationSec * pxPerSec >= 72 ? take.name : undefined}
                        peaks={take.peaks}
                        tags={take.landing ? undefined : RECORDING_TAGS}
                        data-testid="recording-stroke"
                        data-landing={take.landing}
                        data-pass={take.pass}
                        {...infoProps(
                          'Take',
                          take.landing
                            ? 'A take that has been recorded and is on its way onto the field as a stroke.'
                            : 'A take being recorded from the live input: it grows with the playhead, and lands as a stroke of its own sound when the loop comes round or recording stops.',
                        )}
                      />
                    ))}
                  {pxPerSec > 0 && (
                    <PlayedGhosts
                      played={played}
                      pxPerSec={pxPerSec}
                      rowPx={rowPx}
                      pressable={tool === 'select'}
                      onKeep={onKeepPlayed}
                    />
                  )}
                  {pxPerSec > 0 && marks?.map((one, index) => <RecordMarks key={index} marks={one} pxPerSec={pxPerSec} />)}
                  {pxPerSec > 0 &&
                    proposals.map((proposal) => (
                      <ProposedStroke
                        key={proposal.id}
                        proposal={proposal}
                        peaks={strokePeaks(sampleInfo, proposal.stroke)}
                        analysis={sampleInfo.get(proposal.stroke.sampleId)?.analysis ?? null}
                        brush={brushColours.get(proposal.stroke.sampleId) ?? 1}
                        pxPerSec={pxPerSec}
                        rowPx={rowPx}
                        hot={proposal.id === hotProposal}
                      />
                    ))}
                  {pxPerSec > 0 &&
                    sketchesOnField.map((sketch) => (
                      <SketchStroke
                        key={sketch.id}
                        id={sketch.id}
                        sketch={sketch}
                        state={sketch.state}
                        label={sketch.words || undefined}
                        pxPerSec={pxPerSec}
                        rowPx={rowPx}
                      />
                    ))}
                  {pxPerSec > 0 && <DrawingSketch drawing={drawing} pxPerSec={pxPerSec} rowPx={rowPx} />}
                  {pxPerSec > 0 &&
                    sketchesOnField.map((sketch) => (
                      <SketchQuestion
                        key={sketch.id}
                        sketch={sketch}
                        pxPerSec={pxPerSec}
                        rowPx={rowPx}
                        loopPx={loopPx}
                        fieldPx={fieldPx}
                        held={sketchHeld}
                        blank={sketchBlank}
                        justDrawn={!sketchesSeenRef.current.has(sketch.id)}
                        onAsk={onSketchAsk}
                        onDrop={onSketchDrop}
                        onStop={onSketchStop}
                      />
                    ))}
                  {pxPerSec > 0 && dragged && carried.stroke && carried.place && (
                    <DraggedStroke
                      stroke={carried.stroke}
                      peaks={sampleInfo.get(dragged.sampleId)?.peaks ?? null}
                      analysis={sampleInfo.get(dragged.sampleId)?.analysis ?? null}
                      brush={dragged.colour}
                      pxPerSec={pxPerSec}
                      rowPx={rowPx}
                    />
                  )}
                  {pxPerSec > 0 && rangeDraft?.box && (
                    // The box as it is dragged: what it crosses is tinted inside it.
                    <div
                      aria-hidden="true"
                      className="pointer-events-none absolute z-10 border border-al-accent/60 bg-al-accent/10"
                      style={{
                        left: rangeDraft.fromSec * pxPerSec,
                        width: (rangeDraft.toSec - rangeDraft.fromSec) * pxPerSec,
                        top: Math.min(rangeDraft.rowA, rangeDraft.rowB) * rowPx,
                        height: (Math.abs(rangeDraft.rowA - rangeDraft.rowB) + 1) * rowPx,
                      }}
                      data-testid="range-box"
                      {...infoProps(
                        'Selecting a part',
                        'What the drag selects when it is let go: the part of every stroke the box crosses, between its two sides.',
                      )}
                    />
                  )}
                  {pxPerSec > 0 &&
                    // The part that is selected, or the one being dragged out: a band over each stroke it is on, in
                    // the colour of the text, so that it shows on a stroke of any colour (the accent is one of them).
                    partBoxes(regions, rangeDraft ?? range).map((box) => (
                      <div
                        key={box.id}
                        aria-hidden="true"
                        className="pointer-events-none absolute z-10 border-x border-al-text bg-al-text/30"
                        style={{
                          left: box.fromSec * pxPerSec,
                          width: (box.toSec - box.fromSec) * pxPerSec,
                          top: box.row * rowPx,
                          height: box.rows * rowPx,
                        }}
                        data-testid="range-part"
                        data-of={box.id}
                        data-draft={rangeDraft ? '' : undefined}
                        {...infoProps(partInfo().title, partInfo().text)}
                      />
                    ))}
                  {pxPerSec > 0 &&
                    carryGhost?.boxes.map((box) => (
                      // What is carried, where it would land: the field changes when it is let go.
                      <div
                        key={box.id}
                        aria-hidden="true"
                        className="pointer-events-none absolute z-10 border border-dashed border-al-text bg-al-text/15"
                        style={{
                          left: (box.fromSec + carryGhost.deltaSec) * pxPerSec,
                          width: (box.toSec - box.fromSec) * pxPerSec,
                          top: (box.row + carryGhost.deltaRows) * rowPx,
                          height: box.rows * rowPx,
                        }}
                        data-testid="range-ghost"
                        data-copy={carryGhost.copy ? '' : undefined}
                        {...infoProps(
                          'Carrying',
                          `Where what is carried lands when it is let go. ${dragCopyLabel()} carries a copy and leaves what was there where it is.`,
                        )}
                      />
                    ))}
                  {pxPerSec > 0 &&
                    brace &&
                    loopEnabled &&
                    // What the loop does not come round on, either side of the brace: there, and not heard.
                    [
                      { side: 'before', left: 0, width: brace.startSec * pxPerSec },
                      { side: 'after', left: brace.endSec * pxPerSec, width: Math.max(0, pieceLengthSec - brace.endSec) * pxPerSec },
                    ]
                      .filter((shade) => shade.width > 0)
                      .map((shade) => (
                        <div
                          key={shade.side}
                          aria-hidden="true"
                          className="pointer-events-none absolute inset-y-0 z-10 bg-al-panel/60"
                          style={{ left: shade.left, width: shade.width }}
                          data-testid="loop-outside"
                          data-side={shade.side}
                          {...infoProps(
                            'Outside the loop',
                            infoText(
                              'The loop is on around a part of the piece, and this is outside it: the strokes here stay where they are and are not heard until the loop is the whole piece again, or is switched off.',
                              `${LOOP_WHOLE_HOW}. Strokes here can still be selected, moved and edited.`,
                            ),
                          )}
                        />
                      ))}
                  {eraseSpan && (
                    <div
                      aria-hidden="true"
                      className="pointer-events-none absolute z-10 border-x border-al-danger bg-al-danger/20"
                      style={{
                        left: Math.min(eraseSpan.fromSec, eraseSpan.toSec) * pxPerSec,
                        width: Math.abs(eraseSpan.toSec - eraseSpan.fromSec) * pxPerSec,
                        top: eraseSpan.row * rowPx,
                        height: (eraseSpan.rows ?? 1) * rowPx,
                      }}
                      data-testid="erase-span"
                      data-rows={eraseSpan.rows ?? 1}
                      {...infoProps(
                        'Erase span',
                        eraseSpan.rows === undefined
                          ? 'What the eraser takes when it is let go: the paint between the two lines, from every stroke on this row.'
                          : 'What the scratch takes when the pen lifts: the paint between the two lines, from every stroke on these rows.',
                      )}
                    />
                  )}
                  {pxPerSec > 0 &&
                    markers?.list.map((marker) => (
                      // Where a marker stands, down the field: faint, under the strokes.
                      <div
                        key={marker.id}
                        aria-hidden="true"
                        className={`pointer-events-none absolute inset-y-0 border-l ${
                          marker.id === markers.selectedId ? 'border-al-accent/60' : 'border-al-muted/25'
                        }`}
                        style={{ left: Math.round(marker.sec * pxPerSec) }}
                        data-testid="marker-line"
                      />
                    ))}
                  {startMarked && (
                    <div
                      aria-hidden="true"
                      className="pointer-events-none absolute inset-y-0 z-10 border-l border-dashed border-al-muted/60"
                      style={{ left: startPx }}
                      {...START_MARKER_INFO}
                    />
                  )}
                  <FieldPlayheads playhead={playhead} lanePlayheads={lanePlayheads} pxPerSec={pxPerSec} />
                </PaintField>
              </div>
            </div>
          </div>
          {zoom > 1 && size.width > 0 && !lengthDragging && (
            // Which part of the loop is in the pane: the whole width is the whole loop.
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-x-0 top-0 h-0.5"
              data-testid="timeline-window"
              {...infoProps(
                'View',
                'The part of the loop that is in view while zoomed in: the whole width stands for the whole loop.',
              )}
            >
              <ViewWindow scroll={scroll} contentPx={size.width} zoom={zoom} />
            </div>
          )}
        </div>
      </div>
      {footer}
      {pxPerSec > 0 && dragged && carried.stroke && !carried.place && (
        // Not over the field yet: the stroke hangs from the pointer, over every pane.
        <FloatingStroke host={carried.host}>
          <DraggedStroke
            stroke={carried.stroke}
            peaks={sampleInfo.get(dragged.sampleId)?.peaks ?? null}
            analysis={sampleInfo.get(dragged.sampleId)?.analysis ?? null}
            brush={dragged.colour}
            pxPerSec={pxPerSec}
            rowPx={rowPx}
            floating
            strokeRef={carried.floatRef}
          />
        </FloatingStroke>
      )}
    </section>
  )
}

/**
 * A stroke far out of the pane: its place on the field and nothing drawn in
 * it. It answers to the same names as a drawn stroke, so what counts the
 * strokes on the field or asks where one is finds it.
 */
const StrokePlace = memo(function StrokePlace({
  clip,
  pxPerSec,
  rowPx,
}: {
  clip: SampleRegion
  pxPerSec: number
  rowPx: number
}) {
  return (
    <div
      aria-hidden="true"
      data-region={clip.id}
      data-testid="timeline-clip"
      data-out-of-view=""
      style={{
        position: 'absolute',
        left: clip.startSec * pxPerSec,
        top: clip.row * rowPx,
        zIndex: 1,
        ...strokeSize(clip, pxPerSec, rowPx),
      }}
    />
  )
})

/** The sketch under the pointer while it is drawn. It listens for the drawing itself, which changes with every move. */
function DrawingSketch({
  drawing,
  pxPerSec,
  rowPx,
}: {
  drawing: ReadableValue<DrawnSketch | null>
  pxPerSec: number
  rowPx: number
}) {
  const drawn = useValue(drawing)
  return drawn && <SketchStroke sketch={drawn} pxPerSec={pxPerSec} rowPx={rowPx} />
}

/**
 * The line that says how to begin, on a field with no stroke on it and
 * nothing just played. It listens for the pane's scroll and for what was
 * played itself, so that neither renders the timeline again.
 */
function EmptyFieldHint({
  scroll,
  played,
  widthPx,
  note,
  children,
}: {
  scroll: ValueStore<number>
  played: ReadableValue<readonly KeepGhostStroke[]>
  widthPx: number
  /** What stands under the line: where this piece starts. */
  note?: ReactNode
  children: ReactNode
}) {
  const scrollPx = useValue(scroll)
  const nothingPlayed = useValueSelector(played, noneOf)
  if (!nothingPlayed) return null
  return (
    <p
      // Over the part of the loop that is in the pane, however far in it is zoomed.
      className="pointer-events-none absolute inset-y-0 flex items-center justify-center text-center text-[11px] text-al-dim"
      style={{ left: scrollPx, width: widthPx }}
      data-testid="timeline-empty"
    >
      {note ? (
        // No wider than the field: on a narrow one the lines break and the note folds.
        <span className="flex max-w-full min-w-0 flex-col items-center gap-2 px-2">
          {children}
          {note}
        </span>
      ) : (
        children
      )}
    </p>
  )
}

/**
 * The part of the loop that is in the pane, on the line that stands for the
 * whole loop. It listens for the scroll itself and moves its line on the page:
 * following a playhead scrolls on every frame, and that renders nothing.
 */
function ViewWindow({ scroll, contentPx, zoom }: { scroll: ValueStore<number>; contentPx: number; zoom: number }) {
  const lineRef = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const line = lineRef.current
    if (!line) return
    const move = () => {
      line.style.left = `${(scroll.get() / contentPx) * 100}%`
    }
    move()
    return scroll.subscribe(move)
  }, [scroll, contentPx])
  return <div ref={lineRef} className="absolute inset-y-0 bg-al-muted" style={{ width: `${100 / zoom}%` }} />
}

/**
 * What was just played, each section where it would land. It listens for the
 * buffer itself, so that the buffer drawing it again does not render the timeline.
 */
function PlayedGhosts({
  played,
  pxPerSec,
  rowPx,
  pressable,
  onKeep,
}: {
  played: ReadableValue<readonly KeepGhostStroke[]>
  pxPerSec: number
  rowPx: number
  pressable: boolean
  onKeep: (section: number, from: KeepChannel) => void
}) {
  return useValue(played).map((ghost) => (
    <KeepGhost key={ghost.key} ghost={ghost} pxPerSec={pxPerSec} rowPx={rowPx} pressable={pressable} onKeep={onKeep} />
  ))
}

interface PlayheadsProps {
  playhead: PlayheadStore
  lanePlayheads?: (elapsedSec: number) => readonly LanePlayhead[]
  pxPerSec: number
}

interface TimeMarksProps {
  /** How far the pane is scrolled: the marks listen for the page of it, not for every pixel. */
  scroll: ValueStore<number>
  scale: RulerScale
  /** How long the piece is, in seconds. */
  loopSec: number
  pxPerSec: number
  /** How wide the pane is; 0 before it is measured, and then every mark is made. */
  panePx: number
}

/**
 * The times marked for the part of the loop in and beside the pane. A long
 * piece zoomed far in has thousands of marks: only those of the page the pane
 * is on and the one on either side are made, and they are made again when the
 * scroll crosses onto another page, not as it moves: in that frame, before it
 * is painted, so a jump far along the loop lands on a ruler with its marks. On
 * the last pages the start of the loop is made too: that is where following
 * lands next.
 */
function useTimeMarks({ scroll, scale, loopSec, pxPerSec, panePx }: TimeMarksProps): number[] {
  const page = useValueSelectorAtOnce(scroll, (scrollPx) => (panePx > 0 ? Math.floor(scrollPx / panePx) : 0))
  if (!(panePx > 0) || !(pxPerSec > 0)) return rulerMarks(scale, loopSec)
  return rulerMarksAround(scale, loopSec, page, panePx / pxPerSec)
}

/**
 * The ruler's marks: a label at each round time the zoom has room for
 * ("0:00", "0:05"), and shorter marks between them. They stand at times, not
 * at bars, whatever the tempo.
 */
function RulerMarks(props: TimeMarksProps) {
  const { scale, loopSec, pxPerSec } = props
  const marks = useTimeMarks(props)
  const stepPx = scale.stepSec * pxPerSec
  const labelPx = rulerLabelPx(scale.decimals)
  return (
    // Nothing of a mark reaches past the end of the piece, where it would give the pane a pixel to scroll.
    <div className="pointer-events-none absolute inset-0 overflow-hidden">
      {marks.map((sec) => {
        // The last mark's room runs to the end of the piece: a label that would be cut there is left out, and its line stays.
        const room = Math.min(scale.stepSec, loopSec - sec)
        return (
          <span
            key={sec}
            className="absolute inset-y-0 overflow-hidden border-l border-al-rule pl-1 font-mono text-[9px] leading-5 tabular-nums text-al-dim"
            style={{
              left: `${(sec / loopSec) * 100}%`,
              width: `${(room / loopSec) * 100}%`,
              // The shorter marks, along the foot: drawn by each label for its own stretch, so they stay under it.
              backgroundImage: 'linear-gradient(to right, var(--color-al-rule) 1px, transparent 1px)',
              backgroundSize: `${(scale.minorSec / scale.stepSec) * stepPx}px ${RULER_TICK_PX}px`,
              backgroundPosition: '-1px 100%',
              backgroundRepeat: 'repeat-x',
            }}
            data-sec={sec}
          >
            {room * pxPerSec >= labelPx - 8 && clockText(sec, scale.decimals)}
          </span>
        )
      })}
    </div>
  )
}

/**
 * The field's lines of time: one faint line down the field under each label
 * of the ruler, and nothing between them. The field reads as open space with
 * time across it; the beats strokes snap to are not drawn.
 */
function FieldTimeLines(props: TimeMarksProps) {
  const marks = useTimeMarks(props)
  return (
    <div className="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden="true" data-testid="field-time-lines">
      {marks.map((sec) => (
        <i
          key={sec}
          className="absolute inset-y-0 w-px"
          style={{ left: `${(sec / props.loopSec) * 100}%`, background: 'var(--lm-grid-line)' }}
          data-sec={sec}
        />
      ))}
    </div>
  )
}

interface BeatMarksProps {
  /** How far the pane is scrolled: the marks listen for the page of it, not for every pixel. */
  scroll: ValueStore<number>
  signature: TimeSignature
  /** How long the piece is, in beats. */
  fieldBeats: number
  pxPerBeat: number
  /** How wide the pane is; 0 before it is measured, and then every mark is made. */
  panePx: number
}

/** The beats marked every `stepBeats` for the part of the loop in and beside the pane, as `useTimeMarks` has the times. */
function useBeatMarks(stepBeats: number, { scroll, fieldBeats, pxPerBeat, panePx }: BeatMarksProps, barBeats?: number): number[] {
  const page = useValueSelectorAtOnce(scroll, (scrollPx) => (panePx > 0 ? Math.floor(scrollPx / panePx) : 0))
  if (!(panePx > 0) || !(pxPerBeat > 0)) {
    return barBeats === undefined ? beatMarks(stepBeats, fieldBeats) : gridMarks(stepBeats, barBeats, fieldBeats)
  }
  return beatMarksAround(stepBeats, fieldBeats, page, panePx / pxPerBeat, barBeats)
}

/**
 * The ruler of a piece read by tempo: a label at each bar the zoom has room
 * for ("1", "5"), and zoomed in at each beat ("5.2") and each sixteenth
 * ("5.2.3"), with shorter marks between them. They stand at bars and beats,
 * whatever those come to in seconds.
 */
function BarRulerMarks(props: BeatMarksProps & { scale: BarRulerScale }) {
  const { scale, signature, fieldBeats, pxPerBeat } = props
  const marks = useBeatMarks(scale.stepBeats, props)
  const stepPx = scale.stepBeats * pxPerBeat
  return (
    // Nothing of a mark reaches past the end of the piece, where it would give the pane a pixel to scroll.
    <div className="pointer-events-none absolute inset-0 overflow-hidden" data-testid="bar-ruler-marks">
      {marks.map((beat) => {
        // The last mark's room runs to the end of the piece.
        const room = Math.min(scale.stepBeats, fieldBeats - beat)
        const label = barRulerLabel(scale, beat, signature)
        return (
          <span
            key={beat}
            className={`absolute inset-y-0 overflow-hidden border-l pl-1 font-mono text-[9px] leading-5 tabular-nums ${
              onBarLine(beat, signature) ? 'border-al-muted text-al-muted' : 'border-al-rule text-al-dim'
            }`}
            style={{
              left: `${(beat / fieldBeats) * 100}%`,
              width: `${(room / fieldBeats) * 100}%`,
              // The shorter marks, along the foot: drawn by each label for its own stretch, so they stay under it.
              backgroundImage: 'linear-gradient(to right, var(--color-al-rule) 1px, transparent 1px)',
              backgroundSize: `${(scale.minorBeats / scale.stepBeats) * stepPx}px ${RULER_TICK_PX}px`,
              backgroundPosition: '-1px 100%',
              backgroundRepeat: 'repeat-x',
            }}
            data-beat={beat}
          >
            {room * pxPerBeat >= label.length * 6 + 4 && label}
          </span>
        )
      })}
    </div>
  )
}

/**
 * The lines of the grid, down the field of a piece read by tempo: what is
 * placed lands on them, and the bar lines among them are drawn stronger. A
 * grid too fine for the zoom is drawn at the next step that has room
 * (`gridLineBeats`); a piece read by time has none of these, and its field
 * is open (`FieldTimeLines`).
 */
function FieldGridLines(props: BeatMarksProps & { grid: FieldGrid }) {
  const { grid, signature, fieldBeats, pxPerBeat } = props
  const stepBeats = gridLineBeats(grid, pxPerBeat, signature)
  // The lines start over at each bar where the step does not fit it, as what is placed lands.
  const marks = useBeatMarks(stepBeats, props, barBeatsOf(signature))
  return (
    <div
      className="pointer-events-none absolute inset-0 overflow-hidden"
      aria-hidden="true"
      data-testid="field-grid-lines"
      data-grid={gridLabel(grid)}
      data-step-beats={stepBeats}
    >
      {marks.map((beat) => {
        const bar = onBarLine(beat, signature)
        return (
          <i
            key={beat}
            className="absolute inset-y-0 w-px"
            style={{ left: `${(beat / fieldBeats) * 100}%`, background: bar ? 'var(--lm-grid-line-strong)' : 'var(--lm-grid-line)' }}
            data-beat={beat}
            data-bar={bar ? '' : undefined}
          />
        )
      })}
    </div>
  )
}

/**
 * Puts what it is the ref of where the playhead is, on every move of it and
 * with no render: the playhead moves on every frame while the transport
 * plays. It is moved by a transform, to a whole pixel as the scroll is
 * (followed, the playhead stands still to the pixel), and is a layer of its
 * own: its moving lays nothing out and paints nothing under it.
 */
function usePlayheadMark(playhead: PlayheadStore, pxPerSec: number) {
  const markRef = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const mark = markRef.current
    if (!mark) return
    const across = movedAcross(mark)
    let shownPx = Number.NaN
    const move = () => {
      const px = Math.round(playhead.get() * pxPerSec)
      if (px === shownPx) return
      shownPx = px
      across.put(px)
    }
    move()
    const leave = playhead.subscribe(move)
    return () => {
      leave()
      across.end()
    }
  }, [playhead, pxPerSec])
  return markRef
}

/**
 * The playheads of the sounds that loop at a length of their own, as they
 * stand now. Rendered again only when one of them is on another pixel, comes
 * or goes: with no such sound, never.
 */
function useLanePlayheads({ playhead, lanePlayheads, pxPerSec }: PlayheadsProps): readonly LanePlayhead[] {
  usePlayheadSelector(playhead, (_sec, elapsedSec) => {
    const heads = lanePlayheads?.(elapsedSec) ?? NO_LANE_PLAYHEADS
    return heads.length === 0
      ? ''
      : heads.map((head) => `${head.sampleId}:${head.colour}:${Math.round(head.positionSec * pxPerSec)}`).join(' ')
  })
  return lanePlayheads?.(playhead.elapsed()) ?? NO_LANE_PLAYHEADS
}

/**
 * The playheads on the ruler: one for each sound that loops at a length of
 * its own, and the playhead itself. They are a component of their own
 * because they move on every frame while the transport plays: the timeline
 * around them is not rendered then, and the playhead itself is moved on the
 * page with no render at all.
 */
function RulerPlayheads(props: PlayheadsProps) {
  const { playhead, pxPerSec } = props
  const heads = useLanePlayheads(props)
  const markRef = usePlayheadMark(playhead, pxPerSec)
  return (
    <>
      {heads.map((head) => (
        <div
          key={head.sampleId}
          className="pointer-events-none absolute bottom-0 size-0 -translate-x-1/2 border-x-[3px] border-t-[5px] border-x-transparent"
          style={{
            left: Math.round(head.positionSec * pxPerSec),
            borderTopColor: `var(--lm-brush-${head.colour})`,
          }}
        />
      ))}
      {/* Cut to the ruler: the browser keeps a layer of its own for whatever comes after a mark that may be put anywhere. */}
      <div className="pointer-events-none absolute inset-0 overflow-clip">
        <div
          ref={markRef}
          className="al-playhead pointer-events-none absolute bottom-0 left-0 size-0 -translate-x-1/2 border-x-4 border-t-[6px] border-x-transparent border-t-al-playhead"
          {...PLAYHEAD_INFO}
        />
      </div>
    </>
  )
}

/** The same playheads down the field, as lines: moved on every frame for the same reason. */
function FieldPlayheads(props: PlayheadsProps) {
  const { playhead, pxPerSec } = props
  const heads = useLanePlayheads(props)
  const markRef = usePlayheadMark(playhead, pxPerSec)
  return (
    <>
      {heads.map((head) => (
        // A sound on a loop of its own length: its strokes sound as this line crosses them.
        <div
          key={head.sampleId}
          aria-hidden="true"
          className="pointer-events-none absolute inset-y-0 z-10 w-px opacity-80"
          style={{
            left: Math.round(head.positionSec * pxPerSec),
            background: `var(--lm-brush-${head.colour})`,
          }}
          data-testid="lane-playhead"
          data-sample-id={head.sampleId}
        />
      ))}
      <div
        ref={markRef}
        aria-hidden="true"
        className="al-playhead pointer-events-none absolute inset-y-0 left-0 z-10 w-px bg-al-playhead"
        data-testid="playhead"
        {...PLAYHEAD_INFO}
      />
    </>
  )
}
