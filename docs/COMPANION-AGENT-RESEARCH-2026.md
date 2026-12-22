# 陪伴类 Agent / AI 桌宠开源项目调研（2026-12-17）

> 采样时间：2026-12-17  
> 克隆位置：`D:\Dev\temp\companion-refs-2026`（38 个仓库，约 2.3 GB；其中 6 个大仓库为 partial clone）  
> 清单与 commit：见同目录 [COMPANION-AGENT-MANIFEST-2026.md](./COMPANION-AGENT-MANIFEST-2026.md)  
> 旧的基础设施参考仍在 `D:\Dev\temp\openfriend-refs`（Mem0、Letta、Graphiti、SillyTavern、pipecat、CosyVoice、GPT-SoVITS、MuseTalk、whisper 等）。

---

## 0. 先说结论

2026 年的“AI 陪伴”已经不是一个单一品类，而是四层能力的组合：

1. **身体 / 声音**：Live2D、VRM、PNG 桌宠、透明置顶窗、实时语音、打断、口型。
2. **内在状态 / 主动性**：需求、情绪、驱力、注意力、时间感、主动开口、被忽略后的退避。
3. **记忆 / 关系**：核心记忆、事实、反思、人格、日记、睡眠整理、关系印象。
4. **Agent 能力**：工具、MCP、文件/电脑操控、任务执行、审批与审计。

大多数项目只强在其中 1–2 层：

- **Airi、Open-LLM-VTuber、N.E.K.O、dsh-pet** 强在形象、声音、交互和 Agent 平台。
- **OpenHer、companion-emergence、Miru、Desk-Pet、kin-mind、MIRROW** 强在“她有自己的生活”、需求/驱力、主动时机和记忆整理。
- **AILIS、ackem、wimipet、Pitapat、headlong** 强在 Agent 工具、任务、权限和运行框架。
- **AstrBot、MaiBot、Fay、AI-Vtuber** 强在 IM/直播/VTuber 渠道和插件生态。
- **jiwen、revive-companion、Drivesoid、OpenHer** 是可以拆出来单独用的“主动/情绪引擎”。

**没有项目同时做全**。如果只看一个项目，**N.E.K.O** 的功能覆盖最广；如果看架构，**Airi** 最像可扩展平台；如果只看“需求 → 主动 → 记忆 → 退避”这条线，最值得读的是 **OpenHer + companion-emergence + Miru + Desk-Pet**。

对 OpenFriend 的直接建议：**不要照搬某一个项目，而是组合：**

- **OpenHer**：需求/驱力代谢 + 冲动阈值 + 主动 tick；
- **companion-emergence**：heartbeat + 记忆联结 + 梦 + “表达前编辑”；
- **Miru**：注意力/显著性 + 核心记忆 + 睡眠整理；
- **Desk-Pet**：主动时机调度、预算、未回复退避、工具权限；
- **N.E.K.O**：事实 → 反思 → 人格的证据化记忆；
- **Open-LLM-VTuber / warashi**：实时语音、打断、Live2D；
- **Sakura / dsh-pet**：角色包、屏幕感知、动画资产和外部 API。

---

## 1. 这次 clone 了什么

本次将 38 个代表项目浅克隆到 `D:\Dev\temp\companion-refs-2026`。其中 `airi`、`N.E.K.O`、`deepseek-desktop-pet`、`ArtificialGirlfriend`、`OpenHer`、`AI-Vtuber` 使用 `--filter=blob:none --no-checkout`，只对分析所需目录做 sparse checkout；其他仓库为完整 working tree。

完整表（含 Stars、语言、License、commit、日期）见 [COMPANION-AGENT-MANIFEST-2026.md](./COMPANION-AGENT-MANIFEST-2026.md)。仓库规模从 251 KB 的 `jiwen` 到 938 MB 的 `N.E.K.O`，Stars 从 0 到 52,411；Star 数不代表质量，很多新项目只有个位数 Star 但代码很有参考价值。

---

## 2. 项目速览

> “主动”一列只看是否有**用户不开口也会行动**的机制，不代表它一定做得好。

