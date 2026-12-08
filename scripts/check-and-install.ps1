param([switch]$CheckOnly)
[Console]::OutputEncoding = New-Object System.Text.UTF8Encoding($false)
$OutputEncoding = New-Object System.Text.UTF8Encoding($false)
$ErrorActionPreference = 'Continue'
$root = Split-Path -Parent $PSScriptRoot
$logDir = Join-Path $PSScriptRoot 'logs'
New-Item -ItemType Directory -Force -Path $logDir | Out-Null
$logFile = Join-Path $logDir ("check-install-{0}.log" -f (Get-Date -Format 'yyyyMMdd-HHmmss'))
$warnings = New-Object System.Collections.Generic.List[string]
$blockers = New-Object System.Collections.Generic.List[string]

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
function Add-Blocker([string]$m) { $blockers.Add($m); Write-Log $m 'ERROR' }
function Add-Warning([string]$m) { $warnings.Add($m); Write-Log $m 'WARN' }

Write-Log '=== Hùng HUB · Kiểm tra máy cửa hàng ==='
$isAdmin = ([Security.Principal.WindowsPrincipal] [Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)
Write-Log ("Quyền Administrator: {0}" -f $(if ($isAdmin) { 'Có' } else { 'Không' }))
if (-not $isAdmin -and -not $CheckOnly) {
    Write-Log 'Cần quyền Administrator để thêm firewall rule. Đang yêu cầu nâng quyền...' 'WARN'
    try {
        Start-Process powershell.exe -Verb RunAs -ArgumentList "-NoProfile -ExecutionPolicy Bypass -File `"$PSCommandPath`""
    } catch {
        Add-Blocker 'Không thể nâng quyền Administrator. Chuột phải file .bat và chọn Run as administrator.'
    }
    if ($blockers.Count -gt 0) { exit 1 }
    exit 0
}

$os = [Environment]::OSVersion.Version
Write-Log ("Windows {0}.{1} build {2}" -f $os.Major, $os.Minor, $os.Build)
if ($os.Major -lt 10) { Add-Blocker 'Cần Windows 10 trở lên.' }

$drive = Get-PSDrive -Name ($env:SystemDrive.TrimEnd(':')) -ErrorAction SilentlyContinue
if ($drive) {
    $freeGb = [math]::Round($drive.Free / 1GB, 1)
    Write-Log ("Dung lượng trống ổ {0}: {1} GB" -f $env:SystemDrive, $freeGb)
    if ($drive.Free -lt 2GB) { Add-Blocker 'Cần tối thiểu 2 GB trống để cài và vận hành.' }
}

$port = 8443
$listener = Get-NetTCPConnection -LocalPort $port -State Listen -ErrorAction SilentlyContinue
if ($listener) {
    $owner = ($listener | Select-Object -First 1).OwningProcess
    $name = (Get-Process -Id $owner -ErrorAction SilentlyContinue).ProcessName
    Add-Warning "Cổng $port đang bị chiếm bởi $name (PID $owner). Đổi cổng trong Cài đặt → Mạng hoặc tắt ứng dụng đó."
} else {
    Write-Log "Cổng $port đang trống." 'OK'
}

$appData = Join-Path $env:APPDATA 'HungHUB'
try {
    New-Item -ItemType Directory -Force -Path $appData | Out-Null
    $probe = Join-Path $appData ".write-test-$([guid]::NewGuid().ToString('N')).tmp"
    Set-Content -Path $probe -Value 'ok' -Encoding ASCII
    Remove-Item $probe -Force
    Write-Log "Quyền ghi dữ liệu: OK ($appData)" 'OK'
} catch {
    Add-Blocker "Không ghi được thư mục dữ liệu $appData. Kiểm tra quyền tài khoản/ổ đĩa."
}

$vc = Join-Path $env:SystemRoot 'System32\vcruntime140.dll'
$vc1 = Join-Path $env:SystemRoot 'System32\vcruntime140_1.dll'
if ((Test-Path $vc) -and (Test-Path $vc1)) {
    Write-Log 'Visual C++ runtime: OK' 'OK'
} else {
    $candidates = @(
        (Join-Path $root 'runtime\vc_redist.x64.exe'),
        (Join-Path $root 'build\vc_redist.x64.exe')
    )
    $runtime = $candidates | Where-Object { Test-Path $_ } | Select-Object -First 1
    if ($CheckOnly) {
        Add-Warning 'Thiếu Visual C++ 2015-2022 x64 runtime. Bản cài sẽ tự cài từ runtime đi kèm khi chạy không có -CheckOnly.'
    } elseif (-not $runtime) {
        Add-Warning 'Thiếu VC++ runtime và không thấy runtime\vc_redist.x64.exe trong gói. Cài thủ công từ Microsoft.'
    } elseif (-not $isAdmin) {
        Add-Warning 'Thiếu VC++ runtime nhưng chưa có quyền Administrator để cài. Chạy file BAT bằng Run as administrator.'
    } else {
        try {
            Write-Log 'Đang cài Visual C++ 2015-2022 x64 runtime...'
            $proc = Start-Process -FilePath $runtime -ArgumentList '/install', '/quiet', '/norestart' -Wait -PassThru
            if ($proc.ExitCode -ne 0) { Add-Warning "VC++ runtime trả mã $($proc.ExitCode)." }
            if ((Test-Path $vc) -and (Test-Path $vc1)) { Write-Log 'Visual C++ runtime: đã cài.' 'OK' }
            else { Add-Warning 'Vẫn thiếu VC++ runtime sau khi cài.' }
        } catch {
            Add-Warning "Không cài được VC++ runtime: $($_.Exception.Message)"
        }
    }
}

$ruleName = 'Hùng HUB Customer Web (Private)'
$existingRule = Get-NetFirewallRule -DisplayName $ruleName -ErrorAction SilentlyContinue
if ($existingRule) {
    Write-Log 'Firewall rule Private: đã có.' 'OK'
} elseif ($isAdmin -and -not $CheckOnly) {
    try {
        New-NetFirewallRule -DisplayName $ruleName -Direction Inbound -Action Allow -Protocol TCP -LocalPort $port -Profile Private | Out-Null
        Write-Log 'Đã thêm firewall rule Private cho cổng 8443.' 'OK'
    } catch {
        Add-Warning "Không thêm được firewall rule: $($_.Exception.Message)"
    }
} else {
    Add-Warning 'Chưa có firewall rule Private cho cổng 8443 (chạy as Administrator để tự thêm).'
}

$installer = $null
$patterns = @(
    (Join-Path $root 'HungHUB-Setup-*.exe'),
    (Join-Path $root 'release\HungHUB-Setup-*.exe'),
    (Join-Path $root 'dist\HungHUB-Setup-*.exe')
)
foreach ($p in $patterns) {
    $found = Get-ChildItem -Path $p -ErrorAction SilentlyContinue | Sort-Object LastWriteTime -Descending | Select-Object -First 1
    if ($found) { $installer = $found.FullName; break }
}
if ($installer) { Write-Log "Installer: $installer" 'OK' } else { Add-Blocker 'Không tìm thấy HungHUB-Setup-*.exe cạnh thư mục scripts.' }

$installed = Get-ItemProperty 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall\*' -ErrorAction SilentlyContinue |
    Where-Object { $_.DisplayName -like '*Hùng HUB*' } | Select-Object -First 1
if ($installed) { Write-Log ("Đã cài trước đó: " + $installed.DisplayName + " " + $installed.DisplayVersion) }

if ($blockers.Count -gt 0) {
    Write-Log '=== CÓ LỖI CẦN XỬ LÝ TRƯỚC KHI CÀI ===' 'ERROR'
    $blockers | ForEach-Object { Write-Host " - $_" -ForegroundColor Red }
    Write-Log "Log: $logFile"
    exit 1
}

if ($CheckOnly) {
    Write-Log '=== CHECK-ONLY: máy đủ điều kiện cơ bản. Chưa cài đặt. ===' 'OK'
    if ($warnings.Count -gt 0) { $warnings | ForEach-Object { Write-Host "Cảnh báo: $_" -ForegroundColor Yellow } }
    Write-Log "Log: $logFile"
    exit 0
}

Write-Log 'Đang mở installer. Làm theo hướng dẫn trên màn hình...'
$proc = Start-Process -FilePath $installer -ArgumentList '/currentuser' -PassThru -Wait
if ($proc.ExitCode -ne 0) {
    Add-Blocker "Installer kết thúc với mã $($proc.ExitCode). Xem log cài đặt hoặc chạy lại bằng Run as administrator."
    exit 1
}

$installed = Get-ItemProperty 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall\*' -ErrorAction SilentlyContinue |
    Where-Object { $_.DisplayName -like '*Hùng HUB*' } | Select-Object -First 1
if ($installed) {
    Write-Log ("Cài đặt thành công: " + $installed.DisplayName + " " + $installed.DisplayVersion) 'OK'
    Write-Log ("Thư mục: " + $installed.InstallLocation)
} else {
    Add-Warning 'Installer đã chạy nhưng chưa thấy mục Hùng HUB trong Apps. Kiểm tra lại hoặc mở app từ Start Menu.'
}
Write-Log 'Mở Hùng HUB, làm theo wizard và kiểm tra Dashboard/Customer Web.' 'OK'
Write-Log "Log: $logFile"
if ($warnings.Count -gt 0) { $warnings | ForEach-Object { Write-Host "Cảnh báo: $_" -ForegroundColor Yellow } }
exit 0
