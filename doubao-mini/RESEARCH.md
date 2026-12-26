# 豆包网页版协议研究笔记

本项目（UI 套壳 + 本地爬虫服务）逆向依据的公开研究与实测结论汇总。来源均为公开开源项目，仅供个人学习交流。

## 来源项目

| 项目 | 语言 | 关键贡献 |
| --- | --- | --- |
| [hj01857655/Doubao2api](https://github.com/hj01857655/Doubao2api) | Go | 桌面端 `/chat/completion` 五段信封、SSE 事件语义、设备参数成套要求、扫码登录三端点（含回归测试夹具） |
| [5201213/doubao-free-api](https://github.com/5201213/doubao-free-api) | Python | `/im/*` 对话链协议（列表/历史/删除）、Samantha 信封、纯算 `a_bogus` 签名实现（`pure_signer.py`，SM3+RC4，约 390 行） |
| [re-proxy/doubao-relay-web](https://github.com/re-proxy/doubao-relay-web) | Go | Samantha 接口免签名实测、每请求随机设备参数、扫码登录与 CSRF 头、账号校验经验 |

## 1. 发送消息：双协议结论（免签名）

### 桌面端协议（主）

- `POST https://www.doubao.com/chat/completion`，`aid=582478` 的成套桌面设备参数
  （`device_id/fp=verify_<device_id>/tea_uuid/web_id/pc_version=2.32.5/chromium_version/...`，顺序与取值需自洽）。
- 信封五段：`client_meta`（含 `bot_id=7338286299411103781`、`local_conversation_id`）/
  `messages[]`（`content_block` 文本块）/ `option`（`need_create_conversation`、`conversation_init_ext` 模型参数等）/
  `user_context` / `ext`（全字符串值）。
- SSE 是**具名事件帧**（`event:` + `data:`，空行分隔）：`SSE_ACK`（回 `conversation_id`）、
  `STREAM_MSG_NOTIFY`、`CHUNK_DELTA`（`data.text`）、`STREAM_CHUNK`（`patch_op[].patch_object=1` 正文 / `50` 建议 / `111` TTS 镜像需忽略）、
  `SSE_REPLY_END`（`end_type=1` 正文完成、`3` 最终完成）。正文片段两通道不重叠，直接累加。
- 实测结论：`a_bogus` / `msToken` 服务端不校验；身份靠成套自洽设备面 + 完整 Cookie。

### 网页版 Samantha 协议（兜底）

- `POST /samantha/chat/completion`，`aid=497858`，请求体
  `{bot_id, completion_option{need_create_conversation,...}, conversation_id, local_conversation_id, local_message_id, messages[{content: "{\"text\":...}", content_type: 2001}], ext:{fp}}`。
- SSE 为 `data: {event_type, event_data}`，`event_type=2001` 时 `message.content` 的 JSON `text` 为**增量片段**（累加）；
  `conversation_id` 在事件负载深处，需深搜捕获。
- relay-web 实测同样免签名，且每请求随机生成 `device_id/web_id`（`7`+18 位）也能通过——说明风控核心是
  Cookie 完整性与参数自洽，而非签名或固定设备值。
- 本项目策略：桌面协议优先（解析最明确）；桌面端在产出任何正文前失败时，自动切换 Samantha 再试一次。

### 为什么没有移植纯算 `a_bogus`

`pure_signer.py`（SM3 双重哈希 + RC4 + 多套自定义 Base64 字母表 + 环境/屏幕指纹拼包）可以移植，
但两个独立 Go 项目已实测免签名可用，移植成本（约 400 行且需对测试向量逐字校验）与风控变化时的收益不成比例。
若日后接口开始强制签名，按该文件结构移植即可（算法与抖音网页版同源）。

## 2. 对话列表 / 历史 / 删除：IM 协议

`POST /im/*`，参数面与 Samantha 相同（`aid=497858`、`samantha_web=1` 等），正文走 `cmd + uplink_body + sequence_id` 信封：

- 列表：`/im/chain/recent_conv`，`cmd=3200` → `downlink_body.pull_recent_conv_chain_downlink_body.cells[].conversation{conversation_id, name, update_time, create_time, messages[]}`。
- 信息：`/im/conversation/info`，`cmd=1110` → `get_conv_info_downlink_body.conversation_info`。
- 历史：`/im/chain/single`，`cmd=3100`，`anchor_index` 分页（下一页锚点 = 本页最小 `index_in_conv - 1`，`has_more` 控制）；
  消息结构 `parseImMessage`：`content_type=9999` 时走 `content_block[]`
  （10000 文本 / 10040 思考 / 10052 附件 / 2074 生成图），否则 `content` JSON 的 `text` / `images`。
- 删除：`/im/conversation/batch_del_user_conv`，`cmd=4171`。
- 消息反馈（2026-12-26 据 chat bundle 确证）：`/im/message/feedback_msg`，`cmd=2220`，
  `feedback_msg_uplink_body{conversation_id, message_id, conversation_type:3, feedback_source:0, feedback_type(1赞/2踩/0取消), feedback_detail_types:[]}`。
- 消息删除：`/im/message/batch_update_status`，`cmd=2210`，
  `batch_update_msg_status_uplink_body{conversation_id, conversation_type:3, message_body_list:[{message_id, status:5(已删除), local_message_id}]}`。
- 切换重新生成：`/im/message/switch_regenerate`，`cmd=2232`，
  `switch_regenerate_msg_uplink_body{message_id, reply_id}`（在已有候选间切换；无候选时客户端以 `ext.regen=1` 重发）。
- 资料（2026-12-26 bundle 确证）：`POST /alice/profile/self_brief` `{avatar_format:"png"}`、
  `POST /alice/profile/self` `{visit_id, avatar_format}`（响应 `data.profile_brief` 为资料主体）、
  `POST /alice/user/get_account_info`（空体）。旧猜测端点 `/api/user/info` 等均无效。
- 资源上传（聊天附件，2026-12-26 bundle 确证）：租户/场景固定 `tenant_id:"5", scene_id:"5"`；
  快速预检 `/alice/resource/pre_check_fast_upload`（`fingerprint_meta` 含 SHA-256 的 `origin_hash`、`biz_domain:"bot_chat"`、`upload_scene:"CHAT_DIRECT_IMAGE"`，命中后用 `target_uri/target_resource_id` 注册）；
  准备 `/alice/resource/prepare_upload` `{resource_type}`（File=1/Image=2/Audio=3/Video=4）返回
  `upload_auth_token{access_key,secret_key,session_token,current_time,expired_time}`、`service_id`、`upload_host`；
  字节经官方上传 SDK（`refreshSTSToken`/`setOption{imageHost}`）直传 `https://www.doubao.com/top/v1`；
  SDK 本体在 async chunk `cd.*.js`（火山 ImageX/TOS 上传 SDK），协议已由 CI 探针深挖确证：
  STS 形状 `{CurrentTime,ExpiredTime,SessionToken,AccessKeyId,SecretAccessKey}`（源 `auth.{current_time,expired_time,session_token,access_key_id,secret_access_key}`）；
  ① `GET /top/v1?Action=ApplyImageUpload&Version=2018-08-01&ServiceId&FileSize&FileExtension&NeedFallback=true&s=<rand>&X-Amz-Expires=604800`，
  SigV4 签名（signer 的 volc/AWS 双分支中 cd chunk 全部构造点未传 `isVolcengine`，实际走 AWS 分支：
  算法 `AWS4-HMAC-SHA256`、scope `date8/cn-north-1/imagex/aws4_request`、密钥链 `HMAC("AWS4"+sk,date8)→region→service→aws4_request`、
  头 `X-Amz-Date`/`x-amz-security-token`/`X-Amz-Content-Sha256`，不签黑名单含 content-type 等，host 不在请求头中故不签，payload hash 为体 SHA-256/空串 SHA-256）→
  `Result.UploadAddress{SessionKey, StoreInfos[{StoreId,UploadID,Auth,StoreUri}], UploadHosts[0], UploadHeader}`；
  ② TOS 初始化 `POST https://{UploadHosts[0]}/upload/v1/{StoreInfos[0].StoreUri}?uploadmode=part&phase=init` →
  `{code:2000, data:{uploadid}}`；③ TOS 直传 `POST .../upload/v1/{StoreUri}?uploadid={uploadid}&part_number=1&phase=transfer`（二进制体），
  头 `Authorization: StoreInfos[0].Auth`、`Content-CRC32: <crc32hex>`、`X-Storage-U: encodeURIComponent(userId)` + 合并 UploadHeader（剔除 X-Storage-Mode）；
  ④ TOS 合并 `POST ...?uploadmode=part&phase=finish&uploadid={uploadid}`，body `1:<crc32hex>`；
  ⑤ `POST /top/v1?Action=CommitImageUpload&Version=2018-08-01&ServiceId`，body `{"SessionKey":...}` →
  `Result.Results[0].Uri`（`UriStatus=2000` 为成功）即注册用 uri（亦等于 StoreInfos[0].StoreUri）；
  另注：原生桥不得给签名请求追加 msToken（会破坏网关签名重算）；资料头像在 `profile_brief.image.origin_url`；
  注册 `/alice/resource/register`，`resource_list[{uri, resource_type, meta:{image_meta:{data:{identifier},parse_extra:{},image_info:{file_name,width,height,size,format}}, target_meta?}}]` → `data[uri].resource_id`；
  签名 `/alice/message/get_file_url` `{uris, type, format, expire_second}` → `data.file_urls[].main_url`。
- 发送附件块：`block_type=10052` 排在文本块之前；图片附件 `{type:1(AttachmentTypeImage), identifier, image:{image_ori:{url,width,height,format,url_formats:{}}, image_thumb:{...}}, parse_state:1, review_state:1, upload_status:1, progress:100}`（枚举 ParseState_Success=1、ReviewState_Access=1、UploadStatusSuccess=1）。
- 接口探针：`.github/workflows/doubao-probe.yml` 在 GitHub Actions 上抓取 doubao 网页与全部 async chunk（经 SSR HTML 的 name→chunkIds→hash 清单展开并行下载），用 `tools/mine_doubao_bundles.py` 挖掘端点，报告回推到分支 `probe-reports/`。

## 3. 扫码登录：passport 三端点

```
GET  /chat/                                      暖会话，先落地 ttwid / odin_tt 等设备 Cookie
GET  /passport/safe/csrf_token/?aid=497858       取 passport_csrf_token (Set-Cookie + body)
GET  /passport/web/get_qrcode/?next=<enc>&aid=497858     出码: data{qrcode(PNG base64), token, expire_time}
GET  /passport/web/check_qrconnect/?next=&token=&aid=    轮询: data.status new -> scanned -> confirmed
跟随 data.redirect_url (≤6 跳, 每跳手动合并 Set-Cookie) 收齐登录 Cookie
```

实测要点（多项目一致）：

- 登录面 `aid=497858`，与桌面聊天面 `582478` 混用会报 `error_code 22` 非法应用；
  端点必须带尾斜杠与 `next` 参数。
- 轮询必须带头 `x-tt-passport-csrf-token: <passport_csrf_token cookie 值>`，
  缺失时恒返回 `2035` 非法请求（且与"二维码过期"同表现，最容易误判）。
- 二维码 `new` 状态约 60 秒变 `expired`；过期后在同一会话重新出码（新 token）即可，
  本项目服务端在 poll 时自动刷新并下发新码图。
- `2156/2157` 为繁忙类瞬时错误，确认瞬间可能出现，需容忍继续轮询；`2046` 表示登录被拒（风控），需上报不静默。
- 回跳链每跳都要带已积累 Cookie 才下发 `sessionid` 等鉴权名；最终只保留必需 8 项
  （`sessionid, sessionid_ss, sid_tt, sid_guard, uid_tt, uid_tt_ss, ttwid, passport_csrf_token`，
  `d_ticket/s_v_web_id` 实测不下发也不需要）并校验齐全。

## 4. 订阅额度接口

```
POST /alice/commerce/sale/subscription/quota/summary/
POST /alice/commerce/sale/subscription/overview/
```

（`aid=497858` 参数面 + CSRF 头）。只返回各额度池的 `used_percent` 与 `end_time`，不返回绝对积分总数；
池分布在 `window_limit_section.window_limit_groups[]`、活动池、额外加油包等多处，
本项目以通用深搜 `used_percent` 节点的方式解析为池列表（名称取同级 `name/title/pool_name` 等字段）。

## 5. 设备参数的页面内捕获（桥接脚本 v2）

服务端手填 `device_id/web_id/tea_uuid/fp` 容易与账号真实浏览器指纹不一致。
在 doubao.com 页面内运行的桥接脚本可利用 `performance.getEntriesByType('resource')`
已加载请求 URL 中的现成参数（官方客户端每请求都带全套），捕获后回传；
且脚本运行在同源页面，可直接用 `credentials:'include'` 调 `/im/*` 抓列表与当前对话历史
（这是同源红利——跨源 iframe/壳层做不到），作为服务未启动时的完整兜底。

## 6. 仍未确证的部分

- **账户资料接口**：未找到公开确证的端点。`/samantha/user/preference/get` 与若干
  `/api/user/info` 候选均以深搜字段方式尝试，取不到时由桥接脚本的 DOM/API 提取兜底
  （昵称、头像、套餐文本）。后续若有新的抓包样本可继续补。
- **风控漂移**：`710022004`（滑块验证）、`710010702`、`error_code 13`（会话过期）等均为上游不定期策略变化的表现，
  任何逆向实现都可能随时失效；本项目的应对是双协议互备 + 页面桥接 + 网页版直开三层降级。
