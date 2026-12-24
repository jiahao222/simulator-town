# 霜湾游群 · Fjordkin

Unity 6000.3.29f1，PICO Unity SDK 6.3.2 的 Unity OpenXR 模式。此版聚焦石器时代营地和干预后的反应，UE5 PCVR 工程另行保留。

## 开始游戏

- Windows 解压后运行 `Fjordkin.exe`。桌面版支持键鼠。左键选择和确认，右键抓放，滚轮缩放，Q、E 转动沙盘，R 调出旧图纸，Enter 确认，Esc 取消，空格暂停，Tab 切换 1× 与 5×。
- PICO 版使用 ARM64 测试 APK。目标为 PICO Space Pro 和官方 PICO OS 6 模拟器。模拟器中先切换到右控制器模式，启动后向下看。VR 操作台悬在营地上方，桌面版位于画面底部。控制器扳机用于选择，右握把搬运，A 确认，B 撤销，X 暂停，Y 变速。两手握住后拉开、收拢或旋转可调整沙盘。左右摇杆分别负责旋转与缩放。A、X 同时按下重新定位。手部追踪分支使用拇指和食指捏合选择，中指捏合抓取，需另行实机校准。
- 本地测试包带调试签名。仅在自己管理的测试设备安装。正式发布还要重新签名并做目标硬件的性能、舒适度和权限检查。

## 试这三件事

1. 开局点「旧图纸」查看编筐取水的计划，确认后点「变速」。这份方案取自以前的 DeepSeek 1214 实验。计划由当前营地重新校验，开局拆为 18 个动作。谁去制作、能否完成取决于世界状态。移动、工作、取水和搬运使用骨骼动作。不同容器暂时共用手持模型。
2. 握住石泉取水，移到火塘放开。族人要自己取柴、等晾干、重新生火。按住任意族人也能换位置。降雨和雷击要选有效落点，范围祝福可按住扳机画圈后松开。确认前可以撤销。
3. 点击「威能」进入神力选项，「商议」进入六类 AI 议题。用「记录」导出 JSON。Windows 默认存放在 `%USERPROFILE%\AppData\LocalLow\Fjordkin\Fjordkin`。Android 使用应用自己的 persistentDataPath。记录含模型用量、提案、回放存档，不含密钥。

## AI 边界

开局默认离线。村民日常模拟、环境响应、神迹、提案校验和执行都在设备内运行，不依赖另开的 Node 或 Python 服务。世界使用 QuickJS-NG 运行打包的 JavaScript 代码。外部输入和模型答复只按数据解析。

Windows 版可在启动进程的环境中提供 `NEBIUS_API_KEY` 与 `FJORD_NEBIUS_MODEL`。模型填本账号实际可用且支持短 JSON 输出的模型 ID。两项同时存在才开启手动商议。Windows 版直连 [Nebius Token Factory](https://docs.tokenfactory.nebius.com/quickstart)。选择个人议题前先指向居民。生成只发送议题对应的提示词和裁剪的游戏状态。生成和判断均无每局次数限制，按事件触发，加速时走本地判断，拒绝格式错误或过期的提议。调用真实服务可能计费。Android 版未内嵌任何服务密钥，走本地模拟和旧图纸。Windows 也支持 FJORD_AI_ENDPOINT、FJORD_AI_MODEL、FJORD_AI_KEY 和独立的 FJORD_DECISION_URL、FJORD_DECISION_MODEL、FJORD_DECISION_KEY。FJORD_ORACLE 可以写入初始研究方向。研究会按情境自动请求，可能持续计费。导出记录中的 ai.billing 分别列出生成和决策用量，金额仅按公开价估算。

## 工程与验证

从仓库根目录执行 README.md 中的 npm 构建步骤，再用 Unity Hub 打开 Unity/Fjordkin。PICO SDK 从固定版本的 Git 依赖获取。进入 Unity/Fjordkin 目录，在 PowerShell 中按需执行。

```powershell
$editor="C:/Program Files/Unity/Hub/Editor/6000.3.29f1/Editor/Unity.exe"
& $editor -batchmode -quit -projectPath $PWD.Path -buildTarget Win64 -executeMethod FjordBuild.FlatPC
& $editor -batchmode -quit -projectPath $PWD.Path -buildTarget Win64 -executeMethod FjordBuild.Desktop
& $editor -batchmode -quit -projectPath $PWD.Path -buildTarget Android -executeMethod FjordBuild.Android
```

需要 Unity Android Build Support 与对应的 JDK、SDK、NDK。可用 `-Editor` 指定 Unity.exe。已包含 Windows 和 Android 原生插件和运行时美术资源。仅在更新上游素材时才需要 `Tools/SyncArt.ps1`，在更新 UE5 共享模拟时才需要从完整工作区运行 `node Unity/Fjordkin/Tools/bundle.mjs`。重新编译插件用 `Tools/BuildNative.ps1`，依赖 Visual Studio C++ Build Tools 与 Unity NDK。

## 资料及许可

[PICO SDK](https://github.com/Pico-Developer/PICO-Unity-SDK/tree/a4010e79840d27b66e1dc564784217f7a1ea6654/XR) 和 [OpenXR 模板](https://github.com/Pico-Developer/PICO-Unity-Project-Templates/tree/main/OpenXR) 使用各自的授权条件。QuickJS-NG、Three.js、Noto Serif SC 的许可见工程根目录文本。字体为固定字重子集。原角色、美术、蓝图记录来自此游戏的现有工程。发布或参赛前核对所有素材的授权范围。

