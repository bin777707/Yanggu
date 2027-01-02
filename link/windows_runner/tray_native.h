// 涟 Link Windows 原生桌面能力：托盘图标、系统通知（气泡）、任务栏闪烁、开机自启。
// 仅在 Windows 运行器中使用，由 main.cpp 与 flutter_window.cpp 调用。
#ifndef RUNNER_TRAY_NATIVE_H_
#define RUNNER_TRAY_NATIVE_H_

#include <windows.h>
#include <shellapi.h>
#include <wchar.h>

#include <functional>
#include <fstream>
#include <optional>
#include <string>
#include <vector>

#include "resource.h"

#pragma comment(lib, "shell32.lib")
#pragma comment(lib, "advapi32.lib")
#pragma comment(lib, "user32.lib")

namespace tray_native {

constexpr UINT kTrayMessage = WM_APP + 1;
constexpr UINT kTrayIconId = 1;
constexpr UINT kMenuShow = 1001;
constexpr UINT kMenuExit = 1002;
// 涟 Link（涟 = U+6D9F）
constexpr wchar_t kAppName[] = L"\u6D9F Link";
constexpr wchar_t kRunKey[] = L"Software\\Microsoft\\Windows\\CurrentVersion\\Run";

inline WNDPROC g_prev_proc = nullptr;
inline HWND g_hwnd = nullptr;
inline NOTIFYICONDATAW g_nid = {};
inline UINT g_taskbar_created = 0;
// 托盘图标添加失败时（如开机自启时任务栏尚未就绪）每隔几秒重试，直到成功或达到次数上限。
constexpr UINT_PTR kTrayRetryTimer = 1;
// 图标添加成功后延迟设为常驻显示（系统需要先创建对应设置项）。
constexpr UINT_PTR kTrayPromoteTimer = 2;
constexpr UINT kTrayRetryMs = 3000;
constexpr int kTrayRetryMax = 200;
inline int g_tray_retries = 0;
// Flutter 插件的窗口消息钩子（window_manager 借此拦截关闭按钮）。运行器替换了窗口过程，必须转发。
inline std::function<std::optional<LRESULT>(HWND, UINT, WPARAM, LPARAM)> g_top_level_hook;

// 诊断日志：%LOCALAPPDATA%\Link\tray.log，便于排查托盘图标为何没有出现。
inline void TrayLog(const std::wstring& line) {
  wchar_t dir[MAX_PATH * 2] = {};
  DWORD n = ::GetEnvironmentVariableW(L"LOCALAPPDATA", dir, ARRAYSIZE(dir));
  if (n == 0 || n >= ARRAYSIZE(dir)) return;
  std::wstring folder = std::wstring(dir) + L"\\Link";
  ::CreateDirectoryW(folder.c_str(), nullptr);
  std::wofstream out(folder + L"\\tray.log", std::ios::app);
  SYSTEMTIME st = {};
  ::GetLocalTime(&st);
  out << st.wYear << L"-" << st.wMonth << L"-" << st.wDay << L" " << st.wHour << L":" << st.wMinute << L":"
      << st.wSecond << L" " << line << L"\n";
}
// 把文件路径发给已运行实例时使用的 WM_COPYDATA 标记（"LINK"）。
constexpr ULONG_PTR kPathsCopyDataTag = 0x4C494E4B;
// 通道回调：收到路径（拖入、右键/发送到、二次启动）时交给 Dart；Dart 未就绪时先暂存。
inline std::function<void(const std::vector<std::wstring>&)> g_paths_callback;
inline std::vector<std::wstring> g_pending_paths;
inline WNDPROC g_child_prev = nullptr;
// 右键菜单文字：用涟 Link 发送
constexpr wchar_t kSendMenuText[] = L"\u7528\u6D9F Link \u53D1\u9001";
constexpr wchar_t kSendMenuFileKey[] = L"Software\\Classes\\*\\shell\\LinkSend";
constexpr wchar_t kSendMenuDirKey[] = L"Software\\Classes\\Directory\\shell\\LinkSend";

inline std::wstring Utf8ToWide(const std::string& text) {
  if (text.empty()) return L"";
  int length = ::MultiByteToWideChar(CP_UTF8, 0, text.c_str(), static_cast<int>(text.size()), nullptr, 0);
  std::wstring out(static_cast<size_t>(length), L'\0');
  ::MultiByteToWideChar(CP_UTF8, 0, text.c_str(), static_cast<int>(text.size()), out.data(), length);
  return out;
}

inline std::string WideToUtf8(const std::wstring& text) {
  if (text.empty()) return "";
  int length = ::WideCharToMultiByte(CP_UTF8, 0, text.c_str(), static_cast<int>(text.size()), nullptr, 0,
                                     nullptr, nullptr);
  std::string out(static_cast<size_t>(length), '\0');
  ::WideCharToMultiByte(CP_UTF8, 0, text.c_str(), static_cast<int>(text.size()), out.data(), length, nullptr,
                        nullptr);
  return out;
}

// 路径交给 Dart；若通道尚未就绪（冷启动）则暂存，由 Dart 启动后通过 takePaths 取走。
inline void EmitPaths(const std::vector<std::wstring>& paths) {
  if (paths.empty()) return;
  if (g_paths_callback) {
    g_paths_callback(paths);
  } else {
    g_pending_paths.insert(g_pending_paths.end(), paths.begin(), paths.end());
  }
}

// 拖放：读取 HDROP 中的全部路径。
inline void HandleDrop(HDROP drop) {
  std::vector<std::wstring> paths;
  const UINT count = ::DragQueryFileW(drop, 0xFFFFFFFF, nullptr, 0);
  for (UINT i = 0; i < count; ++i) {
    const UINT len = ::DragQueryFileW(drop, i, nullptr, 0);
    std::wstring path(len + 1, L'\0');
    ::DragQueryFileW(drop, i, path.data(), len + 1);
    path.resize(len);
    paths.push_back(path);
  }
  ::DragFinish(drop);
  if (g_hwnd != nullptr) ::ShowWindow(g_hwnd, SW_RESTORE);
  EmitPaths(paths);
}

// 以双 NUL 结尾的宽字符串形式拆分路径。
inline std::vector<std::wstring> SplitNul(const std::wstring& data) {
  std::vector<std::wstring> out;
  std::wstring cur;
  for (wchar_t c : data) {
    if (c == L'\0') {
      if (!cur.empty()) out.push_back(cur);
      cur.clear();
    } else {
      cur.push_back(c);
    }
  }
  if (!cur.empty()) out.push_back(cur);
  return out;
}

// 二次启动时把路径发给已运行实例（WM_COPYDATA）。
inline void SendPaths(HWND target, const std::vector<std::wstring>& paths) {
  if (target == nullptr || paths.empty()) return;
  std::wstring data;
  for (const auto& p : paths) {
    data += p;
    data.push_back(L'\0');
  }
  COPYDATASTRUCT cds = {};
  cds.dwData = kPathsCopyDataTag;
  cds.cbData = static_cast<DWORD>(data.size() * sizeof(wchar_t));
  cds.lpData = data.data();
  DWORD_PTR result = 0;
  ::SendMessageTimeoutW(target, WM_COPYDATA, 0, reinterpret_cast<LPARAM>(&cds), SMTO_ABORTIFHUNG, 5000,
                        &result);
}

// Flutter 子窗口也接受拖放（拖放落在子视图上时由它收到 WM_DROPFILES）。
inline LRESULT CALLBACK ChildWndProc(HWND hwnd, UINT message, WPARAM wparam, LPARAM lparam) {
  if (message == WM_DROPFILES) {
    HandleDrop(reinterpret_cast<HDROP>(wparam));
    return 0;
  }
  return ::CallWindowProcW(g_child_prev, hwnd, message, wparam, lparam);
}

inline void HookDrop(HWND child) {
  if (child == nullptr) return;
  ::DragAcceptFiles(child, TRUE);
  LONG_PTR prev = ::SetWindowLongPtrW(child, GWLP_WNDPROC, reinterpret_cast<LONG_PTR>(&ChildWndProc));
  if (prev != 0) g_child_prev = reinterpret_cast<WNDPROC>(prev);
}

// 显示并激活主窗口（托盘隐藏、最小化时都会恢复）。
inline void RestoreWindow(HWND hwnd) {
  if (hwnd == nullptr) return;
  ::ShowWindow(hwnd, SW_RESTORE);
  ::SetForegroundWindow(hwnd);
}

inline void ShowMenu(HWND hwnd) {
  HMENU menu = ::CreatePopupMenu();
  if (menu == nullptr) return;
  // 显示主窗口 / 退出
  ::AppendMenuW(menu, MF_STRING, kMenuShow, L"\u663E\u793A\u4E3B\u7A97\u53E3");
  ::AppendMenuW(menu, MF_SEPARATOR, 0, nullptr);
  ::AppendMenuW(menu, MF_STRING, kMenuExit, L"\u9000\u51FA");
  POINT pt = {};
  ::GetCursorPos(&pt);
  // 托盘菜单必须先置前，否则点击菜单外时不会自动收起。
  ::SetForegroundWindow(hwnd);
  ::TrackPopupMenu(menu, TPM_RIGHTBUTTON | TPM_BOTTOMALIGN, pt.x, pt.y, 0, hwnd, nullptr);
  ::PostMessageW(hwnd, WM_NULL, 0, 0);
  ::DestroyMenu(menu);
}

inline void RemoveTrayIcon() {
  if (g_hwnd != nullptr) ::Shell_NotifyIconW(NIM_DELETE, &g_nid);
}

inline void Exit() {
  RemoveTrayIcon();
  if (g_hwnd != nullptr) ::DestroyWindow(g_hwnd);
}

inline bool AddTrayIcon();
inline void PromoteTrayIcon();

inline LRESULT CALLBACK TrayWndProc(HWND hwnd, UINT message, WPARAM wparam, LPARAM lparam) {
  if (g_top_level_hook) {
    if (auto handled = g_top_level_hook(hwnd, message, wparam, lparam)) return *handled;
  }
  if (g_taskbar_created != 0 && message == g_taskbar_created) {
    // 资源管理器重启后托盘图标会丢失，需要重新添加。
    g_tray_retries = 0;
    AddTrayIcon();
    return 0;
  } else if (message == WM_TIMER && wparam == kTrayPromoteTimer) {
    ::KillTimer(hwnd, kTrayPromoteTimer);
    PromoteTrayIcon();
    return 0;
  } else if (message == WM_TIMER && wparam == kTrayRetryTimer) {
    if (AddTrayIcon() || g_tray_retries >= kTrayRetryMax) {
      ::KillTimer(hwnd, kTrayRetryTimer);
    }
    return 0;
  } else if (message == kTrayMessage) {
    switch (LOWORD(lparam)) {
      case WM_LBUTTONUP:
      case WM_LBUTTONDBLCLK:
        RestoreWindow(hwnd);
        return 0;
      case WM_RBUTTONUP:
      case WM_CONTEXTMENU:
        ShowMenu(hwnd);
        return 0;
      default:
        return 0;
    }
  } else if (message == WM_DROPFILES) {
    HandleDrop(reinterpret_cast<HDROP>(wparam));
    return 0;
  } else if (message == WM_COPYDATA) {
    const auto* cds = reinterpret_cast<const COPYDATASTRUCT*>(lparam);
    if (cds != nullptr && cds->dwData == kPathsCopyDataTag && cds->lpData != nullptr) {
      const auto* chars = static_cast<const wchar_t*>(cds->lpData);
      std::wstring data(chars, cds->cbData / sizeof(wchar_t));
      RestoreWindow(hwnd);
      EmitPaths(SplitNul(data));
      return TRUE;
    }
  } else if (message == WM_COMMAND) {
    switch (LOWORD(wparam)) {
      case kMenuShow:
        RestoreWindow(hwnd);
        return 0;
      case kMenuExit:
        Exit();
        return 0;
      default:
        break;
    }
  }
  if (g_prev_proc == nullptr) return ::DefWindowProcW(hwnd, message, wparam, lparam);
  return ::CallWindowProcW(g_prev_proc, hwnd, message, wparam, lparam);
}

// 当前进程的 exe 路径（托盘记录的是这个路径）。
inline std::wstring CurrentExePath() {
  wchar_t mod[MAX_PATH * 2] = {};
  DWORD m = ::GetModuleFileNameW(nullptr, mod, ARRAYSIZE(mod));
  return std::wstring(mod, m);
}

// Windows 11 默认把新托盘图标收进“^”隐藏区。这里把本程序的通知图标设为常驻显示（仅当前用户）。
// 对应设置项由系统在图标添加后创建，因此添加成功后延迟执行。
inline void PromoteTrayIcon() {
  HKEY root = nullptr;
  if (::RegOpenKeyExW(HKEY_CURRENT_USER, L"Control Panel\\NotifyIconSettings", 0, KEY_READ, &root) !=
      ERROR_SUCCESS) {
    return;
  }
  const std::wstring self = CurrentExePath();
  wchar_t name[256] = {};
  for (DWORD i = 0;; ++i) {
    DWORD len = ARRAYSIZE(name);
    if (::RegEnumKeyExW(root, i, name, &len, nullptr, nullptr, nullptr, nullptr) != ERROR_SUCCESS) break;
    HKEY sub = nullptr;
    if (::RegOpenKeyExW(root, name, 0, KEY_READ | KEY_SET_VALUE, &sub) != ERROR_SUCCESS) continue;
    wchar_t path[MAX_PATH * 2] = {};
    DWORD bytes = sizeof(path);
    DWORD type = 0;
    if (::RegQueryValueExW(sub, L"ExecutablePath", nullptr, &type, reinterpret_cast<LPBYTE>(path), &bytes) ==
            ERROR_SUCCESS &&
        type == REG_SZ && _wcsicmp(path, self.c_str()) == 0) {
      DWORD one = 1;
      ::RegSetValueExW(sub, L"IsPromoted", 0, REG_DWORD, reinterpret_cast<const BYTE*>(&one), sizeof(one));
      TrayLog(L"tray icon promoted to always show");
    }
    ::RegCloseKey(sub);
  }
  ::RegCloseKey(root);
}

// 添加托盘图标；成功返回 true。失败时记录原因（错误码），由调用方安排重试。
inline bool AddTrayIcon() {
  if (g_hwnd == nullptr) return false;
  if (g_nid.hIcon == nullptr) {
    // 应用图标加载失败时退回系统默认图标，保证托盘位置一定有图标。
    g_nid.hIcon = ::LoadIconW(nullptr, IDI_APPLICATION);
  }
  g_tray_retries++;
  if (::Shell_NotifyIconW(NIM_ADD, &g_nid) == TRUE) {
    TrayLog(L"tray icon added");
    ::SetTimer(g_hwnd, kTrayPromoteTimer, 2000, nullptr);
    return true;
  }
  // 可能已存在（如上次未正常移除），改用更新方式。
  if (::Shell_NotifyIconW(NIM_MODIFY, &g_nid) == TRUE) {
    TrayLog(L"tray icon modified (already present)");
    ::SetTimer(g_hwnd, kTrayPromoteTimer, 2000, nullptr);
    return true;
  }
  TrayLog(L"tray icon add failed, error " + std::to_wstring(::GetLastError()) + L", retry " +
          std::to_wstring(g_tray_retries));
  return false;
}

// 安装托盘：替换窗口过程以接收托盘消息，并添加托盘图标。添加失败时定时重试。
inline bool Install(HWND hwnd) {
  g_hwnd = hwnd;
  g_taskbar_created = ::RegisterWindowMessageW(L"TaskbarCreated");
  LONG_PTR prev = ::SetWindowLongPtrW(hwnd, GWLP_WNDPROC, reinterpret_cast<LONG_PTR>(&TrayWndProc));
  if (prev != 0) g_prev_proc = reinterpret_cast<WNDPROC>(prev);
  g_nid = {};
  g_nid.cbSize = sizeof(g_nid);
  g_nid.hWnd = hwnd;
  g_nid.uID = kTrayIconId;
  g_nid.uFlags = NIF_MESSAGE | NIF_ICON | NIF_TIP;
  g_nid.uCallbackMessage = kTrayMessage;
  g_nid.hIcon = ::LoadIconW(::GetModuleHandleW(nullptr), MAKEINTRESOURCEW(IDI_APP_ICON));
  wcsncpy_s(g_nid.szTip, kAppName, _TRUNCATE);
  if (AddTrayIcon()) return true;
  ::SetTimer(hwnd, kTrayRetryTimer, kTrayRetryMs, nullptr);
  return false;
}

// 系统通知：通过托盘气泡显示（Windows 10/11 以通知中心形式呈现）。
inline void Notify(const std::wstring& title, const std::wstring& body) {
  if (g_hwnd == nullptr) return;
  NOTIFYICONDATAW nid = g_nid;
  nid.uFlags = NIF_INFO;
  nid.dwInfoFlags = NIIF_INFO;
  wcsncpy_s(nid.szInfoTitle, title.c_str(), _TRUNCATE);
  wcsncpy_s(nid.szInfo, body.c_str(), _TRUNCATE);
  ::Shell_NotifyIconW(NIM_MODIFY, &nid);
}

// 任务栏图标闪烁，直到窗口被激活。窗口已在前台时不闪烁。
inline void Flash() {
  if (g_hwnd == nullptr || ::GetForegroundWindow() == g_hwnd) return;
  FLASHWINFO info = {};
  info.cbSize = sizeof(info);
  info.hwnd = g_hwnd;
  info.dwFlags = FLASHW_ALL | FLASHW_TIMERNOFG;
  info.uCount = 0;
  info.dwTimeout = 0;
  ::FlashWindowEx(&info);
}

// 开机自启命令：优先使用单文件启动器的路径（由启动器通过环境变量传入），否则使用本程序路径。
inline std::wstring LaunchExe() {
  std::wstring exe;
  wchar_t env[MAX_PATH * 2] = {};
  DWORD n = ::GetEnvironmentVariableW(L"LINK_LAUNCHER", env, ARRAYSIZE(env));
  if (n > 0 && n < ARRAYSIZE(env)) {
    exe.assign(env, n);
  } else {
    wchar_t mod[MAX_PATH * 2] = {};
    DWORD m = ::GetModuleFileNameW(nullptr, mod, ARRAYSIZE(mod));
    exe.assign(mod, m);
  }
  return exe;
}

inline std::wstring AutostartCommand() {
  return L"\"" + LaunchExe() + L"\" --autostart";
}

inline bool SetRegString(HKEY key, const wchar_t* name, const std::wstring& value) {
  return ::RegSetValueExW(key, name, 0, REG_SZ, reinterpret_cast<const BYTE*>(value.c_str()),
                          static_cast<DWORD>((value.size() + 1) * sizeof(wchar_t))) == ERROR_SUCCESS;
}

// 右键菜单（仅当前用户，无需管理员）：文件与文件夹的 “用涟 Link 发送”。
// MultiSelectModel=Player 让资源管理器对多选项只启动一次，并把全部路径通过 %* 传入。
inline bool SetSendMenuKey(const wchar_t* subkey, bool enabled) {
  if (!enabled) {
    LSTATUS rc = ::RegDeleteTreeW(HKEY_CURRENT_USER, subkey);
    return rc == ERROR_SUCCESS || rc == ERROR_FILE_NOT_FOUND;
  }
  const std::wstring exe = LaunchExe();
  HKEY key = nullptr;
  if (::RegCreateKeyExW(HKEY_CURRENT_USER, subkey, 0, nullptr, 0, KEY_SET_VALUE, nullptr, &key, nullptr) !=
      ERROR_SUCCESS) {
    return false;
  }
  SetRegString(key, nullptr, kSendMenuText);
  SetRegString(key, L"MultiSelectModel", L"Player");
  SetRegString(key, L"Icon", exe);
  ::RegCloseKey(key);

  const std::wstring cmdKey = std::wstring(subkey) + L"\\command";
  HKEY cmd = nullptr;
  if (::RegCreateKeyExW(HKEY_CURRENT_USER, cmdKey.c_str(), 0, nullptr, 0, KEY_SET_VALUE, nullptr, &cmd,
                        nullptr) != ERROR_SUCCESS) {
    return false;
  }
  bool ok = SetRegString(cmd, nullptr, L"\"" + exe + L"\" %*");
  ::RegCloseKey(cmd);
  return ok;
}

inline bool SetSendMenu(bool enabled) {
  bool a = SetSendMenuKey(kSendMenuFileKey, enabled);
  bool b = SetSendMenuKey(kSendMenuDirKey, enabled);
  return a && b;
}

inline bool IsSendMenu() {
  HKEY key = nullptr;
  if (::RegOpenKeyExW(HKEY_CURRENT_USER, kSendMenuFileKey, 0, KEY_QUERY_VALUE, &key) != ERROR_SUCCESS) {
    return false;
  }
  ::RegCloseKey(key);
  return true;
}

inline bool SetAutostart(bool enabled) {
  HKEY key = nullptr;
  if (::RegCreateKeyExW(HKEY_CURRENT_USER, kRunKey, 0, nullptr, 0, KEY_SET_VALUE, nullptr, &key,
                        nullptr) != ERROR_SUCCESS) {
    return false;
  }
  LONG rc = ERROR_SUCCESS;
  if (enabled) {
    std::wstring cmd = AutostartCommand();
    rc = ::RegSetValueExW(key, kAppName, 0, REG_SZ, reinterpret_cast<const BYTE*>(cmd.c_str()),
                          static_cast<DWORD>((cmd.size() + 1) * sizeof(wchar_t)));
  } else {
    rc = ::RegDeleteValueW(key, kAppName);
  }
  ::RegCloseKey(key);
  return rc == ERROR_SUCCESS || (!enabled && rc == ERROR_FILE_NOT_FOUND);
}

inline bool IsAutostart() {
  HKEY key = nullptr;
  if (::RegOpenKeyExW(HKEY_CURRENT_USER, kRunKey, 0, KEY_QUERY_VALUE, &key) != ERROR_SUCCESS) {
    return false;
  }
  LONG rc = ::RegQueryValueExW(key, kAppName, nullptr, nullptr, nullptr, nullptr);
  ::RegCloseKey(key);
  return rc == ERROR_SUCCESS;
}

}  // namespace tray_native

#endif  // RUNNER_TRAY_NATIVE_H_
