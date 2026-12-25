// @vitest-environment jsdom
//
// Find's way to the agent: what is typed in Find and is no command's name is
// handed to the agent, whose window stays as it is, and the status bar says
// the step it is on and then what it did, with Stop and Undo. The list and
// the bar here sit on the real agent model (use-agent) and the real tools,
// with the server stood in for by a scripted `send`, as in
// use-agent.test.tsx: no model has answered Find but that script.
//
// Lives outside `pages/`: the Inertia page glob bundles every `.tsx` there as
// a page, and `entrypoints/` files are Vite entries.

import { useState, useSyncExternalStore } from 'react'

import type { StorageLike } from '@kieranklaassen/live-mix'
import { resolveInfo } from '@kieranklaassen/live-mix/react'
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { ChatError, type SendTurn, type TurnReply, type TurnRequest, type WireMessage, type WireToolCall } from '@/agent/chat'
import { createTestHost, type TestHost } from '@/agent/testing'
import AgentLine from '@/pages/live/agent-line'
import CommandPalette from '@/pages/live/command-palette'
import { ASK_BUSY_ELSEWHERE, ASK_STILL_WORKING, FIND_BRIEF } from '@/pages/live/find-ask'
import { formatShortcutKeys, isMacPlatform } from '@/pages/live/keymap'
import { ASK_KEYS, type PaletteCommand } from '@/pages/live/palette'
import { TOOL_HINTS } from '@/pages/live/paint-tools'
import StatusBar from '@/pages/live/status-bar'
import { useAgent, type Agent, type AgentServer } from '@/pages/live/use-agent'
import { useFindAsk, type FindAsk } from '@/pages/live/use-find-ask'

import { undescribedControls } from './info-coverage'

vi.mock('@inertiajs/react', () => import('../../../standalone/inertia-stub'))

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

type Reply = TurnReply | ((request: TurnRequest, signal: AbortSignal) => TurnReply | Promise<TurnReply>)

/** The server, scripted: each request gets the next reply, and the last one again once they run out. */
function fakeSend(...replies: Reply[]) {
  const requests: TurnRequest[] = []
  const send = vi.fn<SendTurn>(async (request, signal) => {
    requests.push({ ...request, messages: structuredClone(request.messages) as WireMessage[] })
    const next = replies.length > 1 ? replies.shift()! : replies[0]
    return typeof next === 'function' ? next(request, signal) : next
  })
  return { send, requests }
}

const says = (content: string): TurnReply => ({ message: { role: 'assistant', content } })

const call = (id: string, name: string, args: Record<string, unknown> = {}): WireToolCall => ({ id, name, arguments: args })

const calls = (content: string, ...toolCalls: WireToolCall[]): TurnReply => ({
  message: { role: 'assistant', content, tool_calls: toolCalls },
})

/** A tool the window's model is not handed outright, run through the one that reaches them all. */
const through = (id: string, name: string, args: Record<string, unknown>) => call(id, 'use_tool', { name, arguments: args })

/** A request that waits until it is stopped, as `fetch` does. */
const hangs: Reply = (_request, signal) =>
  new Promise<TurnReply>((_resolve, reject) => {
    signal.addEventListener('abort', () => reject(new DOMException('The request was aborted.', 'AbortError')))
  })

/** A request the test answers when it chooses to. */
function held() {
  let answer!: (reply: TurnReply) => void
  const reply: Reply = () => new Promise<TurnReply>((resolve) => (answer = resolve))
  return { reply, answer: (with_: TurnReply) => answer(with_) }
}

const COMMANDS: PaletteCommand[] = [
  { id: 'play', title: 'Play or stop', group: 'Transport', keys: 'Space', run: () => {} },
  { id: 'loop', title: 'Loop on or off', group: 'Transport', keys: 'Mod+L', run: () => {} },
]

interface HarnessProps {
  page: TestHost
  server: AgentServer | null
  send: SendTurn
  expose: (agent: Agent, findAsk: FindAsk) => void
}

const closedStorage: StorageLike = { getItem: () => 'closed', setItem: () => {}, removeItem: () => {} }

