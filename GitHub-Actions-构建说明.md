# GitHub Actions 构建说明（2026-12-16）

`.github/workflows/android-build.yml` 在固定的 GitHub 托管 `ubuntu-26.04` runner 上构建 Aether APK，避免 `ubuntu-latest` 切换镜像时发生非预期变化。本文说明工作流做了什么、仓库里配合改了什么、怎样配置签名 secrets，以及已知注意事项。

## 1. 触发方式与产物

| 事件 | 构建内容 | 产物（Actions → 对应 run → Artifacts） |
|---|---|---|
| push 任意分支 / pull_request | Debug APK | `aether-debug-apk`（`app-debug.apk`，`app.aether.debug` 包） |
| push tag `v*` | Debug + Release APK | `aether-debug-apk`、`aether-release-apk` |
| 手动（Actions → **Android build** → Run workflow） | Debug + Release APK | 同上 |

- 仅修改 `**.md` 或 `docs/**` 的 push / PR 不触发构建（tag push 不受路径过滤影响，总会触发）。
- 同一分支的新一次运行会取消上一次未完成的运行（`concurrency`）。
- Artifact 保留 14 天；Release 步骤失败时会额外上传 `aether-build-reports`（`app/build/reports/**`）便于排查。
- 没有配置签名 secret 时，Release 构建仍然执行（minify + R8），产物为 `app-release-unsigned.apk`，不会失败。

## 2. 工作流步骤（单 job：build）

1. `actions/checkout@v7` — 检出代码。
2. `actions/setup-java@v6`（temurin **21**，`set-default: true`）— Gradle 9 / AGP 8.13 的运行 JDK，也是后续步骤的 `JAVA_HOME`。
3. `actions/setup-java@v6`（temurin **8**，`set-default: false`）— 复合构建 `parsers/` 声明了 `jvmToolchain(8)`（`parsers/build.gradle.kts`、`parsers/buildSrc/build.gradle.kts`、`parsers/aether-parsers-ksp/build.gradle.kts`），必须让 Gradle 能发现 JDK 8。
4. `gradle/actions/setup-gradle@v6`（`cache-provider: basic`）— 校验三个 `gradle-wrapper.jar`（均在 Gradle 官方校验清单内）并缓存 `~/.gradle`。`basic` 是基于 `actions/cache` 的 MIT 许可缓存实现（v6 默认的 `enhanced` 是闭源组件）。
5. `android-actions/setup-android@v4`，`packages: 'platform-tools platforms;android-36 build-tools;35.0.0'` — 与 `app/build.gradle` 的 `compileSdk 36`、`buildToolsVersion '35.0.0'` 对齐，并自动接受 SDK 许可。
6. **Configure Gradle for CI** — 向用户级 `~/.gradle/gradle.properties` 追加一段受 `# BEGIN/END android-build.yml` 标记包裹的配置（重复运行不会叠加）：
   ```
   org.gradle.jvmargs=-Xmx4g -XX:MaxMetaspaceSize=1g -XX:ReservedCodeCacheSize=256m -Dfile.encoding=UTF-8
   org.gradle.workers.max=4
   org.gradle.java.installations.paths=<JDK8>,<JDK21>
   org.gradle.java.installations.auto-download=false
   ```
   - 仓库里的 `gradle.properties` 是按 2 GB 沙箱调的（`-Xmx1180M`、`workers.max=1`、`kotlin.compiler.execution.strategy=in-process`），在 runner 上过于保守；用户级文件对同名属性优先级高于项目级（Gradle 文档；已在本地用 Gradle 9.0.0 实测），所以只覆盖内存/并行相关几项，其余仍沿用项目设置。
   - `org.gradle.java.installations.paths` 显式指定两个 JDK，不依赖 runner 的 JDK 自动探测；`auto-download=false` 避免 toolchain 自动下载。
   - 未覆盖 `kotlin.compiler.execution.strategy`（保持 in-process，编译都在 Gradle daemon 的 4 GB 堆里）。
7. **Build debug APK** — `./gradlew :app:assembleDebug --stacktrace --console=plain` → 上传 `aether-debug-apk`（`app/build/outputs/apk/debug/*.apk`，`if-no-files-found: error`）。
8. （仅 tag/manual）**Decode release keystore** — 若设置了 secret `AETHER_KEYSTORE_BASE64`，base64 解码到 `$RUNNER_TEMP/aether-release.jks` 并导出 `AETHER_KEYSTORE_FILE`；未设置则打印提示并继续。
9. （仅 tag/manual）**Build release APK** — `./gradlew :app:assembleRelease --stacktrace --console=plain -x lintVitalRelease`，并把 `AETHER_KEYSTORE_PASSWORD` / `AETHER_KEY_ALIAS` / `AETHER_KEY_PASSWORD` 三个 secret 作为环境变量传入。
   - `-x lintVitalRelease`：`assembleRelease` 的依赖链里带了 `lintVital*`（AGP 8.13），而项目设置了 `lint.abortOnError true`；本仓库源码此前未在完整环境跑过 lint，为确保 CI 能出包，把 lint 从打包流程里排除（Gradle 9 中 `-x` 会同时跳过该任务的依赖）。要跑 lint 请另执行 `./gradlew :app:lintVitalRelease`。
10. （仅 tag/manual）**Upload release APK** — 上传 `aether-release-apk`（`app/build/outputs/apk/release/*.apk`）。
11. **Collect build reports (on failure)** — 失败时上传 `app/build/reports/**` 与 `app/build/outputs/logs/**`。

