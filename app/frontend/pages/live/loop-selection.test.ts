import { describe, expect, it } from 'vitest'

import { BRACE_SHORTEST_SEC } from '@/audio/loop-brace'

import { LOOP_WHOLE_COMMAND, LOOP_WHOLE_HOW, loopMove, loopNote, loopsAround, selectionSpan } from './loop-selection'
import { searchPalette, type PaletteCommand } from './palette'
import type { StrokeRange } from './stroke-range'
import { createSampleRegion, type SampleRegion } from './timeline-model'

/** A stroke of a 10 s sound, 4 s long, unless told otherwise. */
function stroke(id: string, startSec: number, overrides: Partial<SampleRegion> = {}): SampleRegion {
  return {
    ...createSampleRegion({ sampleId: 7, name: 'Rain', url: '/rain.wav', startSec, sourceDurationSec: 10 }),
    id,
    durationSec: 4,
    ...overrides,
  }
}

// Sixteen bars of four at 120: the 32 seconds a new piece is.
const PIECE_SEC = 32
const BRACE = { startSec: 8, endSec: 12 }

describe('selectionSpan', () => {
  it('is nothing with nothing selected', () => {
    expect(selectionSpan(null, [])).toBeNull()
  })

  it('is one selected stroke from its start to its end, named in quotes', () => {
    expect(selectionSpan(null, [stroke('a', 6)])).toEqual({ fromSec: 6, toSec: 10, of: '"Rain"' })
    expect(selectionSpan(null, [stroke('b', 9, { durationSec: 1.5, name: 'Bell' })])).toEqual({ fromSec: 9, toSec: 10.5, of: '"Bell"' })
  })

  it('is several strokes from where the first starts to where the last ends, by their count', () => {
    // In whatever order they were chosen, and with the one that ends last not the one that starts last.
    const chosen = [stroke('c', 14, { durationSec: 1 }), stroke('a', 6), stroke('b', 9, { durationSec: 8, name: 'Bell' })]
    expect(selectionSpan(null, chosen)).toEqual({ fromSec: 6, toSec: 17, of: '3 strokes', several: true })
    expect(selectionSpan(null, chosen.slice(0, 2))).toEqual({ fromSec: 6, toSec: 15, of: '2 strokes', several: true })
  })

  it('is the selected part before any chosen stroke: a part wins', () => {
    const range: StrokeRange = { fromSec: 7, toSec: 9.5, ids: ['a'] }
    expect(selectionSpan(range, [stroke('a', 6), stroke('b', 20)])).toEqual({ fromSec: 7, toSec: 9.5, of: 'the selected part' })
    expect(selectionSpan(range, [])).toEqual({ fromSec: 7, toSec: 9.5, of: 'the selected part' })
  })
})

