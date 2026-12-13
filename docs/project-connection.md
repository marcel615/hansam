# 프로젝트 연결

## 작업 대상

- 코드·파일 변경과 개발은 현재 작업 디렉터리의 실제 경로·Git 루트·작업 트리와 해당 디렉터리까지의 `AGENTS.override.md` 또는 `AGENTS.md`를 확인한다. 사용자가 다른 경로를 명시하면 그 Git 저장소를 확인하고, 현재 프로젝트와 다르면 쓰기 전에 의도를 확인한다. 연결 worktree는 같은 Git 공통 디렉터리를 쓰는지 확인한다. Git 저장소가 아니거나 대상이 모호하면 해당 작업을 보류한다.
- Project Records의 기획 기록·후보 등록은 로컬 worktree가 없는 호스트에서도 수행할 수 있다. 사용자 지정이나 확인 가능한 근거로 대상 원격 저장소를 유일하게 특정한 뒤, 확인한 기본 브랜치의 같은 최신 SHA에서 루트 `hansam.yaml`과 관련 프로젝트 지침을 읽는다. 실제 Jira·Confluence 연결과 설정의 사이트·프로젝트·공간·상위 페이지 및 요청한 기록·등록 권한을 대조한다. 대상·설정·연결·권한을 확인할 수 없으면 해당 쓰기를 보류한다.

플러그인 설치나 프로젝트 신뢰만으로 외부 쓰기를 허용하지 않는다.

### 경로의 역할

| 경로 | 용도 |
| --- | --- |
| 설치본 루트 | Hansam 문서·Skill·도구를 읽고 실행한다. 읽기 전용이며 상태·설정·산출물을 쓰지 않는다. 진입 Skill에서 `../../../`다. |
| 실제 작업 worktree | Git·빌드·테스트와 독립 회차 실행의 작업 디렉터리다. |
| 기본 worktree | 개발 사이클 상태와 잠금(`.hansam-cycle/`)을 소유한다. 연결 worktree는 Git 공통 디렉터리로 같은 상태를 찾는다. |
| `~/.hansam/config.yaml` | [사용자 설정](user-config.md)이다. |

### 파일과 의존성 근거 찾기

알고 있는 경로는 직접 읽는다. diff·빌드 설정·CI가 가리키는 범위에서 추적 파일은 `git ls-files -- <경로>`, 내용은 `rg <패턴> <경로>`, 나머지 파일은 `rg --files <경로>`로 찾는다. 숨김·무시 예외는 필요한 디렉터리에만 적용한다. 의존성은 해석된 버전과 설정된 캐시 또는 공식 원본을 대조한다. 재귀 탐색은 범위와 시간 제한을 두고 중지 가능하게 실행한다. 실패하면 경로·권한·도구 상태를 확인해 근거가 있는 인접 경로나 원본으로 전환하고 미확인 범위를 기록한다.

## 작업 기준

프로젝트의 코드·지침·테스트·빌드·CI를 기준으로 삼는다. 게시할 때는 실제 fetch·push 원격, 공개 범위, 원격 기본·작업 기준 브랜치와 보호 규칙을 확인한다. 프로젝트의 선택적 [hansam.yaml](../templates/hansam.example.yaml)은 `development.base_branch`(기본은 확인한 원격 기본값), `branch_prefix`(기본 `hansam/`), `protected_branches`, `specs.requirements` 및 `specs.contracts`를 지정할 수 있다.

현재 공식 요구사항·계약은 원격 기본 브랜치의 같은 최신 SHA에 있는 `specs/`를 확인해 경로·SHA·링크를 기록한다. 사용자 지정이나 저장소가 지정한 유일한 공식 원본도 확인한다. 기준 브랜치와 원본이 다르면 영향을 해결한다. 루트 밖·중첩 저장소·템플릿·미병합 사본으로 공식 원본을 대체하지 않는다.

Confluence는 새로 구현·변경할 요구사항과 후보별 기획, Jira는 작업 범위·참조·승인·상태, PR은 설계 결정·구현·검증·리뷰의 근거다. 공식 계약 변경은 [Task Development](../.agents/skills/lifecycle/task-development/SKILL.md#구현)의 승인·갱신 기준을 따른다.

프로젝트의 Git 루트에 `hansam.yaml`이 있고 공식 요구사항·계약 명세를 생성·이동·삭제하면, 같은 변경 범위의 PR에서 실제 공식 원본과 `specs.requirements`·`specs.contracts`의 해당 경로를 일치시키고 `read-yaml.mjs`로 읽어 확인한다. 추가·이동·삭제한 경로만 고치며 내용만 바뀌었거나 `hansam.yaml`이 없으면 설정을 바꾸거나 만들지 않는다. 다른 키와 명세 경로는 보존한다. 실제 원본이 모호하거나 승인되지 않은 계약 변경·삭제는 설정을 추정해 바꾸지 않고 기존 승인 기준을 따른다.

### 작업 브랜치와 worktree

- 기본적으로 현재 프로젝트 디렉터리에서 작업 브랜치를 만들거나 기존 작업 브랜치로 전환한다. 이미 별도 worktree에서 진행 중인 작업은 그 환경에서 이어간다.
- 별도 worktree는 사용자가 명시적으로 요청하거나 승인한 경우에만 만든다. 병렬 개발이나 독립 리뷰를 이유로 임의로 만들지 않는다.
- 브랜치 생성·전환 또는 작업이 기존 변경 사항과 충돌하면 해당 작업을 멈추고 사용자에게 확인한다. 기존 변경 사항을 임의로 stash하거나 삭제하지 않는다.

### YAML 설정 읽기

로컬 YAML 읽기 도구에는 Node.js 22.12 이상이 필요하며 추가 설치는 없다. `node <설치본 루트>/tools/cycle/read-yaml.mjs <YAML 파일>`은 중복 키와 잘못된 최상위 매핑을 거절한다. 원격 기록 작업에서도 중복 키와 잘못된 최상위 매핑은 설정 오류로 다룬다. 이번 작업에 필요한 설정만 조회한다.

## 외부 도구

| 연결 | 프로젝트 설정 |
| --- | --- |
| Jira | `jira.site_url`, `project_key` 및 필요한 [운영 예외](providers/jira.md) |
| Confluence | `confluence.site_url`(끝에 `/wiki`), `space_key`, `project_records_parent_page_id`(숫자 문자열) |

명시적으로 받은 대상도 실제 연결 계정·사이트·프로젝트·공간·페이지 및 허용 동작을 대조한다. 과거 설정의 추가 항목은 현재 사용 필드의 조회를 막지 않는다. 연결이나 권한이 없으면 관련 외부 작업만 보류한다. 계정 인증과 비밀값은 실행 환경에서 관리한다.

### 실행 환경별 연결

로컬 개발 환경에는 Node.js 22.12 이상과 Git을 준비한다. GitHub CLI를 쓰는 환경에서는 `gh auth login`으로 인증한다. 로컬 worktree가 없는 기록 작업은 호스트에 연결된 저장소 읽기 도구와 Jira·Confluence 연결을 사용한다. Jira·Confluence는 사용자 범위의 Atlassian 공식 원격 MCP에 연결한다. Codex에서는 앱·MCP 연결에서 인증하고, Claude Code에서는 `claude mcp add --transport http --scope user atlassian https://mcp.atlassian.com/v2/mcp` 후 `/mcp`에서 OAuth를 완료한다.
