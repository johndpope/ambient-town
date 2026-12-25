// The bridge: a small HTTP server on this machine that stands between an
// outside agent (Claude Code, Codex) and the Ambient Town page. The agent
// speaks MCP to /mcp and shows a token; the page keeps a stream open on
// /page/events, says which tools it has, and is sent each call to run.
//
//   agent  --POST /mcp (MCP, bearer token)-->  bridge  --event: request-->  page
//   agent  <-------------result--------------  bridge  <--POST /page/reply--  page
//
// The page needs no token: a browser says which site a request comes from, and
// only the app's own addresses are let in. The desktop app starts one of these
// itself; `npm run bridge` (cli.mjs) starts one for the app in a browser tab.

import { randomUUID, timingSafeEqual } from 'node:crypto'
import { createServer } from 'node:http'
import { fileURLToPath } from 'node:url'

import { agentCommands } from './commands.mjs'
import { NOT_OPEN, createMcp, rpcError } from './mcp.mjs'
import { ensureToken, readState, stateFileOf, writeState } from './state.mjs'

export { agentCommands }

/** The stdio server an agent is given as a command. */
const STDIO = fileURLToPath(new URL('./stdio.mjs', import.meta.url))
/** The desktop app's page. */
const APP_ORIGIN = 'app://ambient-live'
const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]'])
/** The largest JSON body read; a tool list or a rendered result is far below it. */
const MAX_BODY = 8 * 1024 * 1024
const CLOSED = 'Ambient Town was closed before it answered.'

const isObject = (value) => typeof value === 'object' && value !== null && !Array.isArray(value)
const span = (ms) => (ms >= 120_000 ? `${Math.round(ms / 60_000)} minutes` : `${ms / 1000} seconds`)

/**
 * Whether a page at `origin` may talk to the bridge: the desktop app, the app
 * served on this machine (any port), or an address in `extra` (a hosted copy).
 */
export function originAllowed(origin, extra = []) {
  if (typeof origin !== 'string') return false
  if (origin === APP_ORIGIN || extra.includes(origin)) return true
  let url
  try {
    url = new URL(origin)
  } catch {
    return false
  }
  // An origin is a scheme, a host and a port and nothing else, which keeps
  // "http://localhost@elsewhere.example" and its kind out.
  return (
    (url.protocol === 'http:' || url.protocol === 'https:') &&
    LOCAL_HOSTS.has(url.hostname) &&
    url.origin === origin
  )
}

/**
 * An address of the app as a browser names the page on it: a scheme, a host and
 * a port. What a person copies from the address bar has a path or at least a
 * closing slash (`https://someone.github.io/ambient-live/`), and no page would
 * ever be let in under that. What is no address stays as it was given, and so
 * lets no page in.
 */
function originOf(address) {
  try {
    const { origin, username, password } = new URL(address)
    // A name before an @ is not part of where a page is: `https://app.example@other.example/`
    // is a page on other.example, which is not what its text says. It stays as given too.
    return origin === 'null' || username || password ? address : origin
  } catch {
    return address
  }
}

/** The body as text, or null when it is larger than the bridge reads. */
function readBody(request) {
  return new Promise((resolve, reject) => {
    let chunks = []
    let size = 0
    request.on('data', (chunk) => {
      size += chunk.length
      // What is too large is read to its end and dropped: a client still
      // sending would not see an answer given before it is done.
      if (size > MAX_BODY) chunks = []
      else chunks.push(chunk)
    })
    request.on('end', () => resolve(size > MAX_BODY ? null : Buffer.concat(chunks).toString('utf8')))
    request.on('error', reject)
  })
}

function plain(response, status, message, headers = {}) {
  response.writeHead(status, { ...headers, 'Content-Type': 'text/plain; charset=utf-8' })
  response.end(`${message}\n`)
}

function json(response, status, value) {
  response.writeHead(status, { 'Content-Type': 'application/json' })
  response.end(JSON.stringify(value))
}

/**
 * Starts the bridge. Resolves `{ url, mcpUrl, port, token, command, stateFile,
 * close() }` once it listens; rejects with the listen error (`EADDRINUSE` when
 * another bridge has the port).
 *
 *   port            47447, or AMBIENT_LIVE_BRIDGE_PORT; 0 takes a free one
 *   stateDir        where bridge.json is kept (see state.mjs)
 *   origins         addresses of the app besides this machine's and the desktop app's
 *   log             given one short line per event; never a tool's arguments
 *   callTimeoutMs   how long the page has to answer a call
 *   pingMs          how often an open stream or a waiting answer is kept alive
 *   version         reported to the agent and the page
 *   stdio           the stdio server's file, when it is not the one beside this file
 *                   (a packaged app keeps it where `node` can read it)
 */
