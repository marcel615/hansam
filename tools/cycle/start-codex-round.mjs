import { realpathSync } from 'node:fs';
import { isAbsolute } from 'node:path';
import { pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import { CliFailure, resolveCli, runJsonLines } from '../cli-process.mjs';
import { codexUsage } from '../cli-usage.mjs';
import { print as printJson, readDispatch } from './dispatch.mjs';

// Starts one independent Codex round with `codex exec` in the dispatch worktree and reports the real thread ID.
// Returns the process exit code; `run` and `print` are replaceable for tests.
export async function startCodexRound(argv, { run = runJsonLines, print = printJson } = {}) {
  let identity;
  let sessionId = null;
  try {
    const { values, positionals } = parseArgs({
      args: argv,
      allowPositionals: true,
      options: {
        'add-project': { type: 'string' },
        'auto-review': { type: 'boolean' },
        mxc: { type: 'boolean' },
        'raw-events': { type: 'boolean' },
        usage: { type: 'boolean' },
        executable: { type: 'string' },
      },
    });
    if (positionals.length !== 1) {
      throw new CliFailure('input', 'Usage: node start-codex-round.mjs <dispatch.json|-> [--add-project <absolute path>] '
        + '[--auto-review] [--mxc] [--raw-events] [--usage] [--executable <path>]');
    }
    const { dispatch, round, worktree } = readDispatch(positionals[0]);
    if (values['add-project'] !== undefined && !isAbsolute(values['add-project'])) {
      throw new CliFailure('input', 'The additional project must use an approved absolute path.');
    }

    const executable = resolveCli('codex', values.executable);
    const args = [];
    if (values.mxc) args.push('-c', 'windows.sandbox=mxc');
    args.push('exec', '--json', '-C', worktree);
    if (values['auto-review']) args.push('--approve-for-me');
    if (values['add-project'] !== undefined) args.push('--add-dir', values['add-project']);
    args.push('-');
    identity = { execution: 'codex-cli', runId: dispatch.runId, round: round.number, dispatchId: round.id };

    let turn = null;
    let usage = null;
    await run(executable, args, {
      cwd: worktree, env: process.env, input: dispatch.prompt,
      onEvent(event, { ready }) {
        if (values['raw-events']) print(event);
        if (event.type === 'thread.started' && typeof event.thread_id === 'string' && event.thread_id) {
          sessionId = event.thread_id;
          ready();
          print({ type: 'hansam.round.started', ...identity, sessionId });
        } else if (event.type === 'turn.completed' || event.type === 'turn.failed') {
          turn = event.type;
          usage = values.usage && turn === 'turn.completed' ? codexUsage(event.usage) : null;
        }
      },
    });
    const ok = sessionId !== null && turn === 'turn.completed';
    print({ type: 'hansam.round.exited', ...identity, sessionId, ok, turn,
      ...(values.usage ? { usage: ok ? usage : null } : {}) });
    return ok ? 0 : 1;
  } catch (error) {
    print({ type: 'hansam.round.exited', ...identity, sessionId, ok: false,
      stage: error instanceof CliFailure ? error.stage : 'input',
      reason: error instanceof CliFailure ? error.message : 'Invalid launch arguments, paths, or unreadable input.' });
    return 1;
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(realpathSync(process.argv[1])).href) {
  process.exitCode = await startCodexRound(process.argv.slice(2));
}
