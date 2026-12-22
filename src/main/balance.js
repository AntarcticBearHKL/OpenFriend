'use strict';

const deepseek = require('./deepseek');

const FISH_BASE = 'https://api.fish.audio';

async function readJson(url, headers = {}) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 12000);
  try {
    const response = await fetch(url, {
      signal: controller.signal,
      headers: {
        Accept: 'application/json',
        ...headers
      }
    });
    const text = await response.text();
    let data = null;
    try {
      data = text ? JSON.parse(text) : {};
    } catch {
      data = null;
    }
    if (!response.ok) {
      const detail = data?.message || data?.error || data?.detail || text.slice(0, 220);
      throw new Error(`余额查询失败 (${response.status}) ${detail}`.trim());
    }
    if (!data) throw new Error('余额接口返回了非 JSON 内容');
    return data;
  } finally {
    clearTimeout(timer);
  }
}

async function deepseekBalance(settings) {
  const cfg = settings?.llm || {};
  if (!cfg.apiKey) return { ok: false, configured: false, error: '未配置 DeepSeek API Key' };
  const baseUrl = cfg.baseUrl || 'https://api.deepseek.com';
  if (!deepseek.isDeepSeek(baseUrl)) {
    return { ok: false, configured: true, error: '当前不是 DeepSeek 接口' };
  }
  try {
    const data = await deepseek.getBalance({ apiKey: cfg.apiKey, baseUrl });
    return { ok: true, configured: true, provider: 'deepseek', ...data };
  } catch (error) {
    return { ok: false, configured: true, error: error.message || String(error) };
  }
}

async function fishBalance(settings) {
  const cfg = settings?.tts?.fish || {};
  if (!cfg.apiKey) return { ok: false, configured: false, error: '未配置 Fish Audio API Key' };
  try {
    const data = await readJson(`${FISH_BASE}/wallet/self/api-credit`, {
      Authorization: `Bearer ${cfg.apiKey}`
    });
    return {
      ok: true,
      configured: true,
      provider: 'fish',
      credit: data.credit ?? null,
      cumulativeTopUp: data.cumulative_top_up ?? null,
      hasFreeCredit: data.has_free_credit ?? null,
      fetchedAt: Date.now()
    };
  } catch (error) {
    return { ok: false, configured: true, error: error.message || String(error) };
  }
}

async function getAllBalances(settings) {
  const [deepseekResult, fishResult] = await Promise.all([
    deepseekBalance(settings),
    fishBalance(settings)
  ]);
  return {
    deepseek: deepseekResult,
    fish: fishResult,
    fetchedAt: Date.now()
  };
}

module.exports = { getAllBalances, deepseekBalance, fishBalance };
