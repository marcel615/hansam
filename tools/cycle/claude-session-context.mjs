import { readFileSync, realpathSync, statSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

// Claude Code UserPromptSubmit hook. Documented hook input carries the session's actual `permission_mode`, which
// neither the model nor Bash can otherwise read. In a Hansam session, print it as context (hook stdout becomes
// context) so the managing session can hand it to `roundLaunch` without asking. Writes nothing and never fails.
const modes = new Set(['default', 'plan', 'acceptEdits', 'auto', 'dontAsk', 'bypassPermissions']);
const efforts = new Set(['low', 'medium', 'high', 'xhigh', 'max']);
const hansamSession = /\/hansam:hansam|skills[\/]+hansam[\/]+SKILL\.md/i;
const maxTranscript = 64 * 1024 * 1024;

// Non-Hansam requests are left alone: act only on an explicit mention or a session that already started Hansam.
export function isHansamSession(input) {
  if (/hansam/i.test(String(input.prompt ?? ''))) return true;
  try {
    const path = input.transcript_path;
    return typeof path === 'string' && statSync(path).size <= maxTranscript
      && hansamSession.test(readFileSync(path, 'utf8'));
  } catch {
    return false;
  }
}

export function sessionContext(input) {
  if (!modes.has(input.permission_mode) || !isHansamSession(input)) return '';
  const known = [['permissionMode', input.permission_mode]];
  if (typeof input.model === 'string' && /^[\w.:\[\]-]+$/.test(input.model)) known.push(['model', input.model]);
  if (efforts.has(input.effort?.level)) known.push(['effort', input.effort.level]);
  return 'Hansam: 현재 Claude Code 세션이 확인한 실행 설정(공식 훅 입력)이다. 독립 회차 roundLaunch에는 이 값을 쓴다. '
    + known.map(([key, value]) => key + '=' + value).join(', ');
}

if (process.argv[1] && import.meta.url === pathToFileURL(realpathSync(process.argv[1])).href) {
  try {
    const text = sessionContext(JSON.parse(readFileSync(0, 'utf8')));
    if (text) console.log(text);
  } catch {
    // A hook failure must never interrupt the user's prompt.
  }
}
