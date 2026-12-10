import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const script = fileURLToPath(new URL('./release.mjs', import.meta.url));
const identity = {
  GIT_AUTHOR_NAME: 'test', GIT_AUTHOR_EMAIL: 'test@example.com',
  GIT_COMMITTER_NAME: 'test', GIT_COMMITTER_EMAIL: 'test@example.com',
};

function setup(t, version = '3.0.0-dev') {
  const root = realpathSync.native(mkdtempSync(join(tmpdir(), 'hansam-release-')));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const remote = join(root, 'remote.git');
  const work = join(root, 'work');
  const git = (cwd, ...args) => execFileSync('git', args, { cwd, encoding: 'utf8', env: { ...process.env, ...identity } }).trim();
  git(root, 'init', '--quiet', '--bare', '--initial-branch=main', remote);
  git(root, 'clone', '--quiet', remote, work);
  git(work, 'switch', '-c', 'main');
  mkdirSync(join(work, '.claude-plugin'));
  writeFileSync(join(work, '.claude-plugin', 'plugin.json'), `{\n  "name": "hansam",\n  "version": "${version}"\n}\n`);
  git(work, 'add', '.');
  git(work, 'commit', '--quiet', '-m', 'init');
  git(work, 'push', '--quiet', 'origin', 'main');
  const release = (...args) => spawnSync(process.execPath, [script, ...args], { cwd: work, encoding: 'utf8', env: { ...process.env, ...identity } });
  const advanceMain = (message) => {
    // Another clone moves origin/main, as a merged PR would.
    const other = join(root, `other-${message}`);
    git(root, 'clone', '--quiet', remote, other);
    git(other, 'commit', '--quiet', '--allow-empty', '-m', message);
    git(other, 'push', '--quiet', 'origin', 'main');
  };
  const remoteRef = (ref) => git(work, 'ls-remote', 'origin', ref).split('\t')[0];
  const remoteVersion = (ref) => JSON.parse(git(work, 'show', `${ref}:.claude-plugin/plugin.json`)).version;
  return { git, work, release, advanceMain, remoteRef, remoteVersion };
}

test('first release creates release and tag at the same verified commit as main', (t) => {
  const { git, work, release, remoteRef, remoteVersion } = setup(t);
  let result = release('prepare', '3.0.0');
  assert.equal(result.status, 0, result.stderr);
  assert.equal(remoteRef('refs/heads/release'), '', 'prepare publishes nothing');
  result = release('publish', '3.0.0');
  assert.equal(result.status, 0, result.stderr);

  const head = git(work, 'rev-parse', 'HEAD');
  assert.equal(remoteRef('refs/heads/main'), head);
  assert.equal(remoteRef('refs/heads/release'), head);
  assert.equal(remoteRef('refs/tags/v3.0.0'), head);
  git(work, 'fetch', '--quiet', 'origin');
  assert.equal(remoteVersion('origin/release'), '3.0.0');
  assert.equal(remoteVersion('origin/main'), '3.0.0');
});

test('a later release fast-forwards release and keeps the history', (t) => {
  const { git, work, release, advanceMain, remoteRef } = setup(t);
  assert.equal(release('prepare', '3.0.0').status, 0);
  assert.equal(release('publish', '3.0.0').status, 0);
  const first = remoteRef('refs/heads/release');

  advanceMain('feature');
  git(work, 'pull', '--quiet', '--ff-only', 'origin', 'main');
  assert.equal(release('prepare', '3.0.1').status, 0);
  assert.equal(release('publish', '3.0.1').status, 0);
  const head = git(work, 'rev-parse', 'HEAD');
  assert.equal(remoteRef('refs/heads/release'), head);
  assert.equal(remoteRef('refs/tags/v3.0.1'), head);
  assert.equal(remoteRef('refs/tags/v3.0.0'), first);
  git(work, 'fetch', '--quiet', 'origin');
  git(work, 'merge-base', '--is-ancestor', first, head);
});

