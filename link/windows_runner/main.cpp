#include <windows.h>

#include <flutter/dart_project.h>
#include <flutter/flutter_view_controller.h>

#include <cstdlib>
#include <string>
#include <vector>

#include "flutter_window.h"
#include "tray_native.h"
#include "utils.h"

namespace {

// 单程序：同一用户只运行一个实例；再次启动时唤起已有窗口。
const wchar_t kSingleInstanceMutex[] = L"Local\\YangguLinkSingleInstance";
const wchar_t kFlutterWindowClass[] = L"FLUTTER_RUNNER_WIN32_WINDOW";

bool HasArgument(const std::vector<std::string>& args, const char* name) {
  for (const auto& arg : args) {
    if (arg == name) return true;
  }
  return false;
}

}  // namespace

int APIENTRY wWinMain(_In_ HINSTANCE instance, _In_opt_ HINSTANCE prev,
                      _In_ wchar_t* command_line, _In_ int show_command) {
  std::vector<std::string> args = GetCommandLineArguments();
  // 命令行中不以 "-" 开头的参数视为文件路径（发送到、右键菜单、双击关联）。
  std::vector<std::wstring> paths;
  for (const auto& arg : args) {
    if (!arg.empty() && arg[0] != '-') paths.push_back(tray_native::Utf8ToWide(arg));
  }

  HANDLE mutex = ::CreateMutexW(nullptr, TRUE, kSingleInstanceMutex);
  if (mutex != nullptr && ::GetLastError() == ERROR_ALREADY_EXISTS) {
    // 已有实例：等它的窗口就绪（多选时资源管理器可能同时启动多次），再转交路径或唤起窗口。
    HWND existing = nullptr;
    for (int i = 0; i < 50 && existing == nullptr; ++i) {
      existing = ::FindWindowW(kFlutterWindowClass, nullptr);
      if (existing == nullptr) ::Sleep(100);
    }
    if (!paths.empty()) {
      tray_native::SendPaths(existing, paths);
    } else {
      tray_native::RestoreWindow(existing);
    }
    ::CloseHandle(mutex);
    return EXIT_SUCCESS;
  }

  ::CoInitializeEx(nullptr, COINIT_APARTMENTTHREADED);

  flutter::DartProject project(L"data");
  const bool autostart = HasArgument(args, "--autostart");
  tray_native::g_pending_paths = paths;
  project.set_dart_entrypoint_arguments(std::move(args));

  FlutterWindow window(project);
  window.SetStartHidden(autostart);
  Win32Window::Point origin(10, 10);
  Win32Window::Size size(1280, 720);
  if (!window.Create(L"\u6D9F Link", origin, size)) {
    return EXIT_FAILURE;
  }
  window.SetQuitOnClose(true);

  // 托盘图标常驻（关闭窗口时可最小化到托盘，也用于通知气泡）。
  tray_native::Install(window.GetHandle());
  if (autostart) {
    ::ShowWindow(window.GetHandle(), SW_HIDE);
  }

  ::MSG msg;
  while (::GetMessage(&msg, nullptr, 0, 0)) {
    ::TranslateMessage(&msg);
    ::DispatchMessage(&msg);
  }

  tray_native::RemoveTrayIcon();
  ::CoUninitialize();
  return EXIT_SUCCESS;
}
