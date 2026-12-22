'use strict';

const { uid } = require('./util');

const RESPONSE_WINDOW_MS = 20 * 60_000;
const MAX_RECORDS = 80;

function ensure(agent) {
  if (!agent || typeof agent !== 'object') return [];
  if (!Array.isArray(agent.outreach)) agent.outreach = [];
  return agent.outreach;
}

function classifyUserText(text = '') {
  const raw = String(text || '');
  if (/(烦|别说了|闭嘴|不要你管|滚|讨厌你)/.test(raw)) return 'negative';
  if (/(忙|开会|会议|等会|晚点|先不|别打扰|稍后|回头|现在没空)/.test(raw)) return 'busy';
  return 'replied';
}

function record(agent, options = {}) {
  if (!agent || typeof agent !== 'object') return null;
  const now = Number(options.now) || Date.now();
  const intent = options.intent || {};
  const item = {
    id: uid('out_'),
    intentId: String(intent.id || ''),
    type: String(intent.type || 'check_in'),
    need: String(intent.need || ''),
    message: String(options.message || '').slice(0, 500),
    sentAt: now,
    presence: String(options.presence || ''),
    contextCategory: String(options.contextCategory || ''),
    status: 'sent',
    responseAt: null,
    outcome: null,
    latencySec: null
  };
  agent.outreach = [...ensure(agent), item].slice(-MAX_RECORDS);
  agent.lastProactiveAt = now;
  return item;
}

function latestPending(agent, now = Date.now()) {
  const list = ensure(agent);
  for (let i = list.length - 1; i >= 0; i -= 1) {
    const item = list[i];
    if (!item || item.status !== 'sent' || item.outcome) continue;
    if (now - Number(item.sentAt || 0) <= RESPONSE_WINDOW_MS) return item;
    return null;
  }
  return null;
}

function observeUserMessage(agent, message, now = Date.now()) {
  const item = latestPending(agent, now);
  if (!item) return null;
  const text = typeof message === 'string' ? message : String(message?.text || '');
  const outcome = classifyUserText(text);
  item.status = 'done';
  item.outcome = outcome;
  item.responseAt = now;
  item.latencySec = Math.max(0, Math.round((now - Number(item.sentAt || now)) / 1000));
  return {
    outcome,
    record: item,
    minutes: outcome === 'busy' ? 60 : undefined
  };
}

function expire(agent, now = Date.now()) {
  const list = ensure(agent);
  const outcomes = [];
  for (const item of list) {
    if (!item || item.status !== 'sent' || item.outcome) continue;
    if (now - Number(item.sentAt || 0) < RESPONSE_WINDOW_MS) continue;
    item.status = 'done';
    item.outcome = 'ignored';
    item.responseAt = now;
    item.latencySec = Math.max(0, Math.round((now - Number(item.sentAt || now)) / 1000));
    outcomes.push({ outcome: 'ignored', record: item });
  }
  return outcomes;
}

function view(agent, limit = 8) {
  const list = ensure(agent);
  return list.slice(-Math.max(1, Number(limit) || 8)).reverse().map((item) => ({
    id: item.id,
    type: item.type,
    need: item.need,
    message: item.message,
    sentAt: item.sentAt,
    outcome: item.outcome,
    status: item.status,
    latencySec: item.latencySec
  }));
}

module.exports = {
  RESPONSE_WINDOW_MS,
  ensure,
  record,
  observeUserMessage,
  latestPending,
  expire,
  view,
  classifyUserText
};
