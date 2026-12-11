# Hansam 개발 규칙

이 저장소는 Hansam 자체(진입 Skill, 공통 문서, 도구, 배포 메타)를 개발한다. 대상 프로젝트의 지침이 아니며, 배포되는 운영 지침은 [Hansam 진입 Skill](.agents/skills/hansam/SKILL.md)이다. 이 저장소의 작업에도 그 공통 규칙을 먼저 읽고 적용한다.

- 변경은 main에서 만든 작업 브랜치와 PR로 제안하고 머지는 사용자가 한다. 작업 브랜치와 worktree는 [프로젝트 연결 지침](docs/project-connection.md#작업-브랜치와-worktree)을 따른다. 정식 릴리스는 사용자가 [Release 워크플로](docs/release.md#릴리스-절차)를 실행하고 릴리스 PR을 머지하는 것이 승인이며, AI는 워크플로를 실행하거나 릴리스 PR을 머지하지 않고 `release` 브랜치·태그·GitHub Release를 직접 만들지 않는다.
- main의 미릴리스 변경이 설치본에 들어가지 않는다. 설치·갱신 경로(`release`)와 개발 원본(main)을 혼동하지 않는다.
- Skill·문서·도구는 설치본 루트를 읽기 전용으로 쓴다. 상태, 사용자 설정, 대상 프로젝트 변경, 외부 도구 설치를 설치본이나 이 저장소에 만들지 않는다.
- 도구와 문서를 바꾸면 `node --test "tools/*.test.mjs" ".agents/skills/**/*.test.mjs"`로 기존 테스트와 [배포 구성 검사](tools/package.test.mjs)를 실행한다. 내부 라이브러리는 [tools/vendor](tools/vendor)에 고정 버전으로 포함한다. 갱신은 `npm pack`으로 받은 tarball의 SHA-512를 레지스트리 integrity와 대조하고 `dist`·LICENSE를 교체한 뒤 [메타데이터](tools/vendor/yaml/package.json)의 version·resolved·integrity를 함께 고친다.
- Skill 호출 정책(`disable-model-invocation`, `agents/openai.yaml`)과 진입 Skill의 이름은 일반 사용 분리와 독립 회차 인계가 의존하는 계약이다. 변경하면 두 호스트에서 다시 확인한다.