/** The live page, as far as Find's way to the agent is concerned: the agent, Find, and the status bar. */
function Harness({ page, server, send, expose }: HarnessProps) {
  const agent = useAgent({ server, storage: closedStorage, send })
  agent.pageRef.current = page
  // The page renders again on every change to the piece.
  useSyncExternalStore(
    (listener) => page.arrangement.onChange(listener),
    () => page.arrangement.snapshot,
  )
  const findAsk = useFindAsk({ agent: agent.window, editMark: page.arrangement.editMark })
  expose(agent, findAsk)
  const [open, setOpen] = useState(false)
  return (
    <>
      <CommandPalette
        open={open}
        onClose={() => setOpen(false)}
        commands={COMMANDS}
        places={[]}
        ask={{ held: findAsk.held, send: findAsk.send }}
      />
      <StatusBar
        infoView={false}
        onInfoViewChange={() => {}}
        onFind={() => setOpen(true)}
        hint={TOOL_HINTS.select}
        hintIsHover={false}
        agentLine={
          findAsk.line ? (
            <AgentLine
              line={findAsk.line}
              onStop={findAsk.stop}
              onUndo={findAsk.undo}
              onDismiss={findAsk.dismiss}
              onOpenAgent={() => agent.window.setOpen(true)}
              agentOpen={agent.window.open}
            />
          ) : undefined
        }
        mixShown={false}
        onMixShownChange={() => {}}
        performShown={false}
        performing={false}
        onPerformShownChange={() => {}}
      >
        <span />
      </StatusBar>
    </>
  )
}

interface SetupOptions {
  server?: AgentServer | null
  send?: SendTurn
}

function setup({ server = { available: true, model: 'claude-test' }, send = fakeSend(says('Done.')).send }: SetupOptions = {}) {
  const page = createTestHost()
  let agent!: Agent
  let findAsk!: FindAsk
  const view = render(
    <Harness
      page={page}
      server={server}
      send={send}
      expose={(nextAgent, nextAsk) => {
        agent = nextAgent
        findAsk = nextAsk
      }}
    />,
  )
  return {
    ...view,
    page,
    get agent() {
      return agent.window
    },
    get findAsk() {
      return findAsk
    },
  }
}

const field = () => screen.getByTestId<HTMLInputElement>('command-palette-input')
const rows = () => screen.queryAllByTestId('command-palette-row')
const line = () => screen.queryByTestId('agent-line')
const lineText = () => screen.getByTestId('agent-line-text').querySelector('.al-agent-line__text')?.textContent
const content = (request: TurnRequest, index = 0) => (request.messages[index] as { content: string }).content

/** Find is opened from the status bar, the words are typed, and Enter is pressed. */
function ask(words: string) {
  fireEvent.click(screen.getByTestId('find-toggle'))
  fireEvent.change(field(), { target: { value: words } })
  fireEvent.keyDown(field(), { key: 'Enter' })
}

const ended = (state: string) => waitFor(() => expect(line()?.dataset.state).toBe(state), { timeout: 10_000 })

