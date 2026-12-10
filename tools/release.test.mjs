import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const script = fileURLToPath(new URL('./release.mjs', import.meta.url));
const identity = {
  GIT_AUTHOR_NAME: 'test', GIT_AUTHOR_EMAIL: 'test@example.com',
  GIT_COMMITTER_NAME: 'test', GIT_COMMITTER_EMAIL: 'test@example.com',
};
const manifestText = (version) => `{\n  "name": "hansam",\n  "version": "${version}"\n}\n`;

function setup(t) {
  const root = realpathSync.native(mkdtempSync(join(tmpdir(), 'hansam-release-')));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const remote = join(root, 'remote.git');
  const work = join(root, 'work');
  const git = (cwd, ...args) => execFileSync('git', args, { cwd, encoding: 'utf8', env: { ...process.env, ...identity } }).trim();
  git(root, 'init', '--quiet', '--bare', '--initial-branch=main', remote);
  git(root, 'clone', '--quiet', remote, work);
  git(work, 'switch', '-c', 'main');
  mkdirSync(join(work, '.claude-plugin'));
  writeFileSync(join(work, '.claude-plugin', 'plugin.json'), manifestText('3.0.0-dev'));
  git(work, 'add', '.');
  git(work, 'commit', '--quiet', '-m', 'init');
  git(work, 'push', '--quiet', 'origin', 'main');
  const release = (...args) => spawnSync(process.execPath, [script, ...args], { cwd: work, encoding: 'utf8', env: { ...process.env, ...identity } });
  const remoteRef = (ref) => git(work, 'ls-remote', 'origin', ref).split('\t')[0];
  const remoteVersion = (ref) => JSON.parse(git(work, 'show', `${ref}:.claude-plugin/plugin.json`)).version;
  /** Prepares a release PR branch and merges it into main like the GitHub merge button does. Leaves HEAD on the merged commit. */
  const mergeRelease = (version, method = 'merge') => {
    assert.equal(release('prepare', version).status, 0);
    git(work, 'push', '--quiet', 'origin', `release-v${version}`);
    git(work, 'switch', '--quiet', 'main');
    if (method === 'merge') git(work, 'merge', '--quiet', '--no-ff', '-m', `Merge release-v${version}`, `release-v${version}`);
    if (method === 'squash') {
      git(work, 'merge', '--quiet', '--squash', `release-v${version}`);
      git(work, 'commit', '--quiet', '-m', `Release v${version} (#1)`);
    }
    if (method === 'rebase') git(work, 'merge', '--quiet', '--ff-only', `release-v${version}`);
    git(work, 'push', '--quiet', 'origin', 'main');
    return git(work, 'rev-parse', 'HEAD');
  };
  const mainCommit = (message) => {
    git(work, 'commit', '--quiet', '--allow-empty', '-m', message);
    git(work, 'push', '--quiet', 'origin', 'main');
  };
  return { git, work, root, remote, release, remoteRef, remoteVersion, mergeRelease, mainCommit };
}

for (const method of ['merge', 'squash', 'rebase']) {
  test(`first release publishes the ${method}-merged main commit to release and the tag`, (t) => {
    const { release, remoteRef, remoteVersion, mergeRelease } = setup(t);
    const merged = mergeRelease('3.0.0', method);
    assert.equal(remoteRef('refs/heads/release'), '', 'merging alone publishes nothing');
    const result = release('publish', '3.0.0');
    assert.equal(result.status, 0, result.stderr);
    assert.equal(remoteRef('refs/heads/main'), merged);
    assert.equal(remoteRef('refs/heads/release'), merged);
    assert.equal(remoteRef('refs/tags/v3.0.0'), merged);
    assert.equal(remoteVersion('origin/main'), '3.0.0');
  });
}

test('a later release fast-forwards release, publishes the merged commit even if main moved on, and is safe to repeat', (t) => {
  const { git, work, release, remoteRef, mergeRelease, mainCommit } = setup(t);
  const first = mergeRelease('3.0.0');
  assert.equal(release('publish', '3.0.0').status, 0);

  mainCommit('feature');
  const second = mergeRelease('3.0.1');
  mainCommit('merged before the workflow ran');
  const moved = remoteRef('refs/heads/main');
  git(work, 'fetch', '--quiet', 'origin');
  git(work, 'checkout', '--quiet', '--detach', second);
  const result = release('publish', '3.0.1');
  assert.equal(result.status, 0, result.stderr);
  assert.equal(remoteRef('refs/heads/release'), second, 'release is the merged commit, not the newer main tip');
  assert.equal(remoteRef('refs/tags/v3.0.1'), second);
  assert.equal(remoteRef('refs/tags/v3.0.0'), first);
  assert.equal(remoteRef('refs/heads/main'), moved);
  git(work, 'merge-base', '--is-ancestor', first, second);

  const again = release('publish', '3.0.1');
  assert.equal(again.status, 0, again.stderr);
  assert.match(again.stdout, /already published/);
  assert.equal(remoteRef('refs/heads/release'), second);
});

