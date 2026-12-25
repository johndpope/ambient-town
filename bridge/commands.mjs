// How an agent is connected to the bridge, as the lines a person pastes into
// a terminal. One place, so `npm run bridge` and the app's settings say the same.

/**
 * A path with a space, or anything else a shell reads its own way, is one
 * argument only inside quotes. On Windows a backslash is the path's own.
 */
function quoted(part) {
  if (process.platform === 'win32') return /\s/.test(part) ? `"${part}"` : part
  return /[\s"'\\$`]/.test(part) ? `"${part.replace(/(["\\$`])/g, '\\$1')}"` : part
}

/**
 * The ways to connect an agent: `command` is the stdio server as an argument
 * list (`['node', '/…/bridge/stdio.mjs']`), `mcpUrl` and `token` the same
 * bridge over HTTP.
 */
export function agentCommands({ command, mcpUrl, token }) {
  const line = command.map(quoted).join(' ')
  return {
    // For every folder, not only the one the line is run in.
    claudeCode: `claude mcp add --scope user ambient-live -- ${line}`,
    codex: `codex mcp add ambient-live -- ${line}`,
    antigravity: `agy mcp add ambient-live -- ${line}`,
    http: `${mcpUrl}  with the header  Authorization: Bearer ${token}`,
  }
}
