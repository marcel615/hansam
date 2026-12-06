# Hansam Skill 구성

Main은 작업에 필요한 Skill을 선택하고 관련 지침만 읽는다. 기술 스택과 프로젝트 관례는 대상 코드베이스에서 확인한다.

| 배치 경로 | 책임 | 적용 기준 |
| --- | --- | --- |
| `engineering/<skill-name>/` | 요구사항, 설계, 구현, 디버깅, 리팩터링, 검증, 코드 리뷰, 품질 환경, 프로젝트 초기 구축 | 프로젝트 경로나 코드와 완료 조건으로 작업할 수 있는 범용 엔지니어링 |
| `technical/<skill-name>/` | Spring, React, Python, 데이터 분석, DB, 보안, 인프라 | 작업에 실제로 쓰이는 기술의 전문 지침 |
| [`lifecycle/<skill-name>/`](lifecycle/) | 작업 발굴·정제·개발, 계약·기획·개발 및 개선 기록, 사이클 | 이슈·PR·외부 도구와 연결된 개발 생명주기 작업 |

각 Skill의 `SKILL.md`에는 고유한 `name`, 적용 범위를 설명하는 `description`, 핵심 판단 기준을 둔다. 필요한 상세 지식은 `references/`, 실행 도구는 `scripts/`, 양식은 `assets/`에 둔다. 프로젝트 등록과 외부 관리 도구 설정은 해당 연동에 필요한 Lifecycle 작업에서 읽는다.

Technical Skill은 기술별 특성·위험과 확인할 동작을 제시한다. 검증 전략 수립, 검사 실행과 결과 판정은 Engineering의 [verification](engineering/verification/SKILL.md)을 적용한다.

Lifecycle은 [작업 발굴·정제·개발, 계약·기획·개발 및 개선 기록, 사이클](../../docs/prompts/quick.md)을 맡는다. 각 Skill은 독립적으로 선택할 수 있다. 기술별 구현·검증과 코드 리뷰는 Engineering·Technical Skill을 적용한다.

Codex는 [저장소 Skill 구성](https://learn.chatgpt.com/docs/build-skills#where-codex-loads-local-skills)과 [프로젝트 에이전트 설정](https://learn.chatgpt.com/docs/agent-configuration/subagents#custom-agents)을 사용하고, Claude Code는 [플러그인](../../README.md#claude-code에서-사용)으로 같은 Skill을 읽는다.
