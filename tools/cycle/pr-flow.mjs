import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { closeSync, existsSync, openSync, readFileSync, realpathSync, unlinkSync, writeFileSync } from 'node:fs';
import { isAbsolute, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { CliFailure, resolveCli } from '../cli-process.mjs';
import { readYaml } from './read-yaml.mjs';

const stateCli = fileURLToPath(new URL('../../.agents/skills/lifecycle/development-cycle/scripts/cycle-state.mjs', import.meta.url));
const sha = (s) => typeof s === 'string' && /^[a-f0-9]{40}$/.test(s);
const branch = (s) => typeof s === 'string' && /^[a-zA-Z0-9][a-zA-Z0-9/_-]*(?:\.[a-zA-Z0-9/_-]+)*$/.test(s)
  && !s.endsWith('/') && !s.includes('//');
const digest = (value) => createHash('sha256').update(JSON.stringify(value)).digest('hex');
const writes = new Set(['push', 'create', 'merge', 'sync-base', 'delete-remote', 'delete-local']);

function stop(message, stage = 'blocked') {
  throw new CliFailure(stage, message);
}

function execute(file, args, { cwd, input, timeout = 30000 } = {}) {
  return spawnSync(file, args, { cwd, input, timeout, encoding: 'utf8', windowsHide: true,
    shell: false, maxBuffer: 4 * 1024 * 1024, env: { ...process.env, GIT_TERMINAL_PROMPT: '0', GH_PROMPT_DISABLED: '1' } });
}

// The cycle lock identifies an owner, not a single process acting for that owner.
function exclusive(directory, work) {
  const marker = join(directory, 'pr-flow.active');
  let file;
  try {
    file = openSync(marker, 'wx');
  } catch (error) {
    if (error.code === 'EEXIST') stop('Another PR operation is active or needs recovery.');
    throw error;
  }
  try {
    writeFileSync(file, String(process.pid) + '\n');
    return work();
  } finally {
    closeSync(file);
    unlinkSync(marker);
  }
}

export async function runPrFlow(cwd, mode, request, { run = execute, locate = resolveCli, serialize = exclusive } = {}) {
  const { action, base, head, title, body, ghPath } = request;
  if (!['inspect', 'apply', 'wait', 'reconcile'].includes(mode)
      || !branch(base) || !branch(head) || base === head || !writes.has(action)
      || (mode === 'wait' && action !== 'merge')
      || (action === 'create' && mode !== 'reconcile'
        && (typeof title !== 'string' || !title.trim() || typeof body !== 'string'))) {
    stop('Provide an action, base, head, and a title and body for PR creation.', 'input');
  }

  const gh = locate('gh', ghPath);
  const call = (file, args, options = {}) => run(file, args, { cwd, ...options });
  function output(file, args, options, stage = 'unavailable') {
    const result = call(file, args, options);
    if (result.status !== 0 || result.error) stop('A required CLI command could not be confirmed.', stage);
    return result.stdout.trim();
  }
  const git = (...args) => output('git', args);
  const state = (command, token, patch) => JSON.parse(output(process.execPath,
    [stateCli, cwd, command, ...(token ? [token] : [])],
    patch ? { input: JSON.stringify(patch) } : undefined));
  const api = (endpoint, args = []) => JSON.parse(output(gh, ['api', '--hostname', 'github.com', endpoint, ...args]));
  if (realpathSync.native(git('rev-parse', '--show-toplevel')) !== cwd) stop('Run from the exact worktree root.', 'input');
  const fetchUrl = git('remote', 'get-url', '--all', 'origin');
  const pushUrl = git('remote', 'get-url', '--push', '--all', 'origin');
  const match = fetchUrl.match(/^https:\/\/github\.com\/([a-zA-Z0-9_.-]+)\/([a-zA-Z0-9_.-]+?)(?:\.git)?$/);
  if (!match || fetchUrl !== pushUrl) stop('Use the existing host path for this origin.', 'unavailable');
  if (['push', 'delete-remote'].includes(action)) {
    const mirror = call('git', ['config', '--type=bool', '--get', 'remote.origin.mirror']);
    if (mirror.error || ![0, 1].includes(mirror.status)
        || (mirror.status === 0 && mirror.stdout.trim() !== 'false')) stop('Mirror remotes require the existing host path.');
  }
  const repository = match.slice(1).join('/');
  const endpoint = 'repos/' + repository;
  const repo = api(endpoint);
  const account = api('user').login;
  if (repo.full_name?.toLowerCase() !== repository.toLowerCase() || typeof account !== 'string'
      || !['public', 'private', 'internal'].includes(repo.visibility) || repo.archived !== false
      || typeof repo.default_branch !== 'string') stop('Repository identity or visibility could not be confirmed.');
  const configPath = join(cwd, 'hansam.yaml');
  const development = existsSync(configPath) ? (await readYaml(configPath)).development : undefined;
  const extraProtected = development?.protected_branches ?? [];
  if ((development?.base_branch ?? repo.default_branch) !== base
      || !Array.isArray(extraProtected) || !extraProtected.every(branch)) stop('Project base or protected refs are unconfirmed.');

  const branchPath = (name) => endpoint + '/branches/' + encodeURIComponent(name);
  const rules = (name) => api(endpoint + '/rules/branches/' + encodeURIComponent(name), ['--paginate', '--slurp']).flat();
  const targetSha = api(branchPath(base)).commit?.sha;
  if (!sha(targetSha)) stop('Base head could not be confirmed.');
  const remoteHead = api(endpoint + '/git/matching-refs/heads/' + encodeURIComponent(head))
    .find((ref) => ref.ref === 'refs/heads/' + head)?.object?.sha ?? null;
  if (remoteHead !== null && !sha(remoteHead)) stop('Remote branch head could not be confirmed.');
  const prs = api(endpoint + '/pulls', ['--method', 'GET', '-f', 'state=all',
    '-f', 'head=' + match[1] + ':' + head, '--paginate', '--slurp']).flat();
  if (prs.some((pr) => pr.base?.repo?.full_name?.toLowerCase() !== repository.toLowerCase()
      || pr.head?.repo?.full_name?.toLowerCase() !== repository.toLowerCase()
      || pr.base.ref !== base || pr.head.ref !== head)) stop('A matching PR has a different base or ambiguous provenance.');
  const open = prs.filter((pr) => pr.state === 'open');
  if (open.length > 1) stop('More than one PR matches the head and base.');
  const pr = open[0] ?? null;
  const local = call('git', ['rev-parse', '--verify', 'refs/heads/' + head]);
  const localHead = local.status === 0 && !local.error ? local.stdout.trim() : null;
  if (['push', 'create', 'merge'].includes(action) && !sha(localHead)) stop('Local work branch was not verified.');
  const snapshot = { action, repository, account, visibility: repo.visibility, base, head,
    baseSha: targetSha, localHead, remoteHead, pr: pr?.number ?? null, prHead: pr?.head.sha ?? null };
  if (action === 'create') snapshot.content = digest([title, body]);
  const positive = (pending) => {
    switch (action) {
      case 'push': return remoteHead === pending.localHead;
      case 'create': return pr?.head.sha === pending.localHead && digest([pr.title, pr.body ?? '']) === pending.content;
      case 'delete-remote': return remoteHead === null;
      case 'delete-local': return localHead === null && local.status === 128 && !local.error;
      case 'sync-base': return git('rev-parse', 'refs/heads/' + base) === pending.baseSha;
      default: return false;
    }
  };

  if (mode === 'wait') {
    if (!pr || remoteHead !== localHead || pr.head.sha !== localHead || targetSha !== request.baseSha
        || localHead !== request.headSha) stop('The reviewed base/head or open PR has changed.');
    const checks = call(gh, ['pr', 'checks', String(pr.number), '--repo', 'github.com/' + repository,
      '--required', '--watch', '--fail-fast'], { timeout: 120000 });
    const latest = api(endpoint + '/pulls/' + pr.number);
    if (latest.state !== 'open' || latest.head.sha !== localHead || api(branchPath(base)).commit?.sha !== targetSha) {
      stop('The PR or base changed during the wait.');
    }
    return { outcome: checks.status === 0 && !checks.error ? 'checks-observed'
      : checks.error?.code === 'ETIMEDOUT' ? 'waiting' : 'blocked',
      ...snapshot };
  }

  if (mode === 'inspect') return { outcome: 'plan', ...snapshot, fingerprint: digest(snapshot),
    ...(action === 'merge' ? { automaticWrite: false } : {}) };
  if (action === 'merge') stop('Direct merge cannot atomically match the expected base. Use the existing approved path.', 'unavailable');

  const { ownerToken, runId, fingerprint } = request;
  if (typeof ownerToken !== 'string' || !/^[a-f0-9-]{36}$/i.test(ownerToken) || typeof runId !== 'string') {
    stop('Use the existing cycle-state owner and run identity.', 'input');
  }
  const directory = state('status').directory;
  return serialize(directory, () => writeOrReconcile());

  function writeOrReconcile() {
    const status = state('status');
    if (status.state?.runId !== runId || status.lock?.runId !== runId) stop('The active cycle does not match.');
    const pending = status.state.pendingOperation;
    if (pending != null) {
      if (pending.type !== 'pr-flow' || pending.action !== action || pending.repository !== repository
          || pending.base !== base || pending.head !== head || pending.account !== account
          || pending.visibility !== repo.visibility || mode !== 'reconcile') {
        stop('An operation remains pending. Reconcile the original operation before writing.');
      }
      if (!positive(pending)) return { outcome: 'unknown', action, next: 'Check the original operation before retrying.' };
      state('save', ownerToken, { pendingOperation: null });
      return { outcome: 'confirmed', action, pr: pr?.number ?? pending.pr };
    }
    if (mode === 'reconcile') return { outcome: 'no-pending-operation' };
    if (fingerprint !== digest(snapshot) || targetSha !== request.baseSha || localHead !== request.headSha) {
      stop('The reviewed target differs from the inspected plan.');
    }
    if (repo.permissions?.push !== true) stop('Write permission for this repository was not confirmed.');

    const protectedRefs = new Set([base, repo.default_branch, 'release', ...extraProtected]);
    if (protectedRefs.has(head) || head.startsWith('release/')) stop('The work branch is protected.');
    const clean = () => git('status', '--porcelain') === '';
    const current = () => git('symbolic-ref', '--short', 'HEAD');
    const push = (...args) => output('git', ['push', '--no-follow-tags', '--recurse-submodules=no', ...args], undefined, 'unknown');
    const mergedPr = () => {
      const matches = prs.filter((item) => item.merged_at && item.head.sha === localHead && sha(item.merge_commit_sha));
      if (pr || matches.length !== 1) stop('A unique merged PR for the work branch was not confirmed.');
      const landed = matches[0].merge_commit_sha;
      const ancestry = call('git', ['merge-base', '--is-ancestor', landed, targetSha]);
      if (ancestry.status !== 0 || ancestry.error) stop('The actual merge commit is not confirmed on base.');
    };
    let perform;
    switch (action) {
      case 'push':
        if (remoteHead === localHead) return { outcome: 'confirmed', action, pr: pr?.number ?? null };
        if (pr || remoteHead !== null || !clean() || current() !== head || rules(head).length) {
          stop('Automatic push only creates a verified clean work branch. Use the existing path to update it.');
        }
        perform = () => push('--force-with-lease=refs/heads/' + head + ':', 'origin',
          localHead + ':refs/heads/' + head);
        break;
      case 'create':
        if (pr?.head.sha === localHead && digest([pr.title, pr.body ?? '']) === snapshot.content) {
          return { outcome: 'confirmed', action, pr: pr.number };
        }
        if (pr || prs.length || remoteHead !== localHead) stop('The branch or existing PR needs manual reconciliation.');
        perform = () => JSON.parse(output(gh, ['api', '--hostname', 'github.com', endpoint + '/pulls',
          '--method', 'POST', '--input', '-'], { input: JSON.stringify({ title, body, head, base }) }, 'unknown'));
        break;
      case 'sync-base':
        mergedPr();
        if (current() !== base || !clean()) stop('Use a clean, checked-out base branch for a fast-forward.');
        perform = () => {
          if (current() !== base || !clean()) stop('The checked-out base or worktree has changed.', 'unknown');
          return git('merge', '--ff-only', targetSha);
        };
        break;
      case 'delete-remote':
      case 'delete-local': {
        mergedPr();
        if (!sha(localHead) || (remoteHead !== null && remoteHead !== localHead) || rules(head).length
            || (remoteHead !== null && api(branchPath(head)).protected !== false)
            || git('worktree', 'list', '--porcelain').split(/\r?\n/).includes('branch refs/heads/' + head)
            || !clean()) stop('The merged branch still has users, protection, or a changed ref.');
        if (action === 'delete-remote' && remoteHead === null) return { outcome: 'confirmed', action };
        if (action === 'delete-local' && remoteHead !== null) stop('Confirm remote cleanup before local cleanup.');
        perform = action === 'delete-remote'
          ? () => push('--force-with-lease=refs/heads/' + head + ':' + localHead, 'origin', ':refs/heads/' + head)
          : () => {
            if (git('worktree', 'list', '--porcelain').split(/\r?\n/).includes('branch refs/heads/' + head)) {
              stop('The branch is checked out.', 'unknown');
            }
            return git('update-ref', '--no-deref', '-d', 'refs/heads/' + head, localHead);
          };
        break;
      }
    }
    const intent = { type: 'pr-flow', ...snapshot };
    state('save', ownerToken, { pendingOperation: intent });
    try {
      if (api(branchPath(base)).commit?.sha !== targetSha) {
        return { outcome: 'blocked', action, next: 'Base changed after the intent was saved. Reconcile without retrying.' };
      }
      if (['push', 'create', 'delete-local', 'delete-remote'].includes(action)
          && git('rev-parse', '--verify', 'refs/heads/' + head) !== localHead) {
        return { outcome: 'blocked', action, next: 'The local work ref changed. Reconcile without retrying.' };
      }
      const result = perform();
      const responsePr = result?.number ?? snapshot.pr;
      return { outcome: 'waiting', action, pr: responsePr, next: 'reconcile' };
    } catch {
      return { outcome: 'unknown', action, next: 'reconcile' };
    }
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(realpathSync(process.argv[1])).href) {
  try {
    const [, , worktree, mode, extra] = process.argv;
    if (!worktree || !isAbsolute(worktree) || extra !== undefined) stop('Provide an absolute worktree and operation mode.', 'input');
    const request = JSON.parse(readFileSync(0, 'utf8').replace(/^\uFEFF/, ''));
    console.log(JSON.stringify(await runPrFlow(realpathSync.native(worktree), mode, request)));
  } catch (error) {
    const stage = error instanceof CliFailure ? error.stage : 'unavailable';
    console.log(JSON.stringify({ outcome: stage === 'executable' ? 'unavailable' : stage,
      reason: error instanceof CliFailure ? error.message : 'The input or CLI result could not be read.' }));
    process.exitCode = 1;
  }
}
