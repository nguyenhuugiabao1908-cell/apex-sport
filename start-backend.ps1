param([switch]$NoBrowser)
$ErrorActionPreference = 'Stop'
$projectRoot = $PSScriptRoot
$runtimeDir = Join-Path $projectRoot 'backend\runtime'
$address = 'http://127.0.0.1:3000'
function Test-ApexReady {
    try {
        $health = Invoke-RestMethod -Uri ($address + '/api/health') -TimeoutSec 2
        return ($health.ok -eq $true -and $health.database -eq 'mysql' -and $health.buyNow -eq $true -and $health.shipper -eq $true -and $health.vouchers -eq $true -and $health.qrPayment -eq $true)
    } catch { return $false }
}
function Stop-Port3000IfStale {
    $latestBackendEdit = (Get-ChildItem -Path (Join-Path $projectRoot 'backend') -Recurse -File -Filter '*.js' | Sort-Object LastWriteTime -Descending | Select-Object -First 1).LastWriteTime
    $listeners = Get-NetTCPConnection -LocalPort 3000 -State Listen -ErrorAction SilentlyContinue
    foreach ($conn in $listeners) {
        $proc = Get-Process -Id $conn.OwningProcess -ErrorAction SilentlyContinue
        if ($proc -and $proc.ProcessName -eq 'node') {
            if (-not (Test-ApexReady) -or ($latestBackendEdit -and $proc.StartTime -lt $latestBackendEdit)) {
                Stop-Process -Id $proc.Id -Force -ErrorAction SilentlyContinue
                Start-Sleep -Milliseconds 400
            }
        }
    }
}
try {
    if (-not (Test-Path -LiteralPath (Join-Path $projectRoot '.env'))) {
        throw 'Chua cau hinh MySQL. Chay backend\scripts\setup-db.ps1 truoc (xem README.md).'
    }
    if (-not (Test-Path -LiteralPath (Join-Path $projectRoot 'node_modules\express'))) {
        throw 'Chua cai thu vien. Mo terminal tai thu muc du an va chay npm.cmd install.'
    }
    Stop-Port3000IfStale
    if (-not (Test-ApexReady)) {
        $nodeProgram = (Get-Command node.exe -ErrorAction Stop).Source
        New-Item -Path $runtimeDir -ItemType Directory -Force | Out-Null
        $serverProcess = Start-Process -FilePath $nodeProgram -ArgumentList @('backend/server.js') -WorkingDirectory $projectRoot -WindowStyle Hidden -RedirectStandardOutput (Join-Path $runtimeDir 'server.log') -RedirectStandardError (Join-Path $runtimeDir 'server-error.log') -PassThru
        [IO.File]::WriteAllText((Join-Path $runtimeDir 'server.pid'), [string]$serverProcess.Id)
        $ready = $false
        for ($attempt = 0; $attempt -lt 25; $attempt++) {
            if (Test-ApexReady) { $ready = $true; break }
            if ($serverProcess.HasExited) { break }
            Start-Sleep -Milliseconds 300
        }
        if (-not $ready) { throw 'Backend chua khoi dong. Xem backend\runtime\server-error.log.' }
    }
    Write-Host ('APEX SPORT: ' + $address) -ForegroundColor Green
    Write-Host 'Website dang doc va ghi du lieu vao MySQL apex_sport.'
    Write-Host 'Khong dung Live Server cong 5500.'
    if (-not $NoBrowser) { Start-Process -FilePath $address }
} catch {
    Write-Host $_.Exception.Message -ForegroundColor Red
    exit 1
}
