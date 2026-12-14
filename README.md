# Hansam

Hansam은 Codex와 Claude Code에서 요구사항 분석, 설계, 구현, 검증과 개발 운영을 수행하는 개인 AI 소프트웨어 엔지니어입니다. 플러그인으로 한 번 설치하고, 실제 프로젝트에서 평소처럼 `claude` 또는 `codex`를 실행한 뒤 Hansam을 명시해 요청합니다. 프로젝트마다 설치하거나 별도 실행 명령을 쓰지 않으며, Hansam을 명시하지 않은 일반 요청에는 개입하지 않습니다. Jira·Confluence 연결은 선택 사항입니다. [공통 규칙](.agents/skills/hansam/SKILL.md) · [프로젝트 연결](docs/project-connection.md) · [사용자 설정](docs/user-config.md) · [배포와 릴리스](docs/release.md) · [산출물 제작 기준](docs/artifacts/production.md)

| Skill | 사용하는 경우 |
| --- | --- |
| Design · Implementation · Debugging | 요구와 구조를 정하거나, 구현·리팩터링·초기 구축을 하거나, 실패 원인을 찾을 때 |
| Verification · Code Review · Quality Engineering | 실제 결과 판정, 변경 검토, 지속적인 제약·검사 구축 |
| Project Records · Task Development · Development Cycle | 요청받은 기록·후보 등록, 승인된 Task 수행, 위임된 기존 작업의 선정·개발·재개 |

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
- 기록·등록: `/hansam:hansam 이 논의를 작업 후보와 후보별 상세 기획에 반영해 줘.`, `/hansam:hansam 후보 7번과 9번을 Jira Task 하나로 등록해 줘.` [로컬 worktree 없이 기록할 때의 대상 확인](docs/project-connection.md#작업-대상)
- 사이클: `/hansam:hansam 사이클 2회 시작.`
- 경량 사이클: Claude Code의 `/hansam:lightweight-cycle` 또는 Codex의 `$hansam:lightweight-cycle`로 Jira Task 하나를 진행하고 PR을 게시합니다. 같은 작업 경로에서 다시 호출하면 로컬 `TASK.md`를 바탕으로 재개합니다.
- 경량 사이클 완료: 직접 머지한 뒤 경량 Skill에 해당 Jira Task의 완료 처리를 요청합니다.
- 설정: `/hansam:hansam 내 Reviewer를 Codex로 설정해 줘.` [사용자 설정](docs/user-config.md)은 `~/.hansam/config.yaml`입니다.
- Windows에서는 [Hansam Settings](docs/user-config.md#hansam-settings)를 한 번 설치하면 바탕화면에서 Reviewer 공급자·모델·추론 강도를 변경할 수 있습니다.

### 권한과 실행 환경

- **Claude Code의 설치본 읽기.** Hansam은 설치된 플러그인 폴더의 문서를 읽습니다. 대상 프로젝트 밖이라 Auto 모드 등에서 읽기 승인을 반복해서 묻는다면, 사용자 설정 `permissions.allow`에 설치 경로 하나만 읽기 허용으로 추가할 수 있습니다. 예: `Read(~/.claude/plugins/cache/hansam/**)`. 설정 폴더를 `CLAUDE_CONFIG_DIR`로 바꿨다면 `~` 대신 `//c/Users/...`처럼 그 경로를 씁니다. 쓰기 권한이나 모든 외부 읽기 허용은 필요하지 않습니다. 독립 회차 런처는 이 규칙을 설치 경로에 한정해 자동으로 전달합니다.
- **Node.js.** 상태 CLI와 회차·교차 Reviewer 런처는 Node.js로 실행합니다. PowerShell 7이나 별도 셸 설정은 필요하지 않습니다.
- **Codex 독립 회차의 호스트 조건.** 관리 세션이 Codex 샌드박스 안에서 회차 런처를 실행하면, 새 Codex 프로세스가 자신의 `CODEX_HOME`(기본 `~/.codex`)을 쓰지 못해 `failed to initialize in-process app-server client: 액세스가 거부되었습니다. (os error 5)`로 세션 생성 전에 끝날 수 있습니다. 런처 명령 하나를 사용자가 승인해 샌드박스 밖에서 실행하거나 `CODEX_HOME`을 접근 가능한 위치로 둡니다. 시험용 저장소는 런처를 실행하는 계정이 만든 것을 쓰세요. 다른 계정이 만든 저장소는 Git이 `dubious ownership`으로 거부하며, `safe.directory` 일괄 허용으로 우회하지 않습니다.
- **Windows에서 교차 Reviewer로 Codex 사용.** npm으로 설치하면 PATH에는 래퍼(`codex.cmd`)만 있습니다. Hansam은 그 래퍼가 있는 폴더의 npm 패키지 안에서만 네이티브 `codex.exe`를 찾아 `--version`으로 확인한 뒤 사용합니다. 래퍼를 실행하거나 홈 디렉터리를 검색하지 않습니다. 못 찾으면 실제 `codex.exe`의 절대 경로를 `executable`로 전달합니다. 기본 샌드박스가 셸 시작이나 파일 읽기를 거부하는 환경에서는 `windowsMxc: true`로 공식 MXC 샌드박스를 지정합니다. 자동 탐색과 재시도는 없습니다. Reviewer는 역할 문서, Code Review Skill과 대상 코드를 직접 읽도록 요청받지만 Hansam이 읽기를 증명하지는 않습니다. 근거가 부족하거나 읽지 못한 결과는 정상 리뷰로 인정하지 않고 네이티브 Reviewer로 대체합니다.
- **Claude 독립 회차의 명령 승인.** 독립 회차는 승인 창에 답할 수 없어 승인이 필요한 명령은 거부됩니다. 관리 세션에서 실제 선택한 권한 모드(예: `auto`)는 전달되지만 개별 승인을 물려받는 것은 아니며, 그 모드로 개발·테스트 명령이 통과하는지는 보장하지 않습니다. Hansam은 명령 허용 목록이나 권한 우회를 추가하지 않습니다. 거부되어 진행할 수 없으면 종료 결과의 `permissionDenials`로 드러나며 회차 성공으로 보지 않고 중단·상태 확인·사용자 보고 뒤 같은 세션을 재개합니다.

## 이전 버전에서 전환

- 로컬 플러그인과 마켓플레이스(`hansam-local`)를 제거하고 위 방식으로 설치합니다. 이전 `projects.local.yaml`의 프로젝트 등록·별칭은 더 이상 사용하지 않습니다.
- Reviewer 설정은 `projects.local.yaml`의 `agents.reviewer` 항목만 `~/.hansam/config.yaml`로 옮깁니다. 폐기된 `agents.investigator`는 옮기지 않고, `auto`는 `native`나 원하는 공급자로 바꿉니다.
- Hansam 루트의 `.agents/skills/playwright-cli`, `.agents/skills/chrome-devtools-cli`와 `tools/verification` 사본은 삭제해도 됩니다. 검증 도구는 사용자 범위에 설치합니다.
- 미완료 사이클이나 이미 발행된 인계는 시작한 버전에서 먼저 처리합니다. 새 버전은 시작 버전이 다른 실행을 거절합니다. [전환 및 복구](.agents/skills/lifecycle/development-cycle/references/cycle-state.md#전환과-복구) · [복구 기준 v2.0.0](https://github.com/marcel615/hansam/tree/v2.0.0)
- 프로젝트 `hansam.yaml`의 폐기된 `confluence.task_refinement_parent_page_id` 항목은 필요할 때 정리할 수 있습니다.
