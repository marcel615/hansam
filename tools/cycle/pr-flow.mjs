import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { closeSync, existsSync, openSync, readFileSync, realpathSync, unlinkSync, writeFileSync } from 'node:fs';
import { isAbsolute, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { setTimeout as delay } from 'node:timers/promises';
import { CliFailure, resolveCli } from '../cli-process.mjs';
import { readYaml } from './read-yaml.mjs';

const stateCli = fileURLToPath(new URL('../../.agents/skills/lifecycle/development-cycle/scripts/cycle-state.mjs', import.meta.url));
const sha = (s) => typeof s === 'string' && /^[a-f0-9]{40}$/.test(s);
const branch = (s) => typeof s === 'string' && /^[a-zA-Z0-9][a-zA-Z0-9/_-]*(?:\.[a-zA-Z0-9/_-]+)*$/.test(s)
  && !s.endsWith('/') && !s.includes('//');
const digest = (value) => createHash('sha256').update(JSON.stringify(value)).digest('hex');
const actions = new Set(['push', 'create', 'merge', 'sync-base', 'delete-remote', 'delete-local']);
const visibilities = ['public', 'private', 'internal'];

function stop(message, stage = 'blocked') {
  throw new CliFailure(stage, message);
}

function execute(file, args, { cwd, input, timeout = 30000 } = {}) {
  return spawnSync(file, args, { cwd, input, timeout, encoding: 'utf8', windowsHide: true,
    shell: false, maxBuffer: 4 * 1024 * 1024, env: { ...process.env, GIT_TERMINAL_PROMPT: '0', GH_PROMPT_DISABLED: '1' } });
}

function failureKind(result) {
  const detail = result.stderr ?? '';
  if (result.error?.code === 'ETIMEDOUT') return 'timeout';
  if (/\b401\b|authentication failed|not logged in|gh auth login/i.test(detail)) return 'authentication';
  if (/\b403\b|permission denied|resource not accessible/i.test(detail)) return 'permission';
  if (/could not resolve|network|failed to connect|connection (?:reset|refused)/i.test(detail)) return 'network';
  return 'unconfirmed';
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

export async function runPrFlow(cwd, mode, target, request = {}, {
  run = execute, locate = resolveCli, serialize = exclusive, sleep = delay, now = Date.now,
} = {}) {
  if (!request || typeof request !== 'object' || Array.isArray(request)) stop('Expected a JSON input object.', 'input');
  const { action, repository, account, visibility, base, head, baseSha, headSha, content } = target;
  const { title, body, waitSeconds = 900 } = request;
  const fields = mode === 'apply' ? ['title', 'body', 'ownerToken', 'runId', 'fingerprint']
    : mode === 'reconcile' ? ['ownerToken', 'runId'] : mode === 'wait' ? ['waitSeconds'] : ['title', 'body'];
  if (!['inspect', 'apply', 'wait', 'reconcile'].includes(mode)
      || !branch(base) || !branch(head) || base === head || !actions.has(action)
      || !/^[a-zA-Z0-9_.-]+\/[a-zA-Z0-9_.-]+$/.test(repository)
      || Object.keys(request).some((key) => !fields.includes(key))
      || (mode === 'wait' && action !== 'merge')
      || (mode === 'wait' && (!Number.isInteger(waitSeconds) || waitSeconds < 0 || waitSeconds > 3600))
      || (mode !== 'inspect' && (!sha(baseSha) || !sha(headSha)
        || typeof account !== 'string' || !/^[a-zA-Z0-9-]+$/.test(account) || !visibilities.includes(visibility)))
      || (action === 'create' && mode !== 'reconcile'
        && (typeof title !== 'string' || !title.trim() || typeof body !== 'string'))) {
    stop('Invalid mode, explicit target or input fields.', 'input');
  }
  if (mode === 'apply' && action === 'create' && content !== digest([title, body])) {
    stop('The PR title and body differ from the digest in the approved command.');
  }

  const gh = locate('gh');
  const call = (file, args, options = {}) => run(file, args, { cwd, ...options });
  function output(file, args, options, stage = 'unavailable') {
    const result = call(file, args, options);
    if (result.status !== 0 || result.error) stop('CLI result: ' + failureKind(result), stage);
    return result.stdout.trim();
  }
  const git = (...args) => output('git', args);
  const state = (command, token, patch) => JSON.parse(output(process.execPath,
    [stateCli, cwd, command, ...(token ? [token] : [])],
    patch ? { input: JSON.stringify(patch) } : undefined));
  const api = (endpoint, args = []) => JSON.parse(output(gh, ['api', '--hostname', 'github.com', endpoint, ...args]));
  if (!/^gh version \d+\.\d+/.test(output(gh, ['--version']))) stop('GitHub CLI could not be identified.', 'unavailable');
  if (realpathSync.native(git('rev-parse', '--show-toplevel')) !== cwd) stop('Run from the exact worktree root.', 'input');
  const fetchUrl = git('remote', 'get-url', '--all', 'origin');
  const pushUrl = git('remote', 'get-url', '--push', '--all', 'origin');
  const match = fetchUrl.match(/^https:\/\/github\.com\/([a-zA-Z0-9_.-]+)\/([a-zA-Z0-9_.-]+?)(?:\.git)?$/);
  if (!match || fetchUrl !== pushUrl || match.slice(1).join('/').toLowerCase() !== repository.toLowerCase()) {
    stop('The CLI repository must match the sole HTTPS fetch and push origin.');
  }
  if (['push', 'delete-remote'].includes(action)) {
    const mirror = call('git', ['config', '--type=bool', '--get', 'remote.origin.mirror']);
    if (mirror.error || ![0, 1].includes(mirror.status)
        || (mirror.status === 0 && mirror.stdout.trim() !== 'false')) stop('Mirror remotes require the existing host path.');
  }
  const endpoint = 'repos/' + repository;
  const repo = api(endpoint);
  const observedAccount = api('user').login;
  if (repo.full_name?.toLowerCase() !== repository.toLowerCase() || typeof observedAccount !== 'string'
      || !visibilities.includes(repo.visibility) || repo.archived !== false
      || typeof repo.default_branch !== 'string') stop('Repository identity or visibility could not be confirmed.');
  if (mode !== 'inspect' && (observedAccount.toLowerCase() !== account.toLowerCase() || repo.visibility !== visibility)) {
    stop('GitHub account or repository visibility changed.');
  }
  const configPath = join(cwd, 'hansam.yaml');
  const development = existsSync(configPath) ? (await readYaml(configPath)).development : undefined;
  const extraProtected = development?.protected_branches ?? [];
  if ((development?.base_branch ?? repo.default_branch) !== base
      || !Array.isArray(extraProtected) || !extraProtected.every(branch)) stop('Project base or protected refs are unconfirmed.');

  const branchPath = (name) => endpoint + '/branches/' + encodeURIComponent(name);
  const rules = (name) => api(endpoint + '/rules/branches/' + encodeURIComponent(name), ['--paginate', '--slurp']).flat();
  const targetSha = api(branchPath(base)).commit?.sha;
  if (!sha(targetSha)) stop('Base head could not be confirmed.');
  const readRemoteHead = () => api(endpoint + '/git/matching-refs/heads/' + encodeURIComponent(head))
    .find((ref) => ref.ref === 'refs/heads/' + head)?.object?.sha ?? null;
  const remoteHead = readRemoteHead();
  if (remoteHead !== null && !sha(remoteHead)) stop('Remote branch head could not be confirmed.');
  const readPulls = () => api(endpoint + '/pulls', ['--method', 'GET', '-f', 'state=all',
    '-f', 'head=' + match[1] + ':' + head, '--paginate', '--slurp']).flat();
  const prs = readPulls();
  if (prs.some((pr) => pr.base?.repo?.full_name?.toLowerCase() !== repository.toLowerCase()
      || pr.head?.repo?.full_name?.toLowerCase() !== repository.toLowerCase()
      || pr.base.ref !== base || pr.head.ref !== head)) stop('A matching PR has a different base or ambiguous provenance.');
  const open = prs.filter((pr) => pr.state === 'open');
  if (open.length > 1) stop('More than one PR matches the head and base.');
  const pr = open[0] ?? null;
  const local = call('git', ['rev-parse', '--verify', 'refs/heads/' + head]);
  const localHead = local.status === 0 && !local.error ? local.stdout.trim() : null;
  if (['push', 'create', 'merge'].includes(action) && !sha(localHead)) stop('Local work branch was not verified.');
  const snapshot = { action, repository, account: observedAccount, visibility: repo.visibility, base, head,
    baseSha: targetSha, localHead, remoteHead, pr: pr?.number ?? null, prHead: pr?.head.sha ?? null };
  if (action === 'create') snapshot.content = digest([title, body]);
  const matchesCreated = (candidate, pending) => candidate?.state === 'open'
    && candidate.head?.sha === pending.localHead && candidate.head.ref === head && candidate.base?.ref === base
    && candidate.head.repo?.full_name?.toLowerCase() === repository.toLowerCase()
    && candidate.base.repo?.full_name?.toLowerCase() === repository.toLowerCase()
    && digest([candidate.title, candidate.body ?? '']) === pending.content;
  function observe(pending, createdNumber) {
    switch (action) {
      case 'push': return { confirmed: readRemoteHead() === pending.localHead };
      case 'create': {
        const found = Number.isSafeInteger(createdNumber) && createdNumber > 0
          ? [api(endpoint + '/pulls/' + createdNumber)] : readPulls().filter((item) => item.state === 'open');
        const matched = found.length === 1 && matchesCreated(found[0], pending);
        return { confirmed: matched, ...(matched ? { pr: found[0].number } : {}) };
      }
      case 'delete-remote': return { confirmed: readRemoteHead() === null };
      case 'delete-local': {
        const ref = call('git', ['show-ref', '--verify', '--quiet', 'refs/heads/' + head]);
        return { confirmed: ref.status === 1 && !ref.error };
      }
      case 'sync-base': return { confirmed: git('rev-parse', 'refs/heads/' + base) === pending.baseSha };
      default: return { confirmed: false };
    }
  }

  async function waitForChecks() {
    const finish = (outcome, extra = {}) => ({ outcome, ...snapshot, ...extra });
    function checkPolicy() {
      const protection = api('graphql', ['-f',
        'query=query($owner:String!,$name:String!,$ref:String!){repository(owner:$owner,name:$name){ref(qualifiedName:$ref){branchProtectionRule{requiresStatusChecks requiredStatusCheckContexts requiredStatusChecks{context app{id}}}}}}',
        '-f', 'owner=' + match[1], '-f', 'name=' + match[2], '-f', 'ref=refs/heads/' + base])
        .data?.repository?.ref;
      if (!protection || !Object.hasOwn(protection, 'branchProtectionRule')) return null;
      const classic = protection.branchProtectionRule;
      const active = rules(base);
      const ruleChecks = active.filter(({ type }) => type === 'required_status_checks')
        .flatMap(({ parameters }) => parameters?.required_status_checks ?? [null]);
      const contexts = ruleChecks.map((check) => check?.context);
      if (classic?.requiresStatusChecks) contexts.push(...(classic.requiredStatusCheckContexts ?? [null]));
      // gh's check rows do not identify the app that produced them. A matching name alone is insufficient.
      if (ruleChecks.some((check) => check?.integration_id != null && check.integration_id !== -1)
          || (classic?.requiresStatusChecks && (!Array.isArray(classic.requiredStatusChecks)
            || classic.requiredStatusChecks.some((check) => check?.app !== null)))) return null;
      if (contexts.some((name) => typeof name !== 'string' || !name)
          || active.some(({ type }) => type === 'workflows')) return null;
      return { required: [...new Set(contexts)].sort(), fingerprint: digest([classic, active]) };
    }
    try {
      const policy = checkPolicy();
      if (!policy) return finish('checks-unavailable', { reason: 'Required checks cannot be enumerated.' });
      const deadline = now() + waitSeconds * 1000;
      for (;;) {
        const result = call(gh, ['pr', 'checks', String(pr.number), '--repo', 'github.com/' + repository,
          '--required', '--json', 'name,bucket,state,link,workflow']);
        const latest = api(endpoint + '/pulls/' + pr.number);
        if (latest.state !== 'open' || latest.head?.sha !== headSha || latest.base?.ref !== base
            || api(branchPath(base)).commit?.sha !== baseSha) return finish('target-changed');
        const noReported = !result.error && result.status === 1 && /^no (?:required )?checks reported\b/i.test((result.stderr ?? '').trim());
        if (result.error || (!noReported && ![0, 1, 8].includes(result.status))) {
          return finish('checks-unavailable', { reason: failureKind(result) });
        }
        let checks;
        try {
          checks = noReported ? [] : JSON.parse(result.stdout);
        } catch {
          return finish('checks-unavailable', { reason: failureKind(result) });
        }
        if (!Array.isArray(checks) || checks.some((entry) => typeof entry?.name !== 'string'
            || !['pass', 'fail', 'pending', 'skipping', 'cancel'].includes(entry.bucket))) {
          return finish('checks-unavailable', { reason: 'Unrecognized check output.' });
        }
        const missing = policy.required.filter((name) => !checks.some((check) => check.name === name));
        const evidence = { checks, missing };
        if (checks.some(({ bucket }) => ['fail', 'cancel'].includes(bucket))) return finish('checks-failed', evidence);
        if (missing.length === 0 && checks.every(({ bucket }) => ['pass', 'skipping'].includes(bucket))) {
          const finalPolicy = checkPolicy();
          if (!finalPolicy) return finish('checks-unavailable', { ...evidence, reason: 'Final check policy could not be read.' });
          if (finalPolicy.fingerprint !== policy.fingerprint) return finish('checks-policy-changed', evidence);
          const finalPull = api(endpoint + '/pulls/' + pr.number);
          if (api(branchPath(base)).commit?.sha !== baseSha || finalPull.state !== 'open'
              || finalPull.head?.sha !== headSha || finalPull.base?.ref !== base) return finish('target-changed');
          return finish(checks.length ? 'checks-passed' : 'no-checks', evidence);
        }
        const remaining = deadline - now();
        if (remaining <= 0) return finish(missing.length > 0 ? 'checks-not-run' : 'checks-pending', evidence);
        await sleep(Math.min(15000, remaining));
      }
    } catch (error) {
      return finish('checks-unavailable', { reason: error instanceof CliFailure ? error.message : 'Check policy or result could not be read.' });
    }
  }

  if (mode === 'wait') {
    if (!pr || remoteHead !== headSha || pr.head.sha !== headSha || targetSha !== baseSha || localHead !== headSha) {
      return { outcome: 'target-changed', ...snapshot };
    }
    return waitForChecks();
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
          || pending.base !== base || pending.head !== head || pending.account !== observedAccount
          || pending.baseSha !== baseSha || pending.localHead !== headSha
          || pending.visibility !== repo.visibility || mode !== 'reconcile') {
        stop('An operation remains pending. Reconcile the original operation before writing.');
      }
      const observed = observe(pending);
      if (!observed.confirmed) return { outcome: 'unknown', action, next: 'Check the original operation before retrying.' };
      state('save', ownerToken, { pendingOperation: null });
      return { outcome: 'confirmed', action, pr: observed.pr ?? pending.pr };
    }
    if (mode === 'reconcile') return { outcome: 'no-pending-operation' };
    if ((fingerprint !== undefined && fingerprint !== digest(snapshot)) || targetSha !== baseSha || localHead !== headSha) {
      stop('The reviewed target differs from the inspected plan.');
    }
    if (repo.permissions?.push !== true) stop('Write permission for this repository was not confirmed.');

    const protectedRefs = new Set([base, repo.default_branch, 'release', ...extraProtected]);
    if (protectedRefs.has(head) || head.startsWith('release/')) stop('The work branch is protected.');
    const clean = () => git('status', '--porcelain') === '';
    const current = () => git('symbolic-ref', '--short', 'HEAD');
    const push = (...args) => output('git', ['push', '--no-follow-tags', '--recurse-submodules=no', ...args],
      { timeout: 300000 }, 'unknown');
    const mergedPr = () => {
      const matches = prs.filter((item) => item.merged_at && item.head.sha === localHead && sha(item.merge_commit_sha));
      if (pr || matches.length !== 1) stop('A unique merged PR for the work branch was not confirmed.');
      const landed = matches[0].merge_commit_sha;
      const localBase = call('git', ['cat-file', '-e', targetSha + '^{commit}']);
      if (localBase.status !== 0 || localBase.error) {
        // Fetch the object without updating the tracking branch, FETCH_HEAD, tags or submodules.
        output('git', ['fetch', '--no-tags', '--no-recurse-submodules', '--no-write-fetch-head', '--refmap=',
          'origin', 'refs/heads/' + base], { timeout: 120000 });
      }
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
        if (matchesCreated(pr, snapshot)) {
          return { outcome: 'confirmed', action, pr: pr.number };
        }
        if (pr || prs.length || remoteHead !== localHead) stop('The branch or existing PR needs manual reconciliation.');
        perform = () => JSON.parse(output(gh, ['api', '--hostname', 'github.com', endpoint + '/pulls',
          '--method', 'POST', '--input', '-'], { input: JSON.stringify({ title, body, head, base }) }, 'unknown'));
        break;
      case 'sync-base':
        mergedPr();
        if (current() !== base || !clean()) stop('Use a clean, checked-out base branch for a fast-forward.');
        const beforeSync = git('rev-parse', 'refs/heads/' + base);
        if (call('git', ['merge-base', '--is-ancestor', beforeSync, targetSha]).status !== 0) {
          stop('Local base has commits outside the verified remote base.');
        }
        perform = () => {
          if (current() !== base || !clean() || git('rev-parse', 'refs/heads/' + base) !== beforeSync) {
            stop('The checked-out base or worktree has changed.', 'unknown');
          }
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
    if (api(branchPath(base)).commit?.sha !== baseSha
        || git('rev-parse', '--verify', 'refs/heads/' + head) !== headSha) {
      return { outcome: 'target-changed', action };
    }
    state('save', ownerToken, { pendingOperation: intent });
    try {
      // If the target moved while saving, no external write was attempted.
      if (api(branchPath(base)).commit?.sha !== baseSha
          || git('rev-parse', '--verify', 'refs/heads/' + head) !== headSha
          || git('remote', 'get-url', '--all', 'origin') !== fetchUrl
          || git('remote', 'get-url', '--push', '--all', 'origin') !== pushUrl
          || api(endpoint).visibility !== visibility || api('user').login !== observedAccount
          || (action === 'create' && readRemoteHead() !== headSha)) {
        state('save', ownerToken, { pendingOperation: null });
        return { outcome: 'target-changed', action };
      }
      let result;
      let commandFailure;
      try {
        result = perform();
      } catch (error) {
        // A failed response can follow a successful write. Query the postcondition before returning to the caller.
        commandFailure = error instanceof CliFailure ? error.message : 'Write response could not be read.';
      }
      const observed = observe(intent, result?.number);
      if (observed.confirmed) {
        state('save', ownerToken, { pendingOperation: null });
        return { outcome: 'confirmed', action, pr: observed.pr ?? snapshot.pr };
      }
      return { outcome: 'unknown', action, next: 'reconcile', reason: commandFailure ?? 'Postcondition not confirmed.' };
    } catch (error) {
      return { outcome: 'unknown', action, next: 'reconcile',
        reason: error instanceof CliFailure ? error.message : 'Postcondition or state not confirmed.' };
    }
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(realpathSync(process.argv[1])).href) {
  try {
    const [, , worktree, mode, action, repository, base, head, account, visibility, baseSha, headSha, content, extra] = process.argv;
    if (!worktree || !isAbsolute(worktree) || extra !== undefined) stop('Provide an absolute worktree and explicit target.', 'input');
    const request = JSON.parse(readFileSync(0, 'utf8').replace(/^\uFEFF/, '').trim() || '{}');
    const result = await runPrFlow(realpathSync.native(worktree), mode,
      { action, repository, base, head, account, visibility, baseSha, headSha, content }, request);
    console.log(JSON.stringify(result));
    if (['target-changed', 'checks-failed', 'checks-unavailable', 'checks-policy-changed', 'unknown'].includes(result.outcome)) {
      process.exitCode = 1;
    }
    if (['checks-pending', 'checks-not-run'].includes(result.outcome)) process.exitCode = 8;
  } catch (error) {
    const stage = error instanceof CliFailure ? error.stage : 'unavailable';
    console.log(JSON.stringify({ outcome: stage === 'executable' ? 'unavailable' : stage,
      reason: error instanceof CliFailure ? error.message : 'The input or CLI result could not be read.' }));
    process.exitCode = 1;
  }
}
