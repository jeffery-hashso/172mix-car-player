# 172Mix 车机音乐台 v2.1 · 实车反馈全面重构版（Web + 独立安卓 APK）

专为 **宏普达（HOPOD）10 代雅阁 1920×720 车机** 与 **2400×1080 手机** 打造的 172Mix DJ 舞曲播放器：Web 端零依赖 Node.js 开箱即用，Android 端提供**纯 SDK 原生后台播放 APK**（内嵌 HTTP 服务 + 离线缓存 + 原生壁纸落盘 + 硬件音效）。

![1920x720 独立播放页](docs/screenshots/v2-1920x720-player.png)

| 1920×720 曲库页（2 列） | 1280×480（1.5x 车机真实 DPI）播放页 |
|---|---|
| ![lib 1920x720](docs/screenshots/v2-1920x720-library.png) | ![player 1280x480](docs/screenshots/v2-1280x480-player.png) |
| **960×360（2.0x 极端紧凑）播放页** | **1280×480 主题与背景弹窗（双栏）** |
| ![player 960x360](docs/screenshots/v2-960x360-player.png) | ![theme 1280x480](docs/screenshots/v2-1280x480-theme-modal.png) |
| **1280×480 音效 EQ 弹窗（10 套预设 + 硬件增强）** | **搓盘调进度浮层（`⏩ +00:15` 目标时间）** |
| ![eq 1280x480](docs/screenshots/v2-1280x480-eq-modal.png) | ![scrub](docs/screenshots/v2-1920x720-player-scrub-overlay.png) |
| **360×800 手机竖屏 · 曲库页 + 迷你播放条** | **360×800 手机竖屏 · 独立播放页** |
| ![lib 360x800](docs/screenshots/v2-360x800-library.png) | ![player 360x800](docs/screenshots/v2-360x800-player.png) |
| **800×360 手机横屏 · 独立播放页** | **我的收藏 · 离线缓存统计** |
| ![player 800x360](docs/screenshots/v2-800x360-player.png) | ![fav offline](docs/screenshots/v2-favorites-offline-1920x720.png) |

---

## 一、v2.1 实车反馈修复点（对应 8 项任务）

1. **多分辨率 / DPI 精准适配**：`MainActivity` 改为 `setUseWideViewPort(true)` + `setLoadWithOverviewMode(true)`；`screenOrientation="unspecified"` + 启动时智能判断（`smallestScreenWidthDp < 500 && 宽高比 ≤ 2.4` 判定为手机 → 竖/横屏自由旋转；车机/平板 → 锁定横屏）。CSS 全流体 `clamp()` + 视口高度单位：
   - 超宽车机（`1920×720`@1.0x / `1280×480`@1.5x / `960×360`@2.0x，特征 `min-aspect-ratio: 19/10`）：顶栏 `clamp(42px, 8.4dvh, 58px)`，宽度 `≥ 880px` 且超宽比即启用曲目 **2 列网格**、专辑 3 列；480px / 360px 高度零裁切。
   - 手机竖屏（`360×800` / `412×915`）：顶栏（品牌 + 独立「★ 收藏」+ 搜索/音效/主题）→ 频道条 → 大列表 → 底部悬浮迷你播放条。
   - 手机横屏（`800×360`）：紧凑横屏，零裁切。
