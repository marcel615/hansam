# 회차 상태와 인계

상태는 대상 저장소의 기본 worktree에 있는 `.hansam-cycle/project-cycle.json`과 배타 잠금으로 관리한다. 생성 전에 대상의 로컬 Git 제외(`git rev-parse --git-path info/exclude`)에 `/.hansam-cycle/`을 등록하고 추적 파일이 없는지 확인한다. 연결 worktree는 Git 공통 디렉터리로 같은 상태를 찾는다.

`node <이 Skill의 scripts/cycle-state.mjs 절대 경로> <실제 작업 worktree 루트> <명령>`을 사용한다. 스크립트는 읽은 설치본의 것을 쓰고 설치본에는 쓰지 않는다. 표의 JSON은 UTF-8 표준 입력으로 전달한다.

| 명령 | 입력과 결과 |
| --- | --- |
| `status` | 상태, 설치본의 `installedRelease`, 토큰을 제외한 잠금 소유자·지문을 조회한다. |
| `start <sessionId>` | `{version:1, runId, requested, completed:0, stage:"selection"}`을 전달한다. 설치본의 릴리스를 `hansamRelease`로 기록한다. |
| `resume <sessionId> <runId>` | 기존 미완료 실행과 소유 잠금을 얻는다. |
| `dispatch <token>` | `{evidence, roundLaunch?}`를 전달한다. 설치본·진입 Skill·워크플로 경로, 상태를 소유하는 `project`, 실행할 `worktree`, `release`를 담은 일회성 인계와 프롬프트를 반환한다. 인계에는 `dispatch`를 실행한 worktree가 실행 worktree로 저장된다. |
| `dispatch-and-release <token>` | `dispatch`와 같은 입력으로 인계를 저장한 뒤 같은 토큰으로 잠금을 해제하고, 둘 다 성공할 때만 `dispatch`와 같은 인계를 반환한다. `pr-flow.active`가 있거나 `pendingOperation`이 남아 있으면 거절한다. 단독 `dispatch`·`release`는 그대로 사용할 수 있다. |
| `claim <sessionId> <runId> <dispatchId>` | 새 회차의 실제 세션 ID로 현재 인계를 소비하고 잠금을 얻는다. 인계한 실행 worktree에서 실행한 경우에만 수락한다. 성공하면 `{ lock, state }`를 반환하며 이후 `save`·`release`에 쓸 토큰은 `lock.token`이다. |
| `save <token>` | 상태 변경을 담은 JSON 패치를 저장한다. |
| `release <token>` | 현재 소유 잠금을 해제한다. |
| `recover <sessionId> <fingerprint>` | 기존 소유자 종료와 안전한 인수를 확인한 뒤 관찰한 잠금 지문으로 인수한다. |

잠금 토큰은 확인된 소유 세션에서만 사용하고 출력·인계에 남기지 않는다. `start`·`resume`·`claim`은 성공하면 `{ lock, state }`를, `recover`는 `{ lock }`을 반환하며 토큰은 응답 최상위가 아니라 `lock.token`이다. `dispatch`·`dispatch-and-release`·`save`·`release`는 이 토큰을 인자로 받고 각각 인계 정보, 인계 정보(잠금 해제 완료), `{ state }`, `{ released: true }`를 반환한다. `status`는 토큰을 반환하지 않는다. 외부 변경 전 `pendingOperation`에 동작과 대상·기대 상태를 저장한다. 이후 실제 Jira·PR·Git 결과를 확인해 상태를 갱신한다. 불명확한 푸시·등록·전환·머지·삭제는 실제 결과를 조회하기 전 반복하지 않는다.

**토큰 보관.** `start`·`resume`·`claim`·`recover`의 성공 응답은 화면에 표시하기 전에 소유 세션만 접근하는 기존 보관 위치에 잡아 둔다. 호출 사이에 셸 변수가 유지된다고 확인되지 않으면 세션 비공개 작업공간의 파일을 쓴다. 출력은 임시 파일로 받아 성공 종료, JSON 구조, `lock.token`과 실행 소유를 확인한 뒤에만 보관 위치로 옮긴다. 검증에 실패한 응답으로 기존 보관값을 덮어쓰지 않는다. 마스킹한 표시는 보관값으로 쓰지 않는다. `dispatch-and-release`·`dispatch`·`save`·`release`와 PR 실행기의 `ownerToken`은 같은 위치의 같은 `lock.token` 필드를 읽어 쓴다. 압축에 대비한 작업 메모에는 값이 없는 보관 참조와 이 호출 규칙만 남기고 독립 워커 인계·공유 상태에는 보내지 않는다. 압축·재개 뒤에는 `status`로 현재 소유를 대조한 다음 같은 위치를 확인하고, 값이 없거나 거절되면 아래 복구 조건을 따른다. 잠금 파일이나 대화 로그에서 토큰을 꺼내거나 권한을 우회하지 않으며, 안전한 보관 위치를 확인할 수 없는 환경은 제약으로 보고한다.

