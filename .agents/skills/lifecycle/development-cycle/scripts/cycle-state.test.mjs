import assert from 'node:assert/strict';
import { execFile, execFileSync, spawnSync } from 'node:child_process';
import {
  appendFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync,
  readdirSync, realpathSync, rmSync, writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';

const cli = fileURLToPath(new URL('./cycle-state.mjs', import.meta.url));
const runAsync = promisify(execFile);
const installedRelease = JSON.parse(readFileSync(
  new URL('../../../../../.claude-plugin/plugin.json', import.meta.url), 'utf8')).version;

function cycle(runId, overrides = {}) {
  return { version: 1, runId, requested: 1, completed: 0, stage: 'selection', ...overrides };
}

function fixture(t, { linked = false, ignored = true } = {}) {
  const parent = realpathSync.native(tmpdir());
  const directory = mkdtempSync(join(parent, 'hansam-cycle-test-'));
  t.after(() => {
    assert.equal(dirname(realpathSync.native(directory)), parent);
    rmSync(directory, { recursive: true, force: true });
  });

  const primary = join(directory, 'primary space');
  const worktree = join(directory, 'linked space');
  mkdirSync(primary);
  const git = (...args) => execFileSync('git', args, { cwd: primary, encoding: 'utf8', windowsHide: true });
  git('init', '-q');
  if (ignored) appendFileSync(join(primary, '.git', 'info', 'exclude'), '\n/.hansam-cycle/\n');
  if (linked) {
    git('-c', 'user.name=Cycle Test', '-c', 'user.email=cycle@example.invalid',
      '-c', 'commit.gpgsign=false', 'commit', '-q', '--allow-empty', '-m', 'fixture');
    git('worktree', 'add', '-q', '--detach', worktree);
  }
  const stateDir = join(primary, '.hansam-cycle');
  return {
    primary, worktree, git, directory, stateDir,
    statePath: join(stateDir, 'project-cycle.json'),
    lockPath: join(stateDir, 'project-cycle.lock'),
  };
}

function invoke(worktree, args, input, nodeArgs = []) {
  const result = spawnSync(process.execPath, [...nodeArgs, cli, worktree, ...args], {
    encoding: 'utf8', input: input === undefined ? undefined : JSON.stringify(input), windowsHide: true,
  });
  if (result.error) throw result.error;
  return result;
}

function ok(worktree, args, input) {
  const result = invoke(worktree, args, input);
  assert.equal(result.status, 0, result.stderr);
  return JSON.parse(result.stdout);
}

function rejected(worktree, args, message, input) {
  const result = invoke(worktree, args, input);
  assert.equal(result.status, 1, result.stdout);
  assert.match(result.stderr, message);
}

const request = { evidence: '사용자 요청 · 예제 프로젝트 사이클 2회 시작' };

test('independent sessions complete exactly one round each on the same run', async (t) => {
  const { primary, worktree } = fixture(t, { linked: true });
  const { lock } = ok(primary, ['start', 'manager'], cycle('batch', { requested: 2 }));
  // The first round is handed to the linked worktree; the state stays in the primary worktree.
  const first = ok(worktree, ['dispatch', lock.token], request);
  assert.equal(first.roundDispatch.number, 1);
  assert.equal(first.roundDispatch.worktree, realpathSync.native(worktree));
  assert.match(first.prompt, /사이클 2회 시작/);
  const handoff = JSON.parse(first.prompt.split('\n').at(-1));
  const installRoot = realpathSync.native(join(dirname(cli), '../../../../..'));
  const release = JSON.parse(readFileSync(join(installRoot, '.claude-plugin', 'plugin.json'), 'utf8')).version;
  assert.equal(first.installRoot, installRoot);
  assert.equal(handoff.installRoot, installRoot);
  assert.equal(handoff.project, realpathSync.native(primary));
  assert.equal(handoff.worktree, realpathSync.native(worktree));
  assert.equal(handoff.release, release);
  assert.equal(first.release, release);
  assert.equal(handoff.entrySkill, join(installRoot, '.agents', 'skills', 'hansam', 'SKILL.md'));
  assert.equal(handoff.workflow, join(installRoot, '.agents', 'skills', 'lifecycle', 'development-cycle', 'SKILL.md'));
  assert.equal(first.workflow, handoff.workflow);
  assert.equal(first.project, handoff.project);
  assert.match(readFileSync(handoff.entrySkill, 'utf8'), /^name: hansam$/m);
  assert.match(readFileSync(handoff.workflow, 'utf8'), /## 독립 회차 실행/);
  rejected(primary, ['save', lock.token], /active round session/, { completed: 1 });
  ok(primary, ['release', lock.token]);
  rejected(worktree, ['claim', 'manager', 'batch', first.roundDispatch.id], /managing session/);
  // Another checkout of the same repository cannot consume the handoff.
  rejected(primary, ['claim', 'wrong-checkout', 'batch', first.roundDispatch.id], /handed off for the worktree/);
  assert.equal(ok(primary, ['status']).lock, null);

  const claims = await Promise.all(['first-a', 'first-b'].map((id) =>
    compete(worktree, ['claim', id, 'batch', first.roundDispatch.id])));
  const winners = claims.filter((claim) => claim.result);
  assert.equal(winners.length, 1);
  const firstLock = winners[0].result.lock;
  rejected(worktree, ['dispatch', firstLock.token], /cannot dispatch/, request);
  rejected(primary, ['save', firstLock.token], /handed off for the worktree/, { completed: 1, stage: 'round-boundary' });
  rejected(worktree, ['save', firstLock.token], /completed round/, { completed: 2, stage: 'complete' });
  ok(worktree, ['save', firstLock.token], { completed: 1, stage: 'round-boundary' });
  ok(worktree, ['release', firstLock.token]);

  const resumed = ok(primary, ['resume', 'manager', 'batch']);
  const second = ok(primary, ['dispatch', resumed.lock.token], request);
  ok(primary, ['release', resumed.lock.token]);
  assert.equal(second.roundDispatch.number, 2);
  assert.equal(second.roundDispatch.worktree, realpathSync.native(primary));
  rejected(primary, ['claim', 'late-first', 'batch', first.roundDispatch.id], /stale/);
  rejected(worktree, ['claim', 'second', 'batch', second.roundDispatch.id], /handed off for the worktree/);
  const worker = ok(primary, ['claim', 'second', 'batch', second.roundDispatch.id]);
  assert.equal(worker.state.stage, 'selection');
  ok(primary, ['release', worker.lock.token]);
  // An interrupted round session resumes only from the worktree it was handed.
  rejected(worktree, ['resume', 'second', 'batch'], /handed off for the worktree/);
  const again = ok(primary, ['resume', 'second', 'batch']);
  ok(primary, ['save', again.lock.token], { completed: 2, stage: 'complete' });
  ok(primary, ['release', again.lock.token]);
  const { state, lock: remainingLock } = ok(primary, ['status']);
  assert.equal(remainingLock, null);
  assert.equal(state.completed, 2);
  assert.equal(state.stage, 'complete');
});

test('interruption preserves pending work when a recovered round is reissued', (t) => {
  const { primary } = fixture(t);
  const { lock } = ok(primary, ['start', 'manager'], cycle('batch', { requested: 2 }));
  const abandoned = ok(primary, ['dispatch', lock.token], request).roundDispatch;
  const issued = ok(primary, ['dispatch', lock.token], request).roundDispatch;
  ok(primary, ['release', lock.token]);
  rejected(primary, ['claim', 'late', 'batch', abandoned.id], /stale/);
  const interrupted = ok(primary, ['claim', 'first', 'batch', issued.id]);
  const pendingOperation = { type: 'merge', pr: 17, head: 'abcdef' };
  ok(primary, ['save', interrupted.lock.token], { stage: 'merge', pendingOperation });
  rejected(primary, ['save', interrupted.lock.token], /completed round/,
    { stage: 'round-boundary', completed: 1 });
  const status = ok(primary, ['status']);
  const recovered = ok(primary, ['recover', 'new-manager', status.lock.fingerprint]);
  const replacement = ok(primary, ['dispatch', recovered.lock.token], request).roundDispatch;
  ok(primary, ['release', recovered.lock.token]);
  rejected(primary, ['claim', 'first', 'batch', issued.id], /stale/);
  const retry = ok(primary, ['claim', 'replacement', 'batch', replacement.id]);
  assert.equal(retry.state.completed, 0);
  assert.equal(retry.state.stage, 'merge');
  assert.deepEqual(retry.state.pendingOperation, pendingOperation);
});

test('a single round runs directly or through one handoff', (t) => {
  const { primary } = fixture(t);
  const { lock } = ok(primary, ['start', 'one'], cycle('single'));
  ok(primary, ['save', lock.token], { completed: 1, stage: 'complete' });
  ok(primary, ['release', lock.token]);

  const { lock: managerLock } = ok(primary, ['start', 'manager'], cycle('delegated'));
  const { roundDispatch } = ok(primary, ['dispatch', managerLock.token], request);
  ok(primary, ['release', managerLock.token]);
  const worker = ok(primary, ['claim', 'round', 'delegated', roundDispatch.id]);
  ok(primary, ['save', worker.lock.token], { completed: 1, stage: 'complete' });
  ok(primary, ['release', worker.lock.token]);
  assert.equal(ok(primary, ['status']).state.stage, 'complete');
});

test('the manager sets round launch settings once and later rounds reuse them', (t) => {
  const { primary } = fixture(t);
  const launch = { permissionMode: 'auto', model: 'claude-opus-5-5', effort: 'medium' };
  const { lock } = ok(primary, ['start', 'manager'], cycle('launch', { requested: 2 }));
  rejected(primary, ['dispatch', lock.token], /roundLaunch allows only/,
    { ...request, roundLaunch: { permissionMode: 'auto', sandbox: 'off' } });
  const first = ok(primary, ['dispatch', lock.token], { ...request, roundLaunch: launch });
  assert.deepEqual(first.roundLaunch, launch);
  ok(primary, ['release', lock.token]);

  const worker = ok(primary, ['claim', 'round-1', 'launch', first.roundDispatch.id]);
  rejected(primary, ['save', worker.lock.token], /Use dispatch to change the round launch/,
    { roundLaunch: null });
  ok(primary, ['save', worker.lock.token], { completed: 1, stage: 'round-boundary' });
  ok(primary, ['release', worker.lock.token]);

  const resumed = ok(primary, ['resume', 'manager', 'launch']);
  const second = ok(primary, ['dispatch', resumed.lock.token], request);
  assert.deepEqual(second.roundLaunch, launch);
  const changed = ok(primary, ['dispatch', resumed.lock.token], { ...request, roundLaunch: { effort: 'high' } });
  assert.deepEqual(changed.roundLaunch, { ...launch, effort: 'high' });
  assert.deepEqual(ok(primary, ['status']).state.roundLaunch, { ...launch, effort: 'high' });

  const { primary: legacy } = fixture(t);
  const { lock: legacyLock } = ok(legacy, ['start', 'manager'], cycle('legacy'));
  assert.equal(ok(legacy, ['dispatch', legacyLock.token], request).roundLaunch, null);
});

async function compete(worktree, args) {
  try {
    const result = await runAsync(process.execPath, [cli, worktree, ...args], { windowsHide: true });
    return { result: JSON.parse(result.stdout) };
  } catch (error) {
    assert.equal(error.code, 1);
    return { error: error.stderr };
  }
}

test('start, save, finish and start again without backing up the completed state', (t) => {
  const { primary, stateDir } = fixture(t);
  const initial = cycle('first', { requested: 2, project: '한샘' });
  const started = ok(primary, ['start', 'session-1'], initial);
  assert.equal(started.lock.sessionId, 'session-1');
  assert.ok(started.lock.host && started.lock.acquiredAt);
  const token = started.lock.token;

  const pending = { type: 'transition', issue: 'EX-4', expected: 'Ready' };
  ok(primary, ['save', token], { pendingOperation: pending });
  const status = ok(primary, ['status']);
  assert.deepEqual(status.state.pendingOperation, pending);
  assert.equal(status.state.project, '한샘');
  assert.equal(status.lock.token, undefined);
  rejected(primary, ['save', token], /pending operation/, { stage: 'complete' });
  ok(primary, ['save', token], { stage: 'complete', completed: 1, pendingOperation: null });
  ok(primary, ['release', token]);

  assert.equal(ok(primary, ['status']).state.completed, 1);
  const next = ok(primary, ['start', 'session-2'], cycle('second'));
  assert.equal(next.state.runId, 'second');
  assert.deepEqual(readdirSync(stateDir).sort(), ['project-cycle.json', 'project-cycle.lock']);
});

test('deny another owner and resume the exact saved run across worktrees', (t) => {
  const { primary, worktree, statePath } = fixture(t, { linked: true });
  const pending = { type: 'push', branch: 'feature/EX-1', expectedHead: 'abcdef' };
  const first = ok(worktree, ['start', 'session-1'], cycle('original', { pendingOperation: pending }));
  assert.equal(ok(primary, ['status']).primaryWorktree, realpathSync.native(primary));
  assert.equal(existsSync(join(worktree, '.hansam-cycle')), false);

  rejected(primary, ['start', 'session-2'], /lock already exists/, cycle('different'));
  rejected(primary, ['resume', 'session-2', 'original'], /lock already exists/);
  rejected(primary, ['save', 'other-token'], /another owner/, { stage: 'replacement' });
  rejected(primary, ['release', 'other-token'], /another owner/);
  ok(primary, ['release', first.lock.token]);

  rejected(worktree, ['start', 'session-2'], /unfinished cycle exists/, cycle('different'));
  rejected(worktree, ['resume', 'session-2', 'different'], /No unfinished state matches/);
  const resumed = ok(worktree, ['resume', 'session-2', 'original']);
  assert.deepEqual(resumed.state.pendingOperation, pending);
  assert.notEqual(resumed.lock.token, first.lock.token);
  rejected(primary, ['save', first.lock.token], /another owner/, { stage: 'replacement' });
  rejected(primary, ['save', resumed.lock.token], /identity/, { runId: 'replacement' });
  assert.equal(JSON.parse(readFileSync(statePath, 'utf8')).runId, 'original');
});

test('recover a legacy lock and retain all unfinished state, including unknown fields', async (t) => {
  const { primary, worktree, stateDir, statePath, lockPath } = fixture(t, { linked: true });
  mkdirSync(stateDir);
  const legacy = cycle('legacy', {
    hansamRelease: installedRelease,
    stage: 'publication',
    pendingOperation: { type: 'push', branch: 'feature/EX-1' },
    legacyDetail: { key: 'EX-1' },
  });
  writeFileSync(statePath, '\uFEFF' + JSON.stringify(legacy));
  writeFileSync(lockPath, '\uFEFF' + JSON.stringify({ runId: 'legacy', host: 'old-host', acquiredAt: '2020-01-01' }));

  rejected(worktree, ['resume', 'session-1', 'legacy'], /lock already exists/);
  const { lock } = ok(primary, ['status']);
  const attempts = await Promise.all([
    compete(primary, ['recover', 'session-1', lock.fingerprint]),
    compete(worktree, ['recover', 'session-2', lock.fingerprint]),
  ]);
  assert.equal(attempts.filter((attempt) => attempt.result).length, 1);
  const owner = attempts.find((attempt) => attempt.result).result.lock;
  assert.match(attempts.find((attempt) => attempt.error).error, /lock changed|staging file already exists/);
  rejected(primary, ['recover', 'session-3', lock.fingerprint], /lock changed/);
  assert.deepEqual(ok(primary, ['status']).state, legacy);

  const saved = ok(worktree, ['save', owner.token], { stage: 'verification' });
  assert.deepEqual(saved.state.legacyDetail, legacy.legacyDetail);
  assert.deepEqual(saved.state.pendingOperation, legacy.pendingOperation);
  assert.deepEqual(readdirSync(stateDir).sort(), ['project-cycle.json', 'project-cycle.lock']);
});

test('simultaneous resume has one winner and preserves the state', async (t) => {
  const { primary, worktree } = fixture(t, { linked: true });
  const state = cycle('shared');
  const owner = ok(primary, ['start', 'old-session'], state).lock;
  state.hansamRelease = installedRelease;
  ok(primary, ['release', owner.token]);

  const results = await Promise.all([
    compete(primary, ['resume', 'session-1', state.runId]),
    compete(worktree, ['resume', 'session-2', state.runId]),
  ]);
  assert.equal(results.filter((attempt) => attempt.result).length, 1);
  assert.match(results.find((attempt) => attempt.error).error, /lock already exists/);
  assert.deepEqual(ok(primary, ['status']).state, state);
});

test('failed state replacement leaves the committed state and active owner intact', (t) => {
  const { primary, directory, stateDir, statePath } = fixture(t);
  const owner = ok(primary, ['start', 'session-1'], cycle('update-fails')).lock;
  const previous = readFileSync(statePath);
  const preload = join(directory, 'fail-rename.cjs');
  writeFileSync(preload, `
    const fs = require('node:fs');
    const rename = fs.renameSync;
    fs.renameSync = (source, destination) => {
      if (destination.endsWith('project-cycle.json')) throw new Error('injected state rename failure');
      return rename(source, destination);
    };
    require('node:module').syncBuiltinESMExports();
  `);
  const result = invoke(primary, ['save', owner.token], { stage: 'changed' }, ['--require', preload]);
  assert.equal(result.status, 1);
  assert.match(result.stderr, /injected state rename failure/);
  assert.deepEqual(readFileSync(statePath), previous);
  assert.deepEqual(readdirSync(stateDir).sort(), ['project-cycle.json', 'project-cycle.lock']);
  ok(primary, ['save', owner.token], { stage: 'changed' });
});

test('recover a lock left before initial state save without creating a cycle', (t) => {
  const { primary, stateDir, lockPath } = fixture(t);
  mkdirSync(stateDir);
  writeFileSync(lockPath, JSON.stringify({ runId: 'interrupted', sessionId: 'old-session' }));
  const status = ok(primary, ['status']);
  assert.equal(status.state, null);
  const staged = join(stateDir, `project-cycle-recover-${status.lock.fingerprint}.tmp`);
  writeFileSync(staged, JSON.stringify({ runId: 'interrupted', sessionId: 'interrupted-recovery' }));
  rejected(primary, ['recover', 'second-recovery', status.lock.fingerprint], /staging file already exists/);
  assert.equal(ok(primary, ['status']).lock.fingerprint, status.lock.fingerprint);

  rmSync(staged);
  const recovered = ok(primary, ['recover', 'new-session', status.lock.fingerprint]);
  rejected(primary, ['save', recovered.lock.token], /No unfinished state matches/, { stage: 'changed' });
  ok(primary, ['release', recovered.lock.token]);
  assert.deepEqual(readdirSync(stateDir), []);
});

test('refuse corrupt state, unignored and tracked paths', (t) => {
  const { primary, stateDir, statePath, lockPath, git } = fixture(t, { ignored: false });
  assert.equal(ok(primary, ['status']).state, null);
  rejected(primary, ['start', 'session-1'], /Git must ignore/, cycle('invalid'));
  assert.equal(existsSync(stateDir), false);

  mkdirSync(stateDir);
  writeFileSync(statePath, 'invalid JSON');
  git('add', '.hansam-cycle/project-cycle.json');
  rejected(primary, ['start', 'session-1'], /tracked files/, cycle('invalid'));
  git('rm', '--cached', '.hansam-cycle/project-cycle.json');
  appendFileSync(join(primary, '.git', 'info', 'exclude'), '\n/.hansam-cycle/\n');
  rejected(primary, ['start', 'session-1'], /Invalid JSON/, cycle('invalid'));
  rejected(primary, ['resume', 'session-1', 'invalid'], /Invalid JSON/);
  assert.equal(readFileSync(statePath, 'utf8'), 'invalid JSON');
  assert.equal(existsSync(lockPath), false);
});

test('handoff names the executing worktree separately from the state-owning primary worktree', (t) => {
  const { primary, worktree } = fixture(t, { linked: true });
  const { lock } = ok(worktree, ['start', 'manager'], cycle('linked'));
  const dispatched = ok(worktree, ['dispatch', lock.token], request);
  assert.equal(dispatched.project, realpathSync.native(primary));
  assert.equal(dispatched.worktree, realpathSync.native(worktree));
  const handoff = JSON.parse(dispatched.prompt.split('\n').at(-1));
  assert.equal(handoff.project, dispatched.project);
  assert.equal(handoff.worktree, dispatched.worktree);
  assert.match(dispatched.prompt, /entrySkill/);
  assert.equal(existsSync(join(primary, '.hansam-cycle', 'project-cycle.json')), true);
  assert.equal(existsSync(join(worktree, '.hansam-cycle')), false);
});

function installation(t, version) {
  const parent = realpathSync.native(tmpdir());
  const root = mkdtempSync(join(parent, 'hansam-install-test-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const source = join(dirname(cli), '../../../../..');
  for (const path of ['.agents/skills/lifecycle/development-cycle/scripts/cycle-state.mjs',
    '.agents/skills/lifecycle/development-cycle/SKILL.md', '.agents/skills/hansam/SKILL.md']) {
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(join(root, path), readFileSync(join(source, path)));
  }
  const manifest = join(root, '.claude-plugin', 'plugin.json');
  mkdirSync(dirname(manifest));
  const setVersion = (value) => writeFileSync(manifest, JSON.stringify({ name: 'hansam', version: value }));
  setVersion(version);
  return {
    setVersion,
    cli: join(root, '.agents/skills/lifecycle/development-cycle/scripts/cycle-state.mjs'),
  };
}

function viaInstall(installed, worktree, args, input) {
  const result = spawnSync(process.execPath, [installed.cli, worktree, ...args], {
    encoding: 'utf8', input: input === undefined ? undefined : JSON.stringify(input), windowsHide: true,
  });
  return result;
}

test('a run keeps its starting Hansam release and other releases cannot continue it', (t) => {
  const { primary } = fixture(t);
  const installed = installation(t, '3.0.0');
  const run = (args, input) => viaInstall(installed, primary, args, input);
  const okRun = (args, input) => {
    const result = run(args, input);
    assert.equal(result.status, 0, result.stderr);
    return JSON.parse(result.stdout);
  };

  assert.match(run(['start', 'manager'], cycle('forged', { hansamRelease: '9.9.9' })).stderr, /recorded by start/);
  const { lock, state } = okRun(['start', 'manager'], cycle('release-run', { requested: 2 }));
  assert.equal(state.hansamRelease, '3.0.0');
  assert.equal(okRun(['dispatch', lock.token], request).release, '3.0.0');
  assert.equal(run(['save', lock.token], { hansamRelease: '3.0.1' }).status, 1);
  okRun(['release', lock.token]);

  // An update while a lock is held must also stop dispatch and save, and status reports both releases.
  const held = okRun(['resume', 'manager', 'release-run']);
  installed.setVersion('3.0.1');
  for (const [args, input] of [[['dispatch', held.lock.token], request], [['save', held.lock.token], { stage: 'x' }]]) {
    const result = run(args, input);
    assert.equal(result.status, 1);
    assert.match(result.stderr, /started with Hansam 3\.0\.0.*installed release is 3\.0\.1/);
  }
  const status = okRun(['status']);
  assert.equal(status.installedRelease, '3.0.1');
  assert.equal(status.state.hansamRelease, '3.0.0');
  installed.setVersion('3.0.0');
  okRun(['release', held.lock.token]);
  assert.match(run(['start', 'other'], cycle('another')).stderr, /unfinished cycle exists/);
  installed.setVersion('3.0.1');
  assert.match(run(['start', 'other'], cycle('another')).stderr, /finish it with that release/);
  for (const args of [['resume', 'manager', 'release-run'], ['claim', 'late', 'release-run', 'unused']]) {
    const result = run(args);
    assert.equal(result.status, 1);
    assert.match(result.stderr, /started with Hansam 3\.0\.0.*installed release is 3\.0\.1/);
  }
  assert.equal(okRun(['status']).state.hansamRelease, '3.0.0');
  assert.equal(JSON.parse(readFileSync(join(primary, '.hansam-cycle', 'project-cycle.json'), 'utf8')).completed, 0);

  installed.setVersion('3.0.0');
  const resumed = okRun(['resume', 'manager', 'release-run']);
  okRun(['release', resumed.lock.token]);
});

test('an unfinished run without a recorded release is left to the release that started it', (t) => {
  const { primary, stateDir, statePath } = fixture(t);
  mkdirSync(stateDir);
  // A v2 handoff has neither a release nor a worktree; the release message must still win.
  writeFileSync(statePath, JSON.stringify(cycle('legacy', {
    requested: 2, roundDispatch: { id: 'old', number: 1, issuedBy: 'manager', claimedBy: 'worker' },
  })));
  const installed = installation(t, '3.0.0');
  for (const args of [['resume', 'worker', 'legacy'], ['claim', 'other', 'legacy', 'old']]) {
    const result = viaInstall(installed, primary, args);
    assert.equal(result.status, 1);
    assert.match(result.stderr, /no recorded Hansam release/);
  }
  assert.equal(viaInstall(installed, primary, ['status']).status, 0);
  assert.equal(existsSync(join(stateDir, 'project-cycle.lock')), false);
});

function snapshot(paths) {
  return { state: readFileSync(paths.statePath), lock: readFileSync(paths.lockPath), files: readdirSync(paths.stateDir).sort() };
}

function failOn(directory, name, suffix, record) {
  const preload = join(directory, `${name}.cjs`);
  writeFileSync(preload, `
    const fs = require('node:fs');
    const original = fs.${record.method};
    fs.${record.method} = (...args) => {
      if (String(args[${record.argument ?? 0}]).endsWith(${JSON.stringify(suffix)})) {
        ${record.body}
      }
      return original(...args);
    };
    require('node:module').syncBuiltinESMExports();
  `);
  return ['--require', preload];
}

test('dispatch-and-release hands off and releases once, keeping the existing handoff contract', async (t) => {
  const { primary, worktree, lockPath, stateDir } = fixture(t, { linked: true });
  const launch = { permissionMode: 'auto', model: 'claude-opus-5-5', effort: 'medium' };
  const { lock } = ok(worktree, ['start', 'manager'], cycle('combined', { requested: 2 }));
  const first = invoke(worktree, ['dispatch-and-release', lock.token], { ...request, roundLaunch: launch });
  assert.equal(first.status, 0, first.stderr);
  const handoff = JSON.parse(first.stdout);
  assert.equal(first.stdout.includes(lock.token), false);
  assert.equal(first.stderr, '');
  assert.deepEqual(Object.keys(handoff).sort(), ['entrySkill', 'installRoot', 'project', 'prompt',
    'release', 'roundDispatch', 'roundLaunch', 'runId', 'workflow', 'worktree']);
  assert.equal(handoff.roundDispatch.number, 1);
  assert.equal(handoff.roundDispatch.worktree, realpathSync.native(worktree));
  assert.equal(handoff.release, installedRelease);
  assert.deepEqual(handoff.roundLaunch, launch);
  assert.equal(existsSync(lockPath), false);
  assert.deepEqual(readdirSync(stateDir), ['project-cycle.json']);
  const status = ok(primary, ['status']);
  assert.equal(status.lock, null);
  assert.deepEqual(status.state.roundDispatch, handoff.roundDispatch);
  assert.deepEqual(status.state.roundLaunch, launch);
  assert.equal(status.state.completed, 0);
  assert.equal(status.state.hansamRelease, installedRelease);

  // The released token is dead, and exactly one session accepts the handoff.
  rejected(primary, ['release', lock.token], /missing or belongs to another owner/);
  rejected(primary, ['dispatch-and-release', lock.token], /missing or belongs to another owner/, request);
  const claims = await Promise.all(['first-a', 'first-b'].map((id) =>
    compete(worktree, ['claim', id, 'combined', handoff.roundDispatch.id])));
  assert.equal(claims.filter((claim) => claim.result).length, 1);
  const worker = claims.find((claim) => claim.result).result;
  rejected(worktree, ['dispatch-and-release', worker.lock.token], /cannot dispatch/, request);
  // A late PR tool call by the old manager cannot record a pending operation under the worker's lock.
  const workerState = readFileSync(join(primary, '.hansam-cycle', 'project-cycle.json'));
  rejected(worktree, ['save', lock.token], /another owner/, { pendingOperation: { type: 'pr-flow' } });
  assert.deepEqual(readFileSync(join(primary, '.hansam-cycle', 'project-cycle.json')), workerState);
  ok(worktree, ['save', worker.lock.token], { completed: 1, stage: 'round-boundary' });
  ok(worktree, ['release', worker.lock.token]);

  const resumed = ok(primary, ['resume', 'manager', 'combined']);
  const second = ok(primary, ['dispatch-and-release', resumed.lock.token], request);
  assert.equal(second.roundDispatch.number, 2);
  assert.deepEqual(second.roundLaunch, launch);
  assert.equal(ok(primary, ['status']).lock, null);
});

test('dispatch-and-release leaves the state and lock unchanged for an invalid token or request', (t) => {
  const { primary, stateDir, statePath, lockPath } = fixture(t);
  const { lock } = ok(primary, ['start', 'manager'], cycle('invalid-input'));
  const before = snapshot({ stateDir, statePath, lockPath });
  const unchanged = (args, message, input) => {
    rejected(primary, args, message, input);
    assert.deepEqual(snapshot({ stateDir, statePath, lockPath }), before);
  };
  unchanged(['dispatch-and-release', 'other-token'], /another owner/, request);
  unchanged(['dispatch-and-release', lock.token], /verified user request evidence/, {});
  unchanged(['dispatch-and-release', lock.token], /roundLaunch allows only/,
    { ...request, roundLaunch: { sandbox: 'off' } });
  unchanged(['dispatch-and-release', lock.token], /Invalid JSON/, undefined);
  assert.equal(invoke(primary, ['dispatch-and-release'], request).status, 1);
  assert.equal(invoke(primary, ['dispatch-and-release', lock.token, 'extra'], request).status, 1);
  assert.deepEqual(snapshot({ stateDir, statePath, lockPath }), before);

  const stale = fixture(t);
  const staleOwner = ok(stale.primary, ['start', 'manager'], cycle('finished')).lock;
  ok(stale.primary, ['save', staleOwner.token], { completed: 1, stage: 'complete' });
  const finished = snapshot(stale);
  rejected(stale.primary, ['dispatch-and-release', staleOwner.token], /unfinished cycle/, request);
  assert.deepEqual(snapshot(stale), finished);
});

test('a failed handoff save keeps the previous state and the lock', (t) => {
  const { primary, directory, stateDir, statePath, lockPath } = fixture(t);
  const { lock } = ok(primary, ['start', 'manager'], cycle('save-fails'));
  const before = snapshot({ stateDir, statePath, lockPath });
  const result = invoke(primary, ['dispatch-and-release', lock.token], request, failOn(directory, 'fail-save',
    'project-cycle.json', { method: 'renameSync', argument: 1, body: "throw new Error('injected state rename failure');" }));
  assert.equal(result.status, 1);
  assert.match(result.stderr, /injected state rename failure/);
  assert.equal(result.stdout, '');
  assert.equal(result.stderr.includes(lock.token), false);
  assert.deepEqual(snapshot({ stateDir, statePath, lockPath }), before);
  ok(primary, ['dispatch', lock.token], request);
});

test('a failed release after the handoff is saved preserves both and prints no runnable handoff', async (t) => {
  const { primary, directory, stateDir, statePath, lockPath } = fixture(t);
  const { lock } = ok(primary, ['start', 'manager'], cycle('release-fails', { requested: 2 }));
  const result = invoke(primary, ['dispatch-and-release', lock.token], request, failOn(directory, 'fail-release',
    'project-cycle.lock', { method: 'unlinkSync', body: "const e = new Error('EPERM'); e.code = 'EPERM'; throw e;" }));
  assert.equal(result.status, 1);
  assert.equal(result.stdout, '');
  assert.match(result.stderr, /Handoff saved but the lock release failed \(EPERM\).*inspect status.*Do not start a worker/);
  for (const secret of [lock.token, 'roundDispatch', 'prompt']) assert.equal(result.stderr.includes(secret), false);
  assert.deepEqual(readdirSync(stateDir).sort(), ['project-cycle.json', 'project-cycle.lock']);
  const status = ok(primary, ['status']);
  assert.equal(status.lock.sessionId, 'manager');
  assert.equal(status.state.roundDispatch.number, 1);
  assert.equal(status.state.roundDispatch.claimedBy, null);
  assert.equal(JSON.parse(readFileSync(lockPath, 'utf8')).token, lock.token);
  assert.equal(JSON.parse(readFileSync(statePath, 'utf8')).completed, 0);

  // The same live owner finishes with the held token. The existing release gives up ownership; the
  // stored handoff then remains the only one a worker can accept.
  ok(primary, ['release', lock.token]);
  const { roundDispatch } = ok(primary, ['status']).state;
  const claims = await Promise.all(['late-a', 'late-b'].map((id) =>
    compete(primary, ['claim', id, 'release-fails', roundDispatch.id])));
  assert.equal(claims.filter((claim) => claim.result).length, 1);
});

test('the handoff command is refused while a PR operation is active, interrupted or unresolved', (t) => {
  const { primary, stateDir, statePath, lockPath } = fixture(t);
  const { lock } = ok(primary, ['start', 'manager'], cycle('pr-boundary'));
  const marker = join(stateDir, 'pr-flow.active');

  // An interrupted or running PR tool leaves its marker, even before it has saved a pending operation.
  writeFileSync(marker, '4242\n');
  const withMarker = snapshot({ stateDir, statePath, lockPath });
  rejected(primary, ['dispatch-and-release', lock.token], /PR operation is active or needs recovery/, request);
  assert.deepEqual(snapshot({ stateDir, statePath, lockPath }), withMarker);
  assert.equal(readFileSync(marker, 'utf8'), '4242\n');
  rmSync(marker);

  // An unresolved result stays protected even after the marker is gone, until it is reconciled.
  const pending = { type: 'pr-flow', action: 'create', head: 'hansam/task' };
  ok(primary, ['save', lock.token], { pendingOperation: pending });
  const unresolved = snapshot({ stateDir, statePath, lockPath });
  rejected(primary, ['dispatch-and-release', lock.token], /pending operation must be reconciled/, request);
  assert.deepEqual(snapshot({ stateDir, statePath, lockPath }), unresolved);
  assert.equal(existsSync(marker), false);

  // Once resolved, the handoff proceeds and the marker is not left behind.
  ok(primary, ['save', lock.token], { pendingOperation: null });
  ok(primary, ['dispatch-and-release', lock.token], request);
  assert.equal(existsSync(marker), false);
  assert.equal(existsSync(lockPath), false);
});

test('the PR marker is held while the handoff is stored and the lock is released', (t) => {
  const { primary, directory, stateDir } = fixture(t);
  const { lock } = ok(primary, ['start', 'manager'], cycle('marker-held'));
  const observed = join(directory, 'marker-observed.txt');
  const result = invoke(primary, ['dispatch-and-release', lock.token], request, failOn(directory, 'observe-release',
    'project-cycle.lock', { method: 'unlinkSync', body: `
      fs.writeFileSync(${JSON.stringify(observed)}, String(fs.existsSync(${JSON.stringify(join(stateDir, 'pr-flow.active'))})));
    ` }));
  assert.equal(result.status, 0, result.stderr);
  assert.equal(readFileSync(observed, 'utf8'), 'true');
  assert.equal(existsSync(join(stateDir, 'pr-flow.active')), false);
});

test('an older or different release cannot hand off and keeps its lock', (t) => {
  const { primary } = fixture(t);
  const installed = installation(t, '3.0.0');
  const { lock } = JSON.parse(viaInstall(installed, primary, ['start', 'manager'], cycle('versioned')).stdout);
  installed.setVersion('3.0.1');
  const result = viaInstall(installed, primary, ['dispatch-and-release', lock.token], request);
  assert.equal(result.status, 1);
  assert.match(result.stderr, /started with Hansam 3\.0\.0.*installed release is 3\.0\.1/);
  assert.equal(JSON.parse(viaInstall(installed, primary, ['status']).stdout).lock.sessionId, 'manager');
  installed.setVersion('3.0.0');
  assert.equal(viaInstall(installed, primary, ['dispatch-and-release', lock.token], request).status, 0);
});

test('a PR marker that cannot be removed makes the handoff non-successful and keeps earlier errors', async (t) => {
  const eperm = "const e = new Error('EPERM'); e.code = 'EPERM'; throw e;";
  const markerFails = (directory, name) => failOn(directory, name, 'pr-flow.active', { method: 'unlinkSync', body: eperm });

  // Stored and released, then only the marker cleanup fails: no runnable output, state reflects reality.
  const first = fixture(t);
  const { lock } = ok(first.primary, ['start', 'manager'], cycle('marker-stuck', { requested: 2 }));
  const result = invoke(first.primary, ['dispatch-and-release', lock.token], request, markerFails(first.directory, 'stuck'));
  assert.equal(result.status, 1);
  assert.equal(result.stdout, '');
  assert.match(result.stderr, /Handoff saved and the lock released, but the PR marker could not be removed \(EPERM\).*PR recovery procedure.*Do not start a worker/);
  for (const secret of [lock.token, 'roundDispatch', 'prompt']) assert.equal(result.stderr.includes(secret), false);
  const marker = join(first.stateDir, 'pr-flow.active');
  assert.equal(existsSync(marker), true);
  assert.equal(existsSync(first.lockPath), false);
  const { roundDispatch } = ok(first.primary, ['status']).state;
  assert.equal(roundDispatch.number, 1);
  // The PR tool stays blocked by the leftover marker; after the marker is recovered the original handoff is usable.
  rejected(first.primary, ['dispatch-and-release', lock.token], /missing or belongs to another owner/, request);
  rmSync(marker);
  assert.equal(ok(first.primary, ['claim', 'worker', 'marker-stuck', roundDispatch.id]).state.roundDispatch.claimedBy, 'worker');

  // A release failure and a marker failure together report both, without a runnable handoff.
  const both = fixture(t);
  const bothOwner = ok(both.primary, ['start', 'manager'], cycle('both-fail')).lock;
  const releaseFails = failOn(both.directory, 'release-too', 'project-cycle.lock', { method: 'unlinkSync', body: eperm });
  const combined = invoke(both.primary, ['dispatch-and-release', bothOwner.token], request,
    [...releaseFails, ...markerFails(both.directory, 'marker-too')]);
  assert.equal(combined.status, 1);
  assert.equal(combined.stdout, '');
  assert.match(combined.stderr, /Handoff saved but the lock release failed \(EPERM\).*Do not start a worker; the PR marker could not be removed \(EPERM\)/);
  assert.equal(combined.stderr.includes(bothOwner.token), false);
  assert.equal(existsSync(both.lockPath), true);
  assert.equal(ok(both.primary, ['status']).state.roundDispatch.number, 1);

  // A failure before anything is stored keeps its own error, and the state and lock stay unchanged.
  const early = fixture(t);
  const earlyOwner = ok(early.primary, ['start', 'manager'], cycle('early-fail')).lock;
  const before = snapshot(early);
  const saveFails = failOn(early.directory, 'save-too', 'project-cycle.json',
    { method: 'renameSync', argument: 1, body: "throw new Error('injected state rename failure');" });
  const stuck = invoke(early.primary, ['dispatch-and-release', earlyOwner.token], request,
    [...saveFails, ...markerFails(early.directory, 'marker-early')]);
  assert.equal(stuck.status, 1);
  assert.match(stuck.stderr, /injected state rename failure; the PR marker could not be removed \(EPERM\)/);
  assert.deepEqual(readFileSync(early.statePath), before.state);
  assert.deepEqual(readFileSync(early.lockPath), before.lock);
});