2. **独立全屏播放页（Player Stage View）**：主界面拆为「曲库页」与「独立播放页」两视图。播放页默认 **0px 模糊**、仅轻量边缘/底部渐变压暗，高清壁纸锐利呈现；左上 `← 返回曲库`，右上 `收藏 / 离线状态 / 音效 EQ / 主题壁纸 / 队列`；横屏左大号可搓动唱盘 + 右歌名/频谱条/DJ 工具/进度/主控/音量；竖屏上方壁纸 + 居中唱盘 + 下方悬浮控制卡片。
3. **自定义背景图原生落盘（根治加载失败）**：
   - APK：`AndroidCar.pickWallpaper()` 原生调起图库（`ACTION_OPEN_DOCUMENT → GET_CONTENT → PICK`）→ 后台线程 `ContentResolver.openInputStream` + `BitmapFactory`（`inSampleSize` 解码 + EXIF 旋转校正 + 缩放最长边 1920 + JPEG 88）→ 原子写入 `172mix_cache/custom_bg.jpg` → 回调 `window.onAndroidWallpaperSaved('/api/wallpaper/custom?t=...')`。`onShowFileChooser` 保留为兜底。
   - `Local172MixServer` 与 `server.mjs` 双端提供 `GET / POST / DELETE /api/wallpaper/custom`（GET 返回 JPEG `no-cache`；POST 接收图片字节落盘；DELETE 清除）。
   - 前端背景改用原生 `<img id="bgWallpaperImg" class="bg-wallpaper-img" />`（GPU 纹理、`object-fit: cover`、`onerror` 自动回退 + toast）；`localStorage` 仅存轻量 URL 元数据（< 300 字符），不再写入 Base64。
4. **60fps 流畅度重构**：全站 **0 个 `backdrop-filter`**；列表行/专辑卡改为实体半透明底 `rgba(10,15,28,0.80)` + 霓虹描边 + `contain: layout style paint`；背景默认 `blur: 0px`；频谱 Canvas 渐变对象在切主题时预缓存一次（帧内 **0 次 `createLinearGradient`**），仅在独立播放页且播放中才以 30fps 重绘，离开/暂停立即停循环；Android `MusicPlaybackService` 进度广播节流至 500ms，`MainActivity` 仅在 `onResume~onPause` 可见期间执行 `evaluateJavascript`；唱盘旋转为纯 GPU `transform: rotate(...)`。
5. **「★ 我的收藏 (N)」独立顶部按钮**：与频道滚动条分离、常驻顶栏（渐变胶囊 + 实时计数），一键直达收藏列表，保留自动离线缓存/进度徽章/全部缓存/清理缓存/离线秒播。
6. **弹窗全面清晰化**：主题与背景、音效 EQ 与设置、搜索、队列四个弹窗改为高对比**实体底板**（深色主题 `#0C1426` 等，日间纯白，无发灰透底）；矮横屏（≤560px 高）主题与 EQ 弹窗自动双栏，手机竖屏单栏滚动；大号 `✕` 关闭按钮始终在视口内。
7. **搓盘调进度（DJ Turntable Scrubbing）**：在播放页唱盘按住画圈（Pointer Events + `touch-action: none`），`Math.atan2` 连续角度差并处理 ±π 跨越；顺时针快进/逆时针快退，常规曲每圈 ±30 秒、>20 分钟大串烧每圈 ±90 秒；唱盘实时跟手旋转并弹出 `⏩ +01:15 / 14:32 / 58:10` 浮层，松手平滑跳转。
8. **DJ 功能 + 10 套专业音效**：DJ 变速 0.85x–1.15x（Web `playbackRate` + 原生 `PlaybackParams` 保持原音高）；高潮直达（跳至 25%）；Cue A/B 打点（localStorage `172mix_car_cues_v1`，点击跳转 / 长按 650ms 重新打点）；BassBoost 0–100% + 3D Virtualizer 0–100%（原生 `BassBoost` / `Virtualizer` 绑定 `audioSessionId`，Web 用 85Hz low-shelf + 中频凹陷/高频增强 + 自动声像摆动 LFO 模拟）；10 套预设见下表。

### 10 套专业车载 / DJ 音效预设

| key | 名称 | 5 段增益 (60/230/910/3.6k/14k Hz) | BassBoost | Virtualizer |
|---|---|---|---|---|
| `flat` | 原声直出 | `[0, 0, 0, 0, 0]` | 0 | 0 |
| `sub-bass` | 车载重低音（默认） | `[8, 5, -1, 1, 3]` | 65 | 25 |
| `super-bass` | 超重咚鼓/越鼓 | `[11, 7, -2, 2, 4]` | 95 | 35 |
| `club-dj` | 夜店炸街 | `[8, 5, -2, 4, 7]` | 75 | 65 |
| `car-3d` | 全景3D环绕 | `[5, 2, 1, 3, 5]` | 45 | 95 |
| `vocal-hi` | 粤语/国语清透 | `[-1, 1, 4, 6, 3]` | 15 | 20 |
| `electro` | 电音脉冲 EDM | `[7, 4, -1, 3, 8]` | 60 | 55 |
| `classic-cd` | 车载发烧 CD | `[3, 2, 1, 2, 3]` | 30 | 30 |
| `highway` | 高速抗噪舒适 | `[5, -2, 3, 4, 2]` | 40 | 20 |
| `late-night` | 深夜护耳轻柔 | `[3, 2, 0, -2, -3]` | 20 | 15 |