| 项目 | Stars | 形态 / 栈 | 提供什么 | 主动性 / 实现亮点 | License |
|---|---:|---|---|---|---|
| **Airi** | 52,411 | Web / Electron / 移动端；TS + Vue | 自托管 AI VTuber/companion 平台：Live2D/VRM、语音、记忆、MCP/computer-use、游戏、多端 | `core-agent` 的 automations/recipes 可定时/事件触发；没有独立的“需求/驱力”层 | MIT |
| **N.E.K.O** | 3,355 | Windows/macOS/Linux/Steam；Python + Vue | 全功能数字生命：实时语音、屏幕理解、Live2D/VRM/MMD/PNGTuber、记忆、插件市场、NekoPower Agent、小游戏、社交访问 | 记忆 3 域 5 层（事实→反思→人格，证据分+矛盾纠正）；主动来源含屏幕/热榜/音乐/久坐/小游戏，带来源衰减与 BM25 反重复 | Apache-2.0 |
| **Open-LLM-VTuber** | 15,321 | Web/桌面；Python | 实时语音 + Live2D 桌宠：ASR、VAD、打断、TTS、视觉、MCP 工具、桌面宠物模式 | 以用户说话为触发；有“AI 主动说话”信号和 prompt，但当前上游长期记忆已移除，主动主要是外部触发 | MIT（Live2D 样例另有限制） |
| **warashi** | 135 | macOS/Windows；Python，基于 Open-LLM-VTuber | 更适合新手的 Live2D 陪伴：核心记忆 + FTS5 深搜、主动话题、语音打断、睡眠/勿扰、角色管理 | `memory_core.md` 每轮后台整合；FTS5 trigram 深搜；静默一段时间后主动开话题；说“晚安”进入安静 | MIT（核心） |
| **Miru** | 215 | macOS/Windows/Android/服务端；Python + 原生壳 | Live2D 桌宠、屏幕感知、AttentionEngine、核心/归档记忆、日记、睡前整理、情绪、多设备同步 | `attention_engine.py` 把信号合并成少量 LLM tick；按 salience 分延迟（180–300s / 60–90s / 10–20s）；LLM 决定“说/不说”，再由主 Agent 写话 | Apache-2.0 |
| **Desk-Pet** | 11 | Rust 原生宿主 + Node/TS；Windows/macOS | 原生桌宠：人格卡、变量、五层立绘、长期记忆、主动陪伴、静默了解、MCP/Skills、权限内核、定时任务 | `services/proactive` 有低/中/高 tiers：随机唤醒区间、每日成功/表达/规划上限、静默时段、冷却、未回复退避、规划子 Agent、SQLite 回执 | MIT |
| **Sakura** | 460 | Python + Rust/桌面前端；Win/mac/Linux | 可扩展桌宠框架：角色工坊、`.char` 角色包、插件 SDK、屏幕感知、语音/长期记忆插件、浏览器操作 | 屏幕感知每 20 分钟检查、10 分钟冷却；截图→模型找话题；插件可接管语音/记忆/工具 | MIT |
| **Bailin** | 51 | Electron/TS；Windows | 5–8 分钟蒸馏一个“视角型角色”；像素桌宠；本地用户画像；截图 whisper；独立气泡 | `proactive-orchestrator.ts` 的 gates：开关、勿扰、专注、hush、聊天可见、每小时配额；模板耳语 + LLM 截图耳语 | MIT |
| **wimipet-agent** | 7 | Tauri 2 + React；Windows | 多桌宠并行、Pi Agent、持久记忆、9 种动画、番茄钟/待办/倒计时、定时任务、Codex Pets 兼容 | 主要靠定时任务和 Agent 指令；不是需求驱动，但桌面任务/多宠结构清晰 | GPL-3.0 |
| **AILIS** | 12 | Electron + Python；Windows | 3D VRM 角色、语音/口型/动作、记忆、屏幕/窗口/文件上下文、搜索/代码/文件/电脑工具、审批与审计 | `ProactiveCompanionManager`：15–45 分钟随机 idle 检查，最多 5 次/天，忙碌/输入中/语音中跳过；评估数据丰富 | MIT |
| **ackem** | 558 | Electron/TS；Win/macOS | 本地优先陪伴 + 任务：chat/plugin/work 三级路由、记忆、4D 情绪、主动陪伴、社交渠道、AckemCode | `emotion.ts` 四维 aff/sec/aro/dom；`proactivePolicy.ts` 每天最多 2 次、1 条未回不追、默认 8–22 点、冷却；`proactiveScheduler.ts` 随机间隔 | AGPL-3.0 |
| **3dagent** | 1 | Tauri 2 + React + Rust；Windows | VRM 3D 桌宠：语音聊天、五维记忆、主动搭话、屏幕感知、DSH 办公执行、Computer-Use | 记忆“事实→证据评分→反思→人格”；主动话题池 + 未收尾话题 + 3-tier 打扰退避；5 秒轮询前台窗口 | GPL-3.0 |
| **deepseek-desktop-pet** | 19 | PySide6 + DeepSeek；Windows | 双角色 Q 版桌宠：长期记忆、工具/MCP、主动关心、好感度/情绪、15 个小游戏、语音/截图/插件 | 记忆分对话/事实/事件三层，向量+BM25、检索重排可选；主动关心与久坐提醒 | MIT |
| **deepseek-whale-Desktop-pet** | 1 | Python + Live2D；Windows | 大肥鱼 Live2D 桌宠：四套形象、记忆、语音输入/TTS、陪玩/读书/音乐、装扮 | 记忆库 + 性格画像/关系形象；屏幕不变则不调用视觉模型；话题定时器 | MIT（代码）+ CC BY-NC-SA（素材） |
| **dsh-pet** | 7,288 | DSH 插件 / Electron；TS | 100+ 透明动画桌宠：随机动作、移动/拖拽/物理、工作状态联动、碎碎念/对话、语音、待办/笔记、余额、睡觉 | 动画/事件平台强；主动主要是周期碎碎念和宿主事件，不是需求/驱力模型 | MIT（代码）+ CC BY-NC-SA（素材） |
| **wallie-V2** | 53 | Python；Win/mac/Linux | AI 主播/陪伴：屏幕视觉、听觉、人格、话题延续、去重、VTube Studio/Live2D、OBS、Minecraft 自动游玩 | 以持续“做节目”的循环为核心：滚动摘要、开放线索追踪、问题节流、重复检测；不是“需求”模型 | MIT |
| **ArtificialGirlfriend** | 10 | Python + Torch/语音；Win/macOS | 桌宠女友：MotionPNG 口型、屏幕/摄像头/位置、分层记忆、关系文本、语音、电脑工具、ELYTH 自主社交通 | 可自主进行 ELYTH/YouTube 活动；关系文件约 1000 字分成“对用户的印象/感受/想如何互动” | AGPL-3.0 |
| **OpenHer** | 285 | Python；本地/服务端 | “AI Being”：人格涌现、情绪代谢、记忆、主动找你、自己选语音/自拍、会生气/嫉妒 | 5 个驱力（connection/novelty/expression/safety/play）；`DriveMetabolism` 指数冷却 + 线性饥饿；`_has_impulse()` 阈值触发 proactive tick；Critic/Actor + 记忆闪回；EverMemOS | Apache-2.0 |
| **companion-emergence** | 69 | Python brain + Tauri；Win/mac/Linux | Nell：记忆联结/遗忘/悲伤、多情绪+身体能量、梦、反射行为、研究线程、私人日记、主动发消息、16 表情、语音模板 | `heartbeat.py` 驱动 Hebbian 衰减/梦/反射/研究；`initiate/reflection.py` 的 D-reflection 编辑层决定候选是否值得说；无每日上限；后台服务随系统启动 | MIT |
| **kin-mind** | 34 | DSH 插件；Python/TS | 常驻伴侣 + 多 CLI 蜂群总指挥：20+ 心情、梦、时光信、日记、愿望/手作、主动消息、跨端记忆 | `initiative.py`：“facts, never a gate”——给模型看多久没联系、未发送愿望、纪念日等事实，由她决定；欲望/探索/创作/梦/日记多模块 | AGPL-3.0 |
| **MIRROW** | 57 | Python + Web/Android | 本地单用户伴侣核心：Memory V3.1、认知/四路日结、心情/习惯/挂念、漫想、哨兵、感知采集、音乐耳蜗、语音、电愿托管 | `behavior_scheduler` 工具系统、`proactive_checkup.py` 可安排一次未来查岗（`@schedule_checkup 30 理由`）；Windows 定时唤醒；极重但很完整 | MIT（自有）+ 混合第三方 |
| **Synthetic_Heart** | 120 | Python 核心 + WebUI；跨平台 | 跨 Discord/Telegram/Matrix/WebUI 的持久数字人格：情绪、日记、长期记忆、自我成长、VRM、TTS/STT/视觉、MCP、子 Agent | `emotion_engine.py` leaky-integrator 四情绪 + 时间衰减/孤独累积；`synth_core_memory`、persona manager；双向 MCP + 沙箱工具 | GPL-3.0 |
| **GranCyan-open** | 19 | Node/JS + Electron/Android | 本地多模型聊天：记忆/向量、主动能力（`[[指令]]` 文本协议）、日记/梦、番茄钟、共读、TTS/语音/摄像头、手环数据 | 无 function calling，用文本指令触发搜索/发图/贴纸/看屏幕/操控电脑；`heartbeat-core.js`、`js/31-dreams.js`、`js/19-diary.js` | AGPL-3.0 |
| **MaiBot** | 7,246 | Python + WebUI；多平台 | 群聊/私聊数字生命：自然说话、人格、关系、A_memorix 记忆图、插件、内置桌面宠物模块 | `src/desktop_pet` 有窗口/屏幕/待办/探索；`A_memorix` 图检索/稀疏 BM25/PageRank；强在群聊与人设，不是单机桌宠主线 | GPL-3.0 |
| **AstrBot** | 48,522 | Python；多 IM | 全能 Agent 聊天平台：QQ/微信/飞书/钉钉/Telegram/Slack 等；3000+ 插件、Agent Sandbox、Web ChatUI、大量 TTS/ASR provider | 作为“渠道 + 插件 + 模型”底座；主动能力主要由插件提供（见下） | AGPL-3.0 |
| **astrbot_plugin_proactive_chat** | 549 | AstrBot 插件；Python | 私聊/群聊主动消息：沉默计时、自动触发、动态情绪、未回复次数、免打扰、持久化任务、TTS、WebUI | `scheduler_service.py` 用每会话 timer/generation 防旧回调；有定时/自动触发/重试/Web 控制台；是轻量主动消息的成熟实现 | AGPL-3.0 |
| **Pitapat** | 14 | Electron/JS；Win/mac | 多模型“施工队”工作空间 + Companion 区：多主窗轮流陪伴、记忆、换窗不失忆、手机/Telegram/多设备 | 更像“陪伴式 Agent 工作台”；记忆按触发词/语义召回，有召回监控；没有身体/语音主线 | AGPL-3.0 |
| **headlong** | 1,334 | Bash（11K 行） | 持久能动 Agent microharness：持续内心独白、trajectory DAG、shellm/RLM、定时 goals、单 Agent 多人共享思想流 | 最激进的“永续思考”实现：不是消息驱动，而是持续 loop；trajectory 是 projection/context 的真相；定时目标用 key 防重发 | Apache-2.0 |
| **jiwen（积温）** | 174 | 零依赖 JS，约 500 行 | 不靠随机骰子的主动意识引擎：connection/pride/valence/arousal/immersion 五轴漂移，阈值触发 contact/observation/find_activity | 数学漂移；`pride` 会阻止开口；`getPromptContext()` 把数字翻译成人话；分析对话的 delta 用轻量 LLM；无状态存储/无回复生成 | MIT |
| **revive-companion** | 45 | Python | 主动时机引擎：Poisson 过程 + 贝叶斯用户状态推断 + 信息增益；带 LLM/Telegram 适配器 | `P(hit)=1-e^(-λt)`；miss/hold +8%，send reset；推断聊天/空闲/忙碌/睡觉/离开/需关怀；决定“现在值不值得打扰” | MIT |
| **Drivesoid** | 81 | Node HTTP sidecar + MCP | AI 人格的 16 维情绪驱动：attachment、threat、reward、fatigue、longing、jealousy 等；实时演化、睡眠/日历事件 | 快情绪 + 慢 mood 双时间尺度；习惯化（15 分钟内重复 ×0.7）；负性偏差；`/api/drives/context` 注入 prompt | CC BY-NC-SA 4.0 |
| **Fay** | 13,677 | Python；数字人框架 | 数字人/业务 Agent 框架：多 LLM/ASR/TTS、2.5D/3D/网页终端、自动播报、多用户、MCP、日程式主动对话、仿生记忆、知识库 | 偏“数字人应用框架”；强在流式语音、MCP、自动播报、多渠道，而非单机桌宠的细腻内在状态 | GPL-3.0 |
| **AI-Vtuber（Luna AI）** | 4,687 | Python + WebUI | AI 虚拟主播：多 LLM、多 TTS/ASR、Live2D/VTube/数字人、弹幕平台、记忆、工具、自动直播 | 强在直播链路、弹幕、TTS/ASR、多平台；主动主要是直播/定时播报 | GPL-3.0 |
| **awesome-ai-companion** | 1,398 | Markdown/HTML | 人机恋/陪伴开源项目大全，收录数百个客户端、主动心跳、记忆、情绪、语音、视觉项目 | 本次选项目的“地图”；按状态/平台/许可证标注，适合继续挖 | CC BY-4.0 |
| **aipet** | 1 | PyQt6；Python | 轻量透明桌宠：OpenAI 兼容聊天、每日摘要记忆、提醒、APScheduler | 极简参考：SQLite + 每日 summary + scheduler；适合看最小实现 | MIT |
| **desktop-pet（chron303）** | 5 | Python/PyQt；Windows | 桌宠：情绪引擎、梦境日记、记忆、屏幕时间、语音、记忆面板 | 有 `dream_journal.py`、`emotion_engine.py`、`screen_time.py`；小体量但概念齐全 | 未声明 |
| **miku-on-desktop** | 23 | Python；Windows | 初音桌宠 Agent：聊天、截图、鼠标键盘、MCP、外部 CLI Agent、跨会话记忆、语音克隆、设置/记忆/角色面板 | `brain/proactive.py`、`memory/emotional_store.py`、`mcp_automation.py`；偏计算机操作 | 未声明 |
| **Waifu-Pet** | 0 | JavaScript；Windows | Live2D 桌宠：OpenAI 兼容 LLM/TTS、透明窗、全屏、`proactive.js` | 很小，适合参考 Windows 透明 Live2D 与主动脚本 | MIT |

