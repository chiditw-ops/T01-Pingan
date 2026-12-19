平安街区 T01  /  本机推理运行环境

运行方式
适用 Windows 10 或 11 的 x64 设备。解压时保留 T01、model 和 native 的目录关系，使用项目启动入口。内置解释器位于 native\python\python.exe，可供项目服务以 -B 参数调用。无需全局 Python、pip 或 GPU。

Windows 系统依赖
本机推理依赖 Microsoft Visual C++ v14 x64 运行库，包含 msvcp140.dll 和 msvcp140_1.dll。本次测试机已具备 14.52.37025.0。若其他设备提示缺少运行库，请由管理员核对系统环境。项目不会替用户安装或修改系统组件。
微软说明  https://learn.microsoft.com/zh-cn/cpp/windows/latest-supported-vc-redist
ONNX Runtime 安装要求  https://onnxruntime.ai/docs/install/

版本与来源
1. CPython 3.11.9 Windows x64 嵌入包，PSF 许可及随附声明见 python\LICENSE.txt。
   https://www.python.org/ftp/python/3.11.9/python-3.11.9-embed-amd64.zip
   SHA-256  009d6bf7e3b2ddca3d784fa09f90fe54336d5b60f0e0f305c37f400bf83cfd3b
   组包时，Windows Authenticode 验证 python.exe、pythonw.exe、python3.dll 和 python311.dll 均有效，签名方为 Python Software Foundation。python311._pth 加入相对路径 ..\.. 供加载项目模块，保持隔离模式。

2. NumPy 1.26.4，BSD-3-Clause 及 OpenBLAS 等组件声明见 python\numpy-1.26.4.dist-info\LICENSE.txt。
   https://pypi.org/project/numpy/1.26.4/
   numpy-1.26.4-cp311-cp311-win_amd64.whl
   SHA-256  cd25bcecc4974d09257ffcd1f098ee778f7834c3ad767fe5db785be9a4aa9cb2

3. ONNX Runtime 1.22.1 CPU，MIT 及第三方声明见 python\onnxruntime\LICENSE、ThirdPartyNotices.txt 和 Privacy.md。
   https://pypi.org/project/onnxruntime/1.22.1/
   onnxruntime-1.22.1-cp311-cp311-win_amd64.whl
   SHA-256  f28a42bb322b4ca6d255531bb334a2b3e21f172e37c1741bd5e66bc4b7b61f03

两个 wheel 均从 PyPI 文件服务获取，对照发行版元数据核验原包 SHA-256 后解包。仅保留本机模型执行所需模块、运行库、组件许可和元数据，未打包训练与模型转换工具链。以上摘要对应下载文件，非解压目录。模型权重的来源及权利说明应另行查阅项目的模型说明。

输入与限制
本机模块只接受四个预置模型的固定尺寸张量，单次请求原始数据不超过 4,915,200 字节。模型权重从本地 model 目录解码并核对 SHA-256，不执行其中的 JavaScript。推理使用 CPUExecutionProvider，在创建模型会话前调用 disable_telemetry_events()。模型首次载入、图片预处理、请求传输和界面绘制均会影响实际导入时间，请在目标设备单独复测。生产部署需跟踪解释器、推理库和操作系统的维护更新，更新后重新验证模型输出和时延。
