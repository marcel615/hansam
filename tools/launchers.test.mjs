import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, rmdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { readReviewerConfig } from './agents/read-agent-config.mjs';
import { reviewWithClaude, reviewWithCodex } from './agents/run-reviewer.mjs';
import { installReadRule, runClaudeSession } from './claude-session.mjs';
import { resolveCli } from './cli-process.mjs';

const testSession = '10000000-0000-4000-8000-000000000001';

test('Reviewer registry defaults to native and validates YAML and configured values', async (t) => {
  const directory = mkdtempSync(join(tmpdir(), 'hansam-reviewer-config-'));
  const path = join(directory, 'register.yaml');
  t.after(() => {
    try {
      rmSync(path, { force: true });
    } finally {
      rmdirSync(directory);
    }
  });

  assert.deepEqual(await readReviewerConfig(path), { provider: 'native' });
  writeFileSync(path, 'projects: []\n');
  assert.deepEqual(await readReviewerConfig(path), { provider: 'native' });
  writeFileSync(path, 'agents:\n  reviewer: codex\n');
  assert.deepEqual(await readReviewerConfig(path), { provider: 'codex' });
  writeFileSync(path, 'agents:\n  reviewer:\n    provider: claude\n    model: sonnet\n    effort: high\n');
  assert.deepEqual(await readReviewerConfig(path), { provider: 'claude', model: 'sonnet', effort: 'high' });

  for (const [input, message] of [
    ['agents: []', /매핑/],
    ['agents: {investigator: native, reviewer: codex}', /reviewer만/],
    ['agents: {reviewer: auto}', /provider/],
    ['agents: {reviewer: {provider: native, model: demo}}', /교차 CLI/],
    ['agents: {reviewer: {provider: claude, model: "--bad"}}', /모델 ID/],
    ['agents: {reviewer: {provider: claude, effort: highest}}', /추론 강도/],
    ['agents: {reviewer: {provider: codex, extra: test}}', /지원하지 않는/],
    ['agents:\n  reviewer: codex\n  reviewer: claude', /DUPLICATE_KEY/],
  ]) {
    writeFileSync(path, input + '\n');
    await assert.rejects(readReviewerConfig(path), message);
  }
});

test('CLI launch accepts a native absolute file and denies a relative or missing path', () => {
  assert.ok(resolveCli('test', process.execPath));
  assert.throws(() => resolveCli('test', 'cli.cmd'), /absolute executable/);
  assert.throws(() => resolveCli('test', join(tmpdir(), 'missing-hansam-cli.exe')), /unavailable/);
});

test('an npm wrapper on PATH resolves only to a verified native executable inside its own package', (t) => {
  const directory = mkdtempSync(join(tmpdir(), 'hansam-npm-wrapper-'));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  const previous = process.env.PATH;
  t.after(() => { process.env.PATH = previous; });
  process.env.PATH = directory;
  writeFileSync(join(directory, 'codex.cmd'), '@echo off\r\n');
  assert.throws(() => resolveCli('codex'), /unavailable/, 'a wrapper alone is never executed');
  if (process.platform !== 'win32') return;

  const native = join(directory, 'node_modules', '@openai', 'codex', 'node_modules', '@openai', 'codex-win32-x64',
    'vendor', 'x86_64-pc-windows-msvc', 'bin');
  mkdirSync(native, { recursive: true });
  // Not a Codex executable: its version output does not identify the CLI.
  copyFileSync(process.execPath, join(native, 'codex.exe'));
  assert.throws(() => resolveCli('codex'), /unavailable/);
  assert.throws(() => resolveCli('codex', join(directory, 'codex.cmd')), /unavailable/);
});

test('the installation read rule covers one tree and rejects patterns', () => {
  assert.equal(installReadRule(String.raw`C:\Users\Ada Lovelace\.claude\plugins\cache\hansam\hansam\3.0.0`),
    'Read(//c/Users/Ada Lovelace/.claude/plugins/cache/hansam/hansam/3.0.0/**)');
  assert.equal(installReadRule('/home/ada/.codex/plugins/hansam/'), 'Read(//home/ada/.codex/plugins/hansam/**)');
  for (const bad of [String.raw`C:\plugins\ha*nsam`, '/plugins/[x]', 'relative/path']) {
    assert.throws(() => installReadRule(bad), /Read permission rule/);
  }
});

