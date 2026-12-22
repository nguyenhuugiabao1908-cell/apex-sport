$ErrorActionPreference = 'Stop'
$utf8 = New-Object Text.UTF8Encoding($false)
$backendRoot = Split-Path -Parent $PSScriptRoot
$projectRoot = Split-Path -Parent $backendRoot
$statusFile = Join-Path $backendRoot 'setup-result.json'
$envFile = Join-Path $projectRoot '.env'
$password = $null
function Save-SetupStatus([string]$Status, [string]$Message) {
    [IO.File]::WriteAllText($statusFile, (@{status=$Status;message=$Message;updatedAt=[DateTimeOffset]::Now.ToString('o')} | ConvertTo-Json), $utf8)
}
try {
    if (Test-Path -LiteralPath $envFile) {
        Save-SetupStatus 'existing_configuration' 'A local .env already exists and was preserved.'
        Write-Host 'Da co cau hinh .env, giu nguyen cau hinh hien tai.'
        return
    }
    Write-Host 'CAU HINH BACKEND APEX SPORT' -ForegroundColor Cyan
    Write-Host 'Nhap mat khau ROOT MySQL MOI ban da dat. Mat khau root khong duoc luu.'
    Write-Host 'Chuong trinh tao tai khoan rieng, chi co quyen du lieu tren database apex_sport.'
    Save-SetupStatus 'awaiting_password' 'Waiting for the local MySQL root password to create a restricted application account.'
    $password = Read-Host 'Mat khau root MySQL' -AsSecureString
    $random = New-Object byte[] 32
    $rng = New-Object Security.Cryptography.RNGCryptoServiceProvider
    $rng.GetBytes($random)
    $appSecret = ([BitConverter]::ToString($random).Replace('-', '').ToLowerInvariant()) + 'aA7!'
    $appUser = 'apex_web_' + [Guid]::NewGuid().ToString('N').Substring(0,8)
    $rng.GetBytes($random)
    $resetSecret = [BitConverter]::ToString($random).Replace('-', '').ToLowerInvariant()
    $rng.Dispose()
    $sql = "CREATE USER '$appUser'@'localhost' IDENTIFIED BY '$appSecret'; GRANT SELECT, INSERT, UPDATE, DELETE ON apex_sport.* TO '$appUser'@'localhost'; SELECT COUNT(*) FROM apex_sport.products;"
    $info = New-Object Diagnostics.ProcessStartInfo
    $info.FileName = 'C:\Program Files\MySQL\MySQL Server 8.4\bin\mysql.exe'
    $info.Arguments = '--no-defaults --protocol=TCP --host=127.0.0.1 --port=3306 --user=root --batch --skip-column-names --connect-timeout=5'
    $info.UseShellExecute = $false; $info.CreateNoWindow = $true
    $info.RedirectStandardInput = $true; $info.RedirectStandardOutput = $true; $info.RedirectStandardError = $true
    $info.StandardOutputEncoding = $utf8; $info.StandardErrorEncoding = $utf8
    $ptr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($password)
    try {
        $info.EnvironmentVariables['MYSQL_PWD'] = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($ptr)
        $process = New-Object Diagnostics.Process
        $process.StartInfo = $info
        [void]$process.Start()
        $info.EnvironmentVariables.Remove('MYSQL_PWD')
        $outTask = $process.StandardOutput.ReadToEndAsync()
        $errTask = $process.StandardError.ReadToEndAsync()
        $process.StandardInput.WriteLine($sql)
        $process.StandardInput.Close()
        if (-not $process.WaitForExit(15000)) { $process.Kill(); throw 'MySQL connection timed out.' }
        $errorText = $errTask.GetAwaiter().GetResult()
        if ($process.ExitCode -ne 0) { throw 'MySQL did not accept the connection or application-account setup. Check the root password and permissions.' }
        $process.Dispose()
    } finally {
        $info.EnvironmentVariables.Remove('MYSQL_PWD')
        [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($ptr)
    }
    $envText = "HOST=127.0.0.1`nPORT=3000`nDB_HOST=127.0.0.1`nDB_PORT=3306`nDB_NAME=apex_sport`nDB_USER=$appUser`nDB_PASSWORD=$appSecret`nRESET_SECRET=$resetSecret`nDEMO_RESET_CODES=true`n"
    [IO.File]::WriteAllText($envFile, $envText, $utf8)
    $acl = New-Object Security.AccessControl.FileSecurity
    $acl.SetAccessRuleProtection($true, $false)
    $identity = [Security.Principal.WindowsIdentity]::GetCurrent()
    foreach ($sidText in @($identity.User.Value,'S-1-5-18','S-1-5-32-544')) {
        $sid = New-Object Security.Principal.SecurityIdentifier($sidText)
        $acl.AddAccessRule((New-Object Security.AccessControl.FileSystemAccessRule($sid, 'FullControl', 'Allow')))
    }
    Set-Acl -LiteralPath $envFile -AclObject $acl
    $appSecret=$null; $resetSecret=$null; $envText=$null; $sql=$null
    Save-SetupStatus 'success' 'Restricted MySQL application account created; credentials saved only in the local ignored .env file.'
    Write-Host 'CAU HINH THANH CONG. Backend se duoc khoi dong sau khi hoan tat code.' -ForegroundColor Green
} catch {
    Save-SetupStatus 'failed' $_.Exception.Message
    Write-Host $_.Exception.Message -ForegroundColor Red
} finally {
    if ($null -ne $password) { $password.Dispose() }
    [void](Read-Host 'Nhan Enter de dong cua so')
}
