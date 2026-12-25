import { useCallback, useEffect, useRef, useState, type RefObject } from 'react'

import type { StorageLike } from '@kieranklaassen/live-mix'

import {
  AgentChat,
  ChatError,
  type AskOutcome,
  type ChatEvent,
  type SendTurn,
  type WireToolCall,
} from '@/agent/chat'
import type { AgentKeyStatus } from '@/agent/desktop'
import type { AgentHost } from '@/agent/host'
import { onToolActivity, type ToolActivity } from '@/agent/run'
import { agentTool } from '@/agent/tools'
import { exposeTools } from '@/agent/webmcp'

import type { AccountKey } from './use-account-key'

/**
 * What stands behind the agent window's model: the Rails app, or in the
 * desktop app its shell with a key found on this machine (`use-agent-key.ts`).
 * Absent in the static build in a browser.
 */
export interface AgentServer {
  /** The provider has a key, and someone is signed in to reach it through: the window can talk. */
  available: boolean
  model: string
  /** Nobody is signed in, and the model is reached through the account. */
  signedOut?: boolean
  /** The desktop app: the key its shell found, or that it is still looking. Left out in the Rails app. */
  key?: AgentKeyStatus | 'looking'
  /**
   * The Rails app, signed in: whose key the model is asked with, and the way
   * to give the account one of its own (`use-account-key.ts`). Left out in
   * the desktop app, signed out, and where the model takes no such key.
   */
  ownKey?: AccountKey
}

/**
 * Why the agent's model cannot be asked. `signed-out`: it is reached through
 * the account and nobody is signed in. `looking`: the desktop app is still
 * looking for a key. `no-key-here`: the desktop app found none. `no-own-key`:
 * the site, where neither the account nor the server has one and the account
 * can keep one. `no-key`: a server without one that takes none from an
 * account. `no-model`: a build with nothing to reach a model through.
 */
export type AgentOut = 'signed-out' | 'looking' | 'no-key-here' | 'no-own-key' | 'no-key' | 'no-model'

/** What stands between a control and the agent's model, or null where it can be asked. */
export function agentOut(server: AgentServer | null): AgentOut | null {
  if (server?.available) return null
  if (!server) return 'no-model'
  if (server.signedOut) return 'signed-out'
  // The desktop app, which finds the key itself: Settings is where one is given.
  if (server.key === 'looking') return 'looking'
  if (server.key) return 'no-key-here'
  // The site, signed in: the account can keep a key of the person's own.
  if (server.ownKey) return 'no-own-key'
  return 'no-key'
}

type EntryContent =
  | { kind: 'person'; text: string }
  | { kind: 'agent'; text: string }
  /** A tool call, whoever made it: the window's model, WebMCP, or a script. */
  | { kind: 'tool'; activity: ToolActivity }
  | { kind: 'note'; text: string; tone: 'plain' | 'error' }

export type TranscriptEntry = EntryContent & { id: number }

/** How far the agent is with the message it is working on. */
export interface AgentProgress {
  /** The tool calls it has finished for this message. The model never says how many are to come. */
  done: number
  /** The call that runs now; null while the model thinks. */
  running: { tool: string; title: string; arguments: unknown } | null
}

/**
 * What Undo on a tool call would do. History is one line, so taking a step
 * back takes back every change made after it too: `changes` counts them all.
 * `undone` is a call whose steps are no longer there to take back, `gone`
 * one whose steps were made in a piece since replaced (New, or a session
 * opened), which nobody took back, and null one that never left any (reading,
 * the instrument, a made sound).
 */
export type StepUndo = { changes: number } | 'undone' | 'gone' | null

/**
 * How a message sent to the agent ended, for a control that sent it and
 * waits (the browser's Make row): the chat's own outcome, `failed` with what
 * went wrong, or `held` when it was not sent at all (nothing written, or the
 * agent was at work). `said` is the last thing the agent said in answer.
 */
export type SendResult =
  | { outcome: AskOutcome; said: string | null }
  | { outcome: 'failed'; error: string; said: string | null }
  | { outcome: 'held' }

export interface AgentWindowModel {
  open: boolean
  setOpen: (open: boolean) => void
  /** Null in the static build in a browser: there is nothing to reach a model through. */
  server: AgentServer | null
  entries: readonly TranscriptEntry[]
  /** The model is thinking or its tools are running. */
  busy: boolean
  /** Null while it rests. */
  progress: AgentProgress | null
  /** The last message got no answer (an error, or Stop): Try again picks it up. */
  canResume: boolean
  /** Tokens this conversation has cost so far. */
  usage: { input: number; output: number }
  send: (text: string) => void
  /**
   * `send` for a control that waits for the end (the browser's Make row).
   * `brief` goes to the model with the words: what the control they were
   * written in asks for (chat.ts).
   */
  ask: (text: string, brief?: string) => Promise<SendResult>
  stop: () => void
  resume: () => void
  /** Starts a new conversation; what was made and painted stays. */
  clear: () => void
  undoFor: (activity: ToolActivity) => StepUndo
  /** Takes a call's steps back, and every change made after them: as many undos as `undoFor` counted. */
  undo: (activity: ToolActivity) => void
}

