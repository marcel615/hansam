import { fileURLToPath } from 'node:url';
import { readYaml } from '../cycle/read-yaml.mjs';

const ROLES = ['investigator', 'reviewer'];
const PROVIDERS = ['native', 'codex', 'claude', 'auto'];
const CLAUDE_EFFORTS = ['low', 'medium', 'high', 'xhigh', 'max'];
const isMapping = (value) => value !== null && typeof value === 'object' && Object.getPrototypeOf(value) === Object.prototype;

async function readAgentConfig(role, registry) {
  if (!ROLES.includes(role)) throw new Error(`role은 ${ROLES.join(', ')} 중 하나여야 합니다.`);
  const config = await readYaml(registry).catch((error) => {
    if (error.code === 'ENOENT') return {};
    throw error;
  });
  const { agents } = config;
  if (agents === undefined) return { provider: 'native' };
  if (!isMapping(agents)) throw new Error('agents는 매핑이어야 합니다.');
  for (const key of Object.keys(agents)) {
    if (!ROLES.includes(key)) throw new Error(`지원하지 않는 에이전트 역할입니다. agents.${key}`);
  }
  if (!Object.hasOwn(agents, role)) return { provider: 'native' };

  const path = `agents.${role}`;
  const entry = typeof agents[role] === 'string' ? { provider: agents[role] } : agents[role];
  if (!isMapping(entry)) throw new Error(`${path} 값은 공급자 문자열 또는 매핑이어야 합니다.`);
  for (const key of Object.keys(entry)) {
    if (!['provider', 'model', 'effort'].includes(key)) throw new Error(`지원하지 않는 설정입니다. ${path}.${key}`);
  }
  if (!PROVIDERS.includes(entry.provider)) {
    throw new Error(`${path}.provider 값은 ${PROVIDERS.join(', ')} 중 하나여야 합니다.`);
  }
  const hasModel = Object.hasOwn(entry, 'model');
  const hasEffort = Object.hasOwn(entry, 'effort');
  if ((hasModel || hasEffort) && !['codex', 'claude'].includes(entry.provider)) {
    throw new Error(`${path}.model 및 ${path}.effort는 codex 또는 claude 공급자에서만 사용할 수 있습니다.`);
  }
  if (hasModel && !(typeof entry.model === 'string' && /^(?!-)[^\s\p{C}"'\\]+$/u.test(entry.model))) {
    throw new Error(`${path}.model 값은 공백 없는 모델 ID 또는 별칭이어야 합니다.`);
  }
  if (hasEffort) {
    if (typeof entry.effort !== 'string' || !/^[a-z]+$/.test(entry.effort)) {
      throw new Error(`${path}.effort 값은 CLI 추론 강도를 나타내는 소문자 문자열이어야 합니다.`);
    }
    if (entry.provider === 'claude' && !CLAUDE_EFFORTS.includes(entry.effort)) {
      throw new Error(`${path}.effort 값은 ${CLAUDE_EFFORTS.join(', ')} 중 하나여야 합니다.`);
    }
  }
  return entry;
}

try {
  const [role, registry = fileURLToPath(new URL('../../projects.local.yaml', import.meta.url))] =
    process.argv.slice(2);
  if (!role || process.argv.length > 4) throw new Error('Usage: node read-agent-config.mjs <role> [registry-file]');
  console.log(JSON.stringify(await readAgentConfig(role.toLowerCase(), registry)));
} catch (error) {
  console.error(`read-agent-config: ${error.message}`);
  process.exitCode = 1;
}
