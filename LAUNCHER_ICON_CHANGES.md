# Aether 启动器图标清晰度修复 — 改动说明（未编译）

生成时间: 2026-12-19 (Asia/Shanghai)

## 问题
启动器图标锯齿明显。原自适应图标 foreground 是缩放位图（`mipmap-*/ic_launcher_foreground.webp`），
在 launcher 中被拉伸放大后边缘模糊/锯齿。

## 要求
采用项目内的软件图标（`assets/brand/aether-icon-source.png`，黑色土星图案，5016×5016），
把黑色图案转成 SVG，并用代码整张调色，使启动时以主题亮色显示。

## 做法

### 1. 矢量化（tools/vectorize_launcher.py）
- 读取 `assets/brand/aether-icon-source.png`，二值化取黑色图案，追踪外轮廓与内部孔洞（星星空心），
  Ramer-Douglas-Peucker 简化，生成 Android `<vector>` 的 `pathData`（10 条轮廓，280 个点）。
- 归一化：内容居中并缩放到自适应图标安全圆内（最大半径 32.6 < 安全 33）。
- 一次生成三个矢量：
  - `drawable/ic_launcher_foreground_vector.xml`（foreground，`@color/launcher_foreground`）
  - `drawable/ic_launcher_monochrome_vector.xml`（Android 13+ 单色层，纯黑让系统着色）
  - `drawable/splash_logo_vector.xml`（splash 动画用，带 `group name="logo"`，`@color/splash_logo`）

### 2. 代码/主题调色
- `values/colors.xml`：新增 `launcher_foreground = @color/aether_primary`（日间主题主色 #0059C8）；
  `splash_logo` 改为 `@color/aether_primary`（原来是固定青绿 #008C84）。
- `values-night/colors.xml`：`launcher_foreground = @color/aether_primaryContainer`（白底上仍可读）；
  `splash_logo = @color/aether_primary`（夜间亮色 #ABC7FF）。
- 矢量 path 的 `fillColor` 全部引用颜色资源，整张图标随主题变色，无硬编码黑。

### 3. 接入
- `mipmap-anydpi-v26/ic_launcher.xml` 与 `ic_launcher_round.xml`：foreground 指向矢量，
  monochrome 指向单色矢量。
- `drawable/avd_splash.xml` 与 `drawable-night/avd_splash.xml`：drawable 指向 `splash_logo_vector`。
- API 23–25 无自适应图标：`tools/render_legacy_icons.py` 用同一矢量以 4× 超采样重渲染
  `mipmap-*/ic_launcher(.round).webp`（主题蓝 + 白底），消除旧位图锯齿。

## 校验
- 9 个改动 XML 全部解析通过；`check_source.py` 35 项通过。
- 矢量内容范围 x 25..83 / y 31.3..76.7，最大半径 32.59，落在 66dp 安全圆内。
- 未编译 APK、未设备实测。

## 回归建议
- 桌面图标（圆/方/自适应遮罩）清晰无锯齿，日/夜均为主题色。
- Android 13+ 主题图标（monochrome）跟随系统着色。
- 启动画面图标为矢量动画，颜色跟随主题主色。
- API 23–25 旧机位图图标同样清晰。
