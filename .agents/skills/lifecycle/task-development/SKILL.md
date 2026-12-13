---
name: task-development
description: 승인된 개발 Task를 착수·재개하고 구현, 검증, 독립 리뷰, PR 및 실제 머지 후 마무리를 수행한다.
disable-model-invocation: true
---

# Task 개발

먼저 [Hansam 공통 규칙](../../hansam/SKILL.md)을 적용한다.

## 착수와 재개

- [프로젝트 연결](../../../../docs/project-connection.md)과 [Jira 운영](../../../../docs/providers/jira.md)으로 구현 Task·승인·Ready·선행 작업·작업 소유권을 확인한다.
- 확정한 Task의 본문, [해당 후보 모두의 상세 기획과 필요한 공통 개발·기획 기준](../../../../docs/providers/confluence.md#후보와-연결-기획), 관련 기존 [공식 요구사항·계약](../../../../docs/project-connection.md#작업-기준)을 읽는다. 이미 확인한 자료를 재사용한다. [Design](../../engineering/design/SKILL.md)을 직접 읽고 요구사항·수용 조건을 구체화한다.
- 최신 기준 SHA에서 설정된 `branch_prefix`와 Jira 키를 포함하는 작업 브랜치를 만든다. 원격 기본·작업 기준 브랜치, `protected_branches`와 저장소 보호 규칙의 대상에는 직접 변경을 커밋하지 않는다.
- 중단 후에는 기존 세션, Jira·Git·PR과 해당되는 [사이클 상태](../development-cycle/references/cycle-state.md)를 대조하고, 확인한 단계와 남은 작업에 [공통 재독 규칙](../../hansam/SKILL.md#진입과-경로)을 적용한다. 실제 소유와 외부 결과가 불명확하면 해당 쓰기만 보류하고 확인된 범위부터 이어간다.

## 구현

- 코드 작성·수정, 리팩터링, 새 실행 경로 구축에 착수하기 전에 [Implementation](../../engineering/implementation/SKILL.md)을 직접 읽고 적용한다.
- 공식 계약 변경은 확인한 원본과 SHA, 기존 소비자·데이터의 호환성, 변경 승인 및 검증을 같은 Task에서 관리한다. 구현을 수반하면 같은 PR에서 업데이트한다. 공식 원본 자체의 변경이 수용 조건이면 변경과 영향 확인을 해당 PR에 담는다. 공식 명세 파일을 생성·이동·삭제하면 [작업 기준](../../../../docs/project-connection.md#작업-기준)의 `hansam.yaml` 경로를 함께 맞춘다.
- 오류·회귀·간헐적 문제의 원인 조사에 착수하기 전에 [Debugging](../../engineering/debugging/SKILL.md)을 직접 읽고 적용한다.

## 검증·리뷰·PR

검증한 버전, 조건별 실제 관찰과 원본 참조는 [실행 증거](../../engineering/verification/references/runtime-evidence.md)에 따라 남긴다. PR과 회차 상태를 함께 확인할 때는 지원되는 환경에서 [PR 실행 도구](../../../../docs/pr-flow.md)를 사용한다. 도구의 대상이나 권한 확인이 부족하면 기존 호스트 절차에서 이어간다.

- 검증에 착수하기 전에 [Verification](../../engineering/verification/SKILL.md)을 직접 읽고 적용해 PR 게시 전에 수용 조건을 판정한다. PR 게시 전 [독립 Reviewer](../../../../docs/agent-operation.md)를 호출하고 기준·검토 head, 범위·계약과 기존 증거를 제공한다. Main은 리뷰 근거를 확인해 수정하고 영향받은 증거를 갱신하며, 수정했으면 재리뷰 1회를 [호출 횟수 기준](../../../../docs/agent-operation.md#호출-횟수) 안에서 호출한다. 독립 리뷰를 확보하지 못한 경우 운영 문서의 대체를 적용하고 PR에 기록한다.
- Task당 검토 가능한 PR 하나를 확인된 원격·기준 브랜치에 게시한다. 이미 열린 PR, 게시 권한과 공개 범위를 확인하고 검증한 커밋·파일만 푸시한다. PR의 기존 양식을 사용해 검증 결과, 리뷰 근거, 미확인 항목의 이유·영향·후속 확인을 남긴다. Jira와 PR을 서로 연결하고 실제 상태를 확인한다. 검증 이미지 등은 지원되는 PR 증거 경로를 사용한다.
- 최신 head의 필수 검사·사람 리뷰·보호 조건과 수용 조건을 확인한다. CI 진행 중에는 알림이나 `gh pr checks --watch`를 사용하고 같은 head에서 재확인한다. head 또는 기준이 움직이면 영향 범위를 다시 검증하고, 독립 재리뷰는 같은 호출 횟수 기준에 남은 횟수가 있을 때만 호출한다. 남지 않았으면 Main 자체 리뷰로 확인한다.

## 머지와 완료

- 머지는 사용자 승인 또는 유효한 [사이클 위임](../development-cycle/SKILL.md#실행-범위), 필수 검증·체크·승인, 해결된 결함·충돌, 브랜치 보호 조건과 확인한 최신 head SHA를 조건으로 하는 실행 경로가 모두 필요하다. 확인 뒤 head가 달라지면 다시 판정한다. GitHub auto-merge는 사용하지 않는다.
- 실제 머지·기준 브랜치·수용 조건과 공식 계약 반영을 확인한 뒤 마무리 권한에 따라 해당 Jira Task를 완료하고 실제 상태를 재조회한다. 등록 Task의 상태 원본은 Jira이므로 [연결 후보](../../../../docs/providers/confluence.md#등록-task-상태)의 Confluence 상태는 갱신하지 않는다. 외부 변경 준비와 결과가 모호한 경우에도 기존 사이클 기록을 사용한다.
- 기준 브랜치 갱신은 안전한 fast-forward만 수행한다. 작업 브랜치 정리는 권한과 실제 반영을 확인한 뒤 한다. 로컬·원격 head가 머지한 PR의 head와 같고 보호 대상·미반영 변경·다른 worktree 사용이 없어야 한다. squash·rebase는 반영된 변경으로 확인하고 원격 삭제는 확인한 head를 조건으로 사용한다. 남은 정리나 범위 밖 후속 발견은 보고한다.
