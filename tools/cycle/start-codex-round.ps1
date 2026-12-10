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
if (-not $Dispatch.prompt -or -not $Dispatch.installRoot -or -not $Dispatch.worktree -or -not $Dispatch.project -or
    -not $Dispatch.release -or -not $Dispatch.runId -or
    -not $round.id -or $round.number -lt 1 -or $null -ne $round.claimedBy) {
    throw 'Pass the current unclaimed cycle-state dispatch result.'
}
$installRoot = (Resolve-Path -LiteralPath (Join-Path $PSScriptRoot '../..')).ProviderPath
$entrySkill = Join-Path $installRoot '.agents/skills/hansam/SKILL.md'
$workflow = Join-Path $installRoot '.agents/skills/lifecycle/development-cycle/SKILL.md'
foreach ($path in $Dispatch.installRoot, $Dispatch.worktree, $Dispatch.project) {
    if (-not [IO.Path]::IsPathFullyQualified($path)) { throw 'The dispatch paths must be absolute.' }
}
if ((Resolve-Path -LiteralPath $Dispatch.installRoot).ProviderPath -ne $installRoot -or
    $Dispatch.entrySkill -ne $entrySkill -or $Dispatch.workflow -ne $workflow -or
    -not (Test-Path -LiteralPath $entrySkill -PathType Leaf) -or -not (Test-Path -LiteralPath $workflow -PathType Leaf)) {
    throw 'The dispatch must use this installation and its entry skill and workflow.'
}
if (-not (Test-Path -LiteralPath $Dispatch.worktree -PathType Container)) {
    throw 'The dispatch worktree is not a directory.'
}
$worktree = (Resolve-Path -LiteralPath $Dispatch.worktree).ProviderPath
if (-not (Test-Path -LiteralPath $Dispatch.project -PathType Container)) {
    throw 'The dispatch project is not a directory.'
}
$manifest = Get-Content -Raw -LiteralPath (Join-Path $installRoot '.claude-plugin/plugin.json') | ConvertFrom-Json
if ($Dispatch.release -ne $manifest.version) {
    throw 'The dispatch release differs from this installation; use the starting release.'
}
function Get-GitCommonDirectory([string] $Directory) {
    $common = git -C $Directory rev-parse --path-format=absolute --git-common-dir
    if ($LASTEXITCODE -ne 0 -or -not $common) { throw 'The dispatch worktree and project must be Git worktrees.' }
    return (Resolve-Path -LiteralPath $common).ProviderPath
}
if ((Get-GitCommonDirectory $worktree) -ne (Get-GitCommonDirectory $Dispatch.project)) {
    throw 'The dispatch worktree and project belong to different repositories.'
}
if ($AdditionalProjectRoot -and -not [IO.Path]::IsPathFullyQualified($AdditionalProjectRoot)) {
    throw 'The additional project must use an approved absolute path.'
}
$codex = Get-Command codex -CommandType Application | Select-Object -First 1
$codexArgs = @()
if ($Mxc) { $codexArgs += '-c', 'windows.sandbox=mxc' }
$codexArgs += 'exec', '--json', '-C', $worktree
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
