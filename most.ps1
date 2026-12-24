# Мостик к экранчику. Каждая строка на входе: 128 шестнадцатеричных знаков пакета. Ответ: ok, none (нет клавиатуры), busy.
# Шлёт только 04 28, пакет, 04 02. В постоянную память клавиатуры это ничего не пишет.
$ErrorActionPreference = 'Stop'
Add-Type -TypeDefinition @'
using System; using System.Runtime.InteropServices; using System.Threading; using Microsoft.Win32.SafeHandles;
public static class Most {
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
  static SafeFileHandle Open(string part) {
    Guid g; HidD_GetHidGuid(out g); IntPtr s = SetupDiGetClassDevs(ref g, IntPtr.Zero, IntPtr.Zero, 0x12);
    try { for (int i = 0; ; i++) {
      var d = new Face(); d.cb = Marshal.SizeOf(typeof(Face)); if (!SetupDiEnumDeviceInterfaces(s, IntPtr.Zero, ref g, i, ref d)) return null;
      int n; SetupDiGetDeviceInterfaceDetail(s, ref d, IntPtr.Zero, 0, out n, IntPtr.Zero); IntPtr b = Marshal.AllocHGlobal(n);
      try { Marshal.WriteInt32(b, IntPtr.Size == 8 ? 8 : 6); if (!SetupDiGetDeviceInterfaceDetail(s, ref d, b, n, out n, IntPtr.Zero)) continue;
        string path = Marshal.PtrToStringUni(new IntPtr(b.ToInt64() + 4)); if (path.IndexOf(part, StringComparison.OrdinalIgnoreCase) < 0) continue;
        var h = CreateFile(path, 0xC0000000, 3, IntPtr.Zero, 3, 0, IntPtr.Zero); if (h.IsInvalid) return null; var a = new Att(); a.cb = 12; HidD_GetAttributes(h, ref a); if (a.ver != 0x0110) { h.Close(); return null; } return h;
      } finally { Marshal.FreeHGlobal(b); } } } finally { SetupDiDestroyDeviceInfoList(s); }
  }
  static bool Ask(SafeFileHandle h, byte c, byte n) { var b = new byte[65]; b[1] = 4; b[2] = c; b[9] = n; if (!HidD_SetFeature(h, b, 65)) return false; for (int i = 0; i < 6; i++) { Thread.Sleep(20); var r = new byte[65]; if (!HidD_GetFeature(h, r, 65) || r[1] != 4 || r[2] != c) return false; if (r[4] == 1) return true; } return false; }
  public static string Send(string hex) {
    if (hex.Length != 128 || hex.Substring(4, 2).ToLower() != "c5") return "what"; var h = Open("vid_0c45&pid_800a&mi_03"); if (h == null) return "none";
    using (h) { var p = new byte[65]; for (int i = 0; i < 64; i++) p[i + 1] = Convert.ToByte(hex.Substring(i * 2, 2), 16); if (!Ask(h, 0x28, 1)) return "busy"; bool ok = HidD_SetFeature(h, p, 65); Thread.Sleep(80); Ask(h, 0x02, 0); return ok ? "ok" : "busy"; }
  }
}
'@
$talk = New-Object Threading.Mutex($false, 'Local\AulaF75Talk') # по очереди с другими программами, которые управляют светом клавиш
while ($null -ne ($line = [Console]::In.ReadLine())) {
  $m = $null; if ([Threading.Mutex]::TryOpenExisting('Local\AulaF75Screen', [ref]$m)) { $m.Dispose(); [Console]::Out.WriteLine('busy'); continue }
  try { [void]$talk.WaitOne(1000) } catch { }; try { $o = [Most]::Send($line) } catch { $o = 'error' } finally { try { $talk.ReleaseMutex() } catch { } }; [Console]::Out.WriteLine($o)
}
