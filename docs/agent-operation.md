# 에이전트 운영

작업을 시작한 Codex 또는 Claude Code 세션이 Main으로서 요구사항 분석부터 구현·검증까지 책임진다. 독립적인 관점이나 병렬 조사가 결과를 바꿀 수 있고 사용자 지시와 실행 환경이 허용할 때 위임한다.

| 역할 | 호출 기준 |
| --- | --- |
| `investigator` | 여러 코드 경로나 기술 가설을 독립적으로 조사해 관찰 근거가 필요한 경우 |
| `reviewer` | 구현에 참여하지 않은 관점에서 설계·변경·검증 증거를 검토할 가치가 있는 경우 |

각 역할의 지침과 반환 기준은 [`agent-roles/`](agent-roles/investigator.md)의 공통 문서가 정의한다. `.codex/agents/`와 `.claude-plugin/agents/`에는 실행 환경별 설정만 두고 공통 문서를 읽고 따르도록 한다.

[Task 운영 절차](workflows/development.md#검증리뷰pr)의 필수 독립 리뷰는 구현에 참여하지 않은 Reviewer가 담당한다.

실행 환경의 기본 탐색 에이전트(Codex `explorer`, Claude Code `Explore`)는 범위가 좁은 코드 탐색에 활용할 수 있다. `investigator`는 코드·로그·공식 자료를 대조해 가설의 근거를 확인하고, `reviewer`는 검토 기준에 비춰 변경의 위험을 판단한다. Main이 구현과 승인된 외부 상태 변경을 담당한다.

## 에이전트 선택

위임이 필요하면 프로젝트 등록이나 별칭 조회 여부와 관계없이 Hansam 루트에서 아래 명령으로 `$role`의 설정을 읽고 검증한다. Node.js 스크립트가 [공통 YAML 파서](project-connection.md#yaml-설정-읽기)로 `projects.local.yaml`에서 `agents`를 읽고, 파일이나 해당 설정이 없으면 `native`를 반환한다. Main이 네이티브 서브 에이전트 도구로 역할 에이전트(Claude Code `hansam:reviewer`, Codex `reviewer`)를 직접 호출하는 것은 아래 선택 결과가 네이티브 호출이거나 대체 규칙에 해당할 때만이다. `node` 명령은 셸과 PowerShell 버전(Windows PowerShell 5.1 포함)에 관계없이 같은 JSON을 반환하며, 아래 예시는 PowerShell 구문이다.

```powershell
$role = 'reviewer'  # 또는 'investigator'
$agentConfig = node tools/agents/read-agent-config.mjs $role | ConvertFrom-Json
if ($LASTEXITCODE -ne 0) { throw '에이전트 설정 읽기 실패' }
```

`agents.investigator`와 `agents.reviewer`는 기존 공급자 문자열 또는 매핑을 지원한다. 매핑의 `provider`는 필수이며 `model`과 `effort`는 선택이다. `model`에는 공백 없는 CLI 모델 ID 또는 별칭을 적는다. 두 선택 값은 `codex` 또는 `claude` 매핑에서만 지정할 수 있고, 같은 공급자의 교차 CLI 실행에 적용한다. [등록 예시](../projects.example.yaml)

사용자가 지정한 공급자를 우선하고, 지정이 없으면 `$agentConfig.provider`를 사용한다. 설정 읽기 실패는 다른 AI의 CLI 호출 실패와 구분한다. 파서 의존성 누락(`npm ci --prefix tools/cycle --ignore-scripts` 안내)처럼 해결 가능한 환경 문제는 해당 명령을 실행한 뒤 한 번 다시 읽는다. 설정 내용의 검증 오류나 해결할 수 없는 오류는 사용자에게 알리고 설정 기반 선택을 보류한다. 사용자가 공급자를 명시했다면 `$agentConfig = @{}`로 진행한다. 네이티브 호출은 기존 역할 정의와 부모 세션 설정을 사용한다.

| 값 | 실행 |
| --- | --- |
| `native` | Main의 네이티브 서브 에이전트 호출 |
| `codex` | Main이 Codex면 네이티브 호출, Claude Code면 Codex CLI 독립 세션 실행 |
| `claude` | Main이 Claude Code면 네이티브 호출, Codex면 Claude Code CLI 독립 세션 실행 |
| `auto` | 작업 특성, 독립 관점의 필요성, 실행 가능 여부와 비용을 고려해 Main이 선택. 특별한 이유가 없으면 `native` 사용 |

- 설정이나 `auto`로 선택한 다른 AI를 호출할 수 없거나 결과를 받지 못하면 Main이 같은 역할의 네이티브 에이전트로 대체하고 실패 원인과 대체 결과를 보고한다. 이미 네이티브 호출을 시도했다면 동일 경로로 대체하지 않는다.
- 사용자가 특정 AI를 지정한 호출에 실패하면 원인을 알리고 해당 위임에 대한 사용자 결정을 기다린다. 미결 위임과 독립적인 작업은 계속한다.
- 필수 독립 리뷰 결과를 확보하지 못하면 [기존 리뷰 게이트](workflows/development.md#검증리뷰pr)에 따라 머지를 보류한다.

## 위임과 결과

- 조사 질문 또는 검토 목적, Hansam 및 대상 저장소 경로, 적용 지침, 허용 범위·작업, 필요한 경우 기준·검토 SHA와 관련 증거를 전달한다. 독립 판단에 필요한 자료만 주고 Main의 잠정 결론은 필요한 경우에 공유한다.
- `investigator`와 `reviewer`는 부모가 사용할 수 있는 [Engineering·Technical Skill](../.agents/skills/README.md)에서 필요한 항목을 선택한다. 탐색 목록에 경로가 드러나지 않으면 Main이 해당 `SKILL.md` 경로를 전달한다.
- 서브 에이전트는 파일과 외부 상태를 읽기 전용으로 다루고 추가 위임을 하지 않는다. 이를 환경이 어디까지 강제하는지는 아래 실행 환경별 권한을 따른다.
- Main은 반환된 파일·줄·자료와 증거를 직접 대조하고, 상충하거나 미검증인 결과를 확인한 뒤 최종 판단과 검증에 반영한다.
- Reviewer 결과를 근거로 남길 때 선택한 공급자, 실제 실행 경로(네이티브·교차 CLI)와 대체 여부, 실행 메타데이터로 확인한 모델을 함께 적는다. 확인할 수 없는 모델은 설정값으로 채우지 않고 미확인으로 적는다.

## 실행 환경별 설정과 권한

권한 모델은 환경마다 다르다. 같은 이름의 설정이라도 다른 환경에 적용된다고 가정하지 않는다.

### Codex 네이티브

- 정의는 `.codex/agents/*.toml`이다. `[features]`가 앱·플러그인과 권한 요청 기능을 끈다.
- 위임 시 부모 턴의 활성 샌드박스와 승인 정책을 상속한다. `/permissions` 또는 앱의 권한 모드로 바꾼 런타임 권한도 적용된다. 역할 TOML의 `sandbox_mode`는 별도 쓰기 제한을 강제할 수 없다.
- 개발 사이클과 교차 호출 실패 후 네이티브 대체에도 Main의 기존 권한 모드를 적용한다. 설정된 MCP 연결도 상속되며 접근 범위는 연결 계정과 서버 정책에 따른다. Main은 읽기 전용 작업 범위와 권한 확대·추가 위임 금지를 전달한다.

[Codex 서브 에이전트 공식 문서](https://learn.chatgpt.com/docs/agent-configuration/subagents)

### Claude Code 네이티브

- 정의는 `.claude-plugin/agents/*.md`이고 플러그인(`.claude-plugin/plugin.json`)이 `hansam:investigator`와 `hansam:reviewer`로 등록한다. Agent 도구의 `subagent_type`이나 `@agent-hansam:reviewer` 멘션을 사용한다.
- 역할의 도구 허용 목록에는 읽기 전용 Git 조회와 로그 조사에 쓰는 Bash가 포함되며 파일 편집, MCP, 추가 위임 도구는 제외한다. Bash의 읽기 전용 사용은 역할 지침과 세션의 권한·승인 설정에 따른다. 플러그인 에이전트에서 무시되는 `permissionMode`, `hooks`, `mcpServers`에 권한을 의존하지 않는다.
- 서브 에이전트도 `AGENTS.md`를 읽고 Skill 도구로 Engineering·Technical Skill을 직접 호출한다.

### 다른 AI의 CLI

Hansam 루트에서 읽기 전용 권한을 적용한 새 세션으로 실행한다. `$role`은 위 선택 예시의 역할 값이고, `$prompt`에는 위임 내용과 `AGENTS.md`, `docs/agent-roles/$role.md`를 먼저 읽고 적용하라는 지시를 넣는다. 대상 저장소는 절대 경로로 전달한다. 세션에 글쓰기·외부 상태 변경·추가 위임을 금지하고, 실행이나 Git 조회가 도구 제한에 걸리면 Main이 필요한 읽기 증거를 제공한다.

CLI 실행 파일은 현재 셸의 PATH에서 먼저 찾는다. 셸마다 PATH가 달라 못 찾을 수 있으므로 미설치로 판단하기 전에 한 번만 환경을 확인한다. 같은 PC의 다른 셸(Git Bash와 PowerShell), 패키지 관리자의 전역 실행 경로, Windows 앱 패키지에 포함된 CLI(`(Get-AppxPackage OpenAI.Codex).InstallLocation` 아래 `app\resources\codex.exe`)를 순서대로 확인하고 찾은 경로를 현재 PowerShell 세션에서 `Set-Alias codex <경로>`처럼 지정한다. 설치 위치는 하드코딩하지 않고 조회하며, 한 번 확인한 경로·버전·권한 옵션은 같은 세션에서 재사용한다. 설치되지 않았음이 확인되거나 실행·인증에 실패했을 때만 호출 실패로 처리한다.

실제 작업을 넘기기 전에 CLI 버전·인증, 사용할 권한 옵션, 적용되는 설정과 MCP 제한을 확인한다. 경우에 맞는 CLI 도움말·설정 조회·샌드박스 검사로 확인한다. 제한을 확인할 수 없으면 작업을 전달하지 않고 [호출 실패 규칙](#에이전트-선택)을 적용한다.

`$agentConfig`에 지정된 값만 아래 실행 인자에 추가한다. 생략된 값은 기존 격리 옵션을 적용한 CLI가 결정한다. Windows PowerShell 5.1은 네이티브 명령 인자의 큰따옴표를 제거하므로 `-c` 값의 문자열은 TOML 리터럴(작은따옴표)로 전달한다. 한국어 프롬프트를 파이프로 전달하기 전에 `$OutputEncoding = [Console]::OutputEncoding = [System.Text.UTF8Encoding]::new($false)`를 설정한다. Claude Code의 `--setting-sources=`처럼 빈 값은 `=` 뒤에 붙여 전달한다(5.1은 빈 문자열 인자를 버린다).

**Codex → Claude Code**

실행 전에 신뢰된 Hansam 플러그인의 역할 등록과 도구 목록을 확인하고 CLI가 아래 옵션을 지원하는지 확인한다. `--tools`로 기본 도구를 한정하고, `dontAsk`로 권한 요청을 막으며, `--disallowedTools 'mcp__*'`로 MCP 도구를 제외한다. `--setting-sources=`는 사용자·프로젝트·로컬 설정을 제외하며 관리 설정은 별도로 확인한다. `--strict-mcp-config`는 일반 MCP 등록을 건너뛴다. 관리 정책의 `managed-mcp.json`은 이 옵션과 충돌하며, `managedMcpServers` 등 별도 주입 경로도 확인한다. 적용 설정을 확인하는 데 `claude mcp list`를 참고할 수 있다. 이 명령은 일반 환경의 등록을 보여 주고 연결 상태를 조회할 수 있으므로, 교차 세션의 도구 제한을 증명하는 용도로 사용하지 않는다. [Claude Code 권한 설정](https://code.claude.com/docs/en/permissions#tool-name-wildcards) · [관리형 MCP](https://code.claude.com/docs/en/managed-mcp)

Claude Code에는 `--model`과 `--effort`로 전달한다. `effort`에는 `low`, `medium`, `high`, `xhigh`, `max`를 지정할 수 있으며 모델별 지원 범위는 CLI가 적용한다. [Claude Code CLI 옵션](https://code.claude.com/docs/en/cli-reference)

```powershell
$modelArgs = @()
if ($agentConfig.provider -ceq 'claude') {
    if ($agentConfig.model) { $modelArgs += "--model=$($agentConfig.model)" }
    if ($agentConfig.effort) { $modelArgs += "--effort=$($agentConfig.effort)" }
}
$tools = if ($role -eq 'investigator') { 'Read,Grep,Glob,Skill,WebFetch,WebSearch' } else { 'Read,Grep,Glob,Skill' }
$prompt | claude -p --plugin-dir . --agent "hansam:$role" @modelArgs `
    --tools $tools --disallowedTools 'mcp__*' --setting-sources= --strict-mcp-config --permission-mode dontAsk `
    --no-session-persistence --verbose --output-format stream-json
```

대상 저장소가 별도 경로라면 `--add-dir`에 그 절대 경로를 추가한다. 실행 시 `system.init`에서 역할 등록, 허용 도구, MCP 연결이 비어 있는지 재확인한다. 예상과 다르면 중단하고 호출 실패로 처리한다. 종료 코드와 `result` 이벤트의 `is_error`, `result`를 확인한다.

**Claude Code → Codex**

실행 전에 읽기 전용 샌드박스, 권한 요청 차단, 도구 비활성화 옵션을 확인한다. 새 Windows 환경에서 샌드박스 확인이 필요하면 `codex sandbox --include-managed-config --permission-profile :read-only -- cmd.exe /d /c type AGENTS.md`처럼 모델을 호출하지 않는 읽기 검사를 사용한다. 같은 명령에 `-c "windows.sandbox='mxc'"`를 `sandbox` 뒤에 추가해 MXC 검사도 하고, 통과하면 검사와 실제 실행 모두 `-c "windows.sandbox='mxc'"`를 적용한다. 기본 샌드박스에서는 샌드박스 검사가 통과해도 `exec`의 읽기 명령이 `blocked by policy`로 거부되는 환경이 있다.

`mcp list`에 실제 실행과 같은 기능 제한과 서버별 비활성화 옵션을 전달한다. 이 조회에는 사용자 설정이 포함되지만 `exec --ignore-user-config`에서는 제외된다. 사용자 설정에만 있는 서버에 `enabled=false`만 지정하면 실제 실행에서 전송 방식이 빠져 `invalid transport`가 발생한다. 활성 서버의 ID와 전송 방식을 확인한 뒤 아래에서 해당하는 비활성화 옵션을 추가하고 다시 조회한다. 예시의 `command`와 `url`은 비활성 항목의 전송 방식 검증에 쓰는 값이다. 프로젝트·관리 설정과 실행 환경이 별도로 주입하는 연결이나 외부 변경 도구도 확인한다.

```powershell
$codexOptions = @(
    '-c', "approval_policy='never'", '-c', "web_search='disabled'",
    '--disable', 'apps', '--disable', 'plugins', '--disable', 'hooks',
    '--disable', 'request_permissions_tool', '--disable', 'multi_agent', '--disable', 'multi_agent_v2'
)
# <id>를 실제 서버 ID로 바꾸고 해당 전송 방식의 줄을 사용한다.
# $codexOptions += '-c', "mcp_servers.<id>={enabled=false,command='cmd.exe',args=['/d','/c','exit','1']}"  # stdio
# $codexOptions += '-c', "mcp_servers.<id>={enabled=false,url='http://127.0.0.1:1'}"  # streamable HTTP
# $codexOptions += '-c', "windows.sandbox='mxc'"
$mcpJson = codex @codexOptions mcp list --json
if ($LASTEXITCODE -ne 0 -or -not $mcpJson) { throw 'Codex MCP 조회 실패' }
$mcpServers = $mcpJson -join "`n" | ConvertFrom-Json -ErrorAction Stop
if ($mcpServers | Where-Object enabled) { throw 'Codex에 활성 MCP 서버가 있음' }
```

권한과 연결 제한을 모두 확인한 뒤 같은 옵션으로 실행한다. `model`과 `effort`는 각각 `--model`과 `-c model_reasoning_effort`로 전달한다. 지원하는 추론 강도는 Codex가 검증한다. [Codex 일회성 설정](https://learn.chatgpt.com/docs/developer-settings#change-settings-for-one-run)

```powershell
$modelArgs = @()
if ($agentConfig.provider -ceq 'codex') {
    if ($agentConfig.model) { $modelArgs += "--model=$($agentConfig.model)" }
    if ($agentConfig.effort) { $modelArgs += '-c', ("model_reasoning_effort='{0}'" -f $agentConfig.effort) }
}
$prompt | codex exec @codexOptions @modelArgs --ignore-user-config --ignore-rules --ephemeral --strict-config `
    --sandbox read-only --json -
```

대상 저장소는 절대 경로로 읽는다. 종료 코드와 `turn.completed`, 최종 `agent_message`를 함께 확인한다. 정상 종료했더라도 역할에 필요한 근거를 읽지 못한 응답은 실패로 처리한다. [Codex CLI 옵션](https://learn.chatgpt.com/docs/cli/reference)

실행 불가, 권한 경계 확보 실패, 비정상 종료 또는 유효한 역할 결과 미수신을 호출 실패로 처리한다.
