**简体中文** | [English](GUIDE.en.md)

# 繁简旁注

手机拍照或导入后，应用在本地识别繁体，在照片相应位置显示简体。照片与简体层共享原图像素坐标和缩放、平移变换。

## 启动

需要 Node.js 22.12+。首次准备依赖及模型需要联网；应用运行时不需要账号、API Key 或任何云端 OCR 服务。

```powershell
npm install
npm run dev
```

打开终端显示的 `http://localhost:5173`。`predev` 会自动准备官方模型、Worker 与配套 WASM。也可单独执行 `npm run assets:ocr`。已准备资源会复用并核对固定 SHA-256；下载优先使用 Paddle 官方地址，连接失败时从本站已发布版本取回校验值完全一致的模型。用户照片与文本从不参与这些下载。字体和图标作为静态资产随源码提供。

如果使用 pnpm：`pnpm install`、`pnpm run assets:ocr`、`pnpm dev`。项目同时在 package.json 的 overrides 和 pnpm-workspace.yaml 中固定 ORT 版本，避免 SDK 内置 Worker 和 WASM 不一致。包含 pnpm 锁文件。

## 手机阅读

1. 首次使用时轻点「立即安装离线模型」。可以选「稍后再说」，之后从首页「准备离线模型」继续。文字识别和展平模型合计约 97 MiB。下载过程中可取消，已缓存的完整资源会保留。遇到问题可展开「下载线路与网络诊断」。
2. 选择「拍照识别」或「从相册导入」。手机优先使用系统相机，权限不可用时可改用相册。导入后自动转正、展平、增强并识别。处理页显示照片缩略图和当前步骤，可以中途取消。
3. 阅读时轻点「看原文」隐藏简体，轻点「看简体」恢复。这里的原文是处理后照片中的繁体。轻点书页收起或显示工具栏，双击放大或复位，双指缩放，单指拖动。右上角的取景框按钮可让整页适合屏幕。
4. 展平或增强效果不理想时，打开底部「调整」，更改「自动矫正」或「图片增强」后轻点「重新识别」。取消可回到之前的阅读画面。重新识别从导入照片开始，结果需要另行保存。
5. 轻点「保存」才会把新书页、识别结果和当前视图写入本机 IndexedDB。返回不会自动保存更改。打开旧记录时可能自动升级定位数据。首页列出最近保存的四页，「查看全部」可打开完整列表并确认删除。删除本地记录不影响相册。
6. 「导出」会说明是否包含简体，按处理后的整页尺寸生成 PNG 或 JPEG。放大、平移或收起工具栏不改变导出范围。

导入上限为 30 MB，工作图最长边 2600 像素、最多 600 万像素。UVDoc 输入上限为 1800 像素、240 万像素，OCR 输入上限为 2000 像素、320 万像素。照片会缩小和重新编码。PaddleOCR.js 在本地 Worker 中按行识别，OpenCC 按整行转换，定位模块结合识别时序和字间像素细化位置。应用分阶段释放推理 Worker 以限制内存使用。缺少后台画布支持时，识别会改在本机主线程运行，可能短暂影响界面响应。若浏览器拒绝直接保存 Blob，应用会在同一数据库中保存图片字节，已有书页仍可读取。

- 界面与 SVG / Canvas 简体旁注统一使用 Adobe 思源宋体官方中文区域可变字体，未修改字体文件；字体约 9.9 MiB，由本站托管并纳入应用预缓存。字体版权与 SIL OFL 1.1 许可见 `public/fonts/OFL.txt`。
- 通过 `prefers-color-scheme` 实时跟随系统深浅色，浏览器顶栏颜色一并适配；主题只影响界面，不反色照片或改动已选择的旁注颜色。
- iOS 主屏幕图标使用青绿色书页和思源宋体「書 / 书」旁注，已提供 180、167、152 像素的不透明 PNG；另有 PWA 192 / 512 像素版、1024 像素母版和字形转为轮廓的 SVG。系统负责裁切外圆角，原始文件不预裁圆角。
- 可安装 PWA、离线资源下载与 SHA-256 校验、缓存状态与持久存储申请。无分析 SDK、无照片上传、无登录。

## 手机 HTTPS 与离线测试

### 正式构建

```powershell
npm run build
npm run preview
```

预览地址 `http://localhost:4173`。开发模式不启用 Service Worker，必须使用正式构建验证完整离线功能。可将 `dist/` 原样部署到可信 HTTPS 静态服务器，无需后端，必须连同 `dist/ocr/` 一起部署。

服务器需要正确提供 `.mjs` 为 JavaScript、`.wasm` 为 `application/wasm`；不要把不存在的模型 URL 重写为首页。建议 HTTPS 响应添加 `Content-Security-Policy: connect-src 'self' blob:; worker-src 'self' blob:`，进一步限制网络访问。WASM 使用单线程，不要求 COOP / COEP。

### 同一 Wi-Fi 下的本地可信 HTTPS

