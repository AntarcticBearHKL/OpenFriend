'use strict';

function clamp(n, min, max) {
  return Math.max(min, Math.min(max, Number.isFinite(Number(n)) ? Number(n) : min));
}

function pick(list, rng = Math.random) {
  if (!Array.isArray(list) || list.length === 0) return undefined;
  return list[Math.floor(rng() * list.length)];
}

function rand(min, max, rng = Math.random) {
  return min + rng() * (max - min);
}

function uid(prefix = '') {
  return `${prefix}${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
}

function dayKey(date = new Date()) {
  const d = new Date(date);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function dateAtDayOffset(date, offset) {
  const d = new Date(date);
  d.setDate(d.getDate() + offset);
  return dayKey(d);
}

function parseHM(value, fallback = 0) {
  if (typeof value !== 'string') return fallback;
  const m = value.match(/^(\d{1,2}):(\d{2})$/);
  if (!m) return fallback;
  return clamp(Number(m[1]) * 60 + Number(m[2]), 0, 1439);
}

function minutesOfDay(date = new Date()) {
  return date.getHours() * 60 + date.getMinutes();
}

function isWithinQuietHours(date, start, end) {
  const now = minutesOfDay(date);
  const s = parseHM(start, 23 * 60 + 30);
  const e = parseHM(end, 8 * 60);
  if (s === e) return false;
  if (s < e) return now >= s && now < e;
  return now >= s || now < e;
}

function formatDuration(ms) {
  const mins = Math.max(0, Math.round(ms / 60000));
  if (mins < 1) return '刚刚';
  if (mins < 60) return `${mins} 分钟`;
  const hours = Math.floor(mins / 60);
  const rest = mins % 60;
  if (hours < 24) return rest ? `${hours} 小时 ${rest} 分钟` : `${hours} 小时`;
  const days = Math.floor(hours / 24);
  return `${days} 天 ${hours % 24} 小时`;
}

function timeLabel(ts) {
  return new Intl.DateTimeFormat('zh-CN', {
    hour: '2-digit',
    minute: '2-digit'
  }).format(new Date(ts));
}

function dateTimeLabel(ts) {
  return new Intl.DateTimeFormat('zh-CN', {
    month: 'numeric',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit'
  }).format(new Date(ts));
}

function jaccard(a, b) {
  const A = new Set(a);
  const B = new Set(b);
  if (!A.size || !B.size) return 0;
  let intersection = 0;
  for (const x of A) if (B.has(x)) intersection++;
  return intersection / (A.size + B.size - intersection);
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

module.exports = {
  clamp,
  pick,
  rand,
  uid,
  dayKey,
  dateAtDayOffset,
  parseHM,
  minutesOfDay,
  isWithinQuietHours,
  formatDuration,
  timeLabel,
  dateTimeLabel,
  jaccard,
  sleep
};
