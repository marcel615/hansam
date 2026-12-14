# Unity 개발 관례

프로젝트 지침과 합리적인 기존 관례를 우선한다.

- 개발 착수 전에 설치된 Unity 공식 플러그인의 관련 Skill을 먼저 직접 읽고 적용한다. 플러그인이 없거나 추가 정보가 필요한 경우에만 사용 중인 Editor와 패키지 버전에 맞는 공식 문서를 참고한다. [Unity 공식 플러그인](https://github.com/Unity-Technologies/unity-agent-plugin) · [Unity 매뉴얼](https://docs.unity3d.com/Manual/UnityManual.html)
- 공식 Skill과 작업 특성에 따라 Unity CLI와 Unity Pipeline을 지원 범위에서 적극 활용한다. Editor 연동이 필요한 작업은 대상 프로젝트의 Editor가 닫혀 있으면 열고 가능한 한 실행 상태를 유지한다. Editor 연동이 필요 없는 문서 수정이나 조사에는 실행을 요구하지 않는다. [Unity CLI의 Editor·프로젝트 명령](https://docs.unity.com/en-us/unity-cli/reference/editor-project-commands) · [Unity Pipeline](https://docs.unity.com/en-us/unity-cli/unity-pipeline/unity-pipeline-package)
- 기존 게임 시스템과 에셋 구조를 재사용하고 씬·프리팹·에셋의 참조와 연결된 `.meta` 파일을 보존한다.
- 캐릭터·애니메이션·오디오·3D·이미지 에셋을 제작하거나 적용하면 [산출물 제작 기준](../artifacts/production.md)과 해당 영역 문서를 읽는다. Aseprite 원본은 Unity 공식 2D Aseprite Importer로 가져오고, 가져온 에셋은 Editor와 Play Mode에서 실제 적용을 확인한다.
- 게임플레이를 변경하면 가능할 때 실제 Play Mode에서 관련 씬과 플레이 경로를 실행하고 변경된 동작을 확인한다. 실행하지 못하면 검증 범위와 이유를 남긴다.