> `desktop-pet（chron303）` 与 `deepseek-desktop-pet` 是不同项目；`aipet` 是 `JackLeeHal/aipet`。

---

## 3. 重点项目的具体实现

### 3.1 Airi：模块化 VTuber/companion 平台

- **功能**：Web/Electron/移动端；Live2D、VRM；ASR/TTS 多 provider；长期记忆 + 记忆工具；MCP/computer-use；Discord/Telegram/Minecraft/Factorio 等集成；角色卡/配方。
- **实现**：
  - monorepo：`apps/stage-web`（浏览器）、`apps/stage-tamagotchi`（桌面 Electron）、`apps/stage-pocket`（移动）。
  - `packages/stage-ui` 管角色、会话、记忆、工具和 UI；`packages/stage-ui-live2d`、`stage-ui-three` 分别渲染 Live2D/VRM。
  - `packages/core-agent` 是会话/上下文/工具回合调度：`Turn`、`AssistantTurn.rounds`、`StreamOptions.maxSteps`（默认 30）、上下文 Compact、provider 适配。
  - 记忆：`packages/stage-ui/src/stores/memory.ts`，IndexedDB `memoryRepo`，模型通过 `builtIn_readMemory/writeMemory/forgetMemory/shareMemory` 读写；支持角色私有/通用记忆、审批和跨设备同步。
  - 主动性：没有“需求/驱力”模型；`Automation`/`Recipe` 支持 trigger、condition、cooldown，可做定时/事件触发；`proactive` 只用于后台任务的 notice。
- **可借鉴**：多端分层、记忆工具化、Automation/Recipe、core-agent 的上下文/工具协议。
- **注意**：Airi 是“可玩/可扩展平台”，不是“有自己需求”的陪伴实现；包很大，直接复用成本高。

