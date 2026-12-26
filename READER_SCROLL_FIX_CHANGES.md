# Aether 阅读器卡顿/加载混乱/尺寸错乱修复 — 源码级改动汇总（未编译）

生成时间: 2026-12-19 15:15:39 (Asia/Shanghai)

## 现象
条漫滑动卡顿、加载混乱、莫名超大/超小尺寸，单图模式也有错误比例。

## 根因定位（两个独立维度）

### A. SSIV 图片库 fork 的 downSampling 状态机缺陷（核心）
共享表：ssiv/src/main/java/com/davemorrissey/labs/subscaleview/

1. [Tile.kt] bitmap setter 把 isValid 无条件置 true：recycle()→bitmap=null 也置 true，
   导致 invalidateAll() 的失效标记被立刻撤销，旧瓦片被当成有效数据 → 加载混乱/闪烁。
2. [SubsamplingScaleImageView.refreshRequiredTiles] base layer 瓦片失效后只设 isVisible，
   从不重新解码 → 底层是旧 downSampling 瓦片，上层是新瓦片 → 新旧混用。
3. [SubsamplingScaleImageView.loadTile] 解码采样率读实时 downSampling，且无 generation token：
   - 同屏瓦片可能用不同采样率解码；
   - 在途旧解码完成后无条件覆盖新状态。
4. [SubsamplingScaleImageView.invalidateTiles] 切换 downSampling 不取消在途解码协程。
   触发源：BasePageHolder.onResume/onPause 随 holder 滑入滑出反复把 downSampling 在 1↔4/8/32 间切换，
   每次 invalidateTiles → 在途任务与新一轮竞争 → 卡顿、内存抖动。
5. [SubsamplingScaleImageView.onImageLoaded/onDraw] sWidth 语义不一致：
   - 单图(ImageSource.Bitmap)路径 sWidth=bitmap.width*downSampling（虚增）；
   - onDraw 单图分支硬编码 xScale*=_downSampling；
   - downSampling 改变时 Bitmap 路径不重新 decode 却用新系数绘制。
   → 单图超大/超小、比例错误。
6. [calculateInSampleSize] reqWidth/Height==0 返回哨兵 32，中间态生成海量瓦片。

### B. 条漫视图层（app/.../reader/ui/pager/webtoon/）
7. [WebtoonImageView] onDownSamplingChanged→adjustScale→requestLayout，
   且 minimumScaleType 无条件赋值触发 fitToBounds(true)：
   绘制回调里 requestLayout 与 RV 布局竞争（卡顿），fitToBounds 把用户滚动位置重置（跳回页首）。
8. [WebtoonImageView] onMeasure 用 sWidth/sHeight（原始）而非旋转后尺寸，且 coerceAtMost 读
   RecyclerView 已布局高度（measure 阶段读 View.height 竞态）→ 缩放前后尺寸跳变、超大/超小。
9. [WebtoonRecyclerView.consumeVerticalScroll] 把 nextChild.top（页间布局位移）混进页内滚动量，
   二次分配导致消费量与手指位移不成比例 → 滑动混乱/卡顿。
10. [WebtoonHolder] 用布尔 initialScrollApplied 判断初始滚动，holder 复用后同一页 setImage
    （重试/配置变化）会重新 onReady 但布尔不重置 → 滚动位置跳变。

## 修复内容
- ssiv/.../internal/Tile.kt：bitmap setter 仅在有新像素时 isValid=true；recycle() 显式清空状态。
- ssiv/.../SubsamplingScaleImageView.kt：
  * 新增 tileGeneration：invalidateTiles 递增并取消在途子协程；loadTile 捕获 generation 与采样率快照，
    过期结果丢弃；base layer 失效时重新 loadTile。
  * onImageLoaded 增加 bitmapIsDownsampled 参数，统一 sWidth/sHeight 为逻辑全尺寸；
    URI 解码传 true，ImageSource.Bitmap 传 false。
  * onDraw 单图分支改为按 sWidth/bitmap.width 换算缩放，删除硬编码 _downSampling。
  * calculateInSampleSize 边界返回 1 并 coerceAtLeast(1)。
  * setImage 改为 open；新增 public getSourceWidth()/getSourceHeight() 供 app 层取旋转后尺寸。
- app/.../webtoon/WebtoonImageView.kt：
  * 新增 srcW/srcH（旋转后尺寸），getScrollRange/onMeasure/scrollToInternal 全部改用。
  * onDownSamplingChanged 不再碰几何；onReady 用 guard 的 alignFitWidthScale（minimumScaleType
    仅在变化时赋值，去掉 requestLayout）。
  * 新增 imageGeneration，override setImage 时递增。
  * onMeasure 用 heightMeasureSpec 可用高度做上限，避免读 RV 已布局高度。
- app/.../webtoon/WebtoonRecyclerView.kt：consumeVerticalScroll 只消费边界 child 的真实页内滚动，
  剩余 dy 交还 RV；dispatchNestedPreScroll 仅在实际消费时返回 true。
- app/.../webtoon/WebtoonHolder.kt：用 imageGeneration 替代布尔签收，每次 setImage 精确对齐一次滚动；
  computeInitialScroll 在 itemView 未布局时回退当前 scroll，避免读取复用前的旧 top/bottom。

## 验证
- tools/check_source.py 35 项结构检查全部通过（UTF-8 模式）。
- 所有改动 .kt 文件括号/圆括号平衡。
- 未编译 APK、未设备实测（按要求）。

## 建议回归场景
(a) 长条漫页内滚到底后继续上滑翻页；(b) 前后台切换/滑出滑入触发 downSampling 变化后页内位置保持；
(c) 单图模式各 zoom 模式比例正确；(d) 缩放 0.5×/1× 切换与 holder 复用后位置恢复；
(e) 带 EXIF 旋转的图片条漫与单图尺寸正确。