#include "flutter_window.h"

#include <flutter/standard_method_codec.h>

#include <optional>
#include <vector>

#include "flutter/generated_plugin_registrant.h"
#include "tray_native.h"

namespace {

// UTF-8 转宽字符串（Windows API 需要 UTF-16）。
std::wstring Utf8ToWideString(const std::string& text) {
  if (text.empty()) return L"";
  int length = ::MultiByteToWideChar(CP_UTF8, 0, text.c_str(), static_cast<int>(text.size()), nullptr, 0);
  std::wstring out(static_cast<size_t>(length), L'\0');
  ::MultiByteToWideChar(CP_UTF8, 0, text.c_str(), static_cast<int>(text.size()), out.data(), length);
  return out;
}

std::string StringArg(const flutter::EncodableMap& map, const char* key) {
  auto it = map.find(flutter::EncodableValue(std::string(key)));
  if (it == map.end()) return "";
  const auto* value = std::get_if<std::string>(&it->second);
  return value ? *value : "";
}

bool BoolArg(const flutter::EncodableMap& map, const char* key) {
  auto it = map.find(flutter::EncodableValue(std::string(key)));
  if (it == map.end()) return false;
  const auto* value = std::get_if<bool>(&it->second);
  return value ? *value : false;
}

}  // namespace

FlutterWindow::FlutterWindow(const flutter::DartProject& project) : project_(project) {}

FlutterWindow::~FlutterWindow() {}

bool FlutterWindow::OnCreate() {
  if (!Win32Window::OnCreate()) {
    return false;
  }

  RECT frame = GetClientArea();
  flutter_controller_ = std::make_unique<flutter::FlutterViewController>(
      frame.right - frame.left, frame.bottom - frame.top, project_);
  if (!flutter_controller_->engine() || !flutter_controller_->view()) {
    return false;
  }
  RegisterPlugins(flutter_controller_->engine());
  // window_manager 等插件通过 HandleTopLevelWindowProc 接收窗口消息（如拦截关闭按钮）。
  tray_native::g_top_level_hook = [this](HWND hwnd, UINT message, WPARAM wparam,
                                         LPARAM lparam) -> std::optional<LRESULT> {
    if (!flutter_controller_) return std::nullopt;
    return flutter_controller_->HandleTopLevelWindowProc(hwnd, message, wparam, lparam);
  };
  SetChildContent(flutter_controller_->view()->GetNativeWindow());
  // 拖放：顶层窗口与 Flutter 子视图都接受文件拖入。
  ::DragAcceptFiles(GetHandle(), TRUE);
  tray_native::HookDrop(flutter_controller_->view()->GetNativeWindow());

  channel_ = std::make_unique<flutter::MethodChannel<flutter::EncodableValue>>(
      flutter_controller_->engine()->messenger(), "link/desktop",
      &flutter::StandardMethodCodec::GetInstance());
  channel_->SetMethodCallHandler(
      [this](const flutter::MethodCall<flutter::EncodableValue>& call,
             std::unique_ptr<flutter::MethodResult<flutter::EncodableValue>> result) {
        HandleMethodCall(call, std::move(result));
      });

  // 路径（拖入、右键/发送到、二次启动）推送给 Dart 的 openPaths。
  tray_native::g_paths_callback = [this](const std::vector<std::wstring>& paths) {
    if (!channel_) return;
    flutter::EncodableList list;
    for (const auto& p : paths) {
      list.push_back(flutter::EncodableValue(tray_native::WideToUtf8(p)));
    }
    channel_->InvokeMethod("openPaths", std::make_unique<flutter::EncodableValue>(list));
  };

  // 第一帧绘制完成后再显示窗口，避免启动时闪出空白窗口；开机自启时保持隐藏。
  flutter_controller_->engine()->SetNextFrameCallback([this]() {
    if (!start_hidden_) {
      ::ShowWindow(GetHandle(), SW_SHOW);
    }
  });
  flutter_controller_->ForceRedraw();
  return true;
}

void FlutterWindow::OnDestroy() {
  tray_native::g_top_level_hook = nullptr;
  tray_native::g_paths_callback = nullptr;
  channel_ = nullptr;
  if (flutter_controller_) {
    flutter_controller_ = nullptr;
  }
  Win32Window::OnDestroy();
}

void FlutterWindow::HandleMethodCall(
    const flutter::MethodCall<flutter::EncodableValue>& call,
    std::unique_ptr<flutter::MethodResult<flutter::EncodableValue>> result) {
  const std::string& method = call.method_name();
  const auto* args = std::get_if<flutter::EncodableMap>(call.arguments());

  if (method == "show") {
    tray_native::RestoreWindow(GetHandle());
    result->Success();
  } else if (method == "flash") {
    tray_native::Flash();
    result->Success();
  } else if (method == "notify") {
    std::wstring title = Utf8ToWideString(args ? StringArg(*args, "title") : "");
    std::wstring body = Utf8ToWideString(args ? StringArg(*args, "body") : "");
    tray_native::Notify(title, body);
    result->Success();
  } else if (method == "setAutostart") {
    bool enabled = args ? BoolArg(*args, "enabled") : false;
    result->Success(flutter::EncodableValue(tray_native::SetAutostart(enabled)));
  } else if (method == "isAutostart") {
    result->Success(flutter::EncodableValue(tray_native::IsAutostart()));
  } else if (method == "startedHidden") {
    result->Success(flutter::EncodableValue(start_hidden_));
  } else if (method == "revealFile") {
    // 用 ShellExecute 直接传递 /select,"路径"：Dart 的 Process.start 会对含空格的参数再加一层引号，
    // 资源管理器因此解析失败，只会打开默认位置（文档）。
    std::wstring path = Utf8ToWideString(args ? StringArg(*args, "path") : "");
    std::wstring params = L"/select,\"" + path + L"\"";
    HINSTANCE rc = ::ShellExecuteW(nullptr, L"open", L"explorer.exe", params.c_str(), nullptr, SW_SHOWNORMAL);
    result->Success(flutter::EncodableValue(reinterpret_cast<INT_PTR>(rc) > 32));
  } else if (method == "takePaths") {
    flutter::EncodableList list;
    for (const auto& p : tray_native::g_pending_paths) {
      list.push_back(flutter::EncodableValue(tray_native::WideToUtf8(p)));
    }
    tray_native::g_pending_paths.clear();
    result->Success(flutter::EncodableValue(list));
  } else if (method == "setSendMenu") {
    bool enabled = args ? BoolArg(*args, "enabled") : false;
    result->Success(flutter::EncodableValue(tray_native::SetSendMenu(enabled)));
  } else if (method == "isSendMenu") {
    result->Success(flutter::EncodableValue(tray_native::IsSendMenu()));
  } else {
    result->NotImplemented();
  }
}
