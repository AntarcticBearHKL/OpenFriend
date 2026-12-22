'use strict';

const { clamp } = require('./util');

const DEFAULTS = {
  familiarity: 0.20,
  trust: 0.55,
  reciprocity: 0.50,
  strain: 0,
  ignoredStreak: 0,
  quietUntil: 0,
  backoffUntil: 0,
  proactiveEnabled: true,
  lastPositiveAt: 0,
  lastOutcomeAt: 0
};

function ensure(agent, now = Date.now()) {
  if (!agent || typeof agent !== 'object' || Array.isArray(agent)) return { ...DEFAULTS };
  if (!agent.relationship || typeof agent.relationship !== 'object' || Array.isArray(agent.relationship)) {
    agent.relationship = { ...DEFAULTS };
  }
  const rel = agent.relationship;
  for (const [key, value] of Object.entries(DEFAULTS)) {
    if (key === 'proactiveEnabled') {
      if (typeof rel[key] !== 'boolean') rel[key] = value;
      continue;
    }
    const numeric = Number(rel[key]);
    rel[key] = Number.isFinite(numeric) ? Math.max(0, numeric) : value;
  }
  rel.familiarity = clamp(rel.familiarity, 0, 1);
  rel.trust = clamp(rel.trust, 0, 1);
  rel.reciprocity = clamp(rel.reciprocity, 0, 1);
  rel.strain = clamp(rel.strain, 0, 1);
  if (!Number.isFinite(Number(rel.lastOutcomeAt))) rel.lastOutcomeAt = now;
  return rel;
}

function decay(agent, now = Date.now()) {
  const rel = ensure(agent, now);
  const last = Number(rel.lastOutcomeAt) || now;
  const hours = clamp((now - last) / 3600000, 0, 24);
  if (hours > 0) {
    rel.strain = clamp(rel.strain - 0.02 * hours, 0, 1);
  }
  rel.lastOutcomeAt = now;
  return rel;
}

function clearExpiredQuiet(rel, now) {
  if (Number(rel.quietUntil) && now >= Number(rel.quietUntil)) rel.quietUntil = 0;
  if (Number(rel.backoffUntil) && now >= Number(rel.backoffUntil)) {
    rel.backoffUntil = 0;
    // A backoff is a pause, not a permanent punishment. When it expires she
    // can approach again, but the ignored streak still makes her cautious.
  }
}

function applyEvent(agent, type, meta = {}) {
  const now = Number(meta.now) || Date.now();
  const rel = ensure(agent, now);
  clearExpiredQuiet(rel, now);
  const text = String(meta.text || '');
  if (type === 'user_message') {
    rel.ignoredStreak = 0;
    rel.strain = clamp(rel.strain - 0.04, 0, 1);
    rel.familiarity = clamp(rel.familiarity + 0.002, 0, 1);
    rel.reciprocity = clamp(rel.reciprocity + 0.01, 0, 1);
    rel.lastPositiveAt = now;
    // The user came back to her. Unless this message itself says "busy" or
    // "leave me alone", the previous quiet/backoff window is over.
    rel.quietUntil = 0;
    rel.backoffUntil = 0;
    if (/(忙|开会|会议|等会|晚点|先不|别打扰|稍后|回头)/.test(text)) {
      rel.quietUntil = now + 60 * 60_000;
    }
    if (/(烦|别说了|闭嘴|不要你管|滚|讨厌你)/.test(text)) {
      rel.strain = clamp(rel.strain + 0.20, 0, 1);
      rel.quietUntil = now + 4 * 3600_000;
    }
  } else if (type === 'conversation') {
    rel.familiarity = clamp(rel.familiarity + 0.006, 0, 1);
    rel.trust = clamp(rel.trust + 0.004, 0, 1);
    rel.reciprocity = clamp(rel.reciprocity + 0.02, 0, 1);
    rel.lastPositiveAt = now;
  } else if (type === 'conflict') {
    rel.trust = clamp(rel.trust - 0.08, 0, 1);
    rel.strain = clamp(rel.strain + 0.10, 0, 1);
  } else if (type === 'apology') {
    rel.trust = clamp(rel.trust + 0.04, 0, 1);
    rel.strain = clamp(rel.strain - 0.08, 0, 1);
  }
  rel.lastOutcomeAt = now;
  return rel;
}

