# Бинды в самой клавиатуре AULA F75 Max. Каждый запуск один раз переписывает страницу биндов в её памяти.
# Список берётся из bindy.json, образец в bindy.primer.json: номер клавиши и код того, что она печатает (HID). Caps 55, Del 119, PgUp 118, End 120.
#   powershell -File bindy.ps1         поставить бинды и прочитать обратно
#   powershell -File bindy.ps1 -Smotri только прочитать, что стоит
param([switch]$Smotri)
$ErrorActionPreference = 'Stop'; [Console]::OutputEncoding = [Text.Encoding]::UTF8
$s = [IO.File]::ReadAllText("$PSScriptRoot\proshivka\zalivka.ps1"); $i = $s.IndexOf('Add-Type'); Invoke-Expression $s.Substring($i, $s.IndexOf("'@", $i) - $i + 2)   # та же связь с клавиатурой
$talk = New-Object Threading.Mutex($false, 'Local\AulaF75Talk'); try { if (-not $talk.WaitOne(3000)) { throw 'клавиатура занята' } } catch [Threading.AbandonedMutexException] { }
try {
  $k = [HidLine]::Find('vid_0c45&pid_800a&mi_03'); if ($k.Count -ne 1 -or $k[0].Ver -ne 0x0110) { throw 'клавиатуры на проводе нет' }; $k = $k[0]
  function Ask([byte]$c, [byte]$n) { $p = New-Object byte[] 64; $p[0] = 4; $p[1] = $c; $p[8] = $n; if (-not $k.Set($p)) { throw "команда $c не ушла" }; Start-Sleep -Milliseconds 35; $r = $k.Get(); if (-not $r -or $r[1] -ne $c -or $r[3] -ne 1) { throw "команда $($c.ToString('X2')): $([BitConverter]::ToString($r, 0, 4))" } }
  # пока экранчик рисует кадр, клавиатура отвечает с опозданием и страницы сдвигаются: верим только таблице с целым хвостом AA 55 (или пустой), прочитанной дважды одинаково
  function Read-Once { try { Ask 0x10 9; $t = New-Object byte[] 576; for ($i = 0; $i -lt 9; $i++) { Start-Sleep -Milliseconds 90; $r = $k.Get(); [Array]::Copy($r, 0, $t, $i * 64, 64) } } catch { return $null }; try { Ask 0x02 0 } catch { }; if (($t[574] -eq 0xAA -and $t[575] -eq 0x55) -or -not ($t | Where-Object { $_ -notin 0, 255 })) { , $t } }
  function Read-Table { $was = ''; for ($q = 0; $q -lt 6; $q++) { $t = Read-Once; if ($t) { $now = [BitConverter]::ToString($t); if ($now -eq $was) { return , $t }; $was = $now } else { Start-Sleep -Milliseconds 2200 } }; throw 'не читается, попробуй ещё раз' }
  function Show-Table($t) { $n = 0; for ($i = 0; $i -lt 143; $i++) { $v = [BitConverter]::ToString($t, $i * 4, 4); if ($v -notin '00-00-00-00', 'FF-FF-FF-FF') { "  клавиша $i -> $v"; $n++ } }; "  всего изменённых: $n" }
  'стоит сейчас:'; Show-Table (Read-Table)
  if (-not $Smotri) {
    $BINDY = @{}; (Get-Content -Raw -Encoding UTF8 "$PSScriptRoot\bindy.json" | ConvertFrom-Json).PSObject.Properties | ForEach-Object { $n = [int]$_.Name; if ($n -lt 1 -or $n -gt 142 -or $n -eq 96) { throw "клавишу $n менять нельзя" }; $BINDY[$n] = [byte][Convert]::ToInt32($_.Value, 16) }
    $w = New-Object byte[] 576; foreach ($b in $BINDY.Keys) { $w[$b * 4] = 2; $w[$b * 4 + 2] = $BINDY[$b] }; $w[574] = 0xAA; $w[575] = 0x55
    Ask 0x18 0; Ask 0x11 9; for ($i = 0; $i -lt 9; $i++) { $p = New-Object byte[] 64; [Array]::Copy($w, $i * 64, $p, 0, 64); if (-not $k.Set($p)) { throw "страница $i" }; Start-Sleep -Milliseconds 35 }; [void]$k.Get(); Start-Sleep -Milliseconds 35; Ask 0x02 0; Start-Sleep -Milliseconds 600
    $t = Read-Table; 'после записи:'; Show-Table $t; if ([BitConverter]::ToString($t) -eq [BitConverter]::ToString($w)) { 'СОВПАЛО байт в байт' } else { throw 'прочитано не то, что записано' }
  }
} finally { if ($k -is [IDisposable]) { $k.Dispose() }; try { $talk.ReleaseMutex() } catch { } }
