import { request as httpRequest } from 'node:http'
import { fileURLToPath } from 'node:url'

import { afterEach, describe, expect, it } from 'vitest'

import { NOT_OPEN } from './mcp.mjs'
import { originAllowed, startBridge } from './server.mjs'
import { readState, stateFileOf, writeState } from './state.mjs'
import { TOOLS, harness, rpc, waitFor } from './test-helpers.mjs'

const test = harness()
afterEach(() => test.cleanup())

const initialize = (name = 'Claude Code', id = 1) => ({
  jsonrpc: '2.0',
  id,
  method: 'initialize',
  params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name, version: '2.1' } },
})
const call = (name, args, id = 2) => ({ jsonrpc: '2.0', id, method: 'tools/call', params: { name, arguments: args } })
const list = (id = 3) => ({ jsonrpc: '2.0', id, method: 'tools/list' })

/** A request with headers `fetch` would not send as they are, such as another Host. */
function raw(bridge, { method = 'GET', path = '/mcp', headers = {} }) {
  return new Promise((resolve, reject) => {
    const request = httpRequest({ host: '127.0.0.1', port: bridge.port, method, path, headers }, (response) => {
      response.resume()
      response.on('end', () => resolve(response))
    })
    request.on('error', reject)
    request.end()
  })
}

describe('originAllowed', () => {
  it('lets in the desktop app and the app served on this machine', () => {
    for (const origin of [
      'app://ambient-live',
      'http://localhost',
      'http://localhost:5173',
      'https://localhost:3000',
      'http://127.0.0.1:3000',
      'http://[::1]:8080',
    ]) {
      expect(originAllowed(origin), origin).toBe(true)
    }
  })

  it('keeps everything else out', () => {
    for (const origin of [
      undefined,
      '',
      'null',
      'app://something-else',
      'https://example.com',
      'http://localhost.example.com',
      'http://localhost@example.com',
      'http://127.0.0.1.example.com:3000',
      'http://localhost:5173/path',
      'file://localhost',
      'ws://localhost:5173',
    ]) {
      expect(originAllowed(origin), String(origin)).toBe(false)
    }
  })

  it('lets in an address it is given, and only that one', () => {
    const extra = ['https://someone.github.io']
    expect(originAllowed('https://someone.github.io', extra)).toBe(true)
    expect(originAllowed('https://someone-else.github.io', extra)).toBe(false)
    expect(originAllowed('https://someone.github.io')).toBe(false)
  })
})

describe('starting', () => {
  it('says where it is and writes that down', async () => {
    const stateDir = test.tempDir()
    const bridge = await test.bridge({ stateDir })
    expect(bridge.url).toBe(`http://127.0.0.1:${bridge.port}`)
    expect(bridge.mcpUrl).toBe(`${bridge.url}/mcp`)
    expect(bridge.command).toEqual(['node', fileURLToPath(new URL('./stdio.mjs', import.meta.url))])
    expect(bridge.stateFile).toBe(stateFileOf(stateDir))
    expect(readState(stateDir)).toEqual({ version: 1, port: bridge.port, token: bridge.token })
    expect(bridge.logs).toEqual([`listening on ${bridge.url}`])
  })

  it('keeps its token from one run to the next', async () => {
    const stateDir = test.tempDir()
    const first = await test.bridge({ stateDir })
    await first.close()
    const second = await test.bridge({ stateDir })
    expect(second.token).toBe(first.token)
  })

  it('fails with EADDRINUSE on a port that is taken, and leaves the state alone', async () => {
    const bridge = await test.bridge()
    const stateDir = test.tempDir()
    await expect(startBridge({ port: bridge.port, stateDir })).rejects.toMatchObject({ code: 'EADDRINUSE' })
    expect(readState(stateDir)?.port).toBeUndefined()
  })
})

