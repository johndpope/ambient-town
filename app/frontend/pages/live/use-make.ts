// Making in words: the browser's Make row. Each list has one for what it
// keeps (a sample to paint with, an instrument preset, an effect chain): the
// person says it in a few words, and the agent makes it with the tools it has
// for that: create_sound, save_preset, save_chain. The row sends the words as a
// message of the conversation, so the steps show in the agent pane like any
// others, and with them a brief saying what is wanted of them (chat.ts).
// What was made is read off the agent's own tool calls.

import { useCallback, useEffect, useRef, useState } from 'react'

import { onToolActivity, type ToolActivity } from '@/agent/run'

import type { BrowserMode } from './sample-browser'
import { agentOut, type AgentOut, type AgentServer, type AgentWindowModel, type SendResult } from './use-agent'

/** What the Make row makes. */
export type MakeKind = 'sample' | 'instrument' | 'effect'

/**
 * The kinds: `label` is what the row is called in its list, where the thing
 * goes by the list's own word for it, and `noun` what it is in a sentence.
 */
export const MAKE_KINDS: readonly { id: MakeKind; label: string; noun: string }[] = [
  { id: 'sample', label: 'New sound', noun: 'sample' },
  { id: 'instrument', label: 'New preset', noun: 'instrument preset' },
  { id: 'effect', label: 'New chain', noun: 'effect preset' },
]

/** The kind each of the browser's lists keeps: what its Make row makes. */
const KIND_OF_LIST: Record<BrowserMode, MakeKind> = {
  samples: 'sample',
  presets: 'instrument',
  chains: 'effect',
  // The Effects list has no Make row: the kind is only what one would make.
  effects: 'effect',
  // Nor have the visuals or pieces.
  visuals: 'sample',
  pieces: 'sample',
}

/** What the agent made for a Make, as the row says it and its list shows it. */
export interface MadeThing {
  kind: MakeKind
  name: string
  /** A sound's id, or a preset's or a chain's. */
  id: number | string
}

export type MakePhase =
  | { state: 'idle' }
  | { state: 'making'; kind: MakeKind }
  | { state: 'made'; thing: MadeThing }
  | { state: 'failed'; text: string }

export interface Make {
  /** Null where the agent can be talked to; else why it cannot, in a line. */
  unavailable: string | null
  /** The same in the few words the held row shows in its field. */
  unavailableShort: string | null
  /** What the row makes: the kind the list in view keeps. */
  kind: MakeKind
  words: string
  setWords: (words: string) => void
  phase: MakePhase
  /** The agent is at work on something that is not this row's. */
  agentBusy: boolean
  /** How far the agent is with what the row asked for, in words; null while it is not making. */
  step: string | null
  start: () => void
  stop: () => void
}

/** The words as the conversation shows them: what the person asked for, with what kind of thing it is. */
export function makeMessage(kind: MakeKind, words: string): string {
  const noun = MAKE_KINDS.find((entry) => entry.id === kind)!.noun
  return `Make ${noun === 'sample' ? 'a' : 'an'} ${noun}: ${words.trim()}`
}

const BRIEF_END =
  'Do not ask back: where the words leave something open, decide. Give it a name of two or three words (24 characters at most) and a description of one sentence. Answer in one or two sentences: what you made, and how it measures against the words.'

const TUNE =
  'Read "measured" in the answer. If "problems" is not empty, or it reads far from the words (asked dark and its brightness is high, asked for a long tail and it rings a second, asked wide and it is mono), save again with its id, a few times at most. measure_patch on a factory one of the same category gives numbers to set yours against.'

const BRIEFS: Record<MakeKind, string> = {
  sample: `This came from the Make row of the browser's Samples list: the person wants one new sound to paint with. Make exactly one with create_sound that fits the words, in the key of the piece unless they name another, with brush and audition true so they can paint with it at once and hear it. Something sustained loops (loop true, skipSec of a few seconds). Do not put it on the timeline. If the detected kind or the level is not what the words ask for, change it with update_sound. ${BRIEF_END}`,
  instrument: `This came from the Make row of the browser's Presets list: the person wants a new instrument preset, a sound of their own to play from the keys. Make exactly one with save_preset. Choose the instrument whose character fits the words (the device list in your guide; get_device for its parameters and its own presets), start from the device preset nearest to the words and set the parameters that matter, then add one to four effects in signal order: colour, movement, then space. Pick the category by how it is played, since that decides the phrase it is heard and measured on. ${TUNE} Then audition_patch it once so the person hears it. Do not load it onto Keys. ${BRIEF_END}`,
  effect: `This came from the Make row of the browser's Chains list: the person wants a new effect preset, a chain of effects to load onto a channel. Make exactly one with save_chain: one to five effects in signal order (get_device for a device's parameters and its own presets), with each mix set so the chain leaves the level about where it found it. Pick the category by what it does. ${TUNE} Then audition_patch it once so the person hears it. Do not load it onto a channel. ${BRIEF_END}`,
}

/** What goes to the model with the words, and is not the person's: what the row asks for. */
export function makeBrief(kind: MakeKind): string {
  return BRIEFS[kind]
}

const UNAVAILABLE: Record<AgentOut, string> = {
  'signed-out': 'Sign in to make things in words: the agent’s model is reached through your account.',
  looking: 'Looking for an API key on this computer…',
  'no-key-here': 'Making in words needs the agent, and the app has no API key yet. Agent key, in Settings, takes one.',
  'no-own-key': 'Making in words needs the agent, and it has no API key yet. Agent key, in Settings, takes one of your own.',
  'no-key': 'Making in words needs the agent, and it has no model key yet. Agent, in the top bar, says what to set.',
  'no-model': 'Making in words needs the agent’s model, and this build runs without it.',
}