test('prepare rejects invalid, used, equal and lower versions and existing release branches', (t) => {
  const { git, work, release, remoteRef, mergeRelease, mainCommit } = setup(t);
  for (const bad of ['v3.0.0', '3.0', '3.0.0-rc.1', '03.0.0', '3.0.0 ', '']) {
    const result = release('prepare', bad);
    assert.equal(result.status, 1, bad);
    assert.match(result.stderr, /Version must be/);
  }
  mergeRelease('3.0.0');
  assert.equal(release('publish', '3.0.0').status, 0);
  mainCommit('feature');
  const before = remoteRef('refs/heads/release');
  for (const [version, message] of [['3.0.0', /already exists/], ['2.9.9', /must be higher/]]) {
    const result = release('prepare', version);
    assert.equal(result.status, 1, version);
    assert.match(result.stderr, message);
  }
  assert.equal(release('prepare', '3.1.0').status, 0);
  git(work, 'push', '--quiet', 'origin', 'release-v3.1.0');
  git(work, 'switch', '--quiet', 'main');
  assert.match(release('prepare', '3.1.0').stderr, /release-v3\.1\.0 already exists/);
  assert.equal(remoteRef('refs/heads/release'), before);
});

test('a tag higher than release also blocks lower versions', (t) => {
  const { git, work, release } = setup(t);
  git(work, 'tag', 'v4.0.0');
  git(work, 'push', '--quiet', 'origin', 'v4.0.0');
  assert.match(release('prepare', '3.5.0').stderr, /must be higher than the latest release 4\.0\.0/);
});

test('only an up-to-date clean main can prepare, and a diverged release is rejected', (t) => {
  const { git, work, root, remote, release, mainCommit } = setup(t);
  const other = join(root, 'other');
  git(root, 'clone', '--quiet', remote, other);
  git(other, 'commit', '--quiet', '--allow-empty', '-m', 'moved');
  git(other, 'push', '--quiet', 'origin', 'main');
  assert.match(release('prepare', '3.0.0').stderr, /not the current origin\/main/);
  git(work, 'pull', '--quiet', '--ff-only', 'origin', 'main');

  writeFileSync(join(work, 'dirty.txt'), 'x');
  assert.match(release('prepare', '3.0.0').stderr, /clean/);
  rmSync(join(work, 'dirty.txt'));

  git(work, 'switch', '--quiet', '-c', 'topic');
  assert.match(release('prepare', '3.0.0').stderr, /main branch/);
  git(work, 'switch', '--quiet', 'main');

  git(work, 'switch', '--quiet', '-c', 'release');
  git(work, 'commit', '--quiet', '--allow-empty', '-m', 'diverged');
  git(work, 'push', '--quiet', 'origin', 'release');
  git(work, 'switch', '--quiet', 'main');
  mainCommit('after');
  assert.match(release('prepare', '3.0.0').stderr, /not an ancestor/);
});

test('publish refuses commits that are not a merged version-only release change', (t) => {
  const { git, work, release, remoteRef, mergeRelease, mainCommit } = setup(t);
  // The release branch exists but is not merged.
  assert.equal(release('prepare', '3.0.0').status, 0);
  assert.match(release('publish', '3.0.0').stderr, /not on main/);
  git(work, 'switch', '--quiet', 'main');
  git(work, 'branch', '-D', 'release-v3.0.0');

  // The version in the manifest differs from the release branch name.
  mergeRelease('3.0.0');
  assert.match(release('publish', '3.0.1').stderr, /is not at 3\.0\.1/);

  // The merge carries more than the version.
  writeFileSync(join(work, 'extra.txt'), 'x');
  git(work, 'add', '.');
  writeFileSync(join(work, '.claude-plugin', 'plugin.json'), manifestText('3.0.1'));
  git(work, 'commit', '--quiet', '-am', 'sneaky');
  git(work, 'push', '--quiet', 'origin', 'main');
  assert.match(release('publish', '3.0.1').stderr, /not a version-only change/);

  // Only the version changes, but other manifest fields changed too.
  writeFileSync(join(work, '.claude-plugin', 'plugin.json'), manifestText('3.0.2').replace('hansam', 'other'));
  git(work, 'commit', '--quiet', '-am', 'rename');
  git(work, 'push', '--quiet', 'origin', 'main');
  assert.match(release('publish', '3.0.2').stderr, /not a version-only change/);
  mainCommit('plain');
  assert.equal(remoteRef('refs/heads/release'), '');
  assert.equal(remoteRef('refs/tags/v3.0.0'), '');
});

test('publish rejects a tag that points elsewhere and a rejected push leaves the remote unchanged', (t) => {
  const { git, work, remote, release, remoteRef, mergeRelease } = setup(t);
  const base = git(work, 'rev-parse', 'HEAD');
  mergeRelease('3.0.0');
  git(work, 'tag', 'v3.0.0', base);
  git(work, 'push', '--quiet', 'origin', 'v3.0.0');
  assert.match(release('publish', '3.0.0').stderr, /already points at/);
  git(work, 'push', '--quiet', 'origin', ':refs/tags/v3.0.0');
  git(work, 'tag', '-d', 'v3.0.0');

  writeFileSync(join(remote, 'hooks', 'update'), '#!/bin/sh\n[ "$1" = refs/heads/release ] && { echo "rejected" >&2; exit 1; }\nexit 0\n', { mode: 0o755 });
  const result = release('publish', '3.0.0');
  assert.equal(result.status, 1);
  assert.match(result.stderr, /Nothing was published/);
  assert.equal(remoteRef('refs/heads/release'), '');
  assert.equal(remoteRef('refs/tags/v3.0.0'), '');
});
