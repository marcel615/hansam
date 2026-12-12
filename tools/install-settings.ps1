# Run from a trusted local Hansam release with Windows PowerShell 5.1.
param(
    [string]$Destination = (Join-Path $env:LOCALAPPDATA 'Hansam\Settings'),
    [string]$Desktop = [Environment]::GetFolderPath('DesktopDirectory')
)
$ErrorActionPreference = 'Stop'
$node = (Get-Command node.exe -CommandType Application).Source
$bundle = Join-Path $Destination ([guid]::NewGuid().ToString('N'))
foreach ($file in @('settings.ps1','agents\settings.mjs','agents\read-agent-config.mjs',
                    'cli-process.mjs','cycle\read-yaml.mjs','vendor\yaml')) {
    $target = Join-Path $bundle $file
    [void][IO.Directory]::CreateDirectory([IO.Path]::GetDirectoryName($target))
    Copy-Item -LiteralPath (Join-Path $PSScriptRoot $file) -Destination $target -Recurse
}
Push-Location -LiteralPath $bundle
try {
    & $node --input-type=module -e "import './agents/settings.mjs'"
    if ($LASTEXITCODE) { throw 'Cannot load the bundled validator.' }
} finally { Pop-Location }

$link = (New-Object -ComObject WScript.Shell).CreateShortcut((Join-Path $Desktop 'Hansam Settings.lnk'))
$link.TargetPath = "$env:SystemRoot\System32\WindowsPowerShell\v1.0\powershell.exe"
$link.Arguments = '-NoProfile -STA -WindowStyle Hidden -ExecutionPolicy RemoteSigned -File "' + (Join-Path $bundle 'settings.ps1') + '"'
$link.WorkingDirectory = $bundle
$link.Description = 'Hansam Settings'
$link.Save()
Write-Output "Installed Hansam Settings in $bundle"
