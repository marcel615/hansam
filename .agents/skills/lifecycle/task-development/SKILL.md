---
name: task-development
description: Jira Task의 착수, 구현, 검증, 리뷰, PR, 실제 머지 후 완료와 중단 복구를 관리한다. 특정 기술에 관계없이 작업 개발에 사용한다.
---

# Task 개발

[프로젝트 확인](../../../../docs/workflows/project-context.md)과 [Task 운영 절차](../../../../docs/workflows/development.md)를 적용한다. 새 작업, 재개, 마무리 중 요청된 범위를 수행한다.

- 한 Task의 수용 조건에 필요한 계약·구현·검증은 같은 브랜치와 PR에 모은다. 코드 변경은 [implementation](../../engineering/implementation/SKILL.md), 신규 프로젝트나 구성 요소 구축은 [project-bootstrap](../../engineering/project-bootstrap/SKILL.md)의 적용 기준을 따른다. Main이 작업에 필요한 Skill을 선택하고 위험도와 Task 운영 절차에 따라 검증과 독립 리뷰를 판단한다.
- 프로젝트의 `docs/current-task.md`에 실제 작업을 이어가는 데 필요한 설계·결정·검증·진행 상태를 남긴다. Jira·GitHub의 현재 상태와 최신 PR head는 서비스에서 확인한다.
- 승인과 검증, 필수 리뷰·머지 조건을 확인한다. 실제 머지 확인 후에만 완료 처리하며, 독립적인 프로젝트 개선점은 [개발 및 개선 기록](../development-feedback/SKILL.md)과 연결한다.
