# 독립 Reviewer 운영

개발 Task는 PR 전 구현에 참여하지 않은 Reviewer를 호출한다. Hansam 사용 중 사용자가 독립 리뷰를 명시하면 개발 Task 밖에서도 이 절차를 적용한다. 일반 리뷰 요청은 [Code Review](../.agents/skills/engineering/code-review/SKILL.md)에 따라 Main이 수행할 수 있다. 독립 Reviewer에게는 기준·검토 SHA, 대상 저장소·수용 조건, 위험에 맞는 검토 범위와 유효한 실행 증거를 전달한다. [Reviewer 역할](agent-roles/reviewer.md)과 Code Review를 적용하고, Main이 발견 사항과 실제 근거를 대조한다.

## 호출 횟수

개발 Task당 독립 리뷰는 기본 최대 2회다. 최초 리뷰 1회와, 그 지적을 수정한 경우의 재리뷰 1회이며 수정이 없으면 재리뷰하지 않는다. Native와 교차 Codex·Claude 호출을 합산하고 Main 자체 리뷰와 필수 검증은 세지 않는다.

- 횟수는 실제 독립 결과를 확보한 호출만 센다. 공급자 실패 후 다른 공급자로 대체해 결과를 얻으면 같은 회차이며, 아래 근거 부족으로 인정하지 않은 결과와 Main 자체 리뷰로의 대체는 세지 않는다.
- 재리뷰는 수정한 변경과 그 영향 범위를 대상으로 한다.
- 재개 시 PR·사이클 상태·세션에서 기존 실행과 결과를 확인한다. 결과를 확보하지 못하면 같은 회차를 반복 호출하지 않고 아래 대체 규칙(Main 자체 리뷰 포함)을 따르며, 필요하면 사용자 결정을 받는다.
- 2회를 채운 뒤에는 추가 독립 리뷰 없이 경미한 사항을 후속 개선으로 분리한다. 머지 차단 결함은 Main이 수정하고 필수 검증으로 확인하며, 해소하지 못하면 보고하고 중단한다.
- 사용자가 요청한 추가 리뷰는 제한과 별개로 수행한다. 횟수 제한은 필수 검증·머지 조건을 완화하지 않으며, 공급자 실패 시 대체 규칙은 그대로 적용한다.

## 공급자 선택과 대체

Reviewer를 호출할 때마다 공급자 선택 직전에 `node <설치본 루트>/tools/agents/read-agent-config.mjs`로 최신 [사용자 설정](user-config.md)을 읽는다. 같은 세션에서도 이전 호출의 설정을 재사용하지 않는다. 파일이나 `agents.reviewer`가 없으면 `native`다. 명시한 일회성 요청이 설정보다 우선한다. 설정 오류는 공급자 실행 실패와 구분하고, 명시된 공급자가 있으면 관련 없는 잘못된 설정의 모델·추론 값 없이 진행할 수 있다.

- `native`, 또는 Main과 같은 공급자는 현재 호스트의 기본 서브에이전트(Codex의 서브에이전트, Claude Code의 Agent 도구)를 사용한다. 전용 Reviewer 등록은 없다. 서브에이전트 프롬프트에 [역할 문서](agent-roles/reviewer.md)와 [Code Review](../.agents/skills/engineering/code-review/SKILL.md)의 설치본 절대 경로, 검토 대상 절대 경로, 기준·검토 SHA, 수용 조건, 유효한 증거, 직접 수정·외부 변경·추가 위임 없이 결과만 반환한다는 조건을 전달한다.
- 설정에서 선택한 교차 호출이 실패하면 네이티브 Reviewer로 대체한다. 독립 결과를 확보하지 못하면 Main이 Code Review로 자체 리뷰하고 실제 경로와 대체 사유를 적는다. 사용자가 특정 결과·공급자를 필수로 지정했다면 호출 실패와 사용자 결정을 기록한다.
- 독립 호출 실패 자체는 머지 차단 조건으로 삼지 않는다. 실제 결함, 필수 검증·사용자 승인·저장소 보호와 사람 리뷰는 각각 판정한다.

## 실행 환경과 결과

네이티브 서브에이전트는 호스트 기본 권한·승인·MCP를 상속하며 읽기 전용이나 추가 위임 금지를 도구로 강제하지 않는다. 격리는 역할 지침과 Main의 전달 범위에 의존하므로 Main은 서브에이전트가 변경한 파일이 없는지 `git status`로 확인한다. 저장소 밖 변경·`.gitignore` 대상·외부 서비스 쓰기는 `git status`로 탐지되지 않으므로, 외부 쓰기 권한이 열린 환경에서 강제 격리가 필요하면 교차 호출을 사용한다.

교차 호출은 `node <설치본 루트>/tools/agents/run-reviewer.mjs`에 UTF-8 JSON을 표준 입력으로 전달한다. PowerShell 7의 파이프는 UTF-8 기본값을 사용한다. Windows PowerShell 5.1에서는 그 파이프의 `$OutputEncoding`을 UTF-8로 설정한다.