성공 시 현재 후보·Task·PR의 실제 결과와 `pendingOperation: null`, `completed`의 정확한 1 증가, `stage: round-boundary`(다음 회차 있음) 또는 `complete`(전체 완료)를 한 번에 저장한다. Jira에 적격 Task가 없음을 확인하면 횟수를 유지하고 종료 근거와 `complete`를 저장한다. 대기 시 현재 대상, 단계, 이유와 다음 작업을 저장한다. 상태 저장과 잠금 해제 및 실제 실행 종료를 각각 확인한다. 수락한 회차의 `resume`과 `save`도 인계한 실행 worktree에서만 받는다.

## 전환과 복구

이미 시작한 구버전 실행·발행된 인계는 해당 회차를 시작한 코드와 완료 기준으로 마무리한다. 상태 CLI는 `hansamRelease`가 설치본의 릴리스와 다르면 상태를 진행시키는 `resume`·`claim`·`dispatch`·`dispatch-and-release`·`save`를 거절한다. `status`와 잠금을 다루는 `release`·`recover`는 허용한다. 갱신으로 버전이 바뀌었으면 시작 릴리스를 다시 설치해 마무리한다([릴리스](../../../../../docs/release.md#시작-버전-복구)). `hansamRelease`가 없는 기존 실행도 이를 시작한 이전 버전에서 마무리한다. 새 버전 전환은 해당 실행의 실제 완료·잠금 해제·미결 동작 해소를 확인한 뒤 한다. 사용자의 결정을 기다리는 구버전 실행·Epic·문서 인계가 있으면 보존하고 전환 조건을 알린다. 기존 상태 스키마·요청 횟수·완료 의미와 저장된 정보는 유지한다.

중단 후 실제 세션·위임과 외부 결과를 대조한다. 이미 수락한 회차는 가능한 경우 같은 세션으로 재개한다. 이전 프로세스가 종료된 뒤에만 잠금 인수 또는 같은 회차 재인계를 한다. 대기 중인 인계를 교체할 때는 기존 실행이 시작되지 않았거나 종료됐음을 확인한다. 늦게 도착한 이전 인계는 `claim`에서 거절된다. 소유자·버전·미결 결과가 불명확하거나 상태가 손상됐으면 원본과 임시 파일을 보존하고 해당 변경을 보류한다.

`dispatch-and-release`는 인계 저장과 해제를 순서대로 실행할 뿐 원자적 트랜잭션이 아니다. 저장 전 오류는 기존 상태와 잠금이 그대로다. 저장 후 해제가 실패하면 인계는 저장되고 잠금이 남으며 실행 가능한 인계 JSON 대신 토큰 없는 진단만 출력한다. 마지막 단계인 `pr-flow.active` 제거가 실패해도 같은 방식으로 비성공이며, 인계 저장·잠금 해제는 이미 끝났고 표시가 남아 있다는 진단을 출력한다. 앞 단계 오류가 있으면 그 오류를 보존하고 표시 제거 실패를 덧붙인다. 이 경우와 출력 유실 때는 워커를 시작하거나 인계를 다시 발행하지 않고 `status`·기존 근거로 실행·인계·소유와 실제 워커의 시작·수락을 대조한다. 같은 살아 있는 소유자는 보유 토큰으로 `release`하고, 소유자 종료가 확인된 경우에만 지문으로 `recover`한다. 유효한 원래 인계는 재사용하고, 확보할 수 없으면 시작·수락이 없음을 확인한 뒤 재발행한다. 오래되었거나 중복된 `claim`은 배타 `claim`이 판정한다. 롤백·자동 인수·잠금 강제 삭제를 하지 않는다.

[PR 실행기](../../../../../docs/pr-flow.md)가 활성이거나 `pr-flow.active`가 남았거나 `pendingOperation`이 해소되지 않았으면 `dispatch-and-release`는 인계와 해제를 하지 않는다. 같은 표시로 PR 실행과 직렬화되어 둘 사이에 다른 회차가 외부 변경을 시작할 수 없다. 외부 결과를 `reconcile`·기존 복구로 대조해 해소한 뒤 다시 실행한다. 단독 `dispatch`·`release`·`recover`의 계약은 그대로이며 중단 복구에 쓸 수 있다. 다만 같은 소유자의 명령 직렬 실행을 전제로 하므로 활성 PR 실행기와 그 하위 명령의 종료를 확인하기 전에는 진행하지 않는다. 남은 `pr-flow.active`와 미결 작업은 종료와 외부 결과를 확인한 뒤 [PR 실행기](../../../../../docs/pr-flow.md)의 기존 복구 기준으로 정리하고 `reconcile`로 해소한다. 인수 직후 상태와 잠금의 실행이 다르면 소유와 실제 종료를 재확인하고 상태를 초기화하지 않는다.

`link`의 `EPERM`·`EACCES`는 Windows 하드링크 권한을 확인한다. 같은 환경에서 확인된 정상 승인 경로가 있으면 해당 상태 명령에 적용하고, 승인할 수 없으면 대기한다.
