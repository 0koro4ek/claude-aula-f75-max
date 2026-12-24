# Смотришь ли ты сейчас в приложение Claude: 1, если его окно впереди и мышь или клавиши трогали не больше минуты назад, иначе 0. Пишет только при смене.
# Какие клавиши нажаты, не знает: Windows отдаёт одно лишь время последнего касания.
param([Parameter(Mandatory)][int]$Hozyain)
Add-Type -TypeDefinition @'
using System; using System.Runtime.InteropServices;
public static class Okno {
  [StructLayout(LayoutKind.Sequential)] struct Last { public uint cb, time; }
  [DllImport("user32.dll")] static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr h, out uint pid);
  [DllImport("user32.dll")] static extern bool GetLastInputInfo(ref Last l);
  public static uint Pid() { uint p; GetWindowThreadProcessId(GetForegroundWindow(), out p); return p; }
  public static uint Idle() { Last l = new Last(); l.cb = 8; GetLastInputInfo(ref l); return unchecked((uint)Environment.TickCount - l.time) / 1000; }
}
'@
$was = ''
while (Get-Process -Id $Hozyain -ErrorAction SilentlyContinue) {
  $p = Get-Process -Id ([Okno]::Pid()) -ErrorAction SilentlyContinue
  $is = if ($p -and $p.ProcessName -eq 'claude' -and [Okno]::Idle() -le 60) { '1' } else { '0' }
  if ($is -ne $was) { [Console]::Out.WriteLine($is); [Console]::Out.Flush(); $was = $is }
  Start-Sleep -Milliseconds 1000
}
