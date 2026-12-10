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

진행 중인 사이클은 시작한 릴리스를 `hansamRelease`로 기록한다. 갱신으로 설치본이 바뀌면 상태 CLI가 `resume`·`claim`·`dispatch`·`save`를 거절한다. 시작 릴리스로 되돌려 마무리한다.

```text
claude plugin marketplace remove hansam
claude plugin marketplace add marcel615/hansam#vX.Y.Z
claude plugin install hansam@hansam

codex plugin marketplace remove hansam
codex plugin marketplace add marcel615/hansam --ref vX.Y.Z
codex plugin add hansam@hansam
```

Claude Code는 이전 버전 캐시를 한동안 보존하고 Codex는 갱신 후 최신 버전만 보관하므로, 어느 쪽이든 시작 버전은 태그로 재설치한다. 사이클을 마친 뒤 `release`로 다시 추가한다.

## 릴리스 절차

릴리스는 사용자 승인 후에만 한다.

1. 작업 브랜치와 PR로 `plugin.json`의 `version`을 `X.Y.Z`로 올리고 변경 내용과 이전 안내를 README에 반영한 뒤 사용자 머지로 main에 반영한다.
2. 그 main 커밋에서 `node --test "tools/*.test.mjs" ".agents/skills/**/*.test.mjs"`, `claude plugin validate --strict`, 깨끗한 두 CLI에서 후보 설치를 확인한다. 후보는 `release`와 별도의 임시 브랜치를 마켓플레이스 참조로 지정해 시험하고 끝나면 지운다.
3. 같은 커밋에 `vX.Y.Z` 태그와 GitHub Release를 만들고 `release`를 그 커밋으로 이동한다. `release`의 `plugin.json` `version`, 태그와 GitHub Release의 버전이 같아야 한다.
4. 깨끗한 환경에서 `release` 설치와 이전 릴리스에서의 갱신을 다시 확인한다.

릴리스 이후의 main 변경은 다음 릴리스까지 설치본에 반영되지 않는다. 개발 중 main의 `version`은 `-dev` 접미사를 둔다.