export function startBridge(options = {}) {
  const {
    port = Number(process.env.AMBIENT_LIVE_BRIDGE_PORT) || 47447,
    stateDir,
    origins = [],
    log = () => {},
    callTimeoutMs = 15 * 60_000,
    pingMs = 15_000,
    version = '1',
    stdio = STDIO,
  } = options

  return new Promise((resolve, reject) => {
    const token = ensureToken(stateDir)
    const expected = Buffer.from(token)
    const allowed = origins.map(originOf)
    const command = ['node', stdio]
    // Set once the port is known.
    let url = ''
    let mcpUrl = ''
    let hosts = new Set()

    /** Open page streams, oldest first: `{ id, response, tools, instructions }`, `tools` null until hello. */
    const pages = []
    let pageCount = 0
    /** Calls the page has not answered: request id to `{ page, resolve, timer }`. */
    const pending = new Map()
    let requestCount = 0
    /** MCP sessions: session id to `{ name, version }` of the agent. */
    const sessions = new Map()
    /** The close under way, once asked for: from then on no page is asked anything. */
    let closing = null
    // What the last page said it has, for when none is open.
    const stored = readState(stateDir)
    let cache = {
      tools: Array.isArray(stored?.tools) ? stored.tools : [],
      instructions: typeof stored?.instructions === 'string' ? stored.instructions : undefined,
    }

    /** The page that is asked: the newest one that has said what it has. */
    const currentPage = () => pages.findLast((page) => page.tools !== null)
    const agents = () => [...sessions.values()]

    function emit(page, event, data) {
      // A stream this bridge has ended is still in the list until its connection goes, and a
      // write to it is an error thrown a tick later with nobody to catch it.
      if (page.response.writableEnded) return
      page.response.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`)
    }

    function tellAgents() {
      for (const page of pages) emit(page, 'agents', { agents: agents() })
    }

    function settle(id, outcome) {
      const entry = pending.get(id)
      if (!entry) return
      pending.delete(id)
      clearTimeout(entry.timer)
      entry.resolve(outcome)
    }

    const mcp = createMcp({
      version,
      backend: {
        tools: () => currentPage()?.tools ?? cache.tools,
        instructions: () => (currentPage() ?? cache).instructions,
        onInitialize(clientInfo, context) {
          // A client that starts over is one agent, not two.
          if (context.sessionId) sessions.delete(context.sessionId)
          const name = typeof clientInfo.name === 'string' ? clientInfo.name : (context.clientName ?? null)
          const sessionId = randomUUID()
          sessions.set(sessionId, {
            name,
            version: typeof clientInfo.version === 'string' ? clientInfo.version : null,
          })
          log(`agent connected: ${name ?? 'unnamed'}`)
          tellAgents()
          return sessionId
        },
        call(name, args, context) {
          // An agent whose initialize this bridge never heard (it started while the app was closed,
          // or the bridge has started again since) says who it is in a header: it is connected too.
          if (!sessions.has(context.sessionId) && typeof context.clientName === 'string') {
            context.sessionId ??= randomUUID()
            sessions.set(context.sessionId, { name: context.clientName, version: null })
            log(`agent connected: ${context.clientName}`)
            tellAgents()
          }
          const agent = sessions.get(context.sessionId)?.name ?? context.clientName ?? null
          log(`call ${name} from ${agent ?? 'an unnamed agent'}`)
          // The rest of a batch whose first call the close has just answered: no page is asked now.
          if (closing) return { ok: false, error: CLOSED }
          const page = currentPage()
          if (!page) return { ok: false, error: NOT_OPEN }
          const id = `r${++requestCount}`
          return new Promise((answered) => {
            const timer = setTimeout(
              () => settle(id, { ok: false, error: `Ambient Town did not answer within ${span(callTimeoutMs)}.` }),
              callTimeoutMs,
            )
            timer.unref()
            pending.set(id, { page, resolve: answered, timer })
            emit(page, 'request', { id, method: 'call', params: { name, arguments: args, agent } })
          })
        },
      },
    })

    function authorized(request) {
      const given = Buffer.from(/^Bearer (.+)$/i.exec(request.headers.authorization ?? '')?.[1] ?? '')
      return given.length === expected.length && timingSafeEqual(given, expected)
    }

    async function onMcp(request, response) {
      // There is no stream from the bridge to the agent to open with a GET.
      if (request.method !== 'POST' && request.method !== 'DELETE') {
        return plain(response, 405, 'The bridge answers POST and DELETE here.', { Allow: 'POST, DELETE' })
      }
      if (!authorized(request)) {
        return plain(response, 401, 'The bridge needs its token: Authorization: Bearer <token>.', {
          'WWW-Authenticate': 'Bearer',
        })
      }
      const given = request.headers['mcp-session-id']
      if (request.method === 'DELETE') {
        if (sessions.delete(given)) tellAgents()
        response.writeHead(204)
        return response.end()
      }

      const body = await readBody(request)
      if (body === null) return plain(response, 413, 'The bridge reads at most 8 MB.')
      let messages
      try {
        messages = JSON.parse(body)
      } catch {
        return json(response, 400, rpcError(null, -32700, 'Parse error'))
      }
      const batch = Array.isArray(messages)
      if (batch && messages.length === 0) return json(response, 200, rpcError(null, -32600, 'Invalid Request'))

      response.setHeader('Content-Type', 'application/json')
      // A call can wait minutes for the page, and an HTTP client gives up on a
      // server that stays silent that long (fetch in Node: five minutes without
      // headers). So a slow answer begins with its status and then a space now
      // and then; spaces in front of a JSON body are still JSON.
      const keepAlive = setInterval(() => {
        if (!response.headersSent) response.writeHead(200)
        response.write(' ')
      }, pingMs)
      response.on('close', () => clearInterval(keepAlive))

      const context = { sessionId: given, clientName: request.headers['x-ambient-live-agent'] }
      const answers = []
      try {
        for (const message of batch ? messages : [messages]) {
          const answering = mcp.handle(message, context)
          // `initialize` made a session, or a first call did; the agent is told which in a header.
          // Either makes it before it waits for anything, and it is said before the wait too: the
          // headers of a call that waits long are sent by the keep-alive.
          if (context.sessionId !== given && !response.headersSent) {
            response.setHeader('Mcp-Session-Id', context.sessionId)
          }
          const answer = await answering
          if (answer) answers.push(answer)
        }
      } finally {
        clearInterval(keepAlive)
      }
      // Notifications only: accepted, and nothing to say.
      if (answers.length === 0) {
        if (!response.headersSent) {
          response.removeHeader('Content-Type')
          response.writeHead(202)
        }
        return response.end()
      }
      if (!response.headersSent) response.writeHead(200)
      response.end(JSON.stringify(batch ? answers : answers[0]))
    }

    function openStream(request, response) {
      const page = { id: `p${++pageCount}`, response, tools: null, instructions: undefined }
      response.writeHead(200, {
        'Content-Type': 'text/event-stream',
        'Cache-Control': 'no-store',
        'X-Accel-Buffering': 'no',
      })
      response.flushHeaders()
      request.socket.setNoDelay(true)
      pages.push(page)
      // The lines that connect an agent, for the app's settings to offer; the token stays here.
      const { claudeCode, codex, antigravity } = agentCommands({ command, mcpUrl, token })
      emit(page, 'hello', { page: page.id, version, mcpUrl, command, commands: { claudeCode, codex, antigravity }, agents: agents() })
      log(`page ${page.id} connected`)
      response.on('close', () => {
        pages.splice(pages.indexOf(page), 1)
        for (const [id, entry] of [...pending]) {
          if (entry.page === page) settle(id, { ok: false, error: CLOSED })
        }
        log(`page ${page.id} left`)
      })
    }

    function onHello(page, body, response) {
      if (!Array.isArray(body.tools)) return plain(response, 400, 'hello needs "tools", a list.')
      page.tools = body.tools.filter((tool) => isObject(tool) && typeof tool.name === 'string')
      page.instructions = typeof body.instructions === 'string' ? body.instructions : undefined
      cache = { tools: page.tools, instructions: page.instructions }
      try {
        // Kept for the next time no page is open: an agent can still see what the app does.
        writeState(stateDir, cache)
      } catch (error) {
        log(`the tool list was not saved: ${error instanceof Error ? error.message : String(error)}`)
      }
      response.writeHead(204)
      response.end()
    }

    function onReply(page, body, response) {
      // Only the page that was asked answers; an id nobody waits for is let go.
      if (pending.get(body.id)?.page === page) {
        settle(
          body.id,
          body.ok === true
            ? { ok: true, result: body.result }
            : { ok: false, error: typeof body.error === 'string' ? body.error : 'Ambient Town refused without saying why.' },
        )
      }
      response.writeHead(204)
      response.end()
    }

    async function onPage(request, response, pathname) {
      const { origin } = request.headers
      if (origin) {
        // The page is on another origin (and the desktop app's is cross-origin
        // isolated), so every answer says it is meant for it.
        response.setHeader('Access-Control-Allow-Origin', origin)
        response.setHeader('Vary', 'Origin')
        response.setHeader('Cross-Origin-Resource-Policy', 'cross-origin')
      }
      if (request.method === 'OPTIONS') {
        response.writeHead(204, {
          'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
          'Access-Control-Allow-Headers': 'content-type',
          'Access-Control-Max-Age': '600',
          // Chrome asks before a public page reaches into this machine.
          ...(request.headers['access-control-request-private-network']
            ? { 'Access-Control-Allow-Private-Network': 'true' }
            : {}),
        })
        return response.end()
      }
      if (pathname === '/page/events') {
        if (request.method === 'GET') return openStream(request, response)
        return plain(response, 405, 'The stream is opened with GET.', { Allow: 'GET, OPTIONS' })
      }
      const handler = { '/page/hello': onHello, '/page/reply': onReply }[pathname]
      if (!handler) return plain(response, 404, 'Not found')
      if (request.method !== 'POST') return plain(response, 405, 'This takes a POST.', { Allow: 'POST, OPTIONS' })
      const text = await readBody(request)
      if (text === null) return plain(response, 413, 'The bridge reads at most 8 MB.')
      let body
      try {
        body = JSON.parse(text)
      } catch {
        body = null
      }
      if (!isObject(body)) return plain(response, 400, 'The body is a JSON object.')
      const page = pages.find((open) => open.id === body.page)
      if (!page) return plain(response, 404, 'No such page is connected.')
      return handler(page, body, response)
    }

    async function onRequest(request, response) {
      // A page elsewhere that points a name of its own at 127.0.0.1 still sends that name here.
      if (!hosts.has((request.headers.host ?? '').toLowerCase())) {
        return plain(response, 403, 'The bridge answers to 127.0.0.1 only.')
      }
      const { origin } = request.headers
      if (origin !== undefined && !originAllowed(origin, allowed)) {
        return plain(response, 403, 'This page may not use the bridge. Start it with --origin and the address of the page.')
      }
      // A browser leaves the origin off a plain GET made for another site (an
      // image, a frame) but still says the request crossed sites. Nothing here is for those.
      const site = request.headers['sec-fetch-site']
      if (origin === undefined && site !== undefined && site !== 'same-origin' && site !== 'none') {
        return plain(response, 403, 'This page may not use the bridge.')
      }
      const pathname = (request.url ?? '').split('?')[0]
      if (pathname === '/mcp') return onMcp(request, response)
      if (pathname.startsWith('/page/')) return onPage(request, response, pathname)
      return plain(response, 404, 'Not found')
    }

    const server = createServer((request, response) => {
      onRequest(request, response).catch((error) => {
        // A client that went away mid-request, mostly; there is nobody left to tell.
        if (!response.headersSent) plain(response, 500, error instanceof Error ? error.message : String(error))
        else response.end()
      })
    })

    // Comment lines mean nothing to the page; they keep the stream from looking dead.
    const pinger = setInterval(() => {
      for (const page of pages) page.response.write(': ping\n\n')
    }, pingMs)
    pinger.unref()

    function close() {
      closing ??= new Promise((closed) => {
        clearInterval(pinger)
        for (const id of [...pending.keys()]) settle(id, { ok: false, error: CLOSED })
        for (const page of [...pages]) page.response.end()
        server.close(() => closed())
        // The streams, and whatever an agent keeps open, would hold it up otherwise. Not in the
        // same breath, though: what was just settled is written to its agent by promises that
        // have yet to run, and a connection closed before them takes the answer with it. A tick
        // queued from among them runs after the last of them and before anything new comes in.
        queueMicrotask(() => process.nextTick(() => server.closeAllConnections()))
      })
      return closing
    }

    server.once('error', (error) => {
      clearInterval(pinger)
      reject(error)
    })
    server.listen(port, '127.0.0.1', () => {
      const listening = server.address().port
      url = `http://127.0.0.1:${listening}`
      mcpUrl = `${url}/mcp`
      hosts = new Set([`127.0.0.1:${listening}`, `localhost:${listening}`, `[::1]:${listening}`])
      try {
        // Only now: a bridge that did not get the port must not point agents away from the one that has it.
        writeState(stateDir, { port: listening, token })
      } catch (error) {
        void close()
        reject(error)
        return
      }
      log(`listening on ${url}`)
      resolve({ url, mcpUrl, port: listening, token, command, stateFile: stateFileOf(stateDir), close })
    })
  })
}
