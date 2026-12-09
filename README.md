# Hansam

Hansam은 Codex와 Claude Code에서 요구사항 분석, 설계, 구현, 검증과 개발 운영을 수행하는 개인 AI 소프트웨어 엔지니어입니다. 이 저장소를 열고 대상 프로젝트와 원하는 결과를 알려 주세요. 경로만으로 시작할 수 있으며 Jira·Confluence 연결은 선택 사항입니다. [공통 규칙](AGENTS.md) · [프로젝트 등록 및 연결](docs/project-connection.md)

| Skill | 사용하는 경우 |
| --- | --- |
| Design · Implementation · Debugging | 요구와 구조를 정하거나, 구현·리팩터링·초기 구축을 하거나, 실패 원인을 찾을 때 |
| Verification · Code Review · Quality Engineering | 실제 결과 판정, 변경 검토, 지속적인 제약·검사 구축 |
| Project Records · Task Development · Development Cycle | 요청받은 기록, 승인된 Task 수행, 위임된 기존 작업의 선정·개발·재개 |
| Chrome DevTools CLI · Playwright CLI | 브라우저 내부 조사와 사용자 흐름 검증. [공식 Skill 설치](docs/verification-tools.md#설치) |

## 시작하기

Codex는 Hansam 루트에서 새 세션을 열면 저장소의 공통 지침, Skill과 [Reviewer](docs/agent-operation.md)를 탐색합니다. 이름·별칭이나 Reviewer 공급자를 설정하려면 [등록 예시](projects.example.yaml)를 `projects.local.yaml`로 복사합니다. 고정 YAML 도구는 Node.js 22.12 이상에서 `npm ci --prefix tools/cycle --ignore-scripts`로 설치합니다.

### Claude Code에서 사용

Hansam 루트에서 로컬 플러그인을 등록한 뒤 새 세션에서 `hansam:design`, `hansam:reviewer` 등 등록을 확인합니다. 설치 없이 실행할 때는 `--plugin-dir <Hansam 루트>`를 사용합니다.

```powershell
claude plugin marketplace add ./ --scope local
claude plugin install hansam@hansam-local --scope local
```

Claude Code의 AGENTS.md 기능이 활성화되어 있으면 `/context all`의 **Memory files**에서 Hansam `AGENTS.md` 로딩을 확인합니다. `CLAUDE.md`와 함께 읽어야 하면 지원되는 환경에서 `claude-md-and-agents-md`를 선택하거나 로컬 `CLAUDE.md`에서 `@AGENTS.md`를 참조합니다. [Claude Code 지침 로딩](https://code.claude.com/docs/en/memory#agentsmd)

## 요청 예시

- `C:/work/example`의 결제 실패를 재현하고 수정한 뒤 테스트해 줘.
- Example의 EX-21을 구현·검증하고 PR을 열어 줘. 머지는 내가 할게.
- 이 기획 논의의 확정 사항과 작업 후보를 Example의 Confluence 기록에 반영해 줘.
- Example 사이클 2회 시작. 또는 Example 사이클 재개.

## 개편 버전으로 전환

미완료 사이클이나 이미 발행된 인계는 시작한 버전에서 먼저 처리합니다. 잠금과 미결 외부 작업의 결과가 확정된 뒤 개편 버전을 사용합니다. [전환 및 복구](.agents/skills/lifecycle/development-cycle/references/cycle-state.md#전환과-복구) · [복구 기준 v2.0.0](https://github.com/marcel615/hansam/tree/v2.0.0)

기존 `projects.local.yaml`에서 폐기된 `agents.investigator`를 삭제하고, `agents.reviewer`가 `auto`이면 `native`나 원하는 공급자로 바꿉니다. 프로젝트 `hansam.yaml`의 폐기된 `confluence.task_refinement_parent_page_id` 항목은 필요할 때 정리할 수 있습니다.
