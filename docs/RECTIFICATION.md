# 书页展平与逐字定位

倾角校正、透视 / 弯曲展平、逐字定位是三个不同步骤。旋转一张照片不能展开弯曲纸张，展平照片也不等于每个字已准确定位。

## 使用

导入照片后自动检测方向，使用本地 UVDoc 模型展平书页，再增强图片和识别文字。展平失败时会尝试基础透视和倾角校正。

在阅读页轻点「看原文」可对照处理后的照片。遇到变形或底色不自然时，在「调整」里关闭「自动矫正」或「图片增强」，然后轻点「重新识别」。取消可回到上一次阅读画面。

首次需要缓存 OCR 运行资源和约 30.2 MiB 的 UVDoc 模型。应用和模型文件准备好后可断网识别。浏览器可能清理缓存。

## 查阅的开源方案

| 项目 | 功能与采用情况 |
| --- | --- |
| [jscanify](https://github.com/puffinsoft/jscanify) · MIT | 浏览器 OpenCV 的页面边缘及四角透视变换，适合平面纸张；不能仅靠四角处理纸张内部弯曲。本次未引入。 |
| [page_dewarp](https://github.com/mzucker/page_dewarp) · MIT | 根据文字行拟合三次纸张模型，依赖 Python / SciPy / OpenCV；不是可直接调用的浏览器组件。本次未移植。 |
| [UVDoc](https://github.com/tanguymagne/UVDoc) · MIT | 神经网格书页展平。本次采用 Paddle 提供的该模型 ONNX 版本，在已有 ONNX Runtime Web 1.24.3 WASM Worker 内运行。 |
| [Paddle 官方图像矫正文档](https://github.com/PaddlePaddle/PaddleOCR/blob/main/docs/version3.x/module_usage/text_image_unwarping.en.md) | 已核对实际 PaddleX 预处理 / 后处理与模型归档。模型来自官方静态下载地址，固定 SHA-256 校验；未假定浏览器 PaddleOCR.js 包暴露此 API。 |

UVDoc 许可保存在 [UVDoc-MIT.txt](../public/licenses/UVDoc-MIT.txt)。构建脚本准备归档与 ONNX 文件，不把模型大文件提交到 Git；展平模型从本站加载，部分识别资源可从备用镜像下载。展平与识别分阶段释放 Worker，限制同时驻留的模型内存。

## 逐字定位如何变化

官方 PaddleOCR.js 0.4.2 的行结果只有 `text / poly / score`，不能拿字符数量平均切分后声称得到真实字框。当前独立定位模块按官方输入规范重新读取同一识别模型，保留 CTC 时序信息，以字间像素留白细化边界，再与整行原文做序列核对。

重复字对应有歧义、漏字或字形不匹配时，不强行把后面的字挪到前一个位置。只有用户明确改过本行文字时，才允许唯一的替换关系；单独更改方向不表示用户确认了原文。框与分数仍是估算，CTC 时间点并非字符检测框，分数也不是统计校准概率。

生成样本的实测误差、离线推理和交互检查见 [测试报告](../TESTING.md)。真实 iPhone / Android、密集排版、反光、严重曲面、遮挡及整页精度仍需原始照片验证；自动展平可能产生不理想的重采样或裁切，请对照原图检查结果。手动四角校正和字符级检测模型尚未实现。
