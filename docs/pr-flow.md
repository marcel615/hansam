# 회차 PR 실행 도구

`node <설치본>/tools/cycle/pr-flow.mjs <작업 worktree 절대 경로> <inspect|apply|wait|reconcile>`에 UTF-8 JSON을 표준 입력으로 전달한다. 현재 회차의 승인·검증·리뷰는 [Task Development](../.agents/skills/lifecycle/task-development/SKILL.md), 저장과 인계는 [상태 CLI](../.agents/skills/lifecycle/development-cycle/references/cycle-state.md)를 따른다.

| 모드 | 입력과 결과 |
| --- | --- |
| `inspect` | `action, base, head`. PR 생성은 `title, body`도 전달한다. 인증된 계정·저장소·공개 범위·ref와 PR을 조회해 계획 지문을 반환한다. 필요하면 출처를 확인한 gh 절대 경로를 `ghPath`로 전달한다. |
| `apply` | 같은 요청과 관찰한 `fingerprint`, 검증한 `baseSha, headSha`, 현재 소유자의 `runId, ownerToken`. 승인된 행위 하나를 실행한다. 입력의 지문은 대상 일치를 확인한다. 사용자·환경 승인 자체는 기존 호스트에서 별도로 확인한다. |
| `wait` | `action: "merge"`와 검증한 `baseSha, headSha`. 필수 CI의 제한된 대기를 수행하고 base와 PR head를 다시 확인한다. 통과 응답은 머지 승인이 아니다. |
| `reconcile` | 같은 행위와 대상, `runId, ownerToken`. 실제 외부 결과를 조회해 현재 미결 동작이 확인된 경우에만 미결 기록을 해소한다. 외부 쓰기는 하지 않는다. |

지원 쓰기는 `push`(신규 작업 ref), `create`, `sync-base`, `delete-remote`, `delete-local`이다. `merge`는 확인과 대기에 사용한다. 쓰기마다 대상·권한·공개 범위·증거와 최신 base/head를 먼저 확인한다. Main은 민감값을 표시하거나 남기지 않는 기존 소유 세션에서 입력을 전달한다. 상태 저장과 외부 쓰기는 한 회차에서 직렬로 실행한다.

### 지원 범위

- GitHub.com의 동일 HTTPS fetch/push `origin`과 해당 저장소에 인증된 gh를 사용한다. Git HTTPS 푸시 계정도 확인한다. Git과 gh의 자격 증명은 이미 설정된 경로를 사용하며 도구가 공유를 가정하거나 직접 다루지 않는다. 브랜치와 저장소 설정을 확인할 수 없거나, 기존 PR을 갱신해야 하거나, 실제 계정·승인을 확인할 수 없으면 기존 경로로 진행한다.
- GitHub 직접 머지 API는 기대 head를 비교하지만 기대 base를 같은 요청에서 비교할 수 없다. 따라서 이 도구에서 머지 쓰기를 보류한다. 기존 호스트 절차에서 기대 head를 서버가 비교하는 직접 경로와 최신 base, 필수 검사·사람 리뷰·승인, 저장소 보호·해결 결함·계약 승인 조건을 확인한다. queue·auto-merge·보호 우회 경로는 사용하지 않는다. Hansam 자체 PR의 머지는 사용자에게 맡긴다.
- 정리 전에 이미 반영된 병합 커밋과 기대 ref를 확인한다. `sync-base`에는 로컬에서 확인된 원격 base 커밋과 깨끗한 base 작업 트리가 필요하다. 원격·로컬 삭제는 기대 head를 조건으로 한다. 로컬 정리 전 다른 worktree 사용을 다시 확인하고 해당 브랜치의 checkout을 동시에 시작하지 않는다.

### 결과 불명과 대체

`apply`는 기존 `pendingOperation`에 한 동작을 기록한다. `waiting` 또는 `unknown`이면 `reconcile`로 기존 결과를 먼저 확인한다. 결과가 모호하면 상태를 유지하고 Main이 원격 ref·PR·실제 병합을 대조한다. 미적용이 증명되면 현재 소유자가 기존 상태 CLI로 미결을 해소한 뒤 새 계획과 승인을 사용할 수 있다. 오류만 보고 다른 전송 경로로 반복하지 않는다. gh 미가용 시 기존 호스트 경로를 이용하고 그 경우에도 같은 승인·기대 SHA·복구 조건을 적용한다. Jira 전환과 Confluence 기록은 기존 MCP 경로에서 각각 확인한다.

같은 소유 세션에서 두 실행 프로세스가 상태를 덮어쓰는 일을 막기 위해 실행 동안 기존 상태 디렉터리에 `pr-flow.active`를 둔다. 비정상 중단으로 남은 표시에는 프로세스 ID가 기록된다. 소유자와 해당 실행 및 그 하위 명령의 종료를 확인하고 외부 결과를 대조한 뒤, 기존 복구 절차에서 표시 파일만 정리한다. 실행 여부가 불명확하면 유지한다. 회차 잠금과 토큰, 상태 스키마는 기존 상태 CLI가 관리한다.
