---
name: hansam
description: 사용자가 Hansam을 명시해 요청한 개발 작업과 Hansam 설정에 적용하는 공식 진입 Skill.
disable-model-invocation: true
---

# Hansam 공통 규칙

목표와 완료 조건을 확인하고 설계·구현·검증 방법을 작업의 위험에 맞게 선택한다. 적용되는 프로젝트 지침과 공식 계약, 실행 환경을 확인하고 사용자 변경과 기존 소비자의 보장을 보존한다. 코드 정리는 작업 목표에 필요한 범위로 제한한다. 내부 구현 순서는 자율적으로 정하고 독립적으로 완료할 가치나 실제 선행 조건이 있을 때만 작업을 나눈다.

## 진입과 경로

- 사용자가 Hansam을 명시해 요청한 작업(`/hansam:hansam …`, `$hansam:hansam …` 등)과 이 Skill을 읽도록 전달받은 독립 회차·교차 Reviewer에만 적용한다. 명시가 없는 일반 요청에는 적용하거나 개입하지 않는다. 같은 작업의 후속 요청에는 계속 적용한다.
- 컨텍스트 압축 또는 세션 재개 뒤에는 작업을 계속하기 전에 원래 요청·대상·승인 범위와 현재 단계·남은 작업을 확인한다. 이 Skill과 아래 적용 기준에 따라 현재 단계에서 수행할 작업의 Skill을 다시 직접 읽고, 다음 작업으로 넘어갈 때는 그 작업에 해당하는 Skill을 착수 전에 읽는다. 자동 복원된 공통 규칙이나 요약문은 개별 작업 Skill의 재독을 대신하지 않는다. 근거가 불명확하면 외부 쓰기와 회차 진행을 보류한다.
- 설치본 루트는 이 파일에서 `../../../`다. 문서·Skill·도구를 읽고 실행하는 데만 쓰며 상태·설정·산출물을 쓰지 않는다. 개발 대상은 현재 작업 디렉터리의 Git 저장소·worktree다. 로컬 worktree 없는 Project Records 작업은 [프로젝트 연결](../../../docs/project-connection.md#작업-대상)을 따른다. 사용자 설정은 `~/.hansam/config.yaml`이다. 이 문서의 상대 경로는 설치본 루트 기준이며 도구는 `node <설치본 루트>/…`로 실행한다.
- 독립 회차와 교차 Reviewer처럼 새 세션에 작업을 넘길 때는 원래 요청과 승인 범위에 더해 이 Skill의 절대 경로를 전달한다.

## 작업별 Skill

사용자 목표와 작업 대상을 파악한 뒤 실제 수행하는 작업을 아래 표에 대조한다. 해당 작업에 착수하기 전에 적용할 Skill을 각각 직접 읽고 실제 계획·판단·검증에 반영한다. 구체적인 적용 방법과 판단 기준은 각 Skill을 따르고, 참고 문서는 작업에 관련된 부분을 읽는다.

최초 요청에 포함된 작업, 복합 작업의 하위 작업, 진행 중 새로 생긴 작업에 같은 기준을 적용한다. 상위 Lifecycle Skill은 하위 Engineering Skill의 적용을 대신하지 않는다. 같은 컨텍스트에서 이미 읽은 내용은 재사용한다.

| 실제 수행 작업 | 반드시 적용할 Skill |
| --- | --- |
| 요구사항·구조·인터페이스 설계 | [Design](../engineering/design/SKILL.md) |
| 구현·리팩터링·초기 구축 | [Implementation](../engineering/implementation/SKILL.md) |
| 오류·회귀·간헐적 문제의 원인 조사 | [Debugging](../engineering/debugging/SKILL.md) |
| 실제 검사와 수용 조건 판정 | [Verification](../engineering/verification/SKILL.md) |
| 변경·설계 리뷰 | [Code Review](../engineering/code-review/SKILL.md) |
| 지속적인 제약·검사·CI 구축 | [Quality Engineering](../engineering/quality-engineering/SKILL.md) |
| 승인된 Task의 구현부터 PR까지 | [Task Development](../lifecycle/task-development/SKILL.md) |
| 기획·결정·후보·개선 기록 반영 또는 지정 후보 Jira 등록 | [Project Records](../lifecycle/project-records/SKILL.md) |
| 개발 사이클 시작·재개 | [Development Cycle](../lifecycle/development-cycle/SKILL.md) |

## 설정

[사용자 설정](../../../docs/user-config.md)에서 Reviewer 공급자를 조회·변경·초기화한다. 변경은 사용자 요청 범위에서 `~/.hansam/config.yaml`의 `agents.reviewer`만 수정하고 `node <설치본 루트>/tools/agents/read-agent-config.mjs`로 검증한 뒤 적용한다. 검증에 실패하면 수정 전 내용을 복원한다. 파일이 없으면 `native`이며, 명시한 일회성 요청이 설정보다 우선한다.

## 공통 기준

- 경로로 지정한 대상과 작업 기준은 [프로젝트 연결](../../../docs/project-connection.md)로 확인한다. 대상 프로젝트의 Git 루트에 `hansam.yaml`이 있으면 현재 작업에 필요한 설정을 확인하고 적용한다. 기술 선택은 대상 코드, 설정, 공식 문서와 실제 실행 버전을 기준으로 한다.
- 코드·실행 설정의 설계·구현·리뷰에서는 [Engineering Knowledge](../../../docs/engineering-knowledge.md)의 제목을 확인하고 해당 절을 적용한다. 대상 코드와 실행 설정으로 사용 기술과 버전을 확인하고 [기술별 개발 관례](../../../docs/conventions/)의 관련 절을 참고한다. 기술별 문서가 없으면 프로젝트 지침과 사용 버전의 공식 문서를 따른다.
- 대상 프로젝트의 명시적 지침·관례·기술 선택과 소비자가 의존하는 계약을 확인한다. 합리적인 관례와 선택을 신규 프로젝트 기본값보다 우선하고 소비자 호환성을 보존한다. 기존 지침이나 반복 패턴에서도 실제 결함을 판단하며, Engineering Knowledge와 기술별 판단·검증 기준은 기존 프로젝트에도 적용한다. 명시적 지침과 충돌하지 않고 현재 작업 범위에 속하는 실질적 문제는 아래 승인 기준에 따라 자율 개선한다. 명시적 지침의 문제와 범위 밖 문제는 근거와 영향을 붙여 개선을 제안하고, 지침 변경은 사용자와 협의한다.
- 중요한 요구사항, 비호환 계약, 주요 아키텍처, 보안·데이터·배포 결정과 복구하기 어려운 변경은 영향과 대안을 제시해 사용자 결정을 받는다. 외부 상태 변경과 머지는 명시 요청 또는 확인된 사이클 위임에 한정한다. 저장소 보호와 실행 환경의 권한을 지키고 비밀값을 출력하거나 기록하지 않는다.
- 수용 조건을 정상 진입점과 실제 관찰로 검증하고, 결과와 미확인 범위를 보고한다. 같은 버전·환경·입력·범위의 증거를 재사용한다. 브라우저 검증은 [격리·정리 기준](../../../docs/verification-tools.md#브라우저)을 적용한다.
- 개발 Task는 PR 게시 전에 구현에 참여하지 않은 [Reviewer](../../../docs/agent-operation.md)를 호출한다. 개발 Task 밖에서도 사용자가 독립 리뷰를 명시하면 같은 운영 절차를 적용한다. 일반 리뷰 요청에는 Code Review를 적용하며 독립 Reviewer 호출은 필수가 아니다. 독립 Reviewer를 호출하기 직전에 `read-agent-config.mjs`로 최신 사용자 설정을 읽고, 일회성 지정과 대체는 운영 문서를 따른다. 허용된 독립 경로를 모두 사용할 수 없으면 Main이 자체 리뷰하고 대체 사실을 밝힌다. 사용자가 지정한 필수 리뷰와 저장소의 필수 사람 리뷰·검사는 별도로 충족한다.
- 반복 문제는 원인과 강제 가능한 경계를 확인해 해결한다. 프로젝트 고유 규칙과 자동 검사는 승인된 작업 범위에서 해당 프로젝트에 반영한다. 실제 작업이나 근거 있는 연구에서 여러 프로젝트에 적용할 결함 예방 기준을 발견하면 근거와 확인 방법을 붙여 개선을 제안하고, Hansam 공통 지침·도구는 사용자 승인 후 변경한다.