describe('Find hands what no command does to the agent', () => {
  it('sends the words with its brief on Enter, closes, and leaves the agent window shut', async () => {
    const { send, requests } = fakeSend(says('The piece is in C major.'))
    const view = setup({ send })
    expect(line()).toBeNull()
    expect(screen.getByTestId('tool-hint').textContent).toBe(TOOL_HINTS.select)

    fireEvent.click(screen.getByTestId('find-toggle'))
    fireEvent.change(field(), { target: { value: 'what key   is this in' } })
    expect(rows()).toHaveLength(1)
    expect(rows()[0].dataset.kind).toBe('ask')
    expect(rows()[0].getAttribute('aria-selected')).toBe('true')
    expect(rows()[0].querySelector('.al-palette__t')?.textContent).toBe('Ask the agent: “what key is this in”')
    expect(screen.getByTestId('command-palette-foot').textContent).toBe(
      'No command by that name. Enter hands the words to the agent.',
    )
    fireEvent.keyDown(field(), { key: 'Enter' })

    // The list is shut, the window was never opened, and the bar has the line where its hint was.
    expect(screen.queryByTestId('command-palette')).toBeNull()
    expect(view.agent.open).toBe(false)
    expect(line()?.dataset.state).toBe('working')
    expect(screen.queryByTestId('tool-hint')).toBeNull()
    expect(screen.getByTestId('agent-line-stop')).toBeTruthy()
    expect(undescribedControls(view.container)).toEqual([])

    await ended('said')
    expect(lineText()).toBe('The piece is in C major.')
    expect(view.agent.open).toBe(false)
    expect(send).toHaveBeenCalledTimes(1)
    // The words are the person's, on one line; the brief and the session ride with them.
    expect(content(requests[0])).toMatch(/^what key is this in\n\n<from-the-page>\n/)
    expect(content(requests[0])).toContain(FIND_BRIEF)
    expect(content(requests[0])).toContain('<session>')
    // Whoever opens the agent pane finds the exchange in it.
    expect(view.agent.entries.map((entry) => entry.kind)).toEqual(['person', 'agent'])
    expect(view.agent.entries[0]).toMatchObject({ kind: 'person', text: 'what key is this in' })
    // It changed nothing: there is nothing to take back, and the line can be let go.
    expect(screen.queryByTestId('agent-line-undo')).toBeNull()
    expect(screen.queryByTestId('agent-line-stop')).toBeNull()
    expect(undescribedControls(view.container)).toEqual([])
    fireEvent.click(screen.getByTestId('agent-line-dismiss'))
    expect(line()).toBeNull()
    expect(screen.getByTestId('tool-hint').textContent).toBe(TOOL_HINTS.select)
  })

  it('says the step the agent is on, then what it did, with Undo for what it changed', async () => {
    const second = held()
    const { send } = fakeSend(
      calls('', through('c1', 'set_age', { rows: 2 }), through('c2', 'set_vibe', { id: 'tape', amount: 0.5 })),
      second.reply,
    )
    const view = setup({ send })
    const before = view.page.arrangement.undoSteps.length
    ask('let the strokes sink and put it on tape')

    // Both calls have run and the model is asked again: the line says how far it is.
    await waitFor(() => expect(send).toHaveBeenCalledTimes(2))
    await waitFor(() => expect(lineText()).toBe('Step 2 done, thinking'))
    expect(view.page.arrangement.snapshot.age).toBe(2)
    expect(view.page.arrangement.snapshot.vibe.id).toBe('tape')
    expect(view.page.arrangement.undoSteps.length).toBe(before + 2)

    await act(async () => second.answer(says('The strokes sink two rows a pass, on tape.')))
    await ended('done')
    expect(lineText()).toBe('The strokes sink two rows a pass, on tape.')
    expect(screen.getByTestId('agent-line-text').getAttribute('title')).toBe(
      'The strokes sink two rows a pass, on tape.\nYou asked: “let the strokes sink and put it on tape”.',
    )
    expect(resolveInfo(screen.getByTestId('agent-line-undo'), document.body)?.text).toContain('2 changes')
    expect(view.agent.open).toBe(false)

    // One press takes back all of it, and the line says so.
    fireEvent.click(screen.getByTestId('agent-line-undo'))
    expect(view.page.arrangement.undoSteps.length).toBe(before)
    expect(view.page.arrangement.snapshot.age).toBe(0)
    expect(line()?.dataset.state).toBe('undone')
    expect(lineText()).toBe('Taken back.')
    expect(screen.queryByTestId('agent-line-undo')).toBeNull()
    expect(undescribedControls(view.container)).toEqual([])
  })

  it('keeps the line until the piece is changed again: by hand, or by an undo of the keys', async () => {
    const { send } = fakeSend(
      calls('', through('c1', 'set_age', { rows: 1 })),
      says('Aged.'),
      calls('', through('c2', 'set_age', { rows: 2 })),
      says('Aged more.'),
    )
    const view = setup({ send })
    ask('age the strokes slowly')
    await ended('done')
    // What is not the piece's history leaves the line where it is.
    act(() => view.agent.setOpen(true))
    act(() => view.agent.setOpen(false))
    expect(line()?.dataset.state).toBe('done')
    act(() => view.page.arrangement.setAge(4))
    expect(line()).toBeNull()

    ask('and a little faster')
    await ended('done')
    expect(lineText()).toBe('Aged more.')
    act(() => void view.page.arrangement.undo())
    expect(line()).toBeNull()
    expect(screen.getByTestId('tool-hint')).toBeTruthy()
  })

  it('lets the line go on a change that leaves no undo step: a tempo from a Link session', async () => {
    const view = setup({ send: fakeSend(says('The piece is in C major.')).send })
    ask('what key is this in')
    await ended('said')
    const steps = view.page.arrangement.undoSteps.length
    act(() => void view.page.arrangement.setTempo(view.page.arrangement.bpm + 10, 'session'))
    // The history is as long as it was, and the piece is not the one the agent spoke of.
    expect(view.page.arrangement.undoSteps.length).toBe(steps)
    expect(line()).toBeNull()
  })

  // A tempo the agent set is a step in the piece's history like any other: Undo beside the line takes it back.
  it('takes a tempo the agent set back with Undo beside the line', async () => {
    const { send } = fakeSend(calls('', through('c1', 'set_tempo', { bpm: 90 })), says('The tempo is 90 now.'))
    const view = setup({ send })
    const before = view.page.arrangement.bpm
    ask('slow it down to ninety')
    await ended('done')
    expect(view.page.arrangement.bpm).toBe(90)
    expect(resolveInfo(screen.getByTestId('agent-line-text'), document.body)?.text).toContain('Undo beside this takes it back')
    fireEvent.click(screen.getByTestId('agent-line-undo'))
    expect(view.page.arrangement.bpm).toBe(before)
    expect(line()?.dataset.state).toBe('undone')
  })

  // The line notes the piece's edit mark in an effect, which runs a moment after the line is drawn. Undo pressed
  // in that moment is pressed before the effect has run: the line still stays, and is not let go as if the
  // person had changed the piece. No hand is that fast; a test on a busy machine is.
  it('keeps the line when Undo is pressed in the moment the line first says what was done', async () => {
    const { send } = fakeSend(calls('', through('c1', 'set_tempo', { bpm: 90 })), says('The tempo is 90 now.'))
    const view = setup({ send })
    const before = view.page.arrangement.bpm
    let after: string | null | undefined
    const drawn = new MutationObserver(() => {
      if (line()?.dataset.state !== 'done') return
      drawn.disconnect()
      fireEvent.click(screen.getByTestId('agent-line-undo'))
      after = line()?.dataset.state ?? null
    })
    drawn.observe(document.body, { subtree: true, childList: true, attributes: true })
    ask('slow it down to ninety')
    await waitFor(() => expect(after).not.toBeUndefined(), { timeout: 10_000 })
    drawn.disconnect()
    expect(view.page.arrangement.bpm).toBe(before)
    expect(after).toBe('undone')
  })

  // Not all the agent does is a step in the piece's history: the latch is a
  // switch of the keyboard. The line then has no Undo, and its info spoke of one beside it.
  it('does not speak of an Undo beside the line when what the agent did left none', async () => {
    const { send } = fakeSend(calls('', through('c1', 'set_play_tools', { latch: true })), says('The latch is on now.'))
    const view = setup({ send })
    const steps = view.page.arrangement.undoSteps.length
    ask('hold the notes I play')
    await ended('done')
    expect(view.page.arrangement.undoSteps.length).toBe(steps)
    expect(screen.queryByTestId('agent-line-undo')).toBeNull()
    const info = resolveInfo(screen.getByTestId('agent-line-text'), document.body)?.text
    expect(info).not.toContain('Undo beside this takes it back')
    expect(info).toContain('What the agent did with the words Find handed it.')
    expect(info).toContain('None of it is a step in the piece’s history, so there is no Undo beside this.')
  })

  it('stops on Stop, and says that nothing was changed', async () => {
    const { send } = fakeSend(hangs)
    const view = setup({ send })
    ask('double the tempo')
    expect(lineText()).toBe('Thinking')
    fireEvent.click(screen.getByTestId('agent-line-stop'))
    await ended('stopped')
    expect(lineText()).toBe('Stopped before anything was changed.')
    expect(view.agent.busy).toBe(false)
  })

  it('says what went wrong when the model cannot be reached', async () => {
    const { send } = fakeSend(() => {
      throw new ChatError('The agent’s model has no key on this server.', 503)
    })
    setup({ send })
    ask('double the tempo')
    await ended('failed')
    expect(lineText()).toBe('The agent’s model has no key on this server.')
    expect(resolveInfo(screen.getByTestId('agent-line-text'), document.body)?.text).toMatch(/^Why the agent did not get through/)
  })

  it('opens the agent pane on a press of the line, and not before', async () => {
    const view = setup({ send: fakeSend(says('Nothing to do.')).send })
    ask('do nothing at all')
    await ended('said')
    expect(view.agent.open).toBe(false)
    expect(resolveInfo(screen.getByTestId('agent-line-text'), document.body)?.text).toContain('A press opens the agent pane')
    fireEvent.click(screen.getByTestId('agent-line-text'))
    expect(view.agent.open).toBe(true)
    expect(resolveInfo(screen.getByTestId('agent-line-text'), document.body)?.text).toContain('The agent pane has every step.')
  })
})

