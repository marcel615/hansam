# Hansam

Hansam은 Codex와 Claude Code에서 요구사항 분석, 설계, 구현, 검증과 개발 운영을 수행하는 개인 AI 소프트웨어 엔지니어입니다. 플러그인으로 한 번 설치하고, 실제 프로젝트에서 평소처럼 `claude` 또는 `codex`를 실행한 뒤 Hansam을 명시해 요청합니다. 프로젝트마다 설치하거나 별도 실행 명령을 쓰지 않으며, Hansam을 명시하지 않은 일반 요청에는 개입하지 않습니다. Jira·Confluence 연결은 선택 사항입니다. [공통 규칙](.agents/skills/hansam/SKILL.md) · [프로젝트 연결](docs/project-connection.md) · [사용자 설정](docs/user-config.md) · [배포와 릴리스](docs/release.md)

| Skill | 사용하는 경우 |
| --- | --- |
| Design · Implementation · Debugging | 요구와 구조를 정하거나, 구현·리팩터링·초기 구축을 하거나, 실패 원인을 찾을 때 |
| Verification · Code Review · Quality Engineering | 실제 결과 판정, 변경 검토, 지속적인 제약·검사 구축 |
| Project Records · Task Development · Development Cycle | 요청받은 기록, 승인된 Task 수행, 위임된 기존 작업의 선정·개발·재개 |

## 설치

전제: Node.js 22.12 이상, Git, GitHub를 쓰면 인증한 `gh`. Hansam의 문서·Skill·도구와 YAML 라이브러리는 플러그인에 포함되어 추가 설치가 없습니다. 브라우저 검증용 [Playwright CLI·Chrome DevTools CLI](docs/verification-tools.md)는 필요할 때 동의를 받아 사용자 환경에 설치합니다.

```text
claude plugin marketplace add marcel615/hansam#release
claude plugin install hansam@hansam

codex plugin marketplace add marcel615/hansam --ref release
codex plugin add hansam@hansam
```

`release`는 정식 릴리스 채널입니다. main은 개발 원본이므로 지정하지 않습니다. 갱신·삭제·이전 버전 복구는 [배포와 릴리스](docs/release.md)를 따릅니다. Codex IDE 확장 등 CLI가 아닌 표면은 지원하지 않습니다.

## 사용

대상 프로젝트의 디렉터리에서 CLI를 실행하고 Hansam을 명시합니다. 현재 작업 디렉터리의 Git 저장소가 대상입니다. 호출명은 입력창의 선택 목록에서 고릅니다. 호출명은 Claude Code가 `/hansam:hansam`, Codex가 `$hansam:hansam`입니다. 목록에서 선택하지 않고 `$hansam`처럼 텍스트로만 입력하면 Codex가 설치 위치를 따로 찾아야 할 수 있습니다.

- Claude Code: `/hansam:hansam 결제 실패를 재현하고 수정한 뒤 테스트해 줘.`
- Codex: `$hansam:hansam EX-21을 구현·검증하고 PR을 열어 줘. 머지는 내가 할게.`
- 기록·사이클: `/hansam:hansam 이 기획 논의의 확정 사항을 Confluence 기록에 반영해 줘.`, `/hansam:hansam 사이클 2회 시작.`
- 설정: `/hansam:hansam 내 Reviewer를 Codex로 설정해 줘.` [사용자 설정](docs/user-config.md)은 `~/.hansam/config.yaml`입니다.

### 권한과 실행 환경

