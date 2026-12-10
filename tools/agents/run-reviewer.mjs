import { spawnSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { readFileSync, realpathSync, statSync } from 'node:fs';
import { isAbsolute, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { CliFailure, resolveCli, runJsonLines } from '../cli-process.mjs';
import { runClaudeSession } from '../claude-session.mjs';
import { isMapping, reviewerConfig } from './read-agent-config.mjs';

const installRoot = realpathSync.native(fileURLToPath(new URL('../../', import.meta.url)));
const sha = (value) => typeof value === 'string' && /^(?:[a-f0-9]{40}|[a-f0-9]{64})$/i.test(value);

function codexCheck(executable, args, cwd) {
  const result = spawnSync(executable, args, { cwd, windowsHide: true, encoding: 'utf8',
    timeout: 20_000, maxBuffer: 1_048_576, stdio: ['ignore', 'pipe', 'ignore'] });
  if (result.status !== 0 || result.error) {
    throw new CliFailure('permissions', 'Codex read-only sandbox or MCP configuration check failed.');
  }
  return result.stdout;
}

function codexServers(executable, options) {
  const raw = codexCheck(executable, [...options, 'mcp', 'list', '--json'], installRoot);
  try {
    const servers = JSON.parse(raw);
    if (Array.isArray(servers) && servers.every((server) => typeof server?.enabled === 'boolean')) return servers;
  } catch {
    // A different CLI schema cannot confirm isolation.
  }
  throw new CliFailure('permissions', 'Unexpected Codex MCP status format.');
}

function disabledServer(server) {
  if (typeof server.name !== 'string' || !/^[\w-]+$/.test(server.name)) {
    throw new CliFailure('permissions', 'Codex reported an unsupported MCP server name.');
  }
  // Disabled entries need a transport even if exec ignores the user configuration.
  const transport = {
    stdio: "command='hansam-disabled-mcp-server'",
    streamable_http: "url='http://127.0.0.1:1'",
  };
  if (!Object.hasOwn(transport, server.transport?.type)) {
    throw new CliFailure('permissions', 'Codex reported an unsupported MCP transport.');
  }
  return ['-c', 'mcp_servers.' + server.name + '={enabled=false,' + transport[server.transport.type] + '}'];
}

// Codex runs the Reviewer's commands through a PowerShell tool on Windows, starting in the installation. Probe that
// same shell and working directory: the role document by relative path, the project by absolute path.
const probeShells = process.platform === 'win32' ? ['pwsh.exe', 'powershell.exe'] : ['/bin/sh'];

function probeCommand(shell, project) {
  if (process.platform !== 'win32') {
    return [shell, '-c', 'echo HANSAM_READ_ONLY; test -s docs/agent-roles/reviewer.md && echo ROLE_OK; '
      + 'test -n "$(ls -A "$1")" && echo PROJECT_OK', 'sh', project];
  }
  const quoted = "'" + project.replaceAll("'", "''") + "'";
  return [shell, '-NoLogo', '-NoProfile', '-NonInteractive', '-Command',
    "'HANSAM_READ_ONLY'; if ((Get-Content -Raw -LiteralPath 'docs/agent-roles/reviewer.md').Length -gt 0) { 'ROLE_OK' }; "
    + 'if (@(Get-ChildItem -Force -Name -LiteralPath ' + quoted + ').Count -gt 0) { \'PROJECT_OK\' }'];
}

// The sandbox must start the Reviewer's shell and read what the Reviewer needs. This is a precondition only:
// the review run itself must still show that the role document and the project were read.
function probeSandbox(check, executable, options, project) {
  let failure;
  for (const shell of probeShells) {
    let output;
    try {
      output = check(executable, [...options, 'sandbox', '--include-managed-config',
        '--permission-profile', ':read-only', '--', ...probeCommand(shell, project)], installRoot);
    } catch (error) {
      failure = error;
      continue;
    }
    const lines = output.split(/\r?\n/).map((line) => line.trim());
    if (['HANSAM_READ_ONLY', 'ROLE_OK', 'PROJECT_OK'].every((marker) => lines.includes(marker))) return shell;
    failure = new CliFailure('permissions', 'The Codex sandbox could not read the role document or the project.');
  }
  throw failure;
}

const comparable = (value) => String(value).replaceAll('\\', '/').toLowerCase();

// Commands the model actually ran, from the event stream (not from its own report). A blocked command has no exit code 0.
function readEvidence(commands, project) {
  const succeeded = commands.filter(({ exit_code: code }) => code === 0).map(({ command }) => comparable(command));
  const where = comparable(project);
  return {
    roleRead: succeeded.some((command) => command.includes('reviewer.md')),
    projectRead: succeeded.some((command) => command.includes(where)),
    commandsSucceeded: succeeded.length,
    commandsRejected: commands.length - succeeded.length,
  };
}

// windowsMxc: true or false is used as given; on Windows, undefined tries the default sandbox first and then MXC.
export async function reviewWithCodex(executable, config, prompt, windowsMxc, {
  project = installRoot, check = codexCheck, listServers = codexServers, run = runJsonLines,
} = {}) {
  const baseOptions = [
    '-c', "approval_policy='never'", '-c', "web_search='disabled'", '-c', 'project_doc_max_bytes=0',
    ...['apps', 'plugins', 'hooks', 'request_permissions_tool', 'multi_agent', 'multi_agent_v2']
      .flatMap((feature) => ['--disable', feature]),
  ];
  const attempts = windowsMxc === undefined && process.platform === 'win32' ? [false, true] : [windowsMxc === true];
  let options;
  let mxc;
  let shell;
  let probeFailure;
  for (const useMxc of attempts) {
    const candidate = [...baseOptions, ...(useMxc ? ['-c', "windows.sandbox='mxc'"] : [])];
    const active = listServers(executable, candidate).filter(({ enabled }) => enabled);
    candidate.push(...active.flatMap(disabledServer));
    if (active.length && listServers(executable, candidate).some(({ enabled }) => enabled)) {
      throw new CliFailure('permissions', 'Codex still reports active MCP servers.');
    }
    try {
      shell = probeSandbox(check, executable, candidate, project);
    } catch (error) {
      probeFailure = error;
      continue;
    }
    options = candidate;
    mxc = useMxc;
    break;
  }
  if (!options) throw probeFailure;

  const modelArgs = [];
  if (config.model) modelArgs.push('--model', config.model);
  if (config.effort) modelArgs.push('-c', "model_reasoning_effort='" + config.effort + "'");
  let sessionId;
  let model;
  let completed = false;
  let failed = false;
  let body;
  const commands = [];
  // The installation may be a plain directory without Git metadata; the sandbox stays read-only.
  await run(executable, [...options, 'exec', '--ignore-user-config', '--ephemeral', '--strict-config',
    '--skip-git-repo-check', '--sandbox', 'read-only', '--json', ...modelArgs, '-'], {
    cwd: installRoot, input: prompt,
    onEvent(event, { ready }) {
      if (event.type === 'thread.started' && typeof event.thread_id === 'string' && event.thread_id) {
        sessionId = event.thread_id;
        ready();
      } else if (event.type === 'item.completed' && event.item?.type === 'agent_message') {
        body = event.item.text;
      } else if (event.type === 'item.completed' && event.item?.type === 'command_execution') {
        commands.push({ command: event.item.command, exit_code: event.item.exit_code });
      } else if (event.type === 'turn.completed') {
        completed = true;
      } else if (event.type === 'turn.failed' || event.type === 'error') {
        failed = true;
      }
      if (typeof event.model === 'string') model = event.model;
    },
  });
  if (!sessionId || failed || !completed || typeof body !== 'string' || !body.trim()) {
    throw new CliFailure('result', 'Codex exited without a completed review.');
  }
  // Exit 0 and a passed probe do not make a full review. Without a successful read of the role document and
  // the project in this run the result would rest on the supplied diff alone, so it is reported as a failure.
  const evidence = readEvidence(commands, project);
  if (!evidence.roleRead || !evidence.projectRead) {
    throw new CliFailure('evidence', 'Codex did not read the role document and the project in the review run '
      + '(' + evidence.commandsSucceeded + ' commands succeeded, ' + evidence.commandsRejected + ' rejected); '
      + 'the result is not a full independent review.');
  }
  return { model: model ?? null, review: body, sandbox: mxc ? 'mxc' : 'default', readProbe: 'passed', probeShell: shell,
    readEvidence: evidence, effortRequested: config.effort ?? null, effortApplied: null };
}

export async function reviewWithClaude(executable, config, project, prompt, run = runClaudeSession) {
  const args = [
    '--restricted', '--no-chrome', '--setting-sources=', '--strict-mcp-config', '--mcp-config', '{"mcpServers":{}}',
    '--tools', 'Read,Grep,Glob', '--disallowedTools', 'mcp__*',
    '--disable-slash-commands', '--permission-mode', 'dontAsk', '--permission-prompts', 'none',
    '--settings', '{"disableAllHooks":true}', '--no-session-persistence',
  ];
  if (config.model) args.push('--model=' + config.model);
  if (config.effort) args.push('--effort=' + config.effort);
  if (project !== installRoot) args.push('--add-dir', project);
  const result = await run(executable, args, {
    cwd: installRoot, sessionId: randomUUID(), permissionMode: 'dontAsk', model: config.model,
    prompt, isolated: true,
  });
  return { model: result.model, review: result.summary, effortRequested: config.effort ?? null, effortApplied: null };
}

async function main() {
  let identity = {};
  try {
    if (process.argv.length !== 2) throw new CliFailure('input', 'Pass the review request as UTF-8 JSON on standard input.');
    const request = JSON.parse(readFileSync(0, 'utf8').replace(/^\uFEFF/, ''));
    if (!isMapping(request) || Object.keys(request).some((key) =>
      !['config', 'project', 'baseSha', 'headSha', 'prompt', 'executable', 'windowsMxc'].includes(key))) {
      throw new CliFailure('input', 'Unexpected review request fields.');
    }
    const config = reviewerConfig(request.config);
    identity.provider = config.provider;
    if (config.provider === 'native' || !sha(request.baseSha) || !sha(request.headSha)
        || typeof request.project !== 'string' || !isAbsolute(request.project)
        || typeof request.prompt !== 'string' || !request.prompt.trim()
        || (request.windowsMxc !== undefined && (typeof request.windowsMxc !== 'boolean'
          || config.provider !== 'codex' || process.platform !== 'win32'))) {
      throw new CliFailure('input', 'Provide a cross-CLI config, project root, base/head commit SHA and review prompt.');
    }
    identity = { provider: config.provider, execution: 'cross-cli', baseSha: request.baseSha, headSha: request.headSha };
    const project = realpathSync.native(request.project);
    if (!statSync(project).isDirectory()) throw new CliFailure('input', 'Review project is not a directory.');

    const executable = resolveCli(config.provider, request.executable);
    const role = join(installRoot, 'docs', 'agent-roles', 'reviewer.md');
    const rolePrompt = [
      'Hansam의 독립 Reviewer입니다. 파일과 외부 상태를 변경하거나 추가 위임하지 마세요.',
      '공통 지침: ' + join(installRoot, '.agents', 'skills', 'hansam', 'SKILL.md'), '역할 지침: ' + role, '검토 대상: ' + project,
      '기준 SHA: ' + request.baseSha, '검토 SHA: ' + request.headSha,
      '파일 읽기만 가능한 환경에는 Main이 검증된 diff와 근거를 제공합니다.',
      request.prompt,
    ].join('\n');
    const result = config.provider === 'codex'
      ? await reviewWithCodex(executable, config, rolePrompt, request.windowsMxc, { project })
      : await reviewWithClaude(executable, config, project, rolePrompt);
    console.log(JSON.stringify({ ok: true, ...identity, ...result }));
  } catch (error) {
    console.log(JSON.stringify({ ok: false, ...identity,
      stage: error instanceof CliFailure ? error.stage : 'input',
      reason: error instanceof CliFailure ? error.message : 'Invalid input, provider configuration, or unreadable path.' }));
    process.exitCode = 1;
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(realpathSync(process.argv[1])).href) await main();
