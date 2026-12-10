import { readFileSync, realpathSync, statSync } from 'node:fs';
import { isAbsolute, join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { CliFailure } from '../cli-process.mjs';

function isText(value) {
  return typeof value === 'string' && value.trim() !== '';
}

function gitCommonDirectory(directory) {
  const result = spawnSync('git', ['rev-parse', '--path-format=absolute', '--git-common-dir'],
    { cwd: directory, encoding: 'utf8', windowsHide: true });
  if (result.status !== 0 || !result.stdout.trim()) {
    throw new CliFailure('input', 'Dispatch worktree and project must be Git worktrees.');
  }
  return realpathSync.native(result.stdout.trim());
}

// Reads the current unclaimed cycle-state dispatch result and confirms it belongs to this installation, its
// starting release and one repository. Both round launchers start only from a dispatch that passes this check.
export function readDispatch(source) {
  const raw = readFileSync(source === '-' ? 0 : source, 'utf8');
  let dispatch;
  try {
    dispatch = JSON.parse(raw.replace(/^﻿/, ''));
  } catch {
    throw new CliFailure('input', 'Expected a UTF-8 cycle-state dispatch JSON object.');
  }
  const round = dispatch?.roundDispatch;
  const absolute = (value) => typeof value === 'string' && isAbsolute(value);
  if (!isText(dispatch?.runId) || !isText(dispatch.prompt) || !absolute(dispatch.installRoot)
      || !absolute(dispatch.project) || !absolute(dispatch.worktree) || !isText(dispatch.release)
      || !isText(round?.id) || !Number.isSafeInteger(round.number) || round.number < 1 || round.claimedBy !== null) {
    throw new CliFailure('input', 'Pass the current unclaimed cycle-state dispatch result.');
  }
  const installRoot = realpathSync.native(fileURLToPath(new URL('../../', import.meta.url)));
  const entrySkill = join(installRoot, '.agents', 'skills', 'hansam', 'SKILL.md');
  const workflow = join(installRoot, '.agents', 'skills', 'lifecycle', 'development-cycle', 'SKILL.md');
  if (realpathSync.native(dispatch.installRoot) !== installRoot || dispatch.entrySkill !== entrySkill
      || dispatch.workflow !== workflow || !statSync(entrySkill).isFile() || !statSync(workflow).isFile()) {
    throw new CliFailure('input', 'The dispatch must use this installation and its entry skill and workflow.');
  }
  const manifest = JSON.parse(readFileSync(join(installRoot, '.claude-plugin', 'plugin.json'), 'utf8'));
  if (dispatch.release !== manifest.version) {
    throw new CliFailure('input', 'The dispatch release differs from this installation; use the starting release.');
  }
  const worktree = realpathSync.native(dispatch.worktree);
  const project = realpathSync.native(dispatch.project);
  if (!statSync(worktree).isDirectory() || !statSync(project).isDirectory()) {
    throw new CliFailure('input', 'Dispatch worktree and project must be directories.');
  }
  if (gitCommonDirectory(worktree) !== gitCommonDirectory(project)) {
    throw new CliFailure('input', 'Dispatch worktree and project belong to different repositories.');
  }
  return { dispatch, round, installRoot, worktree, project };
}

export const print = (value) => console.log(JSON.stringify(value));
