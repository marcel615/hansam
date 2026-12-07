param(
    [Parameter(Mandatory)]
    [ValidateSet('investigator', 'reviewer')]
    [string]$Role,
    [string]$Registry = (Join-Path $PSScriptRoot '../../projects.local.yaml')
)

if (-not (Test-Path -LiteralPath $Registry -ErrorAction Stop)) {
    return @{ provider = 'native' }
}

$json = & node (Join-Path $PSScriptRoot '../cycle/read-yaml.mjs') $Registry
if ($LASTEXITCODE -ne 0 -or -not $json) { throw '프로젝트 등록 파일을 읽을 수 없습니다.' }
$config = $json | ConvertFrom-Json -AsHashtable -ErrorAction Stop
if (-not $config.Contains('agents')) { return @{ provider = 'native' } }

$agents = $config.agents
if ($agents -isnot [System.Collections.IDictionary]) { throw 'agents는 매핑이어야 합니다.' }
foreach ($key in $agents.Keys) {
    if ($key -cnotin @('investigator', 'reviewer')) { throw "지원하지 않는 에이전트 역할입니다. agents.$key" }
}
$Role = $Role.ToLowerInvariant()
if (-not $agents.Contains($Role)) { return @{ provider = 'native' } }

$entry = $agents[$Role]
$path = "agents.$Role"
if ($entry -is [string]) { $entry = @{ provider = $entry } }
if ($entry -isnot [System.Collections.IDictionary]) {
    throw "$path 값은 공급자 문자열 또는 매핑이어야 합니다."
}
foreach ($key in $entry.Keys) {
    if ($key -cnotin @('provider', 'model', 'effort')) { throw "지원하지 않는 설정입니다. $path.$key" }
}
if ($entry.provider -isnot [string] -or $entry.provider -cnotin @('native', 'codex', 'claude', 'auto')) {
    throw "$path.provider 값은 native, codex, claude, auto 중 하나여야 합니다."
}
if (($entry.Contains('model') -or $entry.Contains('effort')) -and $entry.provider -cnotin @('codex', 'claude')) {
    throw "$path.model 및 $path.effort는 codex 또는 claude 공급자에서만 사용할 수 있습니다."
}
if ($entry.Contains('model') -and ($entry.model -isnot [string] -or $entry.model -cnotmatch '\A(?!-)[^\s\p{C}"''\\]+\z')) {
    throw "$path.model 값은 공백 없는 모델 ID 또는 별칭이어야 합니다."
}
if ($entry.Contains('effort')) {
    if ($entry.effort -isnot [string] -or $entry.effort -cnotmatch '^[a-z]+\z') {
        throw "$path.effort 값은 CLI 추론 강도를 나타내는 소문자 문자열이어야 합니다."
    }
    if ($entry.provider -ceq 'claude' -and $entry.effort -cnotin @('low', 'medium', 'high', 'xhigh', 'max')) {
        throw "$path.effort 값은 low, medium, high, xhigh, max 중 하나여야 합니다."
    }
}

return $entry
