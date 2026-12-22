# Only adds the audit table; never imports seed or changes existing business rows.
$ErrorActionPreference = 'Stop'
$utf8 = New-Object Text.UTF8Encoding($false)
$resultFile = Join-Path $PSScriptRoot 'history-result.json'
function Save-Result([string]$Status, [string]$Message) {
    [IO.File]::WriteAllText($resultFile, (@{status=$Status;message=$Message;updatedAt=[DateTimeOffset]::Now.ToString('o')} | ConvertTo-Json), $utf8)
}
try {
    Write-Host 'APEX SPORT - BAT LICH SU THAY DOI' -ForegroundColor Cyan
    Write-Host 'Them bang audit_logs vao MySQL tren may. Giu nguyen du lieu hien tai.'
    Write-Host 'Can mat khau ROOT MySQL (ket noi Workbench), khong phai mat khau Admin website.'
    Write-Host 'Mat khau chi dung trong phien nay, khong duoc luu vao tep.'
    $sql = [IO.File]::ReadAllText((Join-Path $PSScriptRoot '04_audit_logs.sql'), $utf8)
    for ($attempt=1; $attempt -le 3; $attempt++) {
        Save-Result 'awaiting_password' 'Waiting for the MySQL root password in the local window.'
        $secret = Read-Host "Mat khau ROOT MySQL (lan $attempt/3)" -AsSecureString
        $pointer = [IntPtr]::Zero
        $info = New-Object Diagnostics.ProcessStartInfo
        $process = New-Object Diagnostics.Process
        try {
            $info.FileName = 'C:\Program Files\MySQL\MySQL Server 8.4\bin\mysql.exe'
            $info.Arguments = '--no-defaults --protocol=TCP --host=127.0.0.1 --port=3306 --user=root --default-character-set=utf8mb4 --batch --connect-timeout=5'
            $info.UseShellExecute=$false; $info.CreateNoWindow=$true
            $info.RedirectStandardInput=$true; $info.RedirectStandardOutput=$true; $info.RedirectStandardError=$true
            $pointer=[Runtime.InteropServices.Marshal]::SecureStringToBSTR($secret)
            $info.EnvironmentVariables['MYSQL_PWD']=[Runtime.InteropServices.Marshal]::PtrToStringBSTR($pointer)
            $process.StartInfo=$info
            [void]$process.Start()
            $info.EnvironmentVariables.Remove('MYSQL_PWD')
            $outputTask=$process.StandardOutput.ReadToEndAsync()
            $errorTask=$process.StandardError.ReadToEndAsync()
            $bytes=$utf8.GetBytes("SET NAMES utf8mb4;`n$sql`n")
            $process.StandardInput.BaseStream.Write($bytes,0,$bytes.Length)
            $process.StandardInput.Close()
            if (-not $process.WaitForExit(30000)) { $process.Kill(); throw 'MySQL timed out.' }
            $errorText=$errorTask.GetAwaiter().GetResult()
            if ($process.ExitCode -eq 0) {
                Save-Result 'success' 'audit_logs is available; existing data preserved.'
                Write-Host 'DA BAT LICH SU. Bang audit_logs da san sang.' -ForegroundColor Green
                break
            }
            if ($errorText -notmatch '1045' -or $attempt -eq 3) { throw 'Khong the tao bang. Kiem tra mat khau root va quyen tao bang trong Workbench.' }
            Write-Host 'MySQL tu choi mat khau. Vui long nhap lai.' -ForegroundColor Yellow
        } finally {
            $info.EnvironmentVariables.Remove('MYSQL_PWD')
            if ($pointer -ne [IntPtr]::Zero) { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($pointer) }
            $secret.Dispose(); $process.Dispose()
        }
    }
} catch {
    Save-Result 'failed' $_.Exception.Message
    Write-Host $_.Exception.Message -ForegroundColor Red
} finally { [void](Read-Host 'Nhan Enter de dong cua so') }
