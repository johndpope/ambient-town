import { describe, expect, it } from 'vitest'

import type { LiveEngine } from '@/audio/live-engine'
import { MAX_WAITING } from '@/pages/live/proposals'
import { DEFAULT_STROKE_ROWS, createSampleRegion } from '@/pages/live/timeline-model'

import { runTool, type ToolCaller } from '../run'
import { createTestHost, type TestHost } from '../testing'

type Row = Record<string, any>

async function call(host: TestHost, name: string, args: unknown = {}, caller: ToolCaller = 'script', agent: string | null = null) {
  const outcome = await runTool(host, name, args, caller, agent)
  if (!outcome.ok) throw new Error(`${name} was refused: ${outcome.error}`)
  return outcome.result as Row
}

async function refusal(host: TestHost, name: string, args: unknown = {}): Promise<string> {
  const outcome = await runTool(host, name, args, 'script')
  if (outcome.ok) throw new Error(`${name} was not refused`)
  return outcome.error
}

/** A page and two factory sounds: `long` outlasts what these tests propose, `short` is a few seconds. */
async function setup() {
  const host = createTestHost()
  const { sounds } = await call(host, 'list_sounds', { source: 'factory' })
  const long = (sounds as Row[]).find((sound) => sound.durationSec >= 16)
  const short = (sounds as Row[]).find((sound) => sound.durationSec <= 4)
  if (!long || !short) throw new Error('the factory bank has no sound of the lengths these tests propose')
  return { host, long, short }
}

async function propose(host: TestHost, strokes: Row[], extra: Row = {}, agent: string | null = 'Claude Code'): Promise<Row[]> {
  return (await call(host, 'propose_strokes', { strokes, ...extra }, 'bridge', agent)).proposed
}

const waitingIds = (host: TestHost) => host.proposals.snapshot.waiting.map((proposal) => proposal.id)
const strokeIds = (host: TestHost) => host.arrangement.snapshot.strokes.map((stroke) => stroke.id)

