// The perform tools: what the perform deck does, done by an agent. Read the
// performance, go to a scene, bring a sound in or take it out, turn a dial,
// play a cue, and keep the set: capture, change and delete scenes, add and
// take away cues, set how moves land.

import { describe, expect, it } from 'vitest'

import { PERFORM_DIALS, soundTrack } from '@/pages/live/perform'

import { runTool } from '../run'
import { createTestHost, type TestHost } from '../testing'
import { searchTools } from './finding'
import { AGENT_TOOLS, agentTool } from './index'

// A tool's result is plain JSON; a test reads into it where it asserts.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Row = Record<string, any>

const STANDARD_DIALS: readonly string[] = PERFORM_DIALS.map((dial) => dial.id)

/** The three dials every piece has are worked out from its sounds each time: the piece never keeps them. */
function expectNoStandardDialKept(host: TestHost, after: string) {
  const kept = host.arrangement.snapshot.perform.dials.map((dial) => dial.id)
  expect(kept.filter((id) => STANDARD_DIALS.includes(id)), `dials kept in the piece after ${after}`).toEqual([])
}

async function call(host: TestHost, name: string, args: unknown = {}) {
  const outcome = await runTool(host, name, args, 'script')
  expectNoStandardDialKept(host, name)
  if (!outcome.ok) throw new Error(`${name} was refused: ${outcome.error}`)
  return outcome.result as Row
}

async function refusal(host: TestHost, name: string, args: unknown = {}): Promise<string> {
  const outcome = await runTool(host, name, args, 'script')
  expectNoStandardDialKept(host, name)
  if (outcome.ok) throw new Error(`${name} was not refused`)
  return outcome.error
}

/** How many undo steps the piece has. */
const steps = (host: TestHost) => host.arrangement.undoSteps.length

/** Two sounds on the field, the first one painted first: the bed, and the one the Energy dial brings in. */
async function paint(host: TestHost) {
  const [bed, top] = host.state().sounds
  await call(host, 'add_strokes', {
    strokes: [
      { soundId: bed.id, startSec: 0 },
      { soundId: top.id, startSec: 4 },
    ],
  })
  return { bed, top }
}

const soundOf = (perform: Row, soundId: number): Row => perform.sounds.find((sound: Row) => sound.soundId === soundId)
const keysOf = (perform: Row): Row => perform.sounds.find((sound: Row) => sound.keys === true)
const dialOf = (perform: Row, dial: string): Row => perform.dials.find((entry: Row) => entry.dial === dial)
const stateIn = (scene: Row, soundId: number): string =>
  scene.sounds.find((sound: Row) => sound.soundId === soundId).state

/** A piece with two sounds and two scenes: Verse with the top sound out, Chorus with everything in. */
async function twoScenes(host: TestHost) {
  const sounds = await paint(host)
  await call(host, 'set_sound_in', { soundId: sounds.top.id, in: false })
  await call(host, 'capture_scene', { name: 'Verse' })
  await call(host, 'set_sound_in', { soundId: sounds.top.id, in: true })
  await call(host, 'capture_scene', { name: 'Chorus' })
  return sounds
}

describe('get_perform', () => {
  it('reads an empty piece: nothing to perform with yet, and how to make a scene', async () => {
    const host = createTestHost()
    const perform = await call(host, 'get_perform')
    expect(perform).toMatchObject({
      shown: false,
      standing: 'As composed',
      scene: null,
      waiting: null,
      performing: false,
      live: false,
      transport: 'stopped',
      goOn: 'bar',
      cuesOn: 'beat',
      morphBars: 2,
      followRules: false,
      scenes: [],
      cues: [],
    })
    // With nothing painted, the keys are the one sound there is.
    expect(perform.sounds).toEqual([{ keys: true, name: 'Keys', stand: 'in', level: 100 }])
    expect(perform.dials).toEqual([
      { dial: 'energy', name: 'Energy', value: 100, rest: 100 },
      { dial: 'space', name: 'Space', value: 50, rest: 50 },
      { dial: 'tone', name: 'Tone', value: 50, rest: 50 },
    ])
    expect(perform.note).toContain('no scenes yet')
    expect(perform.note).toContain('capture_scene')
    expect(perform.note).toContain('as it was composed')
    expect(perform.note).toContain('The sound is off')
    expect(perform.note).toContain('stripView "perform"')
    // Reading it changed nothing.
    expect(agentTool('get_perform')?.readOnly).toBe(true)
    expect(host.arrangement.snapshot.canUndo).toBe(false)
    expect(host.perform.snapshot.performing).toBe(false)
  })

  it('lists the painted sounds in the order they were first used, then the keys', async () => {
    const host = createTestHost()
    const { bed, top } = await paint(host)
    const perform = await call(host, 'get_perform')
    expect(perform.sounds).toEqual([
      { soundId: bed.id, name: bed.name, stand: 'in', level: 100 },
      { soundId: top.id, name: top.name, stand: 'in', level: 100 },
      { keys: true, name: 'Keys', stand: 'in', level: 100 },
    ])
  })

  it('says whether the person sees it: the deck in the bottom bar, or the perform bar of focus mode', async () => {
    const host = createTestHost()
    await call(host, 'set_layout', { barOpen: false })
    const view = await call(host, 'set_layout', { stripView: 'perform' })
    // As the Perform cell does: the deck, at its own height, in a bar that is open.
    expect(view).toMatchObject({ stripView: 'perform', barOpen: true, deviceRows: 20 })
    expect(host.page.stripView).toBe('perform')
    const shown = await call(host, 'get_perform')
    expect(shown.shown).toBe(true)
    expect(shown.note).not.toContain('does not see')
    // Back to the mix, as Mix at the start of the deck's head does.
    expect((await call(host, 'set_layout', { stripView: 'mix' })).stripView).toBe('mix')
    expect((await call(host, 'get_perform')).shown).toBe(false)

    // In focus mode the bar under the field is the hand until the perform bar is asked for.
    await call(host, 'set_layout', { stripView: 'perform', focus: true })
    const hand = await call(host, 'get_perform')
    expect(hand.shown).toBe(false)
    expect(hand.note).toContain('focusBar "perform"')
    expect((await call(host, 'set_layout', { focusBar: 'perform' })).focusBar).toBe('perform')
    expect((await call(host, 'get_perform')).shown).toBe(true)
    expect((await call(host, 'get_state')).hints.join(' ')).toContain('perform bar under the field')
    expect((await call(host, 'set_layout', { focusBar: 'hand' })).focusBar).toBe('hand')
    expect(await refusal(host, 'set_layout', { focusBar: 'mixer' })).toContain('focusBar')
  })

  it('is in get_state in a line, with a hint while the piece is performed', async () => {
    const host = createTestHost()
    const fresh = await call(host, 'get_state')
    expect(fresh.perform).toEqual({ scenes: 0, cues: 0, scene: null, performing: false })
    expect(fresh.hints.join(' ')).not.toContain('get_perform')
    await call(host, 'capture_scene')
    await call(host, 'add_cue', { soundId: host.state().sounds[0].id })
    const state = await call(host, 'get_state')
    expect(state.perform).toEqual({ scenes: 1, cues: 1, scene: 'Scene 1', performing: true })
    expect(state.hints.join(' ')).toContain('reset_performance')
  })
})

