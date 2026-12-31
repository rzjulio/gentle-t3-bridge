$ErrorActionPreference = 'Stop'
$version = '@VERSION@'
if ($version -notmatch '\A[0-9A-Za-z.-]+\z') {
    throw 'Download the generated installer script from GitHub Releases.'
}
if ($env:OS -ne 'Windows_NT' -or [System.Runtime.InteropServices.RuntimeInformation]::OSArchitecture -ne 'X64') {
    throw 'This installer requires Windows x64.'
}
$name = "gentle-t3-bridge-$version-windows-x64"
$work = Join-Path ([IO.Path]::GetTempPath()) ('gt3-download-' + [Guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory -Path $work | Out-Null
try {
    $zip = Join-Path $work "$name.zip"
    $payload = @'
@PAYLOAD@
'@
    [IO.File]::WriteAllBytes($zip, [Convert]::FromBase64String($payload))
    $expected = '@SHA256@'
    if ((Get-FileHash -LiteralPath $zip -Algorithm SHA256).Hash -ne $expected) {
        throw 'Installer checksum mismatch. Nothing was installed.'
    }
    Expand-Archive -LiteralPath $zip -DestinationPath $work
    $installer = Join-Path $work "$name/install.ps1"
    # PowerShell splatting of an array does not bind named script parameters.
    # A child PowerShell process preserves the bundled installer's -File interface.
    powershell.exe -NoProfile -ExecutionPolicy Bypass -File $installer @args
    exit $LASTEXITCODE
} finally {
    Remove-Item -LiteralPath $work -Recurse -Force
}
