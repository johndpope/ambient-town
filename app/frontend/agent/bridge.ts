// The page's end of the local bridge: the way in for an agent that is not in
// the app at all, such as Claude Code or Codex in a terminal.
//
// The bridge (`bridge/` at the root of the repository) is a small program on
// this machine. The agent talks MCP to it; it passes each tool call on to the
// page, which runs it through `runTool` like any other and sends the outcome
// back. The desktop app runs the bridge itself and tells the page where it is
// (`ambientLiveBridge`, set by the preload script); in a browser the person
// starts it with `npm run bridge` and switches Outside agent on in Settings.
//
// The page reaches out to the bridge, never the other way round: it listens
// on an event stream for requests and posts its answers.

import type { AgentHost } from './host'
import { runTool } from './run'
import { AGENT_TOOLS } from './tools'

export interface BridgeAddress {
  url: string
}

/** Where `npm run bridge` listens unless told otherwise. */
export const DEFAULT_BRIDGE_URL = 'http://127.0.0.1:47447'

/** How long after the bridge was not there the page looks for it again. */
export const BRIDGE_RETRY_MS = 3000

/** `globalThis.ambientLiveBridge`, which the desktop app's preload script sets. */
export function findBridge(): BridgeAddress | null {
  const candidate = (globalThis as { ambientLiveBridge?: Partial<BridgeAddress> }).ambientLiveBridge
  return candidate && typeof candidate.url === 'string' ? { url: candidate.url } : null
}

/** `looking` is on, with no bridge answering yet. */
export type BridgeStatus = 'off' | 'looking' | 'connected'

/** What to run in a terminal so an agent finds the app; the bridge writes the lines. */
export interface AgentCommands {
  claudeCode: string
  codex: string
  antigravity?: string
}

export interface BridgeState {
  status: BridgeStatus
  /** The agents that have come over the bridge, by the names they gave. */
  agents: readonly string[]
  /** Null until the bridge has said what they are. */
  commands: AgentCommands | null
}

const OFF: BridgeState = { status: 'off', agents: [], commands: null }

/** What an agent reads first when it connects: MCP's `instructions`. */
export const BRIDGE_INSTRUCTIONS =
  'Ambient Town is a workstation for ambient music, open on this machine with a person at it. Read get_guide once, then get_state. Every tool does something the person can do by hand, and they see it happen. Check your work by measurement (get_sound, get_mix, listen); where your client passes audio on, render_audio_preview also gives you a short stretch of the mix, of the channel of one sound or of a recording to hear, and what it returns is sent through your client. Put strokes on the field as proposals (propose_strokes): each shows as a ghost stroke the person keeps by painting over it or drops with the eraser, and nothing sounds or is saved until then; list_proposals with waitSec waits for their answer. Paint outright (add_strokes) only when they ask you to.'

/** Every tool as MCP lists one. */
export function bridgeTools() {
  return AGENT_TOOLS.map((tool) => ({
    name: tool.name,
    title: tool.title,
    description: tool.description,
    inputSchema: tool.input,
    annotations: {
      title: tool.title,
      readOnlyHint: tool.readOnly === true,
      destructiveHint: tool.consequential === true,
    },
  }))
}

/** The slice of `EventSource` the link uses. */
export interface BridgeSource {
  readonly readyState: number
  addEventListener(type: string, listener: (event: { data?: unknown }) => void): void
  close(): void
}

export interface BridgeLinkOptions {
  url: string
  /** Read at call time, so a tool acts on the page as it is now. */
  host: () => AgentHost | null
  /** Replaces `new EventSource(url)` (tests). */
  createSource?: (url: string) => BridgeSource
  /** Replaces `fetch` (tests). */
  post?: (url: string, body: unknown) => Promise<unknown>
}

const CLOSED = 2

function parse(data: unknown): Record<string, unknown> | null {
  if (typeof data !== 'string') return null
  try {
    const value: unknown = JSON.parse(data)
    return typeof value === 'object' && value !== null && !Array.isArray(value) ? (value as Record<string, unknown>) : null
  } catch {
    return null
  }
}

function agentNames(value: unknown): string[] {
  if (!Array.isArray(value)) return []
  const names = value.flatMap((agent: unknown) => {
    const name = (agent as { name?: unknown } | null)?.name
    return typeof name === 'string' && name.trim() ? [name.trim()] : []
  })
  return [...new Set(names)]
}

