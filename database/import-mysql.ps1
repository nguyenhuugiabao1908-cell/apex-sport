param(
    [string]$ServerAddress = '127.0.0.1',
    [ValidateRange(1, 65535)][int]$Port = 3306,
    [ValidatePattern('^[A-Za-z0-9_.@-]+$')][string]$MySqlUser = 'root',
    [string]$MySqlBin = 'C:\Program Files\MySQL\MySQL Server 8.4\bin',
    [System.Security.SecureString]$Password,
    [switch]$SkipPause
)

# Run interactively. Password is entered locally, never saved or put in arguments.
$ErrorActionPreference = 'Stop'
$utf8 = New-Object System.Text.UTF8Encoding($false)
$mysqlExe = Join-Path $MySqlBin 'mysql.exe'
$resultPath = Join-Path $PSScriptRoot 'import-result.json'
$databaseName = 'apex_sport'
$script:securePassword = $null
$script:stage = 'starting'
$startedAt = [DateTimeOffset]::Now.ToString('o')

function Save-ImportStatus([string]$Status, [string]$Message, $Details = $null) {
    $record = [ordered]@{
        status = $Status; stage = $script:stage; database = $databaseName
        host = $ServerAddress; port = $Port; startedAt = $startedAt
        updatedAt = [DateTimeOffset]::Now.ToString('o'); message = $Message; details = $Details
    }
    [System.IO.File]::WriteAllText($resultPath, ($record | ConvertTo-Json -Depth 6), $utf8)
}

function Invoke-MySql([string]$Sql) {
    if ($ServerAddress -notmatch '^[A-Za-z0-9_.-]+$') { throw 'Invalid host name.' }
    $info = New-Object System.Diagnostics.ProcessStartInfo
    $info.FileName = $mysqlExe
    $info.Arguments = "--no-defaults --protocol=TCP --host=$ServerAddress --port=$Port --user=$MySqlUser --default-character-set=utf8mb4 --batch --raw --skip-column-names --connect-timeout=5"
    $info.UseShellExecute = $false
    $info.CreateNoWindow = $true
    $info.RedirectStandardInput = $true
    $info.RedirectStandardOutput = $true
    $info.RedirectStandardError = $true
    $info.StandardOutputEncoding = $utf8
    $info.StandardErrorEncoding = $utf8
    $pointer = [IntPtr]::Zero
    $process = New-Object System.Diagnostics.Process
    try {
        $pointer = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($script:securePassword)
        $info.EnvironmentVariables['MYSQL_PWD'] = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($pointer)
        $process.StartInfo = $info
        [void]$process.Start()
        $info.EnvironmentVariables.Remove('MYSQL_PWD')
        $stdout = $process.StandardOutput.ReadToEndAsync()
        $stderr = $process.StandardError.ReadToEndAsync()
        $inputBytes = $utf8.GetBytes("SET NAMES utf8mb4;`n" + $Sql + "`n")
        $process.StandardInput.BaseStream.Write($inputBytes, 0, $inputBytes.Length)
        $process.StandardInput.BaseStream.Flush()
        $process.StandardInput.Close()
        if (-not $process.WaitForExit(60000)) {
            $process.Kill()
            throw 'MySQL request timed out.'
        }
        $outputText = $stdout.GetAwaiter().GetResult()
        $errorText = $stderr.GetAwaiter().GetResult()
        if ($process.ExitCode -ne 0) { throw $errorText.Trim() }
        return $outputText.Replace("`r`n", "`n").Trim()
    } finally {
        $info.EnvironmentVariables.Remove('MYSQL_PWD')
        if ($pointer -ne [IntPtr]::Zero) { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($pointer) }
        $process.Dispose()
    }
}

function Markdown-Cell([string]$Value) {
    return $Value.Replace('|', '\|').Replace("`r", ' ').Replace("`n", ' ')
}

