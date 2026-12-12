import assert from 'node:assert/strict';
import { chmodSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { loadSettings, saveSettings, listModels } from './agents/settings.mjs';
import { readReviewerConfig } from './agents/read-agent-config.mjs';

function fixture(t, source) {
  const directory = mkdtempSync(join(tmpdir(), 'hansam settings '));
  t.after(() => rmSync(directory, { force: true, recursive: true }));
  const path = join(directory, '설정.yaml');
  if (source) writeFileSync(path, source);
  return path;
}

test('missing file, mapping, switch without inheritance, reset and validator round trip', async t => {
  const path = fixture(t);
  const first = await loadSettings(path);
  assert.deepEqual(first.reviewer, { provider: 'native' });
  const reviewer = { provider: 'codex', model: 'future-model', effort: 'ultra' };
  const saved = await saveSettings(path, { version: first.version, reviewer });
  assert.deepEqual(await readReviewerConfig(path), reviewer);
  const next = await saveSettings(path, { version: saved.version, reviewer: { provider: 'claude' } });
  assert.deepEqual(await readReviewerConfig(path), { provider: 'claude' });
  await saveSettings(path, { version: next.version, reviewer: null });
  assert.doesNotMatch(readFileSync(path, 'utf8'), /reviewer/);
  assert.deepEqual(await readReviewerConfig(path), { provider: 'native' });
});

test('string form, BOM, CRLF, comments and unrelated keys survive editing', async t => {
  const path = fixture(t, '\uFEFF# keep\r\nother: 한글\r\nagents:\r\n  reviewer: claude\r\n');
  const { version } = await loadSettings(path);
  await saveSettings(path, { version, reviewer: { provider: 'codex', model: 'true' } });
  assert.ok(readFileSync(path, 'utf8').startsWith('\uFEFF# keep\r\nother: 한글\r\n'));
  assert.equal((await readReviewerConfig(path)).model, 'true');
});

test('invalid inputs, external edits and invalid source leave original intact', async t => {
  const path = fixture(t, '{}');
  const { version } = await loadSettings(path);
  for (const reviewer of [{ provider: 'native', effort: 'high' }, { provider: 'claude', model: '-bad' }]) {
    await assert.rejects(saveSettings(path, { version, reviewer }));
    assert.equal(readFileSync(path, 'utf8'), '{}');
  }
  writeFileSync(path, 'agents: [');
  await assert.rejects(saveSettings(path, { version, reviewer: null }), /changed/);
  await assert.rejects(loadSettings(path), /Invalid YAML/);
  assert.equal(readFileSync(path, 'utf8'), 'agents: [');
});

test('Windows read-only target rejects replacement', { skip: process.platform !== 'win32' }, async t => {
  const path = fixture(t, '{}');
  const { version } = await loadSettings(path);
  chmodSync(path, 0o444);
  try {
    await assert.rejects(saveSettings(path, { version, reviewer: { provider: 'claude' } }));
    assert.equal(readFileSync(path, 'utf8'), '{}');
  } finally { chmodSync(path, 0o666); }
});

test('unavailable CLI falls back without an unhandled process error', async t => {
  await assert.rejects(listModels(fixture(t)), /unavailable/);
});

test('editing and resetting preserve unrelated integers beyond Number precision', async t => {
  const path = fixture(t, 'account: 9007199254740993\n');
  for (const reviewer of [{ provider: 'codex' }, null]) {
    const { version } = await loadSettings(path);
    await saveSettings(path, { version, reviewer });
    assert.match(readFileSync(path, 'utf8'), /^account: 9007199254740993$/m);
  }
});

test('another Settings writer holds the lock, stale window cannot overwrite a newer save', async t => {
  const path = fixture(t, '{}');
  const { version } = await loadSettings(path);
  const request = { version, reviewer: { provider: 'codex' } };
  writeFileSync(path + '.settings-lock', '');
  await assert.rejects(saveSettings(path, request), { code: 'EEXIST' });
  assert.equal(readFileSync(path, 'utf8'), '{}');
  rmSync(path + '.settings-lock');
  await saveSettings(path, request);
  await assert.rejects(saveSettings(path, { version, reviewer: null }), /changed/);
});
