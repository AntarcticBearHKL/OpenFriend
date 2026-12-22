# OpenFriend

一个 **Electron + 透明动画** 的桌面陪伴应用原型。她不是“随叫随到的聊天窗口”，而是一个有自己一天、会记住你们之间发生过什么、并且会用表情和动作把情绪演出来的桌面同居人。

桌面形象使用 **PC2005 dsh-pet** 的透明动画立绘，不再提供 Live2D 渲染模式。动画加载失败时桌面上什么都不显示，避免出现难看的替代角色。

![Desktop pet](docs/screenshots/pet.png)
![Control panel](docs/screenshots/panel.png)
![Log](docs/screenshots/log.png)
![Calendar and todos](docs/screenshots/calendar.png)
![Concept graph](docs/screenshots/graph.png)

> 截图使用 `npm run shot` 的临时浅色背景；实际桌宠窗口是透明的。模型素材仅限非商业使用，详见 [THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md)。

---

## 现在能做什么

- **透明桌宠窗口**：设置里可选保持顶层或正常窗口排序、可拖动、托盘、开机启动；桌宠透明区域自动点击穿透。
- **生活状态**：她有自己的活动节奏（看书 / 打游戏 / 出门 / 睡觉 / 发呆…），按时间推进；界面不展示数值。
- **情绪引擎**：愉悦 / 兴奋 / 话多三个慢变量，影响回复温度、表演强度和表达节奏（来自 Wallie / Miru 的思路）。
- **离线生活**：离开一段时间再回来，她会生成 1–3 件“这段时间发生的事”，并用第一句话带出来。
- **长期记忆**：事实 / 片段 / 约定三类；支持自动抽取、手动添加、检索、清空。
- **向量 + 时序记忆**：本地 BGE 中文向量检索（Transformers.js），事实带 `validFrom / validTo / supersededBy`，新事实会失效冲突的旧事实。概念关系在独立的「概念云图」页面展示。
- **设定书（lorebook）**：关键词触发的角色设定，来自 SillyTavern 的 world info 思路。
- **日历与待办**：独立的月历 + 当日 todo 页面，支持切换月份、选择日期、添加 / 勾选 / 删除待办；数据保存在本地，暂不与聊天融合。
- **工具调用**：`工具`页按「探索与检索 / 记忆与回忆 / 计划与待办 / 环境与感知」四类折叠展示工具；分类和具体工具都是二级折叠菜单，不再使用卡片。每个工具都能展开查看参数 Schema、触发条件、可用范围，并带有手动测试输入区；截图测试会显示实际屏幕预览、OCR 文本和视觉摘要。
- **循环**：1 秒一个 tick 的永续认知循环。六个需求（连接、好奇、照顾、表达、胜任、休息）持续衰减，再经过在场、关系、时机和结果反馈决定她此刻是分享、关心、邀请、求助、安静、探索还是休息；不设每日配额、频率上限或冷却。被忽略时会退避，而不是追问。`循环`页实时显示需求强度、关系压力、决策路径、意图队列、探索队列、最近发现和时间线。设计说明见 [docs/NEEDS-PROACTIVE-DESIGN.md](docs/NEEDS-PROACTIVE-DESIGN.md)。
- **日志**：所有聊天、工具调用与系统输入（包括截图 OCR / 画面摘要）统一记录在「日志」页，按年 / 月 / 日切换查看。每条记录使用独立卡片和更大字号；助手记录可展开查看发送给 LLM 的完整系统提示词、上下文消息、请求参数、原始返回与解析数据。工具调用与截图 OCR/摘要会记录在 LLM 调试详情中；双击记录仍可打开完整 JSON 检查器。日志只读，聊天输入通过右键桌宠打开。
- **表演导演**：LLM 输出 `emotion / intensity / gesture / gaze`；动态立绘用待机、思考、工作、完成、睡眠等透明动画响应状态。
- **形象**：顶部「形象」页只保留 PC2005 dsh-pet 的透明动画桌宠。完整动画库 109 个 WebM（待机、工作、吃饭、玩耍、节日、睡眠等），支持自动状态联动、分类浏览、在桌宠上逐个播放，以及 60%–120% 人物缩放。Live2D 渲染模式已移除。
- **人格**：独立人格页只保留名字身份，可配置名字、性格、喜好、边界、存在方式、内心世界、愿望 / 恐惧、自主程度、大五人格和自定义系统提示词。喜好 / 边界 / 愿望等字段统一为可增删的列表控件；大五人格用滑杆直接调整并注入提示词。另有「系统提示词」标签页，可查看当前人格、状态、记忆和输出规则格式化后的完整注入内容。人格设定会注入所有对话、截图工具结果和文件夹解读请求；每次 LLM 请求都会附带本次沟通原因。默认把她定义为被关在电脑里的智能：有自己的思想、判断和有限自主性，可以表达自己的想法和边界，但不能离开电脑或拥有现实身体。
- **模型**：语言模型和语音合成位于「模型」页；语音只保留 Fish Audio，用一个开关启用 / 关闭。DeepSeek 和 Fish Audio 只要配置了 API Key，都可以查询余额。
- **联网工具**：用户要求搜索或查询实时信息时，LLM 通过 tool loop 调用 DeepSeek Search；气泡里会用淡灰色人话显示「正在联网搜索…」，拿到结果后用 1–2 句话总结。完整工具参数、工具返回和中间消息都记录在日志的 LLM 调试详情中。
- **DeepSeek 面板**：余额、token 用量、调用次数；余额来自官方 `/user/balance`。
- **纯文字聊天**：右键点击桌宠会打开输入框并自动聚焦，按回车发送；「日志」页面只读记录全部聊天和系统输入（包括截图 OCR / 画面摘要）。回复按打字机效果逐字显示，速度上限在模型页配置。
- **文件夹拖放**：把文件夹拖到桌宠身上，读取目录摘要并让 LLM 复述里面有什么；不会读取文件内容或修改文件。
- **桌面文件夹**：设置 → 数据 → 在桌面创建文件夹；只允许写入系统桌面目录。
- **流式回复**：模型在后台流式生成，最终回复在桌宠气泡里按打字机效果和速度上限逐字显示。气泡最多显示三行：超过两行时继续到最近的逗号/句号，最多三行；超出部分缓存为下一页。点击气泡或角色形象继续翻页，每一页都重新按打字机效果逐字显示。
- **流式语音合成（可选）**：只使用 Fish Audio S2.1 Pro / S2.1 Pro Free；在 模型 页打开「启用语音合成」，填写 API Key 和音色 ID。可以保存多个音色 ID、改名并随时切换。回复音频会在桌宠窗口边下载边播放。
- **语音/气泡按页同步**：TTS 按当前气泡页朗读。点击翻页会立刻停止上一页语音并朗读新页；语音读完当前页后，即使文字还没打完，也会补全当前页并自动翻到下一页。关闭 TTS 时仍按原来的手动翻页方式。
- **屏幕理解 / OCR 陪读**：截屏 + 本地 tesseract.js OCR；DeepSeek 视觉解析画面；她可以就你屏幕上的内容说一句。
- **桌面快捷方式**：`OpenFriend.bat` 和 `scripts/install-shortcut.ps1`，已在桌面创建 `OpenFriend.lnk`。
- **桌宠操作**：鼠标只在角色实体区域和气泡上响应，旁边透明区域点击穿透；点击角色任意实体位置可继续翻页；拖动按 120Hz 目标更新窗口位置并记住最后位置，启动或刷新后恢复；双击打开面板；右键点击角色打开 / 关闭聊天输入框并自动聚焦，在面板内作为返回。
- **面板**：浅色马卡龙配色（奶油 / 蜜桃 / 薄荷 / 天空蓝）；右上角 × 关闭到托盘，Esc 或 Ctrl+Shift+P 隐藏面板；退出请用托盘菜单。顶部只保留页面菜单，功能收进对应页面；右键在面板内作为返回，在桌宠上则打开聊天输入框。默认是欢迎首页；顶部「日志 / 日历 / 记忆 / 概念云图 / 循环 / 工具 / 人格 / 模型 / 设置」切换独立页面，首页只在启动时出现。「日志」是只读的完整交互记录，按年和月分组、按日切换；聊天输入框通过右键桌宠打开。设置页采用左侧分类、右侧内容的布局。

