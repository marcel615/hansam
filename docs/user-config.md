# 사용자 설정

사용자 설정은 모든 프로젝트에 공통인 `~/.hansam/config.yaml` 한 파일이다. 설치본이나 대상 프로젝트에는 두지 않는다. 파일이 없으면 모든 값이 기본이다. 직접 편집해도 되고 `/hansam`(Claude Code)·`$hansam`(Codex)으로 조회·변경·초기화를 요청해도 된다.

```yaml
agents:
  reviewer: native  # native, codex, claude. 생략하면 native
  # 모델과 추론 강도를 지정하려면 reviewer를 매핑으로 작성한다.
  # reviewer:
  #   provider: claude
  #   model: sonnet
  #   effort: high
```

| 항목 | 의미 |
| --- | --- |
| `agents.reviewer` | 독립 Reviewer의 공급자. `native`는 현재 호스트의 기본 서브에이전트, `codex`·`claude`는 [교차 CLI 호출](agent-operation.md)이다. |
| `provider`·`model`·`effort` | 교차 CLI에만 지정한다. 공급자가 모르는 값은 거절하며 다른 공급자의 모델·강도를 물려받지 않는다. |

- 조회·검증: `node <설치본 루트>/tools/agents/read-agent-config.mjs [설정 파일]`. 파일 없음은 `native`, 잘못된 값은 설정 오류다.
- 변경: 사용자가 요청한 항목만 수정하고 위 명령으로 검증한 뒤 적용한다. 실패하면 수정 전 내용으로 되돌린다. 초기화는 `agents.reviewer` 항목을 지운다.
- 명시한 일회성 요청(예: "이번 리뷰는 Codex로")은 설정보다 우선하며 설정 파일을 바꾸지 않는다.
- 이전 버전의 `projects.local.yaml`에서 옮길 때는 `agents.reviewer`만 복사한다. 프로젝트 이름·경로 등록은 사용하지 않는다.
