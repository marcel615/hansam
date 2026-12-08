# 프로젝트 연결

## 작업 대상

프로젝트는 경로만으로 지정할 수 있으며 프로젝트 등록과 외부 도구 설정은 선택 사항이다. 경로가 주어지면 실제 경로와 적용되는 로컬 지침을 먼저 확인한다. Git 프로젝트에서는 Git 루트와 작업 트리를 확인한다. 별도 저장소를 Hansam에서 작업할 때는 대상 저장소 루트부터 변경 디렉터리까지 적용되는 `AGENTS.override.md` 또는 `AGENTS.md`를 확인한다. 개발·검증 기준은 대상 프로젝트의 코드, 테스트, 실행 설정과 CI에서 찾는다.

프로젝트 고유 지침을 작성할 때는 [AGENTS.md 예시](../templates/AGENTS.example.md)를 선택적으로 참고할 수 있다. 필요한 항목에 프로젝트에서 합의한 내용을 적고 기존 문서가 있으면 경로를 연결한다.

이름이나 별칭으로 프로젝트를 지정하려면 [등록 예시](../projects.example.yaml)를 Hansam 루트의 `projects.local.yaml`로 복사해 실제 값을 입력한다. 파일은 로컬에서 관리한다.

- YAML의 `projects`는 `name`, 선택적인 `aliases`, 절대 경로 `root`를 담은 목록이다. 이름과 별칭의 앞뒤 공백을 제거하고 대소문자를 무시해 비교하며 프로젝트 간 중복을 허용하지 않는다.
- [공통 YAML 파서](#yaml-설정-읽기)로 읽고 일치하는 프로젝트 하나를 선택한다. 실제 경로와 `git rev-parse --show-toplevel`을 대조하고 연결 worktree는 같은 저장소인지 확인한다.
- 선택적인 최상위 `agents`의 조회와 검증은 [에이전트 선택 절차](agent-operation.md#에이전트-선택)를 따른다.
- 이름과 경로가 함께 주어지면 같은 프로젝트인지 확인한다. 누락·중복·충돌로 대상이 불명확하면 올바른 대상이 확인될 때까지 해당 작업을 보류한다.

### YAML 설정 읽기

Hansam 루트에서 Node.js 22.12 이상과 [사이클 도구의 고정 YAML 파서](../tools/cycle/package-lock.json)를 사용한다. 최초 사용 시 또는 의존성 변경 후에만 `npm ci --prefix tools/cycle --ignore-scripts`를 실행한다. 아래 명령은 등록 파일의 `projects` 목록과 프로젝트의 `hansam.yaml` 연결 설정을 조회할 때 사용한다. 공통 파서는 YAML을 JSON으로 변환하고 중복 키와 잘못된 최상위 매핑을 거절한다.

```powershell
node tools/cycle/read-yaml.mjs projects.local.yaml
node tools/cycle/read-yaml.mjs (Join-Path $projectRoot 'hansam.yaml')
```

### 파일과 의존성 근거 찾기

저장소에서 경로를 알고 있으면 직접 읽는다. 경로를 찾을 때는 대상 저장소에서 diff·빌드 설정·CI가 가리키는 모듈부터 검색한다. 추적 파일은 `git ls-files -- <경로>`로, 미추적 파일이나 내용은 대상 경로를 지정해 `rg --files <경로>` 또는 `rg <패턴> <경로>`로 찾는다. 기본 무시 규칙에 가려진 생성물이나 캐시가 필요하면 그 위치에만 숨김·무시 규칙 예외를 적용한다.

외부 의존성은 빌드 도구가 확인한 이름과 버전으로 도구의 설정된 캐시 또는 공식 원본을 찾는다. 여러 버전이 발견되면 프로젝트가 해석한 버전과 대조한다. 재귀 탐색은 실행 시간이 제한되고 초과 시 중지할 수 있는 방식으로 실행한다. 결과가 없거나 제한을 넘기면 경로·권한·무시 규칙과 도구 상태를 확인한 뒤 근거가 있는 인접 경로 또는 공식 원본으로 전환한다. 파일시스템 루트 탐색이나 출력 줄 제한에 의존하지 않는다. 필요한 근거를 확인할 수 없으면 그 범위를 반환한다.

## 외부 도구

외부 관리 작업에 프로젝트별 대상이 필요하면 [연결 예시](../templates/hansam.example.yaml)를 참고해 프로젝트 루트에 `hansam.yaml`을 둔다. 파일과 아래 두 연결은 각각 선택 사항이다. 요청에서 대상을 직접 지정한 경우에도 실제 서비스를 조회해 일치 여부를 확인한다.

| 키 | 설정 |
| --- | --- |
| `jira` | 사이트의 `site_url`과 `project_key` |
| `confluence` | `/wiki`를 포함한 `site_url`, `space_key`, `project_records_parent_page_id`(프로젝트 기록), `task_refinement_parent_page_id`(작업 상세화 및 설계 기록). 페이지 ID는 숫자 문자열로 지정한다. |

연결 계정과 권한은 실행 환경의 앱·MCP 또는 승인된 CLI에서 관리한다. 설정에는 대상 식별자만 적는다. 외부 작업 전 사이트와 프로젝트 또는 공간을 실제 서비스에서 확인하고, 상위 페이지가 필요할 때는 그 공간에 속하는지 확인한다. 누락·충돌·권한 문제가 있으면 영향을 받는 외부 작업을 보류하고 독립적인 엔지니어링 작업을 계속한다.

### 실행 환경별 연결

GitHub는 모든 환경에서 `gh` CLI를 사용하며 `gh auth login`으로 인증한다. Jira와 Confluence는 Atlassian 공식 원격 MCP 서버 하나로 연결한다. 계정 인증이 필요하므로 사용자 범위에 등록하고 저장소와 `hansam.yaml`에는 설정이나 비밀값을 두지 않는다.

- Codex: 앱·MCP 연결에서 Atlassian을 추가하고 로그인한다.
- Claude Code: 아래 명령으로 등록하고 `/mcp`(또는 `claude mcp login atlassian`)에서 브라우저 OAuth 로그인을 마친다. 연결 상태는 `claude mcp list`로 확인한다.

```powershell
claude mcp add --transport http --scope user atlassian https://mcp.atlassian.com/v2/mcp
```

엔드포인트와 설정 방법은 [Atlassian Rovo MCP 시작 가이드](https://developer.atlassian.com/cloud/rovo-mcp/guides/getting-started/)와 [Claude Code MCP 문서](https://code.claude.com/docs/en/mcp)를 따른다.

연결 설정이나 명시적 대상 지정이 없으면 해당 외부 서비스를 생략한다. 개발 기준과 공식 원본은 [Lifecycle 프로젝트 확인](workflows/project-context.md)을 따른다.
