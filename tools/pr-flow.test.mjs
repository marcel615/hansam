import assert from 'node:assert/strict';
import { mkdtempSync, realpathSync, rmdirSync, unlinkSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { runPrFlow } from './cycle/pr-flow.mjs';
import { claudeUsage, codexUsage } from './cli-usage.mjs';

const baseSha = 'a'.repeat(40);
const headSha = 'b'.repeat(40);
const mergeSha = 'c'.repeat(40);
const cwd = realpathSync.native(process.cwd());
const target = { action: 'push', repository: 'example/project', account: 'reviewed-account',
  visibility: 'public', base: 'main', head: 'hansam/task', baseSha, headSha };
const owner = { runId: 'cycle-1', ownerToken: '00000000-0000-4000-8000-000000000001' };
const prBody = { title: '한글 제목', body: '원본 근거' };
const content = createHash('sha256').update(JSON.stringify([prBody.title, prBody.body])).digest('hex');

function fixture(directory) {
  const settings = { baseSha, headSha, remoteHead: null, pull: null,
    allowed: true, denyState: false, loseResponse: false, checkedOut: target.head, localBase: baseSha,
    checks: [], required: [] };
  const cycle = { runId: owner.runId, pendingOperation: null };
  const calls = [];
  const changes = [];
  const flows = [];
  let time = 0;
  const ok = (value) => ({ status: 0, stdout: typeof value === 'string' ? value : JSON.stringify(value) });
  const command = (file, args, options) => {
    calls.push([file, ...args]);
    if (file === process.execPath) {
      if (args[2] === 'status') return ok({ directory, state: cycle, lock: settings.released ? null : { runId: cycle.runId } });
      assert.equal(args[2], 'save');
      if (settings.denyState) return { status: 1, stdout: '' };
      Object.assign(cycle, JSON.parse(options.input));
      if (settings.moveAfterIntent && cycle.pendingOperation !== null) settings.baseSha = mergeSha;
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
      if (args[0] === 'merge-base') return settings.ancestryMissing
        || (args[2] === settings.localBase && settings.baseAhead) ? { status: 1 } : ok('');
      if (args[0] === 'cat-file') return settings.objectMissing ? { status: 1 } : ok('');
      if (args[0] === 'fetch') {
        assert.ok(args.includes('--no-write-fetch-head') && args.includes('--refmap='));
        settings.objectMissing = false;
        return ok('');
      }
      if (args[0] === 'merge') {
        changes.push(args);
        settings.localBase = args.at(-1);
        return ok('');
      }
      if (args[0] === 'update-ref') {
        assert.deepEqual(args, ['update-ref', '--no-deref', '-d', 'refs/heads/' + target.head, headSha]);
        changes.push(args);
        settings.headSha = null;
        return ok('');
      }
      if (args[0] === 'rev-parse' && args[1] === '--verify') {
        return settings.headSha ? ok(settings.headSha) : { status: 128, stdout: '' };
      }
      if (args[0] === 'show-ref') return { status: settings.headSha ? 0 : 1 };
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
      if (args[0] === 'worktree') return ok('branch refs/heads/' + (settings.inUse ? target.head : 'main') + '\n');
    }
    assert.equal(file, 'fake-gh');
    if (args[0] === '--version') return ok('gh version 2.103.3');
    if (args[0] === 'pr' && args[1] === 'checks') {
      assert.ok(args.includes('--required') && args.includes('name,bucket,state,link,workflow'));
      if (settings.moveDuringWait) settings.pull.head.sha = mergeSha;
      if (settings.changePolicyAfterCheck) settings.required = ['new-check'];
      return settings.checkFailure ?? (settings.checks.length ? ok(settings.checks)
        : { status: 1, stderr: 'no checks reported on the branch', stdout: '' });
    }
    const path = args[3];
    if (path === 'graphql') return ok({ data: { repository: { ref: { branchProtectionRule: {
      requiresStatusChecks: settings.required.length > 0, requiredStatusCheckContexts: settings.required,
      requiredStatusChecks: settings.required.map((context) => ({ context, app: settings.requiredApp ? { id: 'app' } : null })),
    } } } } });
    if (path === 'user') return ok({ login: 'reviewed-account' });
    if (path === 'repos/example/project') return ok({ full_name: 'example/project', visibility: 'public',
      archived: false, default_branch: 'main', permissions: { push: settings.allowed }, allow_squash_merge: true });
    if (path.includes('/rules/branches/')) return ok([[]]);
    if (path.includes('/branches/')) return ok({ commit: { sha: settings.baseSha }, protected: false });
    if (path.includes('matching-refs')) return ok(settings.remoteHead && !settings.delayVisibility
      ? [{ ref: 'refs/heads/' + target.head, object: { sha: settings.remoteHead } }] : []);
    if (path.endsWith('/pulls') && args.includes('GET')) return ok([settings.pull ? [settings.pull] : []]);
    if (path.endsWith('/pulls') && args.includes('POST')) {
      assert.equal(cycle.pendingOperation.type, 'pr-flow');
      assert.deepEqual(JSON.parse(options.input), { ...prBody, base: target.base, head: target.head });
      changes.push(args);
      settings.pull = openPull();
      if (settings.otherBody) settings.pull.body = settings.otherBody;
      return settings.loseResponse ? { status: 1, stderr: 'connection reset' } : ok(settings.pull);
    }
    if (path.endsWith('/pulls/7')) return ok(settings.pull);
    assert.fail('Unexpected command: ' + args.join(' '));
  };
  const flow = (mode, overrides = {}, inputs = {}) => {
    flows.push(mode);
    return runPrFlow(cwd, mode, { ...target, ...overrides }, {
      ...(mode === 'apply' || mode === 'reconcile' ? owner : {}),
      ...(mode === 'wait' ? { waitSeconds: 0 } : {}), ...inputs,
    }, {
      run: command, locate: (name, ...extra) => {
        assert.equal(name, 'gh');
        assert.deepEqual(extra, []);
        return 'fake-gh';
      },
      now: () => time, sleep: async (ms) => { time += ms; settings.advance?.(); },
      ...(directory ? {} : { serialize: (_directory, work) => work() }),
    });
  };
  return { settings, cycle, calls, changes, flows, flow,
    apply: (overrides, inputs) => flow('apply', overrides, inputs) };
}

function openPull() {
  return { number: 7, state: 'open', draft: false, mergeable: true, auto_merge: null,
    title: '한글 제목', body: '원본 근거',
    base: { ref: target.base, repo: { full_name: 'example/project' } },
    head: { ref: target.head, sha: headSha, repo: { full_name: 'example/project' } } };
}

test('lost push response leaves pending intent and reconciles without a second push', async () => {
  const f = fixture();
  f.settings.loseResponse = true;
  f.settings.delayVisibility = true;
  assert.equal((await f.apply()).outcome, 'unknown');
  await assert.rejects(f.apply(), /remains pending/);
  f.settings.delayVisibility = false;
  assert.equal((await f.flow('reconcile')).outcome, 'confirmed');
  assert.equal(f.cycle.pendingOperation, null);
  assert.equal(f.changes.length, 1);
  assert.ok(f.changes[0].includes('--force-with-lease=refs/heads/hansam/task:'));
});

test('lost push response is still confirmed in one call when the ref can already be read', async () => {
  const f = fixture();
  f.settings.loseResponse = true;
  assert.equal((await f.apply()).outcome, 'confirmed');
  assert.equal(f.cycle.pendingOperation, null);
  assert.deepEqual(f.flows, ['apply']);
});

test('permission, state save and moved-base failures cause no writes', async () => {
  const f = fixture();
  f.settings.allowed = false;
  await assert.rejects(f.apply(), /permission/);
  f.settings.allowed = true;
  f.settings.denyState = true;
  await assert.rejects(f.apply(), /CLI result/);
  f.settings.denyState = false;
  const plan = await f.flow('inspect');
  f.settings.baseSha = mergeSha;
  await assert.rejects(f.apply({}, { fingerprint: plan.fingerprint }), /differs/);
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

test('a handoff that released the managing lock stops a late PR write before any change', async () => {
  const f = fixture();
  f.settings.released = true;
  await assert.rejects(f.apply(), /active cycle does not match/);
  await assert.rejects(f.flow('reconcile'), /active cycle does not match/);
  assert.equal(f.changes.length, 0);
  assert.equal(f.cycle.pendingOperation, null);
  assert.equal(f.calls.some((call) => call[0] === process.execPath && call[3] === 'save'), false);
});

test('guarded path publishes once, waits and only cleans up after an externally confirmed merge', async () => {
  const f = fixture();
  assert.equal((await f.apply()).outcome, 'confirmed');
  const pr = { action: 'create', content };
  assert.equal((await f.apply(pr, prBody)).pr, 7);
  assert.equal((await f.flow('wait', { action: 'merge' })).outcome, 'no-checks');
  f.settings.pull = { ...f.settings.pull, state: 'closed', merged_at: 'present', merge_commit_sha: mergeSha };
  f.settings.baseSha = mergeSha;
  f.settings.objectMissing = true;
  f.settings.checkedOut = 'main';
  for (const action of ['sync-base', 'delete-remote', 'delete-local']) {
    assert.equal((await f.apply({ action, baseSha: mergeSha })).outcome, 'confirmed');
  }
  assert.equal(f.changes.length, 5);
  assert.deepEqual(f.flows, ['apply', 'apply', 'wait', 'apply', 'apply', 'apply']);
  assert.ok(f.calls.some(([file, name]) => file === 'git' && name === 'fetch'));
  assert.equal(f.cycle.pendingOperation, null);
});

test('approval binds identity and content and cannot select an executable or action via stdin', async () => {
  const f = fixture();
  await assert.rejects(f.apply({}, { ghPath: 'other.exe' }), /input fields/);
  await assert.rejects(f.apply({}, { action: 'delete-remote' }), /input fields/);
  await assert.rejects(f.apply({ action: 'create', content }, { ...prBody, body: 'changed' }), /digest/);
  await assert.rejects(f.apply({ repository: 'other/project' }), /origin/);
  await assert.rejects(f.apply({ visibility: 'private' }), /visibility changed/);
  await assert.rejects(f.apply({ account: 'other-user' }), /account/);
  assert.equal(f.changes.length, 0);
});

test('movement after saving intent clears the intent without issuing a write', async () => {
  const f = fixture();
  f.settings.moveAfterIntent = true;
  assert.equal((await f.apply()).outcome, 'target-changed');
  assert.equal(f.cycle.pendingOperation, null);
  assert.equal(f.changes.length, 0);
});

test('lost PR response is reconciled only for the original title and body', async () => {
  const f = fixture();
  await f.apply();
  f.settings.loseResponse = true;
  f.settings.otherBody = 'different body';
  assert.equal((await f.apply({ action: 'create', content }, prBody)).outcome, 'unknown');
  assert.equal((await f.flow('reconcile', { action: 'create' })).outcome, 'unknown');
  f.settings.pull.body = prBody.body;
  assert.equal((await f.flow('reconcile', { action: 'create' })).pr, 7);
  assert.equal(f.cycle.pendingOperation, null);
  assert.equal(f.changes.length, 2);
});

test('checks distinguish absence, missing requirements, pending, failure, target movement and read errors', async () => {
  const f = fixture();
  f.settings.remoteHead = headSha;
  f.settings.pull = openPull();
  const wait = (options) => f.flow('wait', { action: 'merge' }, options);
  assert.equal((await wait()).outcome, 'no-checks');
  f.settings.required = ['build'];
  assert.deepEqual((await wait()).missing, ['build']);
  assert.equal((await wait()).outcome, 'checks-not-run');
  const check = { name: 'build', bucket: 'pending', link: 'https://github.com/example/project/actions/runs/5' };
  f.settings.checks = [check];
  assert.equal((await wait()).outcome, 'checks-pending');
  f.settings.advance = () => { check.bucket = 'pass'; };
  assert.equal((await wait({ waitSeconds: 90 })).outcome, 'checks-passed');
  check.bucket = 'fail';
  assert.equal((await wait()).checks[0].link, check.link);
  assert.equal((await wait()).outcome, 'checks-failed');
  f.settings.requiredApp = true;
  assert.equal((await wait()).outcome, 'checks-unavailable');
  f.settings.requiredApp = false;
  f.settings.checkFailure = { status: 1, stderr: 'HTTP 403: sensitive data', stdout: '' };
  const failedRead = await wait();
  assert.equal(failedRead.outcome, 'checks-unavailable');
  assert.equal(failedRead.reason, 'permission');
  f.settings.moveDuringWait = true;
  assert.equal((await wait()).outcome, 'target-changed');
  const changed = fixture();
  changed.settings.remoteHead = headSha;
  changed.settings.pull = openPull();
  changed.settings.changePolicyAfterCheck = true;
  assert.equal((await changed.flow('wait', { action: 'merge' })).outcome, 'checks-policy-changed');
});

test('cleanup is blocked if the merged object or another worktree makes it unsafe', async () => {
  const f = fixture();
  f.settings.pull = { ...openPull(), state: 'closed', merged_at: 'present', merge_commit_sha: mergeSha };
  f.settings.remoteHead = headSha;
  f.settings.ancestryMissing = true;
  await assert.rejects(f.apply({ action: 'delete-remote' }), /not confirmed on base/);
  f.settings.ancestryMissing = false;
  f.settings.baseAhead = true;
  f.settings.checkedOut = 'main';
  await assert.rejects(f.apply({ action: 'sync-base' }), /outside the verified remote base/);
  f.settings.inUse = true;
  await assert.rejects(f.apply({ action: 'delete-remote' }), /users/);
  assert.equal(f.changes.length, 0);
});

test('usage preserves provider scope, zero and unknown values without double counting', () => {
  assert.equal(codexUsage(), null);
  const codex = codexUsage({ input_tokens: 31, cached_input_tokens: 22, output_tokens: 0 });
  assert.equal(codex.inputTokensIncludingCache, 31);
  assert.equal(codex.outputTokens, 0);
  assert.equal(codex.uncachedInputTokens, null);
  const claude = claudeUsage({ usage: { input_tokens: 7, output_tokens: 0 },
    modelUsage: { 'sonnet[1m]': { inputTokens: 10, cacheReadInputTokens: 30, cacheCreationInputTokens: -1 }, invalid: null } });
  assert.equal(claude.mainLoopTurn.uncachedInputTokens, 7);
  assert.equal(claude.cumulativeByModel[0].uncachedInputTokens, 10);
  assert.equal(claude.cumulativeByModel[0].cacheCreationInputTokens, null);
  assert.equal(claude.cumulativeByModel[0].model, 'sonnet[1m]');
  assert.equal(claude.excludedModelEntries, 1);
  assert.equal(claude.modelResponses, null);
});
