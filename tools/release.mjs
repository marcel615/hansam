import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const manifest = '.claude-plugin/plugin.json';
const semver = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/;

const fail = (message) => {
  throw new Error(message);
};
const git = (...args) => execFileSync('git', args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
const isAncestor = (ancestor, descendant) => {
  try {
    git('merge-base', '--is-ancestor', ancestor, descendant);
    return true;
  } catch {
    return false;
  }
};
const remoteRef = (ref) => git('ls-remote', 'origin', ref).split('\t')[0];
const manifestAt = (rev) => JSON.parse(git('show', `${rev}:${manifest}`));

export function compareVersions(left, right) {
  const [a, b] = [left, right].map((version) => version.split('.').map(Number));
  return a.reduce((order, value, index) => order || Math.sign(value - b[index]), 0);
}

function checkVersion(version) {
  if (!semver.test(version ?? '')) fail(`Version must be a plain X.Y.Z without a leading v or suffix: ${version}`);
}

function fetchMain() {
  git('fetch', '--quiet', 'origin', '+refs/heads/main:refs/remotes/origin/main');
}

/** Fails unless `version` is higher than every other published release and release can fast-forward to `commit`. */
function checkOrder(version, commit) {
  const published = git('ls-remote', '--tags', '--refs', 'origin', 'refs/tags/v*').split('\n').filter(Boolean)
    .map((line) => line.split('refs/tags/v')[1]).filter((tag) => semver.test(tag));
  if (remoteRef('refs/heads/release')) {
    git('fetch', '--quiet', 'origin', '+refs/heads/release:refs/remotes/origin/release');
    if (!isAncestor('origin/release', commit)) fail('origin/release is not an ancestor of the release commit, so it cannot be fast-forwarded');
    published.push(manifestAt('origin/release').version);
  }
  const latest = published.filter((other) => other !== version).sort(compareVersions).at(-1);
  if (latest && compareVersions(version, latest) <= 0) fail(`Version ${version} must be higher than the latest release ${latest}`);
}

/** Creates the local release-vX.Y.Z branch with the version commit. Nothing is published. */
export function prepare(version) {
  checkVersion(version);
  if (git('branch', '--show-current') !== 'main') fail('Release only from the main branch');
  if (git('status', '--porcelain')) fail('The working tree must be clean');
  fetchMain();
  if (git('rev-parse', 'HEAD') !== git('rev-parse', 'origin/main')) fail('HEAD is not the current origin/main');
  if (remoteRef(`refs/tags/v${version}`)) fail(`Tag v${version} already exists`);
  if (remoteRef(`refs/heads/release-v${version}`)) fail(`Branch release-v${version} already exists; close its pull request and delete it first`);
  checkOrder(version, 'HEAD');

  const text = readFileSync(manifest, 'utf8');
  const next = text.replace(/("version"\s*:\s*)"[^"]*"/, `$1"${version}"`);
  if (next === text) fail(`${manifest} already has version ${version} or has no version field`);
  git('switch', '--quiet', '-c', `release-v${version}`);
  writeFileSync(manifest, next);
  git('commit', '--quiet', '-m', `Release v${version}`, '--', manifest);
  return git('rev-parse', 'HEAD');
}

/**
 * Publishes the merged release commit (HEAD): release and the tag move to it in one atomic push.
 * Safe to run again: a tag that already points at HEAD means it was published.
 */
export function publish(version) {
  checkVersion(version);
  fetchMain();
  const commit = git('rev-parse', 'HEAD');
  if (!isAncestor(commit, 'origin/main')) fail('HEAD is not on main: the release pull request was not merged');
  if (manifestAt('HEAD').version !== version) fail(`${manifest} is not at ${version}`);
  // The merge must change nothing but the version, whatever merge method was used.
  if (git('diff', '--name-only', 'HEAD^1', 'HEAD') !== manifest
      || JSON.stringify({ ...manifestAt('HEAD^1'), version }) !== JSON.stringify(manifestAt('HEAD'))) {
    fail('The merged change is not a version-only change to the plugin manifest');
  }
  const tag = remoteRef(`refs/tags/v${version}`);
  if (tag) {
    if (tag !== commit) fail(`Tag v${version} already points at ${tag}`);
    return { commit, published: false };
  }
  checkOrder(version, 'HEAD');
  git('tag', `v${version}`);
  try {
    git('push', '--atomic', 'origin', 'HEAD:refs/heads/release', `refs/tags/v${version}`);
  } catch (error) {
    const remote = git('ls-remote', 'origin', 'refs/heads/release', `refs/tags/v${version}`);
    fail(`Nothing was published (atomic push rejected): ${error.stderr}\nRemote now:\n${remote}`);
  }
  return { commit, published: true };
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const [command, version] = process.argv.slice(2);
  try {
    if (command === 'prepare') console.log(`Prepared release-v${version} at ${prepare(version)}`);
    else if (command === 'publish') {
      const { commit, published } = publish(version);
      console.log(published ? `Published v${version} at ${commit}` : `v${version} was already published at ${commit}`);
    } else fail('Usage: release.mjs prepare|publish X.Y.Z');
  } catch (error) {
    console.error(error.message);
    process.exit(1);
  }
}
