// 涟 Link Windows 原生桌面能力：托盘图标、系统通知（气泡）、任务栏闪烁、开机自启。
// 仅在 Windows 运行器中使用，由 main.cpp 与 flutter_window.cpp 调用。
#ifndef RUNNER_TRAY_NATIVE_H_
#define RUNNER_TRAY_NATIVE_H_

#include <windows.h>
#include <shellapi.h>
#include <wchar.h>

#include <string>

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

inline LRESULT CALLBACK TrayWndProc(HWND hwnd, UINT message, WPARAM wparam, LPARAM lparam) {
  if (g_taskbar_created != 0 && message == g_taskbar_created) {
    // 资源管理器重启后托盘图标会丢失，需要重新添加。
    ::Shell_NotifyIconW(NIM_ADD, &g_nid);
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
  return ::CallWindowProcW(g_prev_proc, hwnd, message, wparam, lparam);
}

// 安装托盘：替换窗口过程以接收托盘消息，并添加托盘图标。
inline bool Install(HWND hwnd) {
  g_hwnd = hwnd;
  g_taskbar_created = ::RegisterWindowMessageW(L"TaskbarCreated");
  LONG_PTR prev = ::SetWindowLongPtrW(hwnd, GWLP_WNDPROC, reinterpret_cast<LONG_PTR>(&TrayWndProc));
  if (prev == 0) return false;
  g_prev_proc = reinterpret_cast<WNDPROC>(prev);
  g_nid = {};
  g_nid.cbSize = sizeof(g_nid);
  g_nid.hWnd = hwnd;
  g_nid.uID = kTrayIconId;
  g_nid.uFlags = NIF_MESSAGE | NIF_ICON | NIF_TIP;
  g_nid.uCallbackMessage = kTrayMessage;
  g_nid.hIcon = ::LoadIconW(::GetModuleHandleW(nullptr), MAKEINTRESOURCEW(IDI_APP_ICON));
  wcsncpy_s(g_nid.szTip, kAppName, _TRUNCATE);
  return ::Shell_NotifyIconW(NIM_ADD, &g_nid) == TRUE;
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
inline std::wstring AutostartCommand() {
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
  return L"\"" + exe + L"\" --autostart";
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