| JSON 필드 | 값 |
| --- | --- |
| `config` | 선택하고 검증한 `{provider:"codex" \| "claude", model?, effort?}` |
| `project`, `baseSha`, `headSha` | 대상 절대 경로와 검토 기준 및 대상의 전체 커밋 SHA |
| `prompt` | 검토 질문, 필요한 diff·근거, 허용 범위 |
| `executable` | 확인한 실제 CLI 절대 경로(선택) |
| `windowsMxc` | Windows 교차 Codex 전용. 생략 시 MXC 우선 선택, `true`는 MXC 명시, `false`는 기존 기본 샌드박스 경로 |
| `includeUsage` | 계측이 필요한 교차 리뷰의 요청 JSON에서 `true`. 종료 결과의 `usage`를 집계에 사용한다. 회차 런처는 실행 시 `--usage`를 붙인다. 실패 경로와 누락 값은 미확인으로 분리한다. |

런처는 네이티브 실행 파일에 인자 배열과 표준 입력을 직접 전달한다. Windows에서 npm 래퍼(`codex.cmd`)만 PATH에 있으면 그 폴더의 npm 패키지 안에서 네이티브 `codex.exe`를 찾아 `--version`으로 확인한다. 래퍼는 실행하지 않고 홈 디렉터리는 검색하지 않으며 못 찾으면 신뢰한 실제 `.exe` 경로를 지정한다. 상위 실행 환경이 Main의 CLI 파일 접근 또는 실행을 제한하면 설치 출처와 실제 실행 파일의 절대 경로를 확인하고, 같은 런처와 인자에 대해 호스트의 공식 권한 승인 절차를 사용한다. 이 승인은 Main이 런처를 시작하기 위한 것이며 Reviewer 세션에는 기존 격리와 승인 차단을 그대로 적용한다. 사용자가 거절했거나 호스트가 승인을 제공할 수 없으면 다른 경로로 권한을 우회하지 않고 공급자 대체 규칙을 따른다.

Windows 교차 Codex의 자동 선택은 Codex CLI의 `prefer_mxc` 기능에 맡긴다. CLI가 세션 시작 전에 호스트 지원 여부와 관리 정책을 평가해 MXC 또는 기존 샌드박스를 선택한다. 기능을 지원하지 않는 CLI에서 운영자가 기존 경로의 사용 가능성을 확인했다면 `windowsMxc: false`를 명시할 수 있다. `exec --json`의 종료 코드와 오류 이벤트만으로는 MXC 초기화·호환성 실패를 신뢰성 있게 구분할 수 없어 런처는 실패한 세션을 자동 재호출하지 않는다. 결과 실패, 격리 확인 실패, 권한 거절, 중단 또는 상태 불명에는 기존 공급자 대체 규칙을 적용한다. [Codex의 MXC 선택 기준](https://github.com/openai/codex/blob/rust-v0.175.0/codex-rs/mxc-sandbox/README.md#selection-and-rollout)

Reviewer는 프롬프트의 경로로 역할 문서, Code Review Skill, 필요한 Engineering Knowledge·관례와 대상 코드를 직접 읽는다. 런처는 읽기를 사전에 검사하거나 사후에 증명하지 않는다. 모델의 자기 보고와 구조화 출력은 읽기 보증이 아니므로 Main이 결과의 구체적 근거(파일·위치·재현 가능한 지적)와 Reviewer가 밝힌 읽지 못한 자료로 검토 범위를 판단한다. 근거가 부족하거나 읽기가 막혀 전달한 diff만 본 결과는 정상 독립 리뷰로 인정하지 않고 위 대체 규칙을 따르며, 읽기 접근이 안 되는 환경의 제약은 그대로 보고한다. 교차 호출은 설치본에서 시작하고 Codex의 프로젝트 문서 로딩(`project_doc_max_bytes=0`)을 끄며 Git 메타데이터가 없어도 동작하도록 Codex에 `--skip-git-repo-check`를 전달한다. 교차 Claude는 실행 모드·관리 설정·MCP를 같은 세션에서 확인한 뒤 자료를 전달하고, 읽기 도구로 공통 역할을 적용한다. Bash·Skill 실행 대신 필요한 Git diff는 Main이 제공한다. 교차 Codex는 어떤 샌드박스를 선택하든 활성 MCP를 비활성화한 뒤 재조회하고 읽기 전용 샌드박스와 승인 차단(`approval_policy=never`)으로 실행한다. 세션의 제한을 확인할 수 없으면 해당 경로는 실패로 처리한다. [Claude CLI 권한](https://code.claude.com/docs/en/cli-reference) · [Codex 네이티브 권한](https://learn.chatgpt.com/docs/agent-configuration/subagents)

종료 후 표준 출력의 결과 JSON 한 개와 종료 코드를 읽는다. 성공 결과에는 공급자·실행 경로·범위 SHA·확인된 모델 또는 `null`·리뷰가 들어 있다. Codex 결과의 `sandbox`는 요청 방식이며 `auto`는 Windows에서 MXC 우선 선택을 요청했고 실제 백엔드는 미확인이라는 뜻이다. `effortRequested`는 CLI에 전달한 값이며 `effortApplied: null`은 실제 적용 미확인이다. 실패에는 민감한 원문을 제외한 단계와 사유가 들어 있다. Main은 실제 리뷰의 근거와 판별력을 확인하고 대체 여부, 검토 버전과 독립 리뷰 회차를 PR에 남긴다.