describe('set_sound_in', () => {
  it('takes a painted sound out and brings it in, without a word to the piece', async () => {
    const host = createTestHost()
    const { bed, top } = await paint(host)
    const before = steps(host)
    const piece = host.arrangement.snapshot

    const out = await call(host, 'set_sound_in', { soundId: top.id, in: false })
    expect(soundOf(out, top.id)).toEqual({ soundId: top.id, name: top.name, stand: 'out', level: 0 })
    expect(soundOf(out, bed.id).stand).toBe('in')
    expect(out).toMatchObject({ performing: true, standing: 'By hand', scene: null })
    expect(host.perform.rideOf(soundTrack(top.id))).toBe(0)

    // Its fader is where it was, and nothing was written: the piece is the one it was, with no undo step.
    expect(host.arrangement.snapshot).toBe(piece)
    expect(steps(host)).toBe(before)

    const back = await call(host, 'set_sound_in', { soundId: top.id, in: true, now: true })
    expect(soundOf(back, top.id)).toMatchObject({ stand: 'in', level: 100 })
    expect(back.performing).toBe(false)
  })

  it('puts a sound somewhere between, and the keys are a sound too', async () => {
    const host = createTestHost()
    const { bed } = await paint(host)
    const pushed = await call(host, 'set_sound_in', { soundId: bed.id, level: 150 })
    expect(soundOf(pushed, bed.id)).toMatchObject({ stand: 'in', level: 150 })
    expect(soundOf(await call(host, 'set_sound_in', { soundId: bed.id, level: 0 }), bed.id).stand).toBe('out')

    const keys = await call(host, 'set_sound_in', { keys: true, in: false })
    expect(keysOf(keys)).toEqual({ keys: true, name: 'Keys', stand: 'out', level: 0 })
  })

  it('refuses a sound the piece does not have, and a call that does not say where it goes', async () => {
    const host = createTestHost()
    const { bed } = await paint(host)
    const unpainted = host.state().sounds[5]
    const said = await refusal(host, 'set_sound_in', { soundId: unpainted.id, in: false })
    expect(said).toContain('has no stroke on the field')
    // It says what there is.
    expect(said).toContain(`${bed.id} (${bed.name})`)
    expect(said).toContain('keys true')
    expect(await refusal(host, 'set_sound_in', { in: false })).toContain('Name one sound')
    expect(await refusal(host, 'set_sound_in', { soundId: bed.id, keys: true, in: false })).toContain('Name one sound')
    expect(await refusal(host, 'set_sound_in', { soundId: bed.id })).toContain('Say where the sound should go')
    expect(await refusal(host, 'set_sound_in', { soundId: bed.id, in: false, level: 80 })).toContain('say two things')
    expect(await refusal(host, 'set_sound_in', { soundId: bed.id, level: 250 })).toContain('level')
    expect(host.perform.snapshot.performing).toBe(false)
  })
})

