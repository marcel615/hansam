import { spawn } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import { linkSync, lstatSync, mkdirSync, readFileSync, realpathSync, renameSync, unlinkSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { createInterface } from 'node:readline';
import { pathToFileURL } from 'node:url';
import { isDeepStrictEqual } from 'node:util';
import yaml from '../vendor/yaml/dist/index.js';
import { resolveCli } from '../cli-process.mjs';
import { defaultConfigPath, readReviewerConfig, reviewerConfig, isModel, claudeEfforts } from './read-agent-config.mjs';

function snapshot(path) {
  if (!lstatSync(path, { throwIfNoEntry: false })) return { source: '{}', version: 'missing' };
  if (!lstatSync(path).isFile()) throw new Error('Expected a regular config file.');
  const bytes = readFileSync(path);
  const source = new TextDecoder('utf8', { fatal: true, ignoreBOM: true }).decode(bytes);
  return { source, version: createHash('sha256').update(bytes).digest('hex') };
}

function unchanged(path, version) {
  const current = snapshot(path);
  if (current.version !== version) throw new Error('Configuration changed. Reopen Settings.');
  return current;
}

const parse = source => yaml.parseDocument(source, { stringKeys: true, uniqueKeys: true, intAsBigInt: true });
const key = ['agents', 'reviewer'];

export async function loadSettings(path) {
  const { version, source } = snapshot(path);
  const reviewer = await readReviewerConfig(path);
  unchanged(path, version);
  return { path, reviewer, version, explicit: parse(source).hasIn(key), claudeEfforts };
}

export async function saveSettings(path, { version, reviewer }) {
  const { source } = unchanged(path, version);
  const before = await loadSettings(path);
  unchanged(path, version);
  const doc = parse(source);
  const original = doc.toJS();
  const expected = reviewer === null ? { provider: 'native' } : reviewerConfig(reviewer);
  if (reviewer === null) {
    if (!before.explicit) return before;
    doc.deleteIn(key);
  } else {
    if (version === 'missing') doc.contents.flow = false;
    const node = doc.createNode(expected);
    const old = doc.getIn(key, true);
    if (old) {
      node.commentBefore = old.commentBefore;
      node.comment = old.comment;
    }
    doc.setIn(key, node);
  }
  let output = doc.toString({ lineWidth: 0 });
  if (source.startsWith('\uFEFF')) output = '\uFEFF' + output;
  if (source.includes('\r\n')) output = output.replaceAll('\n', '\r\n');

  mkdirSync(dirname(path), { recursive: true });
  const temp = path + '.' + randomUUID() + '.tmp';
  try {
    writeFileSync(temp, output, { flag: 'wx', mode: 0o600 });
    const candidate = await loadSettings(temp);
    const result = parse(output).toJS();
    delete original.agents;
    delete result.agents;
    if (!isDeepStrictEqual(candidate.reviewer, expected) || candidate.explicit !== (reviewer !== null)
        || !isDeepStrictEqual(original, result)) throw new Error('Cannot safely rewrite this YAML.');
    // Serialize the final compare-and-replace across Settings windows.
    const lock = path + '.settings-lock';
    writeFileSync(lock, '', { flag: 'wx', mode: 0o600 });
    try {
      unchanged(path, version);
      if (version === 'missing') linkSync(temp, path);
      else renameSync(temp, path);
    } finally {
      unlinkSync(lock);
    }
    return { ...candidate, path };
  } finally {
    if (lstatSync(temp, { throwIfNoEntry: false })) unlinkSync(temp);
  }
}

export async function listModels(executable = resolveCli('codex'), timeout = 8000) {
  const child = spawn(executable, ['app-server'], { windowsHide: true, stdio: ['pipe', 'pipe', 'ignore'] });
  const lines = createInterface({ input: child.stdout });
  const closed = new Promise(resolve => child.once('close', resolve));
  const models = [];
  const send = message => child.stdin.write(JSON.stringify(message) + '\n');
  let id = 1;
  try {
    await new Promise((resolve, reject) => {
      const fail = () => reject(new Error('Codex metadata unavailable.'));
      child.once('error', fail);
      child.stdin.on('error', fail);
      child.once('close', fail);
      const timer = setTimeout(fail, timeout);
      child.once('close', () => clearTimeout(timer));
      lines.on('line', line => {
        try {
          const message = JSON.parse(line);
          if (message.id !== id || message.method) return;
          if (!message.result) return fail();
          if (id === 1) send({ method: 'initialized' });
          else {
            for (const item of message.result.data) {
              if (!isModel(item.model)) continue;
              const efforts = item.supportedReasoningEfforts.map(e => e.reasoningEffort)
                .filter(e => typeof e === 'string' && /^[a-z]+$/.test(e));
              models.push({ model: item.model, efforts, isDefault: item.isDefault === true });
            }
            if (!message.result.nextCursor) return models.length ? resolve() : fail();
          }
          send({ id: ++id, method: 'model/list', params: { cursor: message.result.nextCursor ?? null } });
        } catch { fail(); }
      });
      send({ id, method: 'initialize', params: { clientInfo: { name: 'hansam_settings', version: '1' } } });
    });
    return models;
  } finally {
    lines.close();
    child.kill();
    await closed;
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(realpathSync(process.argv[1])).href) {
  try {
    const path = defaultConfigPath();
    const action = process.argv[2];
    if (action === 'models') console.log(JSON.stringify({ models: await listModels() }));
    else if (action === 'load') console.log(JSON.stringify(await loadSettings(path)));
    else if (action === 'save') console.log(JSON.stringify(await saveSettings(path, JSON.parse(readFileSync(0, 'utf8')))));
    else throw new Error('Unknown action');
  } catch (error) {
    console.log(JSON.stringify({ error: error.message }));
    process.exitCode = 1;
  }
}