可用 `mkcert` 创建包含电脑局域网 IP 的开发证书。先按 [mkcert 官方说明](https://github.com/FiloSottile/mkcert)安装；以下 IP 必须替换为电脑当前 Wi-Fi 地址：

```powershell
mkcert -install
New-Item -ItemType Directory -Force .cert
mkcert -key-file .cert/dev-key.pem -cert-file .cert/dev.pem localhost 127.0.0.1 192.168.1.100
npm run dev:https
```

手机打开 `https://电脑IP:5173`。将 `mkcert -CAROOT` 目录下的 **rootCA.pem 公共证书** 安装到自己的测试手机并设为信任。不要传输 rootCA-key.pem 或 dev-key.pem。iOS 还需在“设置 → 通用 → 关于本机 → 证书信任设置”启用该开发根证书；Android 的证书安装入口因厂商而异。电脑防火墙需允许本地网络访问端口。

没有 `.cert/dev.pem` 与 `.cert/dev-key.pem` 时，`dev:https` 会生成临时自签证书；它只用于快速桌面检查，不保证手机相机 / Service Worker 可用。手机应使用已受信任证书或部署后的可信 HTTPS。

验证离线与安装使用生产预览，而不是开发服务器：

```powershell
npm run build
npm run preview:https
```

对应手机地址为 `https://电脑IP:4173`，同样需要证书包含这个 IP 并受信任。

1. 联网打开生产站点，在「离线模型」确认模型及「应用离线文件」均已就绪。升级后可轻点「检查并补全缓存」。
2. 先完成一次真实照片识别；再关闭页面、断网、重新打开同一地址，并导入另一张照片识别。
3. 检查原文对照、重新识别、保存和导出。浏览器的同一“协议 + 主机 + 端口”才共享同一个缓存与记录。
4. iPhone Safari：分享菜单 → 添加到主屏幕；Android 支持的浏览器：菜单 → 安装应用 / 添加到主屏幕。

浏览器可能在存储压力下清理缓存。持久存储申请可能被拒绝；请在出行前检查资源是否齐全，不保证永久离线保存。

## 目录

```text
src/
  camera/             相机与权限失败后备入口
  image-processing/   解码、限尺寸、旋转裁剪、自动拉直与分析 Worker
  ocr/                官方 SDK 适配、结果规范化、资源缓存
  text-conversion/    整行 OpenCC 转换、序列对齐、短语降级
  alignment/          CharacterAlignmentEngine、整行像素切分、四边形与视图坐标
  annotation/         原位替换布局与 SVG 图层
  export/             Canvas 图片合成
  storage/            IndexedDB 阅读记录
  ui/                 处理状态、阅读、书架、模型管理和底部面板
  sw.ts               应用预缓存与 OCR 资源路由
tests/unit/           转换、字符对齐、定位、布局与坐标变换
tests/e2e/            关键交互及真实 OCR / 离线冷启动测试
scripts/prepare-ocr.mjs 官方资源准备、版本校验与摘要清单
public/ocr/           自动生成的本地资源（不提交版本库）
dist/                 可直接部署的正式构建
```

## SDK 核实依据

已阅读安装包的 README、`dist/index.d.ts`、`pipelines/ocr/index.d.ts`、`core.d.ts`、`worker-backed.d.ts`、`runtime/ort.d.ts`、`model-asset.d.ts` 与实际实现，以及 opencc-js 的 README 和类型。没有使用假定存在的字符级检测接口。

- [PaddleOCR 官方浏览器 SDK 文档](https://github.com/PaddlePaddle/PaddleOCR/tree/main/paddleocr-js/packages/core)
- SDK 0.4.2 的 `SUPPORTED_LANG_VERSION_MODELS` 明确支持 `chinese_cht::PP-OCRv5`；与 `ch` 映射到同一官方移动端检测 / 识别模型，**不是单独的繁体专用模型**。
- SDK 的实际接口：`PaddleOCR.create({ worker: { createWorker }, initialize: false, ... })`，随后 `initialize()`、`predict(canvas, params)`；`predict` 返回结果数组，行数据为 `{ text, poly, score }`。
- 自定义本地模型地址必须同时提供模型名称；配置中的 `model_name` 必须匹配 tar 内的 `inference.yml`。
- SDK 发布的官方 Worker 内置 ONNX Runtime 1.24.3，因此配套 `.mjs` 与 `.wasm` 固定相同版本。官方 Worker 原样复制、未修改协议或内部实现。
- [opencc-js 官方文档](https://github.com/nk2028/opencc-js)，采用其已有类型支持的 `Converter({ from: 'twp', to: 'cn' })`。

## 验证命令与限制

验证历史见 [测试记录](../TESTING.md)，上线配置见 [GitHub Pages 部署](DEPLOYMENT.md)。

```powershell
npm run typecheck
npm test
npx playwright install chromium
npm run build
npm run test:e2e
```

可用 `PLAYWRIGHT_CHROMIUM_EXECUTABLE` 指定已有 Chromium 或 Edge，并用 `PLAYWRIGHT_PORT` 选择本地测试端口。测试使用生成图片执行真实 OCR，触控专项也使用预置的本地记录。

已知限制：

- 字符位置由识别时序、像素切分和源字序列核对估算，仍非真实字符级检测；定位分数不是统计校准概率。英文、数字、空格、标点、不规则字体和 OCR 漏字会降低定位可信度；不可靠位置默认不绘制。
- 反光、遮挡、双页和复杂背景可能导致展平变形。竖排文字仍可能分列或识别错误。请对照原文，必要时从「调整」中关闭矫正或增强后重试。当前界面不提供逐字编辑。
- 已有自动神经展平，尚未开放手动四角拖拽；没有实时视频 OCR。来源、接口和精度边界见[矫正与定位说明](RECTIFICATION.md)。
- 默认稳定的单线程 WASM，未启用 WebGPU。SDK 初次加载 / 初始化仍较重，手机性能和 iOS 内存占用需要真机测试。
- 读取超大压缩图片时，浏览器可能先解码全图再缩小；30 MB 文件限制不能完全避免极端图像的解码峰值。
- iPhone / Android 真机拍摄、Safari 浏览器内存上限、系统安装与系统实际断网尚需真机验证，桌面手机尺寸模拟不能替代这些检查。

下一步优先：用原始书页照片和真实 iOS / Android 检查精度及内存、字符级检测模型、竖排列合并和阅读顺序、手动四角校正。