describe('loopMove', () => {
  const span = { fromSec: 8, toSec: 12 }

  it('puts the brace around the selection while the loop is off, and switches it on', () => {
    expect(loopMove(span, { brace: null, loopEnabled: false }, PIECE_SEC)).toEqual({ kind: 'around', brace: BRACE })
    // With the brace there already and the loop off, it is still around: the loop comes on with it.
    expect(loopMove(span, { brace: BRACE, loopEnabled: false }, PIECE_SEC)).toEqual({ kind: 'around', brace: BRACE })
  })

  it('puts the brace around the selection while the loop is on around something else', () => {
    expect(loopMove(span, { brace: null, loopEnabled: true }, PIECE_SEC)).toEqual({ kind: 'around', brace: BRACE })
    expect(loopMove(span, { brace: { startSec: 16, endSec: 20 }, loopEnabled: true }, PIECE_SEC)).toEqual({ kind: 'around', brace: BRACE })
    // One end the same is another brace.
    expect(loopMove(span, { brace: { startSec: 8, endSec: 14 }, loopEnabled: true }, PIECE_SEC)).toEqual({ kind: 'around', brace: BRACE })
  })

  it('switches the loop off while it is on around exactly the selection', () => {
    expect(loopMove(span, { brace: BRACE, loopEnabled: true }, PIECE_SEC)).toEqual({ kind: 'switch', on: false })
    // Seconds that came off beats and back are the same brace.
    expect(loopMove(span, { brace: { startSec: 8 + 1e-9, endSec: 12 - 1e-9 }, loopEnabled: true }, PIECE_SEC)).toEqual({ kind: 'switch', on: false })
  })

  it('is the loop\'s switch with nothing selected, whatever the brace', () => {
    expect(loopMove(null, { brace: null, loopEnabled: true }, PIECE_SEC)).toEqual({ kind: 'switch', on: false })
    expect(loopMove(null, { brace: null, loopEnabled: false }, PIECE_SEC)).toEqual({ kind: 'switch', on: true })
    expect(loopMove(null, { brace: BRACE, loopEnabled: true }, PIECE_SEC)).toEqual({ kind: 'switch', on: false })
    expect(loopMove(null, { brace: BRACE, loopEnabled: false }, PIECE_SEC)).toEqual({ kind: 'switch', on: true })
  })

  it('is the switch for a selection that is the whole piece, in a piece that loops whole', () => {
    const whole = { fromSec: 0, toSec: PIECE_SEC }
    expect(loopMove(whole, { brace: null, loopEnabled: true }, PIECE_SEC)).toEqual({ kind: 'switch', on: false })
    // With the loop off it puts the loop on around the whole piece: no brace.
    expect(loopMove(whole, { brace: null, loopEnabled: false }, PIECE_SEC)).toEqual({ kind: 'around', brace: null })
    // And with a brace around a part, the whole piece is somewhere else to loop.
    expect(loopMove(whole, { brace: BRACE, loopEnabled: true }, PIECE_SEC)).toEqual({ kind: 'around', brace: null })
  })

  it('fits the brace to the piece: held inside it, and the shortest loop at the least', () => {
    expect(loopMove({ fromSec: 28, toSec: 40 }, { brace: null, loopEnabled: true }, PIECE_SEC)).toEqual({
      kind: 'around',
      brace: { startSec: 28, endSec: PIECE_SEC },
    })
    expect(loopMove({ fromSec: 8, toSec: 8.05 }, { brace: null, loopEnabled: true }, PIECE_SEC)).toEqual({
      kind: 'around',
      brace: { startSec: 8, endSec: 8 + BRACE_SHORTEST_SEC },
    })
    // Pressed again on that short selection, the loop is around what it came to already.
    expect(loopMove({ fromSec: 8, toSec: 8.05 }, { brace: { startSec: 8, endSec: 8 + BRACE_SHORTEST_SEC }, loopEnabled: true }, PIECE_SEC)).toEqual({
      kind: 'switch',
      on: false,
    })
  })

  it('goes by the length of the piece it is told', () => {
    // In a piece 12 s long, 0 to 12 is the whole of it.
    expect(loopMove({ fromSec: 0, toSec: 12 }, { brace: null, loopEnabled: true }, 12)).toEqual({ kind: 'switch', on: false })
    expect(loopMove({ fromSec: 0, toSec: 12 }, { brace: null, loopEnabled: true }, PIECE_SEC)).toEqual({ kind: 'around', brace: { startSec: 0, endSec: 12 } })
  })
})

describe('loopsAround', () => {
  const span = { fromSec: 8, toSec: 12 }

  it('says the loop is on around exactly the selection', () => {
    expect(loopsAround(span, { brace: BRACE, loopEnabled: true }, PIECE_SEC)).toBe(true)
    expect(loopsAround({ fromSec: 0, toSec: PIECE_SEC }, { brace: null, loopEnabled: true }, PIECE_SEC)).toBe(true)
  })

  it('says it is not with the loop off, around something else, or around the whole piece', () => {
    expect(loopsAround(span, { brace: BRACE, loopEnabled: false }, PIECE_SEC)).toBe(false)
    expect(loopsAround(span, { brace: { startSec: 8, endSec: 16 }, loopEnabled: true }, PIECE_SEC)).toBe(false)
    expect(loopsAround(span, { brace: null, loopEnabled: true }, PIECE_SEC)).toBe(false)
  })

  it('is never so with nothing selected, where the key is the switch all the same', () => {
    expect(loopsAround(null, { brace: BRACE, loopEnabled: true }, PIECE_SEC)).toBe(false)
    expect(loopsAround(null, { brace: null, loopEnabled: true }, PIECE_SEC)).toBe(false)
    expect(loopsAround(null, { brace: null, loopEnabled: false }, PIECE_SEC)).toBe(false)
  })
})

