# Hansam

Hansam은 Codex와 Claude Code에서 요구사항 분석, 설계, 구현, 디버깅, 검증을 수행하는 개인 AI 소프트웨어 엔지니어입니다.

이 저장소를 Codex 또는 Claude Code에서 열고 대상 프로젝트의 경로와 원하는 결과를 알려 주세요. 예를 들어 `C:/work/example`의 결제 오류 원인을 찾아 수정하고 관련 테스트를 실행해 달라고 요청할 수 있습니다.

- [공통 규칙](AGENTS.md)은 Main의 작업 원칙, 권한과 검증 기준을 정의합니다.
- [Skill 구성](.agents/skills/README.md)은 Engineering·Technical·Lifecycle의 책임과 배치 기준을 설명합니다.
- [프로젝트 연결](docs/project-connection.md)은 선택적인 로컬 등록과 Jira·Confluence 대상을 설명합니다.
- [에이전트 운영](docs/agent-operation.md)은 조사·리뷰 역할의 공통 설정과 Codex·Claude Code 간 위임 방법을 설명합니다.
- [Lifecycle 작업 요청 예시](docs/prompts/quick.md)와 [프로젝트 확인 절차](docs/workflows/project-context.md)에서 선택적인 프로젝트 설정과 Jira·Confluence 운영을 확인할 수 있습니다.

| 경로 | 책임 |
| --- | --- |
| `.agents/skills/` | Codex와 Claude Code가 읽는 저장소 Skill |
| `.codex/agents/` | Codex 프로젝트 에이전트 정의 |
| `.claude-plugin/` | Claude Code가 `.agents/skills/`를 `hansam:*` Skill로 읽는 매니페스트와 서브 에이전트 정의 |
| `projects.example.yaml` | 로컬 프로젝트 등록과 에이전트 설정 예시 |
| `docs/` | 프로젝트 연결과 운영 절차 |
| `templates/` | 프로젝트 설정과 작업·명세 양식 |
| `tools/verification/` | [공통 검증 CLI](docs/verification-tools.md)의 저장소 전용 의존성 |

## Claude Code에서 사용

공통 지침은 `AGENTS.md`에서 관리합니다. Claude Code 2.1.277 이상에서 내장 AGENTS.md 플러그인이 활성화되어 있으면, 기본 `Project instructions` 설정은 작업 디렉터리와 상위 디렉터리에 `CLAUDE.md`, `.claude/CLAUDE.md`, `CLAUDE.local.md`가 없을 때 `AGENTS.md`를 읽습니다. Hansam 루트에서 새 세션을 열고 `/context all`의 **Memory files**에서 로드된 Hansam `AGENTS.md`를 확인합니다. 다른 프로젝트 지침도 함께 쓰려면 `/config`에서 `claude-md-and-agents-md`를 선택할 수 있습니다. `AGENTS.md`를 직접 읽을 수 없는 환경에서는 Hansam 루트의 `CLAUDE.md`에 `@AGENTS.md`를 넣어 같은 원본을 불러옵니다. [Claude Code 지침 로딩](https://code.claude.com/docs/en/memory#agentsmd)

Skill은 `.agents/skills/`의 원본을 `hansam:<skill>` 이름으로 등록합니다. `hansam:investigator`와 `hansam:reviewer`는 Codex와 [공통 역할 문서](docs/agent-roles/investigator.md)를 사용합니다.

Jira·Confluence·GitHub 연결은 [실행 환경별 연결](docs/project-connection.md#실행-환경별-연결)을 따릅니다.

Desktop과 CLI는 Hansam 루트에서 한 번만 등록합니다. 이 범위(`local`)에서는 Hansam 폴더의 세션에만 적용되고 Skill 수정은 새 세션부터 바로 반영됩니다.

```powershell
claude plugin marketplace add ./ --scope local
claude plugin install hansam@hansam-local --scope local
```

설치 시 `~/.claude/plugins/cache`에 작업 트리 사본이 만들어지지만 로딩에는 쓰이지 않습니다. 설치 없이 CLI나 자동화에서 쓸 때는 `claude -p --plugin-dir <Hansam 루트>`를 사용합니다.

기존 AI-DLC 안정 버전은 [`v1.0.0`](https://github.com/marcel615/hansam/tree/v1.0.0)에서 확인할 수 있습니다.