describe('propose_strokes', () => {
  it('puts a ghost on the field and nothing in the arrangement', async () => {
    const { host, long } = await setup()
    const result = await call(
      host,
      'propose_strokes',
      { strokes: [{ soundId: long.soundId, startSec: 4, durationSec: 8, note: 'a swell into the second half' }] },
      'bridge',
      'Claude Code',
    )
    expect(result.waiting).toBe(1)
    expect(result.note).toMatch(/Nothing sounds or is saved yet/)
    const [proposed] = result.proposed
    expect(proposed).toEqual({
      proposalId: proposed.proposalId,
      soundId: long.soundId,
      name: long.name,
      startSec: 4,
      durationSec: 8,
      endSec: 12,
      row: 0,
      rows: DEFAULT_STROKE_ROWS,
      differentPasses: { count: 1 },
      note: 'a swell into the second half',
      proposedBy: 'Claude Code',
    })
    expect(waitingIds(host)).toEqual([proposed.proposalId])

    // Not painted, not a mixer strip, not an undo step.
    expect(host.arrangement.snapshot.strokes).toEqual([])
    expect(host.arrangement.snapshot.sounds).toEqual([])
    expect(host.arrangement.snapshot.canUndo).toBe(false)
    expect((await call(host, 'list_strokes')).total).toBe(0)
  })

  it('says who proposed: the agent by name over the bridge, in general words otherwise', async () => {
    const { host, long } = await setup()
    const stroke = { soundId: long.soundId, startSec: 0, durationSec: 2 }
    const named = await call(host, 'propose_strokes', { strokes: [stroke] }, 'bridge', 'Codex')
    const nameless = await call(host, 'propose_strokes', { strokes: [stroke] }, 'bridge')
    const scripted = await call(host, 'propose_strokes', { strokes: [stroke] }, 'script')
    const inWindow = await call(host, 'propose_strokes', { strokes: [stroke] }, 'window')
    expect(named.proposed[0].proposedBy).toBe('Codex')
    expect(nameless.proposed[0].proposedBy).toBe('An outside agent')
    expect(scripted.proposed[0].proposedBy).toBe('An outside agent')
    expect(inWindow.proposed[0].proposedBy).toBe('The agent')
  })

  it('takes the fields add_strokes takes, through the same limits', async () => {
    const { host, long } = await setup()
    const [proposed] = await propose(host, [
      {
        soundId: long.soundId,
        startSec: 3.8,
        durationSec: 6.2,
        row: 5,
        rows: 3,
        gainDb: -6,
        fadeInSec: 2,
        fadeOutSec: 1,
        reversed: true,
      },
    ])
    expect(proposed).toMatchObject({
      startSec: 4,
      durationSec: 6,
      row: 5,
      rows: 3,
      gainDb: -6,
      fadeInSec: 2,
      fadeOutSec: 1,
      reversed: true,
    })
    // On a lower row it has a place in the depth of the field, as a stroke there has.
    expect(proposed.place).toBeDefined()
    const [offGrid] = await propose(host, [{ soundId: long.soundId, startSec: 3.8, durationSec: 6.2 }], { snap: false })
    expect(offGrid).toMatchObject({ startSec: 3.8, durationSec: 6.2 })
  })

  it('lays each ghost on the first row clear of the strokes and of the other ghosts', async () => {
    const { host, long } = await setup()
    await call(host, 'add_strokes', { strokes: [{ soundId: long.soundId, startSec: 0, durationSec: 8 }] })
    const proposed = await propose(host, [
      { soundId: long.soundId, startSec: 2, durationSec: 4 },
      { soundId: long.soundId, startSec: 4, durationSec: 4 },
      // Clear of everything in time: the top row is free there.
      { soundId: long.soundId, startSec: 20, durationSec: 4 },
    ])
    expect(proposed.map((entry) => entry.row)).toEqual([2, 4, 0])
    const [later] = await propose(host, [{ soundId: long.soundId, startSec: 3, durationSec: 2 }])
    expect(later.row).toBe(6)
  })

  it('gives every stroke of a call the call’s note unless it has its own, and none when there is none', async () => {
    const { host, long } = await setup()
    const proposed = await propose(
      host,
      [
        { soundId: long.soundId, startSec: 0, durationSec: 2 },
        { soundId: long.soundId, startSec: 4, durationSec: 2, note: '  this one answers it ' },
      ],
      { note: 'a call and its answer' },
    )
    expect(proposed.map((entry) => entry.note)).toEqual(['a call and its answer', 'this one answers it'])
    const [bare] = await propose(host, [{ soundId: long.soundId, startSec: 8, durationSec: 2, note: '   ' }])
    expect('note' in bare).toBe(false)
  })

  it('proposes one pass of the sound when no length is given', async () => {
    const { host, short } = await setup()
    const [proposed] = await propose(host, [{ soundId: short.soundId, startSec: 1 }])
    expect(proposed.durationSec).toBe(short.durationSec)
  })

  it('refuses a sound that is not there, and leaves no ghost behind', async () => {
    const { host, long } = await setup()
    const error = await refusal(host, 'propose_strokes', {
      strokes: [
        { soundId: long.soundId, startSec: 0 },
        { soundId: 42, startSec: 4 },
      ],
    })
    expect(error).toMatch(/There is no sound 42/)
    expect(waitingIds(host)).toEqual([])
  })

  it('refuses a note too long to read on a ghost, and a call with no strokes', async () => {
    const { host, long } = await setup()
    expect(
      await refusal(host, 'propose_strokes', { strokes: [{ soundId: long.soundId, startSec: 0, note: 'x'.repeat(141) }] }),
    ).toMatch(/at most 140 characters/)
    expect(await refusal(host, 'propose_strokes', { strokes: [] })).toMatch(/do not fit propose_strokes/)
  })

  it('holds only so many ghosts at once, and says how to make room', async () => {
    const { host, long } = await setup()
    const stroke = { soundId: long.soundId, startSec: 0, durationSec: 1 }
    await propose(host, Array.from({ length: MAX_WAITING - 1 }, () => stroke))
    const error = await refusal(host, 'propose_strokes', { strokes: [stroke, stroke] })
    expect(error).toContain(`Only ${MAX_WAITING} proposals can wait at once and ${MAX_WAITING - 1} do`)
    expect(error).toMatch(/resolve_proposals/)
    expect(waitingIds(host)).toHaveLength(MAX_WAITING - 1)
    await propose(host, [stroke])
    expect(waitingIds(host)).toHaveLength(MAX_WAITING)
  })

  it('holds the limit against two calls made at once', async () => {
    const { host, short } = await setup()
    const forty = Array.from({ length: 40 }, (_, index) => ({ soundId: short.soundId, startSec: index % 8, row: 0 }))
    const outcomes = await Promise.all([
      runTool(host, 'propose_strokes', { strokes: forty }, 'script'),
      runTool(host, 'propose_strokes', { strokes: forty }, 'script'),
    ])
    // Each found room when it began; the second to be ready is refused and leaves no ghost.
    expect(outcomes.map((outcome) => outcome.ok)).toEqual([true, false])
    expect(outcomes[1].ok ? '' : outcomes[1].error).toMatch(new RegExp(`Only ${MAX_WAITING} proposals can wait at once and 40 do`))
    expect(host.proposals.snapshot.waiting).toHaveLength(40)
  })

  it('offers two calls made at once a free row each', async () => {
    const { host, long } = await setup()
    const ghost = { soundId: long.soundId, startSec: 0, durationSec: 4 }
    const outcomes = await Promise.all([
      runTool(host, 'propose_strokes', { strokes: [ghost] }, 'script'),
      runTool(host, 'propose_strokes', { strokes: [ghost] }, 'script'),
    ])
    const rows = outcomes.map((outcome) => (outcome.ok ? (outcome.result as Row).proposed[0].row : outcome.error))
    // Clear of what is already proposed: side by side each looked before the other's ghost was there.
    expect(new Set(rows).size).toBe(2)
  })

  it('offers nothing on a piece that took the field while its sound was read', async () => {
    const { host, long } = await setup()
    host.attach({ sample: () => undefined } as unknown as LiveEngine)
    let read = () => {}
    const reading = new Promise<void>((resolve) => {
      read = resolve
    })
    host.loadSample = async () => {
      await reading
      return null
    }
    const proposing = runTool(host, 'propose_strokes', { strokes: [{ soundId: long.soundId, startSec: 0 }] }, 'script')
    await new Promise((resolve) => setTimeout(resolve, 0))
    // The page drops the ghosts that wait when a piece leaves; this one was still on its way.
    host.newSession()
    read()
    expect(await proposing).toEqual({ ok: false, error: 'Another piece took the field while this was read, so nothing was proposed.' })
    expect(waitingIds(host)).toEqual([])
  })

  it('offers a ghost on the first row that is free when it is offered, not one that was free before it waited', async () => {
    const { host, long, short } = await setup()
    host.attach({ sample: () => undefined } as unknown as LiveEngine)
    // The second sound's length is being read, and stays so until the test lets it go.
    let read = () => {}
    const reading = new Promise<void>((resolve) => {
      read = resolve
    })
    host.loadSample = async (id) => {
      if (id === short.soundId) await reading
      return null
    }
    const proposing = runTool(
      host,
      'propose_strokes',
      {
        strokes: [
          { soundId: long.soundId, startSec: 0, durationSec: 4 },
          { soundId: short.soundId, startSec: 16 },
        ],
      },
      'script',
    )
    await new Promise((resolve) => setTimeout(resolve, 0))
    // Meanwhile the person paints a stroke of their own in the first ghost's bars, on the top row.
    const own = createSampleRegion({ sampleId: long.soundId, name: long.name, url: long.url, startSec: 0, durationSec: 4, id: 'the-persons-own' })
    host.arrangement.commit([...host.arrangement.strokes, own], 'Paint stroke')
    read()
    const outcome = await proposing
    if (!outcome.ok) throw new Error(outcome.error)
    // Clear of what is painted: the row was free when the call began and is the person's now.
    expect((outcome.result as Row).proposed.map((ghost: Row) => ghost.row)).toEqual([DEFAULT_STROKE_ROWS, 0])
  })

  it('shows in get_state as a count and a hint', async () => {
    const { host, long } = await setup()
    expect((await call(host, 'get_state')).timeline.proposals).toBe(0)
    await propose(host, [{ soundId: long.soundId, startSec: 0, durationSec: 2 }])
    const one = await call(host, 'get_state')
    expect(one.timeline.proposals).toBe(1)
    expect(one.timeline.strokes).toBe(0)
    expect(one.hints).toContain(
      '1 proposed stroke waits on the field as a ghost for the person’s answer (list_proposals).'.replace('’', "'"),
    )
    await propose(host, [{ soundId: long.soundId, startSec: 4, durationSec: 2 }])
    expect((await call(host, 'get_state')).hints).toContain(
      "2 proposed strokes wait on the field as ghosts for the person's answer (list_proposals).",
    )
  })
})

