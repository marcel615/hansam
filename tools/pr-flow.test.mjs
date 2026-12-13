import assert from 'node:assert/strict';
import { mkdtempSync, realpathSync, rmdirSync, unlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { runPrFlow } from './cycle/pr-flow.mjs';
import { claudeUsage, codexUsage } from './cli-usage.mjs';

const baseSha = 'a'.repeat(40);
const headSha = 'b'.repeat(40);
const mergeSha = 'c'.repeat(40);
const cwd = realpathSync.native(process.cwd());
const request = { action: 'push', base: 'main', head: 'hansam/task', baseSha, headSha,
  runId: 'cycle-1', ownerToken: '00000000-0000-4000-8000-000000000001' };

function fixture(directory) {
  const settings = { baseSha, headSha, remoteHead: null, pull: null,
    allowed: true, denyState: false, loseResponse: false, checkedOut: request.head, localBase: baseSha };
  const cycle = { runId: request.runId, pendingOperation: null };
  const calls = [];
  const changes = [];
  const ok = (value) => ({ status: 0, stdout: typeof value === 'string' ? value : JSON.stringify(value) });
  const command = (file, args, options) => {
    calls.push([file, ...args]);
    if (file === process.execPath) {
      if (args[2] === 'status') return ok({ directory, state: cycle, lock: { runId: cycle.runId } });
      assert.equal(args[2], 'save');
      if (settings.denyState) return { status: 1, stdout: '' };
      Object.assign(cycle, JSON.parse(options.input));
      return ok({ state: cycle });
    }
    if (file === 'git') {
      if (args[0] === 'config') return settings.mirror ? ok('true') : { status: 1, stdout: '' };
      if (args[0] === 'push') {
        assert.equal(cycle.pendingOperation.type, 'pr-flow');
        assert.ok(args.includes('--no-follow-tags') && args.includes('--recurse-submodules=no'));
        changes.push(args);
        settings.remoteHead = args.at(-1).startsWith(':') ? null : headSha;
        return settings.loseResponse ? { status: 1 } : ok('');
      }
      if (args[0] === 'merge-base') return ok('');
      if (args[0] === 'merge') {
        changes.push(args);
        settings.localBase = args.at(-1);
        return ok('');
      }
      if (args[0] === 'update-ref') {
        assert.deepEqual(args, ['update-ref', '--no-deref', '-d', 'refs/heads/' + request.head, headSha]);
        changes.push(args);
        settings.headSha = null;
        return ok('');
      }
      if (args[0] === 'rev-parse' && args[1] === '--verify') {
        return settings.headSha ? ok(settings.headSha) : { status: 128, stdout: '' };
      }
      if (args[0] === 'rev-parse' && args[1] === 'refs/heads/main') return ok(settings.localBase);
      if (args[0] === 'rev-parse') return ok(cwd);
      if (args[0] === 'remote') {
        assert.ok(args.includes('--all'));
        return ok(settings.multipleRemotes && args.includes('--push')
          ? 'https://github.com/example/project.git\nhttps://github.com/other/project.git'
          : 'https://github.com/example/project.git');
      }
      if (args[0] === 'status') return ok('');
      if (args[0] === 'symbolic-ref') return ok(settings.checkedOut);
      if (args[0] === 'worktree') return ok('branch refs/heads/main\n');
    }
    assert.equal(file, 'fake-gh');
    if (args[0] === 'pr' && args.includes('--watch')) return ok('');
    const path = args[3];
    if (path === 'user') return ok({ login: 'reviewed-account' });
    if (path === 'repos/example/project') return ok({ full_name: 'example/project', visibility: 'public',
      archived: false, default_branch: 'main', permissions: { push: settings.allowed }, allow_squash_merge: true });
    if (path.includes('/rules/branches/')) return ok([[]]);
    if (path.includes('/branches/')) return ok({ commit: { sha: settings.baseSha }, protected: false });
    if (path.includes('matching-refs')) return ok(settings.remoteHead
      ? [{ ref: 'refs/heads/' + request.head, object: { sha: settings.remoteHead } }] : []);
    if (path.endsWith('/pulls') && args.includes('GET')) return ok([settings.pull ? [settings.pull] : []]);
    if (path.endsWith('/pulls') && args.includes('POST')) {
      assert.equal(cycle.pendingOperation.type, 'pr-flow');
      assert.deepEqual(JSON.parse(options.input), { title: '한글 제목', body: '원본 근거', base: request.base, head: request.head });
      changes.push(args);
      settings.pull = openPull();
      return ok(settings.pull);
    }
    if (path.endsWith('/pulls/7')) return ok(settings.pull);
    assert.fail('Unexpected command: ' + args.join(' '));
  };
  const flow = (mode, overrides = {}) => runPrFlow(cwd, mode, { ...request, ...overrides },
    { run: command, locate: () => 'fake-gh', ...(directory ? {} : { serialize: (_directory, work) => work() }) });
  const apply = async (overrides) => {
    const plan = await flow('inspect', overrides);
    return flow('apply', { ...overrides, fingerprint: plan.fingerprint });
  };
  return { settings, cycle, calls, changes, flow, apply };
}

function openPull() {
  return { number: 7, state: 'open', draft: false, mergeable: true, auto_merge: null,
    title: '한글 제목', body: '원본 근거',
    base: { ref: request.base, repo: { full_name: 'example/project' } },
    head: { ref: request.head, sha: headSha, repo: { full_name: 'example/project' } } };
}

test('lost push response leaves pending intent and reconciles without a second push', async () => {
  const f = fixture();
  f.settings.loseResponse = true;
  assert.equal((await f.apply()).outcome, 'unknown');
  await assert.rejects(f.apply(), /remains pending/);
  assert.equal((await f.flow('reconcile')).outcome, 'confirmed');
  assert.equal(f.cycle.pendingOperation, null);
  assert.equal(f.changes.length, 1);
  assert.ok(f.changes[0].includes('--force-with-lease=refs/heads/hansam/task:'));
});

test('permission, state save and moved-base failures cause no writes', async () => {
  const f = fixture();
  f.settings.allowed = false;
  await assert.rejects(f.apply(), /permission/);
  f.settings.allowed = true;
  f.settings.denyState = true;
  await assert.rejects(f.apply(), /could not be confirmed/);
  f.settings.denyState = false;
  const plan = await f.flow('inspect');
  f.settings.baseSha = mergeSha;
  await assert.rejects(f.flow('apply', { fingerprint: plan.fingerprint }), /differs/);
  assert.equal(f.changes.length, 0);
});

test('ambiguous push URLs and a PR against a different base are blocked before writing', async () => {
  const f = fixture();
  f.settings.multipleRemotes = true;
  await assert.rejects(f.apply(), /origin/);
  f.settings.multipleRemotes = false;
  f.settings.mirror = true;
  await assert.rejects(f.apply(), /Mirror/);
  f.settings.mirror = false;
  f.settings.pull = openPull();
  f.settings.pull.base.ref = 'other-base';
  await assert.rejects(f.apply(), /different base/);
  assert.equal(f.changes.length, 0);
});

test('an active or interrupted runner cannot be bypassed by another call with the same owner', async (t) => {
  const directory = mkdtempSync(join(tmpdir(), '한글 주기 '));
  const marker = join(directory, 'pr-flow.active');
  writeFileSync(marker, '12345\n');
  t.after(() => {
    unlinkSync(marker);
    rmdirSync(directory);
  });
  const f = fixture(directory);
  await assert.rejects(f.apply(), /active or needs recovery/);
  assert.equal(f.changes.length, 0);
  assert.equal(f.cycle.pendingOperation, null);
});

test('guarded path publishes once, waits and only cleans up after an externally confirmed merge', async () => {
  const f = fixture();
  await f.apply();
  await f.flow('reconcile');
  const pr = { action: 'create', title: '한글 제목', body: '원본 근거' };
  assert.equal((await f.apply(pr)).pr, 7);
  assert.equal((await f.flow('reconcile', { action: 'create' })).pr, 7);
  assert.equal((await f.apply(pr)).outcome, 'confirmed');
  assert.equal((await f.flow('wait', { action: 'merge' })).outcome, 'checks-observed');
  assert.equal((await f.flow('inspect', { action: 'merge' })).automaticWrite, false);
  await assert.rejects(f.apply({ action: 'merge' }), /atomically match/);
  assert.equal(f.changes.length, 2);
  await assert.rejects(f.apply({ action: 'delete-remote' }), /merged PR/);
  f.settings.pull = { ...f.settings.pull, state: 'closed', merged_at: 'present', merge_commit_sha: mergeSha };
  f.settings.baseSha = mergeSha;
  f.settings.checkedOut = 'main';
  for (const action of ['sync-base', 'delete-remote', 'delete-local']) {
    assert.equal((await f.apply({ action, baseSha: mergeSha })).outcome, 'waiting');
    assert.equal((await f.flow('reconcile', { action })).outcome, 'confirmed');
  }
  assert.equal(f.changes.length, 5);
  assert.equal(f.cycle.pendingOperation, null);
});

test('usage preserves provider scope, zero and unknown values without double counting', () => {
  assert.equal(codexUsage(), null);
  const codex = codexUsage({ input_tokens: 31, cached_input_tokens: 22, output_tokens: 0 });
  assert.equal(codex.inputTokensIncludingCache, 31);
  assert.equal(codex.outputTokens, 0);
  assert.equal(codex.uncachedInputTokens, null);
  const claude = claudeUsage({ usage: { input_tokens: 7, output_tokens: 0 },
    modelUsage: { sonnet: { inputTokens: 10, cacheReadInputTokens: 30, cacheCreationInputTokens: -1 } } });
  assert.equal(claude.mainLoopTurn.uncachedInputTokens, 7);
  assert.equal(claude.cumulativeByModel[0].uncachedInputTokens, 10);
  assert.equal(claude.cumulativeByModel[0].cacheCreationInputTokens, null);
  assert.equal(claude.modelResponses, null);
});