describe('capture_scene', () => {
  it('keeps what is sounding as a scene, in one undo step, and the music is in it', async () => {
    const host = createTestHost()
    const { bed, top } = await paint(host)
    await call(host, 'set_sound_in', { soundId: top.id, in: false })
    const before = steps(host)

    const perform = await call(host, 'capture_scene', { name: 'Verse' })
    expect(steps(host)).toBe(before + 1)
    expect(perform.captured).toEqual({
      number: 1,
      id: 'verse',
      name: 'Verse',
      morphBars: 'as the set',
      comesIn: 'over 2 bars',
      sounds: [
        { soundId: bed.id, name: bed.name, state: 'in' },
        { soundId: top.id, name: top.name, state: 'out' },
        // The keys were not touched, so the scene leaves them as they are.
        { keys: true, name: 'Keys', state: 'leaves' },
      ],
      dials: { energy: 100, space: 50, tone: 50 },
      follow: null,
      then: 'stays until another scene is gone to',
    })
    expect(perform.scenes).toEqual([perform.captured])
    expect(perform.scene).toEqual({ number: 1, id: 'verse', name: 'Verse' })
    expect(perform.standing).toBe('Verse')
    expect(perform.note ?? '').not.toContain('no scenes yet')

    // The scene's rides, as the piece keeps them.
    const [scene] = host.arrangement.snapshot.perform.scenes
    expect(scene.rides).toEqual({ [soundTrack(bed.id)]: 1, [soundTrack(top.id)]: 0 })
    expect(scene.dials).toEqual({ energy: 1, space: 0.5, tone: 0.5 })

    // One step takes the scene back, and the strokes stay.
    await call(host, 'undo')
    expect(host.arrangement.snapshot.perform.scenes).toEqual([])
    expect(host.arrangement.strokes).toHaveLength(2)
  })

  it('names a scene by its place when no name is given, and holds a level and a dial as they stand', async () => {
    const host = createTestHost()
    const { bed } = await paint(host)
    await call(host, 'set_sound_in', { soundId: bed.id, level: 150 })
    await call(host, 'set_sound_in', { keys: true, in: false })
    await call(host, 'set_dial', { dial: 'tone', value: 20 })
    const first = await call(host, 'capture_scene')
    expect(first.captured).toMatchObject({ number: 1, id: 'scene-1', name: 'Scene 1', dials: { energy: 100, space: 50, tone: 20 } })
    expect(first.captured.sounds[0]).toEqual({ soundId: bed.id, name: bed.name, state: 'in', level: 150 })
    expect(first.captured.sounds[2]).toEqual({ keys: true, name: 'Keys', state: 'out' })
    const second = await call(host, 'capture_scene')
    expect(second.captured).toMatchObject({ number: 2, name: 'Scene 2' })
    expect(second.scene.name).toBe('Scene 2')
  })

  it('gives a scene left unnamed a name that goes to it, whatever capitals the others are typed in', async () => {
    const host = createTestHost()
    await paint(host)
    await call(host, 'capture_scene', { name: 'scene 2' })
    const { captured } = await call(host, 'capture_scene')
    expect(captured).toMatchObject({ number: 2, name: 'Scene 3' })
    expect((await call(host, 'go_to_scene', { scene: captured.name })).scene.number).toBe(2)
  })

  it('refuses a name another scene has, since a scene is gone to by its name', async () => {
    const host = createTestHost()
    await call(host, 'capture_scene', { name: 'Night' })
    expect(await refusal(host, 'capture_scene', { name: ' night ' })).toContain('already a scene called "Night"')
    expect(await refusal(host, 'capture_scene', { name: '   ' })).toContain('needs a name')
    expect(host.arrangement.snapshot.perform.scenes).toHaveLength(1)
  })
})

describe('go_to_scene', () => {
  it('goes to a scene by its name, its number or its id, and is no undo step', async () => {
    const host = createTestHost()
    const { top } = await twoScenes(host)
    const before = steps(host)

    const byName = await call(host, 'go_to_scene', { scene: 'verse' })
    expect(byName.scene).toEqual({ number: 1, id: 'verse', name: 'Verse' })
    expect(soundOf(byName, top.id).stand).toBe('out')

    const byNumber = await call(host, 'go_to_scene', { scene: 2 })
    expect(byNumber.scene.name).toBe('Chorus')
    expect(soundOf(byNumber, top.id).stand).toBe('in')

    expect((await call(host, 'go_to_scene', { scene: '1' })).scene.name).toBe('Verse')
    expect((await call(host, 'go_to_scene', { scene: 'chorus', now: true, morphBars: 0 })).scene.id).toBe('chorus')

    // A scene renamed keeps its id, and is found by either.
    await call(host, 'edit_scene', { scene: 'Verse', name: 'Night' })
    expect((await call(host, 'go_to_scene', { scene: 'verse' })).scene).toEqual({ number: 1, id: 'verse', name: 'Night' })
    expect((await call(host, 'go_to_scene', { scene: 'Night' })).scene.id).toBe('verse')

    // Only the rename was a step.
    expect(steps(host)).toBe(before + 1)
  })

  it('starts a piece that stands still, as a press on a pad does', async () => {
    const host = createTestHost()
    await twoScenes(host)
    // Capturing a scene starts nothing: it keeps what is there.
    expect(host.page.transport).toBe('stopped')
    expect((await call(host, 'go_to_scene', { scene: 'Verse' })).transport).toBe('playing')
    host.setTransport('paused')
    expect((await call(host, 'go_to_scene', { scene: 'Chorus' })).transport).toBe('playing')
    // A scene that is not there starts nothing.
    host.setTransport('stopped')
    await refusal(host, 'go_to_scene', { scene: 'Bridge' })
    expect(host.page.transport).toBe('stopped')
  })

  it('says which scenes there are when the one named is not there', async () => {
    const host = createTestHost()
    expect(await refusal(host, 'go_to_scene', { scene: 'Verse' })).toContain('no scenes yet')
    expect(await refusal(host, 'go_to_scene', { scene: 'Verse' })).toContain('capture_scene')
    await twoScenes(host)
    const said = await refusal(host, 'go_to_scene', { scene: 'Bridge' })
    expect(said).toContain('There is no scene "Bridge"')
    expect(said).toContain('1 Verse (id verse), 2 Chorus (id chorus)')
    expect(await refusal(host, 'go_to_scene', { scene: 3 })).toContain('There is no scene "3"')
    expect(await refusal(host, 'go_to_scene', { scene: 0 })).toContain('There is no scene "0"')
    expect(await refusal(host, 'go_to_scene')).toContain('Name the scene')
  })

  it('calls off a scene only when one waits', async () => {
    const host = createTestHost()
    await twoScenes(host)
    // With the sound off a move stands at once, so nothing waits.
    await call(host, 'go_to_scene', { scene: 'Verse' })
    expect(await refusal(host, 'go_to_scene', { cancel: true })).toContain('No scene is waiting')
    expect(await refusal(host, 'go_to_scene', { cancel: true, scene: 'Verse' })).toContain('goes alone')
  })
})

