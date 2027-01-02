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
  HANDLE mutex = ::CreateMutexW(nullptr, TRUE, kSingleInstanceMutex);
  if (mutex != nullptr && ::GetLastError() == ERROR_ALREADY_EXISTS) {
    HWND existing = ::FindWindowW(kFlutterWindowClass, nullptr);
    tray_native::RestoreWindow(existing);
    ::CloseHandle(mutex);
    return EXIT_SUCCESS;
  }

  ::CoInitializeEx(nullptr, COINIT_APARTMENTTHREADED);

  flutter::DartProject project(L"data");
  std::vector<std::string> args = GetCommandLineArguments();
  const bool autostart = HasArgument(args, "--autostart");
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