describe('Find while the agent cannot be asked', () => {
  function lookFor(words: string) {
    fireEvent.click(screen.getByTestId('find-toggle'))
    fireEvent.change(field(), { target: { value: words } })
    return rows()[rows().length - 1]
  }

  it('says why in the row where there is no model, and Enter leaves it alone', () => {
    const { send } = fakeSend(says('Done.'))
    const view = setup({ server: null, send })
    expect(view.findAsk.held).toMatch(/This build runs without the agent’s model/)
    const row = lookFor('make it darker')
    expect(row.dataset.kind).toBe('ask')
    expect(row.getAttribute('aria-disabled')).toBe('true')
    expect(row.querySelector('.al-palette__w')?.textContent).toMatch(/This build runs without the agent’s model/)
    // Lit, the reason is read whole.
    expect(row.className).toContain('al-palette__row--open')
    expect(row.querySelector('kbd')).toBeNull()
    expect(resolveInfo(row, document.body)?.text).toMatch(/This build runs without the agent’s model/)
    expect(screen.getByTestId('command-palette-foot').textContent).toBe(
      'No command by that name. The agent cannot be asked: its row says why.',
    )
    fireEvent.keyDown(field(), { key: 'Enter' })
    fireEvent.keyDown(field(), { key: 'Enter', ctrlKey: true })
    fireEvent.click(row)
    expect(screen.getByTestId('command-palette')).toBeTruthy()
    expect(send).not.toHaveBeenCalled()
    expect(line()).toBeNull()
    expect(undescribedControls(view.container)).toEqual([])
  })

  it('holds a second ask while the first is at work, and one while the agent is at work on something else', async () => {
    const first = held()
    const { send } = fakeSend(first.reply, says('Done.'))
    const view = setup({ send })
    ask('first thing')
    expect(view.findAsk.held).toBe(ASK_STILL_WORKING)
    const row = lookFor('second thing')
    expect(row.querySelector('.al-palette__w')?.textContent).toBe(ASK_STILL_WORKING)
    fireEvent.keyDown(field(), { key: 'Enter' })
    expect(send).toHaveBeenCalledTimes(1)
    fireEvent.keyDown(field(), { key: 'Escape' })
    await act(async () => first.answer(says('First is done.')))
    await ended('said')
    expect(view.findAsk.held).toBeNull()

    // A message in the agent's own pane: Find waits for it, and its line is not Find's.
    const pane = held()
    const other = fakeSend(pane.reply)
    cleanup()
    const second = setup({ send: other.send })
    act(() => second.agent.send('something from the pane'))
    expect(second.findAsk.held).toBe(ASK_BUSY_ELSEWHERE)
    expect(line()).toBeNull()
    act(() => second.findAsk.send('from find'))
    expect(other.send).toHaveBeenCalledTimes(1)
    expect(line()).toBeNull()
    await act(async () => pane.answer(says('Done.')))
    await waitFor(() => expect(second.findAsk.held).toBeNull())
  })
})