describe('loopNote', () => {
  it('says how long the loop is, around what, that the rest stays, and the way back', () => {
    expect(loopNote({ fromSec: 6, toSec: 10, of: '"Rain"' }, { startSec: 6, endSec: 10 })).toBe(
      'Looping 4 s around "Rain". The rest of the piece stays where it is, unheard while the loop is on. A click on the brace loops the whole piece again.',
    )
    // The length is the brace's, which a short selection is made longer than.
    expect(loopNote({ fromSec: 8, toSec: 8.05, of: 'the selected part' }, { startSec: 8, endSec: 8.25 })).toBe(
      `Looping 250 ms around the selected part. The rest of the piece stays where it is, unheard while the loop is on. ${LOOP_WHOLE_HOW}.`,
    )
    expect(loopNote({ fromSec: 6, toSec: 18.5, of: '3 strokes' }, { startSec: 6, endSec: 18.5 })).toContain('Looping 12.5 s around 3 strokes.')
  })

  it('says the loop is the whole piece where the selection ran from its start to its end', () => {
    expect(loopNote({ fromSec: 0, toSec: 32, of: '"Rain"' }, null)).toBe('The loop is the whole piece: "Rain" runs from its start to its end.')
    expect(loopNote({ fromSec: 0, toSec: 32, of: 'the selected part' }, null)).toBe(
      'The loop is the whole piece: the selected part runs from its start to its end.',
    )
    // Several strokes are named by their count here too, and nothing is said of a brace or of a rest that is unheard.
    const several = loopNote({ fromSec: 0, toSec: 32, of: '4 strokes', several: true }, null)
    expect(several).toBe('The loop is the whole piece: 4 strokes run from its start to its end.')
    expect(several).not.toContain('unheard')
    expect(several).not.toContain(LOOP_WHOLE_HOW)
  })

  it('is one sentence a person can read: no dash, no exclamation', () => {
    for (const note of [loopNote({ fromSec: 6, toSec: 10, of: '"Rain"' }, { startSec: 6, endSec: 10 }), loopNote({ fromSec: 0, toSec: 32, of: '"Rain"' }, null), LOOP_WHOLE_HOW]) {
      expect(note, note).not.toMatch(/[!—]/)
    }
  })
})

describe('LOOP_WHOLE_COMMAND', () => {
  it('is Find\'s row for the way back: named for what it does, among the transport\'s', () => {
    expect(LOOP_WHOLE_COMMAND).toMatchObject({ id: 'loop.whole', title: 'Loop the whole piece', group: 'Transport' })
    expect(LOOP_WHOLE_COMMAND.title.length).toBeLessThanOrEqual(52)
    // The words it is found by besides its name are plain words, with none said twice.
    const words = LOOP_WHOLE_COMMAND.words.split(' ')
    expect(words.every((word) => /^[a-z]+$/.test(word))).toBe(true)
    expect(new Set(words).size).toBe(words.length)
  })

  it('is found by what a person would call it', () => {
    const row: PaletteCommand = { ...LOOP_WHOLE_COMMAND, run: () => {} }
    const play: PaletteCommand = { id: 'play', title: 'Play or stop', group: 'Transport', run: () => {} }
    const found = (typed: string) => searchPalette(typed, [play, row], []).map((entry) => (entry.kind === 'command' ? entry.command.id : entry.kind))
    for (const typed of ['loop the whole piece', 'whole piece', 'whole', 'brace', 'reset loop', 'loop all', 'entire piece', 'loop back', 'clear brace']) {
      expect(found(typed), typed).toEqual(['loop.whole'])
    }
    expect(found('play')).toEqual(['play'])
    // Not by the words for taking something away for good: Find reads "remove" as "delete".
    for (const typed of ['remove', 'delete']) expect(found(typed), typed).toEqual([])
  })
})
