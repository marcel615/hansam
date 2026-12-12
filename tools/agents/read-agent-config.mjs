import { realpathSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { readYaml } from '../cycle/read-yaml.mjs';

const providers = ['native', 'codex', 'claude'];
export const claudeEfforts = ['low', 'medium', 'high', 'xhigh', 'max'];
export const isMapping = (value) => value !== null && typeof value === 'object'
  && Object.getPrototypeOf(value) === Object.prototype;

export function reviewerConfig(raw) {
  const entry = typeof raw === 'string' ? { provider: raw } : raw;
  if (!isMapping(entry)) throw new Error('agents.reviewer는 공급자 문자열 또는 매핑이어야 합니다.');
  for (const key of Object.keys(entry)) {
    if (!['provider', 'model', 'effort'].includes(key)) throw new Error('agents.reviewer에 지원하지 않는 설정이 있습니다.');
  }
  if (!providers.includes(entry.provider)) throw new Error('agents.reviewer.provider는 native, codex, claude 중 하나여야 합니다.');
  const hasModel = Object.hasOwn(entry, 'model');
  const hasEffort = Object.hasOwn(entry, 'effort');
  if ((hasModel || hasEffort) && entry.provider === 'native') throw new Error('model과 effort는 교차 CLI에만 지정합니다.');
  if (hasModel && !isModel(entry.model)) throw new Error('model은 공백 없는 모델 ID 또는 별칭이어야 합니다.');
  if (hasEffort && (typeof entry.effort !== 'string' || !/^[a-z]+$/.test(entry.effort)
      || (entry.provider === 'claude' && !claudeEfforts.includes(entry.effort)))) {
    throw new Error('effort는 공급자가 지원하는 추론 강도여야 합니다.');
  }
  return entry;
}

export function isModel(value) {
  return typeof value === 'string' && /^(?!-)[^\s\p{C}"'\\]+$/u.test(value);
}

export const defaultConfigPath = () => join(homedir(), '.hansam', 'config.yaml');

export async function readReviewerConfig(path = defaultConfigPath()) {
  const config = await readYaml(path).catch((error) => {
    if (error.code === 'ENOENT') return {};
    throw error;
  });
  const { agents } = config;
  if (agents === undefined) return { provider: 'native' };
  if (!isMapping(agents)) throw new Error('agents는 매핑이어야 합니다.');
  if (Object.keys(agents).some((key) => key !== 'reviewer')) {
    throw new Error('agents에는 reviewer만 지원합니다. 폐기된 investigator 항목은 설정 파일에서 제거하세요.');
  }
  return Object.hasOwn(agents, 'reviewer') ? reviewerConfig(agents.reviewer) : { provider: 'native' };
}

if (process.argv[1] && import.meta.url === pathToFileURL(realpathSync(process.argv[1])).href) {
  try {
    if (process.argv.length > 3) throw new Error('Usage: node read-agent-config.mjs [config-file]');
    console.log(JSON.stringify(await readReviewerConfig(process.argv[2])));
  } catch (error) {
    console.error('read-agent-config: ' + error.message);
    process.exitCode = 1;
  }
}
