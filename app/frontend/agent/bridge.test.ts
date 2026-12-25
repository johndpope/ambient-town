import { afterEach, describe, expect, it, vi } from 'vitest'

import {
  BRIDGE_INSTRUCTIONS,
  BRIDGE_RETRY_MS,
  BridgeLink,
  bridgeTools,
  findBridge,
  type BridgeSource,
} from './bridge'
import { onToolActivity, runTool, type ToolActivity } from './run'
import { createTestHost, type TestHost } from './testing'
import { AGENT_TOOLS } from './tools'

const URL = 'http://127.0.0.1:47447'
const COMMANDS = {
  claudeCode: 'claude mcp add --scope user ambient-live -- node /home/k/ambient-live/bridge/stdio.mjs',
  codex: 'codex mcp add ambient-live -- node /home/k/ambient-live/bridge/stdio.mjs',
  antigravity: 'agy mcp add ambient-live -- node /home/k/ambient-live/bridge/stdio.mjs',
}

/** The bridge's event stream, as the page sees it. */
class FakeSource implements BridgeSource {
  readyState = 0
  closed = false
  private readonly listeners = new Map<string, ((event: { data?: unknown }) => void)[]>()

  constructor(readonly url: string) {}

  addEventListener(type: string, listener: (event: { data?: unknown }) => void): void {
    this.listeners.set(type, [...(this.listeners.get(type) ?? []), listener])
  }

  close(): void {
    this.closed = true
    this.readyState = 2
  }

  /** The bridge sends an event. */
  send(type: string, data?: unknown): void {
    for (const listener of this.listeners.get(type) ?? []) {
      listener(data === undefined ? {} : { data: JSON.stringify(data) })
    }
  }

  /** The stream fails: refused outright, or dropped and reconnecting by itself. */
  fail(how: 'refused' | 'dropped'): void {
    this.readyState = how === 'refused' ? 2 : 0
    this.send('error')
  }
}

interface Posted {
  url: string
  body: Record<string, any>
}

function setup(host: TestHost | null = createTestHost()) {
  const sources: FakeSource[] = []
  const posted: Posted[] = []
  const post = vi.fn(async (url: string, body: unknown) => {
    posted.push({ url, body: body as Record<string, any> })
  })
  const link = new BridgeLink({
    url: `${URL}/`,
    host: () => host,
    createSource: (url) => {
      const source = new FakeSource(url)
      sources.push(source)
      return source
    },
    post,
  })
  const changes: string[] = []
  link.onChange(() => changes.push(link.state.status))
  const replies = () => posted.filter((entry) => entry.url === `${URL}/page/reply`).map((entry) => entry.body)
  return { link, sources, posted, post, changes, replies, host }
}

/** Lets the link's promises run: a posted hello, a tool call and its reply. */
async function settled(done: () => boolean = () => true): Promise<void> {
  for (let turn = 0; turn < 50; turn += 1) {
    await new Promise((resolve) => setTimeout(resolve, 0))
    if (done()) return
  }
  throw new Error('the link did not get there')
}

async function connected(extra: Record<string, unknown> = {}) {
  const rig = setup()
  rig.link.open()
  rig.sources[0].send('hello', { page: 'p1', commands: COMMANDS, agents: [], ...extra })
  await settled(() => rig.link.state.status === 'connected')
  return rig
}

afterEach(() => {
  vi.useRealTimers()
  delete (globalThis as { ambientLiveBridge?: unknown }).ambientLiveBridge
})

describe('findBridge', () => {
  it('reads where the desktop app says its bridge is', () => {
    expect(findBridge()).toBeNull()
    Object.assign(globalThis, { ambientLiveBridge: { url: 'http://127.0.0.1:5000', token: 'not for the page' } })
    expect(findBridge()).toEqual({ url: 'http://127.0.0.1:5000' })
    Object.assign(globalThis, { ambientLiveBridge: { url: 5000 } })
    expect(findBridge()).toBeNull()
  })
})

describe('bridgeTools', () => {
  it('lists every agent tool as MCP lists one', () => {
    const tools = bridgeTools()
    expect(tools.map((tool) => tool.name)).toEqual(AGENT_TOOLS.map((tool) => tool.name))
    for (const tool of tools) {
      expect(tool.inputSchema).toMatchObject({ type: 'object' })
      expect(tool.description.length).toBeGreaterThan(0)
      expect(tool.annotations.title).toBe(tool.title)
    }
    const named = (name: string) => tools.find((tool) => tool.name === name)!
    expect(named('get_state').annotations).toMatchObject({ readOnlyHint: true, destructiveHint: false })
    expect(named('propose_strokes').annotations).toMatchObject({ readOnlyHint: false, destructiveHint: false })
    expect(named('delete_sound').annotations).toMatchObject({ readOnlyHint: false, destructiveHint: true })
  })

  it('goes over the wire as it is: nothing in it that JSON drops', () => {
    const tools = bridgeTools()
    expect(JSON.parse(JSON.stringify(tools))).toEqual(tools)
  })

  it('tells an arriving agent to propose rather than paint', () => {
    expect(BRIDGE_INSTRUCTIONS).toMatch(/propose_strokes/)
    expect(BRIDGE_INSTRUCTIONS).toMatch(/get_guide/)
    // The proposal tools it names are tools.
    for (const name of ['get_guide', 'get_state', 'get_sound', 'get_mix', 'propose_strokes', 'list_proposals', 'add_strokes']) {
      expect(AGENT_TOOLS.some((tool) => tool.name === name), name).toBe(true)
    }
  })
})