describe('Find with commands that match', () => {
  it('keeps the agent’s row last, does the lit command on Enter, and hands over on the row or its keys', async () => {
    const { send, requests } = fakeSend(says('Looped.'))
    setup({ send })
    fireEvent.click(screen.getByTestId('find-toggle'))
    // Nothing typed: the commands alone.
    expect(rows().map((row) => row.dataset.kind)).toEqual(['command', 'command'])
    fireEvent.change(field(), { target: { value: 'loop' } })
    expect(rows().map((row) => row.dataset.kind)).toEqual(['command', 'ask'])
    expect(rows()[0].getAttribute('aria-selected')).toBe('true')
    const keys = formatShortcutKeys(ASK_KEYS, isMacPlatform())
    expect(rows()[1].querySelector('kbd')?.textContent).toBe(keys)
    expect(screen.getByTestId('command-palette-foot').textContent).toBe(
      `1 of 2 shown. Enter does the lit one. ${keys} asks the agent.`,
    )
    // Lit, the row's key is Enter.
    fireEvent.keyDown(field(), { key: 'End' })
    expect(rows()[1].getAttribute('aria-selected')).toBe('true')
    expect(rows()[1].querySelector('kbd')?.textContent).toBe('Enter')
    expect(screen.getByTestId('command-palette-foot').textContent).toBe(
      '1 of 2 shown. Enter hands the words to the agent.',
    )
    fireEvent.keyDown(field(), { key: 'Home' })
    // With the modifier the words go to the agent, whatever is lit.
    fireEvent.keyDown(field(), { key: 'Enter', metaKey: true })
    expect(screen.queryByTestId('command-palette')).toBeNull()
    await ended('said')
    expect(content(requests[0])).toMatch(/^loop\n\n<from-the-page>/)
  })
})
