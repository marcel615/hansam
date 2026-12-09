#Requires -Version 7.0
param(
    [Parameter(Mandatory)] [object] $Dispatch,
    [string] $AdditionalProjectRoot,
    [switch] $AutoReview,
    [switch] $Mxc,
    [switch] $RawEvents
)

$ErrorActionPreference = 'Stop'
$round = $Dispatch.roundDispatch
if (-not $Dispatch.prompt -or -not $Dispatch.hansamRoot -or -not $Dispatch.runId -or
    -not $round.id -or $round.number -lt 1 -or $null -ne $round.claimedBy) {
    throw 'Pass the current unclaimed cycle-state dispatch result.'
}
$workflow = Join-Path $Dispatch.hansamRoot '.agents/skills/lifecycle/development-cycle/SKILL.md'
if (-not [IO.Path]::IsPathFullyQualified($Dispatch.hansamRoot) -or
    $Dispatch.workflow -ne $workflow -or -not (Test-Path -LiteralPath $workflow -PathType Leaf)) {
    throw 'The dispatch must reference the current workflow.'
}
if ($AdditionalProjectRoot -and -not [IO.Path]::IsPathFullyQualified($AdditionalProjectRoot)) {
    throw 'The additional project must use an approved absolute path.'
}
$codex = Get-Command codex -CommandType Application | Select-Object -First 1
$codexArgs = @()
if ($Mxc) { $codexArgs += '-c', 'windows.sandbox=mxc' }
$codexArgs += 'exec', '--json', '-C', $Dispatch.hansamRoot
if ($AutoReview) { $codexArgs += '--approve-for-me' }
if ($AdditionalProjectRoot) { $codexArgs += '--add-dir', $AdditionalProjectRoot }
$codexArgs += '-'

$OutputEncoding = [System.Text.UTF8Encoding]::new($false)
$PSNativeCommandUseErrorActionPreference = $false
$sessionId = $null
$turn = $null
$Dispatch.prompt | & $codex.Source @codexArgs | ForEach-Object {
    if ($RawEvents) { $_ }
    if ($_ -match '"(thread\.started|turn\.(completed|failed))"') {
        try { $event = $_ | ConvertFrom-Json } catch { $event = $null }
        if ($event.type -eq 'thread.started' -and $event.thread_id) {
            $sessionId = $event.thread_id
            [ordered]@{
                type = 'hansam.round.started'
                execution = 'codex-cli'
                runId = $Dispatch.runId
                round = $round.number
                dispatchId = $round.id
                sessionId = $sessionId
            } | ConvertTo-Json -Compress
        } elseif ($event.type -in 'turn.completed', 'turn.failed') {
            $turn = $event.type
        }
    }
}
$code = $LASTEXITCODE
$ok = $code -eq 0 -and $null -ne $sessionId -and $turn -eq 'turn.completed'
[ordered]@{
    type = 'hansam.round.exited'
    execution = 'codex-cli'
    runId = $Dispatch.runId
    round = $round.number
    dispatchId = $round.id
    sessionId = $sessionId
    ok = $ok
    turn = $turn
    exitCode = $code
} | ConvertTo-Json -Compress
if ($code -eq 0 -and -not $ok) { exit 1 }
exit $code
