# OpenFriend 永续认知循环设计

> 需求驱动、主动互动的完整设计见 [NEEDS-PROACTIVE-DESIGN.md](NEEDS-PROACTIVE-DESIGN.md)。本文保留早期认知循环的底层结构说明。

> 目标：让 companion 永远处在一个可观察的循环里；心跳便宜、持续，LLM 调用由显著性驱动，不做硬预算。
>
> 核心原则：**循环是调度器，LLM 是稀缺资源，不是心跳本身。**

---

## 1. 双速循环

```text
Fast Loop（1 Hz / 1 秒）
  SENSE → APPRAISE → DELIBERATE → ACT/IDLE → REST
  几乎全部本地计算，不调用 LLM
  负责：感知、显著性、是否值得想、状态更新、UI 心跳

Slow Loop（高显著性 / 事件触发；同一状态 5 分钟内不重复）
  LLM_REFLECT
  只在 salience 高、没有重复、且用户不在聊天时调用
  负责：真正的“反思/内心独白/意图生成”
```

用户看到的是 fast loop 一直在转；真正花钱的是 slow loop，次数很少。

---

## 2. 状态机

```text
        ┌──────────────┐
        │    SENSE     │  读时间、活动、上下文、情绪、消息、队列
        └──────┬───────┘
               ↓
        ┌──────────────┐
        │   APPRAISE   │  算 salience（0–1）
        └──────┬───────┘
               ↓
        ┌──────────────┐
        │  DELIBERATE  │  值得想吗？重复吗？用户在忙吗？
        └───┬──────┬───┘
            │      │
      salience 低  salience 高 + 值得想
            │      │
            ↓      ↓
     LOCAL_THOUGHT  LLM_REFLECT
            │      │
            └──┬───┘
               ↓
        ┌──────────────┐
        │     ACT      │  存内心想法 / 说话 / 记忆 / 什么都不做
        └──────┬───────┘
               ↓
        ┌──────────────┐
        │   REFLECT    │  更新 loop 状态、下次可反思时间
        └──────┬───────┘
               ↓
            REST（等到下一个 tick）
```

### 各阶段做什么

| 阶段 | 频率 | 是否调 LLM | 内容 |
|---|---|---|---|
| SENSE | 1 Hz | 否 | 时间、前台窗口、idle、心情、能量、最近消息、未完成目标 |
| APPRAISE | 1 Hz | 否 | 规则打分：新事件、用户活跃、孤独、未完成想法、距上次反思 |
| DELIBERATE | 1 Hz | 否 | 判断是否值得调用 LLM；检查去重/冷却/忙闲 |
| LOCAL_THOUGHT | 10–30 秒 | 否 | 模板 + 状态生成一句“内心想法” |
| LLM_REFLECT | 高显著性或手动触发 | 是 | 小而短的反思，输出 JSON |
| ACT | 事件时 | 否 | 存想法、决定是否说出口、写记忆 |
| REFLECT | 事件后 | 否 | 更新计数、下次时间、错误退避 |

---

## 3. 显著性（salience）怎么算

不要用 LLM 判断“要不要想”，用规则：

```text
salience =
  0.30 * 用户相关（新消息 / 刚回来 / 主动开口）
+ 0.20 * 情境变化（窗口类别变化 / 离开 / 回来）
+ 0.15 * 情绪波动（mood / energy 变化）
+ 0.15 * 未完成想法（上次想法没落地）
+ 0.10 * 时间（很久没反思 / 深夜 / 早晨）
+ 0.10 * 记忆触发（重要日期 / 约定 / 冲突）
```

阈值建议：

- `< 0.45`：只更新状态，不产生想法。
- `0.45–0.65`：生成一条本地想法，不调 LLM。
- `> 0.65`：如果没有重复、用户不在聊天，进入 LLM_REFLECT。
- `> 0.85`：高优先级，可打断本地节奏（但仍不打断用户聊天）。

去重：把 `(活动, 上下文类别, 情绪桶, 最近消息 id, 待办 id)` 做 hash；相同 hash 在 10 分钟内不重复反思。

---

## 4. 自由思考与防重入

不做用户可设置的预算上限。是否调用 LLM，由 **salience + 去重 + 忙闲** 决定。

