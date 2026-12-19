平安街区   |   v4.0 本机图像模型

YOLOX-S    物体与人体检测    Apache-2.0
https://github.com/Megvii-BaseDetection/YOLOX/releases/download/0.1.1rc0/yolox_s.onnx
SHA-256  c5c2d13e59ae883e6af3b45daea64af4833a4951c92d116ec270d9ddbe998063
许可见 license-yolox.txt。

tinylens/head-detector-small    D-FINE 头部定位    仓库标记 Apache-2.0
https://huggingface.co/tinylens/head-detector-small/blob/c9ec90d7414daf7e2453577437ccd18dd392ae4d/onnx/model.onnx
SHA-256  8dffb3ac35dbad63bb6eabb574baab29b46ab2af7c526d4583d15975fe39cee7
适用于计数，不能辨认人员身份。许可正文见 license-crowd.txt。

CLIP ViT-B/32 量化版    场景语义与图像相似度    来源和用法见 CLIP-info.txt，许可见 CLIP-license.txt。
MoveNet SinglePose Lightning    姿态关键点    见 POSE-license.txt。
模型以 Base64 封装，字节摘要由 native/engine.py 读取校验，使用本地文件，不需要实时下载。
ONNX Runtime Web 1.22.0    Microsoft    MIT    见 license-ort.txt
https://registry.npmjs.org/onnxruntime-web/-/onnxruntime-web-1.22.0.tgz
浏览器运行文件整合 WebAssembly 加载代码以支持离线浏览器。Windows 本机运行环境及第三方组件见 ../native/README.txt。
模型许可证与演示图像授权分列。实际部署前需按目标环境核对使用范围、模型训练数据适用性与维护周期。

本机复测 18 增补
DM-Count    全图与局部密度估计    见 DENSITY-NOTICE.txt。
PET    密集区域头部候选点，非人脸识别    见 PET-NOTICE.txt。
PET 的中心点由模型返回，去重使用的宽高仅是邻域大小，不能用作人体尺寸。两个明暗输入分开推断，只保留一个分支并在全图坐标上去重。模型不产生人员身份或轨迹。