describe('list_proposals', () => {
  it('lists what waits and what became of the rest', async () => {
    const { host, long, short } = await setup()
    const [a, b, c] = await propose(host, [
      { soundId: long.soundId, startSec: 0, durationSec: 4, note: 'first' },
      { soundId: short.soundId, startSec: 8 },
      { soundId: long.soundId, startSec: 16, durationSec: 4 },
    ])
    // The person paints over one and erases another.
    host.keepProposals([a.proposalId], 'person')
    host.dropProposals([b.proposalId], 'person')

    const listed = await call(host, 'list_proposals')
    expect(listed.waiting).toEqual([c])
    expect(listed.answered).toEqual([
      {
        proposalId: a.proposalId,
        soundId: long.soundId,
        name: long.name,
        answer: 'kept',
        answeredBy: 'person',
        strokeId: a.proposalId,
      },
      { proposalId: b.proposalId, soundId: short.soundId, name: short.name, answer: 'dropped', answeredBy: 'person' },
    ])
    expect('waited' in listed).toBe(false)
  })

  it('waits for the person’s answer when asked to', async () => {
    const { host, long } = await setup()
    const [a, b] = await propose(host, [
      { soundId: long.soundId, startSec: 0, durationSec: 4 },
      { soundId: long.soundId, startSec: 8, durationSec: 4 },
    ])
    const listing = call(host, 'list_proposals', { waitSec: 30 })
    setTimeout(() => host.keepProposals([a.proposalId], 'person'), 5)
    setTimeout(() => host.dropProposals([b.proposalId], 'person'), 15)
    const listed = await listing
    expect(listed.waited).toBe('every proposal was answered')
    expect(listed.waiting).toEqual([])
    expect(listed.answered.map((answer: Row) => answer.answer)).toEqual(['kept', 'dropped'])
  })

  it('comes back when the wait runs out, with what still waits', async () => {
    const { host, long } = await setup()
    const [a] = await propose(host, [{ soundId: long.soundId, startSec: 0, durationSec: 4 }])
    const listed = await call(host, 'list_proposals', { waitSec: 1 })
    expect(listed.waited).toBe('the wait ran out with proposals still waiting')
    expect(listed.waiting).toEqual([a])
  })

  it('does not wait when nothing waits, and refuses a wait past its limit', async () => {
    const { host } = await setup()
    const started = Date.now()
    const listed = await call(host, 'list_proposals', { waitSec: 60 })
    expect(Date.now() - started).toBeLessThan(500)
    expect(listed).toEqual({ waiting: [], answered: [] })
    expect(await refusal(host, 'list_proposals', { waitSec: 121 })).toMatch(/do not fit list_proposals/)
  })
})