### 防重入规则

- 用户聊天时循环让路；
- 同一状态 hash 在 5 分钟内不重复反思；
- 两次反思至少隔 15 秒（这是防刷屏，不是预算）；
- 同一时刻只允许一个 LLM 调用；
- 失败后退避，连续 3 次失败暂停 LLM 反思 30 分钟；
- 没有 API Key 或调用失败时，退化为本地想法，不伪造 LLM。

### 为什么不做预算

用户希望“自由思考”。硬预算会让它在高显著性时刻反而不说话。用显著性 + 去重，既保留自由度，又不会每 tick 都调用。

## 5. 本地想法生成（不花钱）

本地想法不是“假 LLM”，而是**状态描述 + 模板**，UI 明确标记 `local`：

```text
“他在写代码，已经 42 分钟没换窗口了。”
“我有点困，但还想再等一会儿。”
“现在很安静。他可能在想事情。”
“上次他说面试紧张，不知道后来怎么样。”
```

输入：活动、idle、时间、mood、energy、最近消息、未完成记忆/约定。
输出：一句 20–50 字的中文，不调用 LLM。

这样即使 LLM 不可用，循环仍然“活着”。

---

## 6. 可见反馈

### 6.1 控制台（最快）

```text
[loop] #000123 SENSE   activity=coding idle=42s
[loop] #000123 APPRAISE salience=0.72 reason=context_change
[loop] #000123 LLM     reflect ok 182tok 1.2s trigger=timeSinceReflect
[loop] #000123 ACT     thought="他卡在这行很久了。" speak=false
[loop] #000124 IDLE    nextLLM=04:12
```

启动参数：`--loop-debug` 打印每个 tick；默认只在阶段变化/LLM 调用时打印。

### 6.2 「循环」页面

新增一个面板页 `data-page="loop"`，不叫设置，不改现有设置页。

```text
循环
● RUNNING   tick 12,430   uptime 3h 27m   phase APPRAISE
上次反思 2m 前 · 上次本地想法 18s 前 · LLM 调用 6 次

[暂停] [单步] [强制反思]

时间线
12:03:04  SENSE     前台 Code · idle 42s
12:03:04  APPRAISE  salience 0.72 · context_change
12:03:05  LLM       反思 1 次 · 182 tokens · 1.2s
12:03:06  ACT       内心想法：“他卡在这行很久了。” · speak=false
12:03:20  IDLE      本地想法：“我先安静一会儿。”
12:03:30  SKIP      同一状态 · 不重复反思
```

每行字段：时间、阶段、salience、来源（local/llm）、想法、动作、token、延迟。
筛选：全部 / 只看 LLM / 只看想法 / 只看错误。

### 6.3 指标卡

- `ticks`：心跳次数；
- `llmCalls`：后台 LLM 次数；
- `skipped`：因去重/忙跳过；
- `localThoughts`：本地想法数；
- `avgTickMs`：tick 平均耗时；
- `lastError`：最近错误；

### 6.4 桌宠反馈

- `DELIBERATE` 时显示一个很小的三点“思考中”状态；
- `ACT` 且 `speak=true` 时才气泡说话；
- `speak=false` 只进「循环」页，不污染聊天；
- 不要每个 tick 都闪，节流到 5 秒一次。

---

## 7. 数据与事件

### `loop:state`

```json
{
  "running": true,
  "paused": false,
  "tick": 12430,
  "startedAt": 1760000000000,
  "phase": "APPRAISE",
  "uptimeMs": 12430000,
  "nextLlmAt": 1760003600000,
  "lastThought": { "text": "他卡在这行很久了。", "source": "llm", "at": 1760000000000 },
  "metrics": { "llmCalls": 2, "skipped": 8, "localThoughts": 41, "avgTickMs": 3 }
}
```

### `loop:event`

```json
{
  "id": "loop_...",
  "at": 1760000000000,
  "tick": 12430,
  "phase": "LLM_REFLECT",
  "salience": 0.72,
  "source": "llm",
  "thought": "他卡在这行很久了。",
  "action": "none",
  "speak": false,
  "llm": { "called": true, "tokens": 182, "latencyMs": 1200 },
  "error": null
}
```

事件只保留最近 200 条在内存，最近 1000 条可落盘（可选）。

