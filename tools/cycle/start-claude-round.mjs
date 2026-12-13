import { randomUUID } from 'node:crypto';
import { parseArgs } from 'node:util';
import { CliFailure, resolveCli } from '../cli-process.mjs';
import { installReadRule, runClaudeSession } from '../claude-session.mjs';
import { print, readDispatch } from './dispatch.mjs';

function launchSettings(settings) {
  if (settings === null || settings === undefined) return [];
  if (Object.getPrototypeOf(settings) !== Object.prototype) {
    throw new CliFailure('input', 'roundLaunch must be a mapping.');
  }
  const flags = { permissionMode: '--permission-mode', model: '--model', effort: '--effort' };
  return Object.entries(settings).map(([key, value]) => {
    if (!Object.hasOwn(flags, key) || typeof value !== 'string' || !/^(?!-)[^\s\p{C}]+$/u.test(value)) {
      throw new CliFailure('input', 'Invalid roundLaunch setting.');
    }
    return flags[key] + '=' + value;
  });
}

let identity;
let liveSessionId;
try {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      'add-project': { type: 'boolean' },
      usage: { type: 'boolean' },
      executable: { type: 'string' },
    },
  });
  if (positionals.length !== 1) {
    throw new CliFailure('input', 'Usage: node start-claude-round.mjs <dispatch.json|-> [--add-project] [--usage] [--executable <path>]');
  }
  const { dispatch, round, installRoot, worktree, project } = readDispatch(positionals[0]);

  const executable = resolveCli('claude', values.executable);
  const args = ['--permission-prompts', 'none', ...launchSettings(dispatch.roundLaunch)];
  // Pin the starting release's skills and allow reading only this installation from the worktree.
  // A Read rule grants no write access, unlike an added working directory.
  args.push('--plugin-dir', installRoot, '--allowedTools=' + installReadRule(installRoot));
  if (values['add-project'] && project !== worktree) args.push('--add-dir', project);
  const sessionId = randomUUID();
  identity = { execution: 'claude-cli', runId: dispatch.runId, round: round.number, dispatchId: round.id };
  const prompt = '이 회차의 실제 Claude Code 세션 ID는 ' + sessionId
    + ' 입니다. claim에 이 ID를 사용하세요.\n\n' + dispatch.prompt;
  const result = await runClaudeSession(executable, args, {
    cwd: worktree, env: { ...process.env, BASH_DEFAULT_TIMEOUT_MS: '900000' },
    sessionId, permissionMode: dispatch.roundLaunch?.permissionMode, model: dispatch.roundLaunch?.model, prompt,
    includeUsage: values.usage,
    onStart(event) {
      liveSessionId = event.session_id;
      print({ type: 'hansam.round.started', ...identity, sessionId: liveSessionId, model: event.model ?? null,
        permissionMode: event.permissionMode ?? null });
    },
  });
  print({ type: 'hansam.round.exited', ...identity, sessionId: liveSessionId, ok: true, ...result,
    effortRequested: dispatch.roundLaunch?.effort ?? null, effortApplied: null });
} catch (error) {
  print({ type: 'hansam.round.exited', ...identity, sessionId: liveSessionId ?? null, ok: false,
    stage: error instanceof CliFailure ? error.stage : 'input',
    reason: error instanceof CliFailure ? error.message : 'Invalid launch arguments, paths, or unreadable input.' });
  process.exitCode = 1;
}
