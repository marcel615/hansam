# 회차 PR 실행

`node <설치본>/tools/cycle/pr-flow.mjs <worktree 절대 경로> <mode> <action> <owner/repo> <base> <head>`를 사용한다. `apply`·`wait`·`reconcile`은 뒤에 `<gh 계정> <공개 범위> <기대 base SHA> <기대 head SHA>`를 붙인다. `apply create`는 제목·본문 배열의 UTF-8 JSON을 SHA-256으로 해시한 값도 명령 인자에 붙이고, `title, body` 원문을 stdin JSON으로 보낸다. 본문 작성과 함께 해시를 구하거나 `inspect create`의 `content`를 쓴다.

| 모드 | 사용 시점 |
| --- | --- |
| `inspect` | 승인할 대상이나 기대값이 아직 없을 때 읽기 전용 계획을 조회한다. 생성을 계획할 때만 stdin에 `title, body`를 보낸다. |
| `apply` | 확인된 행위만 개별 승인 경로에서 실행한다. stdin의 `runId, ownerToken`은 기존 상태 소유권용이다. 계획을 확인했다면 이미 받은 `fingerprint`도 전달할 수 있다. 대상 확인, 미결 저장, 실행, 결과 대조와 미결 해소를 한 호출에 한다. |
| `wait merge` | 필수 CI를 한 번의 도구 실행으로 기다린다. stdin의 `waitSeconds`는 0~3600초(기본 900)다. 호스트의 백그라운드 완료 알림으로 이어간다. 검사 없음, 미실행, 진행, 실패, 통과, 조회 불가, 대상 변경과 검사·로그 링크를 반환한다. |
| `reconcile` | `unknown` 또는 중단으로 기존 미결을 먼저 확인할 때 사용한다. 같은 행위·원래 기대 SHA와 stdin의 기존 소유권을 전달한다. 외부 쓰기를 재실행하지 않는다. |

쓰기 행위는 `push`(신규 ref), `create`, `sync-base`, `delete-remote`, `delete-local`이다. `merge`는 확인·대기만 지원한다. [Task Development](../.agents/skills/lifecycle/task-development/SKILL.md)의 승인·머지 조건과 [상태 CLI](../.agents/skills/lifecycle/development-cycle/references/cycle-state.md)의 복구 규칙을 적용한다. 호스트 승인에 행위와 실제 대상을 표시할 수 없는 경로에서는 기존 절차로 돌린다. 지문은 대상 확인에 사용하며 승인은 호스트가 확인한다.

GitHub.com의 동일한 단일 HTTPS fetch/push origin과 호스트 PATH의 인증된 gh가 필요하다. 도구가 확인하는 계정은 gh 계정이다. Git 푸시에는 기존 Git 자격 증명이 적용된다. 기존 PR 갱신이나 지원되지 않는 전송은 호스트 경로를 이용한다. 직접 머지 API는 기대 base를 원자적으로 비교할 수 없어 쓰기를 보류한다. 정리는 실제 병합 반영·깨끗한 작업 트리와 기대 ref를 확인하며, 필요한 base 객체는 도구 안에서 가져온다.

소유자·상태를 보호하기 위해 같은 회차에서 이 도구를 직렬로 호출한다. 비정상 중단 시 `pr-flow.active`가 남을 수 있다. 해당 PID와 하위 명령의 종료를 확인하고 외부 결과를 대조한 뒤 기존 복구 절차에서 그 표시만 정리한다. 불명확한 결과를 새 요청으로 반복하지 않는다.
