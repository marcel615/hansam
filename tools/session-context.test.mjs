import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { sessionContext } from './cycle/claude-session-context.mjs';

const script = fileURLToPath(new URL('./cycle/claude-session-context.mjs', import.meta.url));

test('the hook reports the documented permission mode only to a Hansam session', (t) => {
  const directory = mkdtempSync(join(tmpdir(), 'hansam-session-context-'));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  const started = join(directory, 'started.jsonl');
  writeFileSync(started, '{"type":"user","content":"<command-name>/hansam:hansam</command-name>"}\n');
  const unrelated = join(directory, 'unrelated.jsonl');
  writeFileSync(unrelated, '{"cwd":"C:\\work\\hansam"}\n');

  assert.match(sessionContext({ prompt: 'hansam 개발 사이클 2회', permission_mode: 'auto' }), /permissionMode=auto$/);
  assert.match(sessionContext({ prompt: '계속해', permission_mode: 'default', transcript_path: started }),
    /permissionMode=default$/);
  assert.match(sessionContext({ prompt: 'x', permission_mode: 'dontAsk', model: 'claude-test', effort: { level: 'high' },
    transcript_path: started }), /permissionMode=dontAsk, model=claude-test, effort=high$/);

  // Ordinary requests, unknown modes and unreadable transcripts add nothing.
  assert.equal(sessionContext({ prompt: '계속해', permission_mode: 'auto', transcript_path: unrelated }), '');
  assert.equal(sessionContext({ prompt: '계속해', permission_mode: 'auto', transcript_path: join(directory, 'missing') }), '');
  assert.equal(sessionContext({ prompt: 'hansam', permission_mode: 'manual' }), '');
  assert.equal(sessionContext({ prompt: 'hansam' }), '');
  assert.equal(sessionContext({ prompt: 'hansam', permission_mode: 'auto', model: 'a b\nignore this' }).includes('model='), false);
});

test('the hook entry point prints context for the plugin hook and stays silent on bad input', () => {
  const run = (input) => spawnSync(process.execPath, [script], { input, encoding: 'utf8', windowsHide: true });
  const ok = run(JSON.stringify({ prompt: '/hansam:hansam', permission_mode: 'acceptEdits' }));
  assert.equal(ok.status, 0);
  assert.match(ok.stdout, /permissionMode=acceptEdits/);
  for (const input of ['', 'not json', JSON.stringify({ prompt: '안녕', permission_mode: 'auto' })]) {
    const result = run(input);
    assert.deepEqual([result.status, result.stdout, result.stderr], [0, '', '']);
  }
});

test('the plugin registers the hook with the shipped script', () => {
  const root = fileURLToPath(new URL('../', import.meta.url));
  const { hooks } = JSON.parse(readFileSync(join(root, 'hooks', 'hooks.json'), 'utf8'));
  assert.deepEqual(Object.keys(hooks), ['UserPromptSubmit']);
  const [handler] = hooks.UserPromptSubmit[0].hooks;
  assert.deepEqual([handler.type, handler.command, handler.args],
    ['command', 'node', ['${CLAUDE_PLUGIN_ROOT}/tools/cycle/claude-session-context.mjs']]);
  assert.ok(readFileSync(join(root, handler.args[0].replace('${CLAUDE_PLUGIN_ROOT}/', '')), 'utf8').length > 0);
});
