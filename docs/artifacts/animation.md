# 애니메이션 제작 기준

웹·UI 모션, 벡터·인터랙티브 애니메이션, 2D 게임 캐릭터 동작·스프라이트 시트, GIF에 적용한다. 공통 기준은 [산출물 제작 기준](production.md)이다.

## 도구 선택

| 작업 | 도구와 조건 |
| --- | --- |
| 웹·UI 모션 | 단순 효과는 CSS. 복잡한 모션은 프로젝트가 이미 쓰는 [Motion](https://motion.dev/)·[GSAP](https://gsap.com/) 등을 우선하고 새 라이브러리는 필요하고 관례에 맞을 때만 도입한다. 접근성(감소된 모션 설정)과 성능을 확인한다. React는 [React 관례](../conventions/react.md#ui-디자인-도구와-모션)를 따른다. |
| 벡터 모션 | [LottieFiles Creator MCP](https://lottiefiles.com/creator-mcp)로 제작·편집·내보내기를 한다. 무료 범위에서 활용하고 유료화와 추가 과금 여부에 따라 선택한다. |
| 인터랙티브·상태 머신 | [Rive CLI](https://rive.app/cli)로 제작·검증·내보내기를 한다. 무료 이용 범위를 우선하며 Unity Animator 등 기존 프로젝트 시스템의 대체를 강제하지 않는다. |
| 픽셀아트·2D 스프라이트 | [Aseprite](https://www.aseprite.org/)의 [CLI](https://aseprite.org/docs/cli/)·[Lua API](https://www.aseprite.org/api/)로 프레임·시트를 편집·일괄 내보내기한다. 설치된 도구를 재사용하며 미설치 시 [공식 소스 직접 빌드](https://github.com/aseprite/aseprite/blob/main/INSTALL.md) 또는 정식 구매로 설치할 수 있다. 설치 동의는 공통 기준을 따르며 [프로그램 재배포 제한](https://github.com/aseprite/aseprite/blob/main/EULA.txt)을 지킨다. 없을 때는 이미지 라이브러리 스크립트로 시트를 조립·정렬하고, 손으로 보정해야 하는 품질은 사용자 편집을 요청한다. 3D 모델·리깅 도구가 아니다. |
| 동작·연속 프레임 생성 | ComfyUI로 참조 이미지 기반 동작과 연속 프레임을 만든다. 호환 모델·워크플로우를 고르고 기존 Comfy CLI·MCP·플러그인 연동을 재사용한다([이미지](image.md#도구-선택)). |
| 간단한 GIF·스프라이트 | 작업 특성에 맞게 사용 가능한 이미지 생성 도구([이미지](image.md#도구-선택))·이미지 처리 스크립트·FFmpeg·Aseprite 등을 AI가 골라 직접 제작한다. 사용자가 ChatGPT Images로 직접 만들어 전달하는 방식도 필요할 때 선택할 수 있으며 기본 절차는 아니다. 도구 선택·권한·승인은 공통 기준을 따른다. |

## 대표 제작 흐름(예시)

기준 이미지 → 동작·연속 프레임 생성 → 필요하면 FFmpeg로 프레임 추출 → Aseprite 또는 스크립트로 보정·정렬·시트 제작 → 게임 엔진 적용·검증. 캐릭터 외형·스타일·프레임 간 일관성을 확인한다. 기준 이미지와 확정 참조는 [이미지](image.md#일관성-관리)를 따른다. 키프레임·타이밍·동작 시트·모션 규칙이 있으면 프로젝트 기준으로 쓴다.

엔진 적용은 기존 기능과 연결한다. Unity는 프로젝트에 필요할 때 공식 [2D Aseprite Importer](https://docs.unity3d.com/kr/6000.0/Manual/com.unity.2d.aseprite.html)를 도입하고 실제 적용 시 에셋·클립의 임포트와 재생을 확인한다. Unreal은 Paper 2D를 쓴다. 기존 Animator 같은 엔진 시스템을 강제로 대체하지 않는다.

## 검증

- 에이전트가 판정한다: 프레임 수·크기·피벗·정렬·투명 배경·시트 메타데이터(스크립트로 측정), 프레임 간 외형 일관성(대표 프레임 비교), 엔진에서의 임포트와 클립 재생·루프(Play Mode 등 실제 실행).
- 판정하기 어려운 품질: 모션의 타이밍·질감·자연스러움. 에이전트가 정지 프레임으로 판정할 수 없는 범위는 미확인으로 기록하고 "검증 완료"로 표현하지 않는다. 사용자 검토의 활용은 [검증과 완료](production.md#검증과-완료)·[승인과 협업](production.md#승인과-협업)을 따른다.