## 这次从参考项目里融合了什么

| 来源 | 融合进 OpenFriend 的部分 |
|---|---|
| **Alps-Link/deepseek-whale-Desktop-pet** | 三套鲸鱼娘形象、DeepSeek 人格/设定书、日记式回顾 |
| **Suiwan/whale-purse** | DeepSeek 余额查询、token 用量卡 |
| **kiyotakali/Miru** | 情绪节奏、日记、注意力冷却 |
| **Alradyin/wallie-V2** | MoodEngine、`deep / glance / ignore / silence` 场景反应策略 |
| **SillyTavern** | 关键词触发的 lorebook / world info |
| **moeru-ai/airi** | 模型预设/提供商配置、角色卡式人格 |
| **tesseract.js / Transformers.js** | 本地 OCR、BGE 中文向量记忆 |

完整的“参考了什么、没参考什么、为什么”在 [docs/REFERENCE-NOTES.md](docs/REFERENCE-NOTES.md)。参考仓库不随应用分发，也不会在运行时被导入。

---

## 快速开始

```bash
npm install
npm start
```

首次使用本地向量记忆 / OCR 会自动下载 BGE-small-zh（约 100MB）和 Tesseract `chi_sim` 语言包（约 20MB）。

桌面启动：

- 双击 `OpenFriend.bat`
- 或运行 `scripts/install-shortcut.ps1` 生成 `桌面\OpenFriend.lnk`（当前机器已生成）

