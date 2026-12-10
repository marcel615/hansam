import { randomUUID } from 'node:crypto';
import { readFileSync, realpathSync, statSync } from 'node:fs';
import { isAbsolute, join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { CliFailure, resolveCli } from '../cli-process.mjs';
import { runClaudeSession } from '../claude-session.mjs';

function isText(value) {
  return typeof value === 'string' && value.trim() !== '';
}

function gitCommonDirectory(directory) {
  const result = spawnSync('git', ['rev-parse', '--path-format=absolute', '--git-common-dir'],
    { cwd: directory, encoding: 'utf8', windowsHide: true });
  if (result.status !== 0 || !result.stdout.trim()) {
    throw new CliFailure('input', 'Dispatch worktree and project must be Git worktrees.');
  }
  return realpathSync.native(result.stdout.trim());
}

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

const print = (value) => console.log(JSON.stringify(value));

let identity;
let liveSessionId;
try {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      'add-project': { type: 'boolean' },
      'add-install': { type: 'boolean' },
      executable: { type: 'string' },
    },
  });
  if (positionals.length !== 1) {
    throw new CliFailure('input', 'Usage: node start-claude-round.mjs <dispatch.json|-> [--add-project] [--add-install] [--executable <path>]');
  }
  const raw = readFileSync(positionals[0] === '-' ? 0 : positionals[0], 'utf8');
  let dispatch;
  try {
    dispatch = JSON.parse(raw.replace(/^\uFEFF/, ''));
  } catch {
    throw new CliFailure('input', 'Expected a UTF-8 cycle-state dispatch JSON object.');
  }
  const round = dispatch?.roundDispatch;
  const absolute = (value) => typeof value === 'string' && isAbsolute(value);
  if (!isText(dispatch?.runId) || !isText(dispatch.prompt) || !absolute(dispatch.installRoot)
      || !absolute(dispatch.project) || !absolute(dispatch.worktree) || !isText(dispatch.release)
      || !isText(round?.id) || !Number.isSafeInteger(round.number) || round.number < 1 || round.claimedBy !== null) {
    throw new CliFailure('input', 'Pass the current unclaimed cycle-state dispatch result.');
  }
  const installRoot = realpathSync.native(fileURLToPath(new URL('../../', import.meta.url)));
  const entrySkill = join(installRoot, '.agents', 'skills', 'hansam', 'SKILL.md');
  const workflow = join(installRoot, '.agents', 'skills', 'lifecycle', 'development-cycle', 'SKILL.md');
  if (realpathSync.native(dispatch.installRoot) !== installRoot || dispatch.entrySkill !== entrySkill
      || dispatch.workflow !== workflow || !statSync(entrySkill).isFile() || !statSync(workflow).isFile()) {
    throw new CliFailure('input', 'The dispatch must use this installation and its entry skill and workflow.');
  }
  const manifest = JSON.parse(readFileSync(join(installRoot, '.claude-plugin', 'plugin.json'), 'utf8'));
  if (dispatch.release !== manifest.version) {
    throw new CliFailure('input', 'The dispatch release differs from this installation; use the starting release.');
  }
  const worktree = realpathSync.native(dispatch.worktree);
  const project = realpathSync.native(dispatch.project);
  if (!statSync(worktree).isDirectory() || !statSync(project).isDirectory()) {
    throw new CliFailure('input', 'Dispatch worktree and project must be directories.');
  }
  if (gitCommonDirectory(worktree) !== gitCommonDirectory(project)) {
    throw new CliFailure('input', 'Dispatch worktree and project belong to different repositories.');
  }

  const executable = resolveCli('claude', values.executable);
  const args = ['--permission-prompts', 'none', ...launchSettings(dispatch.roundLaunch)];
  // Pin the starting release's skills for this session. Reading the installation from the worktree needs
  // a separate approval because an added directory is also writable in some permission modes.
  args.push('--plugin-dir', installRoot);
  if (values['add-install']) args.push('--add-dir', installRoot);
  if (values['add-project'] && project !== worktree) args.push('--add-dir', project);
  const sessionId = randomUUID();
  identity = { execution: 'claude-cli', runId: dispatch.runId, round: round.number, dispatchId: round.id };
  const prompt = '이 회차의 실제 Claude Code 세션 ID는 ' + sessionId
    + ' 입니다. claim에 이 ID를 사용하세요.\n\n' + dispatch.prompt;
  const result = await runClaudeSession(executable, args, {
    cwd: worktree, env: { ...process.env, BASH_DEFAULT_TIMEOUT_MS: '900000' },
    sessionId, permissionMode: dispatch.roundLaunch?.permissionMode, model: dispatch.roundLaunch?.model, prompt,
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