describe('set_dial', () => {
  it('turns a dial, and puts it back where it rests', async () => {
    const host = createTestHost()
    const { bed, top } = await paint(host)
    const before = steps(host)

    const half = await call(host, 'set_dial', { dial: 'space', value: 80 })
    expect(dialOf(half, 'space')).toEqual({ dial: 'space', name: 'Space', value: 80, rest: 50 })
    expect(half.performing).toBe(true)
    expect(host.perform.snapshot.dials.space).toBeCloseTo(0.8)

    // Energy all the way down leaves the first sound and holds the later one down.
    const low = await call(host, 'set_dial', { dial: 'energy', value: 0 })
    expect(dialOf(low, 'energy').value).toBe(0)
    expect(soundOf(low, bed.id)).toMatchObject({ stand: 'in', level: 100 })
    expect(soundOf(low, top.id)).toEqual({ soundId: top.id, name: top.name, stand: 'held down by Energy', level: 100, heard: 0 })

    const up = await call(host, 'set_dial', { dial: 'energy', rest: true })
    expect(dialOf(up, 'energy').value).toBe(100)
    expect(soundOf(up, top.id)).toEqual({ soundId: top.id, name: top.name, stand: 'in', level: 100 })
    const rested = await call(host, 'set_dial', { dial: 'space', rest: true })
    expect(dialOf(rested, 'space').value).toBe(50)
    expect(rested.performing).toBe(false)

    // A dial is where a hand left it: nothing of it is the piece's.
    expect(steps(host)).toBe(before)
  })

  it('wants a value or rest, and a dial there is', async () => {
    const host = createTestHost()
    expect(await refusal(host, 'set_dial', { dial: 'tone' })).toContain('one of the two')
    expect(await refusal(host, 'set_dial', { dial: 'tone', value: 10, rest: true })).toContain('one of the two')
    expect(await refusal(host, 'set_dial', { dial: 'volume', value: 10 })).toContain('dial')
    expect(await refusal(host, 'set_dial', { dial: 'tone', value: 140 })).toContain('value')
    expect(host.perform.snapshot.performing).toBe(false)
  })
})

