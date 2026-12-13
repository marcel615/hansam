import { CliFailure, runJsonLines } from './cli-process.mjs';
import { claudeUsage } from './cli-usage.mjs';

export const claudeStreamArgs = [
  '-p', '--input-format', 'stream-json', '--output-format', 'stream-json', '--verbose',
];

// Read-only permission rule for one directory tree (rule paths are POSIX-style: `//c/Users/x/**` on Windows).
export function installReadRule(installRoot) {
  const path = installRoot.replaceAll('\\', '/').replace(/^([A-Za-z]):\//, (_, drive) => '/' + drive.toLowerCase() + '/');
  if (!path.startsWith('/') || /[*?[\]{}!#]/.test(path)) {
    throw new CliFailure('input', 'The installation path cannot be used in a Read permission rule.');
  }
  return 'Read(/' + path.replace(/\/$/, '') + '/**)';
}

const request = (subtype) => ({ type: 'control_request', request_id: subtype, request: { subtype } });
const normalizeMode = (mode) => mode === 'manual' ? 'default' : mode;

export async function runClaudeSession(executable, args, {
  cwd, env, sessionId, permissionMode, model, prompt, isolated = false, onStart, includeUsage = false,
}, run = runJsonLines) {
  let awaiting = 'initialize';
  let resolvedModel = model;
  let initialized;
  let assistantModel;
  let result;

  function consumeControl(response, { send, end }) {
    if (!awaiting || response?.request_id !== awaiting || response.subtype !== 'success' || !response.response) {
      throw new CliFailure('initialization', 'Claude did not confirm the requested startup checks.');
    }
    const value = response.response;
    if (awaiting === 'initialize') {
      if (permissionMode && normalizeMode(value.current_permission_mode) !== normalizeMode(permissionMode)) {
        throw new CliFailure('initialization', 'Claude did not apply the requested permission mode.');
      }
      resolvedModel = value.models?.find((option) => option.value === model)?.resolvedModel ?? model;
      if (isolated) {
        awaiting = 'get_settings';
        send(request(awaiting));
        return;
      }
    } else if (awaiting === 'get_settings') {
      const sources = value.sources;
      // Managed hooks and plugins can survive flag-level settings. Confirm this session has none.
      if (!Array.isArray(sources) || !sources.some(({ source }) => source === 'flagSettings')
          || sources.some(({ source }) => source !== 'flagSettings')
          || value.effective?.disableAllHooks !== true || value.served_settings_state !== 'ineligible') {
        throw new CliFailure('permissions', 'Claude managed settings or hooks could not be ruled out.');
      }
      awaiting = 'mcp_status';
      send(request(awaiting));
      return;
    } else if (!Array.isArray(value.mcpServers) || value.mcpServers.length !== 0) {
      throw new CliFailure('permissions', 'Claude reported an MCP server or an unrecognized MCP status.');
    }

    awaiting = null;
    send({
      type: 'user', session_id: sessionId, parent_tool_use_id: null,
      message: { role: 'user', content: prompt },
    });
    end();
  }

  await run(executable, [...claudeStreamArgs, '--session-id', sessionId, ...args], {
    cwd, env,
    begin: ({ send }) => send(request(awaiting)),
    onEvent(event, io) {
      if (event.type === 'control_response') {
        consumeControl(event.response, io);
      } else if (event.type === 'system' && event.subtype === 'init') {
        if (awaiting || initialized || event.session_id !== sessionId
            || (permissionMode && normalizeMode(event.permissionMode) !== normalizeMode(permissionMode))
            || (resolvedModel && event.model !== resolvedModel && event.model !== model)) {
          throw new CliFailure('initialization', 'Claude session ID, permission mode or model did not match the launch.');
        }
        if (isolated && (!Array.isArray(event.mcp_servers) || event.mcp_servers.length !== 0
            || !Array.isArray(event.tools) || !event.tools.includes('Read')
            || event.tools.some((tool) => !['Read', 'Grep', 'Glob', 'EndConversation'].includes(tool)))) {
          throw new CliFailure('permissions', 'Claude reported an unexpected tool or MCP connection.');
        }
        initialized = event;
        io.ready();
        onStart?.(event);
      } else if (event.type === 'assistant' && typeof event.message?.model === 'string') {
        assistantModel = event.message.model;
      } else if (event.type === 'result') {
        result = event;
      }
    },
  });

  if (!initialized) throw new CliFailure('initialization', 'Claude did not provide a valid init event.');
  if (result?.session_id !== sessionId || result.is_error !== false || result.subtype !== 'success'
      || typeof result.result !== 'string' || !result.result.trim()) {
    throw new CliFailure('result', 'Claude exited without a successful final result for this session.');
  }
  return {
    model: assistantModel ?? initialized.model ?? null,
    summary: result.result,
    ...(includeUsage ? { usage: claudeUsage(result) } : {}),
    permissionDenials: Array.isArray(result.permission_denials) ? result.permission_denials.length : null,
    // Tool names only: the denied commands and their arguments stay in the session transcript.
    deniedTools: Array.isArray(result.permission_denials)
      ? [...new Set(result.permission_denials.map((denial) => denial?.tool_name).filter((name) => typeof name === 'string'))] : null,
  };
}