> 手动拖动 5 段滑块或 BassBoost / Virtualizer 即切换为「自定义 EQ」；预设以 `{gains, bass, virt}` 同步至 Android 硬件效果器。

---

## 二、主题与背景系统（延续 v2.0 并优化）

- 6 套主题：`neon-rain` 雨夜霓虹（默认）、`honda-red` 本田红线、`sapphire` 深海氛围、`champagne` 黑金奢享、`night` 经典琥珀、`day` 日间高对比；频谱与唱盘进度环配色随主题实时重建。
- 内置背景：雨夜车窗（`/wallpapers/rainy-night-drive.jpg`）、雅阁红线夜行 / 极光深海夜路（内联 SVG 矢量渐变，走同一 `<img>` 图层）、纯色仪表（关闭背景图）、自定义背景（本地相册 / 图片 URL / 一键移除）。
- 模糊度 `0–20px`（默认 `0px`）与暗化 `20%–88%` 滑块实时生效；独立播放页的暗化权重仅 16%，最大化保留壁纸清晰度。
- 主题/背景设置保存在 `172mix_car_prefs_v1`、`172mix_car_bg_v1`（仅元数据）。

---

## 三、我的收藏 + 自动离线缓存（双端一致）

- 点击任意曲目爱心 → 立即收藏并**自动后台离线下载**：`↓ 缓存中 45%` → `✓ 已离线`（失败 `↻ 重试缓存`），最多 2 路并发排队、去重、`.tmp` 原子落盘。
- 收藏列表顶部工具条：`已离线 N 首 · XX MB`、「全部缓存」、「清理缓存」。
- 离线优先播放：本地命中直接 206 Range 返回（`X-Cache: HIT`），跳过 `/api/track`；取消收藏自动删除缓存。
- Web 端缓存：`cache/audio/{id}.m4a` + `cache/index.json` + `cache/favorites.json`；Android 端：`getExternalFilesDir(DIRECTORY_MUSIC)/172mix_cache/`（含 `favorites.json`、`custom_bg.jpg`），卸载即清理、无需存储权限。

### Web 后端接口一览（`server.mjs`）

| 方法与路径 | 说明 |
|---|---|
| `GET /api/cache/status` | `{ cached, downloading, failed, totalBytes, active, queued }` |
| `POST /api/cache/download` | `{ id, name, category, cover }` 后台下载并原子落盘 |
| `POST /api/cache/remove` | `{ id }` 或 `{ all: true }` |
| `GET /api/audio?id=...`（或 `?url=`） | 本地缓存 206 Range（`X-Cache: HIT`），否则代理远程（`MISS`） |
| `GET / POST / DELETE /api/wallpaper/custom` | 自定义背景图（`cache/custom_bg.jpg`；POST 接收图片字节，上限 12MB；GET 返回图片 `no-cache`） |
| `GET / POST /api/favorites` | 收藏元数据（`cache/favorites.json`） |

---

## 四、真实视口对照

| 设备 / 模式 | 物理分辨率 | 真实 CSS 视口 | 布局表现 |
|---|---|---|---|
| 宏普达 12.3″ 1.0x | 1920×720 | `1920×720` | 曲库 2 列；播放页左唱盘 380px + 右控制区；弹窗双栏 |
| 宏普达 12.3″ 1.5x | 1920×720 | `1280×480` | 曲库 2 列；播放页零裁切；主题/EQ 弹窗双栏一屏显示 |
| 宏普达 12.3″ 2.0x | 1920×720 | `960×360` | 曲库 2 列、行高紧凑；播放页全部控件可点击、无溢出 |
| 2400×1080 手机 3.0x 竖屏 | 2400×1080 | `360×800` | 移动 DJ 布局：顶栏 + 频道 + 大列表 + 迷你播放条；播放页壁纸+唱盘+底部卡片 |
| 2400×1080 手机 3.0x 横屏 | 2400×1080 | `800×360` | 单列曲库 + 横屏播放页，零裁切 |
| 常见车机 1200×800 / 1280×720 | — | 同物理 | 默认流体布局同样适用 |

