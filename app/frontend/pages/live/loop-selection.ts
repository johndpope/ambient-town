// Loop Selection: what Mod+L does with something selected.
//
// With a part of strokes selected, or a stroke, or several, the key puts the
// loop brace around it and switches the loop on: the loop comes round on that
// stretch of the timeline, and the rest of the piece stays where it is,
// unheard for as long (`audio/loop-brace.ts`). With nothing selected, and
// when the loop is already on around exactly what is selected, the key is the
// loop's switch, as it was before there was a brace to move: pressed again on
// the same selection it switches the loop off, and the timeline plays through
// from end to end.
//
// What the selection is, is the page's to say; what the key does with it is
// worked out here, so the stroke's menu, Find and the key do the same.

import { fitBrace, sameBrace, type LoopBrace } from '@/audio/loop-brace'

import { partLength, type StrokeRange } from './stroke-range'
import { clipEndSec } from './timeline-clips'
import type { SampleRegion } from './timeline-model'

/** A stretch of the timeline to loop, and what it is the stretch of, as a line names it. */
export interface LoopSpan {
  fromSec: number
  toSec: number
  /** "the selected part", a stroke by its name, or several by their count. */
  of: string
  /** It is several strokes: what a sentence says of it, it says of more than one. */
  several?: boolean
}

/**
 * What Loop Selection is about: the part that is selected, or with none the
 * selected strokes, from where the first of them starts to where the last of
 * them ends. Null with nothing selected.
 */
export function selectionSpan(range: StrokeRange | null, chosen: readonly SampleRegion[]): LoopSpan | null {
  if (range) return { fromSec: range.fromSec, toSec: range.toSec, of: 'the selected part' }
  if (chosen.length === 0) return null
  return {
    fromSec: Math.min(...chosen.map((stroke) => stroke.startSec)),
    toSec: Math.max(...chosen.map(clipEndSec)),
    of: chosen.length === 1 ? `"${chosen[0].name}"` : `${chosen.length} strokes`,
    ...(chosen.length > 1 ? { several: true } : {}),
  }
}

/** What the key does: puts the brace somewhere (null is the whole piece) with the loop on, or works the loop's switch. */
export type LoopMove = { kind: 'around'; brace: LoopBrace | null } | { kind: 'switch'; on: boolean }

/**
 * What Mod+L does now, in a piece `pieceSec` long: the brace goes around
 * `span`, unless there is none or the loop is on around it already, and then
 * the loop is switched.
 */
export function loopMove(
  span: Pick<LoopSpan, 'fromSec' | 'toSec'> | null,
  now: { brace: LoopBrace | null; loopEnabled: boolean },
  pieceSec: number,
): LoopMove {
  if (span) {
    // A selection lies in the piece: no brace for it means it is the whole of it.
    const brace = fitBrace(span.fromSec, span.toSec, pieceSec)
    if (!now.loopEnabled || !sameBrace(brace, now.brace)) return { kind: 'around', brace }
  }
  return { kind: 'switch', on: !now.loopEnabled }
}

/** Whether the loop is on around exactly this span: what a row that would put it there says instead. */
export function loopsAround(
  span: Pick<LoopSpan, 'fromSec' | 'toSec'> | null,
  now: { brace: LoopBrace | null; loopEnabled: boolean },
  pieceSec: number,
): boolean {
  return span !== null && loopMove(span, now, pieceSec).kind === 'switch'
}

/** The way back, as every line about a brace says it. */
export const LOOP_WHOLE_HOW = 'A click on the brace loops the whole piece again'

/** What a brace put around a selection did, for the line that passes. */
export function loopNote(span: LoopSpan, brace: LoopBrace | null): string {
  if (!brace) return `The loop is the whole piece: ${span.of} ${span.several ? 'run' : 'runs'} from its start to its end.`
  return `Looping ${partLength(brace.startSec, brace.endSec)} around ${span.of}. The rest of the piece stays where it is, unheard while the loop is on. ${LOOP_WHOLE_HOW}.`
}

/** Find's row for the way back, with no key of its own. */
export const LOOP_WHOLE_COMMAND = {
  id: 'loop.whole',
  title: 'Loop the whole piece',
  group: 'Transport',
  // (Not "remove" or "delete", which Find reads as taking something away for good; nor the words of the row that
  // puts the brace around a selection, which would light this one first.)
  words: 'brace off reset all entire back clear',
} as const
