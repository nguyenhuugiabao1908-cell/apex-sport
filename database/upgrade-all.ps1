# Backs up apex_sport, applies migrations 06-11, then moves temporary JSON data into MySQL.
# Safe to run again. The root password is typed locally and never saved.
param(
    [int]$Port = 3306,
    [string]$MySqlBin = 'C:\Program Files\MySQL\MySQL Server 8.4\bin',
    [string]$RuntimeDir,
    [string]$BackupDir,
    [switch]$TestMode
)
$ErrorActionPreference = 'Stop'
$utf8 = New-Object Text.UTF8Encoding($false)
$root = Split-Path $PSScriptRoot -Parent
if (-not $RuntimeDir) { $RuntimeDir = Join-Path $root 'backend\runtime' }
if (-not $BackupDir) { $BackupDir = Join-Path $root '_backup' }

function Invoke-Tool([string]$Exe, [string]$Arguments, [string]$InputText) {
    $info = New-Object Diagnostics.ProcessStartInfo
    $info.FileName = Join-Path $MySqlBin $Exe
    $info.Arguments = "--no-defaults --protocol=TCP --host=127.0.0.1 --port=$Port --user=root --default-character-set=utf8mb4 $Arguments"
    $info.UseShellExecute = $false; $info.CreateNoWindow = $true
    $info.RedirectStandardInput = $true; $info.RedirectStandardOutput = $true; $info.RedirectStandardError = $true
    $info.EnvironmentVariables['MYSQL_PWD'] = $script:plain
    $process = New-Object Diagnostics.Process
    $process.StartInfo = $info
    [void]$process.Start()
    $out = $process.StandardOutput.ReadToEndAsync()
    $err = $process.StandardError.ReadToEndAsync()
    if ($InputText) {
        $bytes = $utf8.GetBytes($InputText)
        $process.StandardInput.BaseStream.Write($bytes, 0, $bytes.Length)
    }
    $process.StandardInput.Close()
    if (-not $process.WaitForExit(120000)) { $process.Kill(); throw "$Exe qua thoi gian cho." }
    [void]$out.GetAwaiter().GetResult()
    if ($process.ExitCode -ne 0) { throw $err.GetAwaiter().GetResult() }
}

$script:plain = ''
$ok = $false
try {
    Write-Host 'APEX SPORT - NANG CAP DATABASE (ban 06 den 11)' -ForegroundColor Cyan
    if (-not $TestMode) {
        Write-Host 'Can mat khau ROOT MySQL (mat khau mo Workbench), khong phai mat khau Admin website.'
        for ($attempt = 1; $attempt -le 3; $attempt++) {
            $secret = Read-Host "Mat khau ROOT MySQL (lan $attempt/3)" -AsSecureString
            $script:plain = (New-Object Net.NetworkCredential('', $secret)).Password
            try { Invoke-Tool 'mysql.exe' '--batch' 'SELECT 1;'; break }
            catch { if ($attempt -eq 3) { throw }; Write-Host 'Khong ket noi duoc. Nhap lai.' -ForegroundColor Yellow }
        }
        # The running website caches the old structure, so it must be stopped first.
        foreach ($conn in @(Get-NetTCPConnection -LocalPort 3000 -State Listen -ErrorAction SilentlyContinue)) {
            $proc = Get-Process -Id $conn.OwningProcess -ErrorAction SilentlyContinue
            if ($proc -and $proc.ProcessName -eq 'node') { Stop-Process -Id $proc.Id -Force }
        }
    }

    New-Item -ItemType Directory -Force (Join-Path $BackupDir 'database') | Out-Null
    $dump = Join-Path $BackupDir ('database\apex_sport_' + (Get-Date -Format 'yyyyMMdd_HHmmss') + '.sql')
    Write-Host '1/3 Sao luu database...'
    Invoke-Tool 'mysqldump.exe' ('--single-transaction --routines --databases apex_sport --result-file="' + $dump + '"') ''
    Write-Host "    Da luu: $dump"

    Write-Host '2/3 Nang cap cau truc bang...'
    foreach ($name in '06_user_addresses', '07_shipping_workflow', '08_voucher_warehouse', '09_qr_payment_flow', '10_customer_tier', '11_product_reviews') {
        $sql = [IO.File]::ReadAllText((Join-Path $PSScriptRoot "$name.sql"), $utf8)
        Invoke-Tool 'mysql.exe' '--batch' "SET NAMES utf8mb4;`n$sql`n"
        Write-Host "    Xong $name.sql"
    }

    Write-Host '3/3 Chuyen du lieu tam (JSON) vao MySQL...'
    & node.exe (Join-Path $root 'backend\scripts\import-runtime-data.js') $RuntimeDir (Join-Path $BackupDir 'runtime-da-chuyen')
    if ($LASTEXITCODE -ne 0) { throw 'Chuyen du lieu that bai. Du lieu JSON van con nguyen.' }

    $ok = $true
    Write-Host 'NANG CAP THANH CONG.' -ForegroundColor Green
    if (-not $TestMode) { & (Join-Path $root 'start-backend.ps1') }
} catch {
    Write-Host $_.Exception.Message -ForegroundColor Red
} finally {
    $script:plain = ''
    if (-not $TestMode) { [void](Read-Host 'Nhan Enter de dong cua so') }
}
if (-not $ok) { exit 1 }
