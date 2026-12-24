# Заливка прошивки в AULA F75 Max по проводу.
#   -Shag proba      на поддельной клавиатуре, настоящую не трогает
#   -Shag posmotret  войти в режим заливки, опознать чип и выйти, ничего не записывая
#   -Shag nasha      залить нашу прошивку            -Shag zavod  вернуть заводскую v1.10
# Протокол сверен по двум открытым программам: quill-f75 и SonixFlasherC. Команду 3 (защита кода) не шлём никогда.
param([Parameter(Mandatory)][ValidateSet('proba', 'posmotret', 'nasha', 'zavod')][string]$Shag)
$ErrorActionPreference = 'Stop'; [Console]::OutputEncoding = [Text.Encoding]::UTF8
Add-Type -TypeDefinition @'
using System; using System.Collections.Generic; using System.Runtime.InteropServices; using System.Threading; using Microsoft.Win32.SafeHandles;
public interface ILine { bool Set(byte[] d); byte[] Get(); }
public class HidLine : ILine, IDisposable {
  [StructLayout(LayoutKind.Sequential)] struct Face { public int cb; public Guid g; public int f; public IntPtr r; }
  [StructLayout(LayoutKind.Sequential)] struct Att { public int cb; public ushort vid, pid, ver; }
  [DllImport("hid.dll")] static extern void HidD_GetHidGuid(out Guid g);
  [DllImport("hid.dll")] static extern bool HidD_GetAttributes(SafeFileHandle h, ref Att a);
  [DllImport("hid.dll")] static extern bool HidD_SetFeature(SafeFileHandle h, byte[] b, int n);
  [DllImport("hid.dll")] static extern bool HidD_GetFeature(SafeFileHandle h, byte[] b, int n);
  [DllImport("setupapi.dll", CharSet = CharSet.Unicode)] static extern IntPtr SetupDiGetClassDevs(ref Guid g, IntPtr e, IntPtr h, int f);
  [DllImport("setupapi.dll")] static extern bool SetupDiEnumDeviceInterfaces(IntPtr s, IntPtr d, ref Guid g, int i, ref Face o);
  [DllImport("setupapi.dll", CharSet = CharSet.Unicode)] static extern bool SetupDiGetDeviceInterfaceDetail(IntPtr s, ref Face i, IntPtr d, int n, out int r, IntPtr x);
  [DllImport("setupapi.dll")] static extern bool SetupDiDestroyDeviceInfoList(IntPtr s);
  [DllImport("kernel32.dll", CharSet = CharSet.Unicode)] static extern SafeFileHandle CreateFile(string n, uint a, int s, IntPtr p, int c, uint f, IntPtr t);
  [DllImport("kernel32.dll")] public static extern uint SetThreadExecutionState(uint f);
  SafeFileHandle h; public ushort Ver;
  public static List<HidLine> Find(string part) {
    var all = new List<HidLine>(); Guid g; HidD_GetHidGuid(out g); IntPtr s = SetupDiGetClassDevs(ref g, IntPtr.Zero, IntPtr.Zero, 0x12);
    try { for (int i = 0; ; i++) {
      var d = new Face(); d.cb = Marshal.SizeOf(typeof(Face)); if (!SetupDiEnumDeviceInterfaces(s, IntPtr.Zero, ref g, i, ref d)) return all;
      int n; SetupDiGetDeviceInterfaceDetail(s, ref d, IntPtr.Zero, 0, out n, IntPtr.Zero); IntPtr b = Marshal.AllocHGlobal(n);
      try { Marshal.WriteInt32(b, IntPtr.Size == 8 ? 8 : 6); if (!SetupDiGetDeviceInterfaceDetail(s, ref d, b, n, out n, IntPtr.Zero)) continue;
        string path = Marshal.PtrToStringUni(new IntPtr(b.ToInt64() + 4)); if (path.IndexOf(part, StringComparison.OrdinalIgnoreCase) < 0) continue;
        var h = CreateFile(path, 0xC0000000, 3, IntPtr.Zero, 3, 0, IntPtr.Zero); if (h.IsInvalid) h = CreateFile(path, 0, 3, IntPtr.Zero, 3, 0, IntPtr.Zero); if (h.IsInvalid) continue;
        var a = new Att(); a.cb = 12; HidD_GetAttributes(h, ref a); all.Add(new HidLine { h = h, Ver = a.ver });
      } finally { Marshal.FreeHGlobal(b); } } } finally { SetupDiDestroyDeviceInfoList(s); }
  }
  public bool Set(byte[] d) { var b = new byte[65]; Array.Copy(d, 0, b, 1, 64); return HidD_SetFeature(h, b, 65); }
  public byte[] Get() { var b = new byte[65]; if (!HidD_GetFeature(h, b, 65)) return null; var r = new byte[64]; Array.Copy(b, 1, r, 0, 64); return r; }
  public void Dispose() { h.Close(); }
}
public class Rom {
  public static int Wait = 15000, Nap = 20; readonly ILine l; public ushort Opt, Cs; public Rom(ILine line) { l = line; }
  static uint U32(byte[] b, int o) { return BitConverter.ToUInt32(b, o); } static ushort U16(byte[] b, int o) { return BitConverter.ToUInt16(b, o); }
  public static ushort Sum(byte[] d) { uint s = 0; for (int i = 0; i < d.Length; i += 2) s += U16(d, i); return (ushort)s; }
  byte[] Reply(int op) {
    var t = Environment.TickCount; for (;;) { var r = l.Get(); if (r != null && U32(r, 0) == (0x55AA00u | (uint)op) && U32(r, 4) == 0xFAFAFAFAu) return r; if (Environment.TickCount - t > Wait) throw new Exception("нет ответа на шаг " + op); Thread.Sleep(Nap); }
  }
  byte[] Cmd(int op, uint at4, uint at8) { var p = new byte[64]; BitConverter.GetBytes(0x55AA00u | (uint)op).CopyTo(p, 0); BitConverter.GetBytes(at4).CopyTo(p, 4); BitConverter.GetBytes(at8).CopyTo(p, 8); if (!l.Set(p)) throw new Exception("шаг " + op + " не отправился"); if (op == 7) return null; Thread.Sleep(Nap); return Reply(op); }
  public void Identify() { var r = Cmd(1, 0, 0); if (r[8] != 32 || r[9] != 5) throw new Exception("другой чип: " + r[8] + "." + r[9]); if ((U16(r, 12) & 5) != 5) throw new Exception("заливка в чипе закрыта"); ushort cs = U16(r, 14); if (cs != 0x5A5A && cs != 0xFFFF) throw new Exception("незнакомая защита кода " + cs.ToString("X4")); Opt = U16(r, 12); Cs = cs; } // 5A5A стоит на всех заводских F75 Max, заливке не мешает, трогать её нельзя
  public ushort FlashSum() { return U16(Cmd(6, 0, 0), 8); }
  public void Restart() { Cmd(7, 0, 0); }
  public void Program(byte[] img, Action<string> say) {
    ushort want = Sum(img); say("стираю"); var r = Cmd(4, 0, 256); if (U16(r, 8) != 0 || FlashSum() != 0) throw new Exception("не стёрлось до конца");
    say("пишу"); Cmd(5, 0, (uint)(img.Length / 64)); var p = new byte[64];
    for (int o = 0; o < img.Length; o += 64) { Array.Copy(img, o, p, 0, 64); if (!l.Set(p)) throw new Exception("обрыв на " + o * 100L / img.Length + "%"); if ((o + 64) % 65536 == 0) say((o + 64) * 100L / img.Length + "%"); }
    r = Reply(5); ushort got = FlashSum(); if (U16(r, 8) != want || got != want || U32(r, 60) != U32(img, img.Length - 4)) throw new Exception("сумма не сошлась: " + got.ToString("X4") + " вместо " + want.ToString("X4")); ushort o1 = Opt, c1 = Cs; Identify(); if (o1 != Opt || c1 != Cs) say("ВНИМАНИЕ: защита чипа стала " + Opt.ToString("X4") + " " + Cs.ToString("X4")); say("проверено, сумма " + want.ToString("X4"));
  }
  // до трёх попыток; если не вышло, клавиатура остаётся в режиме заливки и ждёт
  public bool Flash(byte[] img, Action<string> say) { for (int i = 1; i <= 3; i++) { try { Identify(); Program(img, say); return true; } catch (Exception e) { say("попытка " + i + ": " + e.Message); } } return false; }
}
// поддельная клавиатура: ведёт себя как загрузчик чипа и ломается по заказу
public class Fake : ILine {
  public byte[] Flash = new byte[262144]; public string Break = ""; public bool Restarted; public int Bad, Erases; byte[] ans; int left, at, busy, sets;
  static byte[] Ack(byte[] d) { var r = new byte[64]; Array.Copy(d, r, 4); for (int i = 4; i < 8; i++) r[i] = 0xFA; return r; }
  public bool Set(byte[] d) {
    sets++; if (Break == "off" && sets > 1500) return false; if (Break == "drop" && sets == 900) { Break = ""; left = 0; return false; }
    if (left > 0) { Array.Copy(d, 0, Flash, at, 64); if (Break == "bit" && at == 6400) { Flash[at] ^= 1; Break = ""; } at += 64; if (--left == 0) { ans = Ack(BitConverter.GetBytes(0x55AA05)); Array.Copy(d, 60, ans, 60, 4); BitConverter.GetBytes(Rom.Sum(Flash)).CopyTo(ans, 8); busy = 2; } else ans = null; return true; }
    if (BitConverter.ToUInt32(d, 0) >> 8 != 0x55AA) { Bad++; return true; } ans = Ack(d); busy = 1;
    switch (d[0]) {
      case 1: ans[8] = 32; ans[9] = (byte)(Break == "chip" ? 4 : 5); ans[12] = ans[13] = 0xFF; ans[14] = ans[15] = (byte)(Break == "cs" ? 0xA5 : 0x5A); break;
      case 4: if (d[8] != 0 || d[9] != 1 || d[4] != 0) Bad++; Erases++; for (int i = 0; i < Flash.Length; i++) Flash[i] = 0xFF; if (Break == "erase") { Flash[1000] = 0; Break = ""; } BitConverter.GetBytes(Rom.Sum(Flash)).CopyTo(ans, 8); busy = 5; break;
      case 5: left = BitConverter.ToInt32(d, 8); at = BitConverter.ToInt32(d, 4); if (left != 4096 || at != 0) Bad++; break;
      case 6: BitConverter.GetBytes(Rom.Sum(Flash)).CopyTo(ans, 8); break;
      case 7: Restarted = true; break; default: Bad++; break; } return true;
  }
  public byte[] Get() { if (busy > 0) { busy--; return null; } return ans; }
}
'@
$ours = @{ file = "$PSScriptRoot\claude-v1.bin"; sha = '500f6993ff3f426ca34fc99c214573f16f11d495f3a47bd78e3c9b0c295dde75' }; $stock = @{ file = "$PSScriptRoot\..\zavodskaya\f75max-v1.10.bin"; sha = 'a7d458754f3cc3aed7c8956f854148e081bc63f524da230a8ea8d3b3b3a4b5e9' }
function Get-Image($w) { $b = [IO.File]::ReadAllBytes($w.file); $h = [BitConverter]::ToString([Security.Cryptography.SHA256]::Create().ComputeHash($b)).Replace('-', '').ToLower(); if ($h -ne $w.sha -or $b.Length -ne 262144) { throw "файл не тот: $($w.file)" }; , $b }
$A = Get-Image $ours; $B = Get-Image $stock; $say = [Action[string]] { param($s) Write-Host "  $s" }; $mute = [Action[string]] { param($s) $script:last = $s }
if ($Shag -eq 'proba') {
  [Rom]::Nap = 0; [Rom]::Wait = 300; $bad = 0
  foreach ($c in @(@('', $true), @('bit', $true), @('erase', $true), @('drop', $true), @('off', $false), @('chip', $false), @('cs', $false))) {
    foreach ($img in @($A, $B)) { $f = New-Object Fake; $f.Break = $c[0]; [Array]::Copy($B, $f.Flash, $B.Length); $r = New-Object Rom $f; $ok = $r.Flash($img, $mute); $same = [Rom]::Sum($f.Flash) -eq [Rom]::Sum($img) -and [Linq.Enumerable]::SequenceEqual([byte[]]$f.Flash, [byte[]]$img)
      $good = $ok -eq $c[1] -and (-not $ok -or $same) -and $f.Bad -eq 0 -and ($c[0] -notin 'chip', 'cs' -or $f.Erases -eq 0); if (-not $good) { $bad++ }; Write-Host ("{0,-6} залито={1} байт в байт={2} стираний={3} {4}" -f $c[0], $ok, $same, $f.Erases, $(if ($good) { 'верно' } else { 'ОШИБКА' })) } }
  if ($bad) { throw "ошибок: $bad" }; "Проба прошла. Сумма заводской $([Rom]::Sum($B).ToString('X4')), нашей $([Rom]::Sum($A).ToString('X4'))"; exit
}
# --- дальше настоящая клавиатура ---
$game = $null; if ([Threading.Mutex]::TryOpenExisting('Local\AulaF75Game', [ref]$game)) { throw 'сначала закрой программу, которая управляет светом клавиш' }; $mine = New-Object Threading.Mutex($false, 'Local\AulaF75Screen')
$bat = Get-CimInstance Win32_Battery; if ($bat -and $bat.BatteryStatus -eq 1 -and $Shag -ne 'posmotret') { throw 'включи ноутбук в розетку' }
[void][HidLine]::SetThreadExecutionState([uint32]2147483649)   # не засыпать
function Get-Rom { foreach ($id in 'vid_0c45&pid_7140', 'vid_0c45&pid_800a&mi_03') { foreach ($l in [HidLine]::Find($id)) { try { [Rom]::Wait = 700; $r = New-Object Rom $l; $r.Identify(); [Rom]::Wait = 15000; return $r } catch { $script:why = $_.Exception.Message; $l.Dispose() } } } }
$rom = Get-Rom
if (-not $rom) {
  $k = [HidLine]::Find('vid_0c45&pid_800a&mi_03'); if ($k.Count -ne 1) { throw "клавиатур на проводе: $($k.Count), нужна одна" }; if ($k[0].Ver -ne 0x0110) { throw 'в клавиатуре другая версия' }
  'Вхожу в режим заливки'; [byte[]]$m = @(0xAA, 0x42, 0x89, 0x5A, 0xFF, 0x71, 0x62, 0xCC) + @(0) * 56; if (-not $k[0].Set($m)) { throw 'сигнал не отправился, ничего не записано' }; $k[0].Dispose()
  $t = Get-Date; while (-not $rom -and ((Get-Date) - $t).TotalSeconds -lt 20) { Start-Sleep -Milliseconds 400; $rom = Get-Rom }; if (-not $rom) { throw "режим заливки не отвечает ($why). Ничего не записано: вынь и вставь провод" }
}
"Чип тот самый. Сумма сейчас $($rom.FlashSum().ToString('X4'))"
if ($Shag -eq 'nasha') { [byte[]]$img = $A } else { [byte[]]$img = $B }; if ($Shag -ne 'posmotret') { if (-not $rom.Flash($img, $say)) { throw 'не залилось. Провод не вынимай: клавиатура ждёт в режиме заливки, запусти ещё раз' } }
$rom.Restart(); $t = Get-Date; do { Start-Sleep -Milliseconds 500; $k = [HidLine]::Find('vid_0c45&pid_800a&mi_03') } while ($k.Count -ne 1 -and ((Get-Date) - $t).TotalSeconds -lt 25)
if ($k.Count -eq 1) { 'ГОТОВО: клавиатура снова на месте' } else { throw 'клавиатура не вернулась: вынь и вставь провод' }
