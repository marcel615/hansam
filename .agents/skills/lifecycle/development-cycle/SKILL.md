---
name: development-cycle
description: 명시적으로 요청한 프로젝트 개발 사이클에서 작업 선정을 조율하고 위임 범위의 회차 완료 및 재개를 관리한다.
---

# 개발 사이클

[개발 사이클 절차](../../../../docs/workflows/development-cycle.md)에서 위임, 상태·잠금·재개와 머지 조건을 확인한다.

- 상태 조회·착수·저장·대기·재개에는 [상태 CLI](scripts/cycle-state.mjs)를 사용한다. [명령과 복구 절차](../../../../docs/workflows/development-cycle.md#상태-cli)에 따라 검증한 프로젝트 worktree 루트를 전달한다.
- 여러 회차 요청과 그 재개는 [독립 세션 실행](../../../../docs/workflows/development-cycle.md#여러-회차의-독립-세션-실행)에 따라 최초 채팅이 순서를 관리한다. 지정 회차 인계 프롬프트를 받은 세션은 같은 문서의 독립 회차 실행 절차를 적용한다. 단일 회차는 요청받은 세션에서 실행한다. Claude Desktop은 단일 회차도 독립 세션으로 실행한다.
- [회차 진행](../../../../docs/workflows/development-cycle.md#회차-진행)에 따라 작업을 선정한다. 계약·개선 기록 Skill은 필요에 따라 활용하고 실제 개발·검증·리뷰·PR은 [Task 개발](../task-development/SKILL.md)로 수행한다.
- 한 회차는 Task 또는 Epic 하나의 실제 완료를 기준으로 센다. Epic은 필수 Task와 통합 검증까지 확인한다. 요청된 횟수를 채우거나 적합한 작업이 없으면 종료한다.
