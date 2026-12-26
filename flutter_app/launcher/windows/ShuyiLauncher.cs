// 书忆 Windows 单文件启动器：exe 内嵌完整程序（payload.zip），首次运行时解压到同目录的 shuyi 文件夹，
// 之后直接启动 shuyi\shuyi.exe。数据保存在 shuyi\data，整个文件夹可整体拷走。
// 解压只覆盖程序文件，不会触碰 data 目录。构建时 __BUILD_ID__ 会被替换为每次构建的唯一值，
// 新版本启动时会自动重新解压。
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
    private const string AppFolder = "shuyi";
    private const string MainExe = "shuyi.exe";
    private const string OldMainExe = "journal.exe"; // 旧版程序名，升级时清理
    private const string StampFile = ".build-id";

    [STAThread]
    private static int Main()
    {
        try
        {
            string root = AppDomain.CurrentDomain.BaseDirectory;
            string appDir = Path.Combine(root, AppFolder);
            string mainPath = Path.Combine(appDir, MainExe);
            string stampPath = Path.Combine(appDir, StampFile);

            bool upToDate = File.Exists(mainPath)
                && File.Exists(stampPath)
                && File.ReadAllText(stampPath).Trim() == BuildId;
            if (!upToDate)
            {
                Extract(appDir);
            }

            var psi = new ProcessStartInfo(mainPath)
            {
                WorkingDirectory = appDir,
                UseShellExecute = false,
            };
            Process.Start(psi);
            return 0;
        }
        catch (Exception ex)
        {
            MessageBox.Show("书忆启动失败：\n" + ex.Message, "书忆", MessageBoxButtons.OK, MessageBoxIcon.Error);
            return 1;
        }
    }

    private static void Extract(string appDir)
    {
        Directory.CreateDirectory(appDir);
        // 升级：删除旧版留下的 journal.exe（只删程序文件，不触碰 data 目录）
        try
        {
            string old = Path.Combine(appDir, OldMainExe);
            if (File.Exists(old)) File.Delete(old);
        }
        catch (IOException) { }
        catch (UnauthorizedAccessException) { }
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
                    // 防止路径穿越：只允许写入 shuyi 目录内
                    if (!dest.StartsWith(fullAppDir, StringComparison.OrdinalIgnoreCase)) continue;
                    Directory.CreateDirectory(Path.GetDirectoryName(dest));
                    entry.ExtractToFile(dest, true);
                }
            }
        }
        File.WriteAllText(Path.Combine(appDir, StampFile), BuildId);
    }
}
