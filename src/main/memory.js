'use strict';

const { clamp, jaccard, uid, dateTimeLabel } = require('./util');
const { EmbeddingService } = require('./embedding');
const cosine = EmbeddingService.cosine;

const LIMITS = {
  facts: 300,
  episodes: 300,
  commitments: 120
};

function normalizeText(text) {
  return String(text || '')
    .replace(/\s+/g, ' ')
    .replace(/[“”"'`]/g, '')
    .trim()
    .slice(0, 500);
}

function tokens(text) {
  const lower = String(text || '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
  if (!lower) return [];
  const out = new Set();
  for (const part of lower.split(/\s+/)) {
    if (/[\u3400-\u9fff]/.test(part)) {
      if (part.length <= 8) out.add(part);
      for (let i = 0; i < part.length - 1; i++) out.add(part.slice(i, i + 2));
    } else if (part.length > 1) {
      out.add(part);
    }
  }
  return [...out];
}

function listOf(store, type) {
  const key = type === 'fact' ? 'facts' : type === 'commitment' ? 'commitments' : 'episodes';
  return store.data.memories[key];
}

function prefixOf(text) {
  const match = String(text || '').match(/^(用户(?:很|最|超)?(?:喜欢|不喜欢|讨厌|叫|的生日是|在做|养了))/);
  return match ? match[1] : '';
}

function objectTokens(text) {
  return tokens(String(text || '').replace(/^用户(?:很|最|超)?(?:喜欢|不喜欢|讨厌|叫|的生日是|在做|养了)/, ''));
}

function invalidateConflicts(store, item) {
  if (item.type !== 'fact') return;
  const newPrefix = prefixOf(item.text);
  const newObj = objectTokens(item.text);
  for (const old of store.data.memories.facts) {
    if (!old || old.id === item.id || old.validTo) continue;
    const oldPrefix = prefixOf(old.text);
    const samePrefix = newPrefix && oldPrefix && newPrefix === oldPrefix;
    const opposite = newPrefix && oldPrefix &&
      ((newPrefix.includes('不喜欢') && oldPrefix.includes('喜欢') && !oldPrefix.includes('不喜欢')) ||
       (oldPrefix.includes('不喜欢') && newPrefix.includes('喜欢') && !newPrefix.includes('不喜欢')));
    const overlap = jaccard(newObj, objectTokens(old.text));
    if ((samePrefix && overlap > 0.35) || (opposite && overlap > 0.4)) {
      old.validTo = item.ts;
      old.supersededBy = item.id;
    }
  }
}

function addMemory(store, input = {}) {
  const type = ['fact', 'episode', 'commitment'].includes(input.type) ? input.type : 'episode';
  const text = normalizeText(input.text);
  if (!text) return null;
  const list = listOf(store, type);
  const tokenSet = tokens(text);
  for (const existing of list) {
    if (jaccard(tokenSet, tokens(existing.text)) > 0.82) return existing;
  }
  const item = {
    id: uid('mem_'),
    type,
    text,
    importance: clamp(input.importance ?? 2, 1, 5),
    tags: Array.isArray(input.tags) ? input.tags.slice(0, 8) : [],
    source: input.source || 'chat',
    ts: input.ts || Date.now(),
    validFrom: input.validFrom || input.ts || Date.now(),
    validTo: null,
    supersededBy: null,
    done: Boolean(input.done)
  };
  invalidateConflicts(store, item);
  list.push(item);
  const key = type === 'fact' ? 'facts' : type === 'commitment' ? 'commitments' : 'episodes';
  store.data.memories[key] = list.slice(-LIMITS[key]);
  if (!store.data.vectors) store.data.vectors = {};
  return item;
}

function retrieve(store, query, limit = 6) {
  const q = tokens(query);
  const now = Date.now();
  const all = [
    ...store.data.memories.facts.map((m) => ({ ...m, kind: 'fact' })),
    ...store.data.memories.episodes.map((m) => ({ ...m, kind: 'episode' })),
    ...store.data.memories.commitments.map((m) => ({ ...m, kind: 'commitment' }))
  ].filter((item) => !item.validTo);
  if (all.length === 0) return [];
  const scored = all.map((item) => {
    const t = tokens(item.text);
    const overlap = q.length ? jaccard(q, t) : 0;
    const days = Math.max(0, (now - item.ts) / 86400000);
    const recency = 1 / (1 + days / 7);
    const score = overlap * 3.2 + recency * 0.65 + (item.importance || 2) * 0.12;
    return { item, score };
  });
  scored.sort((a, b) => b.score - a.score);
  return scored.slice(0, limit).map((x) => x.item);
}

function allItems(store) {
  return [
    ...store.data.memories.facts.map((m) => ({ ...m, kind: 'fact' })),
    ...store.data.memories.episodes.map((m) => ({ ...m, kind: 'episode' })),
    ...store.data.memories.commitments.map((m) => ({ ...m, kind: 'commitment' }))
  ];
}

function attachVector(store, item, vector, embedder) {
  if (!item || !vector || !embedder) return;
  if (!store.data.vectors) store.data.vectors = {};
  store.data.vectors[item.id] = embedder.encode(vector);
}

async function backfillVectors(store, embedder, limit = 400) {
  if (!embedder) return { done: 0, failed: 0 };
  if (!store.data.vectors) store.data.vectors = {};
  let done = 0;
  let failed = 0;
  for (const item of allItems(store).filter((m) => !m.validTo).slice(-limit)) {
    if (store.data.vectors[item.id]) continue;
    try {
      const vector = await embedder.embed(item.text);
      if (vector) {
        attachVector(store, item, vector, embedder);
        done++;
      }
    } catch {
      failed++;
    }
  }
  if (done) store.save();
  return { done, failed };
}

async function retrieveHybrid(store, query, limit = 6, embedder = null) {
  const base = retrieve(store, query, Math.max(limit * 4, 24));
  if (!embedder || !query) return base.slice(0, limit);
  let queryVector = null;
  try {
    queryVector = await embedder.embed(query);
  } catch {
    return base.slice(0, limit);
  }
  if (!queryVector) return base.slice(0, limit);
  if (!store.data.vectors) store.data.vectors = {};
  const qTokens = tokens(query);
  const now = Date.now();
  const scored = [];
  for (const item of base) {
    let vector = embedder.decode(store.data.vectors[item.id]);
    if (!vector) {
      try {
        vector = await embedder.embed(item.text);
        if (vector) attachVector(store, item, vector, embedder);
      } catch {
        vector = null;
      }
    }
    const semantic = vector ? cosine(queryVector, vector) : 0;
    const keyword = qTokens.length ? jaccard(qTokens, tokens(item.text)) : 0;
    const days = Math.max(0, (now - item.ts) / 86400000);
    const recency = 1 / (1 + days / 7);
    const score = semantic * 0.62 + keyword * 0.22 + recency * 0.1 + (item.importance || 2) * 0.012;
    scored.push({ item, score, semantic });
  }
  scored.sort((a, b) => b.score - a.score);
  store.save();
  return scored.slice(0, limit).map((entry) => entry.item);
}

function formatForPrompt(items) {
  if (!items.length) return '（暂时没有特别值得提起的旧事）';
  return items.map((m) => {
    const kind = m.kind === 'fact' ? '事实' : m.kind === 'commitment' ? '约定' : '片段';
    return `- [${kind}] ${dateTimeLabel(m.ts)}：${m.text}`;
  }).join('\n');
}

function autoFactsFromText(text) {
  const raw = String(text || '').trim();
  if (!raw) return [];
  const facts = [];
  const push = (value, importance = 3) => {
    if (value && value.length <= 80) facts.push({ type: 'fact', text: value, importance });
  };

  let m = raw.match(/我叫([^\s，。！？,.!?]{1,16})/);
  if (m) push(`用户叫${m[1]}。`);

  m = raw.match(/我(?:的)?生日(?:是|在)?([0-9]{1,2}月[0-9]{1,2}日|[0-9]{1,2}\/[0-9]{1,2})/);
  if (m) push(`用户的生日是${m[1]}。`, 4);

  m = raw.match(/我(?:很|最|超)?喜欢([^。！？!?\n]{1,40})/);
  if (m) push(`用户喜欢${m[1]}。`);

  m = raw.match(/我(?:很|最|超)?(?:讨厌|不喜欢)([^。！？!?\n]{1,40})/);
  if (m) push(`用户不喜欢${m[1]}。`);

  m = raw.match(/我(?:养了|有一只|有一只叫)([^\s，。！？!?\n]{1,24})/);
  if (m) push(`用户养了${m[1]}。`);

  m = raw.match(/我(?:正在|在)([^。！？!?\n]{1,30})/);
  if (m && /(工作|上班|上学|写|做|准备|复习|考试|搬家|旅行|出差)/.test(m[1])) {
    push(`用户最近在${m[1]}。`, 3);
  }

  return facts;
}


function decodeVector(value) {
  if (!value) return null;
  try {
    const buffer = Buffer.from(value, 'base64');
    return new Float32Array(buffer.buffer, buffer.byteOffset, buffer.byteLength / 4);
  } catch {
    return null;
  }
}

function graph(store) {
  const all = allItems(store)
    .filter((item) => !item.validTo)
    .sort((a, b) => (b.importance || 2) - (a.importance || 2) || b.ts - a.ts)
    .slice(0, 60);
  const nodes = all.map((item) => ({
    id: item.id,
    label: String(item.text || '').slice(0, 46),
    type: 'memory',
    kind: item.kind,
    importance: item.importance || 2,
    ts: item.ts,
    tags: Array.isArray(item.tags) ? item.tags.slice(0, 5) : []
  }));
  const conceptMap = new Map();
  for (const item of all) {
    for (const rawTag of item.tags || []) {
      const tag = String(rawTag || '').trim().slice(0, 20);
      if (!tag) continue;
      if (!conceptMap.has(tag)) {
        conceptMap.set(tag, {
          id: `concept:${tag}`,
          label: tag,
          type: 'concept',
          count: 0
        });
      }
      conceptMap.get(tag).count += 1;
    }
  }
  const conceptNodes = [...conceptMap.values()];
  const edges = [];
  const edgeKeys = new Set();
  const degree = new Map();
  const addEdge = (source, target, weight, kind) => {
    if (!source || !target || source === target) return;
    const key = [source, target].sort().join('|');
    if (edgeKeys.has(key)) return;
    edgeKeys.add(key);
    edges.push({ source, target, weight: Number(weight.toFixed(2)), kind });
    degree.set(source, (degree.get(source) || 0) + 1);
    degree.set(target, (degree.get(target) || 0) + 1);
  };
  for (const item of all) {
    for (const rawTag of item.tags || []) {
      const tag = String(rawTag || '').trim().slice(0, 20);
      if (tag && conceptMap.has(tag)) addEdge(item.id, `concept:${tag}`, 0.65, 'tag');
    }
  }

  let semanticEdges = 0;
  let keywordEdges = 0;
  const vectors = store.data.vectors || {};
  for (let i = 0; i < all.length; i += 1) {
    const a = all[i];
    const va = decodeVector(vectors[a.id]);
    for (let j = i + 1; j < all.length; j += 1) {
      const b = all[j];
      if ((degree.get(a.id) || 0) >= 4 || (degree.get(b.id) || 0) >= 4) continue;
      const vb = decodeVector(vectors[b.id]);
      if (va && vb) {
        const similarity = cosine(va, vb);
        if (similarity > 0.52) {
          addEdge(a.id, b.id, similarity, 'semantic');
          semanticEdges += 1;
        }
      } else if (jaccard(tokens(a.text), tokens(b.text)) > 0.2) {
        addEdge(a.id, b.id, 0.35, 'keyword');
        keywordEdges += 1;
      }
    }
  }

  return {
    nodes: [...nodes, ...conceptNodes],
    edges,
    stats: {
      memories: all.length,
      concepts: conceptNodes.length,
      semanticEdges,
      keywordEdges,
      vectors: all.filter((item) => vectors[item.id]).length
    }
  };
}

function clear(store, type) {
  if (type && store.data.memories[type === 'fact' ? 'facts' : type === 'commitment' ? 'commitments' : 'episodes']) {
    const key = type === 'fact' ? 'facts' : type === 'commitment' ? 'commitments' : 'episodes';
    for (const item of store.data.memories[key]) {
      if (item?.id && store.data.vectors) delete store.data.vectors[item.id];
    }
    store.data.memories[key] = [];
    return;
  }
  store.data.memories = { episodes: [], facts: [], commitments: [] };
  store.data.vectors = {};
}

function counts(store) {
  return {
    facts: store.data.memories.facts.length,
    episodes: store.data.memories.episodes.length,
    commitments: store.data.memories.commitments.length
  };
}

module.exports = {
  addMemory,
  retrieve,
  retrieveHybrid,
  backfillVectors,
  attachVector,
  allItems,
  formatForPrompt,
  autoFactsFromText,
  clear,
  counts,
  graph,
  tokens
};