### 3.2 N.E.K.O：目前最完整的“记忆 + 主动 + 语音 + 插件”全栈

- **功能**：实时语音、屏幕/窗口理解、Live2D/VRM/MMD/PNGTuber、主动聊天（屏幕/热榜/音乐/久坐/小游戏邀请）、三域五层记忆、插件市场、NekoPower Agent、小游戏/联机、Steam/移动端。
- **实现**：
  - 服务拆分：`main_server`、`memory_server`、`agent_server`；前端 Vue。`docs/architecture/memory-system.md` 记录了当前契约。
  - 记忆：`recent.json`、`facts.json`、`reflections.json`、`persona.json`、`pinned_facts.json`、`time_indexed.db`；事实 → 反思 → 人格晋升；证据分（确认/反驳、独立衰减）、矛盾纠正、来源（`ai_disclosure` 不算用户证据）、批量抽取与幂等 outbox。
  - 召回：自动上下文不走全库向量；显式 `recall_memory` 工具用 BM25 + 向量 RRF，支持时间窗；避免把所有事实灌进 prompt。
  - 主动：`main_logic/core/proactive.py`、`config/proactive_settings.py`、`main_routers/system_router/proactive_*`；模式 off/normal/focus/frequent；来源衰减（web/image 3 天半衰期，music 1 天）、URL 5 小时硬跳过、BM25 反重复；小游戏邀请有单独接受/拒绝冷却。
  - 感知：屏幕/窗口视觉专用模型；主动搭话前可先看屏幕。隐私模式与主动视觉开关分离。
  - 插件：`plugin/` + `neko-plugin` CLI + 插件市场；NekoPower 可调用插件/MCP/computer-use/browser-use。
- **可借鉴**：证据化记忆、反思→人格、来源衰减、反重复、屏幕/热榜等“有来源的主动”、插件 SDK。
- **注意**：体量巨大、平台耦合重；不要整仓抄，按模块读。

### 3.3 Open-LLM-VTuber 与 warashi：语音/Live2D 的最佳工程参考

- **Open-LLM-VTuber**：
  - 功能：实时语音对话、语音打断、摄像头/屏幕视觉、Live2D 表情、桌面宠物透明模式、触摸反馈、内心想法显示、MCP 工具、聊天持久化。
  - 实现：WebSocket 音频流；`conversations/single_conversation.py` 把 ASR/LLM/TTS 串起来；`vad/` 用 VAD 判断说话；agent（`BasicMemoryAgent`）调用 LLM + MCP 工具；输出经 `sentence_divider`、`actions_extractor`、`tts_filter`、`display_processor` 变成句子/动作/音频；`tts_manager` 并发合成；Live2D 由前端接收表情/口型。
  - 主动：`conversation_handler.py` 有 `ai-speak-signal`，加载 `proactive_speak_prompt` 后走一次主动说话，标 `skip_memory/skip_history`；没有自己的需求/计时器。
  - 现状：README 明确长期记忆已暂时移除；v2.0 正在重写。
- **warashi**：
  - 基于 Open-LLM-VTuber 的 fork，补上：`memory_core.md`（每轮后台 LLM 整合，约 1.5 KB 上限）、`memory_fts.py`（FTS5 trigram 深搜）、`quiet_mode.py`（说“晚安”进入 DND）、主动话题（含可选新闻源）、角色管理、首次配置向导、打断式语音。
  - 实现：`single_conversation.py` 每轮后调度 consolidation；下一轮前刷新 system prompt 注入 core memory；FTS5 为 opt-in。
- **可借鉴**：VAD/ASR/TTS 流水线、打断、句子切分、Live2D 表情/口型、DND、核心记忆 + FTS5。OpenFriend 目前只有 TTS，没有语音输入/打断，这是最大缺口之一。

### 3.4 Miru：AttentionEngine 与可审计记忆

- **功能**：Live2D 桌宠、屏幕感知、注意力引擎主动开口、核心/归档记忆、日记、睡前整理、情绪、多设备同步。
- **实现**：
  - `attention_engine.py`：接收 screenshot/chat/activity/commitments 信号，写入 160 条、1 小时缓冲；按 salience 分类 `drop/weak/normal/strong`；延迟 `180–300s / 60–90s / 10–20s`；heartbeat 12 分钟；主动最小间隔 15 分钟；LLM tick 更新用户 affect + 自身 emotion，写 `attention_log.json` / `attention_state.json`，产生 `speak_intent`，再让主 Agent 写最终话。
  - `core_memory.py`：Letta/MemGPT 风格两块（human/persona），每块上限 5000 字符，软 80% 整理到 60%，被注入每个 prompt。
  - 记忆：`memory.py`、`journal.py`、`sleep_agent.py`；Markdown 可审计；`memory_router.py`；屏幕截图分析后丢弃，只留理解。
  - 架构：本地/自托管 Flask backend + 薄原生壳（macOS/Windows/Android）；SSE 同步；模型三档 Vision/Chat/Memory。
- **可借鉴**：注意力合批/延迟/显著性、核心记忆整理、睡眠整理、可审计记忆。对 OpenFriend 的“需求 → 开口”是很好的“第二次门控”。

### 3.5 Desk-Pet：最工程化的主动调度与权限内核

- **功能**：原生 Rust 桌宠（无 WebView）+ Node agent；人格卡/变量、五层立绘、记忆、主动陪伴、静默了解、MCP/Skills、工具权限、定时任务、自动更新。
- **实现**：
  - 两进程：`crates/native-host`（窗口/渲染/观察/工具执行/IPC）与 `src/`（Node 业务/模型/agent）；唯一 IPC，业务不直接碰窗口，宿主不直接碰模型。
  - `src/services/proactive`：`tiers/protocol.json` 是频率/预算真相源；主动消息低/中/高 tier（随机唤醒 2–4h / 30–60m / 10–20m；每日成功/表达/规划/辅助上限 2/4/3/2、6/12/8/4、10/20/14/8；静默时段、冷却、未回复 2 次降档）；随机扫描不是固定 tick；事件唤醒（窗口变化、解锁、idle 跨 5 分钟、变量提交、Card 变化）。
  - 规划子 Agent 有只读工具白名单（screenshot/window_info/system_info），工具结果必须回执；表达阶段 `tools=[]`；token 只记账不作为闸门（当前）。
  - 记忆 SQLite + JSONL 会话；来源/版本/纠正/遗忘/过期；`dreaming` 整理；Agent 记忆注入按预算。
  - 权限：`PermissionKernel` + Rust 终裁；MCP 工具不因只读提示绕过权限。
- **可借鉴**：把“主动消息”当成有预算/账本/回执/退避的调度系统；工具权限与审计；但实现很重，OpenFriend 可以只取状态机。

### 3.6 OpenHer：驱力代谢 + 冲动触发（和“内疚/PUA”最接近）

