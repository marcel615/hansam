# 개발 사이클의 세션 실행

[개발 사이클](../workflows/development-cycle.md#여러-회차의-독립-세션-실행)이 프로젝트 상태와 완료를 판정한다. 환경별 실행은 `dispatch`가 반환한 `hansamRoot`에서 대화 기록이 없는 새 세션을 열고 `prompt`를 전달한다. 프로젝트 신뢰 설정이 허용하면 이 시작 위치에서 Hansam의 `AGENTS.md`, `.agents/skills`와 에이전트 정의(`.codex/agents`, `.claude-plugin`)를 불러온다. 대상 프로젝트는 프롬프트의 `project`로 전달한다. 대상의 Git·상태·검증 명령은 해당 프로젝트에서 실행하고 두 경로에 필요한 환경 접근 권한을 확인한다.

## Codex Desktop

1. `list_projects`에서 `hansamRoot`와 같은 실제 경로의 **Hansam 프로젝트**를 선택한다. 사용자 요청과 도구 정책이 허용하면 해당 프로젝트의 로컬 채팅에 `create_thread`로 `prompt`를 전달한다. 대상 프로젝트는 경로만으로 지정할 수 있다. 실행 환경에서 Hansam의 Desktop 프로젝트를 사용할 수 없으면 같은 호스트의 정식 CLI 세션에서 동일한 접근·승인 조건으로 실행할 수 있다.
2. 반환된 `threadId`와 `hostId`를 보관한다. 생성이 대기 중이면 실제 채팅 ID를 확인하고, 대기 중인 `clientThreadId`를 완료 확인에 사용하지 않는다. ID를 받지 못하면 프로젝트의 새 채팅 목록과 상태 CLI의 `roundDispatch.claimedBy` 및 잠금 소유자를 대조한다. 실행 여부가 불명확하면 자동 재생성을 보류한다.
3. 회차 세션은 원본을 직접 조회할 수 있으면 인계의 요청 출처 또는 `managerSessionId`를 사용해 원래 사용자 요청을 대조한다. `wait_threads`와 필요 시 `read_thread`로 해당 실행의 최신 턴이 끝났는지 확인한다. 승인이나 입력을 기다리는 채팅은 사용자에게 표시한다. 대기 시간 초과는 종료 판정 근거가 될 수 없다.

## Codex CLI

관리 세션의 셸에서 잠금 해제를 확인한 뒤 `dispatch` 응답의 `prompt` 문자열을 **UTF-8 표준 입력**으로 전달한다. 이미 승인된 프로젝트와 CLI 설정을 사용한다. 자격 증명이나 잠금 토큰을 프롬프트에 추가하지 않는다.

Windows에서는 PowerShell 7에서 다음 실행 스크립트에 `ConvertFrom-Json`으로 읽은 `dispatch` 응답을 전달한다. 승인된 Windows 환경에서 MXC가 필요한 경우 `-Mxc`, 자동 승인 검토 모드가 적용되는 경우 `-AutoReview`를 지정한다. `-AutoReview`는 쓰기 범위와 승인 검토를 함께 설정하는 Codex CLI의 `--approve-for-me`만 전달한다. `-AdditionalProjectRoot`에는 추가 접근이 이미 승인된 대상 절대 경로만 지정한다.

```powershell
$roundLauncher = Join-Path $dispatch.hansamRoot 'tools/cycle/start-codex-round.ps1'
& $roundLauncher -Dispatch $dispatch
```

```sh
printf '%s\n' "$round_prompt" | codex exec --json -C "$hansam_root" -
```

- 실행 중 JSONL의 `thread.started.thread_id`를 보관하고 `turn.completed` 또는 `turn.failed`와 프로세스 종료를 확인한다. Windows 스크립트는 원래 Codex 이벤트와 종료 코드를 전달하며, 시작 시 `hansam.round.started` 이벤트에 회차 번호·실행 방식·인계 ID·실제 세션 ID를 함께 출력한다. 턴 이벤트만으로 회차 완료나 종료를 확정하지 않는다. 명령을 백그라운드로 다시 실행하거나 자동 재시도하기 전에 기존 프로세스 및 상태를 확인한다.
- 관리 세션은 실제 사용자 메시지의 요청 문구와 확인한 출처, 이후의 결정과 범위를 인계에 기록한다. CLI에 원본 채팅 조회 수단이 없으면 관리 세션이 확인해 전달한 기록을 위임 근거에 남긴다. 환경 승인이나 사용자 결정이 별도로 필요한 작업에는 현재 실행 환경의 절차를 적용한다.
- Codex의 셸에서 `CODEX_THREAD_ID`가 제공되면 잠금의 세션 ID로 사용한다. 빠져 있으면 조회 가능한 실제 Desktop 채팅 ID 또는 CLI의 `thread.started.thread_id`를 확인한다. 확인되지 않은 임의 ID로 착수하지 않는다.
- `codex exec`는 환경 설정에 따라 쓰기나 사람 승인이 필요한 동작을 거절할 수 있다. 기존 승인 설정을 유지하고 필요한 승인·연결을 사용할 수 없으면 상태를 저장하고 대기한다. 사람이 직접 검토해야 할 때는 실제 ID로 `codex resume <thread-id>`를 열어 해당 회차만 재개할 수 있다. 이 경우 기존 위임을 확인하고 이미 자신에게 인계된 실행은 같은 ID로 `cycle-state.mjs resume`을 사용한다. 현재 잠금이 남았으면 소유 및 기존 턴 종료를 먼저 확인하고 기존 복구 절차를 따른다.
- 별도 저장소 또는 연결 worktree 쓰기가 필요한 경우 기존 권한 프로필에 대상 worktree와 사이클 상태를 쓰는 기본 worktree가 포함되는지 확인한다. CLI에서 승인된 경로를 추가로 전달해야 하면 해당 경로에 한해 `--add-dir`를 사용한다.

### Windows 런타임·권한 오류

호스트 시작에서 Codex 상태 DB 접근이 실패하면 호스트 시작 권한을 확인한다. 세션이 시작된 뒤 `app runtime provisioning service is unavailable; refusing helper fallback`이 나오면 회차 셸의 Windows 샌드박스 문제다. 회차 종료와 상태·잠금을 확인하고 [중단과 재개](../workflows/development-cycle.md#중단과-재개)를 적용한다.

동일한 호스트·권한 설정에서 이미 검증된 실행 방식을 같은 실행의 다음 회차에도 사용한다. 프로비저닝 오류가 발생했고 MXC 지원 여부가 불명확할 때만 아래의 직접 셸 검사로 확인한다. 성공하면 정상 재개 절차에 따라 `-Mxc`로 실행한다. 모델을 호출하는 임시 세션은 환경 검사에 필요하지 않다. [Codex Windows 샌드박스](https://learn.chatgpt.com/docs/windows/windows-sandbox#configure-the-windows-sandbox)

```powershell
codex -c windows.sandbox=mxc sandbox --include-managed-config --permission-profile :workspace -- cmd.exe /d /c echo MXC_OK
```

상태 CLI가 잠금 파일 대상의 `link` 호출에서 `EPERM` 또는 `EACCES`를 반환하면 해당 실행 환경에서 하드링크 권한을 확인한다. `status`로 상태·잠금을 재조회한 뒤 환경 정책이 허용하는 경우 해당 프로젝트의 상태 명령에 한해 정상 승인 절차를 사용한다. 같은 실행의 같은 프로젝트·경로·권한 설정에서 제한이 확인됐다면 다음 `start`·`resume`·`claim`에서 기본 권한 실패를 재현할 필요 없이, 환경이 허용하는 상태 명령의 승인 경로를 사용한다. 새 회차에도 이 확인 결과를 인계한다. 각 명령의 승인과 세션의 잠금 소유 확인은 그대로 적용한다. 승인을 사용할 수 없으면 회차를 대기 상태로 보고한다.

## 회차 보고

관리 채팅에서 회차 시작 시 회차 번호, 실제 세션 ID, 실행 방식(Codex Desktop, Codex CLI, Claude Code 등)을 짧게 알린다. 결과를 모을 때 이 정보와 완료 또는 대기 상태를 회차별로 함께 적는다. 현재 인계의 소유는 상태 CLI의 `roundDispatch.claimedBy`로 대조한다.

## Claude Code

관리 세션의 셸에서 잠금 해제를 확인한 뒤 `dispatch` 응답의 `prompt` 문자열을 **UTF-8 표준 입력**으로 새 `claude -p` 프로세스에 전달한다. 실행 위치는 `hansamRoot`이다. 이미 승인된 프로젝트·권한 설정을 사용하고 자격 증명이나 잠금 토큰을 프롬프트에 추가하지 않는다.

```powershell
$roundSession = [guid]::NewGuid().ToString()
$roundPrompt = "이 Claude Code 회차의 실제 세션 ID는 $roundSession 입니다. claim의 세션 ID로 이 값을 사용하세요.`n`n$($dispatch.prompt)"
$launchArgs = @()
if ($dispatch.roundLaunch.permissionMode) { $launchArgs += "--permission-mode=$($dispatch.roundLaunch.permissionMode)" }
if ($dispatch.roundLaunch.model) { $launchArgs += "--model=$($dispatch.roundLaunch.model)" }
if ($dispatch.roundLaunch.effort) { $launchArgs += "--effort=$($dispatch.roundLaunch.effort)" }
$env:BASH_DEFAULT_TIMEOUT_MS = '900000'
$roundPrompt | claude -p --session-id $roundSession @launchArgs --output-format stream-json --verbose
```

- 회차 실행 설정 `roundLaunch`(`permissionMode`, `model`, `effort`)는 관리 세션이 소유한다. 실행에 저장된 값이 없으면 첫 `dispatch`에 한 번 전달한다. 각 값은 사용자가 지정한 값을 우선하고, 없으면 관리 세션의 실제 값을 계승한다. Claude Desktop은 `get_session`(`self`)의 `permissionMode`, `model`, `effort`로 확인한다. 확인할 수 없는 값은 추정하지 않고 생략해 기존 설정의 기본값에 맡긴다.
- 상태 CLI가 값을 저장하고 이후 `dispatch` 응답으로 돌려준다. 같은 실행의 모든 회차(1회 포함)와 재개는 이 값을 그대로 사용하며 회차마다 사용자에게 다시 묻거나 설정을 다시 탐색하지 않는다. 사용자가 실행 중 값을 바꾸면 바뀐 필드만 다음 `dispatch`에 전달하며 나머지는 유지된다.
- 권한 모드는 승인 범위를 바꾸지 않는다. 범위는 회차가 관리 세션과 같은 `hansamRoot`에서 읽는 기존 허용·거부 규칙과 `--add-dir` 대상으로 정해진다. 관리 세션이 `auto`이면 별도 승인 없이 회차에도 `auto`를 적용한다. 관리 세션보다 넓은 모드는 사용자가 명시한 경우에만 쓴다. 거부되면 아래 규칙대로 대기한다.
- 설치 범위와 [Hansam 지침 로딩 조건](../../README.md#claude-code에서-사용)을 확인한다. Hansam 플러그인이 현재 범위에 설치돼 있지 않으면 `--plugin-dir <hansamRoot>`를 추가한다. 승인된 대상 경로가 `hansamRoot` 밖이면 해당 경로에 한해 `--add-dir`를 사용한다. 대상 프로젝트의 `AGENTS.md`는 [작업 대상 확인](../project-connection.md#작업-대상)에 따라 직접 읽는다.
- `system/init`의 `session_id`가 프롬프트와 `--session-id`의 UUID와, `permissionMode`·`model`이 전달한 값과 일치하는지 확인한다. 다르거나 CLI가 값을 거부하면 회차를 진행하지 않고 원인을 보고한다. 회차 세션은 전달받은 UUID로 `claim`한다.
- 프로세스 종료를 기다린다. Claude Code 2.1.334에서 첫 `result` 이벤트 뒤에도 백그라운드 명령이 끝나면 같은 프로세스가 작업을 재개했으므로 `result`는 종료 신호가 아니다. 종료 후 마지막 `result`(`is_error`)와 상태 CLI의 `status`로 판정하며 회차 완료는 `status`로만 확정한다. 출력 전체를 읽지 않고 `system/init`과 마지막 `result`만 확인한다.
- 회차의 CI 대기는 `gh pr checks <PR> --watch`를 백그라운드 명령으로 실행하고 완료 알림 뒤 같은 head SHA에서 이어간다. 직접 폴링 루프와 포그라운드 장시간 대기는 쓰지 않는다. 같은 버전에서 백그라운드 명령의 기본 제한은 10분이었고, 그보다 긴 대기는 위 `BASH_DEFAULT_TIMEOUT_MS`(15분)로 확보했다. 이 값은 해당 회차 프로세스에만 적용되고 회차 세션의 다른 Bash 명령 기본 제한도 함께 늘리므로 멈춘 명령은 그만큼 늦게 실패한다. 알림 뒤 필수 검사 결과를 재조회해 통과·실패를 판정하고, 한도 안에 끝나지 않으면 [중단과 재개](../workflows/development-cycle.md#중단과-재개)로 대기를 저장한다.
- 헤드리스 실행은 승인 프롬프트를 띄우지 않는다. 사전에 승인된 권한 밖의 쓰기나 도구는 `result`의 `permission_denials`로 거부된다. Windows에서 상태 CLI 허용 규칙은 따옴표 없는 슬래시(`/`) 경로의 명령(`Bash(node <cycle-state.mjs 경로> *)`)과 일치해야 하며, 역슬래시나 따옴표를 쓴 명령은 규칙과 맞지 않아 거부된다. 필요한 승인을 사용할 수 없으면 권한을 넓히지 않고 상태를 저장한 뒤 대기한다.
- 사람이 직접 검토하거나 대기가 해소된 회차는 같은 세션 ID로 `claude --resume <session-id>`를 열어 재개한다. 헤드리스 재개는 `status`의 `roundLaunch`로 위와 같은 인자를 구성해 함께 전달한다. 이미 자신에게 인계된 실행은 같은 ID로 `cycle-state.mjs resume`을 사용하며, 남은 잠금은 기존 복구 절차를 따른다.

### Claude Desktop

Desktop 세션은 사이클 관리와 회차 간 인계만 맡고, 1회를 포함한 모든 회차를 위 절차의 독립 `claude -p`로 실행한다. 현재 세션이나 `start_session` 세션에서 회차를 실행하지 않는다. 인계 프롬프트를 받은 회차 세션은 환경과 관계없이 직접 실행한다. 일반 개발·기획·설계·리뷰 요청은 현재 세션에서 수행한다.

- 현재 세션이 Claude Desktop인지는 실행 환경 정보(예: `CLAUDE_CODE_ENTRYPOINT=claude-desktop`)로 확인한다. 셸 도구가 `claude -p` 실행을 거절하거나 승인을 받을 수 없으면 권한을 넓히거나 다른 세션 도구로 대체하지 않고 대기 상태를 저장한다.
- 위 실행 명령을 셸 도구의 백그라운드로 시작하고 종료 알림을 기다린다. 알림 뒤 `status`를 조회해 다음 회차를 인계하거나 결과를 보고한다.

## 다른 실행 환경

새 세션 시작, 실제 세션 또는 실행 ID 조회, 종료와 사용자 개입 확인만 해당 환경에서 연결한다. 기존 `dispatch` 프롬프트와 `claim`을 사용하며 프로젝트의 샌드박스·승인·외부 도구 연결을 확인한다.
