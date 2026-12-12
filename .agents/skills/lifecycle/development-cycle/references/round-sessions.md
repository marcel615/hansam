# 독립 회차 시작과 종료 확인

`dispatch`의 `worktree`에서 새 세션을 열고 프롬프트가 전달하는 `entrySkill`과 `workflow`를 읽어 Hansam 지침을 적용한다. `installRoot`는 읽기 전용 설치본이며 `project`는 상태를 소유하는 기본 worktree다. 실행 worktree가 `project`와 다르면 상태·잠금을 쓰도록 승인된 `project` 접근을 함께 전달한다. 원본 요청·권한과 연결이 실제 회차 환경에도 적용되는지 확인한다. 실행 경로와 번호·실제 세션 ID를 보고하고 종료 후 항상 [상태 CLI](cycle-state.md)로 완료를 판단한다.

## Codex

Desktop은 도구 정책과 사용자가 새 채팅을 허용하는 경우 확인한 작업 worktree에 인계한다. 반환한 실제 채팅 ID와 호스트를 보관하고 `wait_threads`와 최신 턴을 대조한다. 생성 요청 ID나 대기 시간 초과는 종료 증거로 사용하지 않는다. 명시된 접근·승인·연결이 같은 CLI에서 가능하면 그 경로도 사용할 수 있다.

`node <설치본 루트>/tools/cycle/start-codex-round.mjs <dispatch.json>`을 실행한다. 표준 입력을 쓰려면 파일 대신 `-`를 전달한다. 런처는 Claude 런처와 같은 dispatch 검증(설치본·시작 릴리스·진입 Skill·worktree와 `project`의 같은 저장소)을 거친 뒤 UTF-8 프롬프트를 `codex exec --json -C <worktree> -`의 표준 입력에 전달한다. 허용된 추가 쓰기 경로(연결 worktree의 기본 worktree 등)만 `--add-project <절대 경로>`로 전달한다. `roundLaunch`의 `model`은 `-m`, `effort`는 `-c model_reasoning_effort="<값>"`으로 전달하며 `permissionMode`는 Codex에 대응하는 옵션이 없어 무시한다. 관리 세션이 자신의 컨텍스트나 `/status`에서 확인한 모델·승인 정책·샌드박스는 현재 세션 값이며, 값을 전달하지 않으면 `codex exec`는 `config.toml`(과 프로필)의 설정을 따른다. 추론 강도는 세션이 읽을 공식 경로가 없으므로 사용자가 명시한 값이 있을 때만 전달하고 추정하지 않는다. 승인·샌드박스는 아래 확인된 옵션으로만 지정하며 세션의 값을 임의로 옮기지 않는다. 확인된 실행에서만 `--mxc`(Windows MXC 샌드박스)와 `--auto-review`(`--approve-for-me`, Desktop 프로필 복제에는 쓰지 않는다)를 쓰고, 원본 이벤트가 필요할 때 `--raw-events`를 쓴다. 출력은 시작과 종료 요약 JSON이며 실제 `thread.started.thread_id`, 최종 턴(`turn.completed`)과 프로세스 종료를 모두 확인한 경우에만 `ok: true`다. 같은 회차는 확인된 ID로 `codex resume`한다. 별도 셸은 필요하지 않다.

관리 세션의 샌드박스 안에서 시작한 Codex는 자신의 `CODEX_HOME`을 쓰지 못하면 세션 생성 전에 `failed to initialize in-process app-server client: … (os error 5)`로 끝난다. 런처와 MXC 설정과는 별개인 호스트 조건이므로 런처 명령만 승인해 샌드박스 밖에서 실행하거나 `CODEX_HOME`이 접근 가능한 위치인지 확인한다. 이 경우 `claim`은 일어나지 않았으므로 `status`로 확인한 뒤 같은 인계를 다시 쓸 수 있다. 샌드박스 계정이 만든 저장소를 다른 계정의 런처가 쓰면 Git이 `dubious ownership`으로 거부한다. 런처를 실행하는 계정이 만든 저장소를 쓰고 `safe.directory` 일괄 허용이나 소유권 검사 해제로 우회하지 않는다.

## Claude Code와 Claude Desktop

