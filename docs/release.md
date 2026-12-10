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

릴리스는 사용자 승인 후에만 한다. `release`에 새 커밋을 올릴 때는 내용이 같은 핫픽스여도 `version`을 반드시 올린다. 상태 CLI의 릴리스 확인이 버전 문자열에 의존하기 때문이다.

1. 작업 브랜치와 PR로 `plugin.json`의 `version`을 `X.Y.Z`로 올리고 변경 내용과 이전 안내를 README에 반영한 뒤 사용자 머지로 main에 반영한다.
2. 그 main 커밋에서 `node --test "tools/*.test.mjs" ".agents/skills/**/*.test.mjs"`, `claude plugin validate --strict`를 실행한다. 릴리스될 커밋과 같은 커밋을 가리키는 임시 브랜치를 마켓플레이스 참조로 지정해 깨끗한 두 CLI에서 설치·갱신을 확인하고 임시 브랜치를 지운다. 후보를 위해 파일을 바꾸지 않는다.
3. 같은 커밋에 `vX.Y.Z` 태그와 GitHub Release를 만들고 `release`를 그 커밋으로 이동한다. `release`의 `plugin.json` `version`, 태그와 GitHub Release의 버전이 같은지 확인한다.
4. 깨끗한 환경에서 `release` 설치와 이전 릴리스에서의 갱신을 다시 확인한다.
5. 별도 PR로 main의 `version`을 다음 개발 버전(`X.Y.(Z+1)-dev`)으로 되돌린다. 되돌리지 않으면 main 설치본과 `release` 설치본이 같은 버전 문자열을 갖는다.

릴리스 이후의 main 변경은 다음 릴리스까지 설치본에 반영되지 않는다.
