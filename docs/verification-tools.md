# 공통 검증 도구

사용자 흐름과 조작은 Playwright CLI, DOM·네트워크·콘솔·성능 조사는 Chrome DevTools CLI를 사용한다. 적합한 도구 하나로 필요한 근거를 얻는다. HTTP 검증은 curl 종료 코드·HTTP 상태·jq로 읽은 본문의 의미를 각각 판단한다.

## 설치

도구와 공식 Skill은 컴퓨터별 사용자 환경에 설치해 모든 프로젝트와 Hansam 설치본이 재사용한다. 대상 프로젝트, Hansam 설치본, 플러그인 캐시에는 설치하지 않는다. 먼저 `node --version`(22.12 이상), `curl --version`, `jq --version`, 두 CLI의 `--version`과 사용자 범위 Skill 위치(Claude Code `~/.claude/skills`, Codex `~/.agents/skills`)를 확인하고 호환되는 기존 도구는 재사용한다. 없는 항목은 사용자 동의를 받은 뒤 아래 공식 방식으로 설치한다. Chrome Stable이 필요하다.

| 도구 | 공식 설치 | 공식 Skill (사용자 범위) |
| --- | --- | --- |
| Playwright CLI | `npm install -g --ignore-scripts @playwright/cli@0.1.25` | `playwright-cli install --skills=claude --global`, `playwright-cli install --skills=agents --global` |
| Chrome DevTools CLI | `npm install -g --ignore-scripts chrome-devtools-mcp@1.14.0` | `$(npm root -g)/chrome-devtools-mcp/skills/chrome-devtools-cli` 폴더를 `~/.claude/skills/`와 `~/.agents/skills/`에 복사 |
| jq | Windows `winget install jqlang.jq`, 다른 OS는 [jq 배포본](https://jqlang.org/download/) | 해당 없음 |

위 버전은 Hansam이 검증한 버전이다. 전역 설치는 전이 의존성을 잠금 없이 해석하므로 같은 결과를 보장하지 않으며, 설치 스크립트는 실행하지 않는다. 새 버전은 의도해서 올리고 Skill도 같은 버전의 것으로 다시 설치한다. Skill은 CLI 버전의 도구를 설명하므로 CLI만 갱신하지 않는다. 호스트의 Skill 폴더에 같은 이름이 이미 있으면 덮어쓰기 전에 내용을 확인한다. `curl`은 대부분의 OS에 포함되어 있으며 없으면 [curl 배포본](https://curl.se/download.html)을 사용한다. 설치 직후 새 세션에서 두 Skill이 보이는지 확인한다. 공식 `--skills` 설치는 `--global` 없이 실행하면 현재 작업 디렉터리에 쓰므로 항상 `--global`을 붙인다.

## 실행 경로

대상 프로젝트에서 시작한다. 대상 앱과 임시 경로는 작업별로 지정한다. CLI는 PATH 또는 `npm root -g`의 실행 파일을 사용한다.

## 브라우저

첫 명령 전에 검증 URL, 전용 임시 경로와 새 격리 프로필을 정한다. 개인 프로필·저장 세션·로그인 상태를 사용하지 않는다. 성공·실패 모두 같은 세션을 정리한다. 다른 브라우저 도구에도 같은 조건을 적용한다.

- Chrome DevTools는 임의의 고유 16진수 ID와 `start --sessionId <ID> --headless --isolated --no-usage-statistics --no-performance-crux --no-file-navigations --redact-network-headers --workspace=<임시경로>`로 시작한다. 모든 명령에 같은 ID를 연결하고 `stop` 뒤 `status`를 확인한다.
- Playwright는 전용 경로에서 `browser.isolated: true`를 지정한 설정을 사용해 `-s=<ID> open --browser=chrome --config=<설정>`으로 시작한다. 같은 ID로 `close`, `delete-data`를 실행한다.
- 필요한 화면·콘솔·네트워크 증거만 임시 경로에 저장하고 값과 헤더의 민감정보를 제거한다. [실행과 증거](../.agents/skills/engineering/verification/references/runtime-evidence.md)

HTTP는 필요한 경우 `curl -q --silent --show-error --fail-with-body --max-time 10 --output response.json --write-out '%{http_code}' URL`로 상태와 본문을 함께 확인하고 `jq -er '<필요한 필드>' response.json`을 사용한다.
