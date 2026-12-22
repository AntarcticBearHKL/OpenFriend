# RAG 与 Agent Memory 深度研究

> 研究时间：2026-10-31  
> 目标：为 OpenFriend 选择一条可落地、适合 Electron 桌面端、中文陪伴场景的 RAG / 长期记忆路线。

---

## 1. 结论先行

### 不建议直接搬一整套框架进来

OpenFriend 是**单用户、本地优先、中文、数据量小、Electron/Node** 的桌面陪伴应用。当前真正需要的不是“文档 RAG 平台”，而是一个：

**本地、可事务、可检索、可解释、可演进的 Agent Memory Layer。**

最适合的路线是：

1. **SQLite 单文件数据库**替换现在的 JSON 存储。
2. **FTS5 全文检索 + sqlite-vec 向量检索**做混合召回。
3. 保留本地 BGE 向量，增加**实体/标签/时间/重要性**元数据。
4. 记忆写入走**后台抽取 + 合并/失效**，不要每条消息都阻塞对话。
5. 检索用 **RRF / 加权融合 + 轻量重排**，不需要一上来就上 Reranker 服务。
6. 图谱先做**轻量实体-关系图**，不急于引入 Neo4j / Graphiti 全栈。

### 不建议的路线

- **不要为单机应用部署 Chroma Server / Qdrant / Milvus / Neo4j**：运维、端口、打包和崩溃恢复成本过高。
- **不要直接套 Microsoft GraphRAG**：它偏静态文档集的批量实体/社区摘要，索引成本高，项目已进入维护模式。
- **不要把 Mem0 / Zep / Letta 整个服务嵌进 Electron**：它们更适合 Python 服务端或独立 Agent 运行时。
- **不要做“每条消息一次 LLM 抽取 + LLM 图谱更新”**：延迟和 token 成本都会失控。

### 最值得借鉴的实现

- **Mem0**：记忆抽取、去重、更新、混合检索。
- **Graphiti / Zep**：事实有效期、episode 溯源、增量图更新。
- **LangMem**：semantic / episodic / procedural 三类记忆，以及 hot path / background 两种写入方式。
- **MemoryOS**：短期 / 中期 / 长期分层与热度晋升。
- **Memobase**：用户 profile + 事件时间线。
- **sqlite-vec + FTS5**：最适合桌面端的本地混合检索底座。

---

## 2. OpenFriend 当前记忆基线

### 已有能力

- 记忆类型：`facts` / `episodes` / `commitments`
- 本地向量模型：`BAAI/bge-small-zh-v1.5`，Transformers.js
- 向量存储：JSON 中的 `vectors`，值为 base64 Float32
- 检索：
  1. 关键词 Jaccard
  2. 时间衰减
  3. 重要性
  4. 向量余弦相似度重排
- 事实冲突：`validFrom / validTo / supersededBy`
- 日记：按日生成，独立于记忆
- 图谱：已有的「概念云图」用标签和向量相似度构建轻量关系

### 当前短板

- 没有数据库：JSON 全量读写，规模变大后会变慢。
- 没有真正的 FTS 索引与 ANN 索引。
- `vectors` 可能与已删除/过期记忆不同步。
- 没有实体表、关系表和时间边。
- 记忆抽取、合并、遗忘都在同步路径附近，缺少后台队列。
- 没有记忆质量评估（recall@k、时间正确性、冲突率）。

---

## 3. RAG 技术谱系

### 3.1 四代 RAG

| 阶段 | 核心做法 | 优点 | 局限 |
|---|---|---|---|
| Naive RAG | 文档切块 → embedding → top-k → LLM | 简单、快 | 召回脆弱，忽略结构、时间和关系 |
| Advanced RAG | 查询改写、HyDE、混合检索、rerank、上下文压缩 | 质量明显提升 | 组件多，调参复杂 |
| Modular RAG | 检索、路由、记忆、工具、生成模块化 | 可组合、可替换 | 需要工程化编排 |
| GraphRAG | 实体/关系图、社区摘要、图遍历 | 多跳、全局总结强 | 索引昂贵、更新复杂 |
| Agentic RAG | Agent 规划、工具调用、反思、多轮检索 | 复杂任务适应性强 | 延迟、成本、不可控性高 |

### 3.2 检索链路的关键组件