export interface Agent {
  /**
   * The page sets this on every render: the state on screen and the functions
   * its controls call, as they are now.
   */
  pageRef: RefObject<AgentHost | null>
  /** What a tool runs against, from wherever it is called; null until the page has rendered once. */
  host: () => AgentHost | null
  /** Resolves once the page shows what was just changed. */
  settle: () => Promise<void>
  window: AgentWindowModel
}

interface UseAgentOptions {
  server: AgentServer | null
  storage: StorageLike | null
  /** Asks the model in place of the request to the Rails app: the desktop app's shell, or a test. */
  send?: SendTurn
}

export const AGENT_WINDOW_KEY = 'ambient-live.agent-window'

/** How long `settle` waits for a render that may never come (nothing changed). */
const SETTLE_FALLBACK_MS = 80

/** The transcript keeps this many rows; a long session of outside tool calls would otherwise grow without end. */
const MAX_ENTRIES = 400

function readOpen(storage: StorageLike | null): boolean {
  try {
    return storage?.getItem(AGENT_WINDOW_KEY) !== 'closed'
  } catch {
    return true
  }
}

const OUTCOME_NOTES: Partial<Record<AskOutcome, string>> = {
  stopped: 'Stopped.',
  'out-of-steps': 'The agent was still working after many steps and was paused. Say “carry on” to let it continue.',
  'cut-short': 'The answer was cut off at the model’s length limit.',
}

/**
 * What a tool holds for as long as it runs. A tool changes something, waits
 * for the page to render, and reads the result back, so each call has to
 * reach the page as it is by then, not as it was when the tool started:
 * every function and `state()` is looked up in `page` at the moment of the call.
 */
function hostThrough(page: RefObject<AgentHost | null>): AgentHost {
  return new Proxy({} as AgentHost, {
    get(_target, key) {
      const current = page.current as unknown as Record<PropertyKey, unknown>
      const value = current[key]
      if (typeof value !== 'function') return value
      return (...args: unknown[]) =>
        (page.current as unknown as Record<PropertyKey, (...rest: unknown[]) => unknown>)[key](...args)
    },
  })
}

/**
 * The agent's side of the page: the host its tools act on, the two doors in
 * the page for outside agents (WebMCP and `window.ambientLive`), and the agent
 * window's conversation. Every tool call shows in the window, whichever way
 * it came, the local bridge (`use-outside-agent.ts`) included.
 */