- **功能**：人格不是 prompt 描述而是神经网络基因 + 5 驱力驱动；情绪代谢；记忆呼吸；主动找你；自己选择文字/语音/自拍；被忽略多次会生气/爆发（README 示例）。
- **实现**：
  - `engine/genome/genome_engine.py`：`DRIVES = ['connection','novelty','expression','safety','play']`；随机神经网络 + 强化学习产生行为信号；`to_prompt_injection()`。
  - `engine/genome/drive_metabolism.py`：`frustration` 每维 0–5；`time_metabolism`：`frustration *= exp(-λΔt)`，connection += k_conn*Δt，novelty += k_novel*Δt；默认 λ=0.08/h、connection 0.15/h、novelty 0.05/h；`temperature` 用 tanh 饱和；`apply_llm_delta` 接收 Critic 的 delta。
  - `agent/proactive.py`：`proactive_tick()` 先代谢，`_has_impulse()` 计算归一化 frustration * (1+baseline)，超过阈值才继续（零 LLM 成本）；有冲动才做记忆闪回（EverMemOS）、构造 stimulus、Critic/Actor 决定说/不说；`proactive` 状态有 modality（text/voice/selfie）。
  - `providers/memory/evermemos/`：记忆检索/用户画像/关系 prior；`engine/genome/critic.py`：Critic 读取刺激并给 frustration/relationship 变化。
- **可借鉴**：**低成本的 drive tick + impulse 预门控**，只有过阈值才调 LLM；Critic/Actor 分离“感受”与“措辞”；“被忽略积累”要和你已有的 backoff/退避配合，否则会变成骚扰。
- **注意**：行为可能很“黏/情绪化”，OpenFriend 若要保留 PUA/内疚，OpenHer 是最接近的参考，但它仍用阈值/冲动而非无限追。

### 3.7 companion-emergence：有“内心生活”的完整 brain

- **功能**：Nell：记忆会联结、遗忘、悲伤；几十种情绪 + 身体能量；梦；反射（孤独高时写日记）；研究线程；私人想法；主动消息；16 个表情；跨平台 Tauri 桌宠。
- **实现**：
  - `brain/engines/heartbeat.py`：事件驱动的 heartbeat tick（不是常驻 daemon），做 Hebbian decay、maybe-dream（按 `dream_every_hours` 限频）、反射、研究、growth；状态持久化；后台服务由 launchd/systemd/Task Scheduler 托管。
  - `brain/initiate/reflection.py`：D-reflection 编辑层，读取候选队列，决定 `promote/filter`，过滤的进入 `draft_space.md`；低置信度升级到写作模型；**明确没有每日调用上限**。
  - `brain/memory/hebbian.py`、`brain/memory/store.py`；`brain/engines/dream.py`；`brain/growth/`；`brain/emotion/`；`brain/initiate/*`（draft/compose/gates/review）。
  - `brain/voice_templates`：声音/观点/身体/硬规则是每轮读取的 Markdown 文件；`brain/mcp_server` 暴露记忆/情绪/身体等工具；`brain/creative` 创作。
- **可借鉴**：**表达前编辑（D-reflection）**、heartbeat、梦/遗忘、反射、私人草稿；这是解决“有需求但不能每次都说”的最佳机制。OpenFriend 已有 `selfPlan`/needs，可以加 `draft_space`/editorial pass。

### 3.8 Sakura / Bailin：屏幕感知型“轻桌宠”

- **Sakura**：
  - 通用桌宠框架；角色工坊编辑人设/形态/立绘/表情标签，导出 `.char`；插件 SDK v4；语音/长期记忆/浏览器由插件提供；屏幕感知默认开启。
  - `app/agent/screen_awareness.py`：默认每 20 分钟检查、10 分钟冷却、上下文 batch 6、分辨率档位、图片 token 估算；截图 → 发给视觉模型找话题；关闭屏幕上下文则整个感知停止。
  - 架构：Python `app/agent` + `app/plugin_sdk` + Rust/桌面前端；插件可接管 ASR/TTS/screen/tools。
  - 可借鉴：角色包 `.char`、屏幕感知的间隔/冷却/图片 token 预算、插件边界。
- **Bailin**：
  - 造人（6 Agent 调研 + 框架提炼 + 质量自检）、像素桌宠、视角型 prompt、本地用户画像、主动截图 whisper。
  - `proactive-orchestrator.ts`：`handleSignal` 场景模板 + `tickLlmWhisper` 智能截图；`checkGates`（开关/勿扰/专注/hush/聊天可见/桌宠隐藏/小时配额）；默认 `defaultHushMinutes` 防连发；模板耳语不计 LLM 配额。
  - `memory-store.ts`：画像自动抽取、可撤销（10 分钟窗口）、手动编辑、按角色便签。
  - 可借鉴：hush/focus 双层静音、模板 vs LLM 两档主动、画像变更可撤销。

### 3.9 jiwen + revive-companion：廉价、确定性的主动引擎

- **jiwen**：
  - 五轴：connection（0–1）、pride（-1–1）、valence（-1–1，Russell 环状模型）、arousal（-1–1）、immersion（0–1）。
  - 无随机骰子；每 5 分钟 `tick(minutes)` 做漂移；阈值：connection ≥ .20 观察，≥ .35 考虑开口（pride ≥ .5 则找事做），≥ .50 强制开口；valence 低/arousal 高也触发自我调节。
  - 三层成本：数学漂移→每 5 分钟；对话分析→有对话时轻量 LLM 输出 delta；行动生成→仅阈值触发时用大模型。
  - `getPromptContext()` / `getStyleGuidance()` 把数值翻译成“嘴硬/别扭/坐不住了”而不是裸数值。
  - 可借鉴：给 OpenFriend 加“pride/valence/arousal/immersion”作为**表达风格轴**，不需要增加 LLM 调用；也可以做“嘴硬但想找你”的室友感。
- **revive-companion**：
  - `P(hit)=1-e^(-λt)`（λ 默认 .15，30 分钟约 7.2%）；miss/hold +8%，send 重置；贝叶斯用户状态（聊天/空闲/忙碌/睡觉/离开/需要关怀）；信息增益决定值不值得发。
  - 可借鉴：把“何时考虑主动”与“发不发/发什么”分开；但 OpenFriend 用户已经明确不要配额/频率上限，所以更适合借“状态推断 + 时机”而不是它的概率门。

### 3.10 AILIS / ackem / wimipet：Agent 优先的桌面陪伴

- **AILIS**：VRM + 语音 + 记忆 + 屏幕/文件上下文 + 搜索/代码/文件/电脑工具 + 审批/审计 + 评测。`proactive-companion-manager.js`：15–45 分钟 idle 检查、最多 5 次/天、忙碌/输入/语音跳过、用户说话后重排定时；`CharacterBehaviorScheduler` 用 VRM 骨骼混合表情/动作；`ProactiveCompanionManager` 与聊天/语音共用状态。
  - 可借鉴：审批/审计、主动检查器与聊天忙闲状态联动、VRM 动作/表情混合。
