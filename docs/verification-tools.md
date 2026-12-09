# 공통 검증 도구

사용자 흐름과 조작은 Playwright CLI, DOM·네트워크·콘솔·성능 조사는 Chrome DevTools CLI를 사용한다. 적합한 도구 하나로 필요한 근거를 얻는다. HTTP 검증은 curl 종료 코드·HTTP 상태·jq로 읽은 본문의 의미를 각각 판단한다.

## 설치

먼저 `node --version`, `curl --version`, `jq --version`과 기존 CLI·Skill 위치를 확인한다. 호환되는 기존 도구는 재사용한다. 아래 명령은 Windows PowerShell에서 Hansam 루트를 기준으로 실행한다. Node 22.12 이상과 Chrome Stable을 사용한다.

```powershell
npm.cmd ci --prefix tools/verification --ignore-scripts
if ($LASTEXITCODE -ne 0) { throw 'CLI installation failed' }
$devtools = (Resolve-Path tools/verification/node_modules/.bin/chrome-devtools.cmd).Path
$playwright = (Resolve-Path tools/verification/node_modules/.bin/playwright-cli.cmd).Path
$devtoolsSkill = '.agents/skills/chrome-devtools-cli'
if (-not (Test-Path -LiteralPath $devtoolsSkill)) {
    Copy-Item -Recurse -LiteralPath tools/verification/node_modules/chrome-devtools-mcp/skills/chrome-devtools-cli -Destination $devtoolsSkill
}
if (-not (Test-Path -LiteralPath '.agents/skills/playwright-cli')) {
    & $playwright install --skills=agents
}
& $devtools --version
& $playwright --version
```

Chrome DevTools의 공식 npm 배포본은 CLI와 그 내부 데몬을 함께 제공한다. 이 구성은 `chrome-devtools` 실행 파일만 사용한다. Playwright CLI는 기존 Chrome Stable을 사용할 수 있다. 공식 Skill은 설치된 배포본에서 가져오며, 새 세션이 Hansam의 `.agents/skills/`를 탐색한다. Claude Code는 설치하거나 `--plugin-dir`로 지정한 Hansam 플러그인으로 읽는다. 잠금 버전을 바꿀 때는 기존 두 Skill 디렉터리를 `.agents/skills/` 밖으로 옮긴 뒤 위 설치를 다시 실행해 변경·삭제된 파일까지 공식 배포본과 일치시킨다. 각 worktree에서 필요할 때 설정한다.

Windows x64에서 `jq`가 없으면 다음 명령으로 공식 릴리스를 받아 검증한다.

```powershell
if (-not (Get-Command jq.exe -ErrorAction SilentlyContinue)) {
    $jqBin = New-Item -ItemType Directory -Force tools/verification/bin
    $jqFile = Join-Path $jqBin.FullName 'jq.exe'
    if (-not (Test-Path -LiteralPath $jqFile)) {
        $jqDownload = "$jqFile.download"
        try {
            Invoke-WebRequest 'https://github.com/jqlang/jq/releases/download/jq-1.8.2/jq-windows-amd64.exe' -OutFile $jqDownload
            $jqHash = 'a6fc67fedaf9128a3309a1e2ebb8b986aeccf70122ee46d2cb4849e423f0c627'
            if ((Get-FileHash -LiteralPath $jqDownload).Hash -ne $jqHash) {
                throw 'jq SHA-256 mismatch'
            }
            Move-Item -LiteralPath $jqDownload -Destination $jqFile
        } finally {
            if (Test-Path -LiteralPath $jqDownload) { Remove-Item -LiteralPath $jqDownload }
        }
    }
    & $jqFile --version
}
```

다른 OS에서는 npm이 제공하는 `.bin` 실행 파일과 해당 플랫폼의 [curl](https://curl.se/download.html) 및 [jq](https://jqlang.org/download/) 배포본을 이용한다. 의존성·바이너리·공식 Skill 복사본은 로컬에 설치한다.

## 실행 경로

Hansam 루트에서 시작해 공식 Skill을 불러온다. 대상 앱과 임시 경로는 작업별로 지정한다. 설치 예시의 절대 CLI 경로를 대상 프로젝트에서도 사용한다. Windows는 `.cmd`, 다른 OS는 `tools/verification/node_modules/.bin/`의 같은 이름을 사용한다. jq는 PATH 또는 검증 도구의 `bin/jq.exe`에서 찾는다.

## 브라우저

첫 명령 전에 검증 URL, 전용 임시 경로와 새 격리 프로필을 정한다. 개인 프로필·저장 세션·로그인 상태를 사용하지 않는다. 성공·실패 모두 같은 세션을 정리한다. 다른 브라우저 도구에도 같은 조건을 적용한다.

- Chrome DevTools는 임의의 고유 16진수 ID와 `start --sessionId <ID> --headless --isolated --no-usage-statistics --no-performance-crux --no-file-navigations --redact-network-headers --workspace=<임시경로>`로 시작한다. 모든 명령에 같은 ID를 연결하고 `stop` 뒤 `status`를 확인한다.
- Playwright는 전용 경로에서 `browser.isolated: true`를 지정한 설정을 사용해 `-s=<ID> open --browser=chrome --config=<설정>`으로 시작한다. 같은 ID로 `close`, `delete-data`를 실행한다.
- 필요한 화면·콘솔·네트워크 증거만 임시 경로에 저장하고 값과 헤더의 민감정보를 제거한다. [실행과 증거](../.agents/skills/engineering/verification/references/runtime-evidence.md)

HTTP는 필요한 경우 `curl -q --silent --show-error --fail-with-body --max-time 10 --output response.json --write-out '%{http_code}' URL`로 상태와 본문을 함께 확인하고 `jq -er '<필요한 필드>' response.json`을 사용한다.