1. **切分**：文档按标题/段落/语义切分；Agent memory 则应按“事实/事件/会话”切分。
2. **索引**：dense embedding、BM25/FTS、实体/标签、图关系。
3. **查询理解**：多查询、HyDE、过滤条件、时间解析。
4. **召回**：向量 top-k、BM25、元数据过滤、图遍历。
5. **融合**：加权分数或 RRF（Reciprocal Rank Fusion）。
6. **重排**：cross-encoder / BGE reranker。
7. **上下文组装**：去重、时间排序、来源引用、token 预算。
8. **评估**：召回、答案正确性、时间正确性、延迟、token 成本。

### 3.3 对 OpenFriend 的启示

OpenFriend 不是“文档问答”，而是“陪伴型 Agent Memory”：

- 记忆单元应该小：一条事实、一段事件、一项约定。
- 时间非常重要：用户偏好会变化，旧事实不能和当前事实等权。
- 来源很重要：来自聊天、日记、屏幕摘要还是手动添加。
- 图谱不需要一开始很大：标签/实体 + 少量语义边就能产生可解释的关系云图。
- 对话主路径不能被记忆写入阻塞。

---

## 4. 开源 RAG 框架对比

| 项目 | 定位 | 强项 | 代价 / 局限 | 适合 OpenFriend？ |
|---|---|---|---|---|
| **LlamaIndex** | 数据/索引/RAG/Agent 工具包 | 300+ 集成，索引、检索、评估齐全 | 面广但重，Python 生态 | 借鉴接口与评估，不直接嵌入 |
| **Haystack** | 生产级 RAG/Agent 编排 | Pipeline 清晰、可观测、组件化 | Python 服务，组件较多 | 借鉴 pipeline 设计 |
| **RAGFlow** | 自托管端到端 RAG 平台 | DeepDoc 解析、模板切分、Agentic Retrieval、引用 | Docker + 数据库/搜索栈，资源重 | 不适合桌面端内嵌 |
| **LightRAG** | 轻量图 RAG | 双层图/向量检索、增量更新、Postgres/Neo4j 等后端 | Python；默认存储不适合生产 | 借鉴图检索与增量更新 |
| **Microsoft GraphRAG** | 静态文档图谱分析 | 实体/社区摘要、全局问题 | 批量索引昂贵、更新弱、维护模式 | 不作为主路线 |
| **LangChain** | LLM 编排框架 | 生态大、集成多 | 抽象层多，不是记忆系统 | 仅借鉴概念 |
| **Dify / Pathway / txtai** | 平台/数据流/多模态检索 | 各有强项 | 平台化、部署成本 | 非首选 |

### 重点结论

- **LlamaIndex** 更像“RAG 工具箱”，适合验证不同索引/评估方案，但不适合作为 Electron 本地运行时。
- **Haystack** 的“显式 pipeline + 可观测组件”值得借鉴。
- **RAGFlow** 适合企业文档知识库，不适合单机陪伴应用。
- **LightRAG** 是 GraphRAG 的更轻替代，但仍是 Python 服务；其“局部/全局/混合检索”思想可以借鉴。
- **GraphRAG** 的批量社区摘要成本高，和 OpenFriend 的持续增量记忆不匹配。

---

## 5. 向量存储 / 检索底座对比

| 方案 | 形态 | 混合检索 | 事务/关系数据 | 运维 | 桌面端适配 |
|---|---|---|---|---|---|
| **SQLite + FTS5 + sqlite-vec** | 单文件嵌入 | 原生 FTS5 + 向量，可 RRF | 完整 SQL/事务 | 无服务 | ★★★★★ |
| **LanceDB** | 嵌入式列式 | 向量 + 全文 + SQL | 较弱 | 无服务 | ★★★★ |
| **Chroma** | 嵌入式/服务 | 向量 + 元数据；新版有 hybrid | 弱 | 低 | ★★★ |
| **FAISS** | 向量库 | 只做 ANN | 无元数据/事务 | 无 | ★★（需自己补） |
| **pgvector** | Postgres 扩展 | Postgres FTS + 向量 | 强 | 需 Postgres | ★★ |
| **Qdrant** | 专用向量服务 | 稀疏/稠密、过滤 | 中等 | Docker/服务 | ★★ |
| **Milvus** | 分布式向量库 | 强 | 依赖外部组件 | 重 | ★ |
| **Weaviate** | 向量数据库 | 内置 hybrid | 中等 | 服务 | ★★ |
| **OpenSearch/Elasticsearch** | 搜索平台 | BM25 + kNN | 强 | 重 | ★ |

