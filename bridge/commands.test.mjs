import { describe, expect, it } from 'vitest'

import { agentCommands } from './commands.mjs'
import * as server from './server.mjs'

describe('agentCommands', () => {
  it('is what a person pastes to connect each agent', () => {
    expect(
      agentCommands({
        command: ['node', '/home/me/ambient-live/bridge/stdio.mjs'],
        mcpUrl: 'http://127.0.0.1:47447/mcp',
        token: 'abc123',
      }),
    ).toEqual({
      claudeCode: 'claude mcp add --scope user ambient-live -- node /home/me/ambient-live/bridge/stdio.mjs',
      codex: 'codex mcp add ambient-live -- node /home/me/ambient-live/bridge/stdio.mjs',
      antigravity: 'agy mcp add ambient-live -- node /home/me/ambient-live/bridge/stdio.mjs',
      http: 'http://127.0.0.1:47447/mcp  with the header  Authorization: Bearer abc123',
    })
  })

  it('quotes a path with spaces in it', () => {
    const { claudeCode, codex, antigravity } = agentCommands({
      command: ['node', '/Users/me/My Music/ambient-live/bridge/stdio.mjs'],
      mcpUrl: 'http://127.0.0.1:1/mcp',
      token: 't',
    })
    expect(claudeCode).toBe('claude mcp add --scope user ambient-live -- node "/Users/me/My Music/ambient-live/bridge/stdio.mjs"')
    expect(codex).toBe('codex mcp add ambient-live -- node "/Users/me/My Music/ambient-live/bridge/stdio.mjs"')
    expect(antigravity).toBe('agy mcp add ambient-live -- node "/Users/me/My Music/ambient-live/bridge/stdio.mjs"')
  })

  it('quotes what a shell would read its own way', () => {
    const { codex } = agentCommands({ command: ['node', '/tmp/$HOME/it\'s/stdio.mjs'], mcpUrl: 'http://127.0.0.1:1/mcp', token: 't' })
    expect(codex).toBe('codex mcp add ambient-live -- node "/tmp/\\$HOME/it\'s/stdio.mjs"')
  })

  it('is also there beside startBridge', () => {
    expect(server.agentCommands).toBe(agentCommands)
  })
})