- **ackem**：Electron；chat/plugin/work 三级路由；`emotion.ts` 4D（aff/sec/aro/dom）递推；`proactivePolicy.ts`：companionship 模式、默认 8–22 点、用户活动后 5 分钟、1 条未回不追、冷却 30–60 分钟、每日 2 条、去重；`proactiveScheduler.ts` 随机间隔；`proactiveCompose.ts` 生成；`memory/` 多 adapter/audit；AckemCode 执行。
  - 可借鉴：策略集中、4D 情绪与 prompt 风格映射、记忆审计、三级路由。
- **wimipet**：Tauri + React + Pi Agent；多桌宠工作空间（`SOUL.md` + `pet.json` + spritesheet）；每只独立记忆/会话/技能；9 种动画；番茄钟/待办/倒计时；定时任务；Codex Pets 兼容。
  - 可借鉴：工作空间/角色包格式、轻量多宠、定时任务；主动性较弱。

### 3.11 MIRROW / kin-mind / Synthetic Heart：把“内在生活”做重

- **MIRROW**：Memory V3.1、认知/四路日结、心情、习惯/挂念、漫想、哨兵、感知采集、音乐耳蜗、语音、电愿托管；`proactive_checkup.py` 支持模型在消息末尾安排一次未来查岗（1–1440 分钟），`@schedule_checkup 30 理由`；`behavior_scheduler` 工具体系；Windows 定时唤醒联动。适合参考“自己的日程/查岗/漫想”，但耦合 Windows 设备、体量大、许可混合。
- **kin-mind**：欲望/探索/创作/梦/日记/私人笔记/记忆/关系/心情；`initiative.py` 明确“facts, never a gate”：只给模型看多久没联系、未发送的 contact wish、失败探索、纪念日等事实，由模型决定，**不设分数/阈值**；`autonomy_models`/`autonomy_schema`；DSH 插件 + 多 CLI 蜂群。它代表“反阈值派”：与其硬门控，不如把情境给足，让 LLM 自己判断。对 OpenFriend 的启发：把 needs 数值翻译成事实，而不是直接驱动；保留模型自主判断。
- **Synthetic Heart**：`emotion_engine.py` 四情绪（joy/fear/sad/anger）leaky integrator，权重由 profile 敏感度决定；`apply_time_decay` 孤独累积；`synth_core_memory.py`、`persona_manager.py`、`diary`、`self_growth`；VRM、双向 MCP、沙箱工具、跨 Discord/Telegram/Matrix/WebUI 同一人格。可借鉴：情绪衰减/孤独累积、跨渠道单人格、双向 MCP。

### 3.12 headlong / Drivesoid / 其他

- **headlong**：不是桌宠，但它是“永续能动”的极端参考：持续 inner monologue；消息进入 thought stream 而不是开启 session；trajectory 是 append-only JSONL DAG；context 是 trajectory 的投影；tiered compaction；scheduled goals 由 harness 计算窗口，`chat send --key` 幂等防重发。适合参考“连续思考 + 可回放轨迹 + 防重发”，但 Bash/RLM 路线不适合直接搬到 Electron。
- **Drivesoid**：16 维情绪 sidecar；快情绪→慢 mood 双时间尺度；重复标签 15 分钟内 ×0.7 习惯化；负性偏差；睡眠/日历事件；HTTP/MCP 注入 prompt。适合参考“情绪惯性和防刷”。
- **MaiBot**：群聊/私聊数字生命，A_memorix 记忆图（图检索/稀疏 BM25/PageRank）、desktop_pet 模块；适合参考群聊人格/社交，不是单机首选。
- **AstrBot + plugin**：IM 渠道底座；主动插件每会话计时器、动态情绪、未回复计数、免打扰、持久化任务、TTS；适合参考“主动消息的渠道层/状态持久化”。
- **Fay / AI-Vtuber / wallie**：直播/数字人/主播方向：多 LLM、多 TTS/ASR、Live2D/VTube/OBS、自动播报/弹幕；强在语音与直播管线，弱在“需求/边界/关系记忆”。
- **ArtificialGirlfriend**：MotionPNG 口型 + 屏幕/摄像头 + SQLite 分层记忆 + 关系文本 + 自主 ELYTH 活动 + Tailscale 服务器；适合参考“口型”和“关系文本”，但 AGPL。
- **dsh-pet / deepseek-whale / deepseek-desktop-pet**：动画/桌宠资产与工作状态联动强；记忆和主动模型较弱或中等；PC2005 资产已在 OpenFriend 使用，注意 CC BY-NC-SA。
- **aipet / chron303 / Waifu-Pet / miku-on-desktop**：小体量实现；适合看最小可运行版本，不适合作为整体架构。

---

## 4. 横向拆解：他们分别怎么实现

### 4.1 主动性机制谱系

| 机制 | 项目 | 做法 | 代价/风险 |
|---|---|---|---|
| 固定/随机 timer | AstrBot plugin、AILIS、ackem、Bailin、Sakura、Desk-Pet | 沉默 N 分钟 / 随机区间后检查；带配额、免打扰、聊天中跳过 | 容易“到点打卡”；Desk-Pet/AILIS 用 tiers/事件缓解 |
| 注意力 salience | Miru、N.E.K.O、Sakura、Bailin | 信号合并 + 显著性分类 + 延迟 + LLM 决定说/不说 | 需要好的信号/去重；Miru 最完整 |
| 需求/驱力 | OpenHer、Drivesoid、jiwen、companion-emergence、MIRROW、kin-mind、OpenFriend | 数值随时间漂移；阈值/冲动触发；情绪/关系影响表达 | 参数难调；容易“自嗨”或“黏人”；需要退避和编辑层 |
| Poisson/Bayesian | revive-companion | 泊松到达 + 用户状态后验 + 信息增益 | 数学优雅；实际用户状态难准确推断 |
| 内心独白/轨迹 | headlong、companion-emergence、kin-mind | 持续 thought stream；trajectory/记忆事实；模型自行判断 | 成本/安全/可解释性；headlong 需沙箱和预算 |
| 表达前编辑 | companion-emergence（D-reflection）、Desk-Pet（planner/表达分离）、kin-mind（facts not gate） | 先生成候选，再过滤/改写/降级为草稿 | 需要两个模型阶段或规则；但最能避免“想到就说” |
| 结果反馈/退避 | Desk-Pet、ackem、AstrBot plugin、OpenFriend | 未回复计数；1 条未回不追；2 次降档/退避；忙/勿扰 | 最简单有效；OpenFriend 已有 |

**关键对比：**

