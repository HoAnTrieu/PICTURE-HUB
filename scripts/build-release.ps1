param()
[Console]::OutputEncoding = New-Object System.Text.UTF8Encoding($false)
$OutputEncoding = New-Object System.Text.UTF8Encoding($false)
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$logDir = Join-Path $PSScriptRoot 'logs'
New-Item -ItemType Directory -Force -Path $logDir | Out-Null
$logFile = Join-Path $logDir ("build-release-{0}.log" -f (Get-Date -Format 'yyyyMMdd-HHmmss'))
function Write-Log {
    param([string]$Message, [string]$Level = 'INFO')
    $line = "[{0}] [{1}] {2}" -f (Get-Date -Format 'HH:mm:ss'), $Level, $Message
    Add-Content -Path $logFile -Value $line -Encoding UTF8
    switch ($Level) {
        'ERROR' { Write-Host $line -ForegroundColor Red }
        'WARN'  { Write-Host $line -ForegroundColor Yellow }
        'OK'    { Write-Host $line -ForegroundColor Green }
        default { Write-Host $line }
    }
}
function Fail([string]$Message) {
    Write-Log $Message 'ERROR'
    Write-Log "Log: $logFile" 'ERROR'
    exit 1
}
Write-Log '=== Hùng HUB · Build release ==='
if (-not (Get-Command bun -ErrorAction SilentlyContinue)) { Fail 'Thiếu Bun. Chạy scripts\setup-dev.bat trước.' }
Push-Location $root
try {
    $pkg = Get-Content (Join-Path $root 'package.json') -Raw | ConvertFrom-Json
    $version = $pkg.version
    Write-Log "Phiên bản: $version"

    & bun install
    if ($LASTEXITCODE -ne 0) { Fail 'bun install thất bại.' }
    & bun run check
    if ($LASTEXITCODE -ne 0) { Fail 'Typecheck/tests thất bại.' }

    Write-Log 'Đang build installer...'
    & bun run dist
    if ($LASTEXITCODE -ne 0) { Fail 'Đóng gói installer thất bại.' }

    $installer = Join-Path $root "release\HungHUB-Setup-$version.exe"
    if (-not (Test-Path $installer)) { Fail "Không tìm thấy installer: $installer" }

    $dist = Join-Path $root 'dist'
    $staging = Join-Path $dist "deploy-$version"
    if (Test-Path $staging) { Remove-Item $staging -Recurse -Force }
    New-Item -ItemType Directory -Force -Path (Join-Path $staging 'scripts') | Out-Null
    New-Item -ItemType Directory -Force -Path (Join-Path $staging 'docs') | Out-Null

    Copy-Item $installer (Join-Path $staging (Split-Path $installer -Leaf))
    Copy-Item (Join-Path $root 'README-TRIEN-KHAI.md') $staging
    Copy-Item (Join-Path $root 'config.example.json') $staging
    Copy-Item (Join-Path $root 'CHANGELOG.md') $staging
    Copy-Item (Join-Path $root 'scripts\check-and-install.bat') (Join-Path $staging 'scripts')
    Copy-Item (Join-Path $root 'scripts\check-and-install.ps1') (Join-Path $staging 'scripts')
    $runtimeSource = Join-Path $root 'build\vc_redist.x64.exe'
    if (-not (Test-Path $runtimeSource)) {
        Write-Log 'Đang tải VC++ runtime để đóng gói...'
        Invoke-WebRequest -UseBasicParsing -Uri 'https://aka.ms/vs/17/release/vc_redist.x64.exe' -OutFile $runtimeSource
    }
    New-Item -ItemType Directory -Force -Path (Join-Path $staging 'runtime') | Out-Null
    Copy-Item $runtimeSource (Join-Path $staging 'runtime\vc_redist.x64.exe')
    Write-Log 'Đã đóng gói VC++ runtime vào ZIP triển khai.' 'OK'
    Copy-Item (Join-Path $root 'docs\HTTPS-SETUP.md') (Join-Path $staging 'docs')
    Copy-Item (Join-Path $root 'docs\DEPLOYMENT.md') (Join-Path $staging 'docs')
    Copy-Item (Join-Path $root 'docs\TROUBLESHOOTING.md') (Join-Path $staging 'docs')
    Copy-Item (Join-Path $root 'docs\THIRD-PARTY-NOTICES.md') (Join-Path $staging 'docs')
    Copy-Item (Join-Path $root 'docs\RC-CHECKLIST.md') (Join-Path $staging 'docs')

    $versionInfo = "Hùng HUB $version`r`nBuild: $(Get-Date -Format 'yyyy-MM-dd HH:mm:ss')`r`nCommit: $(git rev-parse --short HEAD 2>$null)`r`nWindows 10/11 x64"
    Set-Content -Path (Join-Path $staging 'VERSION.txt') -Value $versionInfo -Encoding UTF8

    $hash = (Get-FileHash -Algorithm SHA256 $installer).Hash.ToLower()
    $sums = @(
        "$hash  $(Split-Path $installer -Leaf)"
    )
    Set-Content -Path (Join-Path $staging 'SHA256SUMS.txt') -Value $sums -Encoding ASCII
    Write-Log "Installer SHA256: $hash" 'OK'

    $zip = Join-Path $dist "HungHUB-v$version-deploy.zip"
    if (Test-Path $zip) { Remove-Item $zip -Force }
    Compress-Archive -Path (Join-Path $staging '*') -DestinationPath $zip -CompressionLevel Optimal
    $zipHash = (Get-FileHash -Algorithm SHA256 $zip).Hash.ToLower()
    Set-Content -Path "$zip.sha256" -Value "$zipHash  $(Split-Path $zip -Leaf)" -Encoding ASCII
    $allSums = @(
        "$hash  $(Split-Path $installer -Leaf)",
        "$zipHash  $(Split-Path $zip -Leaf)"
    )
    Set-Content -Path (Join-Path $dist 'SHA256SUMS.txt') -Value $allSums -Encoding ASCII
    Write-Log ("ZIP: {0} ({1:N1} MB)" -f $zip, ((Get-Item $zip).Length / 1MB)) 'OK'
    Write-Log "ZIP SHA256: $zipHash" 'OK'
    Write-Log "Xong. Log: $logFile" 'OK'
    exit 0
} finally {
    Pop-Location
}
