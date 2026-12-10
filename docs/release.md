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

릴리스는 릴리스 PR의 머지로 승인한다. main은 보호 규칙을 유지하고, 워크플로([release.yml](../.github/workflows/release.yml), [release.mjs](../tools/release.mjs))는 `GITHUB_TOKEN`만 쓴다. AI는 워크플로를 실행하거나 릴리스 PR을 머지하지 않는다. 버전 변경만을 위한 별도 PR이나 릴리스 뒤 `-dev` 전환은 없고, 릴리스 사이의 main은 마지막 릴리스 버전을 가진다.

1. 사용자가 Actions의 **Release**를 main에서 수동 실행하고 `version`에 `X.Y.Z`를 입력한다. 정상 `X.Y.Z`이고 이미 쓴 태그가 아니며 `release`와 기존 `vX.Y.Z` 태그의 최고 버전보다 높은 버전만 받는다.
2. 워크플로가 `plugin.json`의 `version`만 바꾼 커밋을 `release-vX.Y.Z` 브랜치에 만들고, 테스트와 `claude plugin validate --strict`를 통과하면 `main` 대상 PR을 연다.
3. 사용자가 PR을 검토하고 머지한다(merge·squash·rebase 모두 가능).
4. 머지로 워크플로가 다시 실행된다. 머지된 main 커밋을 체크아웃해 같은 테스트·검증을 다시 하고, 출처(같은 저장소의 `release-v` 브랜치에서 머지된 PR), 변경 내용(매니페스트의 `version`만 변경, 브랜치의 버전과 일치), 버전 순서를 확인한다. 통과하면 `release`와 `vX.Y.Z` 태그를 그 커밋으로 한 번의 원자적 push로 옮기고 GitHub Release를 만든다. `release`가 없으면 처음으로 만들고, 있으면 fast-forward로만 갱신한다. 강제 push나 기존 태그 변경은 없다.

일반 PR의 머지나 버전 수정은 릴리스를 일으키지 않는다. 4단계의 조건 중 하나라도 어긋나면 아무것도 게시하지 않고 실패한다.

### 필요한 저장소 설정

워크플로가 PR을 열려면 Settings → Actions → General → Workflow permissions의 **Allow GitHub Actions to create and approve pull requests**가 켜져 있어야 한다. 끄고 쓰려면 2단계에서 생성된 `release-vX.Y.Z` 브랜치로 사용자가 직접 PR을 연다. main 보호 규칙은 바꾸지 않는다. 브랜치 이름이 `release` 브랜치와 겹치지 않도록 `release-v`로 시작한다.

### 실패와 복구

- 준비 단계(1~2) 실패: 원격 `release`·태그는 그대로다. 원인을 고치고 다시 실행한다. 브랜치가 이미 있으면 그 PR을 닫고 브랜치를 지운 뒤 다시 실행한다.
- 게시 단계(4) 실패: 머지된 커밋은 main에 있고 `release`·태그는 바뀌지 않았거나 함께 게시됐다. 실패한 실행에서 **Re-run failed jobs**를 누르면 같은 커밋으로 다시 검증하고 이어서 게시한다. 이미 게시된 태그가 같은 커밋이면 건너뛰고 GitHub Release만 만든다.
- 워크플로 자체의 수정이 필요하면 수정이 main에 반영된 뒤에도 이전 실행은 옛 정의로 돈다. 이때는 머지된 커밋 `<sha>`로 `git push --atomic origin <sha>:refs/heads/release <sha>:refs/tags/vX.Y.Z`와 `gh release create vX.Y.Z --verify-tag --generate-notes`를 직접 실행한다.
- 게시된 릴리스에 문제가 있으면 태그와 `release`를 되돌리지 말고 더 높은 버전을 새로 릴리스한다. `release`에 새 커밋을 올릴 때는 내용이 같은 핫픽스여도 `version`을 올린다. 상태 CLI의 릴리스 확인이 버전 문자열에 의존하기 때문이다.

### Actions가 확인하지 않는 범위

Actions는 자동 테스트와 Claude Code의 `plugin validate`만 실행한다. 두 호스트의 실제 인증·설치·갱신은 릴리스 직후 깨끗한 환경에서 위 설치·갱신 명령으로 사용자가 확인한다. 첫 정식 설치는 `release` 설치와 이전 릴리스에서의 갱신, 두 CLI의 플러그인 인식을 본다.

릴리스 이후의 main 변경은 다음 릴리스까지 설치본에 반영되지 않는다.
