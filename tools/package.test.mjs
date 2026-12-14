import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import {
  cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, statSync, writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, relative, resolve } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { readYaml } from './cycle/read-yaml.mjs';

const root = realpathSync.native(fileURLToPath(new URL('../', import.meta.url)));
const read = (path) => readFileSync(join(root, path), 'utf8').replace(/\r\n/g, '\n');
const json = (path) => JSON.parse(read(path));

function walk(directory, skip = new Set(['.git', 'node_modules', 'vendor', '.hansam-cycle', 'playwright-cli', 'chrome-devtools-cli']) /* ignored local copies of vendor Skills from earlier versions */) {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    if (skip.has(entry.name)) return [];
    const path = join(directory, entry.name);
    return entry.isDirectory() ? walk(path, skip) : [path];
  });
}

const skills = walk(join(root, '.agents', 'skills')).filter((path) => path.endsWith('SKILL.md'));

test('plugin and marketplace manifests describe one distributable plugin', () => {
  const plugin = json('.claude-plugin/plugin.json');
  assert.equal(plugin.name, 'hansam');
  assert.match(plugin.version, /^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/);
  assert.equal(Object.hasOwn(plugin, 'agents'), false, 'Reviewer registration files were removed');
  for (const path of plugin.skills) assert.ok(statSync(join(root, path)).isDirectory(), path);

  const marketplace = json('.claude-plugin/marketplace.json');
  assert.equal(marketplace.name, 'hansam');
  assert.deepEqual(marketplace.plugins.map(({ name, source }) => [name, source]), [['hansam', './']]);
  for (const removed of ['.codex/agents', '.claude-plugin/agents', 'projects.example.yaml',
    'tools/cycle/package.json', 'tools/verification']) {
    assert.equal(existsSync(join(root, removed)), false, `${removed} must stay removed`);
  }
});

test('every Skill is explicit-only on both hosts and the entry Skill exists', () => {
  assert.equal(skills.length, 11);
  for (const path of skills) {
    const text = readFileSync(path, 'utf8').replace(/\r\n/g, '\n');
    const front = text.match(/^---\n([\s\S]*?)\n---\n/)?.[1];
    assert.ok(front, path);
    const name = front.match(/^name: (.+)$/m)?.[1];
    assert.equal(name, path.split(/[\\/]/).at(-2), path);
    assert.match(front, /^description: .+$/m);
    assert.match(front, /^disable-model-invocation: true$/m, `${name} must not be invoked implicitly by Claude Code`);
    const policy = readFileSync(join(dirname(path), 'agents', 'openai.yaml'), 'utf8');
    assert.match(policy, /allow_implicit_invocation: false/, `${name} must not be invoked implicitly by Codex`);
  }
  assert.ok(skills.some((path) => path.endsWith(join('hansam', 'SKILL.md'))));
  assert.ok(skills.some((path) => path.endsWith(join('lightweight-cycle', 'SKILL.md'))));
});