describe('edit_scene', () => {
  it('renames a scene, and its id stays', async () => {
    const host = createTestHost()
    await twoScenes(host)
    const before = steps(host)
    const perform = await call(host, 'edit_scene', { scene: 'Verse', name: ' Night ' })
    expect(perform.edited).toMatchObject({ number: 1, id: 'verse', name: 'Night' })
    expect(steps(host)).toBe(before + 1)
    expect(await refusal(host, 'edit_scene', { scene: 'Night', name: 'chorus' })).toContain('already a scene called "Chorus"')
    // Its own name again is no change.
    expect(await refusal(host, 'edit_scene', { scene: 'Night', name: 'Night' })).toContain('already like that')
    expect(steps(host)).toBe(before + 1)
  })

  it('gives a scene a morph of its own, and the set\'s again', async () => {
    const host = createTestHost()
    await twoScenes(host)
    const own = await call(host, 'edit_scene', { scene: 1, morphBars: 4 })
    expect(own.edited).toMatchObject({ morphBars: 4, comesIn: 'over 4 bars' })
    expect(host.arrangement.snapshot.perform.scenes[0].morphBars).toBe(4)
    expect((await call(host, 'edit_scene', { scene: 1, morphBars: 0 })).edited).toMatchObject({ morphBars: 0, comesIn: 'at once' })
    const sets = await call(host, 'edit_scene', { scene: 1, morphBars: 'set' })
    expect(sets.edited).toMatchObject({ morphBars: 'as the set', comesIn: 'over 2 bars' })
    expect(host.arrangement.snapshot.perform.scenes[0].morphBars).toBeUndefined()
    expect(await refusal(host, 'edit_scene', { scene: 1, morphBars: 'soon' })).toContain('or "set"')
    expect(await refusal(host, 'edit_scene', { scene: 1, morphBars: 80 })).toContain('morphBars')
  })

  it('says which sounds a scene brings in, takes out and leaves', async () => {
    const host = createTestHost()
    const { bed, top } = await twoScenes(host)
    const perform = await call(host, 'edit_scene', {
      scene: 'Chorus',
      sounds: [
        { soundId: bed.id, state: 'out' },
        { soundId: top.id, state: 'leaves' },
        { keys: true, state: 'in' },
      ],
    })
    expect(stateIn(perform.edited, bed.id)).toBe('out')
    expect(stateIn(perform.edited, top.id)).toBe('leaves')
    expect(perform.edited.sounds[2]).toEqual({ keys: true, name: 'Keys', state: 'in' })
    const kept = host.arrangement.snapshot.perform.scenes[1].rides
    expect(kept[soundTrack(bed.id)]).toBe(0)
    expect(soundTrack(top.id) in kept).toBe(false)
    // The other scene is as it was.
    expect(stateIn(perform.scenes[0], top.id)).toBe('out')

    // A sound that is in already keeps how far it is in.
    await call(host, 'set_sound_in', { soundId: bed.id, level: 150 })
    await call(host, 'edit_scene', { scene: 'Verse', updateFromNow: true })
    expect(await refusal(host, 'edit_scene', { scene: 'Verse', sounds: [{ soundId: bed.id, state: 'in' }] })).toContain(
      'already like that',
    )
    const unpainted = host.state().sounds[5]
    expect(
      await refusal(host, 'edit_scene', { scene: 'Verse', sounds: [{ soundId: unpainted.id, state: 'in' }] }),
    ).toContain('has no stroke on the field')
  })

  it('sets the dials a scene puts somewhere, and the ones it leaves', async () => {
    const host = createTestHost()
    await twoScenes(host)
    const perform = await call(host, 'edit_scene', { scene: 'Verse', dials: { energy: 30, tone: null } })
    expect(perform.edited.dials).toEqual({ energy: 30, space: 50, tone: null })
    expect(host.arrangement.snapshot.perform.scenes[0].dials).toEqual({ energy: 0.3, space: 0.5 })
    // Gone to, the scene turns the dial it sets and leaves the one it does not.
    await call(host, 'set_dial', { dial: 'tone', value: 90 })
    const there = await call(host, 'go_to_scene', { scene: 'Verse' })
    expect(dialOf(there, 'energy').value).toBe(30)
    expect(dialOf(there, 'tone').value).toBe(90)
    expect(await refusal(host, 'edit_scene', { scene: 'Verse', dials: { energy: 130 } })).toContain('energy')
    expect(await refusal(host, 'edit_scene', { scene: 'Verse', dials: { warmth: 10 } })).toContain('warmth')
  })

  it('gives a scene a follow rule, changes it, and takes it away', async () => {
    const host = createTestHost()
    await twoScenes(host)
    // A first rule starts where the deck's does: on to the next scene after eight bars.
    const first = await call(host, 'edit_scene', { scene: 'Verse', follow: {} })
    expect(first.edited.follow).toEqual({ afterBars: 8, goTo: 'next', chance: 100, orElse: 'stay' })
    expect(first.edited.then).toBe('next, after 8 bars')
    // Rules are there and nothing is drawn until the set follows them.
    expect(first.note).toContain('followRules true')

    const rule = await call(host, 'edit_scene', {
      scene: 'Verse',
      follow: { afterBars: 4, goTo: 'Chorus', chance: 70, orElse: 'other' },
    })
    expect(rule.edited.follow).toEqual({ afterBars: 4, goTo: 'Chorus', chance: 70, orElse: 'other' })
    expect(rule.edited.then).toBe('Chorus 70%, any other 30%, after 4 bars')
    expect(host.arrangement.snapshot.perform.scenes[0].follow).toEqual({
      a: { scene: 'chorus' },
      b: 'other',
      chance: 0.7,
      after: { unit: 'bars', value: 4 },
    })
    // What is left out stays.
    const later = await call(host, 'edit_scene', { scene: 'Verse', follow: { afterBars: 16 } })
    expect(later.edited.follow).toEqual({ afterBars: 16, goTo: 'Chorus', chance: 70, orElse: 'other' })

    expect(await refusal(host, 'edit_scene', { scene: 'Verse', follow: { goTo: 'Verse' } })).toContain('does not go to itself')
    const lost = await refusal(host, 'edit_scene', { scene: 'Verse', follow: { goTo: 'elsewhere' } })
    expect(lost).toContain('nowhere a scene can go')
    expect(lost).toContain('Verse, Chorus')
    expect(await refusal(host, 'edit_scene', { scene: 'Verse', follow: { afterBars: 0 } })).toContain('afterBars')

    const never = await call(host, 'edit_scene', { scene: 'Verse', follow: null })
    expect(never.edited.follow).toBeNull()
    expect(never.edited.then).toBe('stays until another scene is gone to')
    expect(host.arrangement.snapshot.perform.scenes[0].follow).toBeUndefined()
  })

  it('updates a scene from now, and keeps its name, its morph and its rule', async () => {
    const host = createTestHost()
    const { bed, top } = await twoScenes(host)
    await call(host, 'edit_scene', { scene: 'Verse', morphBars: 8, follow: { afterBars: 4 } })
    await call(host, 'set_sound_in', { soundId: bed.id, in: false })
    await call(host, 'set_sound_in', { soundId: top.id, in: true })
    await call(host, 'set_dial', { dial: 'space', value: 90 })
    const before = steps(host)
    const perform = await call(host, 'edit_scene', { scene: 'Verse', updateFromNow: true })
    expect(steps(host)).toBe(before + 1)
    expect(perform.edited).toMatchObject({
      id: 'verse',
      name: 'Verse',
      morphBars: 8,
      follow: { afterBars: 4, goTo: 'next', chance: 100, orElse: 'stay' },
      dials: { energy: 100, space: 90, tone: 50 },
    })
    expect(stateIn(perform.edited, bed.id)).toBe('out')
    expect(stateIn(perform.edited, top.id)).toBe('in')
  })

  it('duplicates a scene after itself, under a name no scene has', async () => {
    const host = createTestHost()
    await twoScenes(host)
    const before = steps(host)
    const perform = await call(host, 'edit_scene', { scene: 'Verse', duplicate: true })
    expect(steps(host)).toBe(before + 1)
    expect(perform.copy).toMatchObject({ number: 2, id: 'verse-2', name: 'Verse 2' })
    expect(perform.scenes.map((scene: Row) => scene.name)).toEqual(['Verse', 'Verse 2', 'Chorus'])
    expect(perform.copy.sounds).toEqual(perform.scenes[0].sounds)
    const again = await call(host, 'edit_scene', { scene: 'Verse', duplicate: true })
    expect(again.copy.name).toBe('Verse 3')
    expect(again.scenes.map((scene: Row) => scene.name)).toEqual(['Verse', 'Verse 3', 'Verse 2', 'Chorus'])
    expect(await refusal(host, 'edit_scene', { scene: 'Verse', duplicate: true, name: 'Bridge' })).toContain('duplicate goes alone')
  })

  // The names Capture gives end in a number, and a copy counts on from it: two scenes of one name
  // could not both be gone to by it.
  it('names the copy of a scene whose name ends in a number with the next number that is free', async () => {
    const host = createTestHost()
    await paint(host)
    await call(host, 'capture_scene')
    await call(host, 'capture_scene')
    const perform = await call(host, 'edit_scene', { scene: 'Scene 2', duplicate: true })
    expect(perform.copy).toMatchObject({ number: 3, name: 'Scene 3' })
    expect(perform.scenes.map((scene: Row) => scene.name)).toEqual(['Scene 1', 'Scene 2', 'Scene 3'])
    const again = await call(host, 'edit_scene', { scene: 'scene 1', duplicate: true })
    expect(again.copy).toMatchObject({ number: 2, name: 'Scene 4' })
    const names = again.scenes.map((scene: Row) => scene.name.toLowerCase())
    expect(new Set(names).size).toBe(names.length)
  })

  it('moves a scene to another place in the row', async () => {
    const host = createTestHost()
    await twoScenes(host)
    await call(host, 'capture_scene', { name: 'Bridge' })
    const before = steps(host)
    const perform = await call(host, 'edit_scene', { scene: 'Verse', moveTo: 3 })
    expect(perform.scenes.map((scene: Row) => scene.name)).toEqual(['Chorus', 'Bridge', 'Verse'])
    expect(perform.edited).toMatchObject({ number: 3, name: 'Verse' })
    expect(steps(host)).toBe(before + 1)
    expect(await refusal(host, 'edit_scene', { scene: 'Verse', moveTo: 3 })).toContain('already like that')
    expect(await refusal(host, 'edit_scene', { scene: 'Verse', moveTo: 4 })).toContain('from 1 to 3')
  })

  it('makes several changes in one undo step, and refuses a call that says nothing', async () => {
    const host = createTestHost()
    await twoScenes(host)
    const before = steps(host)
    const perform = await call(host, 'edit_scene', {
      scene: 'Chorus',
      name: 'Lift',
      morphBars: 1,
      dials: { energy: 100, space: 70 },
      moveTo: 1,
    })
    expect(perform.edited).toMatchObject({ number: 1, id: 'chorus', name: 'Lift', morphBars: 1 })
    expect(steps(host)).toBe(before + 1)
    await call(host, 'undo')
    expect(host.arrangement.snapshot.perform.scenes.map((scene) => scene.name)).toEqual(['Verse', 'Chorus'])

    expect(await refusal(host, 'edit_scene', { scene: 'Chorus' })).toContain('Say what to change')
    expect(await refusal(host, 'edit_scene', { scene: 'Bridge', name: 'x' })).toContain('There is no scene "Bridge"')
    expect(steps(host)).toBe(before)
  })
})

