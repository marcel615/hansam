# 배포와 릴리스

Hansam은 GitHub 저장소 하나에서 Claude Code와 Codex 플러그인으로 배포한다. 두 호스트는 같은 `.claude-plugin` 매니페스트와 `.agents/skills`를 읽는다. 호스트별 생성 트리와 별도 배포 시스템은 없다.

| 참조 | 역할 |
| --- | --- |
| `main` | 개발 원본. 미릴리스 변경을 포함하며 설치 경로가 아니다. |
| `release` | 정식 릴리스의 설치·갱신 채널. 검증된 릴리스 커밋으로만 이동한다. |
| `vX.Y.Z` 태그와 GitHub Release | 불변 버전 이력이자 복구 기준. `.claude-plugin/plugin.json`의 `version`과 같다. |

## 사용자 설치·갱신·삭제

두 호스트 모두 `release`를 참조로 지정한다. main을 지정하면 미릴리스 변경이 설치된다.

```text
claude plugin marketplace add marcel615/hansam#release
claude plugin install hansam@hansam
claude plugin marketplace update hansam && claude plugin update hansam@hansam

codex plugin marketplace add marcel615/hansam --ref release
codex plugin add hansam@hansam
codex plugin marketplace upgrade && codex plugin add hansam@hansam
```

자동 갱신 여부는 각 호스트의 마켓플레이스·플러그인 설정에서 사용자가 선택한다. 삭제는 `claude plugin uninstall hansam@hansam`, `codex plugin remove hansam@hansam`과 마켓플레이스 제거다. 호스트가 같은 파일을 읽으므로 Codex IDE 확장 등 CLI가 아닌 표면은 지원 범위에서 제외한다.

## 시작 버전 복구

진행 중인 사이클은 시작한 릴리스를 `hansamRelease`로 기록한다. 갱신으로 설치본이 바뀌면 상태 CLI가 상태를 진행시키는 `resume`·`claim`·`dispatch`·`save`를 거절한다. `status`(`installedRelease` 포함)와 잠금을 다루는 `release`·`recover`는 허용되며, `recover`로 잠금을 인수해도 이어서 진행하려면 시작 릴리스가 필요하다. 시작 릴리스로 되돌려 마무리한다.

```text
claude plugin marketplace remove hansam
claude plugin marketplace add marcel615/hansam#vX.Y.Z
claude plugin install hansam@hansam

codex plugin marketplace remove hansam
codex plugin marketplace add marcel615/hansam --ref vX.Y.Z
codex plugin add hansam@hansam
```

Claude Code는 이전 버전 캐시를 한동안 보존하고 Codex는 갱신 후 최신 버전만 보관하므로, 어느 쪽이든 시작 버전은 태그로 재설치한다. 사이클을 마친 뒤 `release`로 다시 추가한다. 시작 릴리스를 복구할 수 없으면 `pendingOperation`과 실제 Jira·PR·Git 결과를 확인하고 사용자 승인을 받아 대상 저장소 기본 worktree의 `.hansam-cycle/project-cycle.json`과 `project-cycle.lock`을 백업한 뒤 제거한다. `hansamRelease`가 없는 v2.0.0 이하의 실행도 같은 방식으로 이전 버전에서 마무리하거나 폐기한다.

## 릴리스 절차

릴리스는 사용자가 GitHub Actions의 **Release** 워크플로를 main에서 수동 실행하고 `version`에 `X.Y.Z`를 입력하는 것으로 승인한다. AI는 이 워크플로를 실행하지 않는다. main의 `plugin.json`은 릴리스 사이에 마지막 릴리스 버전이나 `-dev`를 가질 수 있고, 워크플로가 입력 버전으로 바꾼다. 버전 변경만을 위한 PR과 릴리스 뒤 `-dev` 전환은 없다.

워크플로([release.yml](../.github/workflows/release.yml), [release.mjs](../tools/release.mjs))는 다음 순서로 진행한다. 3단계 전에 실패하면 원격은 바뀌지 않는다.

1. main에서만 실행하고, 정상 `X.Y.Z` 형식이며 이미 쓴 태그와 이전 릴리스(`release`의 버전과 기존 `vX.Y.Z` 태그 중 최고 버전)보다 높은 버전만 받는다. `release`가 없으면 처음으로 만들고, 있으면 fast-forward로만 갱신한다.
2. `plugin.json`의 `version`만 입력 버전으로 바꾼 커밋을 만든다. 이 커밋에서 `node --test "tools/*.test.mjs" ".agents/skills/**/*.test.mjs"`와 `claude plugin validate --strict`를 실행한다.
3. 검증한 그 커밋을 `main`, `release`, `vX.Y.Z` 태그에 한 번의 원자적 push로 게시한다. 강제 push나 기존 태그 변경은 없고, 실행 중 main이 바뀌었거나 보호 규칙·태그 충돌이 있으면 셋 모두 게시되지 않는다. 같은 시점의 실행은 하나씩 순서대로 처리한다.
4. 같은 태그로 GitHub Release를 만든다.

main 푸시 권한은 `GITHUB_TOKEN`(`contents: write`)만 쓴다. main 보호 규칙이 이 push를 막으면 워크플로가 실패할 뿐이며, 규칙을 풀지 않는다. 보호 규칙에서 Actions의 예외를 허용할지는 저장소 관리자가 정한다.

### 실패와 복구

- 게시 전 실패(검증·버전·원자적 push 거절): 원격은 그대로다. 원인을 고치고 다시 실행한다.
- 게시 뒤 GitHub Release만 실패: `main`, `release`, 태그는 이미 게시됐다. 로그의 안내대로 `gh release create vX.Y.Z --verify-tag --generate-notes`만 실행한다. 워크플로 재실행은 태그가 있어 거절된다.
- 게시된 릴리스에 문제가 있으면 태그와 `release`를 되돌리지 말고 더 높은 버전을 새로 릴리스한다. `release`에 새 커밋을 올릴 때는 내용이 같은 핫픽스여도 `version`을 올린다. 상태 CLI의 릴리스 확인이 버전 문자열에 의존하기 때문이다.

### Actions가 확인하지 않는 범위

Actions는 자동 테스트와 Claude Code의 `plugin validate`만 실행한다. 두 호스트의 실제 인증·설치·갱신은 릴리스 직후 깨끗한 환경에서 위 설치·갱신 명령으로 사용자가 확인한다. 첫 정식 설치는 `release` 설치와 이전 릴리스에서의 갱신, 두 CLI의 플러그인 인식을 본다.

릴리스 이후의 main 변경은 다음 릴리스까지 설치본에 반영되지 않는다.