test('artifact production standards are reachable from every entry path and ship self-contained', () => {
  const areas = ['image', 'animation', 'video', 'audio', '3d'];
  const production = read('docs/artifacts/production.md');
  for (const area of areas) {
    assert.ok(existsSync(join(root, 'docs', 'artifacts', `${area}.md`)), `${area}.md must ship`);
    assert.ok(production.includes(`](${area}.md)`), `production.md must route to ${area}.md`);
  }
  const entries = [
    '.agents/skills/hansam/SKILL.md',
    '.agents/skills/lightweight-cycle/SKILL.md',
    '.agents/skills/engineering/design/SKILL.md',
    '.agents/skills/engineering/implementation/SKILL.md',
    '.agents/skills/engineering/code-review/SKILL.md',
    '.agents/skills/engineering/verification/SKILL.md',
    'docs/conventions/react.md',
    'docs/conventions/unity.md',
  ];
  for (const path of entries) assert.match(read(path), /docs\/artifacts\/production\.md|\.\.\/artifacts\/production\.md/, `${path} must point to the artifact production standards`);
  for (const path of entries.slice(0, 6)) assert.match(read(path), /코드 밖 산출물/, `${path} must name the non-code artifact trigger`);
  for (const path of entries.slice(0, 2)) assert.match(read(path), /코드 변경만 하는 작업에는 읽지 않는다/, `${path} must keep plain code work from loading artifact docs`);
  assert.match(production, /코드 변경만 하는 작업에는 읽지 않는다/);
  assert.match(production, /프로젝트의 정상적인 의존성 관리 방식/, 'project dependencies stay distinct from shared tool installation');
  assert.match(production, /둘 다 필수라는 뜻은 아니다/, 'confirmation by approval or merge is not a double requirement');
  assert.match(production, /대표적인 활용 예시이며 필수 절차가 아니다/, 'area flows are examples, not mandatory procedures');
  assert.match(production, /개발 사이클\(`development-cycle`.*경량 개발 사이클\(`lightweight-cycle`/, 'cycle names are defined at first use');
  const lightweight = read('.agents/skills/lightweight-cycle/SKILL.md');
  assert.match(lightweight, /사용자와 함께 제작·개발한다/, 'lightweight cycle keeps the collaboration standard');
  assert.match(lightweight, /초안·확정 상태/, 'lightweight TASK.md keeps the artifact record items');
  for (const excluded of ['ElevenLabs', 'Suno', 'Hunyuan3D 2.0·2.1', 'DaVinci Resolve Studio', 'Meshy API']) {
    assert.ok(production.includes(excluded), `production.md must keep the agreed exclusion: ${excluded}`);
  }
  for (const file of ['production', ...areas]) {
    const text = read(`docs/artifacts/${file}.md`);
    assert.doesNotMatch(text, /notion\.(so|com)/, `${file}.md must not require private Notion access`);
    assert.doesNotMatch(text, /SKILL\.md/, `${file}.md must not link Hansam Skills (the lightweight cycle does not follow them)`);
    if (file !== 'production') assert.ok(text.includes('](production.md)'), `${file}.md must link back to production.md`);
  }
});

const slug = (heading) => heading.trim().toLowerCase().replace(/[^\p{L}\p{N}\s-]/gu, '').replace(/\s/g, '-');

test('relative Markdown links and anchors in the distributed documents resolve', () => {
  const documents = walk(root).filter((path) => path.endsWith('.md'));
  assert.ok(documents.length > 20);
  const problems = [];
  for (const document of documents) {
    const text = readFileSync(document, 'utf8').replace(/\r\n/g, '\n').replace(/```[\s\S]*?```/g, '');
    for (const [, target] of text.matchAll(/\[[^\]]*\]\(([^)\s]+)\)/g)) {
      if (/^[a-z][a-z0-9+.-]*:/i.test(target)) continue;
      const [file, anchor] = target.split('#');
      const path = file ? resolve(dirname(document), decodeURI(file)) : document;
      if (!existsSync(path)) {
        problems.push(`${relative(root, document)} -> ${target}`);
      } else if (anchor && statSync(path).isFile() && path.endsWith('.md')) {
        const headings = [...readFileSync(path, 'utf8').replace(/\r\n/g, '\n').matchAll(/^#{1,6} (.+)$/gm)].map((m) => slug(m[1]));
        if (!headings.includes(decodeURI(anchor))) problems.push(`${relative(root, document)} -> ${target}`);
      }
    }
  }
  assert.deepEqual(problems, []);
});

test('the clean installation needs no npm install and no Git metadata', async (t) => {
  const parent = realpathSync.native(tmpdir());
  const install = mkdtempSync(join(parent, 'hansam-clean-install-'));
  t.after(() => rmSync(install, { recursive: true, force: true }));
  for (const path of ['.agents', '.claude-plugin', 'docs', 'tools']) {
    cpSync(join(root, path), join(install, path), { recursive: true, filter: (source) => !/node_modules|\.git$/.test(source) });
  }
  assert.equal(existsSync(join(install, '.git')), false);

  const home = `${install}-home`;
  mkdirSync(join(home, '.hansam'), { recursive: true });
  t.after(() => rmSync(home, { recursive: true, force: true }));
  const env = { ...process.env, HOME: home, USERPROFILE: home };
  const run = (...args) => spawnSync(process.execPath, [join(install, 'tools', 'agents', 'read-agent-config.mjs'), ...args],
    { encoding: 'utf8', env, windowsHide: true });

  let result = run();
  assert.equal(result.status, 0, result.stderr);
  assert.deepEqual(JSON.parse(result.stdout), { provider: 'native' }, 'a missing ~/.hansam/config.yaml means native');
  writeFileSync(join(home, '.hansam', 'config.yaml'), 'agents:\n  reviewer:\n    provider: claude\n    model: sonnet\n    effort: high\n');
  result = run();
  assert.deepEqual(JSON.parse(result.stdout), { provider: 'claude', model: 'sonnet', effort: 'high' });
  writeFileSync(join(home, '.hansam', 'config.yaml'), 'agents:\n  reviewer: auto\n');
  result = run();
  assert.equal(result.status, 1);
  assert.match(result.stderr, /provider/);

  assert.equal(JSON.stringify(await readYaml(join(install, '.claude-plugin', 'marketplace.json'))).includes('hansam'), true);
  assert.equal(readFileSync(join(root, 'tools', 'vendor', 'yaml', 'LICENSE'), 'utf8').includes('ISC'), true);
  const vendored = json('tools/vendor/yaml/package.json');
  assert.equal(vendored.version, '2.8.3');
  assert.equal(vendored.resolved, `https://registry.npmjs.org/yaml/-/yaml-${vendored.version}.tgz`);
  assert.match(vendored.integrity, /^sha512-[A-Za-z0-9+/]{86}==$/);
});