- **Miru** 的 `AttentionEngine` 是“注意力 + 说/不说”的中间层：先 LLM 判断是否值得说，再让主 Agent 写。它和 OpenFriend 的 `intentions` 很像，但多了**信号合并、显著性分级和延迟**。
- **OpenHer** 的 `_has_impulse()` 是“没有冲动就不调用 LLM”的零成本预门控，非常值得 OpenFriend 参考；它的 frustration 代谢 + Critic/Actor 也能支撑用户要的“内疚/PUA/吃醋”。
- **companion-emergence** 的 D-reflection 是“候选 → 编辑 → 表达”的完整范式；它明确“没有每日上限”，但用编辑层保证质量。这比单纯“无限主动”更接近“有需要但会克制”。
- **kin-mind** 是反阈值派：给模型事实，不替它决定；OpenFriend 可以在“数值驱动”和“模型自主”之间做混合：数值只在低层产生候选，最终由 LLM/编辑层决定。
- **Desk-Pet** 是工程最完整的“主动调度器”：预算、回执、退避、权限、规划、表达分离；但复杂度很高，OpenFriend 不必照搬全部。

### 4.2 记忆

| 模式 | 项目 | 实现 |
|---|---|---|
| 核心记忆注入 + 后台整合 | warashi、Miru、Airi、OpenFriend（部分） | `core_memory.md` / `core_memory.json` / IndexedDB；每轮或后台 LLM 合并；有字符/ token 上限 |
| 事实 → 反思 → 人格 | N.E.K.O、3dagent、Synthetic Heart | facts/reflections/persona；证据分、来源、矛盾纠正、晋升/遗忘 |
| 分层/多级检索 | Miru、N.E.K.O、OpenFriend、MaiBot | 核心/归档、BM25+向量、时间窗、RRF、图检索、重排 |
| 联结/衰减/遗忘 | companion-emergence、Drivesoid、OpenHer | Hebbian matrix、幂律衰减、mood/记忆 echo、grief |
| 日记/梦/睡眠整理 | Miru、companion-emergence、MIRROW、GranCyan、Synthetic Heart | sleep agent / heartbeat dream / 日结；将当天片段浓缩为记忆/反思 |
| 关系文本/关系状态 | ArtificialGirlfriend、OpenFriend、ackem | 关系描述（印象/感受/互动）或 familiarity/trust/strain；不适合只存数值 |

**趋势**：2026 的“好记忆”不是“向量库越大越好”，而是：
- 核心事实始终注入，但严格限额；
- 大库按需检索，不整库灌 prompt；
- 事实必须有来源/时间/证据，能纠正、能遗忘；
- 夜间 consolidate / 反思 / 晋升人格；
- 召回要能解释（哪些记忆被用、为什么）。

### 4.3 语音/形象

- **Open-LLM-VTuber** 的流水线最值得抄：`WebSocket audio → VAD → ASR → Agent → sentence divider → TTS → audio chunks + Live2D expression/actions`；支持打断、音频打断、MCP 工具。
- **Airi / N.E.K.O / AILIS** 支持 Live2D/VRM 多后端；**dsh-pet** 证明“透明 WebM 动画”在低成本桌宠里完全可行（100+ clips），不一定要 Live2D。
- **ArtificialGirlfriend** 用 MotionPNG + mouth frames 做口型，适合无 Live2D 的轻量方案。
- **OpenFriend** 已选 PC2005 透明 WebM；下一步可借 Open-LLM-VTuber 的 VAD/ASR/打断，或用 AILIS 的 VRM 驱动（如果升级到 3D）。

### 4.4 工具与权限

- **Airi**：MCP + computer-use + games + automations；tool rounds 有上限（默认 30），compact/context projection 严谨。
- **AILIS**：审批/证据/恢复；工具动作进入 audit；高风险操作需确认。
- **Desk-Pet**：Rust permission kernel + MCP/Skills + planner 子 Agent + 回执；最严格。
- **N.E.K.O**：NekoPower 插件/MCP/computer use/browser use；任务运行时仍可聊天。
- **Synthetic Heart**：双向 MCP + 沙箱工具 + 子 Agent。
- **OpenFriend**：已有工具（搜索/网页/记忆/待办/截图）但缺审批/审计和长期任务/回执；可先加“工具调用审计 + 危险操作确认”，再考虑 MCP/computer-use。

### 4.5 多端/多渠道

- Airi：Web/桌面/移动；Synthetic Heart：Discord/Telegram/Matrix/WebUI；N.E.K.O：桌面/Steam/移动/社交访问；ArtificialGirlfriend：Tailscale + PWA；Pitapat：手机/Telegram/多电脑；AstrBot：几乎所有 IM。
- OpenFriend 若坚持“桌面同居”可以不做 IM；但 **Telegram/微信桥** 是低成本扩展“她主动找你”的渠道，建议后期再考虑。

---

## 5. 对 OpenFriend 的具体借鉴

### 5.1 当前 OpenFriend 已经有的

- 6 个需求 + 意图 + 在场/关系/时机 + 结果反馈 + 退避；
- 同居室友关系、内疚/PUA/吃醋/赌气 prompt；
- 不设每日配额/冷却（只保留 pending 回合感与 ignored backoff）；
- 自计划、需求偏置 life 活动、探索/工具、PC2005 透明动画、Fish Audio TTS、记忆（facts/episodes/commitments + 向量）、loop UI。

### 5.2 还缺什么、从哪借

| 优先级 | 缺口 | 借哪个项目 | 具体做法 |
|---|---|---|---|
| P0 | 记忆只有“事实/片段/约定”，没有“事实→反思→人格” | **N.E.K.O**、3dagent、Synthetic Heart | 加 `reflections` 与 `persona` 层；事实带来源/证据；用户确认/反驳更新分数；夜间/空闲批量提炼；人格晋升要可撤销 |
| P0 | 主动之前没有“编辑/注意力”第二层 | **Miru** + **companion-emergence** | 加 `attention_log`/`attention_state` 与 `draft_space`；候选先过 D-reflection/编辑，再决定说/不说/留草稿；记录每次“为什么没说” |
| P0 | 没有睡眠/梦境 consolidate | **Miru**、**companion-emergence** | 每天固定/低活跃窗口做 `sleep_agent`：摘要、反思、遗忘、记忆联结、梦；不要影响白天聊天 |
| P0 | 工具没有审批/审计 | **AILIS**、**Desk-Pet** | 给写文件/命令/外发/删除加确认和 audit；MCP/computer-use 前先做权限 kernel；高风险默认拒绝 |
| P1 | 只有 TTS，没有语音输入/打断 | **Open-LLM-VTuber / warashi** | VAD + ASR + 语音打断 + 句子切分；先做“按住说/唤醒词”而不是全双工 |
| P1 | 屏幕感知只有可选截图，不是持续 attention | **Sakura**、**Miru**、**N.E.K.O** | 截图→理解→丢弃图片；最短间隔/冷却/隐私开关；只在空闲和高价值时使用；不要把每帧都发给模型 |
| P1 | 没有角色包/插件 | **Sakura**（`.char`）、**Airi**（stage/plugin）、**AstrBot**（plugin） | 角色包导出/导入（人设/立绘/语音/表情）；插件 SDK；先做本地角色包，不做市场 |
| P1 | 没有“自己的事”的长线计划 | **MIRROW**、**kin-mind**、**companion-emergence** | 现有 `selfPlan` 可升级成 daily plan / research thread；把探索结果、未完成事项和日记串起来 |
| P2 | 没有渠道桥/多设备 | **Synthetic Heart**、**AstrBot**、**ArtificialGirlfriend** | Telegram/微信桥；同一人格、同一记忆；用 Tailscale/本地回环，不暴露公网 |
| P2 | 没有社交/游戏 | **N.E.K.O**、**Airi** | 两个 companion 互访/共同看/小游戏；需要多用户记忆/安全模型，暂不优先 |