- **Claude Code의 설치본 읽기.** Hansam은 설치된 플러그인 폴더의 문서를 읽습니다. 대상 프로젝트 밖이라 Auto 모드 등에서 읽기 승인을 반복해서 묻는다면, 사용자 설정 `permissions.allow`에 설치 경로 하나만 읽기 허용으로 추가할 수 있습니다. 예: `Read(~/.claude/plugins/cache/hansam/**)`. 설정 폴더를 `CLAUDE_CONFIG_DIR`로 바꿨다면 `~` 대신 `//c/Users/...`처럼 그 경로를 씁니다. 쓰기 권한이나 모든 외부 읽기 허용은 필요하지 않습니다. 독립 회차 런처는 이 규칙을 설치 경로에 한정해 자동으로 전달합니다.
- **Windows PowerShell 7.** Codex 독립 회차 런처(`start-codex-round.ps1`)는 PowerShell 7(`pwsh`)이 필요합니다. Codex와 Claude Code의 내부 셸은 Windows PowerShell 5.1일 수 있으므로 `pwsh`가 PATH에 없거나 Microsoft Store 앱 실행 별칭이면 실제 `pwsh.exe`의 절대 경로로 실행합니다. 새 PATH는 새로 연 터미널에만 적용됩니다.
- **Codex 독립 회차의 샌드박스.** 관리 세션이 Codex 샌드박스 안에서 회차 런처를 실행하면, 새 Codex 프로세스가 자신의 `CODEX_HOME`(기본 `~/.codex`)을 쓰지 못해 `failed to initialize in-process app-server client: 액세스가 거부되었습니다. (os error 5)`로 세션 생성 전에 끝날 수 있습니다. 이 오류는 `pwsh` 탐색 실패와 무관합니다. 이 경우 런처 명령 하나를 사용자가 승인해 샌드박스 밖에서 실행하거나 `CODEX_HOME`을 샌드박스가 쓸 수 있는 위치로 두고, 설정과 로그인은 그 위치를 기준으로 합니다.
- **Windows에서 교차 Reviewer로 Codex 사용.** npm으로 설치하면 PATH에는 래퍼(`codex.cmd`)만 있습니다. Hansam은 그 래퍼가 있는 폴더의 npm 패키지 안에서만 네이티브 `codex.exe`를 찾아 `--version`으로 확인한 뒤 사용합니다. 래퍼를 실행하거나 홈 디렉터리를 검색하지 않습니다. 못 찾으면 실제 `codex.exe`의 절대 경로를 `executable`로 전달합니다. 모델 호출 전에 Reviewer가 쓰는 PowerShell로 역할 문서와 대상 코드를 읽을 수 있는지 확인하고, 기본 샌드박스가 읽지 못하면 MXC 샌드박스로 바꿔 같은 확인을 합니다. 이 확인은 사전 조건일 뿐입니다. 실제 리뷰 실행에서 역할 문서와 대상 프로젝트를 읽은 명령이 확인되지 않으면 종료 코드가 0이어도 완전한 리뷰로 인정하지 않고 실패(`stage: evidence`)로 처리해 네이티브 대체 규칙을 적용합니다. 결과의 `sandbox`, `probeShell`, `readEvidence`로 실제 조건을 확인합니다.
- **Claude 독립 회차의 명령 승인.** 독립 회차는 승인 창에 답할 수 없어 승인이 필요한 명령은 거부됩니다. 관리 세션의 승인 모드를 전달하지 않은 기본 모드에서는 `git rev-parse`나 상태 CLI 같은 명령도 거부될 수 있습니다. Hansam은 이 경계를 임의로 넓히지 않습니다. 종료 결과에 `permissionDenials`가 있으면 성공으로 보지 말고, [회차 세션 문서](.agents/skills/lifecycle/development-cycle/references/round-sessions.md#claude-code와-claude-desktop)의 선택지 중 사용자가 정합니다.
- **Codex 독립 회차의 테스트 저장소.** 샌드박스 계정이 만든 임시 저장소를 다른 계정의 런처가 쓰면 Git이 `dubious ownership`으로 거부합니다. Hansam의 결함이 아니라 소유자 불일치입니다. 런처를 실행하는 사용자 계정이 만든 저장소로 시험하고, `safe.directory` 일괄 허용(`*`)이나 소유권 검사 해제는 하지 않습니다.

## 이전 버전에서 전환

- 로컬 플러그인과 마켓플레이스(`hansam-local`)를 제거하고 위 방식으로 설치합니다. 이전 `projects.local.yaml`의 프로젝트 등록·별칭은 더 이상 사용하지 않습니다.
- Reviewer 설정은 `projects.local.yaml`의 `agents.reviewer` 항목만 `~/.hansam/config.yaml`로 옮깁니다. 폐기된 `agents.investigator`는 옮기지 않고, `auto`는 `native`나 원하는 공급자로 바꿉니다.
- Hansam 루트의 `.agents/skills/playwright-cli`, `.agents/skills/chrome-devtools-cli`와 `tools/verification` 사본은 삭제해도 됩니다. 검증 도구는 사용자 범위에 설치합니다.
- 미완료 사이클이나 이미 발행된 인계는 시작한 버전에서 먼저 처리합니다. 새 버전은 시작 버전이 다른 실행을 거절합니다. [전환 및 복구](.agents/skills/lifecycle/development-cycle/references/cycle-state.md#전환과-복구) · [복구 기준 v2.0.0](https://github.com/marcel615/hansam/tree/v2.0.0)
- 프로젝트 `hansam.yaml`의 폐기된 `confluence.task_refinement_parent_page_id` 항목은 필요할 때 정리할 수 있습니다.
