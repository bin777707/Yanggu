// 涟 Link Windows 单文件启动器：exe 内嵌完整程序（payload.zip），首次运行时解压到同目录的 link 文件夹，
// 之后直接启动 link\link.exe。整个文件夹可整体拷走。
// 解压只覆盖程序文件。构建时 __BUILD_ID__ 会被替换为每次构建的唯一值，新版本启动时会自动重新解压。
using System;
using System.Diagnostics;
using System.IO;
using System.IO.Compression;
using System.Reflection;
using System.Windows.Forms;

internal static class Program
{
    private const string BuildId = "__BUILD_ID__";
    private const string PayloadName = "payload.zip";
    private const string AppFolder = "link";
    private const string MainExe = "link.exe";
    private const string StampFile = ".build-id";

    [STAThread]
    private static int Main(string[] args)
    {
        try
        {
            string root = AppDomain.CurrentDomain.BaseDirectory;
            // 旧版本可能仍在托盘中运行，其 flutter_windows.dll 等文件被锁定，不能原地覆盖。
            // 因此每个新构建解压到独立目录 link-<版本短号>；已存在且版本一致则直接复用。
            string appDir = Path.Combine(root, AppFolder + "-" + BuildId.Substring(0, 8));
            string mainPath = Path.Combine(appDir, MainExe);
            string stampPath = Path.Combine(appDir, StampFile);

            bool upToDate = File.Exists(mainPath)
                && File.Exists(stampPath)
                && File.ReadAllText(stampPath).Trim() == BuildId;
            if (!upToDate)
            {
                Extract(appDir);
            }
            CleanupOldFolders(root, appDir);

            var psi = new ProcessStartInfo(mainPath)
            {
                WorkingDirectory = appDir,
                UseShellExecute = false,
                // 透传启动参数（如开机自启的 --autostart）。
                Arguments = JoinArgs(args),
            };
            // 把启动器自身路径交给主程序，开机自启项据此指向单文件 exe。
            psi.EnvironmentVariables["LINK_LAUNCHER"] = Application.ExecutablePath;
            Process.Start(psi);
            return 0;
        }
        catch (Exception ex)
        {
            MessageBox.Show("涟 Link 启动失败：\n" + ex.Message, "涟 Link", MessageBoxButtons.OK, MessageBoxIcon.Error);
            return 1;
        }
    }

    private static string JoinArgs(string[] args)
    {
        var parts = new string[args.Length];
        for (int i = 0; i < args.Length; i++)
        {
            string a = args[i] ?? string.Empty;
            bool plain = a.Length > 0 && a.IndexOfAny(new[] { ' ', '\t', '"' }) < 0;
            parts[i] = plain ? a : "\"" + a.Replace("\"", "\\\"") + "\"";
        }
        return string.Join(" ", parts);
    }

    // 删除其它版本的旧目录（包括早期版本的 link 目录）。只在没有涟 Link 进程运行时清理，
    // 避免删掉正在使用的程序资源。
    private static void CleanupOldFolders(string root, string keepDir)
    {
        try
        {
            if (Process.GetProcessesByName("link").Length > 0) return;
            var candidates = new System.Collections.Generic.List<string>();
            candidates.AddRange(Directory.GetDirectories(root, AppFolder + "-*"));
            string legacy = Path.Combine(root, AppFolder);
            if (Directory.Exists(legacy)) candidates.Add(legacy);
            foreach (string dir in candidates)
            {
                if (string.Equals(Path.GetFullPath(dir), Path.GetFullPath(keepDir), StringComparison.OrdinalIgnoreCase)) continue;
                try { Directory.Delete(dir, true); } catch (IOException) { } catch (UnauthorizedAccessException) { }
            }
        }
        catch (Exception) { }
    }

    private static void Extract(string appDir)
    {
        Directory.CreateDirectory(appDir);
        string fullAppDir = Path.GetFullPath(appDir);
        using (Stream payload = Assembly.GetExecutingAssembly().GetManifestResourceStream(PayloadName))
        {
            if (payload == null) throw new IOException("程序内容缺失，请重新下载。");
            using (var zip = new ZipArchive(payload, ZipArchiveMode.Read))
            {
                foreach (ZipArchiveEntry entry in zip.Entries)
                {
                    string rel = entry.FullName.Replace('\\', '/');
                    if (rel.EndsWith("/", StringComparison.Ordinal)) continue;
                    string dest = Path.GetFullPath(Path.Combine(fullAppDir, rel));
                    // 防止路径穿越：只允许写入 link 目录内
                    if (!dest.StartsWith(fullAppDir, StringComparison.OrdinalIgnoreCase)) continue;
                    Directory.CreateDirectory(Path.GetDirectoryName(dest));
                    entry.ExtractToFile(dest, true);
                }
            }
        }
        File.WriteAllText(Path.Combine(appDir, StampFile), BuildId);
    }
}