---

## 8. LLM 反思输出

严格 JSON，小 token：

```json
{
  "thought": "一句 20–50 字的内心想法",
  "salience": 0.72,
  "intent": "none | observe | speak | remember | wait",
  "speak": false,
  "memory": null
}
```

约束：

- 只输出 JSON；
- 不写长段分析；
- 不重复最近 5 条想法；
- 没有明确依据时不要编造情绪/事件；
- `speak=true` 只在用户明显空闲、且内容值得打断时。

---

## 9. 代码结构

```text
src/main/loop.js          新增：CognitiveLoop
src/main/loop-prompt.js   新增：反思 prompt + JSON 解析
src/main/index.js         实例化、启动、停止、IPC
src/preload/index.js      暴露 loop:state / loop:event / loop:control
src/main/store.js         loop 持久化字段
src/renderer/panel/index.html  新增「循环」tab + page
src/renderer/panel/panel.js    渲染时间线/指标/控制
```

### 伪代码

```js
class CognitiveLoop {
  constructor({ companion, store, emit, intervalMs = 1000 }) {
    this.companion = companion;
    this.store = store;
    this.emit = emit;
    this.intervalMs = intervalMs;
    this.running = false;
    this.paused = false;
    this.tick = 0;
    this.events = [];
  }

  start() {
    if (this.running) return;
    this.running = true;
    this.schedule(0);
  }

  schedule(delay = this.intervalMs) {
    this.timer = setTimeout(() => this.runOnce(), delay);
    if (this.timer.unref) this.timer.unref();
  }

  async runOnce() {
    if (!this.running) return;
    const started = Date.now();
    try {
      if (!this.paused && !this.companion.busy) {
        const percept = this.sense();
        const appraisal = this.appraise(percept);
        this.record({ phase: 'APPRAISE', ...appraisal });
        if (appraisal.salience >= 0.65 && this.canReflect(percept)) {
          const thought = await this.reflect(percept, appraisal);
          this.act(thought);
        } else if (appraisal.salience >= 0.45) {
          this.localThought(percept);
        } else {
          this.record({ phase: 'IDLE', salience: appraisal.salience });
        }
      }
    } catch (error) {
      this.record({ phase: 'ERROR', error: error.message });
    } finally {
      this.tick += 1;
      this.emitState();
      this.schedule(Math.max(0, this.intervalMs - (Date.now() - started)));
    }
  }
}
```

---

## 10. 分阶段落地

### Phase 1：先看见它转（不调 LLM）

- `loop.js` 心跳 1 Hz；
- SENSE/APPRAISE/IDLE 事件；
- 控制台日志 + 「循环」页时间线；
- 暂停/继续/单步；
- 不显示预算，只显示 tick/阶段/评分。

验收：打开循环页，能看到 tick 增长、阶段变化、时间线滚动；LLM 调用为 0。

### Phase 2：本地想法

- 模板 + 状态生成 `local` 想法；
- 每 10–30 秒一条；
- 不写聊天记录，只进循环页；
- 去重。

验收：不花 token，但循环页每半分钟出现一句“她在想什么”。

### Phase 3：自由 LLM 反思

- 无预算；显著性 + 去重 + 防重入；
- 高 salience 才调用；
- 输出 JSON；
- 失败退避；
- `speak=false` 默认，只有明确值得才说。

验收：高显著性时才调用；循环页能看到每次 token/延迟/触发原因。

### Phase 4：动作与记忆

- `remember` 写入记忆；
- `speak` 走气泡；
- `wait` 什么也不做；
- 指标与错误面板。

---

## 11. 关键约束

- **永不并发 LLM**：聊天优先；loop 在 `companion.busy` 时让路。
- **永不无限重试**：失败退避，3 次暂停 30 分钟。
- **永不无界存储**：事件环形缓冲 200/1000。
- **永不伪造 LLM 结果**：本地想法标记 `local`。
- **永不默认说话**：inner thought 默认不打断用户。
- **可暂停/单步**：调试和用户体验都需要。

---

## 12. 一句话

> 让循环一直转，但让 LLM 很少开口。
>
> 1 Hz 心跳负责“活着”，高显著性时的反思负责“她在想”；「循环」页负责让你看见两者。