describe('BridgeLink', () => {
  it('is off until opened, then looks for the bridge on its event stream', () => {
    const { link, sources, changes } = setup()
    expect(link.state).toEqual({ status: 'off', agents: [], commands: null })
    expect(sources).toEqual([])
    link.open()
    expect(link.state.status).toBe('looking')
    expect(sources.map((source) => source.url)).toEqual([`${URL}/page/events`])
    link.open()
    expect(sources).toHaveLength(1)
    expect(changes).toEqual(['looking'])
  })

  it('answers the bridge’s hello with its tools, and is then connected', async () => {
    const { link, sources, posted } = setup()
    link.open()
    sources[0].send('hello', { page: 'p1', commands: COMMANDS, agents: [{ name: 'Claude Code', version: '2.0' }] })
    expect(link.state.status).toBe('looking')
    await settled(() => link.state.status === 'connected')

    expect(posted).toHaveLength(1)
    expect(posted[0].url).toBe(`${URL}/page/hello`)
    expect(posted[0].body).toEqual({ page: 'p1', tools: bridgeTools(), instructions: BRIDGE_INSTRUCTIONS })
    expect(link.state).toEqual({ status: 'connected', agents: ['Claude Code'], commands: COMMANDS })
  })

  it('has no line to hand over when the bridge gives none, and leaves the token out if it gave one', async () => {
    expect((await connected({ commands: undefined })).link.state.commands).toBeNull()
    expect((await connected({ commands: { claudeCode: 'claude mcp add' } })).link.state.commands).toBeNull()
    const { link } = await connected({ commands: { ...COMMANDS, http: 'Bearer secret' } })
    expect(link.state.commands).toEqual(COMMANDS)
  })

  it('keeps looking when its hello does not get through', async () => {
    const rig = setup()
    rig.post.mockRejectedValueOnce(new Error('refused'))
    rig.link.open()
    rig.sources[0].send('hello', { page: 'p1', commands: COMMANDS, agents: [] })
    await settled(() => rig.post.mock.calls.length === 1)
    await settled()
    expect(rig.link.state.status).toBe('looking')
  })

  it('names the agents that come and go, each once', async () => {
    const { link, sources } = await connected()
    sources[0].send('agents', { agents: [{ name: 'Claude Code' }, { name: ' Codex ' }, { name: 'Claude Code' }, { name: '' }, {}] })
    expect(link.state.agents).toEqual(['Claude Code', 'Codex'])
    sources[0].send('agents', { agents: [] })
    expect(link.state.agents).toEqual([])
  })

  it('names an agent that came while its own hello was on its way', async () => {
    const { link, sources } = setup()
    link.open()
    sources[0].send('hello', { page: 'p1', commands: COMMANDS, agents: [] })
    // The bridge tells every open stream who is there, this one too, before the page has heard that its hello arrived.
    sources[0].send('agents', { agents: [{ name: 'Claude Code' }] })
    expect(link.state.status).toBe('looking')
    await settled(() => link.state.status === 'connected')
    expect(link.state.agents).toEqual(['Claude Code'])
  })

  it('runs a call as the bridge’s, under the agent’s name, and posts the result back', async () => {
    const { sources, replies, host } = await connected()
    const seen: ToolActivity[] = []
    const stop = onToolActivity((activity) => seen.push(activity))
    const listed = await runTool(host, 'list_sounds', { source: 'factory' }, 'script')
    if (!listed.ok) throw new Error(listed.error)
    const sound = (listed.result as { sounds: { soundId: number }[] }).sounds[0].soundId
    seen.length = 0

    sources[0].send('request', {
      id: 'r1',
      method: 'call',
      params: {
        name: 'propose_strokes',
        arguments: { strokes: [{ soundId: sound, startSec: 0, durationSec: 2 }] },
        agent: ' Claude Code ',
      },
    })
    await settled(() => replies().length === 1)
    stop()

    const [reply] = replies()
    expect(reply).toMatchObject({ page: 'p1', id: 'r1', ok: true })
    expect(reply.result.proposed[0].proposedBy).toBe('Claude Code')
    expect(host!.proposals.snapshot.waiting).toHaveLength(1)
    expect(seen).toHaveLength(1)
    expect(seen[0]).toMatchObject({ tool: 'propose_strokes', caller: 'bridge', agent: 'Claude Code', outcome: { ok: true } })
  })

  it('posts a refusal back as one', async () => {
    const { sources, replies } = await connected()
    sources[0].send('request', { id: 'r2', method: 'call', params: { name: 'no_such_tool', arguments: {} } })
    sources[0].send('request', { id: 'r3', method: 'dance', params: {} })
    await settled(() => replies().length === 2)
    const byId = Object.fromEntries(replies().map((reply) => [reply.id, reply]))
    expect(byId.r2).toMatchObject({ page: 'p1', ok: false })
    expect(byId.r2.error).toMatch(/no_such_tool/)
    expect(byId.r3).toEqual({ page: 'p1', id: 'r3', ok: false, error: 'Ambient Town does not know the request "dance".' })
  })

  it('answers a call that comes before the page has rendered with a refusal, not silence', async () => {
    const rig = setup(null)
    rig.link.open()
    rig.sources[0].send('hello', { page: 'p1', commands: COMMANDS, agents: [] })
    await settled(() => rig.link.state.status === 'connected')
    rig.sources[0].send('request', { id: 'r1', method: 'call', params: { name: 'get_state', arguments: {} } })
    await settled(() => rig.replies().length === 1)
    expect(rig.replies()[0]).toMatchObject({ id: 'r1', ok: false })
  })

  it('passes over what it cannot read', async () => {
    const { link, sources, replies } = await connected()
    sources[0].send('request')
    sources[0].send('request', ['not', 'an', 'object'])
    sources[0].send('request', { method: 'call', params: { name: 'get_state' } })
    sources[0].send('agents', 'nonsense')
    await settled()
    expect(replies()).toEqual([])
    expect(link.state.status).toBe('connected')
  })

  it('goes back to looking when the stream drops, and lets it come back by itself', async () => {
    const { link, sources, replies } = await connected({ agents: [{ name: 'Codex' }] })
    sources[0].fail('dropped')
    expect(link.state).toMatchObject({ status: 'looking', agents: [] })
    expect(sources).toHaveLength(1)

    // The bridge is back and greets the page under a new name.
    sources[0].send('hello', { page: 'p2', commands: COMMANDS, agents: [] })
    await settled(() => link.state.status === 'connected')
    sources[0].send('request', { id: 'r1', method: 'call', params: { name: 'get_state', arguments: {} } })
    await settled(() => replies().length === 1)
    expect(replies()[0]).toMatchObject({ page: 'p2', id: 'r1', ok: true })
  })

  it('opens the stream again after a while when it was refused, for as long as it is on', async () => {
    vi.useFakeTimers()
    const { link, sources } = setup()
    link.open()
    sources[0].fail('refused')
    expect(link.state.status).toBe('looking')
    vi.advanceTimersByTime(BRIDGE_RETRY_MS - 1)
    expect(sources).toHaveLength(1)
    vi.advanceTimersByTime(1)
    expect(sources).toHaveLength(2)
    sources[1].fail('refused')
    vi.advanceTimersByTime(BRIDGE_RETRY_MS)
    expect(sources).toHaveLength(3)

    // Switched off while waiting to look again: it does not.
    sources[2].fail('refused')
    link.close()
    vi.advanceTimersByTime(BRIDGE_RETRY_MS * 2)
    expect(sources).toHaveLength(3)
    expect(link.state.status).toBe('off')
  })

  it('closes the stream when switched off, and hears nothing more from it', async () => {
    const { link, sources, replies, changes } = await connected()
    link.close()
    expect(sources[0].closed).toBe(true)
    expect(link.state).toEqual({ status: 'off', agents: [], commands: null })
    const before = changes.length

    sources[0].send('request', { id: 'r1', method: 'call', params: { name: 'get_state', arguments: {} } })
    sources[0].send('agents', { agents: [{ name: 'Codex' }] })
    sources[0].send('hello', { page: 'p9', commands: COMMANDS, agents: [] })
    sources[0].send('error')
    await settled()
    expect(replies()).toEqual([])
    expect(changes).toHaveLength(before)

    // On again: a new stream.
    link.open()
    expect(sources).toHaveLength(2)
    expect(link.state.status).toBe('looking')
  })

  it('stays looking, without throwing, where there is no EventSource', () => {
    const link = new BridgeLink({
      url: URL,
      host: () => null,
      createSource: () => {
        throw new Error('EventSource is not defined')
      },
      post: async () => {},
    })
    expect(() => link.open()).not.toThrow()
    expect(link.state.status).toBe('looking')
    link.close()
    expect(link.state.status).toBe('off')
  })
})
