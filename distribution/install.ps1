param(
    [switch] $DryRun,
    [switch] $Help,
    [switch] $Theme,
    [switch] $NoTheme,
    [string] $Root = (Join-Path $env:LOCALAPPDATA 'gentle-t3'),
    [string] $T3Home = $(if ($env:T3CODE_HOME) { $env:T3CODE_HOME } else { Join-Path $HOME '.t3' }),
    [string] $ParentModel
)
$ErrorActionPreference = 'Stop'
if ($Help) {
    Write-Output 'Usage: install.ps1 [-DryRun] [-Theme|-NoTheme] [-Root DIRECTORY] [-T3Home DIRECTORY] [-ParentModel openai-codex/MODEL]'
    exit 0
}
if ($args.Count -ne 0) { throw 'Unknown installer argument. Run install.ps1 -Help.' }
if ($Theme -and $NoTheme) { throw 'Choose either -Theme or -NoTheme, not both.' }
if ([System.Runtime.InteropServices.RuntimeInformation]::OSArchitecture -ne 'X64') {
    throw 'This bundle supports Windows x64 only.'
}
$Root = $ExecutionContext.SessionState.Path.GetUnresolvedProviderPathFromPSPath($Root)
$T3Home = $ExecutionContext.SessionState.Path.GetUnresolvedProviderPathFromPSPath($T3Home)
$gentle = (Get-Command 'gentle-shell.cmd','gentle-shell.exe' -CommandType Application -ErrorAction SilentlyContinue |
    Select-Object -First 1).Source
if (!$gentle) {
    foreach ($candidate in (Join-Path $env:LOCALAPPDATA 'gentle-shell/bin/gentle-shell.cmd'),
                           (Join-Path $HOME '.gentle-shell-bundle/bin/gentle-shell.cmd')) {
        if (Test-Path -LiteralPath $candidate -PathType Leaf) { $gentle = $candidate; break }
    }
}
if (!$gentle) { throw 'Install the native Gentle Shell CLI and open a fresh PowerShell terminal first.' }
if (!(Test-Path -LiteralPath (Join-Path $T3Home 'userdata/settings.json') -PathType Leaf)) {
    throw 'Open T3 Code and configure Antigravity first; T3 settings were not found.'
}
$binary = Join-Path $PSScriptRoot 'bin/gentle-t3-bridge.exe'
if (!(Test-Path -LiteralPath $binary -PathType Leaf)) { throw 'Extract the complete release archive first.' }

$scratch = Join-Path ([IO.Path]::GetTempPath()) ('gt3-' + [Guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory -Path $scratch | Out-Null
$oldSetup = $env:GENTLE_SHELL_NO_AUTO_SETUP
$oldOffline = $env:PI_OFFLINE
try {
    foreach ($dir in 'workspace', 'shell', 'pi') {
        New-Item -ItemType Directory -Path (Join-Path $scratch $dir) | Out-Null
    }
    foreach ($dir in 'shell', 'pi') {
        Copy-Item -LiteralPath (Join-Path $PSScriptRoot 'probe.ts') -Destination (Join-Path $scratch "$dir/probe.ts")
    }
    $env:GENTLE_SHELL_NO_AUTO_SETUP = '1'
    $env:PI_OFFLINE = '1'
    Push-Location -LiteralPath (Join-Path $scratch 'workspace')
    try {
        # Never print, copy, or refresh the user's credentials.
        $ErrorActionPreference = 'Continue'
        '' | & $gentle auth check --provider openai-codex --no-refresh *> $null
        if ($LASTEXITCODE -ne 0) { throw 'Sign into Codex in Gentle Shell, then rerun this installer.' }
        # Use a fixed relative path: the official .cmd forwards args through cmd.exe.
        '{"id":"discover","type":"get_state"}' | & $gentle --mode rpc --offline --no-session --no-context-files --no-skills --no-mcp --extension ../shell/probe.ts *> $null
        if ($LASTEXITCODE -ne 0) { throw 'Could not start Gentle Shell in offline RPC mode.' }
    } finally {
        $ErrorActionPreference = 'Stop'
        Pop-Location
    }
    $node = [IO.File]::ReadAllText((Join-Path $scratch 'shell/node-path')).TrimEnd([char[]]" `r`n")
    if ($node -notmatch '^(?:[A-Za-z]:[\\/]|\\\\)' -or !(Test-Path -LiteralPath $node -PathType Leaf)) {
        throw 'Expected an absolute bundled Node path.'
    }
    $manager = Join-Path $PSScriptRoot 'manage.mjs'
    & $node $manager discover $scratch
    if ($LASTEXITCODE -ne 0) { throw 'Native Pi discovery failed.' }
    $options = @('--root', $Root, '--t3-home', $T3Home, 'install', '--bundle', $PSScriptRoot,
        '--binary', $binary, '--discovery', (Join-Path $scratch 'ready.json'))
    if ($ParentModel) { $options += @('--parent-model', $ParentModel) }
    if ($DryRun) { $options += '--dry-run' }
    if (!$DryRun -and !$Theme -and !$NoTheme) {
        try {
            if ([Environment]::UserInteractive -and ![Console]::IsInputRedirected -and $Host.UI.RawUI) {
                $answer = Read-Host 'Install the bundled Working Clear T3 theme? [y/N]'
                $Theme = $answer -match '^(?:y|yes)$'
            }
        } catch {
            # PowerShell -NonInteractive can expose RawUI but reject Read-Host.
            $Theme = $false
        }
    }
    if ($Theme) { $options += '--theme' }
    elseif ($NoTheme) { $options += '--no-theme' }
    & $node $manager @options
    exit $LASTEXITCODE
} finally {
    $env:GENTLE_SHELL_NO_AUTO_SETUP = $oldSetup
    $env:PI_OFFLINE = $oldOffline
    Remove-Item -LiteralPath $scratch -Recurse -Force
}