可选：

```bash
npm run dev     # 打开 DevTools
npm run shot       # 生成 artifacts/pet.png 与 artifacts/panel-*.png（临时数据）
npm run shot:live  # 用当前 .data 数据截图（侧栏会显示 DeepSeek 余额）
npm run smoke        # 纯 Node 冒烟测试：生活 / 记忆 / 对话
npm run smoke:chat   # 真实调用一次 DeepSeek，验证 API + 余额
npm run smoke:screen # 截屏 + OCR + 她的一句评论
```

---

## 配置 LLM

模型页除了 DeepSeek API Key，还包含可选的 Fish Audio 语音合成配置。DeepSeek Base URL 固定为 `https://api.deepseek.com/v1`，模型固定为 `deepseek-flash`，不提供切换。

当前开发数据 `.data/openfriend.json` 已配置 DeepSeek；`.data/` 已加入 `.gitignore`，key 不会进入仓库。

API Key 修改后会自动保存；点“清除密钥”才会删除。密钥以明文存在本机 `userData/openfriend.json`，这是原型阶段的取舍，正式产品建议接系统钥匙串。

没有 API Key 或 LLM 请求失败时，不会生成替代回复；所有聊天和工具调用结果均由 LLM 处理。

---

## 语音合成

语音合成默认关闭；在 **模型 → 语音合成** 中打开「启用语音合成」。只使用 Fish Audio 官方 API，音频通过官方流式接口返回，桌宠窗口边接收边播放。

