import { spawnSync } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import {
  closeSync, fsyncSync, linkSync, lstatSync, mkdirSync, openSync,
  readFileSync, realpathSync, renameSync, unlinkSync, writeFileSync,
} from 'node:fs';
import { hostname } from 'node:os';
import { basename, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const usage = `Usage: node cycle-state.mjs <project-worktree> status
       node cycle-state.mjs <project-worktree> start <session-id> < initial-state.json
       node cycle-state.mjs <project-worktree> resume <session-id> <run-id>
       node cycle-state.mjs <project-worktree> dispatch <owner-token> < request-evidence.json
       node cycle-state.mjs <project-worktree> dispatch-and-release <owner-token> < request-evidence.json
       node cycle-state.mjs <project-worktree> claim <session-id> <run-id> <dispatch-id>
       node cycle-state.mjs <project-worktree> recover <session-id> <observed-lock-fingerprint>
       node cycle-state.mjs <project-worktree> save <owner-token> < state-patch.json
       node cycle-state.mjs <project-worktree> release <owner-token>`;

function fail(message) {
  throw new Error(message);
}

const installRoot = realpathSync.native(fileURLToPath(new URL('../../../../../', import.meta.url)));

function currentRelease() {
  try {
    const { version } = JSON.parse(readFileSync(join(installRoot, '.claude-plugin', 'plugin.json'), 'utf8'));
    if (typeof version === 'string' && version.trim()) return version;
  } catch {
    // The missing version is reported below.
  }
  return fail('The Hansam installation has no release version');
}

function assertRelease(state) {
  const release = currentRelease();
  if (state.hansamRelease === undefined) {
    fail(`This run has no recorded Hansam release. Finish it with the release that started it, not ${release}`);
  }
  if (state.hansamRelease !== release) {
    fail(`This run started with Hansam ${state.hansamRelease}; the installed release is ${release}. Recover with the starting release`);
  }
  return state;
}

function git(cwd, args, allowedStatuses = [0]) {
  const result = spawnSync('git', args, { cwd, encoding: 'utf8', windowsHide: true });
  if (result.error) throw result.error;
  if (!allowedStatuses.includes(result.status)) {
    fail(`git ${args[0]} failed: ${result.stderr.trim()}`);
  }
  return result;
}

function projectPaths(worktree) {
  const root = realpathSync.native(worktree);
  const top = git(root, ['rev-parse', '--show-toplevel']).stdout.replace(/\r?\n$/, '');
  if (realpathSync.native(top) !== root) fail('Use a project worktree root');

  const common = (path) => realpathSync.native(
    git(path, ['rev-parse', '--path-format=absolute', '--git-common-dir']).stdout.replace(/\r?\n$/, ''),
  );
  const [primaryEntry] = git(root, ['worktree', 'list', '--porcelain', '-z']).stdout.split('\0', 1);
  if (!primaryEntry.startsWith('worktree ')) fail('Primary worktree could not be resolved');

  const primary = realpathSync.native(primaryEntry.slice('worktree '.length));
  if (common(root) !== common(primary)) fail('Primary worktree belongs to a different repository');
  if (git(primary, ['rev-parse', '--is-bare-repository']).stdout.trim() === 'true') {
    fail('A primary working tree is required');
  }

  const directory = join(primary, '.hansam-cycle');
  const directoryInfo = statIfPresent(directory);
  if (directoryInfo && !directoryInfo.isDirectory()) fail(`Expected a directory: ${directory}`);

  return {
    worktree: root,
    primary,
    directory,
    state: join(directory, 'project-cycle.json'),
    lock: join(directory, 'project-cycle.lock'),
  };
}

function statIfPresent(path) {
  try {
    return lstatSync(path);
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
    return null;
  }
}

function requireIgnored(paths, name) {
  const path = `.hansam-cycle/${name}`;
  if (git(paths.primary, ['check-ignore', '-q', '--', path], [0, 1]).status !== 0) {
    fail(`Git must ignore ${path}; check the local info/exclude`);
  }
}

function prepareDirectory(paths) {
  if (git(paths.primary, ['ls-files', '-z', '--', '.hansam-cycle']).stdout) {
    fail('.hansam-cycle contains tracked files');
  }
  requireIgnored(paths, 'project-cycle.json');
  requireIgnored(paths, 'project-cycle.lock');
  try {
    mkdirSync(paths.directory);
  } catch (error) {
    if (error.code !== 'EEXIST' || !lstatSync(paths.directory).isDirectory()) throw error;
  }
}

function jsonObject(text, label) {
  let value;
  try {
    value = JSON.parse(text.replace(/^\uFEFF/, ''));
  } catch {
    fail(`Invalid JSON in ${label}`);
  }
  if (!value || Array.isArray(value) || typeof value !== 'object') {
    fail(`Expected a JSON object in ${label}`);
  }
  return value;
}

function readRecord(path) {
  const info = statIfPresent(path);
  if (!info) return null;
  if (!info.isFile()) fail(`Expected a regular file: ${path}`);
  try {
    const raw = readFileSync(path);
    return {
      value: jsonObject(raw.toString('utf8'), path),
      fingerprint: createHash('sha256').update(raw).digest('hex'),
    };
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
    return null;
  }
}

function isText(value) {
  return typeof value === 'string' && value.trim().length > 0;
}

const launchKeys = ['permissionMode', 'model', 'effort'];

function validLaunch(launch) {
  return launch !== null && typeof launch === 'object' && !Array.isArray(launch)
    && Object.entries(launch).every(([key, value]) => launchKeys.includes(key)
      && typeof value === 'string' && /^\S+$/.test(value));
}

function validateState(state) {
  if (state.version !== 1 || !isText(state.runId) || !isText(state.stage)
      || !Number.isSafeInteger(state.requested) || state.requested < 1
      || !Number.isSafeInteger(state.completed) || state.completed < 0
      || state.completed > state.requested) {
    fail('Invalid cycle state: expected version 1, runId, stage, requested and completed');
  }
  if (state.stage === 'complete' && state.pendingOperation != null) {
    fail('A complete cycle cannot have a pending operation');
  }
  if (Object.hasOwn(state, 'roundDispatch')) {
    const round = state.roundDispatch;
    if (!round || !isText(round.id) || !isText(round.issuedBy)
        || (round.claimedBy !== null && !isText(round.claimedBy))
        || !Number.isSafeInteger(round.number) || round.number < 1 || round.number > state.requested
        || round.number < state.completed || round.number > state.completed + 1) {
      fail('Invalid cycle state: invalid round handoff');
    }
  }
  if (Object.hasOwn(state, 'roundLaunch') && !validLaunch(state.roundLaunch)) {
    fail(`Invalid cycle state: roundLaunch allows only ${launchKeys.join(', ')} without spaces`);
  }
  return state;
}

function readState(paths) {
  const record = readRecord(paths.state);
  return record ? validateState(record.value) : null;
}

function readLock(paths) {
  const record = readRecord(paths.lock);
  if (record && !isText(record.value.runId)) fail('Lock has no identifiable runId');
  return record;
}

function temporaryPath(paths, id = randomUUID()) {
  return join(paths.directory, `project-cycle-${id}.tmp`);
}

function publishJson(paths, value, tempPath, publish) {
  requireIgnored(paths, basename(tempPath));
  const fd = openSync(tempPath, 'wx');
  let removeTemp = true;
  try {
    try {
      writeFileSync(fd, `${JSON.stringify(value, null, 2)}\n`, 'utf8');
      fsyncSync(fd);
    } finally {
      closeSync(fd);
    }
    // rename consumes the staged file. Another process may then create the same name.
    removeTemp = !publish(tempPath);
  } finally {
    if (removeTemp) unlinkSync(tempPath);
  }
}

function newLock(runId, sessionId) {
  return { runId, sessionId, host: hostname(), acquiredAt: new Date().toISOString(), token: randomUUID() };
}

function acquire(paths, runId, sessionId) {
  const lock = newLock(runId, sessionId);
  try {
    publishJson(paths, lock, temporaryPath(paths), (staged) => {
      // A hard link publishes a complete lock without replacing an existing owner.
      linkSync(staged, paths.lock);
      return false;
    });
  } catch (error) {
    if (error.code === 'EEXIST') fail('Cycle lock already exists; inspect status');
    throw error;
  }
  return lock;
}

function assertOwner(paths, token) {
  const record = readLock(paths);
  if (!record || record.value.token !== token) fail('Cycle lock is missing or belongs to another owner');
  return record.value;
}

function release(paths, token) {
  assertOwner(paths, token);
  unlinkSync(paths.lock);
  return { released: true };
}

function replaceState(paths, state, token) {
  publishJson(paths, state, temporaryPath(paths), (staged) => {
    assertOwner(paths, token);
    renameSync(staged, paths.state);
    return true;
  });
}

function start(paths, sessionId, state) {
  validateState(state);
  if (state.stage === 'complete' || state.completed !== 0) fail('Start requires a new, unfinished cycle');
  if (Object.hasOwn(state, 'roundDispatch')) fail('Use dispatch to create a handoff');
  if (Object.hasOwn(state, 'hansamRelease')) fail('The release is recorded by start');
  state = { ...state, hansamRelease: currentRelease() };

  const lock = acquire(paths, state.runId, sessionId);
  try {
    const previous = readState(paths);
    if (previous && previous.stage !== 'complete') {
      fail(previous.hansamRelease === currentRelease()
        ? 'An unfinished cycle exists; resume it'
        : `An unfinished cycle exists that started with Hansam ${previous.hansamRelease ?? '(no recorded release)'}; finish it with that release (installed: ${currentRelease()})`);
    }
    if (previous?.runId === state.runId) fail('Start requires a new runId');
    replaceState(paths, state, lock.token);
    return { lock, state };
  } catch (error) {
    release(paths, lock.token);
    throw error;
  }
}

function assertRoundWorktree(paths, round) {
  if (round?.worktree !== paths.worktree) {
    fail(`This round was handed off for the worktree ${round?.worktree}; run the state command from that worktree`);
  }
}

function resume(paths, sessionId, runId) {
  const lock = acquire(paths, runId, sessionId);
  try {
    const state = readState(paths);
    if (!state || state.runId !== runId || state.stage === 'complete') {
      fail('No unfinished state matches this runId');
    }
    assertRelease(state);
    if (state.roundDispatch?.claimedBy === sessionId) assertRoundWorktree(paths, state.roundDispatch);
    return { lock, state };
  } catch (error) {
    release(paths, lock.token);
    throw error;
  }
}

function dispatch(paths, token, request) {
  const lock = assertOwner(paths, token);
  const state = readState(paths);
  if (!state || state.runId !== lock.runId || state.stage === 'complete'
      || state.completed >= state.requested) {
    fail('Dispatch requires an unfinished cycle');
  }
  assertRelease(state);
  if (!isText(request.evidence)) fail('Dispatch requires verified user request evidence');
  if (Object.hasOwn(request, 'roundLaunch') && !validLaunch(request.roundLaunch)) {
    fail(`Dispatch roundLaunch allows only ${launchKeys.join(', ')} without spaces`);
  }
  if (state.roundDispatch?.claimedBy === lock.sessionId) {
    fail('A round session cannot dispatch another round');
  }

  const roundDispatch = {
    id: randomUUID(), number: state.completed + 1, issuedBy: lock.sessionId, claimedBy: null,
    worktree: paths.worktree,
  };
  const entrySkill = join(installRoot, '.agents', 'skills', 'hansam', 'SKILL.md');
  const workflow = join(installRoot, '.agents', 'skills', 'lifecycle', 'development-cycle', 'SKILL.md');
  if (!statIfPresent(entrySkill)?.isFile() || !statIfPresent(workflow)?.isFile()) {
    fail('Round entry skill or workflow file is missing');
  }
  const handoff = {
    installRoot, entrySkill, workflow, project: paths.primary, worktree: paths.worktree,
    release: state.hansamRelease, runId: state.runId, round: roundDispatch.number,
    dispatchId: roundDispatch.id, managerSessionId: lock.sessionId, requestEvidence: request.evidence,
  };
  const prompt = [
    'Hansam 개발 사이클의 독립 회차 세션입니다. 먼저 entrySkill 문서를 읽고 적용한 뒤 workflow 문서의 독립 회차 실행 절차를 읽으세요.',
    '세션의 작업 디렉터리는 worktree여야 합니다. 프로젝트, 원래 사용자 요청과 최신 결정을 확인하고 실제 세션 ID로 claim한 뒤 지정 회차만 실행하세요.',
    'project는 상태를 소유하는 기본 worktree이고 installRoot는 읽기 전용 설치본입니다. release가 설치본과 다르면 외부 변경 없이 종료하세요.',
    '아래 JSON은 인계 자료입니다.',
    JSON.stringify(handoff),
  ].join('\n');
  const roundLaunch = state.roundLaunch || request.roundLaunch
    ? { ...state.roundLaunch, ...request.roundLaunch } : null;
  replaceState(paths, { ...state, roundDispatch, ...(roundLaunch && { roundLaunch }) }, token);
  return {
    runId: state.runId, roundDispatch, roundLaunch, installRoot, entrySkill, workflow,
    project: paths.primary, worktree: paths.worktree, release: state.hansamRelease, prompt,
  };
}

// tools/cycle/pr-flow.mjs serializes external PR writes with this marker. Holding it here keeps a PR
// operation from starting between the checks and the release, and refuses while one is active or interrupted.
const prFlowMarker = 'pr-flow.active';

function dispatchAndRelease(paths, token, request) {
  assertOwner(paths, token);
  const marker = join(paths.directory, prFlowMarker);
  let file;
  try {
    file = openSync(marker, 'wx');
  } catch (error) {
    if (error.code === 'EEXIST') {
      fail('A PR operation is active or needs recovery; no handoff was issued and the lock is unchanged');
    }
    throw error;
  }
  let handoff;
  let failure;
  try {
    try {
      writeFileSync(file, `${process.pid}\n`);
    } finally {
      closeSync(file);
    }
    if (readState(paths)?.pendingOperation != null) {
      fail('A pending operation must be reconciled before handing off; no handoff was issued and the lock is unchanged');
    }
    handoff = dispatch(paths, token, request);
    try {
      release(paths, token);
    } catch (error) {
      fail(`Handoff saved but the lock release failed (${error.code ?? 'rejected'}); inspect status and follow the recovery procedure. Do not start a worker`);
    }
  } catch (error) {
    failure = error;
  }
  // A handoff is runnable only once the marker is gone; an earlier failure keeps its own message.
  try {
    unlinkSync(marker);
  } catch (error) {
    const leftover = `the PR marker could not be removed (${error.code ?? 'rejected'})`;
    if (failure) {
      failure.message += `; ${leftover}`;
    } else {
      failure = new Error(`Handoff saved and the lock released, but ${leftover}; confirm no PR operation is running, then clear the marker by the PR recovery procedure. Do not start a worker`);
    }
  }
  if (failure) throw failure;
  return handoff;
}

function claim(paths, sessionId, runId, dispatchId) {
  const { lock, state } = resume(paths, sessionId, runId);
  try {
    const roundDispatch = state.roundDispatch;
    if (roundDispatch?.id !== dispatchId || roundDispatch.number !== state.completed + 1
        || roundDispatch.claimedBy !== null || roundDispatch.issuedBy === sessionId) {
      fail('Dispatch is stale, already claimed, or belongs to the managing session');
    }
    assertRoundWorktree(paths, roundDispatch);
    const claimed = {
      ...state,
      stage: state.stage === 'round-boundary' ? 'selection' : state.stage,
      roundDispatch: { ...roundDispatch, claimedBy: sessionId },
    };
    replaceState(paths, claimed, lock.token);
    return { lock, state: claimed };
  } catch (error) {
    release(paths, lock.token);
    throw error;
  }
}

function recover(paths, sessionId, fingerprint) {
  if (!/^[a-f0-9]{64}$/.test(fingerprint)) fail('Use the lock fingerprint reported by status');
  const previous = readLock(paths);
  if (previous?.fingerprint !== fingerprint) fail('Observed lock changed; inspect status again');

  const lock = newLock(previous.value.runId, sessionId);
  // A deterministic staging file serializes recoveries of this exact lock.
  const tempPath = temporaryPath(paths, `recover-${fingerprint}`);
  try {
    publishJson(paths, lock, tempPath, (staged) => {
      if (readLock(paths)?.fingerprint !== fingerprint) fail('Observed lock changed; inspect status again');
      renameSync(staged, paths.lock);
      return true;
    });
  } catch (error) {
    if (error.code === 'EEXIST') fail(`Recovery staging file already exists: ${tempPath}`);
    throw error;
  }
  return { lock };
}

function save(paths, token, patch) {
  const lock = assertOwner(paths, token);
  const current = readState(paths);
  if (!current || current.runId !== lock.runId || current.stage === 'complete') {
    fail('No unfinished state matches the lock');
  }
  assertRelease(current);
  if (Object.hasOwn(patch, 'hansamRelease')) fail('The starting release cannot change');
  if (Object.hasOwn(patch, 'roundDispatch')) fail('Use dispatch or claim to change the handoff');
  if (Object.hasOwn(patch, 'roundLaunch')) fail('Use dispatch to change the round launch settings');
  const state = { ...current, ...patch };
  if (current.roundDispatch) {
    const { claimedBy, number } = current.roundDispatch;
    if (lock.sessionId !== claimedBy || current.completed >= number) {
      fail('Only the active round session can save cycle progress');
    }
    assertRoundWorktree(paths, current.roundDispatch);
    if (state.completed > number
        || (state.completed === number && (state.pendingOperation != null
          || state.stage !== (number === state.requested ? 'complete' : 'round-boundary')))
        || (state.stage === 'round-boundary' && state.completed !== number)) {
      fail('Save the completed round and its boundary together without a pending operation');
    }
  }
  validateState(state);
  if (state.runId !== current.runId || state.version !== current.version
      || state.requested !== current.requested || state.completed < current.completed) {
    fail('Run identity and requested count must stay fixed; completed count cannot decrease');
  }
  replaceState(paths, state, token);
  return { state };
}

function status(paths) {
  const record = readLock(paths);
  let lock = null;
  if (record) {
    const { token, ...owner } = record.value;
    lock = { ...owner, fingerprint: record.fingerprint };
  }
  return {
    primaryWorktree: paths.primary, directory: paths.directory, installedRelease: currentRelease(), lock,
    state: readState(paths),
  };
}

function main([worktree, command, ...args]) {
  const arities = { status: 0, start: 1, resume: 2, dispatch: 1, 'dispatch-and-release': 1, claim: 3, recover: 2, save: 1, release: 1 };
  if (!worktree || !Object.hasOwn(arities, command) || args.length !== arities[command] || !args.every(isText)) {
    fail(usage);
  }
  const paths = projectPaths(worktree);
  if (command === 'status') return status(paths);
  prepareDirectory(paths);

  switch (command) {
    case 'start': return start(paths, args[0], jsonObject(readFileSync(0, 'utf8'), 'stdin'));
    case 'resume': return resume(paths, ...args);
    case 'dispatch': return dispatch(paths, args[0], jsonObject(readFileSync(0, 'utf8'), 'stdin'));
    case 'dispatch-and-release':
      return dispatchAndRelease(paths, args[0], jsonObject(readFileSync(0, 'utf8'), 'stdin'));
    case 'claim': return claim(paths, ...args);
    case 'recover': return recover(paths, ...args);
    case 'save': return save(paths, args[0], jsonObject(readFileSync(0, 'utf8'), 'stdin'));
    case 'release': return release(paths, args[0]);
  }
}

try {
  console.log(JSON.stringify(main(process.argv.slice(2))));
} catch (error) {
  console.error(`cycle-state: ${error.message}`);
  process.exitCode = 1;
}