---

## 五、Web 端使用

```bash
cd 172mix-car-player
node server.mjs            # 默认 0.0.0.0:3172；可用 PORT=xxxx 覆盖
```

Windows 可双击 `start.bat`。本机 `http://localhost:3172`，车机/手机访问 `http://<电脑IP>:3172`。保留全部原有能力：热播榜/串烧/独家/越鼓/中文/专辑/搜索与一键热搜、队列与历史、定时关闭、屏幕常亮、全屏、断点续播、MediaSession。

---

## 六、安卓 APK 与原生模块（v2.1.0）

- 产物：`dist/172Mix-CarPlayer-debug.apk`（**1,371,099 字节 ≈ 1.31 MB**，`com.mix172.carplayer`，`versionCode 3 / versionName 2.1.0`，minSdk 23 / targetSdk 34，debug 签名 `apksigner verify` 通过）。
- 安装：`adb install -r dist/172Mix-CarPlayer-debug.apk`，或拷贝到 U 盘在车机文件管理器点击安装。

| 文件 | v2.1 关键能力 |
|---|---|
| `MainActivity.java` | `setUseWideViewPort(true)` / `setLoadWithOverviewMode(true)`；智能横竖屏；`pickWallpaper()` + EXIF 旋转 + 1920 缩放 + JPEG 88 → `172mix_cache/custom_bg.jpg` → `onAndroidWallpaperSaved(url)`；`onShowFileChooser` 兜底；仅 `onResume~onPause` 可见期间 `evaluateJavascript`；`AndroidCar` 桥新增 `pickWallpaper / setSpeed`，`setEqPreset` 传 `{gains,bass,virt}` |
| `Local172MixServer.java` | 127.0.0.1:17280；`assets/www` 静态资源（Gradle `preBuild → syncWebAssets` 同步并校验壁纸）+ 172mix API 代理 + 缓存 API + `/api/audio` 206 Range + 新增 `GET/POST/DELETE /api/wallpaper/custom`（POST 上限 12MB） |
| `OfflineCacheManager.java` | 2 路并发下载器；离线音频、`favorites.json`、`index.json`；新增 `saveCustomWallpaper(byte[])` / `deleteCustomWallpaper()` / `getCustomWallpaperFile()` |
| `MusicPlaybackService.java` | 离线优先播放、队列连播、MediaSession + MediaStyle 通知、方向盘媒体键、导航 25% 混音闪避、来电暂停/恢复、becoming-noisy 暂停；**新增 `PlaybackParams` DJ 变速（0.85x–1.15x 保持音高）、`BassBoost`、`Virtualizer` 硬件效果器、500ms 进度广播节流**；`Equalizer` 5 段同步 10 套预设；WakeLock + WifiLock |
| `MediaButtonReceiver.java` / `UpstreamClient.java` | 硬件媒体键广播转发；172mix 解析（与 `server.mjs` 同逻辑） |

---

## 七、Android Studio 二次开发

1. Android Studio → Open → `android-app/`（已带 Gradle Wrapper，AGP `8.7.3` + Gradle `8.10`，JDK 17/21，SDK 34，Build-Tools 36.1.0）。
2. Web 资源：`app/build.gradle` 的 `syncWebAssets` 在每次 `preBuild` 自动同步 `../public → assets/www` 并校验 `wallpapers/rainy-night-drive.jpg`——改完前端直接重新 Run 即可。
3. 命令行构建（本机实测 0 错误，自动复制 APK 到 `dist/`）：

   ```bat
   scripts\build_android.bat
   :: 或
   cd android-app && gradlew.bat assembleDebug
   ```