describe('resolve_proposals', () => {
  it('keeps proposals as strokes under the same ids, in one undo step', async () => {
    const { host, long, short } = await setup()
    const [a, b, c] = await propose(host, [
      { soundId: long.soundId, startSec: 0, durationSec: 4, gainDb: -3 },
      { soundId: short.soundId, startSec: 8 },
      { soundId: long.soundId, startSec: 16, durationSec: 4 },
    ])
    const result = await call(host, 'resolve_proposals', { answer: 'keep', proposalIds: [a.proposalId, b.proposalId] })
    expect(result.kept.map((stroke: Row) => stroke.strokeId)).toEqual([a.proposalId, b.proposalId])
    expect(result.kept[0]).toMatchObject({ soundId: long.soundId, startSec: 0, durationSec: 4, gainDb: -3 })
    expect(result.waiting).toBe(1)
    expect(result.total).toBe(2)
    expect(strokeIds(host).sort()).toEqual([a.proposalId, b.proposalId].sort())
    expect(waitingIds(host)).toEqual([c.proposalId])
    // Each kept sound has its mixer strip, as a painted one has.
    expect(host.arrangement.snapshot.sounds.map((sound) => sound.sampleId).sort()).toEqual(
      [long.soundId, short.soundId].sort(),
    )
    expect((await call(host, 'list_proposals')).answered).toMatchObject([
      { proposalId: a.proposalId, answer: 'kept', answeredBy: 'agent' },
      { proposalId: b.proposalId, answer: 'kept', answeredBy: 'agent' },
    ])

    // One undo takes both strokes back; the ghosts do not return.
    await call(host, 'undo')
    expect(strokeIds(host)).toEqual([])
    expect(waitingIds(host)).toEqual([c.proposalId])
  })

  it('makes a kept proposal a stroke the stroke tools take', async () => {
    const { host, long } = await setup()
    const [a] = await propose(host, [{ soundId: long.soundId, startSec: 0, durationSec: 4 }])
    await call(host, 'resolve_proposals', { answer: 'keep' })
    const { strokes } = await call(host, 'update_strokes', { updates: [{ strokeId: a.proposalId, startSec: 8 }] })
    expect(strokes[0]).toMatchObject({ strokeId: a.proposalId, startSec: 8 })
  })

  it('drops proposals without touching the arrangement', async () => {
    const { host, long } = await setup()
    const [a, b] = await propose(host, [
      { soundId: long.soundId, startSec: 0, durationSec: 4 },
      { soundId: long.soundId, startSec: 8, durationSec: 4 },
    ])
    expect(await call(host, 'resolve_proposals', { answer: 'drop', proposalIds: [b.proposalId] })).toEqual({
      dropped: 1,
      waiting: 1,
    })
    expect(waitingIds(host)).toEqual([a.proposalId])
    expect(host.arrangement.snapshot.strokes).toEqual([])
    expect(host.arrangement.snapshot.canUndo).toBe(false)
  })

  it('answers every one that waits when none is named', async () => {
    const { host, long } = await setup()
    await propose(host, [
      { soundId: long.soundId, startSec: 0, durationSec: 4 },
      { soundId: long.soundId, startSec: 8, durationSec: 4 },
    ])
    expect(await call(host, 'resolve_proposals', { answer: 'drop' })).toEqual({ dropped: 2, waiting: 0 })
  })

  it('counts a proposal named twice once', async () => {
    const { host, long } = await setup()
    const [a, b, c] = await propose(host, [
      { soundId: long.soundId, startSec: 0, durationSec: 4 },
      { soundId: long.soundId, startSec: 8, durationSec: 4 },
      { soundId: long.soundId, startSec: 16, durationSec: 4 },
    ])
    expect(
      await call(host, 'resolve_proposals', { answer: 'drop', proposalIds: [a.proposalId, a.proposalId] }),
    ).toEqual({ dropped: 1, waiting: 2 })
    const result = await call(host, 'resolve_proposals', { answer: 'keep', proposalIds: [b.proposalId, b.proposalId] })
    expect(result.kept.map((stroke: Row) => stroke.strokeId)).toEqual([b.proposalId])
    expect(result).toMatchObject({ waiting: 1, total: 1 })
    expect(waitingIds(host)).toEqual([c.proposalId])
  })

  it('refuses a proposal that does not wait, and answers none of the call', async () => {
    const { host, long } = await setup()
    const [a, b] = await propose(host, [
      { soundId: long.soundId, startSec: 0, durationSec: 4 },
      { soundId: long.soundId, startSec: 8, durationSec: 4 },
    ])
    host.dropProposals([b.proposalId], 'person')
    const error = await refusal(host, 'resolve_proposals', { answer: 'keep', proposalIds: [a.proposalId, b.proposalId] })
    expect(error).toContain(`No proposal "${b.proposalId}" is waiting`)
    expect(waitingIds(host)).toEqual([a.proposalId])
    expect(strokeIds(host)).toEqual([])
  })

  it('keeps nothing past the end of a piece made shorter since: that ghost waits, and says why', async () => {
    const { host, long } = await setup()
    // Sixteen bars at 120: the piece is 32 s long.
    const [inside, over, past] = await propose(host, [
      { soundId: long.soundId, startSec: 2, durationSec: 4, row: 0 },
      { soundId: long.soundId, startSec: 12, durationSec: 8, row: 4 },
      { soundId: long.soundId, startSec: 28, durationSec: 4, row: 8 },
    ])
    await call(host, 'set_length', { bars: 8 })

    const { waiting } = await call(host, 'list_proposals')
    expect(waiting.map((ghost: Row) => 'pastEnd' in ghost)).toEqual([false, false, true])
    expect(waiting[2].pastEnd).toMatch(/past the end of the piece/)

    // Named, it is refused and none of the call is answered, as fill_sketch refuses a sketch there.
    expect(await refusal(host, 'resolve_proposals', { answer: 'keep', proposalIds: [inside.proposalId, past.proposalId] })).toMatch(
      /starts at 28 s, past the end of the piece, which is 16 s long now/,
    )
    expect(waitingIds(host)).toEqual([inside.proposalId, over.proposalId, past.proposalId])

    // With none named, what is on the field is kept, the one that runs over the end whole, as it was proposed.
    const result = await call(host, 'resolve_proposals', { answer: 'keep' })
    expect(result.kept.map((stroke: Row) => [stroke.strokeId, stroke.startSec, stroke.endSec])).toEqual([
      [inside.proposalId, 2, 6],
      [over.proposalId, 12, 20],
    ])
    expect(result.waiting).toBe(1)
    expect(result.pastEnd).toMatch(/1 proposal starts past the end of the piece and still waits/)
    for (const stroke of host.arrangement.strokes) expect(stroke.startSec).toBeLessThan(16)
    expect(waitingIds(host)).toEqual([past.proposalId])
    expect(await refusal(host, 'resolve_proposals', { answer: 'keep' })).toMatch(/past the end of the piece/)

    // A longer piece has it again, as it was proposed.
    await call(host, 'set_length', { bars: 16 })
    const again = await call(host, 'resolve_proposals', { answer: 'keep', proposalIds: [past.proposalId] })
    expect(again.kept).toMatchObject([{ strokeId: past.proposalId, startSec: 28, endSec: 32 }])
  })

  it('keeps a ghost on its beat when the tempo changes, as the page does', async () => {
    const { host, short } = await setup()
    await call(host, 'set_length', { bars: 16 })
    const [ghost] = await propose(host, [{ soundId: short.soundId, startSec: 28, durationSec: 2 }])
    // Twice as fast: the piece is 16 s long, and beat 56 is at 14 s.
    await call(host, 'set_tempo', { bpm: 240 })
    const { waiting } = await call(host, 'list_proposals')
    expect(waiting).toHaveLength(1)
    expect(waiting[0]).toMatchObject({ proposalId: ghost.proposalId, startSec: 14 })
    expect(waiting[0].pastEnd).toBeUndefined()
    const kept = await call(host, 'resolve_proposals', { answer: 'keep' })
    expect(kept.kept).toHaveLength(1)
    expect(host.arrangement.strokes.find((stroke) => stroke.id === ghost.proposalId)?.startSec).toBe(14)
  })

  it('refuses when nothing waits, and an answer that is neither', async () => {
    const { host } = await setup()
    expect(await refusal(host, 'resolve_proposals', { answer: 'keep' })).toBe('No proposals are waiting.')
    expect(await refusal(host, 'resolve_proposals', { answer: 'maybe' })).toMatch(/do not fit resolve_proposals/)
  })
})

