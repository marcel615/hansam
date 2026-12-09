# 프로젝트 연결

## 작업 대상

경로로 지정하면 실제 경로·Git 루트·작업 트리와 해당 디렉터리까지의 `AGENTS.override.md` 또는 `AGENTS.md`를 확인한다. 이름·별칭을 쓸 때는 [등록 예시](../projects.example.yaml)를 Hansam 루트의 `projects.local.yaml`로 복사한다. 공백과 대소문자를 정규화해 유일한 `name`·`aliases`를 찾고 실제 절대 경로와 대조한다. 연결 worktree는 같은 Git 공통 디렉터리를 쓰는지 확인한다. 대상이 모호하면 해당 작업을 보류한다.

### 파일과 의존성 근거 찾기

알고 있는 경로는 직접 읽는다. diff·빌드 설정·CI가 가리키는 범위에서 추적 파일은 `git ls-files -- <경로>`, 내용은 `rg <패턴> <경로>`, 나머지 파일은 `rg --files <경로>`로 찾는다. 숨김·무시 예외는 필요한 디렉터리에만 적용한다. 의존성은 해석된 버전과 설정된 캐시 또는 공식 원본을 대조한다. 재귀 탐색은 범위와 시간 제한을 두고 중지 가능하게 실행한다. 실패하면 경로·권한·도구 상태를 확인해 근거가 있는 인접 경로나 원본으로 전환하고 미확인 범위를 기록한다.

## 작업 기준

프로젝트의 코드·지침·테스트·빌드·CI를 기준으로 삼는다. 게시할 때는 실제 fetch·push 원격, 공개 범위, 원격 기본·작업 기준 브랜치와 보호 규칙을 확인한다. 프로젝트의 선택적 [hansam.yaml](../templates/hansam.example.yaml)은 `development.base_branch`(기본은 확인한 원격 기본값), `branch_prefix`(기본 `hansam/`), `protected_branches`, `specs.requirements` 및 `specs.contracts`를 지정할 수 있다.

공식 요구사항·계약은 원격 기본 브랜치의 같은 최신 SHA에서 확인해 경로·SHA·링크를 기록한다. 사용자 지정이나 저장소가 지정한 유일한 공식 원본도 확인한다. 기준 브랜치와 원본이 다르면 영향을 해결한다. 루트 밖·중첩 저장소·템플릿·미병합 사본으로 공식 원본을 대체하지 않는다. Jira는 작업 범위·승인·상태, GitHub는 코드·PR·검증, Confluence는 제품 기획과 프로젝트 기록의 근거다.

### YAML 설정 읽기

Node.js 22.12 이상에서 처음 사용하거나 잠금 파일을 바꾼 경우 `npm ci --prefix tools/cycle --ignore-scripts`를 실행한다. `node tools/cycle/read-yaml.mjs <YAML 파일>`은 중복 키와 잘못된 최상위 매핑을 거절한다. 이번 작업에 필요한 설정만 조회한다.

## 외부 도구

| 연결 | 프로젝트 설정 |
| --- | --- |
| Jira | `jira.site_url`, `project_key` 및 필요한 [운영 예외](providers/jira.md) |
| Confluence | `confluence.site_url`(끝에 `/wiki`), `space_key`, `project_records_parent_page_id`(숫자 문자열) |

명시적으로 받은 대상도 실제 연결 계정·사이트·프로젝트·공간·페이지 및 허용 동작을 대조한다. 과거 설정의 추가 항목은 현재 사용 필드의 조회를 막지 않는다. 연결이나 권한이 없으면 관련 외부 작업만 보류한다. 계정 인증과 비밀값은 실행 환경에서 관리한다.

### 실행 환경별 연결

GitHub는 `gh auth login`으로 인증한 `gh` CLI를 사용한다. Jira·Confluence는 사용자 범위의 Atlassian 공식 원격 MCP에 연결한다. Codex에서는 앱·MCP 연결에서 인증하고, Claude Code에서는 `claude mcp add --transport http --scope user atlassian https://mcp.atlassian.com/v2/mcp` 후 `/mcp`에서 OAuth를 완료한다.
