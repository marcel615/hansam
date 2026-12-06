# 에이전트 운영

Main이 요구사항 분석부터 구현·검증까지 책임진다. 독립적인 관점이나 병렬 조사가 결과를 바꿀 수 있고 사용자 지시와 실행 환경이 허용할 때 실행 환경의 서브 에이전트 기능(Codex, Claude Code)을 사용한다.

| 역할 | 호출 기준 |
| --- | --- |
| `investigator` | 여러 코드 경로나 기술 가설을 독립적으로 조사해 관찰 근거가 필요한 경우 |
| `reviewer` | 구현에 참여하지 않은 관점에서 설계·변경·검증 증거를 검토할 가치가 있는 경우 |

각 역할의 지침과 반환 기준은 [`agent-roles/`](agent-roles/investigator.md)의 공통 문서가 정의한다. `.codex/agents/`와 `.claude-plugin/agents/`에는 실행 환경별 설정만 두고 공통 문서를 읽고 따르도록 한다.

[Task 운영 절차](workflows/development.md#검증리뷰pr)의 필수 독립 리뷰는 구현에 참여하지 않은 Reviewer가 담당한다.

실행 환경의 기본 탐색 에이전트(Codex `explorer`, Claude Code `Explore`)는 범위가 좁은 코드 탐색에 활용할 수 있다. `investigator`는 코드·로그·공식 자료를 대조해 가설의 근거를 확인하고, `reviewer`는 검토 기준에 비춰 변경의 위험을 판단한다. Main이 구현과 승인된 외부 상태 변경을 담당한다.

## 위임과 결과

- 조사 질문 또는 검토 목적, Hansam 및 대상 저장소 경로, 적용 지침, 허용 범위·작업, 필요한 경우 기준·검토 SHA와 관련 증거를 전달한다. 독립 판단에 필요한 자료만 주고 Main의 잠정 결론은 필요한 경우에 공유한다.
- `investigator`와 `reviewer`는 부모가 사용할 수 있는 [Engineering·Technical Skill](../.agents/skills/README.md)에서 필요한 항목을 선택한다. 탐색 목록에 경로가 드러나지 않으면 Main이 해당 `SKILL.md` 경로를 전달한다.
- 서브 에이전트는 파일과 외부 상태를 읽기 전용으로 다루고 추가 위임을 하지 않는다. 이를 환경이 어디까지 강제하는지는 아래 실행 환경별 권한을 따른다.
- Main은 반환된 파일·줄·자료와 증거를 직접 대조하고, 상충하거나 미검증인 결과를 확인한 뒤 최종 판단과 검증에 반영한다.
- 쓰기 차단을 강제해야 하는 조사·검토는 읽기 전용으로 제한한 별도 세션에서 위임한다.

## 실행 환경별 설정과 권한

권한 모델은 환경마다 다르다. 같은 이름의 설정이라도 다른 환경에 적용된다고 가정하지 않는다.

### Codex

- 정의는 `.codex/agents/*.toml`이다. `[features]`가 앱·플러그인과 권한 요청 기능을 끈다.
- 위임 시 부모 턴의 활성 샌드박스와 승인 정책을 상속한다. `/permissions` 또는 앱의 권한 모드로 바꾼 런타임 권한도 적용된다. 역할 TOML의 `sandbox_mode`는 별도 쓰기 제한을 강제할 수 없다.
- 설정된 MCP 연결도 상속된다. 외부 변경 권한은 연결 계정과 서버 정책이 결정한다. 쓰기 차단을 강제해야 하면 읽기 전용 샌드박스와 읽기 권한만 가진 MCP 연결을 사용하는 별도 세션에서 위임한다.

[Codex 서브 에이전트 공식 문서](https://learn.chatgpt.com/docs/agent-configuration/subagents)

### Claude Code

- 정의는 `.claude-plugin/agents/*.md`이고 플러그인(`.claude-plugin/plugin.json`)이 `hansam:investigator`와 `hansam:reviewer`로 등록한다. Agent 도구의 `subagent_type`, `@agent-hansam:reviewer` 멘션 또는 `claude -p --plugin-dir <Hansam 루트> --agent hansam:reviewer`로 호출한다.
- 도구 범위는 프런트매터의 `tools` 허용 목록과 `disallowedTools`(Write, Edit, NotebookEdit)가 정한다. 허용 목록에 없는 도구는 쓸 수 없다. Agent 도구를 주지 않아 추가 위임은 할 수 없고, MCP 도구는 열거하지 않아 쓰지 않는다. 플러그인이 제공하는 에이전트는 `permissionMode`, `hooks`, `mcpServers` 설정이 무시되므로 이 값으로 권한을 정하지 않는다.
- Bash는 허용하므로 Bash를 통한 상태 변경은 도구 정의가 막지 못한다. 금지는 역할 지침과 세션의 권한·승인 설정에 의존한다. 강제가 필요하면 위의 별도 읽기 전용 세션을 쓴다.
- 서브 에이전트도 `AGENTS.md`를 읽고 Skill 도구로 Engineering·Technical Skill을 직접 호출한다.