### 推荐：SQLite + FTS5 + sqlite-vec

原因：

- Electron 主进程直接打开一个 `.db` 文件，无需端口。
- 记忆、标签、向量、边、时间字段可以在同一个事务里更新。
- FTS5 做中文/英文关键词检索；sqlite-vec 做向量 KNN。
- 可以用 RRF 融合两个排序，天然适合“关键词必须命中 + 语义泛化”的混合需求。
- 数据可以单文件备份，符合本地优先。

注意：

- `sqlite-vec` 目前仍是 pre-v1，升级要锁版本。
- Electron 的 Node ABI 与 native SQLite 扩展需要一起打包/rebuild。
- 如果 native 扩展打包困难，备选 **LanceDB TypeScript SDK**（嵌入式、向量+全文+SQL），但关系型事务能力弱一些。

---

## 6. Agent Memory 方案对比

| 方案 | 记忆表示 | 写入/更新 | 检索 | 时间/溯源 | 基础设施 | 适配度 |
|---|---|---|---|---|---|---|
| **Mem0** | 扁平记忆 + 可选图 | LLM 抽取；v2 有 ADD/UPDATE/DELETE，2026 v3 转向 add-only | 语义 + BM25 + 实体 + 时间 | 中 | Python/TS + 向量库 | 高（借鉴） |
| **Graphiti / Zep** | 时序知识图谱 | episode 增量抽取实体/事实；自动失效旧事实 | 语义 + BM25 + 图遍历 | 强，双时间 | Python + Neo4j/FalkorDB/Neptune | 中（重量） |
| **Letta / MemGPT** | 分层记忆、可自编辑 | Agent 自己管理 memory blocks | 由 Agent 工具/运行时决定 | 中 | Agent server/runtime | 低（过重） |
| **Cognee** | 图 + 向量 + 数据管道 | ECL/remember/recall/improve/forget；本地小模型可选 | 图/向量/混合 | 中 | Python/TS + 图存储 | 中 |
| **LangMem** | semantic / episodic / procedural | Memory Manager 抽取、合并、更新；hot/background | LangGraph store 语义/元数据 | 中 | Python + LangGraph | 高（设计参考） |
| **MemoryOS** | 短期/中期/长期分层 | FIFO、热度晋升、profile 更新 | 多层检索 | 中 | Python/MCP | 中（研究参考） |
| **Memobase** | 用户 profile + 事件时间线 | 批量处理对话 blob | profile/event/context API | 强（事件） | FastAPI + Postgres/Redis | 中（服务端） |
| **Supermemory 等** | 托管记忆 API | 平台抽取 | 语义/图谱 | 视产品 | SaaS | 低（隐私/依赖） |

### 各方案的具体处理方式

#### Mem0

- 从对话中抽取“值得记住的事实”。
- 与已有记忆比对，做新增/更新/删除/忽略（v3 改为 add-only，强调积累与多信号检索）。
- 支持 user / session / agent 多级作用域。
- 检索不是只看向量：语义、BM25、实体匹配融合，并加入时间推理。
- 优点：工程成熟、Python/TS 都有 SDK、可直接借鉴其记忆 schema 和抽取 prompt。
- 缺点：默认依赖 LLM 做抽取；完整平台偏服务化。

#### Graphiti / Zep

- 把每条输入当作 episode，抽取实体与事实三元组。
- 事实带 `valid_from / valid_to`，新事实使旧事实失效但不删除。
- 图、向量、BM25 同时检索，再做图距离/重排。
- 优点：时间、冲突、来源追踪最完整。
- 缺点：需要图数据库；Python；全量部署对桌面应用太重。
- 适合借鉴：**bi-temporal 边、episode 溯源、事实失效**。

#### Letta（MemGPT）

- 把上下文分成不同层级，Agent 可以主动读写、压缩、迁移记忆。
- 更像“有状态 Agent 运行时”，不是单纯记忆库。
- 对 OpenFriend 启发：**工作记忆与长期记忆分离，Agent 可决定是否写入**；但不必引入整个运行时。

#### Cognee

- 通过 `remember / recall / improve / forget` 管理长期记忆。
- 图 + 向量 + 关系数据；可本地 GLiNER 抽取，也可接 LLM。
- 适合企业“Company Brain”，对单机桌面偏重。