try {
    if (-not (Test-Path -LiteralPath $mysqlExe)) { throw "MySQL client not found: $mysqlExe" }
    Write-Host 'APEX SPORT - TAO CO SO DU LIEU MYSQL' -ForegroundColor Cyan
    Write-Host "Ket noi: $ServerAddress`:$Port - tai khoan: $MySqlUser"
    Write-Host 'Chi tao database apex_sport. Khong xoa database hay bang da co.'
    Write-Host 'Nhap mat khau MySQL tai cua so nay; mat khau khong duoc luu vao tep.'
    $script:stage = 'authentication'
    Write-Host 'Day la mat khau cua MySQL/ket noi HotelManagement, KHONG phai mat khau admin website.'
    $version = $null
    if ($null -ne $Password) {
        $script:securePassword = $Password.Copy()
        $version = Invoke-MySql 'SELECT VERSION();'
    } else {
      for ($attempt = 1; $attempt -le 3; $attempt++) {
        Save-ImportStatus 'awaiting_password' "Waiting for password entered locally (attempt $attempt of 3)."
        if ($null -ne $script:securePassword) { $script:securePassword.Dispose() }
        $script:securePassword = Read-Host "Mat khau MySQL (lan $attempt/3)" -AsSecureString
        try {
            $version = Invoke-MySql 'SELECT VERSION();'
            break
        } catch {
            if ($_.Exception.Message -notmatch '1045' -or $attempt -eq 3) { throw }
            Write-Host 'MySQL tu choi mat khau. Kiem tra lai mat khau dang nhap Workbench va nhap lai.' -ForegroundColor Yellow
        }
      }
    }
    Write-Host "Da ket noi MySQL $version" -ForegroundColor Green

    $script:stage = 'schema'
    Save-ImportStatus 'running' 'Inspecting the target schema before import.'
    $existingText = Invoke-MySql "SELECT table_name FROM information_schema.tables WHERE table_schema='$databaseName' AND table_type='BASE TABLE' ORDER BY table_name;"
    $existing = @($existingText -split "`n" | Where-Object { $_ })
    $expected = @('roles','permissions','role_permissions','users','user_sessions','password_reset_tokens','categories','brands','products','product_options','product_colors','product_variants','coupons','carts','cart_items','orders','order_items','payments','order_status_history','inventory_movements','audit_logs')
    $created = $false
    if ($existing.Count -eq 0) {
        $viewsBefore = [int](Invoke-MySql "SELECT COUNT(*) FROM information_schema.views WHERE table_schema='$databaseName';")
        if ($viewsBefore -ne 0) { throw 'Target schema already contains views. Import stopped without replacing them.' }
        Write-Host 'Dang tao 21 bang, 4 trigger va 2 view...'
        [void](Invoke-MySql ([System.IO.File]::ReadAllText((Join-Path $PSScriptRoot '01_schema.sql'), $utf8)))
        $created = $true
    } else {
        if ($existing.Count -eq 20 -and 'audit_logs' -notin $existing -and @($existing | Where-Object { $_ -notin $expected }).Count -eq 0) {
            [void](Invoke-MySql ([System.IO.File]::ReadAllText((Join-Path $PSScriptRoot '04_audit_logs.sql'), $utf8)))
            $existing += 'audit_logs'
        }
        $difference = @(Compare-Object ($expected | Sort-Object) ($existing | Sort-Object))
        if ($difference.Count -ne 0) { throw 'apex_sport already contains a different or partial schema. No existing tables were dropped. Inspect import-result.json and the database before continuing.' }
        Write-Host 'Da co du 21 bang; giu nguyen cac bang hien tai.' -ForegroundColor Yellow
    }

    $script:stage = 'seed'
    Save-ImportStatus 'running' 'Checking whether sample data can be inserted without overwriting existing data.'
    $rowsBefore = 0L
    foreach ($table in $expected) { $rowsBefore += [long](Invoke-MySql "SELECT COUNT(*) FROM $databaseName.$table;") }
    $seeded = $false
    if ($rowsBefore -eq 0) {
        Write-Host 'Dang nhap 32 san pham va du lieu mau...'
        [void](Invoke-MySql ([System.IO.File]::ReadAllText((Join-Path $PSScriptRoot '02_seed.sql'), $utf8)))
        $seeded = $true
    } else {
        Write-Host 'Database da co du lieu; khong nhap lai seed de tranh trung lap.' -ForegroundColor Yellow
    }

    $script:stage = 'verification_and_word_export'
    Save-ImportStatus 'running' 'Verifying tables and exporting database structure for the Word report.'
    $tableCount = [int](Invoke-MySql "SELECT COUNT(*) FROM information_schema.tables WHERE table_schema='$databaseName' AND table_type='BASE TABLE';")
    $viewCount = [int](Invoke-MySql "SELECT COUNT(*) FROM information_schema.views WHERE table_schema='$databaseName';")
    $triggerCount = [int](Invoke-MySql "SELECT COUNT(*) FROM information_schema.triggers WHERE trigger_schema='$databaseName';")
    if ($tableCount -ne 21 -or $viewCount -ne 2 -or $triggerCount -ne 4) { throw "Structure incomplete: $tableCount tables, $viewCount views, $triggerCount triggers. Existing objects were preserved." }
    $productCount = [int](Invoke-MySql "SELECT COUNT(*) FROM $databaseName.products;")
    $variantCount = [int](Invoke-MySql "SELECT COUNT(*) FROM $databaseName.product_variants;")
    $adminPurchase = [int](Invoke-MySql "SELECT COUNT(*) FROM $databaseName.role_permissions WHERE role_code='admin' AND permission_code IN ('cart.use','order.place');")
    if ($adminPurchase -ne 0) { throw 'Admin purchasing permissions differ from the intended design.' }
    if ($seeded -and ($productCount -ne 32 -or $variantCount -ne 159)) { throw 'Seed row counts do not match the expected dataset.' }

    $columnQuery = "SELECT table_name,column_name,column_type,is_nullable,column_key,extra,column_comment FROM information_schema.columns WHERE table_schema='$databaseName' AND table_name IN (SELECT table_name FROM information_schema.tables WHERE table_schema='$databaseName' AND table_type='BASE TABLE') ORDER BY table_name,ordinal_position;"
    $columnText = Invoke-MySql $columnQuery
    $columnPath = Join-Path $PSScriptRoot 'DATABASE_COLUMNS.tsv'
    [System.IO.File]::WriteAllText($columnPath, "Table`tColumn`tType`tNullable`tKey`tExtra`tDescription`n$columnText`n", $utf8)
    $fkText = Invoke-MySql "SELECT table_name,column_name,referenced_table_name,referenced_column_name FROM information_schema.key_column_usage WHERE table_schema='$databaseName' AND referenced_table_name IS NOT NULL ORDER BY table_name,constraint_name,ordinal_position;"
    [System.IO.File]::WriteAllText((Join-Path $PSScriptRoot 'DATABASE_RELATIONSHIPS.tsv'), "Table`tColumn`tReferencedTable`tReferencedColumn`n$fkText`n", $utf8)
    $lines = New-Object 'System.Collections.Generic.List[string]'
    $lines.Add('# Cấu trúc database APEX SPORT đã tạo trên MySQL')
    $lines.Add('')
    $lines.Add("Database: **$databaseName**. MySQL: **$version**. Máy chủ: **$ServerAddress`:$Port**.")
    $lines.Add('')
    $lines.Add("Ngày xuất trên máy: $([DateTimeOffset]::Now.ToString('yyyy-MM-dd HH:mm:ss zzz')).")
    $lines.Add('')
    $lines.Add("Đã xác minh $tableCount bảng, $viewCount view, $triggerCount trigger; $productCount sản phẩm và $variantCount biến thể.")
    $lines.Add('')
    $lines.Add('Chỉ xuất cấu trúc và số lượng dòng, không xuất mật khẩu, hash, token hoặc dữ liệu cá nhân.')
    foreach ($table in ($expected | Sort-Object)) {
        $rowCount = Invoke-MySql "SELECT COUNT(*) FROM $databaseName.$table;"
        $lines.Add('')
        $lines.Add("## Bảng $table ($rowCount dòng)")
        $lines.Add('')
        $lines.Add('| Thuộc tính | Kiểu dữ liệu | Cho phép NULL | Khóa | Bổ sung | Mô tả |')
        $lines.Add('|---|---|---|---|---|---|')
        foreach ($line in ($columnText -split "`n")) {
            $cells = $line.Split([char]9)
            if ($cells[0] -eq $table) {
                $values = @($cells[1..6] | ForEach-Object { Markdown-Cell $_ })
                $lines.Add('| ' + ($values -join ' | ') + ' |')
            }
        }
    }
    $lines.Add('')
    $lines.Add('## Quan hệ khóa ngoại')
    $lines.Add('')
    $lines.Add('| Bảng con | Cột | Bảng cha | Cột tham chiếu |')
    $lines.Add('|---|---|---|---|')
    foreach ($line in ($fkText -split "`n")) {
        if ($line) { $lines.Add('| ' + (($line.Split([char]9) | ForEach-Object { Markdown-Cell $_ }) -join ' | ') + ' |') }
    }
    [System.IO.File]::WriteAllText((Join-Path $PSScriptRoot 'WORD_DATABASE.md'), ($lines -join "`n") + "`n", $utf8)
    $script:stage = 'complete'
    Save-ImportStatus 'success' 'The database is available in the local MySQL service. Refresh Schemas in Workbench.' ([ordered]@{
        mysqlVersion=$version; schemaCreated=$created; seedImported=$seeded; tables=$tableCount
        views=$viewCount; triggers=$triggerCount; products=$productCount; variants=$variantCount
        wordReport='database/WORD_DATABASE.md'; columnExport='database/DATABASE_COLUMNS.tsv'
    })
    Write-Host ''
    Write-Host 'THANH CONG: apex_sport da co trong MySQL!' -ForegroundColor Green
    Write-Host 'Trong Workbench: mo ket noi HotelManagement, Refresh Schemas, chon apex_sport > Tables.'
    Write-Host 'Tai lieu lam Word: database\WORD_DATABASE.md va DATABASE_COLUMNS.tsv'
} catch {
    Save-ImportStatus 'failed' $_.Exception.Message
    Write-Host ''
    Write-Host $_.Exception.Message -ForegroundColor Red
    Write-Host 'Chuong trinh khong xoa bang/database da co. Trang thai duoc ghi trong import-result.json.'
} finally {
    if ($null -ne $script:securePassword) { $script:securePassword.Dispose(); $script:securePassword = $null }
    if (-not $SkipPause) { [void](Read-Host 'Nhan Enter de dong cua so') }
}
