# 사용자 설정

사용자 설정은 모든 프로젝트에 공통인 `~/.hansam/config.yaml` 한 파일이다. 설치본이나 대상 프로젝트에는 두지 않는다. 파일이 없으면 모든 값이 기본이다. 직접 편집해도 되고 `/hansam`(Claude Code)·`$hansam`(Codex)으로 조회·변경·초기화를 요청해도 된다.

```yaml
agents:
  reviewer: native  # native, codex, claude. 생략하면 native
  # 모델과 추론 강도를 지정하려면 reviewer를 매핑으로 작성한다.
  # reviewer:
  #   provider: claude
  #   model: sonnet
  #   effort: high
```

| 항목 | 의미 |
| --- | --- |
| `agents.reviewer` | 독립 Reviewer의 공급자. `native`는 현재 호스트의 기본 서브에이전트, `codex`·`claude`는 [교차 CLI 호출](agent-operation.md)이다. |
| `provider`·`model`·`effort` | 교차 CLI에만 지정한다. 공급자가 모르는 값은 거절하며 다른 공급자의 모델·강도를 물려받지 않는다. |

- 조회·검증: `node <설치본 루트>/tools/agents/read-agent-config.mjs [설정 파일]`. 파일 없음은 `native`, 잘못된 값은 설정 오류다.
- 변경: 사용자가 요청한 항목만 수정하고 위 명령으로 검증한 뒤 적용한다. 실패하면 수정 전 내용으로 되돌린다. 초기화는 `agents.reviewer` 항목을 지운다.
- 명시한 일회성 요청(예: "이번 리뷰는 Codex로")은 설정보다 우선하며 설정 파일을 바꾸지 않는다.
- 이전 버전의 `projects.local.yaml`에서 옮길 때는 `agents.reviewer`만 복사한다. 프로젝트 이름·경로 등록은 사용하지 않는다.

## Hansam Settings

Windows PowerShell 5.1과 PATH에 등록된 Node.js가 필요하다. 도구가 포함된 신뢰하는 Hansam 배포본 루트에서 다음 명령을 실행한다. 개발 중에는 작업 브랜치에서 검증하며, 정식 배포 후에는 `release` 설치본을 사용한다.

```powershell
powershell.exe -NoProfile -ExecutionPolicy RemoteSigned -File .\tools\install-settings.ps1
```

바탕화면의 **Hansam Settings**를 더블클릭한다. 관리자 권한은 필요 없다. RemoteSigned는 해당 PowerShell 프로세스에만 적용하며 조직 정책을 따른다. 설치기는 UI와 같은 버전의 검증기·YAML 라이브러리를 `%LOCALAPPDATA%\Hansam\Settings` 아래 새 폴더에 복사하고 바로가기를 연결한다. 플러그인 캐시 이동과 무관하게 실행된다. 플러그인 갱신 후에는 창을 닫고 새 배포본에서 명령을 다시 실행해 검증기도 함께 갱신한다. 이전 폴더는 자동 삭제하지 않는다. 제거할 때는 바로가기와 설치 폴더만 지운다.

- 공급자를 바꾸면 모델과 강도가 기본값으로 돌아간다. Model에서 앞부분을 입력해 찾거나 직접 입력한다. Default는 해당 필드를 생략한다. 모델 변경 후 강도를 다시 선택한다.
- 실행과 Refresh에서 [Codex App Server](https://developers.openai.com/codex/app-server/)의 초기화와 `model/list`만 사용한다. CLI의 기존 인증을 사용하며 추론을 요청하지 않는다. 조회 제한은 8초이며 npm 실행 파일 탐색 시 별도 버전 확인 시간이 걸릴 수 있다. 조회 실패 또는 미등록 모델에는 강도도 직접 입력할 수 있다. Claude Code는 [공식 별칭](https://code.claude.com/docs/en/model-config)과 직접 입력을 지원한다. 강도 목록은 Hansam 검증기가 허용하는 값이며 실제 모델의 지원 여부는 CLI에 달려 있다.
- **Save Settings**로 적용한다. **Reset**은 화면을 native로 되돌리고 저장 시 `agents.reviewer`만 제거한다. 취소하려면 창을 닫고 변경 폐기를 선택한다. 잘못된 설정은 원본을 직접 고친 뒤 다시 연다.
- 저장 전에 임시 파일을 검증하고 외부 변경을 다시 확인한다. 다른 편집기와 동시에 저장하지 않는다. YAML 서식과 교체한 항목 내부 주석은 달라질 수 있다. 비정상 종료로 `config.yaml.settings-lock`이 남았다면 모든 설정 창이 닫혔는지 확인한 뒤 해당 잠금 파일만 제거한다.