- **Fish Audio**：填写 [Fish Audio API Key](https://fish.audio/app/api-keys)，模型可选 `S2.1 Pro` / `S2.1 Pro Free`，`音色 ID` 对应 TTS 的 `reference_id`。官方接口：`POST https://api.fish.audio/v1/tts`，`model` 请求头选择模型。
- **Fish 音色列表**：可以添加多个 Fish Audio `reference_id`，每个音色可带备注名；点击列表里的「使用」即可切换，点「改名」可以随时修改备注名（不会改变 `reference_id`）。当前音色保存在 `tts.fish.voiceId`，列表保存在 `tts.fish.voices`。
- 音频格式使用 MP3；语音失败时保留文字气泡，不会伪造声音。

官方文档：[Fish Audio TTS](https://docs.fish.audio/features/text-to-speech)

---

## 屏幕截图（工具调用）

屏幕截图现在是 agent 的一个工具，不再有设置开关，也不会定时自动截屏。

- 当你在聊天里明确说「看看我的屏幕 / 截个图 / 分析一下屏幕」，模型会调用 `take_screenshot` 工具。
- 工具会截取主屏，做 OCR，并调用视觉模型生成 1–2 句画面摘要；结果作为工具结果返回给模型，再由模型回复你。
- 普通聊天不会暴露这个工具；没有明确请求时，模型不能调用。
- 截图解析用量仍记录在 `.data/openfriend.json` 的 `screenUsage`，但不再有设置界面。
- 截图只在这次工具调用时发送给 DeepSeek；没有自动截屏、没有后台轮询。

## 素材许可（重要）

- 完整说明见 [THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md) 和模型目录下的 `ATTRIBUTION.md`。

如果你要把 OpenFriend 用于商业产品，请先把默认模型替换成可商用素材。

---

## 数据与隐私

- 数据文件：打包后是 `%APPDATA%/OpenFriend/openfriend.json`（macOS/Linux 对应 Electron `userData`）；开发模式是项目下的 `.data/openfriend.json`。
- 记忆、聊天、生活事件都在这个 JSON 里，可直接打开、备份、删除。
- 屏幕截图只在用户明确要求、模型调用 `take_screenshot` 工具时发送给 DeepSeek；没有自动截屏或后台轮询。
- LLM 请求只发给你配置的 endpoint；没有遥测。

---

## 架构

```text
Electron main
  ├─ Store             JSON 持久化（世界/记忆/消息/设置）
  ├─ Life             世界时钟、活动、离线事件
  ├─ Memory           事实/片段/约定、关键词检索、自动抽取
  ├─ TTS              Fish Audio 官方流式语音
  ├─ Director         情绪意图 → 表演参数
  ├─ Companion        对话编排、工具调用
  ├─ Loop             1 Hz 心跳、显著性评分、本地/LLM 反思
  └─ LLM              DeepSeek API 客户端（固定 endpoint / model）
        │ IPC
        ├─ Pet window      透明桌宠、PC2005 动图渲染器
        └─ Panel window    日志、记忆、概念云图、设置
```

### 关键设计

- **对话与生活分开**：turn（对话）、day（生活）各自推进，不把生活流水账硬塞进每次回复。
- **状态先落库，再进 prompt**：LLM 只能“提议”记忆和情绪，活跃度与打扰策略由规则层控制。
- **表演与语义分开**：LLM 不直接输出动画参数，只输出情绪意图；渲染层负责状态映射和待机。
- **LLM 必需**：聊天和工具调用都由 DeepSeek 输出；没有 Key 时不会伪造回复。
- **参考项目**：见 [docs/REFERENCE-NOTES.md](docs/REFERENCE-NOTES.md)，记录了从 Airi、Open-LLM-VTuber、Miru、Wallie、SillyTavern、whale-purse、deepseek-whale-Desktop-pet 等吸收的具体点。

---

## 已实现 / 还没做

已实现：桌宠壳、PC2005 透明动态立绘、生活循环、需求驱动的主动互动、情绪节奏、离线事件、向量+时序记忆、lorebook、日志、工具调用（联网搜索 / 网页阅读 / 记忆 / 待办 / 屏幕截图）、屏幕 OCR/可选视觉理解、DeepSeek 余额/用量、流式文字与语音、设置面板。

还没做（按优先级）：

3. 本地视觉权重（当前视觉理解走 DeepSeek Flash；OCR 是本地内置的）。
4. 更丰富的共同活动：一起看、小游戏、共同目标。
5. 多设备同步、打包签名、自动更新。
6. 更细的“生活导演”：天气、节日、她自己的社交。

---

## 快捷键

| 快捷键 | 作用 |
|---|---|
| `Ctrl+Shift+P` | 显示 / 隐藏面板 |
| 双击角色 | 打开面板 |
| 右键角色 | 在鼠标位置打开聊天输入框（面板内仍为返回） |

---

## License

OpenFriend 的**代码**是 MIT。

**PC2005 动态立绘素材**（`assets/pet-animations/pc2005/`）不属于 MIT，适用 **CC BY-NC-SA 4.0**：角色形象源自上善无形（溟月原作）与 ZipZipPipe（DeepSeek 女仆鲸鱼娘设计），动画来自 PC2005-cloud/dsh-pet；仅限非商业使用，必须署名并以相同协议共享。完整说明见 [THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md)。