#### LangMem

- 明确区分：
  - semantic：事实、偏好、profile
  - episodic：过去经历/对话摘要
  - procedural：行为规则、人格
- 写入分为 hot path 与 background：关键事实即时写，模式总结后台做。
- 存储不绑定数据库，适合借鉴为 OpenFriend 的记忆类型设计。

#### MemoryOS

- 短期（最近对话）→ 中期（按对话链合并、热度）→ 长期（用户 profile / 知识）。
- 用“热度”决定哪些中期记忆进入长期。
- 适合借鉴：**分层、晋升、遗忘**，但不必照搬其 Python 实现。

#### Memobase

- 以用户 profile 和事件时间线为中心。
- 批量处理对话，context API 直接生成可注入 prompt 的记忆文本。
- 低延迟、偏用户画像，而不是通用文档 RAG。

---

## 7. 推荐的 OpenFriend 记忆架构

### 7.1 分层

```text
Working Memory
  最近 12-20 条消息 / 当前任务 / 当前屏幕摘要

Episodic Memory
  一次对话/一天中的事件、情绪、共同经历
  带时间戳、来源、参与者、重要性

Semantic Memory
  用户事实、偏好、关系、长期 profile
  带 validFrom / validTo / supersededBy

Procedural Memory
  人格、语气、边界、行为规则
  仍是 prompt/persona 文件

Graph Memory
  实体、概念、标签、事实之间的边
  用于关系云图、多跳回忆、主题聚合
```

### 7.2 SQLite 表建议

```sql
CREATE TABLE memories (
  id TEXT PRIMARY KEY,
  type TEXT NOT NULL,              -- fact / episode / commitment
  text TEXT NOT NULL,
  importance INTEGER DEFAULT 2,
  source TEXT,
  session_id TEXT,
  created_at INTEGER NOT NULL,
  valid_from INTEGER,
  valid_to INTEGER,
  superseded_by TEXT,
  metadata_json TEXT
);

CREATE TABLE memory_tags (
  memory_id TEXT NOT NULL,
  tag TEXT NOT NULL,
  PRIMARY KEY (memory_id, tag)
);

CREATE TABLE memory_edges (
  id TEXT PRIMARY KEY,
  source_id TEXT NOT NULL,
  target_id TEXT NOT NULL,
  kind TEXT NOT NULL,              -- entity / tag / semantic / temporal
  weight REAL DEFAULT 0.5,
  valid_from INTEGER,
  valid_to INTEGER,
  metadata_json TEXT
);

CREATE VIRTUAL TABLE memory_fts USING fts5(
  text,
  content='memories',
  content_rowid='rowid'
);

CREATE VIRTUAL TABLE memory_vectors USING vec0(
  memory_rowid INTEGER PRIMARY KEY,
  embedding FLOAT[512]
);
```

> 实际落地时把 TEXT 主键与 SQLite rowid 做映射；`sqlite-vec` 使用 rowid 更方便。

### 7.3 写入流程

```text
用户消息
  → 立即写入 messages / episodes（事务）
  → 立即返回聊天，不等待 LLM 抽取

后台（每 N 轮 / 空闲 / 对话结束）
  → DeepSeek 结构化抽取 facts / entities / tags
  → 与已有记忆比对：ADD / MERGE / INVALIDATE / SKIP
  → 写入 memories / tags / edges / vectors
  → 旧事实设置 valid_to，不物理删除
  → 生成 1-3 条摘要（episode/profile）
```

原则：

- **热路径只写入原始事件**，不阻塞回复。
- **LLM 抽取放后台**，失败可重试。
- 每条事实必须有来源、时间、置信度。
- 冲突优先失效旧事实，而不是覆盖。

### 7.4 检索流程

```text
query = 当前用户消息 + 最近对话摘要 + 屏幕摘要
  → FTS5 top 24
  → sqlite-vec top 24
  → entity/tag 过滤与加权
  → RRF 融合
  → recency + importance + source 权重
  → top 6 注入 prompt
  → 可选：BGE reranker 只对 top 20 重排
```

推荐初始评分：

```text
final = RRF(fts_rank, vec_rank)
      + 0.15 * entity_match
      + 0.10 * recency
      + 0.05 * importance
```

不要只用向量相似度：桌面陪伴里，“用户明确说过的事实”和“最近发生的事”往往比语义相近的旧片段更重要。