/** The same in the few words the row's own field has room for: what is missing and where to give it. */
const UNAVAILABLE_SHORT: Record<AgentOut, string> = {
  'signed-out': 'Sign in to make one in words',
  looking: 'Looking for an API key…',
  'no-key-here': 'Needs a key: Settings, Agent key',
  'no-own-key': 'Needs a key: Settings, Agent key',
  'no-key': 'Needs the agent: Agent, top bar',
  'no-model': 'The agent is not in this build',
}

/** Why nothing can be made in words here, or null when the agent can be talked to. */
export function makeUnavailable(server: AgentServer | null): string | null {
  const out = agentOut(server)
  return out && UNAVAILABLE[out]
}

/** Why not, in the words the held row shows in its field; null when the agent can be talked to. */
export function makeUnavailableShort(server: AgentServer | null): string | null {
  const out = agentOut(server)
  return out && UNAVAILABLE_SHORT[out]
}

const SOUND_TOOLS = new Set(['create_sound', 'update_sound', 'generate_sound'])

/** What a tool call made, when it made something the Make row could have asked for. */
export function madeBy(activity: ToolActivity): MadeThing | null {
  if (!activity.outcome.ok) return null
  const result = activity.outcome.result
  if (typeof result !== 'object' || result === null) return null
  const { soundId, patchId, name } = result as Record<string, unknown>
  if (typeof name !== 'string') return null
  if (SOUND_TOOLS.has(activity.tool) && typeof soundId === 'number') {
    return { kind: 'sample', name, id: soundId }
  }
  if (activity.tool === 'save_preset' && typeof patchId === 'string') {
    return { kind: 'instrument', name, id: patchId }
  }
  if (activity.tool === 'save_chain' && typeof patchId === 'string') {
    return { kind: 'effect', name, id: patchId }
  }
  return null
}

/** What the row says when the agent is done and nothing was made. */
export function nothingMade(result: Exclude<SendResult, { outcome: 'held' }>): string {
  switch (result.outcome) {
    case 'failed':
      return result.error
    case 'stopped':
      return 'Stopped before anything was made.'
    case 'out-of-steps':
      return 'The agent was still working after many steps, and nothing is made yet. Open the agent and say “carry on”.'
    default:
      return result.said ?? 'The agent answered without making anything.'
  }
}

/** How far the agent is, as the row's line says it. */
export function stepWords(agent: AgentWindowModel): string {
  const progress = agent.progress
  if (!progress) return 'Working'
  if (progress.running) return `Step ${progress.done + 1}: ${progress.running.title}`
  return progress.done === 0 ? 'Thinking' : `Step ${progress.done} done, thinking`
}

interface UseMakeOptions {
  agent: AgentWindowModel
  /** The list the browser shows: its Make row makes the kind that list keeps. */
  mode: BrowserMode
  /** Something was made: the page shows it in its list. */
  onMade?: (thing: MadeThing) => void
}

export function useMake({ agent, mode, onMade }: UseMakeOptions): Make {
  // A list makes what it lists, so what was made shows right under the row that made it.
  const kind = KIND_OF_LIST[mode]
  const [words, setWords] = useState('')
  const [phase, setPhase] = useState<MakePhase>({ state: 'idle' })
  // What the row says of the last Make is for the list it ended in, until something new is written.
  const [saidIn, setSaidIn] = useState(mode)
  const settled = phase.state === 'made' || phase.state === 'failed'
  if (saidIn !== mode) {
    setSaidIn(mode)
    if (settled) setPhase({ state: 'idle' })
  }
  // What the agent has made since Make was pressed; null while the row asked for nothing.
  const made = useRef<MadeThing[] | null>(null)
  const onMadeRef = useRef(onMade)
  onMadeRef.current = onMade

  useEffect(
    () =>
      onToolActivity((activity) => {
        // The window's agent works on one message at a time: while the row waits, its calls are for the row.
        if (!made.current || activity.caller !== 'window') return
        const thing = madeBy(activity)
        if (thing) made.current.push(thing)
      }),
    [],
  )

  const unavailable = makeUnavailable(agent.server)
  const { ask, busy } = agent

  const start = useCallback(() => {
    const said = words.trim()
    if (!said || unavailable !== null || busy || made.current) return
    const asked = kind
    made.current = []
    setPhase({ state: 'making', kind: asked })
    void ask(makeMessage(asked, said), makeBrief(asked)).then((result) => {
      const things = made.current ?? []
      made.current = null
      if (result.outcome === 'held') return setPhase({ state: 'idle' })
      // The last thing of the kind asked for is the one: an earlier save was a draft of it.
      const ofKind = things.filter((entry) => entry.kind === asked)
      const thing = ofKind[ofKind.length - 1] ?? things[things.length - 1]
      if (!thing) return setPhase({ state: 'failed', text: nothingMade(result) })
      setPhase({ state: 'made', thing })
      setWords('')
      onMadeRef.current?.(thing)
    })
  }, [words, unavailable, busy, kind, ask])

  const making = phase.state === 'making'

  return {
    unavailable,
    unavailableShort: makeUnavailableShort(agent.server),
    kind,
    words,
    setWords: useCallback((next: string) => {
      setWords(next)
      setPhase((current) => (current.state === 'made' || current.state === 'failed' ? { state: 'idle' } : current))
    }, []),
    phase,
    agentBusy: busy && !making,
    step: making ? stepWords(agent) : null,
    start,
    stop: agent.stop,
  }
}
