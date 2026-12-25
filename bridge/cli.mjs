#!/usr/bin/env node
// `npm run bridge`: the bridge for the app in a browser tab, where nothing
// else would start one. (The desktop app runs its own.) It prints how to
// connect an agent, then one line for each thing that happens.
//
//   npm run bridge -- --port 47447 --origin https://someone.github.io --home ~/.ambient-live

import { parseArgs } from 'node:util'

import { agentCommands } from './commands.mjs'
import { startBridge } from './server.mjs'

const HELP = `Usage: npm run bridge -- [options]

Lets an outside agent (Claude Code, Codex) use Ambient Town open in a browser.

  --port <n>         the port to listen on (default 47447, or AMBIENT_LIVE_BRIDGE_PORT)
  --origin <origin>  an address the app is served from besides this machine,
                     such as https://someone.github.io; may be given more than once
  --home <dir>       where the bridge keeps its token (default ~/.ambient-live,
                     or AMBIENT_LIVE_HOME)
  --help             this
`

function fail(message) {
  console.error(message)
  process.exit(1)
}

let flags
try {
  flags = parseArgs({
    options: {
      port: { type: 'string' },
      origin: { type: 'string', multiple: true },
      home: { type: 'string' },
      help: { type: 'boolean', short: 'h' },
    },
  }).values
} catch (error) {
  fail(`${error.message}\n\n${HELP}`)
}

if (flags.help) {
  process.stdout.write(HELP)
  process.exit(0)
}

const port = flags.port === undefined ? undefined : Number(flags.port)
if (port !== undefined && !(Number.isInteger(port) && port >= 0 && port <= 65535)) {
  fail(`--port takes a number from 0 to 65535, not "${flags.port}".`)
}

// The banner says where it listens; lines from before it would only say so twice.
let announced = false
const log = (line) => {
  if (announced) console.log(`${new Date().toTimeString().slice(0, 8)}  ${line}`)
}

let bridge
try {
  bridge = await startBridge({ port, stateDir: flags.home, origins: flags.origin ?? [], log })
} catch (error) {
  if (error?.code === 'EADDRINUSE') {
    fail(
      `A bridge is already running on port ${error.port}: the desktop app may be open. ` +
        'An agent connected the same way reaches that one, so there is nothing more to start.',
    )
  }
  fail(`The bridge did not start: ${error instanceof Error ? error.message : String(error)}`)
}

const commands = agentCommands(bridge)
console.log(`Ambient Town bridge on ${bridge.url}

In the app: Settings, Outside agent, On. (The desktop app runs its own bridge and needs none of this.)

Connect an agent:
  Claude Code   ${commands.claudeCode}
  Codex         ${commands.codex}
  Antigravity   ${commands.antigravity}
  Over HTTP     ${commands.http}
`)
announced = true

for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, () => {
    void bridge.close().then(() => process.exit(0))
  })
}
