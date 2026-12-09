# 독립 Reviewer 운영

개발 Task는 PR 전 구현에 참여하지 않은 Reviewer를 호출한다. Main은 기준·검토 SHA, 대상 저장소·수용 조건, 위험에 맞는 검토 범위와 유효한 실행 증거를 전달한다. [Reviewer 역할](agent-roles/reviewer.md)과 [Code Review](../.agents/skills/engineering/code-review/SKILL.md)를 적용하고, Main이 발견 사항과 실제 근거를 대조한다.

## 공급자 선택과 대체

Hansam 루트에서 `node tools/agents/read-agent-config.mjs [등록 파일]`로 [설정](../projects.example.yaml)을 읽는다. 기본 등록 파일은 `projects.local.yaml`이며 파일이나 `agents.reviewer`가 없으면 `native`다. 사용자 지정 공급자를 우선한다. 설정 오류는 공급자 실행 실패와 구분하고, 명시된 공급자가 있으면 관련 없는 잘못된 설정의 모델·추론 값 없이 진행할 수 있다.

- `native`, 또는 Main과 같은 공급자는 현재 환경의 Reviewer를 사용한다. Codex는 `reviewer`, Claude Code는 `hansam:reviewer`다.
- 설정에서 선택한 교차 호출이 실패하면 네이티브 Reviewer로 대체한다. 독립 결과를 확보하지 못하면 Main이 Code Review로 자체 리뷰하고 실제 경로와 대체 사유를 적는다. 사용자가 특정 결과·공급자를 필수로 지정했다면 호출 실패와 사용자 결정을 기록한다.
- 독립 호출 실패 자체는 머지 차단 조건으로 삼지 않는다. 실제 결함, 필수 검증·사용자 승인·저장소 보호와 사람 리뷰는 각각 판정한다.

## 실행 환경과 결과

Codex 네이티브 Reviewer는 부모 턴 권한·승인·MCP를 상속한다. 역할 지침으로 읽기 전용 범위와 추가 위임 금지를 전달한다. Claude Code 네이티브 Reviewer는 도구 허용 목록으로 파일 편집·MCP·추가 위임을 제한한다. Bash 읽기 전용 사용은 부모 환경의 실제 권한을 따르며 플러그인이 무시하는 권한 설정에 의존하지 않는다.

교차 호출은 `node tools/agents/run-reviewer.mjs`에 UTF-8 JSON을 표준 입력으로 전달한다. PowerShell 7의 파이프는 UTF-8 기본값을 사용한다. Windows PowerShell 5.1에서는 그 파이프의 `$OutputEncoding`을 UTF-8로 설정한다.

| JSON 필드 | 값 |
| --- | --- |
| `config` | 선택하고 검증한 `{provider:"codex" \| "claude", model?, effort?}` |
| `project`, `baseSha`, `headSha` | 대상 절대 경로와 검토 기준 및 대상의 전체 커밋 SHA |
| `prompt` | 검토 질문, 필요한 diff·근거, 허용 범위 |
| `executable`, `windowsMxc` | PATH에 없을 때 확인한 실제 CLI 절대 경로, Windows Codex의 검증된 MXC 사용 여부(선택) |

런처는 네이티브 실행 파일에 인자 배열과 표준 입력을 직접 전달한다. Windows 배치 래퍼 사용이 필요한 환경은 신뢰한 실제 `.exe` 경로를 지정한다. 교차 Claude는 실행 모드·관리 설정·MCP를 같은 세션에서 확인한 뒤 자료를 전달하고, 읽기 도구로 공통 역할을 적용한다. Bash·Skill 실행 대신 필요한 Git diff는 Main이 제공한다. 교차 Codex는 활성 MCP를 비활성화한 뒤 재조회하고 읽기 전용 샌드박스와 승인 차단 조건을 확인한다. 세션의 제한을 확인할 수 없으면 해당 경로는 실패로 처리한다. [Claude CLI 권한](https://code.claude.com/docs/en/cli-reference) · [Codex 네이티브 권한](https://learn.chatgpt.com/docs/agent-configuration/subagents)

종료 후 표준 출력의 결과 JSON 한 개와 종료 코드를 읽는다. 성공 결과에는 공급자·실행 경로·범위 SHA·확인된 모델 또는 `null`·리뷰가 들어 있다. `effortRequested`는 CLI에 전달한 값이며 `effortApplied: null`은 실제 적용 미확인이다. 실패에는 민감한 원문을 제외한 단계와 사유가 들어 있다. Main은 실제 리뷰의 근거와 판별력을 확인하고 대체 여부와 검토 버전을 PR에 남긴다.