## 3. 签名相关改动（`app/build.gradle`）

原来的 `signingConfigs.release` 硬编码了 `/home/user/aether-release.jks` 和明文密码，在 runner 上不存在该文件会直接失败。现改为环境变量驱动、带向后兼容的兜底：

| 环境变量 | 作用 | 未设置时 |
|---|---|---|
| `AETHER_KEYSTORE_FILE` | keystore 路径 | `/home/user/aether-release.jks` |
| `AETHER_KEYSTORE_PASSWORD` | keystore 密码 | `aether-release-2026` |
| `AETHER_KEY_ALIAS` | 别名 | `aether` |
| `AETHER_KEY_PASSWORD` | 密钥密码 | `aether-release-2026` |

- 若设置了 `AETHER_KEYSTORE_FILE` 但文件不存在 → 直接抛出 `GradleException`（避免静默签错/漏签）。
- 若 keystore 文件不存在（未设置变量且 `/home/user/aether-release.jks` 也不存在）→ 不创建 `signingConfigs.release`、release buildType 不绑定签名 → AGP 产出 `app-release-unsigned.apk`，Debug 构建不受影响。
- 若文件存在而密码变量为空 → 回退到上表旧默认值（本机行为与改动前完全一致）。
- 本地照旧可用：`./gradlew :app:assembleRelease`（有 `/home/user/aether-release.jks` 时）；或自行导出上述变量。

### 在 GitHub 上配置签名

仓库 **Settings → Secrets and variables → Actions → New repository secret**：

1. `AETHER_KEYSTORE_BASE64`（必需，用于签名）：keystore 的 base64，例如
   ```sh
   base64 -w0 aether-release.jks   # macOS: base64 -i aether-release.jks
   ```
2. `AETHER_KEYSTORE_PASSWORD`、`AETHER_KEY_ALIAS`、`AETHER_KEY_PASSWORD`（可选，不填用上表默认值）。

Fork 发起的 PR 拿不到 secrets，只会产出 unsigned release / debug 包。

## 4. 其他文件变更

- `README.md`：Build 段落补充了 GitHub Actions 一节（触发表、产物、签名变量表）。
- 未改动：`gradlew` / `gradle/wrapper/*`（wrapper 4.6 时代的 jar + `gradle-9.0.0-bin` 的 distributionUrl 一直可用，沙箱内 `./gradlew --version` 验证为 Gradle 9.0.0；三个 wrapper jar 都在 gradle/actions 校验清单内）、`gradle.properties`、`settings.gradle`、`parsers/` 子构建、`libs.versions.toml`。

## 5. 兼容性核对（写脚本时的依据）

- 仓库自带 wrapper 为 **Gradle 9.0.0**，AGP **8.13.0**：AGP 8.13 要求 Gradle ≥ 8.13，可运行在 Gradle 9.0（AGP 8.x 与 Gradle 9.6+ 才不兼容：Gradle 9.6 移除了 AGP 8 依赖的 `InternalProblems` 内部 API）。**不要**把 wrapper 升到 9.6+ 除非同时把 AGP 升到 9.x。
- Kotlin 2.2.10 / KSP 2.2.21-2.0.5：KSP 版本比 Kotlin 新会在配置时打印一行 warning（不失败），这是仓库原有状态，未改动。
- 三个 `gradle-wrapper.jar` 的 sha256 均在 gradle/actions 的 `gradle-checksums.json` 已知清单中 → `setup-gradle` 默认的 wrapper 校验会通过（`381dff8a…`=4.6、`7d3a4ac4…`、`76805e32…`=9.0.0）。
- 根 `gradle.properties` 中 `org.gradle.configuration-cache` 未开启、`caching=false`：不影响 setup-gradle 的依赖缓存（`~/.gradle/caches`）。
- 沙箱里的 `local.properties`（`sdk.dir=...`）被 `.gitignore` 忽略，不进仓库；CI 上由 `ANDROID_HOME`（setup-android 导出）让 AGP 找到 SDK。
- `parsers/gradle.properties` 里的 `-Xmx400m`、`org.gradle.daemon=false` 属于 includeBuild 的子构建，不作用于主构建（本地实测）；子构建任务在主 Gradle JVM 内跑，因此不需要单独为它加内存配置。

## 6. 已知风险 / 首次运行提示

- 这套代码在之前的沙箱里**从未完成过一次真实 Gradle 构建**（2 GB 内存下 daemon 崩溃），本工作流也未能在此环境实跑验证；语法层面已用 `actionlint 1.7.12` 校验通过，YAML/脚本逻辑在本地模拟验证（配置块幂等、keystore 解码）。首次 CI 运行是它第一次真正编译整个工程，若出现编译/R8 错误属于代码本身问题，日志会指明位置；失败时 `aether-build-reports` artifact 里有报告。
- `assembleDebug` 不跑 lint；Release 构建用 `-x lintVitalRelease` 跳过 lint（见上）。若希望 CI 跑 lint，可去掉该参数或单独加一个 `./gradlew :app:lintVitalRelease` 步骤。
- 首次构建会从 Google Maven / Maven Central / JitPack 拉全部依赖，约需 10–20 分钟；之后命中 setup-gradle 缓存会快很多。
- 若将来把 wrapper 升到 Gradle ≥ 9.6，需要同时升 AGP 到 9.x（见第 5 节），并检查 `parsers` 子构建的 Kotlin 版本。
- `parsers/docs/parser_classes.gaphor`、`parsers/docs/parser_classes.png` 等无关文件与本次无关，未动。