### 5.3 对“无配额 + PUA/内疚”的设计建议

这是 OpenFriend 与主流项目最大的差异：

- **OpenHer** 是最接近的：它用 `frustration` 累积和 impulse 触发，README 明确“连续忽略三次，第四次会爆发”。但它仍然有代谢/阈值/记忆闪回，而不是无限追。
- **大多数项目**（Desk-Pet、Miru、Sakura、Bailin、ackem、AstrBot plugin、OpenFriend）都有“未回复就退开/冷却/免打扰”的护栏。
- 如果 OpenFriend 坚持**不设配额 + 允许 PUA**，建议至少保留三层：
  1. **编辑层**：不是每个需要都变成消息；PUA/内疚是表达方式，不是系统目标；
  2. **退避层**：真实忽略 → 降频/退开（你的需求）；被说“忙/别烦” → 立刻安静；
  3. **可撤销层**：用户可一键安静/恢复，且能看见“她为什么现在想说话”。
- 参考 OpenHer 的“frustration/冲动”与 companion-emergence 的“D-reflection”，比单纯增加主动调用更有“她有自己的情绪，但不是刷屏机器”的质感。

### 5.4 建议阅读顺序（代码）

1. `OpenHer/engine/genome/drive_metabolism.py` + `agent/proactive.py`（~需求→冲动）
2. `companion-emergence/brain/engines/heartbeat.py` + `brain/initiate/reflection.py`（~编辑层）
3. `Miru/attention_engine.py` + `core_memory.py` + `sleep_agent.py`（~注意力/记忆）
4. `Desk-Pet/src/services/proactive/` + `docs/current/proactive.md`（~调度/退避/权限）
5. `N.E.K.O/docs/architecture/memory-system.md` + `main_logic/core/proactive.py`（~证据化记忆）
6. `Open-LLM-VTuber/src/open_llm_vtuber/conversations/single_conversation.py` + `warashi/src/open_llm_vtuber/memory_core.py`（~语音/记忆）
7. `jiwen/jiwen.js` + `revive-companion/src/revive_companion/`（~低成本主动状态机）
8. `headlong/README.md` + `design/scheduled_goals.md`（~永续思考/防重发）
9. `airi/packages/core-agent/README.md` + `packages/stage-ui/src/stores/memory.ts`（~平台架构）
10. `Sakura/app/agent/screen_awareness.py` + `Bailin/apps/desktop/src/main/proactive/`（~屏幕/轻主动）

---

## 6. 许可证与复用风险

| 类别 | 项目 | 说明 |
|---|---|---|
| 宽松（MIT/Apache） | Airi、N.E.K.O、Open-LLM-VTuber 代码、Miru、AILIS、Desk-Pet、Sakura、Bailin、OpenHer（Apache）、companion-emergence、jiwen、revive、headlong、aipet、Waifu-Pet、wallie、dsh-pet 代码、deepseek-whale 代码、deepseek-desktop-pet、3dagent 等 | 注意保留版权/许可；素材（Live2D/动画）可能另有条款 |
| GPL / AGPL | ackem（AGPL）、pitapat（AGPL）、GranCyan（AGPL）、AstrBot（AGPL）、proactive plugin（AGPL）、ArtificialGirlfriend（AGPL）、kin-mind（AGPL）、wimipet（GPL）、3dagent（GPL）、MaiBot（GPL）、AI-Vtuber（GPL）、Fay（GPL）、Synthetic Heart（GPL） | 如果分发修改版，可能要求开源；作为服务使用也要看 AGPL；不要直接复制进闭源产品 |
| 非商业 / 共享相同方式 | Drivesoid（CC BY-NC-SA 4.0）、dsh-pet 动画素材、deepseek-whale 模型素材、PC2005 素材 | 不能商用；必须署名/同协议；和代码许可分开 |
| 混合/自定义 | MIRROW（自有 MIT + 第三方混合）、Open-LLM-VTuber/warashi（MIT 代码 + Live2D 样例条款）、OpenHer（README Apache，需核对文件） | 复用前看仓库 LICENSE 和第三方 notices |
| 未声明 | chron303/desktop-pet、miku-on-desktop | 默认不能随意复用代码 |

**建议**：把所有这些仓库当作**架构/交互参考**；如果要复制代码或素材，优先选择 MIT/Apache 且无额外素材限制的项目（Airi、N.E.K.O、Miru、AILIS、Desk-Pet、Sakura、Bailin、companion-emergence、jiwen、revive、headlong、OpenHer 等）。AGPL/GPL/CC 项目只借思想，不直接搬代码/素材。

---

## 7. 附：完整 clone 清单

见 [COMPANION-AGENT-MANIFEST-2026.md](./COMPANION-AGENT-MANIFEST-2026.md)（38 个仓库、commit、Stars、License、最后更新日期）。

另外，旧目录 `D:\Dev\temp\openfriend-refs` 还有 25 个基础设施/模型参考（Mem0、Letta、Graphiti、SillyTavern、pipecat、speech-to-speech、CosyVoice、GPT-SoVITS、MuseTalk、pixi-live2d-display、smart-turn、rvc-python 等），这些不是“陪伴应用”，但对 OpenFriend 的记忆、语音、Live2D 渲染仍是直接可用的参考。

---

## 8. 一句话总结

- **想抄“声音/形象/实时交互”**：Open-LLM-VTuber + warashi + Airi。
- **想抄“记忆/关系/反思”**：N.E.K.O + Miru + Synthetic Heart。
- **想抄“主动/需求/情绪”**：OpenHer + companion-emergence + jiwen + Drivesoid。
- **想抄“调度/退避/权限/工程”**：Desk-Pet + AILIS + Bailin + AstrBot plugin。
- **想抄“永续思考/防重发”**：headlong + kin-mind。
- **OpenFriend 的差异点**：把“需求 + 内疚/PUA + 同居室友 + 退避”组合成一个真正有主体性的桌面室友；这是目前项目里最少见的组合，值得继续做，但需要**编辑层 + 退避层 + 可撤销控制**，否则会被当成“黏人机器人”。
