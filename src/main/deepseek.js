'use strict';

function isDeepSeek(baseUrl) {
  return /deepseek\.com/i.test(String(baseUrl || ''));
}

function balanceUrl(baseUrl) {
  const base = String(baseUrl || 'https://api.deepseek.com').trim().replace(/\/+$/, '');
  if (/\/v1$/i.test(base)) return `${base.slice(0, -3)}/user/balance`;
  return `${base}/user/balance`;
}

async function getBalance({ apiKey, baseUrl = 'https://api.deepseek.com' } = {}) {
  const key = String(apiKey || '').trim();
  if (!key) throw new Error('还没有配置 DeepSeek API key');
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 10000);
  let response;
  let text;
  try {
    response = await fetch(balanceUrl(baseUrl), {
      signal: controller.signal,
      headers: {
        Authorization: `Bearer ${key}`,
        Accept: 'application/json'
      }
    });
    text = await response.text();
  } finally {
    clearTimeout(timer);
  }
  if (!response.ok) {
    throw new Error(`余额查询失败 (${response.status}) ${text.slice(0, 160)}`);
  }
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    throw new Error('余额接口返回了非 JSON 内容');
  }
  const infos = Array.isArray(data.balance_infos) ? data.balance_infos : [];
  return {
    isAvailable: Boolean(data.is_available),
    balances: infos.map((item) => ({
      currency: item.currency || 'CNY',
      total: Number(item.total_balance || 0),
      granted: Number(item.granted_balance || 0),
      toppedUp: Number(item.topped_up_balance || 0)
    })),
    fetchedAt: Date.now()
  };
}

module.exports = { getBalance, isDeepSeek, balanceUrl };
