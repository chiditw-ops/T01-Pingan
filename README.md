# 平安街区 · T01 本机值班工作台

本仓库是 48 号选手的 T01 独立源码。包含十项业务页面、推理接口、本机服务、SQLite 建表逻辑与测试。桌面包另含 Python 环境、模型和核验资料。源码仓不分发原始照片、模型大文件、密钥、账号或业务记录。

## 复测 18 更新

01、05 增加双尺度密度估计与远景头部候选点。热力图中的常规检测和远景点与密度估计不可相加，远景点也不用于跟踪。严重遮挡仍可能漏检。03、04 的连续动作提示需要同机位时序证据。06、07、09 更新了物品候选与检索。原操作录像对应提交 `f5d879d`。

## 运行

推荐 Windows 10/11 x64、8 核 CPU、16 GB 内存、2 GB 程序空间，另留证据与备份空间。使用 Chrome 或 Edge。初次安装准备 Python 3.11 x64 以及 Microsoft Visual C++ 运行库。请确认各上游模型及组件许可适用于所需场景。首次安装依赖和下载模型需要联网，分析无需外接 API 或独立显卡。

在项目根目录的命令提示符中执行以下命令。

    python -m venv .venv
    call .venv\Scripts\activate.bat
    python -m pip install -r requirements.txt
    python prepare_models.py
    run.cmd

已有桌面包时，模型准备步骤可改为 `python prepare_models.py --from-dir "完整安装目录\T01\model"`。脚本核对每个模型的长度和 SHA-256。上游版本变化或下载不完整时会中止。用已激活的环境运行 `run.cmd`。用终端中显示的一次性初始化码在本机建立管理员账号。首次启动请保留控制台，按 Ctrl+C 停止。单机地址为 http://127.0.0.1:8741/ ，不要暴露到公网。执行测试可在 T01 目录运行 `python -B -X utf8 -m unittest discover -s tests`。

