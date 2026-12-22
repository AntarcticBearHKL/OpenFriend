'use strict';

const { clamp } = require('./util');

const FOCUS_CATEGORIES = new Set(['coding', 'design', 'meeting', 'gaming']);
const OPPORTUNITY = {
  active_chat: 0,
  present_focus: 0.10,
  present_idle: 1,
  returning: 0.85,
  away: 0.05,
  sleeping: 0
};

function categoryOf(percept = {}) {
  return String(percept.context?.category || '').toLowerCase();
}

function derive(percept = {}, previous = {}) {
  const now = Number(percept.now) || Date.now();
  const idleSec = Math.max(0, Number(percept.idleSec) || 0);
  const category = categoryOf(percept);
  const fullscreen = Boolean(percept.context?.fullscreen);
  const busy = Boolean(percept.busy);
  const sinceHuman = Number.isFinite(Number(percept.sinceHumanInteractionSec))
    ? Number(percept.sinceHumanInteractionSec)
    : Infinity;
  const activityId = String(percept.activity?.id || percept.world?.activityId || '');
  const prevState = String(previous.state || '');

  let state;
  if (activityId === 'sleeping') {
    state = 'sleeping';
  } else if (busy || sinceHuman < 120) {
    state = 'active_chat';
  } else if (idleSec > 15 * 60) {
    state = 'away';
  } else if (
    fullscreen
    || category === 'meeting'
    || (idleSec < 120 && FOCUS_CATEGORIES.has(category))
    || Number(percept.interruptibility) <= 0.12
  ) {
    state = 'present_focus';
  } else if (idleSec >= 120) {
    state = 'present_idle';
  } else {
    state = 'present_focus';
  }

  // Returning is a transition, not a permanent state. It is only useful for
  // the first few minutes after the user comes back.
  if (state !== 'away' && state !== 'sleeping' && (prevState === 'away' || prevState === 'sleeping')) {
    state = 'returning';
  }
  if (state === 'returning' && previous.returnedAt && now - previous.returnedAt > 10 * 60_000) {
    state = idleSec >= 120 ? 'present_idle' : 'present_focus';
  }

  const since = state === prevState && Number(previous.since) ? Number(previous.since) : now;
  const returnedAt = state === 'returning' && Number(previous.returnedAt)
    ? Number(previous.returnedAt)
    : (state === 'returning' ? now : Number(previous.returnedAt) || 0);

  return {
    state,
    previousState: prevState || null,
    since,
    returnedAt,
    idleSec,
    idleMin: Math.round(idleSec / 60),
    category,
    fullscreen,
    busy,
    opportunity: OPPORTUNITY[state] ?? 0.5,
    canText: state === 'present_idle' || (state === 'returning' && now - returnedAt >= 45_000),
    reason: reasonFor(state, percept, idleSec)
  };
}

function reasonFor(state, percept, idleSec) {
  if (state === 'active_chat') return '正在聊天，先回应';
  if (state === 'present_focus') {
    if (percept.context?.category === 'meeting') return '用户在开会，不打扰';
    if (percept.context?.fullscreen) return '用户在全屏，不打扰';
    return '用户在专注，先等一等';
  }
  if (state === 'present_idle') return `用户已经空闲 ${Math.max(1, Math.round(idleSec / 60))} 分钟`;
  if (state === 'returning') return '用户刚回来，先等一小会儿';
  if (state === 'away') return '用户离开了，先记在心里';
  if (state === 'sleeping') return '她正在睡觉';
  return '安静待机';
}

function update(agent, view, now = Date.now()) {
  if (!agent || typeof agent !== 'object') return view;
  const previous = agent.presence && typeof agent.presence === 'object' ? agent.presence : {};
  const next = {
    state: view.state,
    since: view.since,
    returnedAt: view.returnedAt,
    lastState: previous.state || null,
    lastSeenAt: now
  };
  agent.presence = next;
  return view;
}

function canText(view) {
  return Boolean(view?.canText);
}

module.exports = {
  derive,
  update,
  canText,
  reasonFor,
  OPPORTUNITY
};
