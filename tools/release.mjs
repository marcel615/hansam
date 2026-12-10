import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const manifest = '.claude-plugin/plugin.json';
const semver = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/;

const fail = (message) => {
  throw new Error(message);
};
const git = (...args) => execFileSync('git', args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
const tryGit = (...args) => {
  try {
    return git(...args);
  } catch {
    return undefined;
  }
};
const parts = (version) => version.split('.').map(Number);

export function compareVersions(left, right) {
  const [a, b] = [parts(left), parts(right)];
  return a.reduce((order, value, index) => order || Math.sign(value - b[index]), 0);
}

function checkVersion(version) {
  if (!semver.test(version ?? '')) fail(`Version must be a plain X.Y.Z without a leading v or suffix: ${version}`);
}

/** Checks everything that can be known before building the release commit. */
function checkReleasable(version) {
  checkVersion(version);
  if (git('branch', '--show-current') !== 'main') fail('Release only from the main branch');
  if (git('status', '--porcelain')) fail('The working tree must be clean');
  git('fetch', '--quiet', 'origin', '+refs/heads/main:refs/remotes/origin/main');
  if (git('rev-parse', 'HEAD') !== git('rev-parse', 'origin/main')) fail('HEAD is not the current origin/main');

  const tags = git('ls-remote', '--tags', '--refs', 'origin', 'refs/tags/v*').split('\n').filter(Boolean)
    .map((line) => line.split('refs/tags/v')[1]).filter((tag) => semver.test(tag));
  if (tags.includes(version)) fail(`Tag v${version} already exists`);
  const published = [...tags];

  if (git('ls-remote', '--heads', 'origin', 'release')) {
    git('fetch', '--quiet', 'origin', '+refs/heads/release:refs/remotes/origin/release');
    if (tryGit('merge-base', '--is-ancestor', 'origin/release', 'HEAD') === undefined) {
      fail('origin/release is not an ancestor of main, so it cannot be fast-forwarded');
    }
    published.push(JSON.parse(git('show', `origin/release:${manifest}`)).version);
  }
  const latest = published.sort(compareVersions).at(-1);
  if (latest && compareVersions(version, latest) <= 0) fail(`Version ${version} must be higher than the latest release ${latest}`);
}

/** Builds the release commit and tag locally. Nothing is published. */
export function prepare(version) {
  checkReleasable(version);
  const text = readFileSync(manifest, 'utf8');
  const next = text.replace(/("version"\s*:\s*)"[^"]*"/, `$1"${version}"`);
  if (next === text) fail(`${manifest} already has version ${version} or has no version field`);
  writeFileSync(manifest, next);
  git('commit', '--quiet', '-m', `Release v${version}`, '--', manifest);
  git('tag', `v${version}`);
  return git('rev-parse', 'HEAD');
}

/** Publishes main, release and the tag in one atomic push. Never forces. */
export function publish(version) {
  checkVersion(version);
  const commit = git('rev-parse', 'HEAD');
  if (git('rev-parse', `v${version}^{commit}`) !== commit) fail(`Tag v${version} does not point at HEAD`);
  if (JSON.parse(readFileSync(manifest, 'utf8')).version !== version) fail(`${manifest} is not at ${version}`);
  try {
    git('push', '--atomic', 'origin', 'HEAD:refs/heads/main', 'HEAD:refs/heads/release', `refs/tags/v${version}`);
  } catch (error) {
    const remote = git('ls-remote', 'origin', 'refs/heads/main', 'refs/heads/release', `refs/tags/v${version}`);
    fail(`Nothing was published (atomic push rejected): ${error.stderr}\nRemote now:\n${remote}`);
  }
  return commit;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const [command, version] = process.argv.slice(2);
  try {
    if (command === 'prepare') console.log(`Prepared v${version} at ${prepare(version)}`);
    else if (command === 'publish') console.log(`Published v${version} at ${publish(version)}`);
    else fail('Usage: release.mjs prepare|publish X.Y.Z');
  } catch (error) {
    console.error(error.message);
    process.exit(1);
  }
}