test('invalid, used, equal and lower versions are rejected before anything changes', (t) => {
  const { git, work, release, advanceMain, remoteRef } = setup(t);
  for (const bad of ['v3.0.0', '3.0', '3.0.0-rc.1', '03.0.0', '3.0.0 ', '']) {
    const result = release('prepare', bad);
    assert.equal(result.status, 1, bad);
    assert.match(result.stderr, /Version must be/);
  }
  assert.equal(release('prepare', '3.0.0').status, 0);
  assert.equal(release('publish', '3.0.0').status, 0);
  advanceMain('feature');
  git(work, 'pull', '--quiet', '--ff-only', 'origin', 'main');
  const before = [remoteRef('refs/heads/main'), remoteRef('refs/heads/release')];
  for (const [version, message] of [['3.0.0', /already exists/], ['2.9.9', /must be higher/], ['2.0.0', /must be higher/]]) {
    const result = release('prepare', version);
    assert.equal(result.status, 1, version);
    assert.match(result.stderr, message);
  }
  assert.deepEqual([remoteRef('refs/heads/main'), remoteRef('refs/heads/release')], before);
  assert.equal(git(work, 'status', '--porcelain'), '');
});

test('a tag higher than the release branch also blocks lower versions', (t) => {
  const { git, work, release } = setup(t);
  git(work, 'tag', 'v4.0.0');
  git(work, 'push', '--quiet', 'origin', 'v4.0.0');
  const result = release('prepare', '3.5.0');
  assert.equal(result.status, 1);
  assert.match(result.stderr, /must be higher than the latest release 4\.0\.0/);
});

test('only an up-to-date clean main can prepare a release', (t) => {
  const { git, work, release, advanceMain } = setup(t);
  advanceMain('moved');
  assert.match(release('prepare', '3.0.0').stderr, /not the current origin\/main/);
  git(work, 'pull', '--quiet', '--ff-only', 'origin', 'main');

  writeFileSync(join(work, 'dirty.txt'), 'x');
  assert.match(release('prepare', '3.0.0').stderr, /clean/);
  rmSync(join(work, 'dirty.txt'));

  git(work, 'switch', '--quiet', '-c', 'topic');
  assert.match(release('prepare', '3.0.0').stderr, /main branch/);
});

test('a release branch that is not an ancestor of main is rejected', (t) => {
  const { git, work, release } = setup(t);
  git(work, 'switch', '--quiet', '-c', 'release');
  git(work, 'commit', '--quiet', '--allow-empty', '-m', 'diverged');
  git(work, 'push', '--quiet', 'origin', 'release');
  git(work, 'switch', '--quiet', 'main');
  assert.match(release('prepare', '3.0.0').stderr, /not an ancestor/);
});

test('if main moves after prepare, nothing is published and the remote is unchanged', (t) => {
  const { work, release, advanceMain, remoteRef } = setup(t);
  const before = remoteRef('refs/heads/main');
  assert.equal(release('prepare', '3.0.0').status, 0);
  advanceMain('merged during the run');
  const moved = remoteRef('refs/heads/main');
  assert.notEqual(moved, before);

  const result = release('publish', '3.0.0');
  assert.equal(result.status, 1);
  assert.match(result.stderr, /Nothing was published/);
  assert.equal(remoteRef('refs/heads/main'), moved);
  assert.equal(remoteRef('refs/heads/release'), '');
  assert.equal(remoteRef('refs/tags/v3.0.0'), '');
  assert.equal(readFileSync(join(work, '.claude-plugin', 'plugin.json'), 'utf8').includes('"3.0.0"'), true);
});

test('a rejected main push blocks release and tag too (protected main)', (t) => {
  const { git, work, release, remoteRef } = setup(t);
  const hook = join(work, '..', 'remote.git', 'hooks', 'update');
  writeFileSync(hook, '#!/bin/sh\n[ "$1" = refs/heads/main ] && { echo "protected branch" >&2; exit 1; }\nexit 0\n', { mode: 0o755 });
  const main = remoteRef('refs/heads/main');
  assert.equal(release('prepare', '3.0.0').status, 0);
  const result = release('publish', '3.0.0');
  assert.equal(result.status, 1);
  assert.match(result.stderr, /Nothing was published/);
  assert.equal(remoteRef('refs/heads/main'), main);
  assert.equal(remoteRef('refs/heads/release'), '');
  assert.equal(remoteRef('refs/tags/v3.0.0'), '');
  assert.ok(git(work, 'tag', '--list', 'v3.0.0'), 'the local candidate is kept for inspection');
});

test('publish refuses a commit that is not the tagged release commit', (t) => {
  const { git, work, release } = setup(t);
  assert.equal(release('prepare', '3.0.0').status, 0);
  git(work, 'commit', '--quiet', '--allow-empty', '-m', 'extra');
  assert.match(release('publish', '3.0.0').stderr, /does not point at HEAD/);
});