function runFixture(behavior) {
  // Use a separate Node process to exercise the real JSONL, stdin and close events.
  return async (_exe, args, options) => {
    const { runJsonLines } = await import('./cli-process.mjs');
    const source = [
      'const rl = require("node:readline").createInterface({input:process.stdin});',
      'const [scenario,id]=process.argv.slice(1);',
      'const emit = x => process.stdout.write(JSON.stringify(x)+"\\n");',
      'const response = (request_id,response) => emit({type:"control_response",response:{request_id,subtype:"success",response}});',
      'rl.on("line",line=>{',
      'const event=JSON.parse(line);',
      'switch(event.request_id){',
      'case "initialize": response("initialize",{current_permission_mode:scenario==="wrong-mode"?"plan":"dontAsk",models:[{value:"sonnet",resolvedModel:"claude-test"}]});break;',
      'case "get_settings": response("get_settings",{effective:{disableAllHooks:true},served_settings_state:"ineligible",sources:[{source:scenario==="managed"?"policySettings":"flagSettings"}]});break;',
      'case "mcp_status": response("mcp_status",{mcpServers:scenario==="mcp"?[{name:"external"}]:[]});break;',
      'default:',
      'if(event.type!=="user" || event.session_id!==id || event.message.content!=="한글 검증") process.exit(3);',
      'if(["managed","mcp","wrong-mode"].includes(scenario)) process.exit(4);',
      'const session_id=scenario==="wrong-id"?"other":id;',
      'emit({type:"system",subtype:"init",session_id,model:"claude-test",permissionMode:"dontAsk",mcp_servers:[],tools:scenario==="write-tool"?["Read","Write"]:["Read","Grep","Glob"]});',
      'emit({type:"result",subtype:"success",session_id,is_error:false,result:"이전 결과",permission_denials:[]});',
      'setTimeout(()=>{',
      'if(scenario==="exit-error") process.exit(5);',
      'emit({type:"result",subtype:scenario==="result-error"?"error_during_execution":"success",session_id,is_error:scenario==="result-error",result:"최종 결과",permission_denials:[{}]});',
      '},30);',
      '}});',
    ].join('\n');
    const sessionId = args[args.indexOf('--session-id') + 1];
    return runJsonLines(process.execPath, ['-e', source, behavior, sessionId], options);
  };
}

const claudeOptions = {
  cwd: process.cwd(), sessionId: testSession, model: 'sonnet', permissionMode: 'dontAsk', prompt: '한글 검증',
};

test('Claude round preserves init identity, model alias and the last result after process exit', async () => {
  const starts = [];
  const result = await runClaudeSession('unused', [], {
    ...claudeOptions, onStart: ({ session_id }) => starts.push(session_id),
  }, runFixture('normal'));
  assert.deepEqual(starts, [testSession]);
  assert.deepEqual(result, { model: 'claude-test', summary: '최종 결과', permissionDenials: 1 });
  for (const [scenario, reason] of [
    ['wrong-mode', /permission mode/], ['wrong-id', /session ID/],
    ['exit-error', /exited unsuccessfully/], ['result-error', /successful final result/],
  ]) {
    await assert.rejects(runClaudeSession('unused', [], claudeOptions, runFixture(scenario)), reason);
  }
});