### 7.5 图谱

- 第一版：标签/实体 + 语义/关键词边；即当前「概念云图」。
- 第二版：把 `memory_edges` 持久化，增加 `valid_from / valid_to`。
- 第三版：如果需要多跳查询，再考虑递归 CTE 或嵌入式图存储。
- 不建议为了图谱引入 Neo4j，除非要支持多用户/远程服务。

---

## 8. 分阶段落地

### Phase 1：JSON → SQLite（最优先）

- 引入 `better-sqlite3` 或 Electron 当前 Node 版本的 `node:sqlite`。
- 建 `memories / tags / fts / vectors`。
- 保持现有 JSON 作为导出/备份格式。
- 先不改记忆算法，只替换存储层，确保数据迁移可回滚。

### Phase 2：混合检索

- FTS5 + sqlite-vec；用 RRF 合并。
- 对 `valid_to IS NULL` 过滤。
- 加 entity/tag/recency/importance 权重。
- 建立评估集：20-50 条真实问题，计算 recall@k、MRR、时间正确率。

### Phase 3：后台记忆整理

- 每 6-10 轮或对话结束触发一次抽取。
- 使用 DeepSeek JSON 输出：`facts / entities / tags / conflicts / summary`。
- 去重、失效、合并。
- 加入失败重试和幂等 ID，避免重复记忆。

### Phase 4：图谱与时间

- 写入 `memory_edges`，增加事实有效期。
- 云图从静态关系升级为时间过滤图。
- 只在确实需要多跳/全局问题时考虑 GraphRAG / LightRAG 模式。

---

## 9. 评估指标

- **Retrieval**：Recall@5/10、MRR、nDCG
- **Temporal**：当前事实正确率、过期事实误召回率
- **Memory quality**：重复率、冲突残留率、无来源记忆比例
- **Agent**：回答正确性、引用准确率、跨会话一致性
- **Cost**：每次对话 embedding/LLM token、后台整理 token
- **Latency**：聊天首 token、记忆检索耗时、后台任务耗时

推荐小规模自建测试集：

- 20 条“用户偏好”问题
- 20 条“过去事件”问题
- 10 条“偏好已变化”问题
- 10 条“应拒绝旧事实”问题
- 10 条“无记忆时应承认不知道”问题

---

## 10. 结论

对 OpenFriend，最佳方案不是选一个现成“大而全”的 Agent Memory 平台，而是：

> **SQLite + FTS5 + sqlite-vec + 轻量实体/时间图 + 后台 LLM 记忆整理。**

这套方案：

- 完全本地，适合 Electron；
- 单文件、可备份、可检查；
- 比 JSON 更可靠，支持事务和索引；
- 比 Chroma/Qdrant/Neo4j 更轻；
- 借鉴 Mem0 的抽取、Graphiti 的时间边、LangMem 的记忆分类、MemoryOS 的分层；
- 与现有 BGE 向量、概念云图和 DeepSeek 完全兼容。

---

## 11. 参考来源

### RAG / GraphRAG

- LlamaIndex: <https://github.com/run-llama/llama_index>
- Haystack: <https://github.com/deepset-ai/haystack>
- RAGFlow: <https://github.com/infiniflow/ragflow>
- LightRAG: <https://github.com/HKUDS/LightRAG>
- Microsoft GraphRAG: <https://github.com/microsoft/graphrag>
- Agentic RAG Survey: <https://arxiv.org/abs/2501.09136>

### 向量 / 本地检索

- sqlite-vec: <https://github.com/asg017/sqlite-vec>
- SQLite FTS5 + sqlite-vec hybrid: <https://alexgarcia.xyz/blog/2024/sqlite-vec-hybrid-search/index.html>
- LanceDB: <https://github.com/lancedb/lancedb>
- Chroma: <https://github.com/chroma-core/chroma>
- pgvector: <https://github.com/pgvector/pgvector>

### Agent Memory

- Mem0: <https://github.com/mem0ai/mem0>
- Graphiti: <https://github.com/getzep/graphiti>
- Letta: <https://github.com/letta-ai/letta>
- Cognee: <https://github.com/topoteretes/cognee>
- LangMem concepts: <https://langchain-ai.github.io/langmem/concepts/conceptual_guide/>
- MemoryOS: <https://github.com/BAI-LAB/MemoryOS>
- Memobase: <https://github.com/memodb-io/memobase>