4. 常改位置：接口解析 `UpstreamClient.java` + `Local172MixServer.route()`；缓存/壁纸文件 `OfflineCacheManager.java`；播放/焦点/音效/变速 `MusicPlaybackService.java`；图库选图 `MainActivity.openWallpaperPicker / processWallpaperUri`；JS↔原生桥 `AndroidCarBridge`（前端 `bridge('方法名', ...)`）。
5. 发布正式版：配置 `signingConfigs` + `buildTypes.release` 后 `gradlew.bat assembleRelease`（默认未开启混淆；若开启请保留 `@JavascriptInterface` 方法）。

---

## 八、目录结构

```
172mix-car-player/
├─ server.mjs                 # Node 后端：172mix 代理 + 离线缓存 + 自定义壁纸落盘 + Range 206
├─ public/                    # 前端（Web 与 APK 共用）
│  ├─ index.html              # 曲库页(迷你播放条) + 独立播放页 + 4 个清晰化弹窗
│  ├─ styles.css              # 流体响应式 + 6 主题 + 零 backdrop-filter + 5 视口适配
│  ├─ app.js                  # 双视图 / 原生<img>背景 / 搓盘 / DJ 工具 / 10 音效 / 离线缓存 / Android 桥
│  ├─ sw.js / manifest.json / icon.svg
│  └─ wallpapers/rainy-night-drive.jpg
├─ cache/                     # Web 运行时缓存：audio/、index.json、favorites.json、custom_bg.jpg
├─ android-app/               # 安卓工程（纯 SDK Java，零 AndroidX）
├─ dist/172Mix-CarPlayer-debug.apk   # v2.1.0（1,371,099 字节）
├─ docs/screenshots/v2-*.png  # 5 视口实拍验收截图
├─ scripts/                   # 自动化测试 / 构建脚本
└─ README.md
```

---

## 九、自动化验证（`scripts/`）

| 脚本 | 覆盖内容 |
|---|---|
| `node --check server.mjs` / `public/app.js` / `public/sw.js` | 语法零错误 |
| `scripts/v2_test.py`（**164 项检查 ALL PASS**） | 5 个真实视口 ×（曲库页 / 独立播放页 / 主题弹窗 / EQ 弹窗 / 搜索 / 队列）：零溢出、控件可点击、唱盘与控制区不重叠、2 列网格（≥880px 超宽）、0 个 backdrop-filter、行实体底 + contain、壁纸 `blur(0px)` 高清加载、矮横屏弹窗双栏；pointer 事件模拟顺时针/逆时针搓盘并精确校验进度（整圈 +30s、半圈 ±15s、±π 跨越、浮层文案）；`/api/wallpaper/custom` 上传/读取/删除/失败回退 + 原生回调；10 套预设逐一校验增益/BassBoost/Virtualizer；DJ 变速 6 档；Cue A/B 打点与跳转持久化；高潮直达 25%；频谱 0 帧内渐变分配、主题切换仅重建 1 次、曲库页循环停止；收藏胶囊/离线缓存回归。截图输出 `docs/screenshots/v2-*.png` |
| `scripts/test-cache.mjs` | 缓存 API 全链路（MISS 代理 → 并发下载进度 → 原子落盘 → 206 HIT Range → 删除） |
| `scripts/run_upstream_test.bat` | 桌面 JVM 实测 APK 同款 `UpstreamClient.java`（榜单/分类/搜索/专辑/曲目与 `server.mjs` 一致） |
| `scripts/build_android.bat` | Gradle 8.10 + JDK 21 + SDK 34 `assembleDebug` 并复制到 `dist/` |
| `scripts/gen_icons.py` / `final_shots.py` | 启动图标生成 / 文档截图辅助 |

> 说明：本机无 Android 模拟器系统镜像，原生端通过编译（0 错误）、签名校验、APK 资产/DEX 特性检查与 `UpstreamClient` JVM 实测验证；装车后建议实测原生 `pickWallpaper` 图库选图与 `BassBoost / Virtualizer / 变速` 的实际听感。