test('Claude Reviewer gates the payload on settings and MCP, then checks actual tool exposure', async () => {
  const options = { ...claudeOptions, isolated: true };
  const result = await runClaudeSession('unused', [], options, runFixture('normal'));
  assert.equal(result.summary, '최종 결과');
  for (const [scenario, reason] of [
    ['managed', /managed settings/], ['mcp', /MCP server/], ['write-tool', /unexpected tool/],
  ]) {
    await assert.rejects(runClaudeSession('unused', [], options, runFixture(scenario)), reason);
  }

  const review = await reviewWithClaude('claude', { model: 'sonnet', effort: 'high' }, tmpdir(), 'review', async (
    executable, args, options,
  ) => {
    assert.equal(executable, 'claude');
    assert.ok(args.includes('--restricted') && args.includes('--strict-mcp-config') && args.includes('mcp__*'));
    assert.equal(args[args.indexOf('--tools') + 1], 'Read,Grep,Glob');
    assert.ok(args.includes('--model=sonnet') && args.includes('--effort=high'));
    assert.equal(options.permissionMode, 'dontAsk');
    assert.equal(options.isolated, true);
    return result;
  });
  assert.deepEqual(review, { model: 'claude-test', review: '최종 결과', effortRequested: 'high', effortApplied: null });
});

test('Codex Reviewer disables MCP before passing input under read-only permissions', async () => {
  let mcpQueries = 0;
  const server = { name: 'local', enabled: true, transport: { type: 'stdio' } };
  const result = await reviewWithCodex('codex', { model: 'fixture', effort: 'high' }, 'review', false, {
    listServers(_exe, args) {
      if (++mcpQueries === 1) return [server];
      assert.ok(args.some((value) => value.startsWith('mcp_servers.local={enabled=false,')));
      return [{ ...server, enabled: false }];
    },
    check(_exe, args) {
      assert.ok(args.includes(':read-only') && args.includes("approval_policy='never'"));
      assert.ok(args.includes('project_doc_max_bytes=0'), 'installed AGENTS.md is not a project instruction');
      return 'HANSAM_READ_ONLY\n';
    },
    run(_exe, args, options) {
      assert.equal(mcpQueries, 2);
      assert.equal(options.input, 'review');
      assert.equal(args[args.indexOf('--sandbox') + 1], 'read-only');
      assert.ok(args.includes('multi_agent_v2') && args.includes('--ignore-user-config'));
      assert.ok(args.includes('--skip-git-repo-check'), 'the installation may have no Git metadata');
      const io = { ready() {} };
      options.onEvent({ type: 'thread.started', thread_id: 'real-thread' }, io);
      options.onEvent({ type: 'item.completed', item: { type: 'agent_message', text: 'reviewed' } }, io);
      options.onEvent({ type: 'turn.completed' }, io);
    },
  });
  assert.deepEqual(result, { model: null, review: 'reviewed', sandbox: 'default', readProbe: 'passed',
    effortRequested: 'high', effortApplied: null });

  await assert.rejects(reviewWithCodex('codex', {}, 'review', false, {
    listServers: () => [server],
    check: () => assert.fail('should not start sandbox or launch with active MCP'),
  }), /still reports active/);
  await assert.rejects(reviewWithCodex('codex', {}, 'review', false, {
    listServers: () => [],
    check: () => 'HANSAM_READ_ONLY',
    run(_exe, _args, options) {
      options.onEvent({ type: 'thread.started', thread_id: 'real-thread' }, { ready() {} });
      options.onEvent({ type: 'turn.failed' }, {});
    },
  }), /completed review/);
});

