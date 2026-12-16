# 영상 제작 기준

코드 기반 영상, 텍스트·참조 이미지 기반 영상 생성, 편집·합성·후처리, 게임·앱·웹 서비스 시연 영상에 적용한다. 공통 기준은 [산출물 제작 기준](production.md)이다.

## 도구 선택

| 도구 | 용도와 조건 |
| --- | --- |
| [Remotion](https://www.remotion.dev/) | React·TypeScript 기반 영상 제작과 로컬 렌더링. 기존 이미지·데이터·애니메이션 역량을 결합한 소개·홍보·시각화 영상에 쓴다. [CLI](https://www.remotion.dev/docs/cli)와 선택적으로 [Agent Skills](https://www.remotion.dev/docs/agents/skills)·[Codex 플러그인](https://www.remotion.dev/docs/agents/codex-plugin)·[Claude Code 플러그인](https://www.remotion.dev/docs/agents/claude-code-plugin)을 활용한다. 개인·무료 라이선스 조건을 충족하는 환경에서만 쓰며 조건 해당 여부가 모호하면 사용자에게 확인한다. |
| FFmpeg·ffprobe | 영상·이미지·애니메이션·오디오의 변환·편집·합성·프레임 추출과 메타데이터 검사. 범용 미디어 처리·검증 도구로 별도 MCP·Skill 없이 [CLI](https://ffmpeg.org/documentation.html)로 쓰고 지원되는 하드웨어 가속을 활용한다. |
| Playwright | 웹 서비스 시연 녹화와 기능 검증. 브라우저는 [격리 기준](../verification-tools.md#브라우저)을 따르고 녹화 결과는 FFmpeg·Remotion으로 후처리한다. |
| [OBS Studio](https://obsproject.com/) | 게임·데스크톱 앱의 실행 화면·오디오 녹화. 공식 [실행 명령·WebSocket](https://obsproject.com/kb/remote-control-guide)으로 제어하며 필요할 때만 실행한다. |
| ComfyUI | 로컬 공개 모델로 영상 클립을 생성한다. 하드웨어에 맞는 경량 모델과 설정을 고르고 짧은 장면을 만들어 Remotion·FFmpeg로 편집·합성한다. 연동 도구와 비동기 실행은 [이미지](image.md#도구-선택)와 같다. |
| Google Flow | 사용자가 무료 범위에서 텍스트·참조 이미지로 클립을 직접 제작해 전달한다. 유료 API와 비공식 MCP·CLI는 쓰지 않는다. |
| DaVinci Resolve | 전문 편집·색보정·시각 효과가 필요할 때 사용자가 무료 버전으로 수동 편집한다. 기본 설치와 Hansam 연동 대상이 아니며 유료 Studio·공식 MCP는 보류한다. |

## 대표 제작 흐름(예시)

대표 활용 경로는 세 가지다. ComfyUI로 확정 참조 이미지·기존 에셋 기반 짧은 클립을 생성하고, Playwright·OBS로 실제 프로젝트 시연을 녹화하고, Remotion으로 코드 기반 영상을 제작한다. 필요할 때 FFmpeg·Remotion으로 구성·편집·합성·후처리하고 `ffprobe`로 기술 검사를 하며 필요한 장면을 시각 검토한다. 모든 경로에서 같은 도구 조합을 강제하지 않는다. 스토리보드·샷·색감·편집 기준과 확정 참조 영상이 있으면 프로젝트 기준으로 쓴다. 나레이션·음악·효과음은 [오디오](audio.md), 영상에 들어가는 이미지는 [이미지](image.md)를 따른다. 반복 처리와 렌더링은 도구에 맡기고 재사용할 스크립트를 보존한다.

녹화에 비밀값·개인정보·세션 정보가 보이지 않는지 확인한다.

캐릭터의 동작이 필요하면 [Wan Animate 2](https://comfy.org/wan-animate-2/) 같은 도구를 사용해 참조 영상의 모션을 캐릭터 이미지에 옮길 수 있다. 실행에는 공통 도구 선택과 권리 기준을 적용한다.

## 검증

- 에이전트가 판정한다: 해상도·프레임레이트·코덱·길이·오디오 트랙(`ffprobe`), 대표 프레임을 추출한 시각 검토(레이아웃·자막 잘림·화면 오류), 재생 가능 여부, 시연 시나리오의 실제 동작.
- 판정하기 어려운 품질: 오디오·영상 싱크, 전환·편집 호흡, 전체 시청 품질. 프레임 단위로 확인하지 못한 범위는 미확인으로 기록하고 사용자 검토의 활용은 [검증과 완료](production.md#검증과-완료)·[승인과 협업](production.md#승인과-협업)을 따른다.
