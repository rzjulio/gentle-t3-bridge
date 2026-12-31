$ErrorActionPreference = 'Stop'
$name = 'gentle-t3-bridge-0.0.1-windows-x64'
$fixture = Join-Path ([IO.Path]::GetTempPath()) ('gt3-test-' + [Guid]::NewGuid().ToString('N'))
try {
    $stage = Join-Path $fixture $name
    New-Item -ItemType Directory -Path $stage -Force | Out-Null
    @'
param([switch] $DryRun)
if (!$DryRun) { exit 9 }
Set-Content -LiteralPath (Join-Path $env:GT3_QUICK_FIXTURE 'marker') -Value 'called'
exit 0
'@ | Set-Content -LiteralPath (Join-Path $stage 'install.ps1')
    $zip = Join-Path $fixture "$name.zip"
    Compress-Archive -LiteralPath $stage -DestinationPath $zip
    $bootstrap = Join-Path $fixture 'bootstrap.ps1'
    python (Join-Path $PSScriptRoot '../distribution/render-installer.py') $zip $bootstrap
    if ($LASTEXITCODE -ne 0) { throw 'Installer rendering failed.' }
    Remove-Item -LiteralPath $zip
    $env:GT3_QUICK_FIXTURE = $fixture
    powershell.exe -NoProfile -ExecutionPolicy Bypass -File $bootstrap -DryRun
    $marker = Join-Path $fixture 'marker'
    if ($LASTEXITCODE -ne 0 -or !(Test-Path -LiteralPath $marker)) { throw 'Verified archive did not run.' }
    Remove-Item -LiteralPath $marker
    $corrupt = Join-Path $fixture 'corrupt.ps1'
    (Get-Content -LiteralPath $bootstrap -Raw) -replace '(?m)^    \$expected = ''[^'']+''', '    $expected = ''bad-digest''' |
        Set-Content -LiteralPath $corrupt
    $out = & powershell.exe -NoProfile -ExecutionPolicy Bypass -File $corrupt -DryRun 2>&1 | Out-String
    if ($LASTEXITCODE -eq 0 -or $out -notmatch 'checksum mismatch' -or (Test-Path -LiteralPath $marker)) {
        throw 'Checksum mismatch was not rejected before installing.'
    }
} finally {
    Remove-Item Env:GT3_QUICK_FIXTURE -ErrorAction SilentlyContinue
    Remove-Item -LiteralPath $fixture -Recurse -Force
}
exit 0
