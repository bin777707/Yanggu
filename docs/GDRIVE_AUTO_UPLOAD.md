# 自动上传构建产物到 Google Drive `Office/产物`

`.github/workflows/build_office_md2.yml` 已内置 `scripts/upload_to_gdrive.py` 自动上传步骤，默认目标目录为：

- **路径**：Google Drive `/Office/产物`
- **Folder ID**：`1f6YnLHPYkWo1AceHM1C6eccqP4a7f8lg`（可通过仓库 Variable `GDRIVE_FOLDER_ID` 覆盖）
- **上传文件**：`Office-MD2-*.apk`、`Office-MD2-*-source.zip`、`SHA256SUMS.txt`

> 个人 Google Drive（My Drive）不支持 Service Account 占用个人配额直接上传，**推荐方案一（OAuth2 Refresh Token）**；仅当目标目录位于 Google Workspace 共享云端硬盘（Shared Drive）时使用方案二。

---

## 方案一：OAuth2 Refresh Token（推荐 · 个人 Google Drive）

1. 打开 [Google Cloud Console](https://console.cloud.google.com/) → 创建/选择项目 → 启用 **Google Drive API**。
2. 配置 **OAuth 同意屏幕**（测试用户添加自己的 Gmail）→ 创建凭据 → **OAuth 客户端 ID**（类型选 *Web application* 或 *Desktop app*，若用 OAuth Playground 需在重定向 URI 中添加 `https://developers.google.com/oauthplayground`）。
3. 打开 [Google OAuth 2.0 Playground](https://developers.google.com/oauthplayground/)：
   - 右上角齿轮 → 勾选 **Use your own OAuth credentials**，填入 `Client ID` 和 `Client Secret`。
   - 左侧输入并授权 scope：`https://www.googleapis.com/auth/drive.file`。
   - 点击 **Exchange authorization code for tokens**，复制得到的 **`refresh_token`**。
4. 打开本仓库 GitHub **Settings → Secrets and variables → Actions → New repository secret**，添加以下 3 个 Secret：
   - `GDRIVE_CLIENT_ID`
   - `GDRIVE_CLIENT_SECRET`
   - `GDRIVE_REFRESH_TOKEN`
5. 保存后，**每次 push 或手动触发 `Build Office MD2 APK & Source Package`**，CI 就会在编译完 APK 后**自动把 APK、源码包和 `SHA256SUMS.txt` 直接上传进 `Office/产物`**，并在构建摘要里附上直达链接。

---

## 方案二：Service Account JSON（仅限 Shared Drive）

1. 将目标 Shared Drive 文件夹共享给 Service Account 邮箱（赋予**内容管理者 / 编辑者**权限）。
2. 在 GitHub **Settings → Secrets and variables → Actions** 中添加 Secret：
   - `GDRIVE_SERVICE_ACCOUNT_JSON`（粘贴完整的 Service Account JSON 内容）
3. 如目标不是默认 `1f6YnLHPYkWo1AceHM1C6eccqP4a7f8lg`，同时添加 Variable `GDRIVE_FOLDER_ID`。
