# 독립 Reviewer 운영

개발 Task는 PR 전 구현에 참여하지 않은 Reviewer를 호출한다. Main은 기준·검토 SHA, 대상 저장소·수용 조건, 위험에 맞는 검토 범위와 유효한 실행 증거를 전달한다. [Reviewer 역할](agent-roles/reviewer.md)과 [Code Review](../.agents/skills/engineering/code-review/SKILL.md)를 적용하고, Main이 발견 사항과 실제 근거를 대조한다.

## 공급자 선택과 대체

`node <설치본 루트>/tools/agents/read-agent-config.mjs`로 [사용자 설정](user-config.md)을 읽는다. 파일이나 `agents.reviewer`가 없으면 `native`다. 명시한 일회성 요청이 설정보다 우선한다. 설정 오류는 공급자 실행 실패와 구분하고, 명시된 공급자가 있으면 관련 없는 잘못된 설정의 모델·추론 값 없이 진행할 수 있다.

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
| `executable`, `windowsMxc` | 자동 탐색에 실패했을 때 확인한 실제 CLI 절대 경로, Windows Codex의 MXC 강제(`true`) 또는 기본 샌드박스 고정(`false`)(선택, 생략하면 자동 선택) |

런처는 네이티브 실행 파일에 인자 배열과 표준 입력을 직접 전달한다. Windows에서 npm 래퍼(`codex.cmd`)만 PATH에 있으면 그 폴더의 npm 패키지 안에서 네이티브 `codex.exe`를 찾아 `--version`으로 확인한다. 래퍼는 실행하지 않고 홈 디렉터리는 검색하지 않으며 못 찾으면 신뢰한 실제 `.exe` 경로를 지정한다. 교차 Codex는 모델 호출 전에 샌드박스에서 Reviewer와 같은 셸(Windows는 `pwsh.exe`, 시작되지 않으면 `powershell.exe`, POSIX는 `/bin/sh`)을 설치본 작업 디렉터리에서 시작해 역할 문서(상대 경로)와 대상 프로젝트(절대 경로)를 읽는지 확인한다. 이 확인은 사전 조건일 뿐 리뷰가 자료를 읽었다는 증거가 아니다. `windowsMxc`를 생략한 Windows에서는 기본 샌드박스를 먼저 확인하고 읽지 못할 때만 MXC로 같은 확인을 반복한다. 둘 다 실패하면 호출하지 않는다. 실행 뒤에는 모델의 자기 보고가 아니라 이벤트 스트림의 명령 실행 기록(`command_execution`, 종료 코드 0)으로 역할 문서와 대상 프로젝트를 실제로 읽었는지 판정한다. 둘 중 하나라도 확인되지 않으면 종료 코드 0과 `readProbe: passed`여도 `stage: evidence` 실패로 처리한다. Main이 전달한 diff만 본 잠정 결과는 완전한 리뷰가 아니므로 위 대체 규칙을 적용하며 모델 재호출이나 MXC 강제는 자동으로 하지 않는다. 성공 결과의 `sandbox`·`probeShell`·`readEvidence`(`roleRead`·`projectRead`·성공·거부 명령 수)로 실제 조건을 확인한다. 읽기 전용·MCP·승인 차단은 그대로다. 교차 호출은 설치본에서 시작하고 Codex의 프로젝트 문서 로딩(`project_doc_max_bytes=0`)을 끄며 Git 메타데이터가 없어도 동작하도록 Codex에 `--skip-git-repo-check`를 전달하되 읽기 전용 샌드박스는 유지한다. 교차 Claude는 실행 모드·관리 설정·MCP를 같은 세션에서 확인한 뒤 자료를 전달하고, 읽기 도구로 공통 역할을 적용한다. Bash·Skill 실행 대신 필요한 Git diff는 Main이 제공한다. 교차 Codex는 활성 MCP를 비활성화한 뒤 재조회하고 읽기 전용 샌드박스와 승인 차단 조건을 확인한다. 세션의 제한을 확인할 수 없으면 해당 경로는 실패로 처리한다. [Claude CLI 권한](https://code.claude.com/docs/en/cli-reference) · [Codex 네이티브 권한](https://learn.chatgpt.com/docs/agent-configuration/subagents)

종료 후 표준 출력의 결과 JSON 한 개와 종료 코드를 읽는다. 성공 결과에는 공급자·실행 경로·범위 SHA·확인된 모델 또는 `null`·리뷰가 들어 있다. `effortRequested`는 CLI에 전달한 값이며 `effortApplied: null`은 실제 적용 미확인이다. 실패에는 민감한 원문을 제외한 단계와 사유가 들어 있다. Main은 실제 리뷰의 근거와 판별력을 확인하고 대체 여부와 검토 버전을 PR에 남긴다.