`node <설치본 루트>/tools/cycle/start-claude-round.mjs <dispatch.json>`을 실행한다. 표준 입력을 쓰려면 파일 대신 `-`를 전달한다. 런처는 시작 릴리스의 설치본을 `--plugin-dir`로 고정하고 그 설치 경로 하나에 한정한 읽기 규칙(`--allowedTools=Read(//…/**)`)을 전달한다. 쓰기 권한·추가 디렉터리·모든 외부 읽기 허용은 추가하지 않는다. 실행 worktree가 `project`와 다르면 승인된 경우 `--add-project`를 붙인다. 설치본 읽기가 거부되면 `claim` 전에 종료하며 그 결과를 회차 성공으로 보지 않는다. 출력은 시작 및 종료 요약 JSON이며 중간 CLI 출력을 읽을 필요가 없다.

**권한.** 독립 회차는 사용자가 답할 수 없는 `--permission-prompts none` 세션이다. 관리 세션은 확인한 현재 권한 모드를 `roundLaunch.permissionMode`로 전달한다(예: `auto`). Claude Code에서 모드를 확인하는 공식 경로는 훅 입력의 `permission_mode`뿐이며, Hansam 플러그인의 `UserPromptSubmit` 훅([훅 설정](../../../../../hooks/hooks.json))이 Hansam 세션의 프롬프트마다 이 값을 `Hansam: 현재 Claude Code 세션이 확인한 실행 설정 … permissionMode=<값>` 줄로 제공한다. 가장 최근 줄을 쓰고 `default`(Manual)도 그대로 전달한다. 이 줄이 없으면 Desktop의 `get_session(self)` 값, 그다음 사용자가 이전에 정해 `status`·dispatch 결과에 남은 `roundLaunch.permissionMode`를 그대로 유지하고, 모두 없으면 모드를 전달하지 않는다. 회차를 시작하려고 권한 모드를 사용자에게 묻지 않는다. 확인하지 못한 모드를 추정하거나 올리지 않으며, 모드가 부족해 거부되면 아래처럼 보고하고 사용자가 결정한다. `plan`과 `bypassPermissions`는 독립 회차에 자동으로 옮기지 않는다. 모드 전달은 관리 세션의 개별 승인을 상속한다는 뜻이 아니다. 모드를 전달하지 않은 `-p` 세션은 기본(Manual) 모드라 승인이 필요한 호출은 거부된다. 전달한 모드로 실제 개발·테스트 명령이 통과하는지는 모드와 호스트의 공식 정책에 따르며 Hansam은 이를 보장하지 않는다. 런처는 개별 명령 허용 목록, Skill `allowed-tools`, 권한 우회·상승, 전체 샌드박스 해제를 추가하지 않는다. 공식 권한 정책에서 거부되어 진행할 수 없으면 종료 결과의 `permissionDenials`와 `deniedTools`(도구 이름만, 명령 제외)로 드러난다. 이는 `ok: true`(프로세스 종료)여도 회차 성공이 아니므로 `status`로 `claimedBy`·잠금을 확인해 사용자에게 보고하고, 필요한 개입은 같은 ID의 `claude --resume <session-id>`로 이어간다.

관리 세션은 확인된 `permissionMode`, `model`, `effort`를 처음 인계할 때 `roundLaunch`로 전달하고 변경한 필드만 갱신한다. 명시된 사용자 값이 우선하며 모르는 값은 생략한다. Claude Code에서 `effort`는 공식 환경 변수 `CLAUDE_EFFORT`(Bash·PowerShell 서브프로세스, 추론 강도를 지원하는 모델에서만 설정)를 읽고 비어 있으면 생략한다. `model`은 현재 세션의 공식 모델 ID를 쓴다. Claude Desktop은 `get_session(self)`를 사용할 수 있을 때 실제 값을 읽고 단일 회차도 이 독립 CLI 경로로 실행한다. 이미 다른 Agent 세션에서 인계받은 회차는 현재 세션에서 실행한다. 배경 실행이 지원되면 종료 알림을 기다린다.

런처가 실제 세션 ID와 확인 가능한 초기화 정보를 대조한다. 모델은 가능하면 공식 ID로 전달한다. 첫 `result` 뒤에도 같은 프로세스에서 백그라운드 작업이 재개될 수 있으므로 프로세스 종료 뒤 마지막 결과를 사용한다. 종료 결과의 `effortRequested`는 CLI에 전달한 값이며 `effortApplied: null`은 실제 적용 미확인이다. `status`에서 회차 완료와 잠금 해제를 확인한다. 기존 세션의 권한과 `roundLaunch`를 유지한다. CI는 허용된 백그라운드 대기 후 같은 head의 결과를 재조회한다.