describe('who may ask', () => {
  it('turns away an agent with no token or the wrong one', async () => {
    const bridge = await test.bridge()
    for (const token of [null, 'wrong', `${bridge.token}0`]) {
      const answer = await rpc(bridge, list(), { token })
      expect(answer.status).toBe(401)
      expect(answer.headers.get('www-authenticate')).toBe('Bearer')
    }
    const wrongScheme = await rpc(bridge, list(), { token: null, headers: { Authorization: `Basic ${bridge.token}` } })
    expect(wrongScheme.status).toBe(401)
    const forget = await fetch(bridge.mcpUrl, { method: 'DELETE' })
    expect(forget.status).toBe(401)
    expect((await rpc(bridge, list())).status).toBe(200)
  })

  it('answers only to its own name', async () => {
    const bridge = await test.bridge()
    const authorization = `Bearer ${bridge.token}`
    for (const host of ['evil.example', `evil.example:${bridge.port}`, '127.0.0.1', `127.0.0.1:${bridge.port + 1}`]) {
      const refused = await raw(bridge, { method: 'POST', headers: { host, authorization } })
      expect(refused.statusCode, host).toBe(403)
      expect((await raw(bridge, { path: '/page/events', headers: { host } })).statusCode, host).toBe(403)
    }
    for (const host of [`127.0.0.1:${bridge.port}`, `localhost:${bridge.port}`, `[::1]:${bridge.port}`]) {
      expect((await raw(bridge, { headers: { host } })).statusCode, host).toBe(405)
    }
  })

  it('turns away a page from somewhere else, on either side', async () => {
    const bridge = await test.bridge()
    const headers = { Origin: 'https://evil.example', 'Content-Type': 'application/json' }
    const events = await fetch(`${bridge.url}/page/events`, { headers })
    expect(events.status).toBe(403)
    expect(events.headers.get('access-control-allow-origin')).toBeNull()
    const hello = await fetch(`${bridge.url}/page/hello`, { method: 'POST', headers, body: '{}' })
    expect(hello.status).toBe(403)
    const preflight = await fetch(`${bridge.url}/page/hello`, { method: 'OPTIONS', headers })
    expect(preflight.status).toBe(403)
    const agent = await rpc(bridge, list(), { headers })
    expect(agent.status).toBe(403)
  })

  it('turns away what a browser fetched for another site without naming it', async () => {
    const bridge = await test.bridge()
    // An <img> or a frame on a page elsewhere: a GET with no Origin, marked as crossing sites.
    for (const site of ['cross-site', 'same-site']) {
      const events = await fetch(`${bridge.url}/page/events`, { headers: { 'Sec-Fetch-Site': site } })
      expect(events.status, site).toBe(403)
    }
    // The address typed into the browser's own bar is nobody else's request.
    const typed = await fetch(`${bridge.url}/mcp`, { headers: { 'Sec-Fetch-Site': 'none' } })
    expect(typed.status).toBe(405)
  })

  it('lets in the origins it was started with', async () => {
    const bridge = await test.bridge({ origins: ['https://someone.github.io'] })
    const page = await test.page(bridge, 'https://someone.github.io')
    expect(page.status).toBe(200)
    expect(page.headers.get('access-control-allow-origin')).toBe('https://someone.github.io')
  })

  it('takes the address of the page for the origin it is on', async () => {
    // What a person copies from the address bar has a path, and a browser names the page without it.
    const bridge = await test.bridge({ origins: ['https://someone.github.io/ambient-live/', 'https://ambient.example/'] })
    for (const origin of ['https://someone.github.io', 'https://ambient.example']) {
      const preflight = await fetch(`${bridge.url}/page/hello`, { method: 'OPTIONS', headers: { Origin: origin } })
      expect(preflight.status, origin).toBe(204)
      expect(preflight.headers.get('access-control-allow-origin')).toBe(origin)
    }
    // Still that origin and no other.
    for (const origin of ['http://someone.github.io', 'https://someone.github.io.example', 'https://github.io']) {
      const preflight = await fetch(`${bridge.url}/page/hello`, { method: 'OPTIONS', headers: { Origin: origin } })
      expect(preflight.status, origin).toBe(403)
    }
  })

  it('lets no page in for an address with a name before an @', async () => {
    // A browser opening such an address lands on the host after the @, which is not the one its text begins with.
    const bridge = await test.bridge({ origins: ['https://ambient.example@other.example/', 'http://localhost:pw@other.example'] })
    for (const origin of ['https://other.example', 'http://other.example', 'https://ambient.example']) {
      const preflight = await fetch(`${bridge.url}/page/hello`, { method: 'OPTIONS', headers: { Origin: origin } })
      expect(preflight.status, origin).toBe(403)
    }
  })

  it('has nothing elsewhere', async () => {
    const bridge = await test.bridge()
    expect((await fetch(`${bridge.url}/`)).status).toBe(404)
    expect((await fetch(`${bridge.url}/page/other`)).status).toBe(404)
    expect((await fetch(`${bridge.url}/mcp/more`)).status).toBe(404)
  })
})

