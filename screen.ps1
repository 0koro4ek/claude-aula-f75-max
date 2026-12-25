# Заливка картинки на экранчик AULA F75 Max по проводу. Пишет в постоянную память клавиатуры, поэтому зовёт его только main.cjs и редко.
#   powershell -File screen.ps1 файл
# Шлёт ровно четыре вещи: 04 18 начало, 04 72 заголовок, страницы картинки, 04 02 применить. Больше ничего клавиатуре не говорит.
param([Parameter(Mandatory)][string]$File)
$ErrorActionPreference = 'Stop'
Add-Type -TypeDefinition @'
using System; using System.IO; using System.Runtime.InteropServices; using System.Threading; using Microsoft.Win32.SafeHandles;
public static class Screen {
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
  static SafeFileHandle Open(string part, uint flags) {
    Guid g; HidD_GetHidGuid(out g); IntPtr s = SetupDiGetClassDevs(ref g, IntPtr.Zero, IntPtr.Zero, 0x12);
    try { for (int i = 0; ; i++) {
      var d = new Face(); d.cb = Marshal.SizeOf(typeof(Face)); if (!SetupDiEnumDeviceInterfaces(s, IntPtr.Zero, ref g, i, ref d)) return null;
      int n; SetupDiGetDeviceInterfaceDetail(s, ref d, IntPtr.Zero, 0, out n, IntPtr.Zero); IntPtr b = Marshal.AllocHGlobal(n);
      try { Marshal.WriteInt32(b, IntPtr.Size == 8 ? 8 : 6); if (!SetupDiGetDeviceInterfaceDetail(s, ref d, b, n, out n, IntPtr.Zero)) continue;
        string path = Marshal.PtrToStringUni(new IntPtr(b.ToInt64() + 4)); if (path.IndexOf(part, StringComparison.OrdinalIgnoreCase) < 0) continue;
        var h = CreateFile(path, 0xC0000000, 3, IntPtr.Zero, 3, flags, IntPtr.Zero); if (h.IsInvalid) return null;
        var a = new Att(); a.cb = 12; HidD_GetAttributes(h, ref a); if (a.ver != 0x0110) { h.Close(); return null; } return h;
      } finally { Marshal.FreeHGlobal(b); } } } finally { SetupDiDestroyDeviceInfoList(s); }
  }
  static SafeFileHandle cmd;
  static int Ask(byte c, byte two, int pages) {
    var b = new byte[65]; b[1] = 4; b[2] = c; b[3] = two; b[9] = (byte)pages; b[10] = (byte)(pages >> 8); Thread.Sleep(35); if (!HidD_SetFeature(cmd, b, 65)) return -1;
    for (int i = 0; i < 6; i++) { Thread.Sleep(35); var r = new byte[65]; if (!HidD_GetFeature(cmd, r, 65) || r[1] != 4 || r[2] != c) return -1; if (r[4] != 0xFF) return r[4]; } return 0xFF; // занята: подождать и переспросить, не посылая заново
  }
  public static string Upload(byte[] d) {
    int pages = d.Length / 4096, frames = d.Length > 0 ? d[0] : 0;
    if (d.Length == 0 || d.Length % 4096 != 0 || frames < 1 || frames > 24 || pages < (256 + frames * 32768 + 4095) / 4096 || pages > 1793) return "bad file"; // кадров в файле бывает больше, чем в заголовке: там остальные состояния; 1793 страницы это 224 кадра, дальше команда не достаёт, а за 255 лежит меню самой клавиатуры
    cmd = Open("vid_0c45&pid_800a&mi_03", 0); var h = Open("vid_0c45&pid_800a&mi_02", 0x40000000); if (cmd == null || h == null) return "no keyboard";
    using (var f = new FileStream(h, FileAccess.ReadWrite, 1, true)) {
      int s = Ask(0x18, 0, 0); if (s != 1) return "begin " + s; s = Ask(0x72, 1, pages); if (s != 1) return "header " + s;
      var inb = new byte[65]; IAsyncResult rd = null; int acks = 0; string bad = null;
      for (int i = 0; i < pages; i++) {
        var p = new byte[4097]; Array.Copy(d, i * 4096, p, 1, 4096); if (rd == null) rd = f.BeginRead(inb, 0, 65, null, null);
        var w = f.BeginWrite(p, 0, 4097, null, null); if (!w.AsyncWaitHandle.WaitOne(3000)) { bad = "page " + i; break; } f.EndWrite(w);
        if (rd.AsyncWaitHandle.WaitOne(400)) { f.EndRead(rd); rd = null; acks++; }
      }
      s = bad == null ? Ask(0x02, 0, 0) : -2; cmd.Close(); return bad != null ? bad : s == 0xFF || s < 0 ? "apply " + s : "ok " + pages + " " + acks;
    }
  }
}
'@
# программа света клавиш и заливка не говорят с клавиатурой одновременно
$mine = New-Object System.Threading.Mutex($false, 'Local\AulaF75Screen'); $game = $null
if ([System.Threading.Mutex]::TryOpenExisting('Local\AulaF75Game', [ref]$game)) { 'game'; exit }
$r = [Screen]::Upload([IO.File]::ReadAllBytes($File)); $r
if ($r -match '^ok (\d+)') { [IO.File]::WriteAllText("$PSScriptRoot\zalito.txt", $Matches[1]) } # по нему main.cjs знает, какие состояния уже в клавиатуре
[Environment]::Exit(0)