describe('remove_scene', () => {
  it('takes a scene out of the set in one undo step, and a rule that went to it stays', async () => {
    const host = createTestHost()
    await twoScenes(host)
    await call(host, 'edit_scene', { scene: 'Verse', follow: { goTo: 'Chorus' } })
    const before = steps(host)
    const perform = await call(host, 'remove_scene', { scene: 'Chorus' })
    expect(perform.removed).toEqual({ id: 'chorus', name: 'Chorus' })
    expect(perform.scenes.map((scene: Row) => scene.name)).toEqual(['Verse'])
    expect(perform.scenes[0].follow.goTo).toBe('stay')
    // The music was in Chorus: it is in no scene now.
    expect(perform.scene).toBeNull()
    expect(steps(host)).toBe(before + 1)

    await call(host, 'undo')
    const back = await call(host, 'get_perform')
    expect(back.scenes.map((scene: Row) => scene.name)).toEqual(['Verse', 'Chorus'])
    expect(back.scenes[0].follow.goTo).toBe('Chorus')
    expect(await refusal(host, 'remove_scene', { scene: 'Bridge' })).toContain('There is no scene "Bridge"')
  })
})

describe('set_perform_options', () => {
  it('sets what a move waits for, the morph, the follow rules and what a cue waits for', async () => {
    const host = createTestHost()
    const before = steps(host)
    expect((await call(host, 'set_perform_options', { goOn: '4bars' })).goOn).toBe('4bars')
    expect(host.arrangement.snapshot.perform.quantize).toBe(4)
    expect((await call(host, 'set_perform_options', { goOn: 'now' })).goOn).toBe('now')
    expect(host.arrangement.snapshot.perform.quantize).toBe('none')
    expect((await call(host, 'set_perform_options', { morphBars: 8 })).morphBars).toBe(8)
    const follows = await call(host, 'set_perform_options', { followRules: true })
    expect(follows.followRules).toBe(true)
    expect(host.arrangement.snapshot.perform.follow).toBe(true)
    expect((await call(host, 'set_perform_options', { cuesOn: 'bar' })).cuesOn).toBe('bar')
    expect(host.arrangement.snapshot.perform.cueQuantize).toBe('bar')
    expect(steps(host)).toBe(before + 5)

    // Undo takes them back one at a time.
    await call(host, 'undo')
    expect((await call(host, 'get_perform')).cuesOn).toBe('beat')
  })

  it('makes several choices in one undo step, and refuses a call that changes nothing', async () => {
    const host = createTestHost()
    const perform = await call(host, 'set_perform_options', { goOn: 'beat', morphBars: 0, followRules: true, cuesOn: 'now' })
    expect(perform).toMatchObject({ goOn: 'beat', morphBars: 0, followRules: true, cuesOn: 'now' })
    expect(steps(host)).toBe(1)
    expect(await refusal(host, 'set_perform_options', { goOn: 'beat' })).toContain('already played that way')
    expect(await refusal(host, 'set_perform_options')).toContain('Say what to set')
    expect(await refusal(host, 'set_perform_options', { goOn: 'phrase' })).toContain('goOn')
    expect(await refusal(host, 'set_perform_options', { cuesOn: '4bars' })).toContain('cuesOn')
    expect(steps(host)).toBe(1)
    // A set that is as every piece starts is not kept at all, and that is a step back too.
    await call(host, 'undo')
    expect(await call(host, 'get_perform')).toMatchObject({ goOn: 'bar', morphBars: 2, followRules: false, cuesOn: 'beat' })
  })
})