describe('with no page open', () => {
  it('has no tools, and says the app is not open when one is called', async () => {
    const bridge = await test.bridge()
    expect((await rpc(bridge, list())).body).toEqual({ jsonrpc: '2.0', id: 3, result: { tools: [] } })
    const answer = await rpc(bridge, call('set_tempo', { bpm: 90 }))
    expect(answer.status).toBe(200)
    expect(answer.body.result).toEqual({ content: [{ type: 'text', text: NOT_OPEN }], isError: true })
  })

  it('lists the tools the last page had, from the state file', async () => {
    const stateDir = test.tempDir()
    writeState(stateDir, { tools: TOOLS, instructions: 'Ask before you delete.' })
    const bridge = await test.bridge({ stateDir })
    expect((await rpc(bridge, list())).body.result.tools).toEqual(TOOLS)
    expect((await rpc(bridge, initialize())).body.result.instructions).toBe('Ask before you delete.')
    expect((await rpc(bridge, call('set_tempo', { bpm: 90 }))).body.result.isError).toBe(true)
  })

  it('does not ask a page that has not said what it has', async () => {
    const bridge = await test.bridge()
    await test.page(bridge)
    expect((await rpc(bridge, call('set_tempo', {}))).body.result.content[0].text).toBe(NOT_OPEN)
  })
})

