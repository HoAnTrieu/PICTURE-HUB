param()
[Console]::OutputEncoding = New-Object System.Text.UTF8Encoding($false)
$OutputEncoding = New-Object System.Text.UTF8Encoding($false)
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$logDir = Join-Path $PSScriptRoot 'logs'
New-Item -ItemType Directory -Force -Path $logDir | Out-Null
$logFile = Join-Path $logDir ("setup-dev-{0}.log" -f (Get-Date -Format 'yyyyMMdd-HHmmss'))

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

function Refresh-Path {
    $env:Path = [Environment]::GetEnvironmentVariable('Path', 'Machine') + ';' + [Environment]::GetEnvironmentVariable('Path', 'User')
    $bunBin = Join-Path $env:USERPROFILE '.bun\bin'
    if (Test-Path $bunBin) { $env:Path = "$bunBin;$env:Path" }
}

function Fail([string]$Message) {
    Write-Log $Message 'ERROR'
    Write-Log "Log: $logFile" 'ERROR'
    exit 1
}

Write-Log '=== Hùng HUB · Thiết lập môi trường phát triển ==='
Write-Log 'Internet ở bước này chỉ dùng để cài Git/Bun/dependency; ứng dụng chạy local-only.' 'WARN'
$os = [Environment]::OSVersion.Version
Write-Log ("Windows {0}.{1} build {2}" -f $os.Major, $os.Minor, $os.Build)
if ($os.Major -lt 10) { Fail 'Cần Windows 10 trở lên.' }

# Git
if (-not (Get-Command git -ErrorAction SilentlyContinue)) {
    Write-Log 'Chưa có Git, đang cài...' 'WARN'
    $installed = $false
    if (Get-Command winget -ErrorAction SilentlyContinue) {
        try {
            & winget install --id Git.Git -e --source winget --accept-source-agreements --accept-package-agreements --silent
            $installed = $LASTEXITCODE -eq 0
        } catch {
            Write-Log 'winget không cài được Git, thử installer chính thức.' 'WARN'
        }
        Refresh-Path
    }
    if (-not (Get-Command git -ErrorAction SilentlyContinue)) {
        try {
            $gitInstaller = Join-Path $env:TEMP 'Git-64-bit.exe'
            Invoke-WebRequest -UseBasicParsing -Uri 'https://github.com/git-for-windows/git/releases/latest/download/Git-64-bit.exe' -OutFile $gitInstaller
            Start-Process -FilePath $gitInstaller -ArgumentList '/VERYSILENT', '/NORESTART', '/NOCANCEL', '/SP-' -Wait
            Refresh-Path
        } catch {
            Write-Log 'Không tự cài được Git.' 'WARN'
        }
    }
    if (-not (Get-Command git -ErrorAction SilentlyContinue)) {
        Fail 'Thiếu Git. Cài Git for Windows thủ công từ https://git-scm.com/download/win rồi chạy lại script.'
    }
}
Write-Log ("Git: " + ((git --version) -join ' ')) 'OK'

# Bun
if (-not (Get-Command bun -ErrorAction SilentlyContinue)) {
    Write-Log 'Chưa có Bun, đang cài...' 'WARN'
    if (Get-Command winget -ErrorAction SilentlyContinue) {
        try {
            & winget install --id Oven-sh.Bun -e --source winget --accept-source-agreements --accept-package-agreements --silent
        } catch {
            Write-Log 'winget không cài được Bun, thử installer chính thức.' 'WARN'
        }
        Refresh-Path
    }
    if (-not (Get-Command bun -ErrorAction SilentlyContinue)) {
        try {
            Invoke-RestMethod https://bun.sh/install.ps1 | Invoke-Expression
            Refresh-Path
        } catch {
            Fail 'Không cài được Bun. Tải tại https://bun.sh rồi chạy lại.'
        }
    }
}
if (-not (Get-Command bun -ErrorAction SilentlyContinue)) { Fail 'Thiếu Bun.' }
Write-Log ("Bun: " + ((bun --version) -join ' ')) 'OK'

Write-Log 'Python/Visual Studio Build Tools không bắt buộc: SQLite dùng node:sqlite, sharp dùng N-API prebuilt.'
Push-Location $root
try {
    Write-Log 'Đang cài dependency...'
    & bun install
    if ($LASTEXITCODE -ne 0) { Fail 'bun install thất bại.' }

    $electron = Join-Path $root 'node_modules\electron\dist\electron.exe'
    if (-not (Test-Path $electron)) {
        Write-Log 'Đang tải Electron binary...'
        & bunx install-electron
        if ($LASTEXITCODE -ne 0) { Fail 'Tải Electron thất bại.' }
    }
    Write-Log 'Electron binary: OK' 'OK'

    Write-Log 'Đang build main + admin + customer web...'
    & bun run build
    if ($LASTEXITCODE -ne 0) { Fail 'Build thất bại.' }

    Write-Log 'Đang chạy typecheck + tests...'
    & bun run check
    if ($LASTEXITCODE -ne 0) { Fail 'Kiểm thử thất bại.' }

    Write-Log 'Môi trường phát triển đã sẵn sàng. Chạy: bun run start' 'OK'
    Write-Log "Log: $logFile"
    exit 0
} finally {
    Pop-Location
}