function applyOutcome(agent, outcome, meta = {}) {
  const now = Number(meta.now) || Date.now();
  const rel = ensure(agent, now);
  clearExpiredQuiet(rel, now);
  if (outcome === 'replied') {
    rel.ignoredStreak = 0;
    rel.quietUntil = 0;
    rel.backoffUntil = 0;
    rel.strain = clamp(rel.strain - 0.15, 0, 1);
    rel.familiarity = clamp(rel.familiarity + 0.010, 0, 1);
    rel.trust = clamp(rel.trust + 0.005, 0, 1);
    rel.reciprocity = clamp(rel.reciprocity + 0.03, 0, 1);
    rel.lastPositiveAt = now;
  } else if (outcome === 'ignored') {
    rel.strain = clamp(rel.strain + 0.08, 0, 1);
    rel.ignoredStreak = Math.max(0, Number(rel.ignoredStreak) || 0) + 1;
    if (rel.ignoredStreak >= 3) {
      rel.backoffUntil = now + 12 * 3600_000;
    } else if (rel.ignoredStreak >= 2) {
      rel.backoffUntil = now + 2 * 3600_000;
    }
  } else if (outcome === 'busy') {
    const minutes = clamp(Number(meta.minutes) || 60, 10, 240);
    rel.quietUntil = now + minutes * 60_000;
    rel.ignoredStreak = 0;
    rel.strain = clamp(rel.strain - 0.02, 0, 1);
  } else if (outcome === 'negative') {
    rel.quietUntil = now + 4 * 3600_000;
    rel.strain = clamp(rel.strain + 0.20, 0, 1);
    rel.ignoredStreak = 0;
  }
  rel.lastOutcomeAt = now;
  return rel;
}

function setQuiet(agent, until, now = Date.now()) {
  const rel = ensure(agent, now);
  rel.quietUntil = Math.max(0, Number(until) || 0);
  rel.lastOutcomeAt = now;
  return rel;
}

function resume(agent, now = Date.now()) {
  const rel = ensure(agent, now);
  rel.quietUntil = 0;
  rel.backoffUntil = 0;
  rel.ignoredStreak = 0;
  rel.strain = clamp(rel.strain - 0.10, 0, 1);
  rel.proactiveEnabled = true;
  rel.lastOutcomeAt = now;
  return rel;
}

function isQuiet(agent, now = Date.now()) {
  const rel = ensure(agent, now);
  clearExpiredQuiet(rel, now);
  if (rel.proactiveEnabled === false) return true;
  return Number(rel.quietUntil) > now || Number(rel.backoffUntil) > now;
}

function quietReason(agent, now = Date.now()) {
  const rel = ensure(agent, now);
  clearExpiredQuiet(rel, now);
  if (rel.proactiveEnabled === false) return '主动互动已关闭';
  if (Number(rel.backoffUntil) > now) return '连续没有回应，先安静一会儿';
  if (Number(rel.quietUntil) > now) return '用户需要安静';
  return '';
}

function view(agent, now = Date.now()) {
  const rel = ensure(agent, now);
  clearExpiredQuiet(rel, now);
  return {
    familiarity: Number(rel.familiarity.toFixed(2)),
    trust: Number(rel.trust.toFixed(2)),
    reciprocity: Number(rel.reciprocity.toFixed(2)),
    strain: Number(rel.strain.toFixed(2)),
    ignoredStreak: Number(rel.ignoredStreak) || 0,
    quietUntil: Number(rel.quietUntil) || 0,
    backoffUntil: Number(rel.backoffUntil) || 0,
    proactiveEnabled: rel.proactiveEnabled !== false,
    quietReason: quietReason(agent, now)
  };
}

function promptLine(agent, now = Date.now()) {
  const rel = ensure(agent, now);
  if (rel.familiarity < 0.30) return '你们还是刚住到一起的室友，亲近但还在熟悉彼此的节奏。';
  if (rel.familiarity < 0.55) return '你们是同居室友，已经知道对方一些习惯，可以自然地开玩笑、抱怨和吃醋。';
  if (rel.trust < 0.45) return '你们是同居室友，住在一起有一阵了，但最近有一点没解开的别扭。';
  return '你们是住在一起很久的室友，熟悉彼此的习惯，也会撒娇、赌气、吃醋，知道对方不会真的走开。';
}

module.exports = {
  DEFAULTS,
  ensure,
  decay,
  applyEvent,
  applyOutcome,
  setQuiet,
  resume,
  isQuiet,
  quietReason,
  view,
  promptLine
};