describe('cues', () => {
  it('names a cue after a long sound name without cutting a character in two', async () => {
    // Thirty-nine letters, then a character of two units: the fortieth unit is its first half.
    const long = `${'a'.repeat(39)}\u{1F327} at the window.wav`
    const host = createTestHost({ library: [{ id: 5, name: long, url: '/samples/long.wav' }] })
    const perform = await call(host, 'add_cue', { soundId: 5 })
    expect(perform.added.name).toBe('a'.repeat(39))
    expect(host.arrangement.snapshot.perform.cues[0].name).toBe('a'.repeat(39))
  })

  it('makes a sound a cue and takes it away, each one undo step', async () => {
    const host = createTestHost()
    const hit = host.state().sounds.find((sound) => sound.kind === 'oneshot')!
    const perform = await call(host, 'add_cue', { soundId: hit.id })
    expect(perform.added).toEqual({ number: 1, id: expect.any(String), name: hit.name, soundId: hit.id, plays: 'on the next beat' })
    expect(perform.cues).toEqual([perform.added])
    expect(host.arrangement.snapshot.perform.cues).toEqual([{ id: perform.added.id, name: hit.name, sample: String(hit.id) }])
    expect(steps(host)).toBe(1)

    const named = await call(host, 'add_cue', { soundId: hit.id, name: 'Bell' })
    expect(named.added).toMatchObject({ number: 2, id: 'bell', name: 'Bell', soundId: hit.id })
    expect(steps(host)).toBe(2)
    expect(await refusal(host, 'add_cue', { soundId: hit.id, name: 'bell' })).toContain('already a cue called "Bell"')
    expect(await refusal(host, 'add_cue', { soundId: 12 })).toContain('There is no sound 12')

    const gone = await call(host, 'remove_cue', { cue: 1 })
    expect(gone.removed).toEqual({ id: perform.added.id, name: hit.name })
    expect(gone.cues.map((cue: Row) => cue.name)).toEqual(['Bell'])
    expect(gone.cues[0].number).toBe(1)
    expect(steps(host)).toBe(3)
    await call(host, 'undo')
    expect((await call(host, 'get_perform')).cues).toHaveLength(2)
    // Adding a cue lays nothing on the field and performs nothing.
    expect(host.arrangement.strokes).toEqual([])
    expect(host.perform.snapshot.performing).toBe(false)
  })

  it('says which cues there are when the one named is not there', async () => {
    const host = createTestHost()
    expect(await refusal(host, 'remove_cue', { cue: 'Bell' })).toContain('no cues yet')
    const hit = host.state().sounds.find((sound) => sound.kind === 'oneshot')!
    await call(host, 'add_cue', { soundId: hit.id, name: 'Bell' })
    const said = await refusal(host, 'play_cue', { cue: 'Gong' })
    expect(said).toContain('There is no cue "Gong"')
    expect(said).toContain('1 Bell (id bell)')
  })

  it('says the sound is off when a cue is played with no engine, by name, number or id, or as any sound', async () => {
    const host = createTestHost()
    const hit = host.state().sounds.find((sound) => sound.kind === 'oneshot')!
    await call(host, 'add_cue', { soundId: hit.id, name: 'Bell' })
    const before = steps(host)
    for (const cue of ['Bell', 1, 'bell']) {
      const said = await refusal(host, 'play_cue', { cue })
      expect(said).toContain('The sound is off')
      expect(said).toContain('"Bell" was not played')
      expect(said).toContain('start_audio')
    }
    const fired = await refusal(host, 'play_cue', { soundId: hit.id })
    expect(fired).toContain('The sound is off')
    expect(fired).toContain(hit.name)
    expect(await refusal(host, 'play_cue')).toContain('one of the two')
    expect(await refusal(host, 'play_cue', { cue: 'Bell', soundId: hit.id })).toContain('one of the two')
    expect(await refusal(host, 'play_cue', { soundId: 12 })).toContain('There is no sound 12')
    expect(steps(host)).toBe(before)
  })
})

describe('a cue asked for while another piece takes the field', () => {
  it('says the piece left, not that the sound could not be read', async () => {
    const host = createTestHost()
    const hit = host.state().sounds.find((sound) => sound.kind === 'oneshot')!
    await call(host, 'add_cue', { soundId: hit.id, name: 'Bell' })
    // As the page does it: the cue's sound is read first, and a piece that took the field in that wait is played nothing.
    const opened = () => {
      host.arrangement.replace()
      return Promise.resolve(null)
    }
    host.playCue = opened
    expect(await refusal(host, 'play_cue', { cue: 'Bell' })).toBe(
      'Another piece took the field while this was read, so nothing was played.',
    )
    host.fireSound = opened
    expect(await refusal(host, 'play_cue', { soundId: hit.id })).toBe(
      'Another piece took the field while this was read, so nothing was played.',
    )
  })
})

describe('reset_performance', () => {
  it('gives the piece back as it was composed, and the set stays', async () => {
    const host = createTestHost()
    const { top } = await twoScenes(host)
    await call(host, 'go_to_scene', { scene: 'Verse' })
    await call(host, 'set_sound_in', { keys: true, in: false })
    await call(host, 'set_dial', { dial: 'tone', value: 10 })
    const before = steps(host)
    const kept = host.arrangement.snapshot.perform

    const perform = await call(host, 'reset_performance')
    expect(perform).toMatchObject({ performing: false, scene: null, waiting: null, standing: 'As composed' })
    expect(soundOf(perform, top.id)).toMatchObject({ stand: 'in', level: 100 })
    expect(keysOf(perform)).toMatchObject({ stand: 'in', level: 100 })
    expect(perform.dials.map((dial: Row) => dial.value)).toEqual([100, 50, 50])
    expect(perform.note).toContain('as it was composed')
    // The scenes are there to go to again, and nothing in the piece changed.
    expect(perform.scenes.map((scene: Row) => scene.name)).toEqual(['Verse', 'Chorus'])
    expect(host.arrangement.snapshot.perform).toBe(kept)
    expect(steps(host)).toBe(before)
    // With nothing performed it is asked for again without harm.
    expect((await call(host, 'reset_performance')).performing).toBe(false)
  })
})