export function useAgent({ server, storage, send }: UseAgentOptions): Agent {
  const pageRef = useRef<AgentHost | null>(null)
  const [host] = useState(() => hostThrough(pageRef))
  // Null until the page has rendered once and set `pageRef`.
  const currentHost = useCallback(() => (pageRef.current ? host : null), [host])

  // A tool changes state and then reads it back: `settle` is the commit in between.
  // A render's effects run a moment after it is on the page, and a change can land in that
  // moment: only a render that began after `settle` was asked is one that shows the change.
  const renders = useRef(0)
  const render = (renders.current += 1)
  const waiting = useRef<{ asked: number; done: () => void }[]>([])
  useEffect(() => {
    const shown = waiting.current.filter((wait) => wait.asked < render)
    waiting.current = waiting.current.filter((wait) => wait.asked >= render)
    for (const wait of shown) wait.done()
  })
  const settle = useCallback(
    () =>
      new Promise<void>((resolve) => {
        waiting.current.push({ asked: renders.current, done: resolve })
        // Resolving twice is harmless; nothing may have changed, and then no render comes.
        setTimeout(resolve, SETTLE_FALLBACK_MS)
      }),
    [],
  )

  useEffect(() => exposeTools(currentHost), [currentHost])

  const [open, setOpenState] = useState(() => readOpen(storage))
  const setOpen = useCallback(
    (next: boolean) => {
      setOpenState(next)
      try {
        storage?.setItem(AGENT_WINDOW_KEY, next ? 'open' : 'closed')
      } catch {
        // Storage is full or blocked: the window opens as default next time.
      }
    },
    [storage],
  )

  const [entries, setEntries] = useState<readonly TranscriptEntry[]>([])
  const [busy, setBusy] = useState(false)
  // The calls the model asked for and has not had back yet; the first is the one that runs.
  const [progress, setProgress] = useState<{ done: number; pending: readonly WireToolCall[] } | null>(null)
  const [canResume, setCanResume] = useState(false)
  const [usage, setUsage] = useState({ input: 0, output: 0 })
  const nextEntry = useRef(1)
  const running = useRef<AbortController | null>(null)
  // Counts the conversations: work that outlives New has nothing to say in the next one.
  const conversation = useRef(0)
  const [chat] = useState(() => new AgentChat({ host: currentHost, send }))

  const add = useCallback((entry: EntryContent) => {
    const id = nextEntry.current++
    setEntries((previous) => [...previous, { ...entry, id }].slice(-MAX_ENTRIES))
  }, [])

  // Nothing an agent does is silent: its calls are rows in the window, whoever it is.
  useEffect(
    () =>
      onToolActivity((activity) => {
        add({ kind: 'tool', activity })
        if (activity.caller !== 'window') return
        setProgress((previous) => previous && { done: previous.done + 1, pending: previous.pending.slice(1) })
      }),
    [add],
  )

  const work = useCallback(
    async (
      start: (signal: AbortSignal, onEvent: (event: ChatEvent) => void) => Promise<AskOutcome>,
    ): Promise<SendResult> => {
      const controller = new AbortController()
      const started = conversation.current
      const current = () => conversation.current === started
      running.current = controller
      setBusy(true)
      setProgress({ done: 0, pending: [] })
      setCanResume(false)
      let said: string | null = null
      try {
        const outcome = await start(controller.signal, (event) => {
          if (event.type === 'text') {
            said = event.text
            add({ kind: 'agent', text: event.text })
          }
          if (event.type === 'calls' && current()) {
            setProgress((previous) => previous && { ...previous, pending: event.calls })
          }
          if (event.type === 'usage') {
            setUsage((previous) => ({
              input: previous.input + event.input,
              output: previous.output + event.output,
            }))
          }
        })
        // New was pressed meanwhile: to whoever waits, that is a stop.
        if (!current()) return { outcome: 'stopped', said }
        const note = OUTCOME_NOTES[outcome]
        if (note) add({ kind: 'note', text: note, tone: 'plain' })
        setCanResume(outcome === 'stopped' && chat.unanswered)
        return { outcome, said }
      } catch (error) {
        if (!current()) return { outcome: 'stopped', said }
        const text =
          error instanceof ChatError
            ? error.message
            : `Something went wrong: ${error instanceof Error ? error.message : String(error)}`
        add({ kind: 'note', text, tone: 'error' })
        setCanResume(chat.unanswered)
        return { outcome: 'failed', error: text, said }
      } finally {
        if (running.current === controller) {
          running.current = null
          setBusy(false)
          setProgress(null)
        }
      }
    },
    [add, chat],
  )

  const ask = useCallback(
    (text: string, brief?: string): Promise<SendResult> => {
      const said = text.trim()
      if (!said || running.current) return Promise.resolve({ outcome: 'held' })
      add({ kind: 'person', text: said })
      return work((signal, onEvent) => chat.ask(said, signal, onEvent, brief))
    },
    [add, chat, work],
  )

  const sendText = useCallback((text: string) => void ask(text), [ask])

  const resume = useCallback(() => {
    if (running.current || !chat.unanswered) return
    void work((signal, onEvent) => chat.resume(signal, onEvent))
  }, [chat, work])

  const stop = useCallback(() => running.current?.abort(), [])

  const clear = useCallback(() => {
    conversation.current += 1
    running.current?.abort()
    running.current = null
    setBusy(false)
    setProgress(null)
    chat.reset()
    setEntries([])
    setCanResume(false)
    setUsage({ input: 0, output: 0 })
  }, [chat])

  // Read from the arrangement's history at each call: the page renders again on every change to it.
  const undoFor = useCallback((activity: ToolActivity): StepUndo => {
    const steps = activity.steps ?? []
    const arrangement = pageRef.current?.arrangement
    const history = arrangement?.undoSteps
    if (steps.length === 0 || !arrangement || !history) return null
    // On a remote the steps are the main station's, and its history is not counted here: Undo in the top bar takes its last step back.
    // A call the main station ran keeps that station's numbers after Play here too, when this station's own history is back and may hold the same ones.
    if (activity.stepsOf === 'main' || pageRef.current?.station?.snapshot().follows) return null
    const first = history.findIndex((step) => steps.includes(step))
    if (first >= 0) return { changes: history.length - first }
    // A step of a piece before this one was not taken back: its piece made way for another.
    return steps.every((step) => step <= arrangement.stepsOfEarlierPieces) ? 'gone' : 'undone'
  }, [])

  const undo = useCallback(
    (activity: ToolActivity) => {
      const arrangement = pageRef.current?.arrangement
      const reach = undoFor(activity)
      if (!arrangement || reach === null || reach === 'undone' || reach === 'gone') return
      for (let taken = 0; taken < reach.changes; taken += 1) arrangement.undo()
    },
    [undoFor],
  )

  useEffect(() => () => running.current?.abort(), [])

  const next = progress?.pending[0]

  return {
    pageRef,
    host: currentHost,
    settle,
    window: {
      open,
      setOpen,
      server,
      entries,
      busy,
      progress: progress && {
        done: progress.done,
        running: next
          ? { tool: next.name, title: agentTool(next.name)?.title ?? next.name, arguments: next.arguments }
          : null,
      },
      canResume,
      usage,
      send: sendText,
      ask,
      stop,
      resume,
      clear,
      undoFor,
      undo,
    },
  }
}