describe('an agent and a page', () => {
  it('goes round: hello, initialize, list, call, reply', async () => {
    const stateDir = test.tempDir()
    const bridge = await test.bridge({ stateDir, version: '3' })
    const page = await test.page(bridge)
    expect(page.headers.get('content-type')).toBe('text/event-stream')
    expect(page.headers.get('cache-control')).toBe('no-store')
    expect(page.headers.get('x-accel-buffering')).toBe('no')
    expect(page.hello).toEqual({
      page: 'p1',
      version: '3',
      mcpUrl: bridge.mcpUrl,
      command: bridge.command,
      commands: {
        claudeCode: `claude mcp add --scope user ambient-live -- node ${bridge.command[1]}`,
        codex: `codex mcp add ambient-live -- node ${bridge.command[1]}`,
        antigravity: `agy mcp add ambient-live -- node ${bridge.command[1]}`,
      },
      agents: [],
    })
    // The page is not shown the token, in the lines or anywhere else.
    expect(JSON.stringify(page.hello)).not.toContain(bridge.token)
    expect((await page.sayHello(TOOLS, 'Ask before you delete.')).status).toBe(204)
    expect(readState(stateDir)).toMatchObject({ tools: TOOLS, instructions: 'Ask before you delete.' })

    const started = await rpc(bridge, initialize('Claude Code'))
    expect(started.status).toBe(200)
    expect(started.headers.get('content-type')).toBe('application/json')
    expect(started.headers.get('access-control-allow-origin')).toBeNull()
    const session = started.headers.get('mcp-session-id')
    expect(session).toMatch(/^[0-9a-f-]{36}$/)
    expect(started.body.result).toMatchObject({
      protocolVersion: '2025-06-18',
      serverInfo: { name: 'ambient-live', title: 'Ambient Town', version: '3' },
      instructions: 'Ask before you delete.',
    })
    expect(await page.next('agents')).toEqual({ agents: [{ name: 'Claude Code', version: '2.1' }] })
    expect((await rpc(bridge, { jsonrpc: '2.0', method: 'notifications/initialized' }, { session })).status).toBe(202)

    expect((await rpc(bridge, list(), { session })).body.result.tools).toEqual(TOOLS)

    const [answer, request] = await Promise.all([
      rpc(bridge, call('set_tempo', { bpm: 90 }), { session }),
      page.answerNext(() => ({ ok: true, result: { bpm: 90, was: 120 } })),
    ])
    expect(request).toEqual({
      id: 'r1',
      method: 'call',
      params: { name: 'set_tempo', arguments: { bpm: 90 }, agent: 'Claude Code' },
    })
    expect(answer.body).toEqual({
      jsonrpc: '2.0',
      id: 2,
      result: { content: [{ type: 'text', text: JSON.stringify({ bpm: 90, was: 120 }, null, 1) }], isError: false },
    })

    const [words] = await Promise.all([
      rpc(bridge, call('get_arrangement', {}), { session }),
      page.answerNext(() => ({ ok: true, result: 'Four tracks, eight bars.' })),
    ])
    expect(words.body.result.content[0].text).toBe('Four tracks, eight bars.')

    // Names and who called, never what was passed.
    expect(bridge.logs).toContain('call set_tempo from Claude Code')
    // The first line names the port the bridge was given, which can have a 90 in it by chance.
    expect(bridge.logs.filter((line) => !line.startsWith('listening on')).join('\n')).not.toContain('90')
  })

  it('returns a refused call as an error the model reads', async () => {
    const bridge = await test.bridge()
    const page = await test.page(bridge)
    await page.sayHello(TOOLS)
    const [answer] = await Promise.all([
      rpc(bridge, call('set_tempo', { bpm: 9000 })),
      page.answerNext(() => ({ ok: false, error: 'The tempo goes from 20 to 300.' })),
    ])
    expect(answer.body.result).toEqual({
      content: [{ type: 'text', text: 'The tempo goes from 20 to 300.' }],
      isError: true,
    })
  })

  it('names the agent by its session, else by the header, else not at all', async () => {
    const bridge = await test.bridge()
    const page = await test.page(bridge)
    await page.sayHello(TOOLS)
    const session = (await rpc(bridge, initialize('Codex'))).headers.get('mcp-session-id')
    const asked = async (options) => {
      const [, request] = await Promise.all([
        rpc(bridge, call('get_arrangement', {}), options),
        page.answerNext(() => ({ ok: true, result: 'ok' })),
      ])
      return request.params.agent
    }
    expect(await asked({ session, headers: { 'X-Ambient-Live-Agent': 'someone else' } })).toBe('Codex')
    expect(await asked({ headers: { 'X-Ambient-Live-Agent': 'a script' } })).toBe('a script')
    expect(await asked({})).toBeNull()
  })

  it('answers a batch in order, and nothing to notifications alone', async () => {
    const bridge = await test.bridge()
    const page = await test.page(bridge)
    await page.sayHello(TOOLS)
    const [batch] = await Promise.all([
      rpc(bridge, [
        { jsonrpc: '2.0', id: 'a', method: 'ping' },
        { jsonrpc: '2.0', method: 'notifications/initialized' },
        list('b'),
        call('get_arrangement', {}, 'c'),
        { jsonrpc: '2.0', id: 'd', method: 'no/such' },
      ]),
      page.answerNext(() => ({ ok: true, result: 'Empty.' })),
    ])
    expect(batch.status).toBe(200)
    expect(batch.body.map((answer) => answer.id)).toEqual(['a', 'b', 'c', 'd'])
    expect(batch.body[0].result).toEqual({})
    expect(batch.body[1].result.tools).toEqual(TOOLS)
    expect(batch.body[2].result.content[0].text).toBe('Empty.')
    expect(batch.body[3].error.code).toBe(-32601)

    const notifications = await rpc(bridge, [
      { jsonrpc: '2.0', method: 'notifications/initialized' },
      { jsonrpc: '2.0', method: 'notifications/cancelled', params: { requestId: 'c' } },
    ])
    expect(notifications.status).toBe(202)
    expect(notifications.text).toBe('')
    expect((await rpc(bridge, [])).body.error.code).toBe(-32600)
  })

  it('refuses what is not JSON, and what is too large', async () => {
    const bridge = await test.bridge()
    const garbled = await rpc(bridge, '{"jsonrpc":')
    expect(garbled.status).toBe(400)
    expect(garbled.body).toEqual({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Parse error' } })
    const huge = JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'ping', params: { filler: 'x'.repeat(8 * 1024 * 1024) } })
    expect((await rpc(bridge, huge)).status).toBe(413)
    const page = await test.page(bridge)
    expect((await page.post('/page/hello', { page: page.id, tools: [], filler: 'x'.repeat(8 * 1024 * 1024) })).status).toBe(413)
  })

  it('has no stream for the agent, and forgets a session when told', async () => {
    const bridge = await test.bridge()
    const page = await test.page(bridge)
    const headers = { Authorization: `Bearer ${bridge.token}` }
    const get = await fetch(bridge.mcpUrl, { headers })
    expect(get.status).toBe(405)
    expect(get.headers.get('allow')).toBe('POST, DELETE')

    const first = (await rpc(bridge, initialize('Claude Code'))).headers.get('mcp-session-id')
    const second = (await rpc(bridge, initialize('Codex'))).headers.get('mcp-session-id')
    expect(second).not.toBe(first)
    await page.next('agents')
    expect((await page.next('agents')).agents.map((agent) => agent.name)).toEqual(['Claude Code', 'Codex'])

    const forgotten = await fetch(bridge.mcpUrl, { method: 'DELETE', headers: { ...headers, 'Mcp-Session-Id': first } })
    expect(forgotten.status).toBe(204)
    expect(await page.next('agents')).toEqual({ agents: [{ name: 'Codex', version: '2.1' }] })
    // A page that opens now is told who is there at once.
    expect((await test.page(bridge)).hello.agents).toEqual([{ name: 'Codex', version: '2.1' }])
    // A session is never needed: the one forgotten still gets its answers.
    expect((await rpc(bridge, list(), { session: first })).status).toBe(200)
    expect((await fetch(bridge.mcpUrl, { method: 'DELETE', headers })).status).toBe(204)
  })
})

