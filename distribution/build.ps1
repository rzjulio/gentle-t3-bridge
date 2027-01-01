param([string] $OutDir)
$ErrorActionPreference = 'Stop'
$repo = Split-Path -Parent $PSScriptRoot
if (!$OutDir) { $OutDir = Join-Path $repo 'dist' }
$OutDir = $ExecutionContext.SessionState.Path.GetUnresolvedProviderPathFromPSPath($OutDir)
if ([System.Runtime.InteropServices.RuntimeInformation]::OSArchitecture -ne 'X64' -or $env:OS -ne 'Windows_NT') {
    throw 'Build this bundle with a native Windows x64 toolchain.'
}
$version = Select-String -LiteralPath (Join-Path $repo 'Cargo.toml') -Pattern '^version = "([a-zA-Z0-9.-]+)"$' |
    Select-Object -First 1
if (!$version) { throw 'Invalid Cargo package version.' }
$name = 'gentle-t3-bridge-' + $version.Matches[0].Groups[1].Value + '-windows-x64'
$scratch = Join-Path ([IO.Path]::GetTempPath()) ('gt3-build-' + [Guid]::NewGuid().ToString('N'))
$stage = Join-Path $scratch $name
$target = Join-Path $scratch 'target'
try {
    Push-Location -LiteralPath $repo
    try {
        cargo build --release --locked --offline --target-dir $target --target x86_64-pc-windows-msvc
        if ($LASTEXITCODE -ne 0) { throw 'Cargo build failed.' }
        New-Item -ItemType Directory -Force -Path (Join-Path $stage 'bin'), (Join-Path $stage 'extension/src'), (Join-Path $stage 'themes'), $OutDir | Out-Null
        Copy-Item -LiteralPath (Join-Path $target 'x86_64-pc-windows-msvc/release/gentle-t3-bridge.exe') -Destination (Join-Path $stage 'bin')
        Copy-Item -LiteralPath 'distribution/install.ps1','distribution/manage.mjs','distribution/probe.ts','README.md' -Destination $stage
        Copy-Item -LiteralPath 'package.json' -Destination (Join-Path $stage 'extension')
        Copy-Item -LiteralPath 'src/index.ts','src/receipts.ts' -Destination (Join-Path $stage 'extension/src')
        Copy-Item -LiteralPath 'themes/working-clear.json' -Destination (Join-Path $stage 'themes')
        $archive = Join-Path $OutDir "$name.zip"
        Compress-Archive -LiteralPath $stage -DestinationPath $archive -Force
        (Get-FileHash -LiteralPath $archive -Algorithm SHA256).Hash.ToLowerInvariant() + "  $name.zip" |
            Set-Content -LiteralPath "$archive.sha256" -Encoding ascii
        Write-Output $archive
    } finally { Pop-Location }
} finally {
    if (Test-Path -LiteralPath $scratch) { Remove-Item -LiteralPath $scratch -Recurse -Force }
}
