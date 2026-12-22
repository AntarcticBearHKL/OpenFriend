# 免费联网搜索 API 调研

> 调研时间：2026-11。价格与额度会变化，接入前以官方页面为准。

## 先说结论

**OpenChamber 的“免费联网搜索”不是它自己提供的一套免费搜索 API。**

我查了本地 OpenChamber 源码：

- `packages/ui/src/lib/opencode/websearch.ts` 明确写着：OpenChamber 调用的是 **OpenCode 的 `websearch` 工具**；OpenChamber 只负责配置 provider、保存 key、展示搜索结果。
- `packages/web/server/lib/opencode/websearch-config.js` 把选择写入 OpenCode 的 `websearch` 配置。
- OpenCode 的文档说明：`websearch` 使用它托管的 Exa / Parallel MCP 搜索服务，可以无 API key 使用；但这套能力绑定 OpenCode / OpenCode Go provider（或 `OPENCODE_ENABLE_EXA` / `OPENCODE_ENABLE_PARALLEL` 环境变量），不是给任意第三方应用调用的公共 REST API。

所以：**可以借鉴它的架构，但不能把 OpenChamber 当成免费搜索 API 直接接进 OpenFriend。**

---

## 可用的免费/低成本搜索 API

| 服务 | 免费额度（约） | 是否需要 key / 卡 | 类型 | 适合 OpenFriend 的程度 |
|---|---|---|---|---|
| **TinyFish Search** | Search 免费，30 请求/分钟；无月度订阅 | key，无信用卡 | 结构化 JSON 搜索；另有 Fetch | **高**：目前最像“真正免费、可长期调用”的 REST 搜索 |
| **Tavily** | 1,000 credits/月；basic search 1 credit | key，无信用卡 | 面向 LLM 的搜索 + 网页提取 | **最高（首推）**：接入简单、结果适合直接给 LLM、每月够个人使用 |
| **Exa** | $10 credits/月 + 注册一次性 $10；约 1,400–2,500 次搜索 | key，无信用卡 | 语义搜索、内容提取、Answer | **高**：质量好，适合做高质量搜索；额度按金额计算 |
| **Parallel** | REST $5 credits/月（需绑卡）；MCP Search 免费 | REST 需卡；MCP 可无账号 | Agent 搜索 + 提取 | 中：MCP 免费但需要 MCP 客户端；REST 不是完全免卡 |
| **Jina AI Search** | 新 key 一次性 10M tokens；Search 需 key，免费 key 100 RPM | key，无信用卡 | 搜索并返回适合 LLM 的页面内容 | 中：一次性额度，适合短期测试，不适合长期免费 |
| **Brave Search API** | 2026 年 2 月后不再有长期免费额度；约 $5/月 credit，需绑卡 | key + 卡 | 独立网页索引 | 低：不再算免费 |
| **Google Custom Search JSON API** | 100 次/天 | key；服务已关闭新用户，2027-01-01 停止 | Google 结果 | 低：不建议新项目使用 |
| **SearXNG** | 完全免费（自建） | 不需要 key | 元搜索，可聚合 Google/Bing/DDG 等 | 高但需要运维：零 API 费用，最适合本地/隐私优先 |

### 关于 OpenCode / OpenChamber 的免费搜索

OpenCode v2 的内置 websearch 支持：

- Exa
- Firecrawl
- Parallel
- Tavily
- TinyFish

OpenChamber 的设置页可以看到这些 provider；源码注释还说明 built-in provider 有 keyless tier。实际能否“白嫖”，取决于 OpenCode / OpenCode Go 的托管服务和当前策略，不是稳定承诺。

如果 OpenFriend 想要类似体验，建议**自己接一个搜索 provider**，而不是依赖 OpenCode 的内部实现。

---

## 推荐方案

### 方案 A：最快落地（推荐）

**Tavily 免费版作为主搜索。**

- `POST https://api.tavily.com/search`
- `query` + `search_depth: "basic"` + `max_results`（建议 5）
- 返回 title、url、content、score，可直接塞给 DeepSeek。
- 免费 1,000 credits/月；个人桌面陪伴通常足够。
- 需要“最新信息”时，由 LLM 或用户明确触发搜索，不要在每条主动消息里自动搜。

### 方案 B：尽量零成本

**TinyFish Search 作为主搜索，SearXNG 作为兜底/可选。**

- TinyFish：`GET https://api.search.tinyfish.ai?query=...`，`X-API-Key`；免费 30 RPM。
- SearXNG：本地 Docker 运行，开启 `format=json`；不依赖商业额度，但需要自己维护实例。
- 适合“能接受自己跑服务、想避免月额度”的情况。

### 方案 C：质量优先

**Exa 免费 $10/月**，使用 `/search` 的 `fast` 或 `auto`，需要正文时再用 `/contents`。  
Exa 的语义搜索比关键词搜索更适合“帮我查一下最近的……”这类问题。

---

## 接入 OpenFriend 的建议架构

```
设置 → 联网搜索
  ├─ provider: Tavily / TinyFish / Exa / SearXNG / 关闭
  ├─ API Key
  └─ 搜索开关

LLM 需要最新信息
  └─ 调用 search(query)
       ├─ 请求 provider
       ├─ 取 top 5 标题 + URL + 摘要
       └─ 作为工具结果交给 LLM，回答时附来源
```

需要遵守：

1. **用户明确要求或 LLM 判断需要时才搜**，不要每条聊天都搜。
2. 结果做 **缓存**，同一 query 短时间内不重复扣额度。
3. 给 LLM 的上下文只放 top 3–5 条摘要，不要把整页 HTML 塞进去。
4. 回答里保留 **URL 引用**。
5. API key 存在本机，不能出现在日志/API trace 的请求头里。
6. 搜索服务和模型分开：以后换 Tavily/Exa 不影响聊天主流程。

---

## 官方来源

- OpenCode Web Search: https://opencode.ai/v2/docs/websearch
- OpenCode Tools（websearch 的 keyless 说明）: https://opencode.ai/docs/tools
- Tavily credits: https://docs.tavily.com/documentation/api-credits
- Exa pricing: https://exa.ai/docs/admin/pricing
- Parallel free MCP: https://parallel.ai/blog/free-web-search-mcp
- Parallel free credits: https://parallel.ai/blog/free-tier-parallel
- TinyFish free Search/Fetch: https://www.tinyfish.ai/blog/search-and-fetch-are-now-free-for-every-agent-everywhere
- Jina API pricing: https://jina.ai/api-dashboard/pricing
- SearXNG Search API: https://docs.searxng.org/dev/search_api.html
- Google Custom Search JSON API: https://developers.google.com/custom-search/v1/overview

## 最终建议

**先接 Tavily 免费版**，因为它是最低工程量、结果最适合 LLM、每月 1,000 次对个人桌面陪伴够用。  
如果目标是“尽量不依赖月额度”，再加 **TinyFish** 或自建 **SearXNG** 作为 fallback。  
不建议把 OpenChamber/OpenCode 的免费搜索当成公共 API 依赖。
