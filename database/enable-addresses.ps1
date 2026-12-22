# Adds the user_addresses table to MySQL without replacing existing business rows.
$ErrorActionPreference = 'Stop'
$utf8 = New-Object Text.UTF8Encoding($false)
try {
    Write-Host 'APEX SPORT - KICH HOAT BANG SO DIA CHI (user_addresses)' -ForegroundColor Cyan
    Write-Host 'Them bang user_addresses vao MySQL tren may. Giu nguyen du lieu hien tai.'
    Write-Host 'Can mat khau ROOT MySQL (ket noi Workbench).'
    $sql = [IO.File]::ReadAllText((Join-Path $PSScriptRoot '06_user_addresses.sql'), $utf8)
    for ($attempt = 1; $attempt -le 3; $attempt++) {
        $secret = Read-Host "Mat khau ROOT MySQL (lan $attempt/3)" -AsSecureString
        $pointer = [IntPtr]::Zero
        $info = New-Object Diagnostics.ProcessStartInfo
        $process = New-Object Diagnostics.Process
        try {
            $info.FileName = 'C:\Program Files\MySQL\MySQL Server 8.4\bin\mysql.exe'
            $info.Arguments = '--no-defaults --protocol=TCP --host=127.0.0.1 --port=3306 --user=root --default-character-set=utf8mb4 --batch --connect-timeout=5'
            $info.UseShellExecute = $false; $info.CreateNoWindow = $true
            $info.RedirectStandardInput = $true; $info.RedirectStandardOutput = $true; $info.RedirectStandardError = $true
            $pointer = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secret)
            $info.EnvironmentVariables['MYSQL_PWD'] = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($pointer)
            $process.StartInfo = $info
            [void]$process.Start()
            $info.EnvironmentVariables.Remove('MYSQL_PWD')
            $errorTask = $process.StandardError.ReadToEndAsync()
            $bytes = $utf8.GetBytes("SET NAMES utf8mb4;`n$sql`n")
            $process.StandardInput.BaseStream.Write($bytes, 0, $bytes.Length)
            $process.StandardInput.Close()
            if (-not $process.WaitForExit(30000)) { $process.Kill(); throw 'MySQL timed out.' }
            $errorText = $errorTask.GetAwaiter().GetResult()
            if ($process.ExitCode -eq 0) {
                Write-Host 'DA TAO BANG user_addresses THANH CONG.' -ForegroundColor Green
                break
            }
            if ($errorText -notmatch '1045' -or $attempt -eq 3) { throw 'Khong the tao bang user_addresses. Kiem tra mat khau root.' }
            Write-Host 'MySQL tu choi mat khau. Vui long nhap lai.' -ForegroundColor Yellow
        } finally {
            $info.EnvironmentVariables.Remove('MYSQL_PWD')
            if ($pointer -ne [IntPtr]::Zero) { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($pointer) }
            $secret.Dispose(); $process.Dispose()
        }
    }
} catch {
    Write-Host $_.Exception.Message -ForegroundColor Red
} finally { [void](Read-Host 'Nhan Enter de dong cua so') }