describe('more than one page, and pages that go', () => {
  it('asks the newest page, and the one before it when that one closes', async () => {
    const stateDir = test.tempDir()
    const bridge = await test.bridge({ stateDir })
    const older = await test.page(bridge)
    await older.sayHello([TOOLS[0]])
    const newer = await test.page(bridge)
    expect(newer.id).toBe('p2')
    // Until the newer page has said what it has, the older one is still the app.
    expect((await rpc(bridge, list())).body.result.tools).toEqual([TOOLS[0]])
    await newer.sayHello(TOOLS)
    expect((await rpc(bridge, list())).body.result.tools).toEqual(TOOLS)

    // The newer page is asked and closes without an answer.
    const failing = rpc(bridge, call('set_tempo', { bpm: 90 }))
    expect((await newer.next('request')).params.name).toBe('set_tempo')
    await newer.close()
    expect((await failing).body.result).toEqual({
      content: [{ type: 'text', text: 'Ambient Town was closed before it answered.' }],
      isError: true,
    })
    await waitFor(() => bridge.logs.includes('page p2 left'))

    // The older page takes over.
    expect((await rpc(bridge, list())).body.result.tools).toEqual([TOOLS[0]])
    const [answer, request] = await Promise.all([
      rpc(bridge, call('set_tempo', { bpm: 100 })),
      older.answerNext(() => ({ ok: true, result: 'Tempo is 100.' })),
    ])
    expect(request.id).toBe('r2')
    expect(answer.body.result.content[0].text).toBe('Tempo is 100.')

    // With every page gone the last list said is still listed, and nothing runs.
    await older.close()
    await waitFor(() => bridge.logs.includes('page p1 left'))
    expect(readState(stateDir).tools).toEqual(TOOLS)
    expect((await rpc(bridge, list())).body.result.tools).toEqual(TOOLS)
    expect((await rpc(bridge, call('set_tempo', { bpm: 90 }))).body.result.content[0].text).toBe(NOT_OPEN)

    // And a bridge started later knows them too.
    await bridge.close()
    const next = await test.bridge({ stateDir })
    expect((await rpc(next, list())).body.result.tools).toEqual(TOOLS)
  })

  it('takes an answer only from the page that was asked', async () => {
    const bridge = await test.bridge()
    const older = await test.page(bridge)
    await older.sayHello(TOOLS)
    const newer = await test.page(bridge)
    await newer.sayHello(TOOLS)
    const pending = rpc(bridge, call('get_arrangement', {}))
    const request = await newer.next('request')
    expect((await older.reply(request.id, { ok: true, result: 'from the wrong page' })).status).toBe(204)
    expect((await newer.reply('r999', { ok: true, result: 'to nobody' })).status).toBe(204)
    expect((await newer.reply(request.id, { ok: true, result: 'from the right page' })).status).toBe(204)
    expect((await pending).body.result.content[0].text).toBe('from the right page')
    // Answered once; a second answer goes nowhere.
    expect((await newer.reply(request.id, { ok: true, result: 'again' })).status).toBe(204)
  })

  it('does not know a page that never connected', async () => {
    const bridge = await test.bridge()
    const page = await test.page(bridge)
    expect((await page.post('/page/reply', { page: 'p9', id: 'r1', ok: true })).status).toBe(404)
    expect((await page.post('/page/hello', { page: 'p9', tools: [] })).status).toBe(404)
    expect((await page.post('/page/hello', { page: page.id })).status).toBe(400)
    expect((await fetch(`${bridge.url}/page/hello`, { method: 'POST', body: 'not json' })).status).toBe(400)
    expect((await fetch(`${bridge.url}/page/hello`)).status).toBe(405)
  })

  it('gives up on a page that does not answer in time', async () => {
    const bridge = await test.bridge({ callTimeoutMs: 40 })
    const page = await test.page(bridge)
    await page.sayHello(TOOLS)
    const answer = await rpc(bridge, call('get_arrangement', {}))
    expect(answer.body.result).toEqual({
      content: [{ type: 'text', text: 'Ambient Town did not answer within 0.04 seconds.' }],
      isError: true,
    })
    // The answer that comes too late is let go.
    const request = await page.next('request')
    expect((await page.reply(request.id, { ok: true, result: 'late' })).status).toBe(204)
  })

  it('keeps the stream and a waiting answer alive', async () => {
    const bridge = await test.bridge({ pingMs: 10 })
    const page = await test.page(bridge)
    await page.sayHello(TOOLS)
    expect(await page.next('comment')).toBe(': ping')
    const [answer] = await Promise.all([
      rpc(bridge, call('get_arrangement', {})),
      page.answerNext(async () => {
        await new Promise((resolve) => setTimeout(resolve, 60))
        return { ok: true, result: 'Worth the wait.' }
      }),
    ])
    // Spaces went out while the page thought; what follows them is the answer.
    expect(answer.status).toBe(200)
    expect(answer.text).toMatch(/^ +\{/)
    expect(answer.body.result.content[0].text).toBe('Worth the wait.')
  })

  it('fails what is waiting when it closes, and closes the streams', async () => {
    const bridge = await test.bridge()
    const page = await test.page(bridge)
    await page.sayHello(TOOLS)
    const waiting = rpc(bridge, call('get_arrangement', {})).catch((error) => error)
    await page.next('request')
    await bridge.close()
    await bridge.close()
    // The agent's connection went with the bridge, or it got the failure just before.
    const outcome = await waiting
    if (!(outcome instanceof Error)) expect(outcome.body.result.isError).toBe(true)
    await expect(fetch(bridge.mcpUrl)).rejects.toThrow()
  })

  it('tells a waiting agent why before its connection goes', async () => {
    for (const pingMs of [15_000, 10]) {
      const bridge = await test.bridge({ pingMs })
      const page = await test.page(bridge)
      await page.sayHello(TOOLS)
      const waiting = rpc(bridge, call('get_arrangement', {})).catch((error) => error)
      await page.next('request')
      // Long enough for the keep-alive to have begun the answer, where there is one that soon.
      await new Promise((resolve) => setTimeout(resolve, 40))
      await bridge.close()
      const outcome = await waiting
      expect(outcome, `pingMs ${pingMs}`).not.toBeInstanceOf(Error)
      expect(outcome.body.result).toEqual({
        content: [{ type: 'text', text: 'Ambient Town was closed before it answered.' }],
        isError: true,
      })
    }
  })

  it('answers the rest of a batch when it closes under its first call, and writes to no stream it has ended', async () => {
    const closed = { content: [{ type: 'text', text: 'Ambient Town was closed before it answered.' }], isError: true }
    const thrown = []
    const caught = (error) => thrown.push(String(error))
    process.on('uncaughtException', caught)
    try {
      // The second message is the one that used to be written to the page's stream after its end:
      // a call as a request, an initialize as the list of agents.
      for (const second of [call('set_tempo', { bpm: 90 }, 8), initialize('Late')]) {
        const bridge = await test.bridge()
        const page = await test.page(bridge)
        await page.sayHello(TOOLS)
        const waiting = rpc(bridge, [call('get_arrangement', {}, 7), second]).catch((error) => error)
        await page.next('request')
        await bridge.close()
        const outcome = await waiting
        expect(outcome).not.toBeInstanceOf(Error)
        expect(outcome.body.map((answer) => answer.id)).toEqual([7, second.id])
        expect(outcome.body[0].result).toEqual(closed)
        if (second.method === 'tools/call') expect(outcome.body[1].result).toEqual(closed)
        else expect(outcome.body[1].result.serverInfo.name).toBe('ambient-live')
      }
      // A write after the end is thrown a tick later, with nobody to catch it.
      await new Promise((resolve) => setTimeout(resolve, 50))
      expect(thrown).toEqual([])
    } finally {
      process.off('uncaughtException', caught)
    }
  })
})

describe('a page on another origin', () => {
  it('is answered with the headers a browser asks for', async () => {
    const bridge = await test.bridge()
    const origin = 'http://localhost:5173'
    const preflight = await fetch(`${bridge.url}/page/hello`, {
      method: 'OPTIONS',
      headers: {
        Origin: origin,
        'Access-Control-Request-Method': 'POST',
        'Access-Control-Request-Headers': 'content-type',
        'Access-Control-Request-Private-Network': 'true',
      },
    })
    expect(preflight.status).toBe(204)
    expect(Object.fromEntries(preflight.headers)).toMatchObject({
      'access-control-allow-origin': origin,
      vary: 'Origin',
      'cross-origin-resource-policy': 'cross-origin',
      'access-control-allow-methods': 'GET, POST, OPTIONS',
      'access-control-allow-headers': 'content-type',
      'access-control-max-age': '600',
      'access-control-allow-private-network': 'true',
    })
    const plain = await fetch(`${bridge.url}/page/reply`, { method: 'OPTIONS', headers: { Origin: origin } })
    expect(plain.headers.get('access-control-allow-private-network')).toBeNull()

    const page = await test.page(bridge, origin)
    expect(page.headers.get('access-control-allow-origin')).toBe(origin)
    expect(page.headers.get('cross-origin-resource-policy')).toBe('cross-origin')
    const hello = await page.sayHello(TOOLS)
    expect(hello.status).toBe(204)
    expect(hello.headers.get('access-control-allow-origin')).toBe(origin)
    expect(hello.headers.get('vary')).toBe('Origin')
    // Refusals too, or the page could not read why.
    const unknown = await page.post('/page/reply', { page: 'p9', id: 'r1', ok: true })
    expect(unknown.headers.get('access-control-allow-origin')).toBe(origin)
  })

  it('is the desktop app, or a local program that names no origin', async () => {
    const bridge = await test.bridge()
    const desktop = await test.page(bridge, 'app://ambient-live')
    expect(desktop.headers.get('access-control-allow-origin')).toBe('app://ambient-live')
    const program = await test.page(bridge, null)
    expect(program.status).toBe(200)
    expect(program.headers.get('access-control-allow-origin')).toBeNull()
    expect((await program.sayHello(TOOLS)).status).toBe(204)
  })
})