function agentCommands(value: unknown): AgentCommands | null {
  const { claudeCode, codex, antigravity } = (value ?? {}) as Partial<Record<keyof AgentCommands, unknown>>
  if (typeof claudeCode !== 'string' || typeof codex !== 'string') return null
  return typeof antigravity === 'string' ? { claudeCode, codex, antigravity } : { claudeCode, codex }
}

function postJson(url: string, body: unknown): Promise<unknown> {
  return fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
}

/**
 * The page's connection to the bridge. `open` starts looking and keeps
 * looking until `close`: a bridge started later, or restarted, is found.
 */
export class BridgeLink {
  private current: BridgeState = OFF
  private readonly listeners = new Set<() => void>()
  private source: BridgeSource | null = null
  private retry: ReturnType<typeof setTimeout> | null = null
  /** The name the bridge gave this page for the life of one stream. */
  private page: string | null = null
  private readonly url: string
  private readonly host: () => AgentHost | null
  private readonly createSource: (url: string) => BridgeSource
  private readonly post: (url: string, body: unknown) => Promise<unknown>

  constructor(options: BridgeLinkOptions) {
    this.url = options.url.replace(/\/+$/, '')
    this.host = options.host
    this.createSource = options.createSource ?? ((url) => new EventSource(url))
    this.post = options.post ?? postJson
  }

  get state(): BridgeState {
    return this.current
  }

  onChange(listener: () => void): () => void {
    this.listeners.add(listener)
    return () => {
      this.listeners.delete(listener)
    }
  }

  open(): void {
    if (this.current.status !== 'off') return
    this.set({ ...OFF, status: 'looking' })
    this.connect()
  }

  close(): void {
    if (this.retry !== null) clearTimeout(this.retry)
    this.retry = null
    this.source?.close()
    this.source = null
    this.page = null
    this.set(OFF)
  }

  private connect(): void {
    let source: BridgeSource
    try {
      source = this.createSource(`${this.url}/page/events`)
    } catch {
      // No EventSource here, or an address it will not take: nothing to look with.
      return
    }
    this.source = source
    const mine = () => this.source === source
    // Who the bridge last said is there. It may say so again while the hello below is on its way,
    // and that is the newer word: an agent that came just then is named once the page is connected.
    let agents: string[] = []
    source.addEventListener('hello', (event) => {
      const hello = parse(event.data)
      if (!mine() || !hello || typeof hello.page !== 'string') return
      this.page = hello.page
      const page = hello.page
      agents = agentNames(hello.agents)
      void this.post(`${this.url}/page/hello`, { page, tools: bridgeTools(), instructions: BRIDGE_INSTRUCTIONS }).then(
        () => {
          if (!mine() || this.page !== page) return
          this.set({
            status: 'connected',
            agents,
            commands: agentCommands(hello.commands),
          })
        },
        // The stream's own error is on its way and starts the search again.
        () => {},
      )
    })
    source.addEventListener('agents', (event) => {
      const said = parse(event.data)
      if (!mine() || !said) return
      agents = agentNames(said.agents)
      if (this.current.status === 'connected') this.set({ ...this.current, agents })
    })
    source.addEventListener('request', (event) => {
      const request = parse(event.data)
      if (mine() && request) void this.answer(request)
    })
    source.addEventListener('error', () => {
      if (!mine()) return
      this.page = null
      this.set({ ...this.current, status: 'looking', agents: [] })
      // A stream that dropped comes back by itself; one that was refused has to be opened again.
      if (source.readyState !== CLOSED) return
      this.source = null
      this.retry = setTimeout(() => {
        this.retry = null
        if (this.current.status !== 'off') this.connect()
      }, BRIDGE_RETRY_MS)
    })
  }

  private async answer(request: Record<string, unknown>): Promise<void> {
    const page = this.page
    const { id, method } = request
    if (page === null || typeof id !== 'string') return
    const params = (request.params ?? {}) as { name?: unknown; arguments?: unknown; agent?: unknown }
    const outcome =
      method === 'call' && typeof params.name === 'string'
        ? await runTool(
            this.host(),
            params.name,
            params.arguments,
            'bridge',
            typeof params.agent === 'string' && params.agent.trim() ? params.agent.trim() : null,
          )
        : { ok: false as const, error: `Ambient Town does not know the request "${String(method)}".` }
    try {
      await this.post(`${this.url}/page/reply`, { page, id, ...outcome })
    } catch {
      // The bridge went away mid-call: it has already told the agent so.
    }
  }

  private set(next: BridgeState): void {
    this.current = next
    for (const listener of [...this.listeners]) listener()
  }
}
