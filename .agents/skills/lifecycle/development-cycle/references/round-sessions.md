# 독립 회차 시작과 종료 확인

`dispatch`의 `worktree`에서 새 세션을 열고 프롬프트가 전달하는 `entrySkill`과 `workflow`를 읽어 Hansam 지침을 적용한다. `installRoot`는 읽기 전용 설치본이며 `project`는 상태를 소유하는 기본 worktree다. 실행 worktree가 `project`와 다르면 상태·잠금을 쓰도록 승인된 `project` 접근을 함께 전달한다. 원본 요청·권한과 연결이 실제 회차 환경에도 적용되는지 확인한다. 실행 경로와 번호·실제 세션 ID를 보고하고 종료 후 항상 [상태 CLI](cycle-state.md)로 완료를 판단한다.

## Codex

Desktop은 도구 정책과 사용자가 새 채팅을 허용하는 경우 확인한 작업 worktree에 인계한다. 반환한 실제 채팅 ID와 호스트를 보관하고 `wait_threads`와 최신 턴을 대조한다. 생성 요청 ID나 대기 시간 초과는 종료 증거로 사용하지 않는다. 명시된 접근·승인·연결이 같은 CLI에서 가능하면 그 경로도 사용할 수 있다.

Windows PowerShell 7에서 `& <설치본 루트>/tools/cycle/start-codex-round.ps1 -Dispatch $dispatch`를 실행한다. 허용된 추가 쓰기 경로(연결 worktree의 기본 worktree 등)만 `-AdditionalProjectRoot`에 전달한다. 확인된 실행에서만 `-Mxc` 및 `-AutoReview`를 사용한다. 후자는 `--approve-for-me`를 전달하며 Desktop 프로필 복제에 사용하지 않는다. 다른 OS에서는 UTF-8 프롬프트를 `codex exec --json -C <worktree> -`의 표준 입력에 전달한다. Windows 런처는 시작과 실제 종료 요약을 출력하며 원본 이벤트가 필요할 때 `-RawEvents`를 사용한다. 실제 `thread.started.thread_id`, 최종 턴과 프로세스 종료를 확인한다. 같은 회차는 확인된 ID로 `codex resume`한다.

Windows 런타임 프로비저닝 오류 시 모델을 호출하기 전에 `codex -c windows.sandbox=mxc sandbox --include-managed-config --permission-profile :workspace -- cmd.exe /d /c echo MXC_OK`로 승인된 환경을 점검할 수 있다. 성공한 설정은 조건이 같은 회차에 적용한다.

## Claude Code와 Claude Desktop

`node <설치본 루트>/tools/cycle/start-claude-round.mjs <dispatch.json>`을 실행한다. 표준 입력을 쓰려면 파일 대신 `-`를 전달한다. 런처는 시작 릴리스의 설치본을 `--plugin-dir`로 고정한다. 실행 worktree가 `project`와 다르면 승인된 경우 `--add-project`를 붙인다. 작업 디렉터리 밖의 설치본 읽기가 거부되면 `claim` 전에 종료하므로, 사용자가 허용한 경우에만 `--add-install`을 붙인다(추가 디렉터리는 쓰기도 열릴 수 있다). 출력은 시작 및 종료 요약 JSON이며 중간 CLI 출력을 읽을 필요가 없다.

관리 세션은 확인된 `permissionMode`, `model`, `effort`를 처음 인계할 때 `roundLaunch`로 전달하고 변경한 필드만 갱신한다. 명시된 사용자 값이 우선하며 모르는 값은 생략한다. Claude Desktop은 `get_session(self)`를 사용할 수 있을 때 실제 값을 읽고 단일 회차도 이 독립 CLI 경로로 실행한다. 이미 다른 Agent 세션에서 인계받은 회차는 현재 세션에서 실행한다. 배경 실행이 지원되면 종료 알림을 기다린다.

런처가 실제 세션 ID와 확인 가능한 초기화 정보를 대조한다. 모델은 가능하면 공식 ID로 전달한다. 첫 `result` 뒤에도 같은 프로세스에서 백그라운드 작업이 재개될 수 있으므로 프로세스 종료 뒤 마지막 결과를 사용한다. 종료 결과의 `effortRequested`는 CLI에 전달한 값이며 `effortApplied: null`은 실제 적용 미확인이다. `status`에서 회차 완료와 잠금 해제를 확인한다. `permissionDenials`가 보고되면 미결 조건과 실제 상태를 대조하고 필요한 개입은 같은 ID의 `claude --resume <session-id>`로 이어간다. 기존 세션의 권한과 `roundLaunch`를 유지한다. Windows 상태 명령 허용 규칙은 실제 승인된 슬래시 경로와 명령 형태를 일치시킨다. CI는 허용된 백그라운드 대기 후 같은 head의 결과를 재조회한다.