test('Codex Reviewer confirms the sandbox can read the role and project, and picks MXC only when needed', async () => {
  const noMcp = { listServers: () => [] };
  const events = {
    run(_exe, _args, options) {
      options.onEvent({ type: 'thread.started', thread_id: 'real-thread' }, { ready() {} });
      options.onEvent({ type: 'item.completed', item: { type: 'agent_message', text: 'reviewed' } }, {});
      options.onEvent({ type: 'turn.completed' }, {});
    },
  };
  // Without MXC the sandbox answers but cannot read; only MXC returns file content.
  const mxcOnly = (_exe, args) => {
    if (/HANSAM_READ_ONLY/.test(args.slice(args.indexOf('--') + 1).join(' '))) return 'HANSAM_READ_ONLY\n';
    return args.includes("windows.sandbox='mxc'") ? 'content\n' : '';
  };
  await assert.rejects(reviewWithCodex('codex', {}, 'review', false, {
    ...noMcp, project: process.cwd(), check: mxcOnly, run: () => assert.fail('the model is not called'),
  }), /could not read the role document or the project/);

  const probed = [];
  const recording = (executable, args, cwd) => {
    probed.push({ mxc: args.includes("windows.sandbox='mxc'"), cwd });
    return mxcOnly(executable, args);
  };
  const forced = await reviewWithCodex('codex', {}, 'review', true, {
    ...noMcp, ...events, project: process.cwd(), check: recording,
  });
  assert.equal(forced.sandbox, 'mxc');
  assert.equal(forced.readProbe, 'passed');
  assert.ok(probed.length >= 3 && probed.every(({ mxc }) => mxc));
  assert.ok(probed.some(({ cwd }) => cwd === process.cwd()), 'the project is read from the project directory');

  if (process.platform === 'win32') {
    probed.length = 0;
    const auto = await reviewWithCodex('codex', {}, 'review', undefined, {
      ...noMcp, ...events, project: process.cwd(), check: recording,
    });
    assert.equal(auto.sandbox, 'mxc');
    assert.equal(probed[0].mxc, false, 'the default sandbox is tried first');
  }
});

test('launcher entry points return a single sanitized error JSON for invalid requests', () => {
  for (const [script, args, input] of [
    ['./agents/run-reviewer.mjs', [], '{"token":"do-not-print"}'],
    ['./cycle/start-claude-round.mjs', ['-'], '{"prompt":"do-not-print"}'],
  ]) {
    const result = spawnSync(process.execPath, [fileURLToPath(new URL(script, import.meta.url)), ...args], {
      input, encoding: 'utf8', windowsHide: true,
    });
    assert.equal(result.status, 1, result.stderr);
    assert.doesNotMatch(result.stdout, /do-not-print/);
    const body = JSON.parse(result.stdout);
    assert.equal(body.ok, false);
    assert.equal(body.stage, 'input');
  }
});

test('Claude round launcher runs in the executing worktree, not the installation', () => {
  const launcher = fileURLToPath(new URL('./cycle/start-claude-round.mjs', import.meta.url));
  const installRoot = realpathSync.native(fileURLToPath(new URL('../', import.meta.url)));
  const directory = mkdtempSync(join(tmpdir(), 'hansam-round-launch-'));
  try {
    const worktree = join(directory, 'work tree');
    mkdirSync(worktree);
    const git = (cwd) => execFileSync('git', ['init', '-q'], { cwd, windowsHide: true });
    git(worktree);
    const other = join(directory, 'other repository');
    mkdirSync(other);
    git(other);
    const release = JSON.parse(readFileSync(join(installRoot, '.claude-plugin', 'plugin.json'), 'utf8')).version;
    const dispatch = {
      runId: 'run', prompt: 'prompt', installRoot, release, project: worktree, worktree,
      entrySkill: join(installRoot, '.agents', 'skills', 'hansam', 'SKILL.md'),
      workflow: join(installRoot, '.agents', 'skills', 'lifecycle', 'development-cycle', 'SKILL.md'),
      roundDispatch: { id: 'dispatch', number: 1, claimedBy: null },
    };
    const run = (value) => spawnSync(process.execPath, [launcher, '-', '--executable', join(directory, 'missing-claude.exe')], {
      input: JSON.stringify(value), encoding: 'utf8', windowsHide: true,
    });
    // A valid dispatch passes validation and fails only at the CLI lookup.
    let body = JSON.parse(run(dispatch).stdout);
    assert.equal(body.ok, false);
    assert.match(body.reason, /unavailable/);
    for (const broken of [
      { ...dispatch, installRoot: directory },
      { ...dispatch, entrySkill: join(directory, 'SKILL.md') },
      { ...dispatch, worktree: join(directory, 'missing') },
      { ...dispatch, release: undefined },
      { ...dispatch, release: '0.0.0-other' },
      { ...dispatch, project: other },
      { ...dispatch, worktree: undefined },
    ]) {
      body = JSON.parse(run(broken).stdout);
      assert.equal(body.ok, false);
      assert.doesNotMatch(body.reason, /unavailable/);
    }
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});