describe('the person’s answer on the field', () => {
  it('keeps several ghosts painted over in one drag as one undo step', async () => {
    const { host, long } = await setup()
    const [a, b] = await propose(host, [
      { soundId: long.soundId, startSec: 0, durationSec: 4 },
      { soundId: long.soundId, startSec: 8, durationSec: 4 },
    ])
    // What the field does while the brush is dragged across two ghosts.
    host.arrangement.beginGesture()
    host.keepProposals([a.proposalId], 'person')
    host.keepProposals([b.proposalId], 'person')
    host.arrangement.endGesture()
    expect(strokeIds(host)).toHaveLength(2)
    await call(host, 'undo')
    expect(strokeIds(host)).toEqual([])
  })
})

describe('ghosts that vary from their sound', () => {
  it('gives each ghost of a factory sound a variant of its own, which is the one it plays once kept', async () => {
    const { host, long, short } = await setup()
    await call(host, 'set_brush', { vary: { chords: 20, touch: 30 } })
    const [painted] = (await call(host, 'add_strokes', { strokes: [{ soundId: long.soundId, startSec: 24, durationSec: 4 }] })).painted
    const [a, b] = await propose(host, [
      { soundId: long.soundId, startSec: 0, durationSec: 4 },
      { soundId: long.soundId, startSec: 8, durationSec: 4 },
    ])
    // A second call counts the ghosts that wait, as it counts the strokes.
    const [c, d] = await propose(host, [
      { soundId: long.soundId, startSec: 16, durationSec: 4 },
      { soundId: short.soundId, startSec: 0 },
    ])
    for (const ghost of [a, b, c, d]) expect(ghost.variant).toMatchObject({ chords: 20, speed: 0, pattern: 0, touch: 30 })
    expect(new Set([painted, a, b, c].map((stroke) => stroke.variant.seed)).size).toBe(4)
    expect((await call(host, 'list_proposals')).waiting.map((ghost: Row) => ghost.variant)).toEqual([a, b, c, d].map((ghost) => ghost.variant))

    // And the other way: a stroke painted, or a sketch filled, while they wait takes none of theirs.
    const [later] = (await call(host, 'add_strokes', { strokes: [{ soundId: long.soundId, startSec: 28, durationSec: 4 }] })).painted
    const { sketchId } = (await call(host, 'sketch_sound', { startSec: 20, durationSec: 4 })).sketched
    const { filled } = await call(host, 'fill_sketch', { sketchId, soundId: long.soundId })
    expect(new Set([painted, a, b, c, later, filled].map((stroke) => stroke.variant.seed)).size).toBe(6)

    // Kept by an agent or painted over by the person, with Vary anywhere by then: the stroke is the ghost.
    await call(host, 'set_brush', { vary: { chords: 0, touch: 0 } })
    const { kept } = await call(host, 'resolve_proposals', { answer: 'keep', proposalIds: [a.proposalId] })
    expect(kept[0].variant).toEqual(a.variant)
    host.keepProposals([b.proposalId], 'person')
    const { strokes } = await call(host, 'list_strokes')
    const held = new Map((strokes as Row[]).map((stroke) => [stroke.strokeId, stroke]))
    expect(held.get(b.proposalId)?.variant).toEqual(b.variant)
    // One strip for the sound, not one for each variant.
    expect(host.arrangement.snapshot.sounds.map((sound) => sound.sampleId)).toEqual([long.soundId])
  })

  it('proposes every sound as it is listed while every kind of Vary is at 0', async () => {
    const { host, long } = await setup()
    const [ghost] = await propose(host, [{ soundId: long.soundId, startSec: 0, durationSec: 4 }])
    expect(ghost.variant).toBeUndefined()
    expect(host.proposals.snapshot.waiting[0].stroke.variant).toBeUndefined()
  })
})