describe('what is the piece\'s and what is the performance\'s', () => {
  it('is no undo step for anything that is performed', async () => {
    const host = createTestHost()
    await call(host, 'set_sound_in', { keys: true, in: false })
    await call(host, 'set_sound_in', { keys: true, level: 120, now: true })
    await call(host, 'set_dial', { dial: 'energy', value: 30 })
    await call(host, 'set_dial', { dial: 'space', value: 10 })
    await call(host, 'set_dial', { dial: 'tone', rest: true })
    await call(host, 'get_perform')
    await call(host, 'reset_performance')
    expect(steps(host)).toBe(0)
    expect(host.arrangement.snapshot.canUndo).toBe(false)
    expect(host.arrangement.snapshot.perform.scenes).toEqual([])
  })

  it('is one undo step for each edit of the set, and undo leaves what is performed alone', async () => {
    const host = createTestHost()
    const hit = host.state().sounds.find((sound) => sound.kind === 'oneshot')!
    const edits: [string, unknown][] = [
      ['capture_scene', { name: 'One' }],
      ['capture_scene', { name: 'Two' }],
      ['edit_scene', { scene: 'One', name: 'First' }],
      ['edit_scene', { scene: 'First', follow: { goTo: 'Two' } }],
      ['edit_scene', { scene: 'Two', duplicate: true }],
      ['edit_scene', { scene: 'Two 2', moveTo: 1 }],
      ['set_perform_options', { goOn: 'beat', followRules: true }],
      ['add_cue', { soundId: hit.id }],
      ['remove_cue', { cue: 1 }],
      ['remove_scene', { scene: 'Two 2' }],
    ]
    for (const [index, [name, args]] of edits.entries()) {
      await call(host, name, args)
      expect(steps(host), name).toBe(index + 1)
      // Between them, what is performed changes and adds nothing to the history.
      await call(host, 'go_to_scene', { scene: 1 })
      await call(host, 'set_dial', { dial: 'tone', value: 10 + index })
      expect(steps(host), `${name}, then performing`).toBe(index + 1)
    }
    // Undone to the start, the set is empty again and the dial is where it was left.
    for (let step = 0; step < edits.length; step += 1) await call(host, 'undo')
    expect(host.arrangement.snapshot.canUndo).toBe(false)
    const perform = await call(host, 'get_perform')
    expect(perform).toMatchObject({ scenes: [], cues: [], goOn: 'bar', followRules: false })
    expect(dialOf(perform, 'tone').value).toBe(19)
  })

  it('never writes the three dials every piece has into the piece', async () => {
    const host = createTestHost()
    const { bed } = await paint(host)
    // `call` looks after every tool; this looks at what the piece keeps as it would be saved.
    await call(host, 'set_dial', { dial: 'energy', value: 20 })
    await call(host, 'capture_scene', { name: 'Low' })
    await call(host, 'edit_scene', { scene: 'Low', dials: { energy: 40, space: 60, tone: 70 } })
    await call(host, 'edit_scene', { scene: 'Low', updateFromNow: true })
    await call(host, 'edit_scene', { scene: 'Low', duplicate: true })
    await call(host, 'set_perform_options', { morphBars: 4 })
    await call(host, 'add_cue', { soundId: bed.id })
    await call(host, 'remove_scene', { scene: 2 })
    await call(host, 'reset_performance')
    const kept = host.arrangement.snapshot.perform
    expect(kept.dials).toEqual([])
    // A scene says where it puts a dial; the dial itself is not the piece's to keep.
    expect(kept.scenes[0].dials).toEqual({ energy: 0.2, space: 0.5, tone: 0.5 })
    // And the rig still has all three to turn.
    expect(host.perform.snapshot.set.dials.map((dial) => dial.id)).toEqual(['energy', 'space', 'tone'])
  })
})

describe('finding the perform tools', () => {
  const found = (query: string) => searchTools(query, AGENT_TOOLS).map((tool) => tool.name)

  it('finds them by the words a person has for performing', () => {
    expect(found('perform')[0]).toBe('get_perform')
    expect(found('perform deck')[0]).toBe('set_layout')
    expect(found('go to a scene')[0]).toBe('go_to_scene')
    expect(found('scene').slice(0, 5)).toEqual(['go_to_scene', 'capture_scene', 'edit_scene', 'remove_scene', 'get_perform'])
    expect(found('cue').slice(0, 3)).toEqual(['play_cue', 'add_cue', 'remove_cue'])
    expect(found('dial')[0]).toBe('set_dial')
    expect(found('energy')[0]).toBe('set_dial')
    expect(found('tone')[0]).toBe('set_dial')
    expect(found('space').slice(0, 5)).toContain('set_dial')
    expect(found('bring a sound in')[0]).toBe('set_sound_in')
    expect(found('take a sound out')[0]).toBe('set_sound_in')
    expect(found('morph').slice(0, 3)).toEqual(['edit_scene', 'go_to_scene', 'set_perform_options'])
    expect(found('follow rules')[0]).toBe('set_perform_options')
    expect(found('capture')[0]).toBe('capture_scene')
    expect(found('reset the performance')[0]).toBe('reset_performance')
    expect(found('delete a scene')[0]).toBe('remove_scene')
    expect(found('duplicate a scene')[0]).toBe('edit_scene')
    expect(found('map a pad to a scene').slice(0, 3)).toContain('map_control')
    // "live set" is two words every input tool has in its name; the deck is still among what it finds.
    expect(found('live set scenes').slice(0, 5)).toContain('get_perform')
  })

  it('hands the model none of them outright: they are found', async () => {
    const { DIRECT_TOOLS } = await import('../window-tools')
    const perform = AGENT_TOOLS.filter((tool) => tool.area === 'performing')
    expect(perform.map((tool) => tool.name)).toEqual([
      'get_perform',
      'go_to_scene',
      'set_sound_in',
      'set_dial',
      'play_cue',
      'add_cue',
      'remove_cue',
      'capture_scene',
      'edit_scene',
      'remove_scene',
      'set_perform_options',
      'reset_performance',
      'get_theory_state',
      'set_theory_direction',
      'set_theory_gravity',
      'assign_theory_role',
      'apply_theory_intent',
      'mutate_theory',
      'propose_theory_ghost',
    ])
    for (const tool of perform) {
      expect(DIRECT_TOOLS, tool.name).not.toContain(tool.name)
      expect(tool.title.length, tool.name).toBeLessThanOrEqual(50)
    }
  })
})