安装脚本核对 7 个本地推理文件。首次在线准备时，会将 [PET 原始权重](https://huggingface.co/Awiros/crowd-counting-and-localization/blob/b5e482a0108b1a9a1051078141fedc95446eb96b/PET_Finetuned.safetensors) 转为 ONNX。若下载中断，可使用 `python prepare_models.py --pet-checkpoint "本地路径\PET_Finetuned.safetensors"`。离线复制请使用含 density.js 和 points.js 的复测 18 模型目录。安装时建议预留 3 GB 空间。

可用 Node.js 在仓库根目录执行以下规则测试。

    node T01/tests/density-rules.cjs
    node T01/tests/points-rules.cjs
    node T01/tests/sparse-heads.cjs

## 使用与限制

在智能巡查选择同一天的 1 至 60 张授权测试图，核对时刻和点位后开始分析。可用东门_150005.jpg 的命名格式。不要使用真实监控影像。03、04、05、08 有时序或手动启用要求。所有提示都需复核。外观匹配不能确定身份，候选不能作为自动处置依据。

默认模式下，本机完成图片识别。后端禁止向云端复查接口传送业务照片。管理员可使用内置色块测试云端连通性，可能产生费用。可另接经确认不外传的本机视觉服务。学习中心根据确认反馈校准 01 至 06 的复查顺序，提供独立验证、发布与回退，不重训基础检测模型。正式使用前须在目标场地验证准确度、容量、账号权限和备份恢复。

开发过程中使用 AI 辅助编程和测试，图像推理依赖下列公开组件。应用的第三方模型与运行库适用各自许可。

## 工作流程

从首页点击业务名称，或在顶部搜索点位、业务或记录。页头月亮和太阳按钮切换明暗模式。导入同日、已获使用许可的图片。自动识别时不导入候选 JSON。若需要保留结果，在切换批次或关页前导出记录，或主动将需关注的提示送交复核。

| 编号 | 岗位操作 | 复核要点 |
| --- | --- | --- |
| 01 | 划出统计区，核对人数、热力图和密度 | 先标定面积，相邻时刻才支持变化估计 |
| 02 | 分别设置步行区与禁行区，查看车辆和行人的相对位置 | 画面位移不等同于道路实测车速 |
| 03 | 对照同点位时间序列，检查卧姿候选是否持续 | 不能仅凭一张图判断危急程度 |
| 04 | 比对接触动作前后的画面，排除运动或表演 | 缺少前后各五帧时先补齐证据 |
| 05 | 查看区域人数曲线、持续时长和活动豁免条件 | 密集、低清人群可能漏计 |
| 06 | 放大物品候选，对照局部和长物轮廓 | 结合上下文排查伞具、厨具等日常用品 |
| 07 | 选择参照图片和可见目标框，调整相似度下限 | 只比较外观，不确认人员身份或真实路径 |
| 08 | 核准点位与时段后手动开启分析 | 切换点位会关闭当前识别，持续遮挡须有时序证据 |
| 09 | 用颜色、物品、时间和点位组合查图 | 检查检索条件和原图，空结果不代表物品不存在 |
| 10 | 打开截图，填写复核意见，确认、处置或标记误报，按日导出 | 操作写入账号和时间，支持双人复核 |

## 模型来源、用途与引用

模型权重在本地加载，授权声明与组件说明见 [模型目录](T01/model/README-models.txt)。默认启用本机推理。

| 模型或组件 | 在系统中的用途 | 来源与许可说明 |
| --- | --- | --- |
| DM-Count | 双尺度区域密度估计 | [固定权重](https://huggingface.co/mlboydaisuke/DM-Count-Crowd-OpenVINO/tree/9a1d62c34612539efea53085f65144205908656d) · [声明](T01/model/DENSITY-NOTICE.txt) |
| PET | 远景头部候选点 | [项目](https://github.com/cxliu0/PET) · [权重与许可](T01/model/PET-NOTICE.txt) |
| Megvii YOLOX-S | 人体、车辆和物品候选 | [项目](https://github.com/Megvii-BaseDetection/YOLOX) · [ONNX 权重](https://github.com/Megvii-BaseDetection/YOLOX/releases/download/0.1.1rc0/yolox_s.onnx) · [Apache 2.0](T01/model/license-yolox.txt) |
| tinylens head-detector-small，D-FINE | 密集人群中定位头部，用于计数 | [固定版本权重](https://huggingface.co/tinylens/head-detector-small/blob/c9ec90d7414daf7e2453577437ccd18dd392ae4d/onnx/model.onnx) · [随附许可](T01/model/license-crowd.txt) |
| OpenAI CLIP ViT-B/32 | 场景、物品及图文特征匹配 | [原始项目](https://github.com/openai/CLIP) · [Xenova 量化图像模型](https://huggingface.co/Xenova/clip-vit-base-patch32/resolve/main/onnx/vision_model_quantized.onnx) · [生成词组特征的文本模型](https://huggingface.co/Xenova/clip-vit-base-patch32/resolve/main/onnx/text_model_quantized.onnx) · [MIT](T01/model/CLIP-license.txt) |
| Google MoveNet SinglePose Lightning | 提取姿态关键点，辅助判断卧姿和动作 | [模型说明](https://storage.googleapis.com/movenet/MoveNet.SinglePose%20Model%20Card.pdf) · [Xenova 转换权重](https://huggingface.co/Xenova/movenet-singlepose-lightning/blob/main/onnx/model.onnx) · [Apache 2.0](T01/model/POSE-license.txt) |
| OpenCV 4.10 HOG 行人检测器 | 基础视觉模块中保留的线性权重 | [OpenCV 源码](https://github.com/opencv/opencv/blob/4.10.0/modules/objdetect/src/hog.cpp) · [署名](T01/model/OpenCV-credits.txt) · [许可](T01/model/LICENSE-OpenCV.txt) |
| Microsoft ONNX Runtime | 本机 CPU 及浏览器 WebAssembly 推理 | [本机运行库](https://pypi.org/project/onnxruntime/1.22.1/) · [Web 运行库](https://registry.npmjs.org/onnxruntime-web/-/onnxruntime-web-1.22.0.tgz) · [许可](T01/model/license-ort.txt) |

