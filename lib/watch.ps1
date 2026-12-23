# Prints twice a second: <foreground pid> <1 when that app fills the screen> <pid:peak> for every app with a sound session.
param([int]$Parent)
Add-Type -TypeDefinition @'
using System; using System.Globalization; using System.Runtime.InteropServices; using System.Text;
public static class Watch {
  [DllImport("user32.dll")] static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr h, out uint pid);
  [DllImport("shell32.dll")] static extern int SHQueryUserNotificationState(out int s);
  [ComImport, Guid("BCDE0395-E52F-467C-8E3D-C4579291692E")] class Enumerator {}
  [ComImport, Guid("A95664D2-9614-4F35-A746-DE8DB63617E6"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  interface IEnumerator { [PreserveSig] int a(); [PreserveSig] int GetDefaultAudioEndpoint(int flow, int role, out IDevice d); }
  [ComImport, Guid("D666063F-1587-4E43-81F1-B948E807363F"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  interface IDevice { [PreserveSig] int Activate(ref Guid id, int ctx, IntPtr p, [MarshalAs(UnmanagedType.IUnknown)] out object o); }
  [ComImport, Guid("77AA99A0-1BD6-484F-8BC7-2C654C9A9B6F"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  interface IManager { [PreserveSig] int a(); [PreserveSig] int b(); [PreserveSig] int GetSessionEnumerator(out ISessions e); }
  [ComImport, Guid("E2F5BB11-0570-40CA-ACDD-3AA01277DEE8"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  interface ISessions { [PreserveSig] int GetCount(out int n); [PreserveSig] int GetSession(int i, [MarshalAs(UnmanagedType.IUnknown)] out object s); }
  [ComImport, Guid("bfb7ff88-7239-4fc9-8fa2-07c950be9c6d"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  interface ISession { [PreserveSig] int a(); [PreserveSig] int b(); [PreserveSig] int c(); [PreserveSig] int d(); [PreserveSig] int e(); [PreserveSig] int f(); [PreserveSig] int g(); [PreserveSig] int h(); [PreserveSig] int i(); [PreserveSig] int j(); [PreserveSig] int k(); [PreserveSig] int GetProcessId(out uint pid); }
  [ComImport, Guid("C02216F6-8C67-4B5B-9D00-D008E73E0064"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  interface IMeter { [PreserveSig] int GetPeakValue(out float p); }
  static void Free(object o) { if (o != null) Marshal.ReleaseComObject(o); }
  public static string Look() {
    uint front; GetWindowThreadProcessId(GetForegroundWindow(), out front);
    int state; SHQueryUserNotificationState(out state); // 2 full-screen app, 3 full-screen game, 4 presentation
    var sb = new StringBuilder(front + (state >= 2 && state <= 4 ? " 1" : " 0"));
    object en = null, o = null; IDevice d = null; ISessions s = null;
    try {
      en = new Enumerator();
      if (((IEnumerator)en).GetDefaultAudioEndpoint(0, 1, out d) != 0) return sb.ToString();
      var id = typeof(IManager).GUID;
      if (d.Activate(ref id, 23, IntPtr.Zero, out o) != 0 || ((IManager)o).GetSessionEnumerator(out s) != 0) return sb.ToString();
      int n; s.GetCount(out n);
      for (int i = 0; i < n; i++) {
        object x; if (s.GetSession(i, out x) != 0) continue;
        uint pid; ((ISession)x).GetProcessId(out pid); float p; ((IMeter)x).GetPeakValue(out p);
        sb.Append(" " + pid + ":" + p.ToString("0.0000", CultureInfo.InvariantCulture)); Free(x);
      }
    } finally { Free(s); Free(o); Free(d); Free(en); }
    return sb.ToString();
  }
}
'@
while (Get-Process -Id $Parent -ErrorAction SilentlyContinue) {
  try { [Console]::Out.WriteLine([Watch]::Look()); [Console]::Out.Flush() } catch {}
  Start-Sleep -Milliseconds 500
}