describe('set_outside_agent', () => {
  it('reports the bridge as the settings panel shows it', async () => {
    const { host } = await setup()
    expect(await call(host, 'set_outside_agent')).toEqual({ on: false, bridge: 'off', agents: [] })
    expect((await call(host, 'get_state')).outsideAgent).toEqual({ on: false, bridge: 'off', agents: [] })
  })

  it('switches it on, and says how the bridge is started when none answers', async () => {
    const { host } = await setup()
    expect(await call(host, 'set_outside_agent', { on: true })).toEqual({
      on: true,
      bridge: 'looking',
      agents: [],
      note: 'No bridge is running: the person starts it with "npm run bridge" in the ambient-live folder.',
    })
    expect(await call(host, 'set_outside_agent', { on: false })).toEqual({ on: false, bridge: 'off', agents: [] })
  })

  it('hands over the lines that connect an agent once the bridge has given them', async () => {
    const { host } = await setup()
    const commands = {
      claudeCode: 'claude mcp add --scope user ambient-live -- node /app/bridge/stdio.mjs',
      codex: 'codex mcp add ambient-live -- node /app/bridge/stdio.mjs',
      antigravity: 'agy mcp add ambient-live -- node /app/bridge/stdio.mjs',
    }
    host.page.outsideAgent = { on: true, status: 'connected', agents: ['Claude Code'], commands, desktop: true }
    expect(await call(host, 'set_outside_agent')).toEqual({
      on: true,
      bridge: 'connected',
      agents: ['Claude Code'],
      connect: commands,
    })
  })

  it('does not tell the desktop app’s person to start a bridge it runs itself', async () => {
    const { host } = await setup()
    host.page.outsideAgent = { on: true, status: 'looking', agents: [], commands: null, desktop: true }
    expect('note' in (await call(host, 'set_outside_agent'))).toBe(false)
  })
})
